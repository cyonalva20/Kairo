import {
  AlertTriangle,
  BedDouble,
  CalendarCheck2,
  Check,
  Droplets,
  Flame,
  Footprints,
  Moon,
  Plus,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Timer,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { CATEGORY_META } from '../../components/schedule/scheduleMeta';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { ProgressRing } from '../../components/ui/ProgressRing';
import type {
  DailyHabitLog,
  MealLog,
  ScheduleBlock,
  SleepLog,
  UserProfileRecord,
} from '../../data/models/types';
import { kairoRepos } from '../../data/repositories';
import {
  calcSleepDurationHours,
  createId,
  formatReadableDate,
  formatTimeRange,
  getCurrentTimeHHMM,
  getTodayIso,
} from '../../data/services/dateUtils';

const ACTIVE_SLEEP_KEY = 'kairo_active_sleep_start';

function readActiveSleepStart(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SLEEP_KEY);
  } catch {
    return null;
  }
}

function writeActiveSleepStart(hhmm: string | null) {
  try {
    if (hhmm) localStorage.setItem(ACTIVE_SLEEP_KEY, hhmm);
    else localStorage.removeItem(ACTIVE_SLEEP_KEY);
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

interface HoyScreenProps {
  profile: UserProfileRecord;
  habits: DailyHabitLog;
  sleepLog: SleepLog | null;
  todayMeals: MealLog[];
  todayBlocks: ScheduleBlock[];
  onOpenGrooming: () => void;
  onRefresh: () => Promise<void>;
}

export function HoyScreen({
  profile,
  habits,
  sleepLog,
  todayMeals,
  todayBlocks,
  onOpenGrooming,
  onRefresh,
}: HoyScreenProps) {
  const [sleepSheetOpen, setSleepSheetOpen] = useState(false);
  const [habitGoalsOpen, setHabitGoalsOpen] = useState(false);
  const [aguaMetaInput, setAguaMetaInput] = useState(String(habits.aguaMetaMl));
  const [pasosMetaInput, setPasosMetaInput] = useState(String(habits.pasosMeta));
  const [habitNotasInput, setHabitNotasInput] = useState(habits.notas);
  const [horaDormir, setHoraDormir] = useState(sleepLog?.horaDormir ?? profile.horaDormirObj);
  const [horaDespertar, setHoraDespertar] = useState(
    sleepLog?.horaDespertar ?? profile.horaDespertarObj
  );
  const [calidad, setCalidad] = useState<1 | 2 | 3 | 4 | 5>(sleepLog?.calidad ?? 4);
  const [sleepNotas, setSleepNotas] = useState(sleepLog?.notas ?? '');
  const [goalDormir, setGoalDormir] = useState(profile.horaDormirObj);
  const [goalDespertar, setGoalDespertar] = useState(profile.horaDespertarObj);
  const [syncGoalOnSave, setSyncGoalOnSave] = useState(true);
  const [activeSleepStart, setActiveSleepStart] = useState<string | null>(() =>
    readActiveSleepStart()
  );
  const [sleepFeedback, setSleepFeedback] = useState<string | null>(null);

  const todayIso = getTodayIso();
  const totalKcal = todayMeals.reduce((sum, m) => sum + m.kcal, 0);
  const totalProt = todayMeals.reduce((sum, m) => sum + m.prot, 0);
  const sortedTodayBlocks = [...todayBlocks].sort((a, b) =>
    a.horaInicio.localeCompare(b.horaInicio)
  );
  const completedBlocks = sortedTodayBlocks.filter((b) => b.completed).length;

  const sleepHours = sleepLog
    ? calcSleepDurationHours(sleepLog.horaDormir, sleepLog.horaDespertar)
    : 0;
  const sleepDeficit =
    sleepLog && sleepHours < profile.metaSuenoHoras
      ? Math.round((profile.metaSuenoHoras - sleepHours) * 10) / 10
      : 0;

  // Score diario simple (hábitos + bloques + sueño)
  const habitScoreParts = [
    habits.skincareAM ? 1 : 0,
    habits.skincarePM ? 1 : 0,
    habits.aguaMl >= habits.aguaMetaMl ? 1 : habits.aguaMl / Math.max(1, habits.aguaMetaMl),
    habits.pasos >= habits.pasosMeta ? 1 : habits.pasos / Math.max(1, habits.pasosMeta),
    sleepLog ? Math.min(1, sleepHours / Math.max(1, profile.metaSuenoHoras)) : 0,
  ];
  const dayPct = Math.round(
    (habitScoreParts.reduce((a, b) => a + b, 0) / habitScoreParts.length) * 100
  );

  const showSleepFlash = (msg: string) => {
    setSleepFeedback(msg);
    window.setTimeout(() => {
      setSleepFeedback((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const patchHabits = async (patch: Partial<DailyHabitLog>) => {
    await kairoRepos.habits.upsert({ ...habits, ...patch });
    await onRefresh();
  };

  const handleToggleBlock = async (id: string) => {
    await kairoRepos.schedule.toggleComplete(id);
    await onRefresh();
  };

  // Botón rápido 1/2: "Me dormí ahora"
  const handleSleepNow = async () => {
    const now = getCurrentTimeHHMM();
    writeActiveSleepStart(now);
    setActiveSleepStart(now);
    await kairoRepos.sleep.upsert({
      id: sleepLog?.id ?? createId('slp'),
      fecha: todayIso,
      horaDormir: now,
      horaDespertar: sleepLog?.horaDespertar ?? profile.horaDespertarObj,
      calidad: sleepLog?.calidad ?? 4,
      notas: sleepLog?.notas ?? '',
    });
    await onRefresh();
    showSleepFlash(`Inicio de sueño marcado a las ${now}`);
  };

  // Botón rápido 2/2: "Desperté ahora"
  const handleWakeNow = async () => {
    const now = getCurrentTimeHHMM();
    const start = activeSleepStart ?? sleepLog?.horaDormir ?? profile.horaDormirObj;
    writeActiveSleepStart(null);
    setActiveSleepStart(null);
    await kairoRepos.sleep.upsert({
      id: sleepLog?.id ?? createId('slp'),
      fecha: todayIso,
      horaDormir: start,
      horaDespertar: now,
      calidad: sleepLog?.calidad ?? 4,
      notas: sleepLog?.notas ?? '',
    });
    await onRefresh();
    showSleepFlash(`Despertar guardado a las ${now} (${calcSleepDurationHours(start, now)}h)`);
  };

  // Selector rápido de calidad (1–5 estrellas)
  const handleQuickQuality = async (stars: 1 | 2 | 3 | 4 | 5) => {
    setCalidad(stars);
    await kairoRepos.sleep.upsert({
      id: sleepLog?.id ?? createId('slp'),
      fecha: todayIso,
      horaDormir: sleepLog?.horaDormir ?? profile.horaDormirObj,
      horaDespertar: sleepLog?.horaDespertar ?? profile.horaDespertarObj,
      calidad: stars,
      notas: sleepLog?.notas ?? '',
    });
    await onRefresh();
  };

  const openSleepSheet = () => {
    setHoraDormir(sleepLog?.horaDormir ?? profile.horaDormirObj);
    setHoraDespertar(sleepLog?.horaDespertar ?? profile.horaDespertarObj);
    setCalidad(sleepLog?.calidad ?? 4);
    setSleepNotas(sleepLog?.notas ?? '');
    setGoalDormir(profile.horaDormirObj);
    setGoalDespertar(profile.horaDespertarObj);
    setSyncGoalOnSave(false);
    setSleepSheetOpen(true);
  };

  const handleSaveSleep = async (e: FormEvent) => {
    e.preventDefault();
    const record: SleepLog = {
      id: sleepLog?.id ?? createId('slp'),
      fecha: todayIso,
      horaDormir,
      horaDespertar,
      calidad,
      notas: sleepNotas.trim(),
    };
    await kairoRepos.sleep.upsert(record);

    const goalChanged =
      goalDormir !== profile.horaDormirObj || goalDespertar !== profile.horaDespertarObj;

    if (syncGoalOnSave || goalChanged) {
      await kairoRepos.profile.update({
        horaDormirObj: goalDormir,
        horaDespertarObj: goalDespertar,
      });
      await kairoRepos.schedule.syncSleepBlocks(goalDormir, goalDespertar);
      showSleepFlash('Horario de sueño sincronizado (L–D)');
    }

    setSleepSheetOpen(false);
    await onRefresh();
  };

  const currentStars = sleepLog?.calidad ?? 0;

  return (
    <div className="kairo-screen-enter">
      {/* Hero resumen del día */}
      <section className="kairo-card kairo-card-hero">
        <div className="kairo-row-between">
          <div className="kairo-stack-xs">
            <span className="kairo-eyebrow" style={{ textTransform: 'capitalize' }}>
              {formatReadableDate(todayIso)}
            </span>
            <h1 className="kairo-title-lg">Resumen de hoy</h1>
            <p className="kairo-sub" style={{ maxWidth: 210 }}>
              {completedBlocks} de {sortedTodayBlocks.length} bloques listos ·{' '}
              <span className="tabular">{Math.round(totalProt)}g</span> prot
            </p>
          </div>

          <ProgressRing
            size={92}
            strokeWidth={7}
            value={dayPct}
            max={100}
            color="var(--accent-primary)"
          >
            <span className="tabular" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1 }}>
              {dayPct}%
            </span>
            <span style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 2 }}>
              ritmo
            </span>
          </ProgressRing>
        </div>

        <div className="kairo-grid-2" style={{ marginTop: 4 }}>
          <div
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px 12px',
            }}
          >
            <div className="kairo-row-between">
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Calorías</span>
              <Flame size={14} color="var(--accent-primary)" />
            </div>
            <div className="tabular" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
              {Math.round(totalKcal)}
              <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-tertiary)' }}>
                {' '}
                / {profile.kcalMeta}
              </span>
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px 12px',
            }}
          >
            <div className="kairo-row-between">
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Cardio</span>
              <Timer size={14} color="var(--accent-food)" />
            </div>
            <div className="tabular" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
              {habits.cardioMin}
              <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-tertiary)' }}>
                {' '}
                min
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Sueño y recuperación */}
      <section className="kairo-card">
        <div className="kairo-section-head">
          <div className="kairo-row">
            <Moon size={16} color="var(--accent-sleep)" />
            <h2 className="kairo-title-md">Sueño y recuperación</h2>
          </div>
          <button
            type="button"
            className="kairo-btn kairo-btn-ghost kairo-btn-sm"
            onClick={openSleepSheet}
          >
            {sleepLog ? 'Editar' : 'Registrar'}
          </button>
        </div>

        {/* Botones rápidos de 2 toques */}
        <div className="kairo-grid-2">
          <button
            type="button"
            onClick={handleSleepNow}
            className="kairo-btn kairo-btn-sm"
            style={{
              minHeight: 42,
              background: activeSleepStart ? 'var(--accent-sleep-soft)' : 'var(--bg-elevated)',
              border: activeSleepStart
                ? '1px solid rgba(167, 139, 250, 0.48)'
                : '1px solid var(--border-subtle)',
              color: activeSleepStart ? 'var(--accent-sleep)' : 'var(--text-primary)',
            }}
          >
            <BedDouble size={15} />
            {activeSleepStart ? `Durmiendo · ${activeSleepStart}` : 'Me dormí ahora'}
          </button>

          <button
            type="button"
            onClick={handleWakeNow}
            className="kairo-btn kairo-btn-sm"
            style={{
              minHeight: 42,
              background: activeSleepStart ? 'var(--accent-primary)' : 'var(--bg-elevated)',
              border: activeSleepStart ? 'none' : '1px solid var(--border-subtle)',
              color: activeSleepStart ? '#09090b' : 'var(--text-primary)',
            }}
          >
            <Sunrise size={15} />
            Desperté ahora
          </button>
        </div>

        {sleepFeedback && (
          <div
            className="kairo-badge tabular"
            style={{
              alignSelf: 'flex-start',
              color: 'var(--accent-primary)',
              background: 'var(--accent-primary-soft)',
              borderColor: 'rgba(226, 241, 99, 0.25)',
            }}
          >
            {sleepFeedback}
          </div>
        )}

        {sleepLog ? (
          <div className="kairo-stack-sm">
            <div className="kairo-row-between" style={{ alignItems: 'flex-end' }}>
              <div>
                <div className="tabular" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1 }}>
                  {sleepHours}h
                </div>
                <span className="kairo-sub tabular">
                  {sleepLog.horaDormir} → {sleepLog.horaDespertar} · meta {profile.metaSuenoHoras}h
                </span>
              </div>
              <span className="kairo-badge tabular" style={{ color: 'var(--accent-sleep)' }}>
                Obj {profile.horaDormirObj}–{profile.horaDespertarObj}
              </span>
            </div>

            <ProgressBar
              value={sleepHours}
              max={profile.metaSuenoHoras}
              color={sleepDeficit > 0 ? 'var(--accent-warning)' : 'var(--accent-sleep)'}
            />

            {/* Alerta visual si durmió menos de la meta */}
            {sleepDeficit > 0 && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--accent-warning-soft)',
                  border: '1px solid rgba(251, 191, 36, 0.34)',
                  color: 'var(--accent-warning)',
                  fontSize: 12.5,
                  lineHeight: 1.35,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span className="tabular">
                  Dormiste <strong>{sleepHours}h</strong>, debajo de tu meta de{' '}
                  <strong>{profile.metaSuenoHoras}h</strong> (−{sleepDeficit}h). Prioriza descansar
                  antes hoy.
                </span>
              </div>
            )}

            {/* Selector rápido de calidad (1–5 estrellas) */}
            <div className="kairo-row-between" style={{ paddingTop: 2 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Calidad</span>
              <div className="kairo-row" style={{ gap: 2 }} role="group" aria-label="Calidad de sueño">
                {([1, 2, 3, 4, 5] as const).map((star) => {
                  const filled = star <= currentStars;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => handleQuickQuality(star)}
                      aria-label={`Calidad ${star} de 5`}
                      aria-pressed={filled}
                      style={{
                        minWidth: 36,
                        minHeight: 36,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 10,
                      }}
                    >
                      <Star
                        size={18}
                        fill={filled ? 'var(--accent-primary)' : 'transparent'}
                        color={filled ? 'var(--accent-primary)' : 'var(--text-tertiary)'}
                        strokeWidth={1.8}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {sleepLog.notas && <p className="kairo-sub">{sleepLog.notas}</p>}
          </div>
        ) : (
          <p className="kairo-sub">
            Aún no registras tu descanso de hoy. Usa los botones rápidos arriba para empezar.
          </p>
        )}
      </section>

      {/* Lo que toca hoy (Agenda sincronizada con HorarioScreen) */}
      <section className="kairo-card">
        <div className="kairo-section-head">
          <div className="kairo-row">
            <CalendarCheck2 size={16} color="var(--accent-primary)" />
            <h2 className="kairo-title-md">Lo que toca hoy</h2>
          </div>
          <span className="kairo-badge tabular">
            {completedBlocks} / {sortedTodayBlocks.length}
          </span>
        </div>

        {sortedTodayBlocks.length === 0 ? (
          <p className="kairo-sub">No hay bloques programados para hoy.</p>
        ) : (
          <div className="kairo-stack-sm">
            {sortedTodayBlocks.map((block) => {
              const meta = CATEGORY_META[block.categoria];
              return (
                <button
                  key={block.id}
                  type="button"
                  onClick={() => handleToggleBlock(block.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 11,
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderLeft: `3px solid ${meta.color}`,
                    opacity: block.completed ? 0.56 : 1,
                    transition: 'opacity 0.16s, transform 0.12s',
                  }}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: block.completed ? meta.color : 'transparent',
                      border: block.completed ? 'none' : '1.5px solid var(--border-highlight)',
                      color: '#09090b',
                    }}
                  >
                    {block.completed && <Check size={13} strokeWidth={3} />}
                  </span>

                  <div className="kairo-stack-xs" style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <span
                      style={{
                        fontSize: 13.5,
                        fontWeight: 600,
                        textDecoration: block.completed ? 'line-through' : 'none',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {block.titulo}
                    </span>
                    <span
                      className="tabular"
                      style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}
                    >
                      {formatTimeRange(block.horaInicio, block.duracionMin)}
                    </span>
                  </div>

                  <span
                    className="kairo-badge"
                    style={{
                      background: meta.bg,
                      color: meta.color,
                      borderColor: 'transparent',
                      flexShrink: 0,
                    }}
                  >
                    {meta.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Skincare, Agua y Micro-hábitos */}
      <section className="kairo-card">
        <div className="kairo-section-head">
          <div className="kairo-stack-xs" style={{ gap: 2 }}>
            <span className="kairo-eyebrow">Skincare, Agua y Micro-hábitos</span>
            <span className="kairo-sub tabular" style={{ fontSize: 12 }}>
              {habits.aguaMl} / {habits.aguaMetaMl} ml ·{' '}
              {habits.skincareAM && habits.skincarePM
                ? 'Skincare completo'
                : habits.skincareAM
                  ? 'Falta PM'
                  : habits.skincarePM
                    ? 'Falta AM'
                    : 'Skincare pendiente'}
            </span>
          </div>
          <div className="kairo-row" style={{ gap: 6 }}>
            <button
              type="button"
              className="kairo-badge"
              onClick={onOpenGrooming}
              style={{
                color: 'var(--accent-primary)',
                background: 'var(--accent-primary-soft)',
                borderColor: 'rgba(226, 241, 99, 0.25)',
              }}
            >
              <Sparkles size={11} /> Grooming
            </button>
            <button
              type="button"
              className="kairo-badge"
              onClick={() => {
                setAguaMetaInput(String(habits.aguaMetaMl));
                setPasosMetaInput(String(habits.pasosMeta));
                setHabitNotasInput(habits.notas);
                setHabitGoalsOpen(true);
              }}
            >
              Metas
            </button>
          </div>
        </div>

        {/* Skincare AM / PM */}
        <div className="kairo-grid-2">
          <button
            type="button"
            className="kairo-card kairo-card-compact"
            onClick={() => patchHabits({ skincareAM: !habits.skincareAM })}
            style={{
              textAlign: 'left',
              background: habits.skincareAM ? 'var(--accent-primary-soft)' : 'var(--bg-elevated)',
              borderColor: habits.skincareAM
                ? 'rgba(226, 241, 99, 0.35)'
                : 'var(--border-subtle)',
            }}
          >
            <div className="kairo-row-between">
              <Sun
                size={16}
                color={habits.skincareAM ? 'var(--accent-primary)' : 'var(--text-tertiary)'}
              />
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 999,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: habits.skincareAM ? 'var(--accent-primary)' : 'transparent',
                  border: habits.skincareAM ? 'none' : '1px solid var(--border-strong)',
                  color: '#09090b',
                }}
              >
                {habits.skincareAM && <Check size={13} strokeWidth={3} />}
              </span>
            </div>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Skincare AM</span>
          </button>

          <button
            type="button"
            className="kairo-card kairo-card-compact"
            onClick={() => patchHabits({ skincarePM: !habits.skincarePM })}
            style={{
              textAlign: 'left',
              background: habits.skincarePM ? 'var(--accent-sleep-soft)' : 'var(--bg-elevated)',
              borderColor: habits.skincarePM
                ? 'rgba(167, 139, 250, 0.35)'
                : 'var(--border-subtle)',
            }}
          >
            <div className="kairo-row-between">
              <Moon
                size={16}
                color={habits.skincarePM ? 'var(--accent-sleep)' : 'var(--text-tertiary)'}
              />
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 999,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: habits.skincarePM ? 'var(--accent-sleep)' : 'transparent',
                  border: habits.skincarePM ? 'none' : '1px solid var(--border-strong)',
                  color: '#09090b',
                }}
              >
                {habits.skincarePM && <Check size={13} strokeWidth={3} />}
              </span>
            </div>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Skincare PM</span>
          </button>
        </div>

        {/* Agua */}
        <div
          className="kairo-card kairo-card-compact"
          style={{ background: 'var(--bg-elevated)' }}
        >
          <div className="kairo-row-between">
            <div className="kairo-row">
              <Droplets size={16} color="var(--accent-water)" />
              <span style={{ fontSize: 14, fontWeight: 600 }}>Hidratación</span>
            </div>
            <span className="tabular" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {(habits.aguaMl / 1000).toFixed(2)} L
            </span>
          </div>
          <ProgressBar
            value={habits.aguaMl}
            max={habits.aguaMetaMl}
            color="var(--accent-water)"
          />
          <div className="kairo-row" style={{ gap: 8 }}>
            <button
              type="button"
              className="kairo-btn kairo-btn-ghost kairo-btn-sm"
              style={{ flex: 1 }}
              onClick={() => patchHabits({ aguaMl: Math.max(0, habits.aguaMl - 250) })}
            >
              −250 ml
            </button>
            <button
              type="button"
              className="kairo-btn kairo-btn-primary kairo-btn-sm"
              style={{ flex: 1 }}
              onClick={() => patchHabits({ aguaMl: habits.aguaMl + 250 })}
            >
              <Plus size={14} /> 250 ml
            </button>
            <button
              type="button"
              className="kairo-btn kairo-btn-ghost kairo-btn-sm"
              style={{ flex: 1 }}
              onClick={() => patchHabits({ aguaMl: habits.aguaMl + 500 })}
            >
              +500 ml
            </button>
          </div>
        </div>

        {/* Pasos y Cardio */}
        <div className="kairo-grid-2">
          <div
            className="kairo-card kairo-card-compact"
            style={{ background: 'var(--bg-elevated)' }}
          >
            <div className="kairo-row-between">
              <Footprints size={15} color="var(--text-secondary)" />
              <div className="kairo-row" style={{ gap: 4 }}>
                <button
                  type="button"
                  className="kairo-badge tabular"
                  onClick={() => patchHabits({ pasos: Math.max(0, habits.pasos - 1000) })}
                >
                  −1k
                </button>
                <button
                  type="button"
                  className="kairo-badge tabular"
                  onClick={() => patchHabits({ pasos: habits.pasos + 1000 })}
                >
                  +1k
                </button>
              </div>
            </div>
            <div className="tabular" style={{ fontSize: 19, fontWeight: 700 }}>
              {habits.pasos.toLocaleString('es-ES')}
            </div>
            <ProgressBar
              value={habits.pasos}
              max={habits.pasosMeta}
              color="var(--text-primary)"
            />
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              Meta {habits.pasosMeta.toLocaleString('es-ES')} pasos
            </span>
          </div>

          <div
            className="kairo-card kairo-card-compact"
            style={{ background: 'var(--bg-elevated)' }}
          >
            <div className="kairo-row-between">
              <Timer size={15} color="var(--accent-food)" />
              <div className="kairo-row" style={{ gap: 4 }}>
                <button
                  type="button"
                  className="kairo-badge tabular"
                  onClick={() => patchHabits({ cardioMin: Math.max(0, habits.cardioMin - 10) })}
                >
                  −10m
                </button>
                <button
                  type="button"
                  className="kairo-badge tabular"
                  onClick={() => patchHabits({ cardioMin: habits.cardioMin + 10 })}
                >
                  +10m
                </button>
              </div>
            </div>
            <div className="tabular" style={{ fontSize: 19, fontWeight: 700 }}>
              {habits.cardioMin} min
            </div>
            <ProgressBar value={habits.cardioMin} max={40} color="var(--accent-food)" />
            <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              Zona 2 / caminata
            </span>
          </div>
        </div>

        {habits.notas && (
          <div
            style={{
              padding: '9px 11px',
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-subtle)',
              fontSize: 12,
              color: 'var(--text-secondary)',
              lineHeight: 1.38,
            }}
          >
            <strong style={{ color: 'var(--text-primary)' }}>Recordatorio: </strong>
            {habits.notas}
          </div>
        )}
      </section>

      {/* Sheet metas y nota de micro-hábitos */}
      <BottomSheet
        open={habitGoalsOpen}
        title="Metas de hidratación y hábitos"
        onClose={() => setHabitGoalsOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await patchHabits({
              aguaMetaMl: Math.max(500, Number(aguaMetaInput) || 3000),
              pasosMeta: Math.max(1000, Number(pasosMetaInput) || 10000),
              notas: habitNotasInput.trim(),
            });
            setHabitGoalsOpen(false);
          }}
          className="kairo-stack-sm"
          style={{ gap: 12 }}
        >
          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Meta de agua (ml)</span>
              <input
                type="number"
                step="100"
                min="500"
                value={aguaMetaInput}
                onChange={(e) => setAguaMetaInput(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Meta de pasos</span>
              <input
                type="number"
                step="500"
                min="1000"
                value={pasosMetaInput}
                onChange={(e) => setPasosMetaInput(e.target.value)}
                required
              />
            </label>
          </div>
          <label className="kairo-field">
            <span className="kairo-label">Recordatorio del día (ej. skincare / grooming)</span>
            <textarea
              rows={2}
              value={habitNotasInput}
              onChange={(e) => setHabitNotasInput(e.target.value)}
              placeholder="Ej. Aplicar FPS reaplicación al mediodía"
            />
          </label>
          <button type="submit" className="kairo-btn kairo-btn-accent">
            Guardar metas
          </button>
        </form>
      </BottomSheet>

      {/* Sheet registro de sueño + sincronización de objetivo semanal */}
      <BottomSheet
        open={sleepSheetOpen}
        title="Registro y meta de sueño"
        onClose={() => setSleepSheetOpen(false)}
      >
        <form onSubmit={handleSaveSleep} className="kairo-stack-sm" style={{ gap: 12 }}>
          <span className="kairo-eyebrow">Descanso de hoy</span>
          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Hora de dormir</span>
              <input
                type="time"
                value={horaDormir}
                onChange={(e) => setHoraDormir(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Hora de despertar</span>
              <input
                type="time"
                value={horaDespertar}
                onChange={(e) => setHoraDespertar(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="kairo-field">
            <span className="kairo-label">Calidad percibida (1–5 estrellas)</span>
            <div className="kairo-row" style={{ gap: 6 }}>
              {([1, 2, 3, 4, 5] as const).map((n) => {
                const active = n <= calidad;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCalidad(n)}
                    className="kairo-btn kairo-btn-sm"
                    style={{
                      flex: 1,
                      background: active ? 'var(--accent-primary-soft)' : 'var(--bg-elevated)',
                      border: active
                        ? '1px solid rgba(226, 241, 99, 0.35)'
                        : '1px solid var(--border-subtle)',
                    }}
                    aria-label={`${n} estrellas`}
                  >
                    <Star
                      size={16}
                      fill={active ? 'var(--accent-primary)' : 'transparent'}
                      color={active ? 'var(--accent-primary)' : 'var(--text-tertiary)'}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">Notas</span>
            <textarea
              rows={2}
              value={sleepNotas}
              onChange={(e) => setSleepNotas(e.target.value)}
              placeholder="Ej. Sin pantallas 45 min antes"
            />
          </label>

          <div
            className="kairo-card kairo-card-compact"
            style={{ background: 'var(--bg-elevated)', gap: 10, marginTop: 2 }}
          >
            <div className="kairo-row-between">
              <span className="kairo-eyebrow">Objetivo semanal (L–D)</span>
              <span className="kairo-badge tabular">
                {calcSleepDurationHours(goalDormir, goalDespertar)}h / noche
              </span>
            </div>
            <div className="kairo-grid-2">
              <label className="kairo-field">
                <span className="kairo-label">Dormir obj.</span>
                <input
                  type="time"
                  value={goalDormir}
                  onChange={(e) => {
                    setGoalDormir(e.target.value);
                    setSyncGoalOnSave(true);
                  }}
                />
              </label>
              <label className="kairo-field">
                <span className="kairo-label">Despertar obj.</span>
                <input
                  type="time"
                  value={goalDespertar}
                  onChange={(e) => {
                    setGoalDespertar(e.target.value);
                    setSyncGoalOnSave(true);
                  }}
                />
              </label>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.35 }}>
              Al cambiar este horario se sincronizará automáticamente el bloque de sueño en todos
              los días de Horario.
            </span>
          </div>

          <button type="submit" className="kairo-btn kairo-btn-primary">
            Guardar descanso ({calcSleepDurationHours(horaDormir, horaDespertar)}h)
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
