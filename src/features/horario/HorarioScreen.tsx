import { AlertTriangle, Check, Moon, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { CATEGORY_META, SOURCE_LABELS } from '../../components/schedule/scheduleMeta';
import { BottomSheet } from '../../components/ui/BottomSheet';
import type { ScheduleBlock, ScheduleCategory } from '../../data/models/types';
import { kairoRepos } from '../../data/repositories';
import {
  createId,
  DAY_LABELS_FULL,
  DAY_LABELS_SHORT,
  formatTimeRange,
  getMondayBasedDayIndex,
} from '../../data/services/dateUtils';
import {
  findScheduleCollisions,
  isSleepSyncBlock,
  parseTimeToMinutes,
} from '../../data/services/scheduleUtils';

interface HorarioScreenProps {
  allBlocks: ScheduleBlock[];
  onRefresh: () => Promise<void>;
}

export function HorarioScreen({ allBlocks, onRefresh }: HorarioScreenProps) {
  const todayIdx = getMondayBasedDayIndex();
  const [selectedDay, setSelectedDay] = useState(todayIdx);
  const [sheetOpen, setSheetOpen] = useState(false);

  // null = creando nuevo bloque; objeto = editando bloque existente
  const [editingBlock, setEditingBlock] = useState<ScheduleBlock | null>(null);
  const [titulo, setTitulo] = useState('');
  const [diaSemana, setDiaSemana] = useState(todayIdx);
  const [horaInicio, setHoraInicio] = useState('10:00');
  const [duracionMin, setDuracionMin] = useState('45');
  const [categoria, setCategoria] = useState<ScheduleCategory>('proyecto');
  const [confirmOverlap, setConfirmOverlap] = useState(false);

  const dayBlocks = allBlocks
    .filter((b) => b.diaSemana === selectedDay)
    .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));

  const completedCount = dayBlocks.filter((b) => b.completed).length;

  const parsedDuration = Math.max(10, Number(duracionMin) || 30);

  // Validación reactiva de colisiones (incluye bloques nocturnos como sueño)
  const collisions = useMemo(() => {
    if (!sheetOpen) return [];
    return findScheduleCollisions(
      {
        id: editingBlock?.id,
        diaSemana,
        horaInicio,
        duracionMin: parsedDuration,
      },
      allBlocks
    );
  }, [sheetOpen, editingBlock?.id, diaSemana, horaInicio, parsedDuration, allBlocks]);

  const hasCollisions = collisions.length > 0;
  const crossesMidnight = parseTimeToMinutes(horaInicio) + parsedDuration > 1440;

  const openCreateSheet = () => {
    setEditingBlock(null);
    setTitulo('');
    setDiaSemana(selectedDay);
    setHoraInicio('10:00');
    setDuracionMin('45');
    setCategoria('proyecto');
    setConfirmOverlap(false);
    setSheetOpen(true);
  };

  const openEditSheet = (block: ScheduleBlock) => {
    setEditingBlock(block);
    setTitulo(block.titulo);
    setDiaSemana(block.diaSemana);
    setHoraInicio(block.horaInicio);
    setDuracionMin(String(block.duracionMin));
    setCategoria(block.categoria);
    setConfirmOverlap(false);
    setSheetOpen(true);
  };

  const handleToggle = async (id: string) => {
    await kairoRepos.schedule.toggleComplete(id);
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await kairoRepos.schedule.remove(id);
    if (editingBlock?.id === id) {
      setSheetOpen(false);
      setEditingBlock(null);
    }
    await onRefresh();
  };

  const handleSaveBlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) return;

    // Si hay colisión y aún no confirmó explícitamente, exige confirmación visual
    if (hasCollisions && !confirmOverlap) {
      setConfirmOverlap(true);
      return;
    }

    const blockToSave: ScheduleBlock = editingBlock
      ? {
          ...editingBlock,
          diaSemana,
          horaInicio,
          duracionMin: parsedDuration,
          titulo: titulo.trim(),
          categoria,
        }
      : {
          id: createId('sch'),
          diaSemana,
          horaInicio,
          duracionMin: parsedDuration,
          titulo: titulo.trim(),
          categoria,
          source: 'manual',
          completed: false,
        };

    await kairoRepos.schedule.upsert(blockToSave);

    // Si se movió el bloque a otro día, cambiamos la vista para seguir viéndolo
    setSelectedDay(diaSemana);
    setSheetOpen(false);
    setEditingBlock(null);
    setConfirmOverlap(false);
    await onRefresh();
  };

  const resetOverlapConfirmation = () => {
    if (confirmOverlap) setConfirmOverlap(false);
  };

  const totalMinExcludingSleep = dayBlocks
    .filter((b) => !isSleepSyncBlock(b))
    .reduce((s, b) => s + b.duracionMin, 0);

  return (
    <div className="kairo-screen-enter">
      <div className="kairo-section-head">
        <div className="kairo-stack-xs" style={{ gap: 2 }}>
          <span className="kairo-eyebrow">Semana</span>
          <h1 className="kairo-title-lg">{DAY_LABELS_FULL[selectedDay]}</h1>
        </div>
        <button
          type="button"
          className="kairo-btn kairo-btn-primary kairo-btn-sm"
          onClick={openCreateSheet}
        >
          <Plus size={15} /> Bloque
        </button>
      </div>

      {/* Selector de día L–D */}
      <div className="kairo-day-strip" role="tablist" aria-label="Días de la semana">
        {DAY_LABELS_SHORT.map((label, idx) => {
          const isActive = selectedDay === idx;
          const isToday = idx === todayIdx;
          const hasBlocks = allBlocks.some((b) => b.diaSemana === idx);
          return (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={isActive}
              className="kairo-day-pill"
              data-active={isActive}
              onClick={() => setSelectedDay(idx)}
            >
              <span style={{ fontSize: 13, fontWeight: 700 }}>{label}</span>
              <span
                className="kairo-day-pill-dot"
                style={{
                  opacity: isToday ? 1 : hasBlocks ? 0.35 : 0,
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Estado rápido del día */}
      <div className="kairo-card kairo-card-compact">
        <div className="kairo-row-between">
          <span className="kairo-sub">
            {completedCount} de {dayBlocks.length} bloques completados
          </span>
          <span className="kairo-badge tabular">{totalMinExcludingSleep} min activos</span>
        </div>
      </div>

      {/* Grilla / timeline vertical móvil */}
      <div className="kairo-stack-sm">
        {dayBlocks.length === 0 ? (
          <div className="kairo-card" style={{ textAlign: 'center', padding: '28px 18px' }}>
            <p className="kairo-sub">Sin bloques para {DAY_LABELS_FULL[selectedDay]}.</p>
            <button
              type="button"
              className="kairo-btn kairo-btn-ghost kairo-btn-sm"
              style={{ alignSelf: 'center' }}
              onClick={openCreateSheet}
            >
              <Plus size={14} /> Agregar primer bloque
            </button>
          </div>
        ) : (
          dayBlocks.map((block) => {
            const meta = CATEGORY_META[block.categoria];
            const overnight = parseTimeToMinutes(block.horaInicio) + block.duracionMin > 1440;
            const syncedSleep = isSleepSyncBlock(block);
            return (
              <div
                key={block.id}
                className="kairo-card kairo-card-compact"
                style={{
                  borderLeft: `3px solid ${meta.color}`,
                  opacity: block.completed ? 0.62 : 1,
                }}
              >
                <div className="kairo-row-between" style={{ alignItems: 'flex-start' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 12,
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <button
                      type="button"
                      aria-label={
                        block.completed ? 'Marcar como pendiente' : 'Marcar como completado'
                      }
                      onClick={() => handleToggle(block.id)}
                      style={{
                        width: 24,
                        height: 24,
                        marginTop: 2,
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
                      {block.completed && <Check size={14} strokeWidth={3} />}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditSheet(block)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        textAlign: 'left',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <span
                        className="tabular"
                        style={{ fontSize: 11.5, color: 'var(--text-tertiary)', fontWeight: 500 }}
                      >
                        {formatTimeRange(block.horaInicio, block.duracionMin)}
                        {overnight ? ' (+1d)' : ''} ·{' '}
                        {overnight
                          ? `${Math.round((block.duracionMin / 60) * 10) / 10}h`
                          : `${block.duracionMin} min`}
                      </span>
                      <span
                        style={{
                          fontSize: 14.5,
                          fontWeight: 600,
                          textDecoration: block.completed ? 'line-through' : 'none',
                        }}
                      >
                        {block.titulo}
                      </span>
                      <div className="kairo-row" style={{ gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                        <span
                          className="kairo-badge"
                          style={{
                            background: meta.bg,
                            color: meta.color,
                            borderColor: 'transparent',
                          }}
                        >
                          {syncedSleep && <Moon size={10} />}
                          {meta.label}
                        </span>
                        <span className="kairo-badge">
                          {syncedSleep ? 'Sync perfil' : SOURCE_LABELS[block.source]}
                        </span>
                      </div>
                    </button>
                  </div>

                  <div className="kairo-row" style={{ gap: 0, flexShrink: 0 }}>
                    <button
                      type="button"
                      aria-label="Editar bloque"
                      onClick={() => openEditSheet(block)}
                      style={{
                        minWidth: 34,
                        minHeight: 34,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Eliminar bloque"
                      onClick={() => handleDelete(block.id)}
                      style={{
                        minWidth: 34,
                        minHeight: 34,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-tertiary)',
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* BottomSheet crear / editar + mover de día + alerta de colisiones */}
      <BottomSheet
        open={sheetOpen}
        title={editingBlock ? 'Editar bloque' : `Nuevo bloque · ${DAY_LABELS_FULL[diaSemana]}`}
        onClose={() => {
          setSheetOpen(false);
          setConfirmOverlap(false);
        }}
      >
        <form onSubmit={handleSaveBlock} className="kairo-stack-sm" style={{ gap: 12 }}>
          <label className="kairo-field">
            <span className="kairo-label">Título</span>
            <input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej. Lectura técnica"
              required
            />
          </label>

          {/* Selector de día L–D para crear o mover bloque */}
          <div className="kairo-field">
            <span className="kairo-label">Día ({DAY_LABELS_FULL[diaSemana]})</span>
            <div className="kairo-day-strip" role="radiogroup" aria-label="Elegir día">
              {DAY_LABELS_SHORT.map((label, idx) => {
                const active = diaSemana === idx;
                return (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className="kairo-day-pill"
                    style={{ minHeight: 42, borderRadius: 11 }}
                    data-active={active}
                    onClick={() => {
                      setDiaSemana(idx);
                      resetOverlapConfirmation();
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Hora inicio</span>
              <input
                type="time"
                value={horaInicio}
                onChange={(e) => {
                  setHoraInicio(e.target.value);
                  resetOverlapConfirmation();
                }}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Duración (min)</span>
              <input
                type="number"
                min="10"
                step="5"
                value={duracionMin}
                onChange={(e) => {
                  setDuracionMin(e.target.value);
                  resetOverlapConfirmation();
                }}
                required
              />
            </label>
          </div>

          <div className="kairo-row-between" style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
            <span className="tabular">
              Rango: {formatTimeRange(horaInicio, parsedDuration)}
              {crossesMidnight ? ' (cruza medianoche)' : ''}
            </span>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">Categoría</span>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as ScheduleCategory)}
            >
              {(Object.keys(CATEGORY_META) as ScheduleCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </label>

          {/* Alerta clara de colisiones horarias */}
          {hasCollisions && (
            <div
              role="alert"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '12px 13px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-warning-soft)',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                color: 'var(--accent-warning)',
              }}
            >
              <div className="kairo-row" style={{ gap: 8 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>
                  {collisions.length === 1
                    ? 'Colisión de horario detectada'
                    : `${collisions.length} colisiones de horario detectadas`}
                </span>
              </div>

              <div className="kairo-stack-xs" style={{ gap: 5 }}>
                {collisions.map(({ block, fromPreviousDay }) => {
                  const meta = CATEGORY_META[block.categoria];
                  const isSleepCollision = block.categoria === 'sueno';
                  return (
                    <div
                      key={block.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12,
                        color: 'var(--text-primary)',
                        background: 'rgba(9, 9, 11, 0.42)',
                        padding: '7px 10px',
                        borderRadius: 9,
                      }}
                    >
                      <div className="kairo-stack-xs" style={{ gap: 1, minWidth: 0 }}>
                        <span
                          style={{
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isSleepCollision ? `☾ ${block.titulo}` : block.titulo}
                        </span>
                        <span className="tabular" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          {formatTimeRange(block.horaInicio, block.duracionMin)}
                          {fromPreviousDay ? ' (noche anterior)' : ''}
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
                    </div>
                  );
                })}
              </div>

              <span style={{ fontSize: 11.5, color: 'rgba(251, 191, 36, 0.9)', lineHeight: 1.35 }}>
                {confirmOverlap
                  ? 'Presiona "Confirmar solapamiento" para guardar de todos modos o ajusta la hora.'
                  : 'Ajusta el horario para evitar el cruce, o guarda para confirmar.'}
              </span>
            </div>
          )}

          {hasCollisions ? (
            <div className="kairo-grid-2" style={{ marginTop: 2 }}>
              <button
                type="button"
                className="kairo-btn kairo-btn-ghost"
                onClick={() => {
                  setSheetOpen(false);
                  setConfirmOverlap(false);
                }}
              >
                Ajustar después
              </button>
              <button
                type="submit"
                className="kairo-btn"
                style={{
                  background: 'var(--accent-warning)',
                  color: '#09090b',
                }}
              >
                {confirmOverlap ? 'Confirmar solapamiento' : 'Guardar igual'}
              </button>
            </div>
          ) : (
            <button type="submit" className="kairo-btn kairo-btn-primary">
              {editingBlock ? 'Guardar cambios' : 'Agregar bloque'}
            </button>
          )}

          {editingBlock && (
            <button
              type="button"
              className="kairo-btn kairo-btn-danger kairo-btn-sm"
              onClick={() => handleDelete(editingBlock.id)}
            >
              <Trash2 size={14} /> Eliminar bloque
            </button>
          )}
        </form>
      </BottomSheet>
    </div>
  );
}
