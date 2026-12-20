import {
  Camera,
  ImagePlus,
  Loader2,
  MessageSquareText,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { ProgressRing } from '../../components/ui/ProgressRing';
import type {
  MealLog,
  MealOrigin,
  MealPlanSlot,
  UserProfileRecord,
} from '../../data/models/types';
import { kairoRepos } from '../../data/repositories';
import { createId, getTodayIso } from '../../data/services/dateUtils';
import {
  fileToResizedBase64,
  isGeminiConfigured,
  type GeminiExecutionMode,
} from '../../data/services/geminiClient';
import {
  analyzeFoodInput,
  type AnalyzedFoodItem,
  type FoodAnalysisResult,
  type NutritionPlanResult,
} from '../../data/services/nutritionAgent';
import { FoodReviewCard } from './FoodReviewCard';
import { NutritionChatSheet } from './NutritionChatSheet';

interface MacrosScreenProps {
  profile: UserProfileRecord;
  slots: MealPlanSlot[];
  todayMeals: MealLog[];
  onRefresh: () => Promise<void>;
}

interface PendingReview {
  analisis: FoodAnalysisResult;
  origen: MealOrigin;
  mode: GeminiExecutionMode;
  previewDataUrl?: string;
  defaultSlotId: string;
}

export function MacrosScreen({ profile, slots, todayMeals, onRefresh }: MacrosScreenProps) {
  // Sheet manual
  const [manualSheetOpen, setManualSheetOpen] = useState(false);
  const [slotId, setSlotId] = useState(slots[0]?.id ?? '');
  const [descripcion, setDescripcion] = useState('');
  const [gramos, setGramos] = useState('300');
  const [kcal, setKcal] = useState('');
  const [prot, setProt] = useState('');
  const [carb, setCarb] = useState('');
  const [grasa, setGrasa] = useState('');

  // Chat con el Nutricionista IA
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMode, setChatMode] = useState<'chat' | 'onboarding'>('chat');

  // Registro rápido multimodal (Foto o Texto) + revisión editable
  const [quickSheetMode, setQuickSheetMode] = useState<'foto' | 'texto' | null>(null);
  const [quickText, setQuickText] = useState('');
  const [quickSlotId, setQuickSlotId] = useState(slots[0]?.id ?? '');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [statusFlash, setStatusFlash] = useState<string | null>(null);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  const aiActive = isGeminiConfigured();

  const totals = todayMeals.reduce(
    (acc, m) => ({
      kcal: acc.kcal + m.kcal,
      prot: acc.prot + m.prot,
      carb: acc.carb + m.carb,
      grasa: acc.grasa + m.grasa,
    }),
    { kcal: 0, prot: 0, carb: 0, grasa: 0 }
  );

  const kcalLeft = Math.max(0, profile.kcalMeta - totals.kcal);

  const flash = (msg: string) => {
    setStatusFlash(msg);
    window.setTimeout(() => {
      setStatusFlash((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const openManualAdd = (targetSlotId: string) => {
    setSlotId(targetSlotId || slots[0]?.id || '');
    setDescripcion('');
    setGramos('300');
    setKcal('');
    setProt('');
    setCarb('');
    setGrasa('');
    setManualSheetOpen(true);
  };

  const openQuickSheet = (mode: 'foto' | 'texto', targetSlotId?: string) => {
    setQuickSlotId(targetSlotId || slots[0]?.id || '');
    setQuickText('');
    setAnalyzeError(null);
    setPendingReview(null);
    setQuickSheetMode(mode);
  };

  const openChat = (mode: 'chat' | 'onboarding') => {
    setChatMode(mode);
    setChatOpen(true);
  };

  const handleAddManualMeal = async (e: FormEvent) => {
    e.preventDefault();
    if (!descripcion.trim()) return;
    await kairoRepos.nutrition.addMeal({
      id: createId('ml'),
      fecha: getTodayIso(),
      slotId: slotId || slots[0]?.id || 'slot-extra',
      descripcion: descripcion.trim(),
      gramos: Number(gramos) || 0,
      kcal: Number(kcal) || 0,
      prot: Number(prot) || 0,
      carb: Number(carb) || 0,
      grasa: Number(grasa) || 0,
      origen: 'manual',
    });
    setManualSheetOpen(false);
    await onRefresh();
  };

  const handleRemove = async (id: string) => {
    await kairoRepos.nutrition.removeMeal(id);
    await onRefresh();
  };

  // Aplica el plan de Gemini: actualiza UserProfile, reemplaza MealPlanSlots e inyecta en Horario (L–D)
  const handleApplyPlan = async (plan: NutritionPlanResult) => {
    const newSlots: MealPlanSlot[] = plan.comidas.map((c, idx) => {
      const slug = c.nombre
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      return {
        id: `slot-${idx}-${slug || 'comida'}`,
        nombre: c.nombre,
        horaSugerida: c.horaSugerida,
        kcalObj: c.kcalObj,
        protObj: c.protObj,
        carbObj: c.carbObj,
        grasaObj: c.grasaObj,
      };
    });

    await kairoRepos.profile.update({
      kcalMeta: plan.kcalMeta,
      protMeta: plan.protMeta,
      carbMeta: plan.carbMeta,
      grasaMeta: plan.grasaMeta,
    });
    await kairoRepos.nutrition.replaceSlots(newSlots);
    await kairoRepos.schedule.syncNutritionBlocks(newSlots);
    await onRefresh();
    flash(`Plan aplicado: ${newSlots.length} comidas sincronizadas en Horario (L–D)`);
  };

  // Guarda uno o varios alimentos revisados/editados por el usuario en la comida elegida
  const handleSaveAnalyzedFoods = async (
    items: AnalyzedFoodItem[],
    targetSlotId: string,
    origen: MealOrigin
  ) => {
    const today = getTodayIso();
    for (const item of items) {
      await kairoRepos.nutrition.addMeal({
        id: createId('ml'),
        fecha: today,
        slotId: targetSlotId,
        descripcion: item.nombre.trim() || 'Alimento',
        gramos: Math.round(item.gramos),
        kcal: Math.round(item.kcal),
        prot: Math.round(item.prot),
        carb: Math.round(item.carb),
        grasa: Math.round(item.grasa),
        origen,
      });
    }
    await onRefresh();
    const slotName = slots.find((s) => s.id === targetSlotId)?.nombre ?? 'comida';
    flash(`${items.length} ${items.length === 1 ? 'alimento sumado' : 'alimentos sumados'} a ${slotName}`);
  };

  const handleAnalyzeText = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickText.trim() || analyzing) return;
    setAnalyzeError(null);
    setAnalyzing(true);
    try {
      const res = await analyzeFoodInput({ texto: quickText.trim() });
      setPendingReview({
        analisis: res.data,
        origen: 'texto',
        mode: res.mode,
        defaultSlotId: quickSlotId || slots[0]?.id || '',
      });
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'No se pudo analizar el texto.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleQuickPhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || analyzing) return;

    setAnalyzeError(null);
    setAnalyzing(true);
    setPendingReview(null);
    try {
      const compressed = await fileToResizedBase64(file);
      const res = await analyzeFoodInput({
        texto: quickText.trim() || undefined,
        imageBase64: compressed.base64,
        imageMimeType: compressed.mimeType,
      });
      setPendingReview({
        analisis: res.data,
        origen: 'foto',
        mode: res.mode,
        previewDataUrl: compressed.previewDataUrl,
        defaultSlotId: quickSlotId || slots[0]?.id || '',
      });
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'No se pudo analizar la foto.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="kairo-screen-enter">
      {/* Cabecera */}
      <div className="kairo-section-head">
        <div className="kairo-stack-xs" style={{ gap: 2 }}>
          <div className="kairo-row" style={{ gap: 8 }}>
            <span className="kairo-eyebrow">Nutrición</span>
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
              {aiActive ? 'Gemini activo' : 'Demo'}
            </span>
          </div>
          <h1 className="kairo-title-lg">Macros</h1>
        </div>

        <button
          type="button"
          className="kairo-btn kairo-btn-accent kairo-btn-sm"
          onClick={() => openChat('chat')}
        >
          <MessageSquareText size={15} /> Nutricionista IA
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

      {/* Hero calorías y macros */}
      <section className="kairo-card kairo-card-hero">
        <div className="kairo-row" style={{ gap: 16 }}>
          <ProgressRing
            size={104}
            strokeWidth={8}
            value={totals.kcal}
            max={profile.kcalMeta}
            color="var(--accent-food)"
          >
            <span className="tabular" style={{ fontSize: 21, fontWeight: 700, lineHeight: 1 }}>
              {Math.round(kcalLeft)}
            </span>
            <span style={{ fontSize: 10, color: 'var(--text-tertiary)', marginTop: 3 }}>
              restantes
            </span>
          </ProgressRing>

          <div className="kairo-stack-sm" style={{ flex: 1, gap: 10 }}>
            <div className="kairo-stack-xs">
              <div className="kairo-row-between" style={{ fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Proteína</span>
                <span className="tabular" style={{ fontWeight: 600 }}>
                  {Math.round(totals.prot)} / {profile.protMeta}g
                </span>
              </div>
              <ProgressBar value={totals.prot} max={profile.protMeta} color="var(--text-primary)" />
            </div>

            <div className="kairo-stack-xs">
              <div className="kairo-row-between" style={{ fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Carbos</span>
                <span className="tabular" style={{ fontWeight: 600 }}>
                  {Math.round(totals.carb)} / {profile.carbMeta}g
                </span>
              </div>
              <ProgressBar value={totals.carb} max={profile.carbMeta} color="var(--accent-carb)" />
            </div>

            <div className="kairo-stack-xs">
              <div className="kairo-row-between" style={{ fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Grasas</span>
                <span className="tabular" style={{ fontWeight: 600 }}>
                  {Math.round(totals.grasa)} / {profile.grasaMeta}g
                </span>
              </div>
              <ProgressBar value={totals.grasa} max={profile.grasaMeta} color="var(--accent-fat)" />
            </div>
          </div>
        </div>

        <button
          type="button"
          className="kairo-btn kairo-btn-ghost kairo-btn-sm"
          style={{ width: '100%', marginTop: 2 }}
          onClick={() => openChat('onboarding')}
        >
          <Wand2 size={14} color="var(--accent-primary)" />
          Configurar macros y horario con IA
        </button>
      </section>

      {/* Registro rápido multimodal */}
      <div className="kairo-grid-3">
        <button
          type="button"
          className="kairo-card kairo-card-compact"
          style={{ alignItems: 'center', gap: 6 }}
          onClick={() => openQuickSheet('foto')}
        >
          <Camera size={17} color="var(--accent-primary)" />
          <span style={{ fontSize: 12, fontWeight: 600 }}>Foto IA</span>
        </button>
        <button
          type="button"
          className="kairo-card kairo-card-compact"
          style={{ alignItems: 'center', gap: 6 }}
          onClick={() => openQuickSheet('texto')}
        >
          <Type size={17} color="var(--accent-water)" />
          <span style={{ fontSize: 12, fontWeight: 600 }}>Texto IA</span>
        </button>
        <button
          type="button"
          className="kairo-card kairo-card-compact"
          style={{ alignItems: 'center', gap: 6 }}
          onClick={() => openManualAdd(slots[0]?.id ?? '')}
        >
          <PenLine size={17} color="var(--text-primary)" />
          <span style={{ fontSize: 12, fontWeight: 600 }}>Manual</span>
        </button>
      </div>

      {/* Slots de comidas */}
      <div className="kairo-stack-sm">
        {slots.map((slot) => {
          const logs = todayMeals.filter((m) => m.slotId === slot.id);
          const slotKcal = logs.reduce((s, m) => s + m.kcal, 0);
          return (
            <section key={slot.id} className="kairo-card kairo-card-compact">
              <div className="kairo-row-between">
                <div className="kairo-stack-xs" style={{ gap: 2 }}>
                  <div className="kairo-row" style={{ gap: 6 }}>
                    <h2 style={{ fontSize: 15, fontWeight: 600 }}>{slot.nombre}</h2>
                    <span className="kairo-badge tabular">{slot.horaSugerida}</span>
                  </div>
                  <span className="kairo-sub tabular">
                    {Math.round(slotKcal)} / {slot.kcalObj} kcal · obj {slot.protObj}P /{' '}
                    {slot.carbObj}C / {slot.grasaObj}G
                  </span>
                </div>
                <button
                  type="button"
                  className="kairo-icon-btn"
                  style={{ minWidth: 36, minHeight: 36 }}
                  aria-label={`Agregar comida en ${slot.nombre}`}
                  onClick={() => openManualAdd(slot.id)}
                >
                  <Plus size={16} />
                </button>
              </div>

              {logs.length > 0 && (
                <div
                  className="kairo-stack-sm"
                  style={{
                    paddingTop: 8,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  {logs.map((meal) => (
                    <div key={meal.id} className="kairo-row-between">
                      <div className="kairo-stack-xs" style={{ flex: 1, gap: 2 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 500 }}>{meal.descripcion}</span>
                        <span
                          className="tabular"
                          style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}
                        >
                          {meal.gramos > 0 ? `${meal.gramos}g · ` : ''}
                          {meal.kcal} kcal · {meal.prot}P · {meal.carb}C · {meal.grasa}G ·{' '}
                          {meal.origen}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(meal.id)}
                        aria-label="Eliminar registro"
                        style={{ color: 'var(--text-tertiary)', padding: 6 }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Sheet rápido multimodal (Foto o Texto) con tarjeta editable */}
      <BottomSheet
        open={quickSheetMode !== null}
        title={quickSheetMode === 'foto' ? 'Analizar foto con IA' : 'Analizar texto con IA'}
        onClose={() => {
          setQuickSheetMode(null);
          setPendingReview(null);
          setAnalyzeError(null);
        }}
      >
        {pendingReview ? (
          <FoodReviewCard
            initialItems={pendingReview.analisis.alimentos}
            confianza={pendingReview.analisis.confianza}
            notaConfianza={pendingReview.analisis.notaConfianza}
            previewDataUrl={pendingReview.previewDataUrl}
            origen={pendingReview.origen}
            modeLabel={pendingReview.mode}
            slots={slots}
            defaultSlotId={pendingReview.defaultSlotId}
            onCancel={() => setPendingReview(null)}
            onConfirm={async (items, targetSlotId, orig) => {
              await handleSaveAnalyzedFoods(items, targetSlotId, orig);
              setQuickSheetMode(null);
              setPendingReview(null);
            }}
          />
        ) : quickSheetMode === 'foto' ? (
          <div className="kairo-stack-sm" style={{ gap: 12 }}>
            <label className="kairo-field">
              <span className="kairo-label">Nota opcional (porción o detalles)</span>
              <input
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder="Ej. Sin aceite, porción grande"
              />
            </label>

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={handleQuickPhotoSelected}
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleQuickPhotoSelected}
            />

            <div className="kairo-grid-2">
              <button
                type="button"
                className="kairo-btn kairo-btn-accent"
                disabled={analyzing}
                onClick={() => cameraRef.current?.click()}
              >
                {analyzing ? <Loader2 size={16} className="kairo-spin" /> : <Camera size={16} />}
                Tomar foto
              </button>
              <button
                type="button"
                className="kairo-btn kairo-btn-ghost"
                disabled={analyzing}
                onClick={() => galleryRef.current?.click()}
              >
                <ImagePlus size={16} /> Galería
              </button>
            </div>

            <p style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.4 }}>
              La imagen se comprime en tu celular antes de enviarla. Podrás editar cada alimento y
              sus macros antes de sumarlo.
            </p>
          </div>
        ) : (
          <form onSubmit={handleAnalyzeText} className="kairo-stack-sm" style={{ gap: 12 }}>
            <label className="kairo-field">
              <span className="kairo-label">¿Qué comiste exactamente?</span>
              <textarea
                rows={3}
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder="Ej. 2 huevos revueltos y 100g de avena"
                required
              />
            </label>
            <button type="submit" className="kairo-btn kairo-btn-accent" disabled={analyzing}>
              {analyzing ? <Loader2 size={16} className="kairo-spin" /> : <Sparkles size={15} />}
              {analyzing ? 'Analizando…' : 'Estimar macros con IA'}
            </button>
          </form>
        )}

        {analyzeError && (
          <div
            role="alert"
            style={{
              fontSize: 12,
              color: 'var(--accent-expense)',
              background: 'var(--accent-expense-soft)',
              border: '1px solid rgba(248, 113, 113, 0.3)',
              borderRadius: 'var(--radius-sm)',
              padding: '9px 11px',
            }}
          >
            {analyzeError}
          </div>
        )}
      </BottomSheet>

      {/* Sheet manual */}
      <BottomSheet
        open={manualSheetOpen}
        title="Registrar comida (manual)"
        onClose={() => setManualSheetOpen(false)}
      >
        <form onSubmit={handleAddManualMeal} className="kairo-stack-sm" style={{ gap: 12 }}>
          <label className="kairo-field">
            <span className="kairo-label">Bloque de comida</span>
            <select value={slotId} onChange={(e) => setSlotId(e.target.value)}>
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre} ({s.horaSugerida})
                </option>
              ))}
            </select>
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Descripción</span>
            <input
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej. Salmón con quinoa y brócoli"
              required
            />
          </label>
          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Gramos</span>
              <input type="number" value={gramos} onChange={(e) => setGramos(e.target.value)} />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Calorías (kcal)</span>
              <input type="number" value={kcal} onChange={(e) => setKcal(e.target.value)} required />
            </label>
          </div>
          <div className="kairo-grid-3">
            <label className="kairo-field">
              <span className="kairo-label">Prot (g)</span>
              <input type="number" value={prot} onChange={(e) => setProt(e.target.value)} />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Carbs (g)</span>
              <input type="number" value={carb} onChange={(e) => setCarb(e.target.value)} />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Grasa (g)</span>
              <input type="number" value={grasa} onChange={(e) => setGrasa(e.target.value)} />
            </label>
          </div>
          <button type="submit" className="kairo-btn kairo-btn-primary">
            Guardar comida
          </button>
        </form>
      </BottomSheet>

      {/* Chat completo con el Nutricionista IA */}
      <NutritionChatSheet
        open={chatOpen}
        initialMode={chatMode}
        profile={profile}
        slots={slots}
        onClose={() => setChatOpen(false)}
        onApplyPlan={handleApplyPlan}
        onSaveAnalyzedFoods={handleSaveAnalyzedFoods}
      />
    </div>
  );
}
