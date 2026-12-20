import { Check, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { MealOrigin, MealPlanSlot } from '../../data/models/types';
import type {
  AnalyzedFoodItem,
  ConfidenceLevel,
} from '../../data/services/nutritionAgent';

interface FoodReviewCardProps {
  initialItems: AnalyzedFoodItem[];
  confianza: ConfidenceLevel;
  notaConfianza?: string;
  previewDataUrl?: string;
  origen: MealOrigin;
  slots: MealPlanSlot[];
  defaultSlotId?: string;
  modeLabel?: 'live' | 'mock';
  onConfirm: (items: AnalyzedFoodItem[], targetSlotId: string, origen: MealOrigin) => Promise<void>;
  onCancel?: () => void;
}

const CONFIDENCE_STYLE: Record<
  ConfidenceLevel,
  { label: string; color: string; bg: string }
> = {
  alta: { label: 'Confianza alta', color: 'var(--accent-food)', bg: 'var(--accent-food-soft)' },
  media: {
    label: 'Confianza media',
    color: 'var(--accent-warning)',
    bg: 'var(--accent-warning-soft)',
  },
  baja: {
    label: 'Confianza baja',
    color: 'var(--accent-expense)',
    bg: 'var(--accent-expense-soft)',
  },
};

export function FoodReviewCard({
  initialItems,
  confianza,
  notaConfianza,
  previewDataUrl,
  origen,
  slots,
  defaultSlotId,
  modeLabel,
  onConfirm,
  onCancel,
}: FoodReviewCardProps) {
  const [items, setItems] = useState<AnalyzedFoodItem[]>(initialItems);
  const [targetSlotId, setTargetSlotId] = useState(defaultSlotId || slots[0]?.id || '');
  const [saving, setSaving] = useState(false);

  const selectedSlot = slots.find((s) => s.id === targetSlotId) ?? slots[0];
  const conf = CONFIDENCE_STYLE[confianza];

  const totals = items.reduce(
    (acc, it) => ({
      gramos: acc.gramos + it.gramos,
      kcal: acc.kcal + it.kcal,
      prot: acc.prot + it.prot,
      carb: acc.carb + it.carb,
      grasa: acc.grasa + it.grasa,
    }),
    { gramos: 0, kcal: 0, prot: 0, carb: 0, grasa: 0 }
  );

  const updateItem = (id: string, patch: Partial<AnalyzedFoodItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleConfirm = async () => {
    if (items.length === 0 || !selectedSlot) return;
    setSaving(true);
    try {
      await onConfirm(items, selectedSlot.id, origen);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="kairo-card kairo-card-compact"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        gap: 10,
      }}
    >
      {/* Cabecera: confianza + origen */}
      <div className="kairo-row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <span
          className="kairo-badge"
          style={{
            background: conf.bg,
            color: conf.color,
            borderColor: 'transparent',
          }}
        >
          <ShieldCheck size={12} />
          {conf.label}
        </span>

        <div className="kairo-row" style={{ gap: 6 }}>
          {modeLabel && (
            <span className="kairo-badge">{modeLabel === 'live' ? 'Gemini' : 'Demo'}</span>
          )}
          <span className="kairo-badge" style={{ textTransform: 'capitalize' }}>
            {origen}
          </span>
        </div>
      </div>

      {previewDataUrl && (
        <img
          src={previewDataUrl}
          alt="Comida analizada"
          style={{
            width: '100%',
            maxHeight: 150,
            objectFit: 'cover',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-subtle)',
          }}
        />
      )}

      {notaConfianza && (
        <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
          {notaConfianza}
        </p>
      )}

      {/* Lista editable de alimentos */}
      <div className="kairo-stack-sm" style={{ gap: 8 }}>
        {items.map((item) => (
          <div
            key={item.id}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="kairo-row" style={{ gap: 6 }}>
              <input
                value={item.nombre}
                onChange={(e) => updateItem(item.id, { nombre: e.target.value })}
                aria-label="Nombre del alimento"
                style={{ padding: '8px 10px', fontSize: 13.5, fontWeight: 600 }}
              />
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  aria-label="Quitar alimento"
                  style={{ color: 'var(--text-tertiary)', padding: 6, flexShrink: 0 }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                gap: 5,
              }}
            >
              <label className="kairo-field" style={{ gap: 3 }}>
                <span style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>g</span>
                <input
                  type="number"
                  value={item.gramos}
                  onChange={(e) => updateItem(item.id, { gramos: Number(e.target.value) || 0 })}
                  style={{ padding: '6px 6px', fontSize: 12.5, textAlign: 'center' }}
                  className="tabular"
                />
              </label>
              <label className="kairo-field" style={{ gap: 3 }}>
                <span style={{ fontSize: 10, color: 'var(--accent-food)' }}>kcal</span>
                <input
                  type="number"
                  value={item.kcal}
                  onChange={(e) => updateItem(item.id, { kcal: Number(e.target.value) || 0 })}
                  style={{ padding: '6px 6px', fontSize: 12.5, textAlign: 'center' }}
                  className="tabular"
                />
              </label>
              <label className="kairo-field" style={{ gap: 3 }}>
                <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>P</span>
                <input
                  type="number"
                  value={item.prot}
                  onChange={(e) => updateItem(item.id, { prot: Number(e.target.value) || 0 })}
                  style={{ padding: '6px 6px', fontSize: 12.5, textAlign: 'center' }}
                  className="tabular"
                />
              </label>
              <label className="kairo-field" style={{ gap: 3 }}>
                <span style={{ fontSize: 10, color: 'var(--accent-carb)' }}>C</span>
                <input
                  type="number"
                  value={item.carb}
                  onChange={(e) => updateItem(item.id, { carb: Number(e.target.value) || 0 })}
                  style={{ padding: '6px 6px', fontSize: 12.5, textAlign: 'center' }}
                  className="tabular"
                />
              </label>
              <label className="kairo-field" style={{ gap: 3 }}>
                <span style={{ fontSize: 10, color: 'var(--accent-fat)' }}>G</span>
                <input
                  type="number"
                  value={item.grasa}
                  onChange={(e) => updateItem(item.id, { grasa: Number(e.target.value) || 0 })}
                  style={{ padding: '6px 6px', fontSize: 12.5, textAlign: 'center' }}
                  className="tabular"
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      {/* Total */}
      <div
        className="kairo-row-between tabular"
        style={{
          fontSize: 12,
          padding: '7px 10px',
          borderRadius: 9,
          background: 'rgba(255,255,255,0.04)',
        }}
      >
        <span style={{ color: 'var(--text-secondary)' }}>Total ({Math.round(totals.gramos)}g)</span>
        <span style={{ fontWeight: 700 }}>
          {Math.round(totals.kcal)} kcal · {Math.round(totals.prot)}P · {Math.round(totals.carb)}C ·{' '}
          {Math.round(totals.grasa)}G
        </span>
      </div>

      {/* Selector de comida destino */}
      <label className="kairo-field">
        <span className="kairo-label">Sumar a</span>
        <select
          value={targetSlotId}
          onChange={(e) => setTargetSlotId(e.target.value)}
          style={{ padding: '10px 12px', fontSize: 13.5 }}
        >
          {slots.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre} ({s.horaSugerida})
            </option>
          ))}
        </select>
      </label>

      <div className="kairo-row" style={{ gap: 8 }}>
        {onCancel && (
          <button
            type="button"
            className="kairo-btn kairo-btn-ghost kairo-btn-sm"
            onClick={onCancel}
            disabled={saving}
          >
            Descartar
          </button>
        )}
        <button
          type="button"
          className="kairo-btn kairo-btn-accent kairo-btn-sm"
          style={{ flex: 1, minHeight: 42 }}
          onClick={handleConfirm}
          disabled={saving || items.length === 0 || !selectedSlot}
        >
          {saving ? (
            'Guardando…'
          ) : (
            <>
              <Plus size={14} />
              Sumar a {selectedSlot?.nombre ?? 'comida'}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export function FoodSavedBadge({ slotName }: { slotName: string }) {
  return (
    <div
      className="kairo-badge"
      style={{
        color: 'var(--accent-food)',
        background: 'var(--accent-food-soft)',
        borderColor: 'rgba(52, 211, 153, 0.25)',
      }}
    >
      <Check size={12} /> Sumado a {slotName}
    </div>
  );
}
