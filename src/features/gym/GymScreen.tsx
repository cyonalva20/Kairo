import {
  CalendarPlus,
  Check,
  Dumbbell,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ProgressBar } from '../../components/ui/ProgressBar';
import type {
  ExerciseLog,
  UserProfileRecord,
  WorkoutExercise,
  WorkoutSplit,
} from '../../data/models/types';
import { kairoRepos } from '../../data/repositories';
import {
  createId,
  DAY_LABELS_FULL,
  DAY_LABELS_SHORT,
  formatReadableDate,
  getMondayBasedDayIndex,
  getTodayIso,
} from '../../data/services/dateUtils';
import { isGeminiConfigured } from '../../data/services/geminiClient';
import { getGymSyncBlockId } from '../../data/services/scheduleUtils';
import type { WorkoutBlockDraft } from '../../data/services/trainerAgent';
import { TrainerChatSheet } from './TrainerChatSheet';

interface GymScreenProps {
  profile: UserProfileRecord;
  authUserId: string | null;
  splits: WorkoutSplit[];
  todayExerciseLogs: ExerciseLog[];
  allExerciseLogs: ExerciseLog[];
  onOpenProfileGemini: () => void;
  onRefresh: () => Promise<void>;
}

const REST_PRESETS = [60, 90, 120] as const;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function GymScreen({
  profile,
  authUserId,
  splits,
  todayExerciseLogs,
  allExerciseLogs,
  onOpenProfileGemini,
  onRefresh,
}: GymScreenProps) {
  const [selectedSplitId, setSelectedSplitId] = useState(splits[0]?.id ?? '');
  const [chatOpen, setChatOpen] = useState(false);
  const [statusFlash, setStatusFlash] = useState<string | null>(null);

  // Enviar bloque reutilizable a un día y hora elegidos en Horario
  const [scheduleSheetOpen, setScheduleSheetOpen] = useState(false);
  const [scheduleDay, setScheduleDay] = useState(getMondayBasedDayIndex());
  const [scheduleTime, setScheduleTime] = useState('17:30');
  const [scheduleDuration, setScheduleDuration] = useState('60');

  // Registro de serie
  const [activeExercise, setActiveExercise] = useState<WorkoutExercise | null>(null);
  const [peso, setPeso] = useState('');
  const [reps, setReps] = useState('');
  const [rir, setRir] = useState('2');

  // Agregar / editar ejercicio del split
  const [exSheetOpen, setExSheetOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState<WorkoutExercise | null>(null);
  const [exNombre, setExNombre] = useState('');
  const [exSeries, setExSeries] = useState('3');
  const [exReps, setExReps] = useState('8-10');
  const [exPeso, setExPeso] = useState('0');
  const [exNotas, setExNotas] = useState('');

  // Temporizador de descanso (60s / 90s / 120s)
  const [restDuration, setRestDuration] = useState<number>(90);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [restRunning, setRestRunning] = useState(false);

  const aiActive = isGeminiConfigured();
  const todayIso = getTodayIso();

  const activeSplit = splits.find((s) => s.id === selectedSplitId) ?? splits[0];

  // Si se reemplaza el split desde el agente, asegura selección válida
  useEffect(() => {
    if (splits.length > 0 && !splits.some((s) => s.id === selectedSplitId)) {
      setSelectedSplitId(splits[0].id);
    }
  }, [splits, selectedSplitId]);

  useEffect(() => {
    if (!restRunning) return;
    const timer = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          setRestRunning(false);
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([120, 60, 120]);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [restRunning]);

  const startRest = (seconds: number) => {
    setRestDuration(seconds);
    setRestRemaining(seconds);
    setRestRunning(true);
  };

  const flash = (msg: string) => {
    setStatusFlash(msg);
    window.setTimeout(() => {
      setStatusFlash((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const getSetsToday = (ejercicioId: string) =>
    todayExerciseLogs
      .filter((l) => l.ejercicioId === ejercicioId)
      .flatMap((l) => l.sets);

  /** Busca la última marca registrada en una fecha anterior a hoy para sobrecarga progresiva. */
  const getPreviousMark = (ejercicioId: string) => {
    const prevLog = allExerciseLogs
      .filter((l) => l.ejercicioId === ejercicioId && l.fecha < todayIso && l.sets.length > 0)
      .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    if (!prevLog) return null;

    const topSet = prevLog.sets.reduce(
      (best, cur) =>
        cur.peso > best.peso || (cur.peso === best.peso && cur.reps > best.reps) ? cur : best,
      prevLog.sets[0]
    );
    return {
      fecha: prevLog.fecha,
      topSet,
      setCount: prevLog.sets.length,
    };
  };

  const openLogSheet = (ex: WorkoutExercise) => {
    const prev = getPreviousMark(ex.id);
    setActiveExercise(ex);
    setPeso(String(ex.ultimoPeso || prev?.topSet.peso || 0));
    setReps(String(prev?.topSet.reps ?? (ex.repsObjetivo.split('-')[0] || '8')));
    setRir(String(prev?.topSet.rir ?? 2));
  };

  const handleLogSet = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeExercise || !activeSplit) return;

    const parsedPeso = Number(peso) || 0;
    const parsedReps = Number(reps) || 0;
    const parsedRir = Math.max(0, Number(rir) || 0);

    const existingLog = todayExerciseLogs.find((l) => l.ejercicioId === activeExercise.id);
    const updatedLog: ExerciseLog = existingLog
      ? {
          ...existingLog,
          sets: [...existingLog.sets, { peso: parsedPeso, reps: parsedReps, rir: parsedRir }],
        }
      : {
          id: createId('el'),
          fecha: todayIso,
          ejercicioId: activeExercise.id,
          sets: [{ peso: parsedPeso, reps: parsedReps, rir: parsedRir }],
        };

    await kairoRepos.workout.logExercise(updatedLog);
    if (parsedPeso > 0) {
      await kairoRepos.workout.updateLastWeight(activeSplit.id, activeExercise.id, parsedPeso);
    }
    setActiveExercise(null);
    // Inicia descanso automáticamente para flujo rápido en el gimnasio
    startRest(restDuration);
    await onRefresh();
  };

  const openAddExercise = () => {
    setEditingExercise(null);
    setExNombre('');
    setExSeries('3');
    setExReps('8-10');
    setExPeso('0');
    setExNotas('');
    setExSheetOpen(true);
  };

  const openEditExercise = (ex: WorkoutExercise) => {
    setEditingExercise(ex);
    setExNombre(ex.nombre);
    setExSeries(String(ex.series));
    setExReps(ex.repsObjetivo);
    setExPeso(String(ex.ultimoPeso));
    setExNotas(ex.notas);
    setExSheetOpen(true);
  };

  const handleSaveExercise = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSplit || !exNombre.trim()) return;

    const nextEx: WorkoutExercise = {
      id: editingExercise?.id ?? createId('ex'),
      nombre: exNombre.trim(),
      series: Math.max(1, Number(exSeries) || 3),
      repsObjetivo: exReps.trim() || '8-10',
      ultimoPeso: Math.max(0, Number(exPeso) || 0),
      notas: exNotas.trim(),
    };

    const updatedSplit: WorkoutSplit = {
      ...activeSplit,
      ejercicios: editingExercise
        ? activeSplit.ejercicios.map((item) => (item.id === editingExercise.id ? nextEx : item))
        : [...activeSplit.ejercicios, nextEx],
    };

    await kairoRepos.workout.upsertSplit(updatedSplit);
    setExSheetOpen(false);
    await onRefresh();
    flash(editingExercise ? 'Ejercicio actualizado' : 'Ejercicio añadido al split');
  };

  const handleDeleteExercise = async (exId: string) => {
    if (!activeSplit) return;
    const updatedSplit: WorkoutSplit = {
      ...activeSplit,
      ejercicios: activeSplit.ejercicios.filter((e) => e.id !== exId),
    };
    await kairoRepos.workout.upsertSplit(updatedSplit);
    setExSheetOpen(false);
    await onRefresh();
  };

  // Guarda SOLO el bloque elegido del borrador del chat como bloque reutilizable (sin hora ni día fijo)
  const handleSaveBlockFromChat = async (block: WorkoutBlockDraft) => {
    const split: WorkoutSplit = {
      id: block.id,
      nombre: block.nombre,
      diaSugerido: 'Flexible',
      ejercicios: block.ejercicios.map((ex, idx) => ({
        id: ex.id || `${block.id}-ex-${idx}`,
        nombre: ex.nombre,
        series: ex.series,
        repsObjetivo: ex.repsObjetivo,
        ultimoPeso: ex.ultimoPeso,
        notas: ex.notas,
      })),
    };

    await kairoRepos.workout.upsertSplit(split);
    setSelectedSplitId(split.id);
    await onRefresh();
    flash(`Bloque "${split.nombre}" guardado en Gym`);
  };

  // Envía el bloque activo al día y hora que el usuario elija en HorarioScreen
  const handleSendToSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSplit) return;
    await kairoRepos.schedule.upsert({
      id: getGymSyncBlockId(scheduleDay, activeSplit.id),
      diaSemana: scheduleDay,
      horaInicio: scheduleTime,
      duracionMin: Math.max(20, Number(scheduleDuration) || 60),
      titulo: activeSplit.nombre,
      categoria: 'gym',
      source: 'gym_agent',
      completed: false,
    });
    setScheduleSheetOpen(false);
    await onRefresh();
    flash(`"${activeSplit.nombre}" enviado al ${DAY_LABELS_FULL[scheduleDay]} (${scheduleTime})`);
  };

  const totalSetsLogged = todayExerciseLogs.reduce((s, l) => s + l.sets.length, 0);

  return (
    <div className="kairo-screen-enter">
      {/* Header */}
      <div className="kairo-section-head">
        <div className="kairo-stack-xs" style={{ gap: 2 }}>
          <div className="kairo-row" style={{ gap: 8 }}>
            <span className="kairo-eyebrow">Gym</span>
            <span
              className="kairo-badge"
              style={{
                padding: '2px 8px',
                fontSize: 10,
                color: aiActive ? 'var(--accent-primary)' : 'var(--accent-warning)',
                background: aiActive ? 'var(--accent-primary-soft)' : 'var(--accent-warning-soft)',
                borderColor: 'transparent',
              }}
            >
              {aiActive ? 'Gemini activo' : 'Requiere key'}
            </span>
          </div>
          <h1 className="kairo-title-lg">Entrenamiento</h1>
        </div>

        <button
          type="button"
          className="kairo-btn kairo-btn-accent kairo-btn-sm"
          onClick={() => setChatOpen(true)}
        >
          <MessageSquareText size={15} /> Trainer IA
        </button>
      </div>

      {statusFlash && (
        <div
          className="kairo-badge"
          style={{
            alignSelf: 'flex-start',
            color: 'var(--accent-food)',
            background: 'var(--accent-food-soft)',
            borderColor: 'rgba(52, 211, 153, 0.28)',
            whiteSpace: 'normal',
            lineHeight: 1.3,
          }}
        >
          {statusFlash}
        </div>
      )}

      {/* Temporizador de descanso rápido (60 / 90 / 120s) */}
      <section className="kairo-card kairo-card-compact" style={{ gap: 10 }}>
        <div className="kairo-row-between">
          <div className="kairo-row" style={{ gap: 7 }}>
            <Timer
              size={15}
              color={restRemaining > 0 ? 'var(--accent-primary)' : 'var(--text-tertiary)'}
            />
            <span style={{ fontSize: 13, fontWeight: 600 }}>Descanso</span>
            <span
              className="tabular"
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: restRemaining > 0 ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {restRemaining > 0 ? formatTimer(restRemaining) : `${restDuration}s`}
            </span>
          </div>

          <div className="kairo-row" style={{ gap: 5 }}>
            {restRemaining > 0 ? (
              <>
                <button
                  type="button"
                  aria-label={restRunning ? 'Pausar descanso' : 'Reanudar descanso'}
                  className="kairo-badge"
                  onClick={() => setRestRunning((r) => !r)}
                >
                  {restRunning ? <Pause size={12} /> : <Play size={12} />}
                </button>
                <button
                  type="button"
                  aria-label="Reiniciar descanso"
                  className="kairo-badge"
                  onClick={() => {
                    setRestRunning(false);
                    setRestRemaining(0);
                  }}
                >
                  <RotateCcw size={12} />
                </button>
              </>
            ) : (
              REST_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className="kairo-badge tabular"
                  onClick={() => startRest(sec)}
                  style={{
                    color: restDuration === sec ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    borderColor:
                      restDuration === sec ? 'rgba(226, 241, 99, 0.35)' : 'var(--border-subtle)',
                  }}
                >
                  {sec}s
                </button>
              ))
            )}
          </div>
        </div>

        {restRemaining > 0 && (
          <ProgressBar
            value={restDuration - restRemaining}
            max={restDuration}
            color="var(--accent-primary)"
          />
        )}
      </section>

      {/* Selector de split (scrollable si hay más de 3 sesiones) */}
      <div
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 2,
        }}
      >
        {splits.map((split) => {
          const active = activeSplit?.id === split.id;
          return (
            <button
              key={split.id}
              type="button"
              onClick={() => setSelectedSplitId(split.id)}
              className="kairo-btn kairo-btn-sm"
              style={{
                flex: splits.length <= 3 ? 1 : '0 0 auto',
                minWidth: 92,
                background: active ? 'var(--text-primary)' : 'var(--bg-card)',
                color: active ? '#09090b' : 'var(--text-secondary)',
                border: active ? '1px solid var(--text-primary)' : '1px solid var(--border-subtle)',
              }}
            >
              {split.nombre.split(' ')[0]}
            </button>
          );
        })}
      </div>

      {!activeSplit && (
        <section className="kairo-card" style={{ textAlign: 'center', padding: '26px 18px' }}>
          <p className="kairo-sub">
            Aún no tienes bloques de entrenamiento. Abre el <strong>Trainer IA</strong> para crear
            bloques flexibles por chat o identificar máquinas con foto.
          </p>
          <button
            type="button"
            className="kairo-btn kairo-btn-accent kairo-btn-sm"
            style={{ alignSelf: 'center' }}
            onClick={() => setChatOpen(true)}
          >
            <MessageSquareText size={14} /> Abrir Trainer IA
          </button>
        </section>
      )}

      {activeSplit && (
        <>
          <section className="kairo-card kairo-card-hero">
            <div className="kairo-row-between">
              <div className="kairo-stack-xs">
                <div className="kairo-row" style={{ gap: 6 }}>
                  <span className="kairo-eyebrow">{activeSplit.diaSugerido || 'Flexible'}</span>
                  <span className="kairo-badge tabular" style={{ color: 'var(--accent-primary)' }}>
                    {totalSetsLogged} series hoy
                  </span>
                </div>
                <h2 className="kairo-title-md" style={{ fontSize: 19 }}>
                  {activeSplit.nombre}
                </h2>
                <span className="kairo-sub">
                  {activeSplit.ejercicios.length} ejercicios reutilizables
                </span>
              </div>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  background: 'var(--accent-primary-soft)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Dumbbell size={20} color="var(--accent-primary)" />
              </div>
            </div>

            <div className="kairo-grid-2" style={{ marginTop: 2 }}>
              <button
                type="button"
                className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                onClick={() => setScheduleSheetOpen(true)}
              >
                <CalendarPlus size={14} color="var(--accent-primary)" />
                Enviar a Horario
              </button>
              <button
                type="button"
                className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                onClick={openAddExercise}
              >
                <Plus size={14} />
                Añadir ejercicio
              </button>
            </div>
          </section>

          <div className="kairo-stack-sm">
            {activeSplit.ejercicios.map((ex) => {
              const setsToday = getSetsToday(ex.id);
              const prevMark = getPreviousMark(ex.id);
              const done = setsToday.length >= ex.series;
              return (
                <article key={ex.id} className="kairo-card kairo-card-compact">
                  <div className="kairo-row-between" style={{ alignItems: 'flex-start' }}>
                    <div className="kairo-stack-xs" style={{ flex: 1, minWidth: 0 }}>
                      <div className="kairo-row" style={{ gap: 6 }}>
                        <h3 style={{ fontSize: 14.5, fontWeight: 600 }}>{ex.nombre}</h3>
                        {done && <Check size={14} color="var(--accent-primary)" />}
                      </div>

                      <span className="kairo-sub tabular">
                        {ex.series} × {ex.repsObjetivo} reps · último:{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>{ex.ultimoPeso} kg</strong>
                      </span>

                      {prevMark && (
                        <span
                          className="tabular"
                          style={{ fontSize: 11.5, color: 'var(--accent-primary)' }}
                        >
                          Marca previa ({formatReadableDate(prevMark.fecha)}):{' '}
                          {prevMark.topSet.peso}kg × {prevMark.topSet.reps} · RIR{' '}
                          {prevMark.topSet.rir}
                        </span>
                      )}

                      {ex.notas && (
                        <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                          {ex.notas}
                        </span>
                      )}
                    </div>

                    <div className="kairo-row" style={{ gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        aria-label={`Editar ${ex.nombre}`}
                        onClick={() => openEditExercise(ex)}
                        style={{
                          minWidth: 34,
                          minHeight: 34,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--text-tertiary)',
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                        onClick={() => openLogSheet(ex)}
                      >
                        <Plus size={14} /> Serie
                      </button>
                    </div>
                  </div>

                  {setsToday.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        paddingTop: 8,
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      {setsToday.map((s, idx) => (
                        <span key={idx} className="kairo-badge tabular">
                          S{idx + 1}: {s.peso}kg × {s.reps} · RIR {s.rir}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Sheet registrar serie */}
      <BottomSheet
        open={Boolean(activeExercise)}
        title={activeExercise?.nombre ?? 'Registrar serie'}
        onClose={() => setActiveExercise(null)}
      >
        <form onSubmit={handleLogSet} className="kairo-stack-sm" style={{ gap: 12 }}>
          {activeExercise && (() => {
            const prev = getPreviousMark(activeExercise.id);
            return prev ? (
              <div
                className="kairo-badge tabular"
                style={{
                  alignSelf: 'flex-start',
                  color: 'var(--accent-primary)',
                  background: 'var(--accent-primary-soft)',
                  borderColor: 'transparent',
                }}
              >
                Referencia previa: {prev.topSet.peso}kg × {prev.topSet.reps} · RIR {prev.topSet.rir}
              </div>
            ) : null;
          })()}

          <div className="kairo-grid-3">
            <label className="kairo-field">
              <span className="kairo-label">Peso (kg)</span>
              <input
                type="number"
                step="0.5"
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Reps</span>
              <input
                type="number"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">RIR</span>
              <input
                type="number"
                min="0"
                max="5"
                value={rir}
                onChange={(e) => setRir(e.target.value)}
                required
              />
            </label>
          </div>
          <button type="submit" className="kairo-btn kairo-btn-accent">
            Guardar serie e iniciar descanso ({restDuration}s)
          </button>
        </form>
      </BottomSheet>

      {/* Sheet agregar / editar ejercicio */}
      <BottomSheet
        open={exSheetOpen}
        title={editingExercise ? 'Editar ejercicio' : 'Añadir ejercicio'}
        onClose={() => setExSheetOpen(false)}
      >
        <form onSubmit={handleSaveExercise} className="kairo-stack-sm" style={{ gap: 12 }}>
          <label className="kairo-field">
            <span className="kairo-label">Nombre</span>
            <input
              value={exNombre}
              onChange={(e) => setExNombre(e.target.value)}
              placeholder="Ej. Prensa inclinada"
              required
            />
          </label>
          <div className="kairo-grid-3">
            <label className="kairo-field">
              <span className="kairo-label">Series</span>
              <input
                type="number"
                min="1"
                value={exSeries}
                onChange={(e) => setExSeries(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Reps obj.</span>
              <input
                value={exReps}
                onChange={(e) => setExReps(e.target.value)}
                placeholder="8-10"
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Último kg</span>
              <input
                type="number"
                step="0.5"
                value={exPeso}
                onChange={(e) => setExPeso(e.target.value)}
              />
            </label>
          </div>
          <label className="kairo-field">
            <span className="kairo-label">Notas técnicas</span>
            <textarea
              rows={2}
              value={exNotas}
              onChange={(e) => setExNotas(e.target.value)}
              placeholder="Tempo, pausa o cue técnico"
            />
          </label>
          <button type="submit" className="kairo-btn kairo-btn-primary">
            {editingExercise ? 'Guardar cambios' : 'Añadir al split'}
          </button>
          {editingExercise && (
            <button
              type="button"
              className="kairo-btn kairo-btn-danger kairo-btn-sm"
              onClick={() => handleDeleteExercise(editingExercise.id)}
            >
              <Trash2 size={14} /> Quitar ejercicio
            </button>
          )}
        </form>
      </BottomSheet>

      {/* Sheet opcional para enviar un bloque reutilizable a Horario */}
      <BottomSheet
        open={scheduleSheetOpen && Boolean(activeSplit)}
        title={`Agendar "${activeSplit?.nombre ?? ''}"`}
        onClose={() => setScheduleSheetOpen(false)}
      >
        <form onSubmit={handleSendToSchedule} className="kairo-stack-sm" style={{ gap: 12 }}>
          <div className="kairo-field">
            <span className="kairo-label">Día ({DAY_LABELS_FULL[scheduleDay]})</span>
            <div className="kairo-day-strip" role="radiogroup" aria-label="Elegir día">
              {DAY_LABELS_SHORT.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={scheduleDay === idx}
                  className="kairo-day-pill"
                  style={{ minHeight: 42, borderRadius: 11 }}
                  data-active={scheduleDay === idx}
                  onClick={() => setScheduleDay(idx)}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Hora de inicio</span>
              <input
                type="time"
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Duración (min)</span>
              <input
                type="number"
                min="20"
                step="5"
                value={scheduleDuration}
                onChange={(e) => setScheduleDuration(e.target.value)}
                required
              />
            </label>
          </div>

          <button type="submit" className="kairo-btn kairo-btn-accent">
            <CalendarPlus size={15} /> Enviar a {DAY_LABELS_FULL[scheduleDay]}
          </button>
        </form>
      </BottomSheet>

      {/* Chat conversacional con el Personal Trainer IA */}
      <TrainerChatSheet
        open={chatOpen}
        authUserId={authUserId}
        profile={profile}
        splits={splits}
        allExerciseLogs={allExerciseLogs}
        onClose={() => setChatOpen(false)}
        onOpenProfileGemini={onOpenProfileGemini}
        onSaveBlock={handleSaveBlockFromChat}
      />
    </div>
  );
}
