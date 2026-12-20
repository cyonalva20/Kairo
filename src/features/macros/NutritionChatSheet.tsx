import {
  Camera,
  Check,
  Loader2,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import type {
  MealOrigin,
  MealPlanSlot,
  UserProfileRecord,
} from '../../data/models/types';
import { fileToResizedBase64, isGeminiConfigured } from '../../data/services/geminiClient';
import {
  generateNutritionPlan,
  sendNutritionChatMessage,
  type ActivityLevel,
  type AnalyzedFoodItem,
  type FoodAnalysisResult,
  type NutritionGoal,
  type NutritionPlanResult,
} from '../../data/services/nutritionAgent';
import { FoodReviewCard, FoodSavedBadge } from './FoodReviewCard';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreview?: string;
  mode?: 'live' | 'mock';
  plan?: NutritionPlanResult;
  planApplied?: boolean;
  analisis?: FoodAnalysisResult;
  analisisOrigen?: MealOrigin;
  savedSlotName?: string;
}

interface NutritionChatSheetProps {
  open: boolean;
  initialMode?: 'chat' | 'onboarding';
  profile: UserProfileRecord;
  slots: MealPlanSlot[];
  onClose: () => void;
  onApplyPlan: (plan: NutritionPlanResult) => Promise<void>;
  onSaveAnalyzedFoods: (
    items: AnalyzedFoodItem[],
    slotId: string,
    origen: MealOrigin
  ) => Promise<void>;
}

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentario', label: 'Sedentario' },
  { value: 'ligero', label: 'Ligero (1–2 días)' },
  { value: 'moderado', label: 'Moderado (3–4 días)' },
  { value: 'alto', label: 'Alto (5–6 días)' },
  { value: 'atleta', label: 'Atleta / doble sesión' },
];

const GOAL_OPTIONS: { value: NutritionGoal; label: string }[] = [
  { value: 'recomposicion', label: 'Recomposición' },
  { value: 'definicion', label: 'Definición' },
  { value: 'volumen', label: 'Volumen' },
  { value: 'mantenimiento', label: 'Mantenimiento' },
];

export function NutritionChatSheet({
  open,
  initialMode = 'chat',
  profile,
  slots,
  onClose,
  onApplyPlan,
  onSaveAnalyzedFoods,
}: NutritionChatSheetProps) {
  const aiActive = isGeminiConfigured();
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Soy tu nutricionista deportivo en Kairo. Puedo calcular tu plan de macros y sincronizar tus comidas en Horario (L–D), o analizar lo que comiste por texto o foto.',
    },
  ]);
  const [showOnboarding, setShowOnboarding] = useState(initialMode === 'onboarding');
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [applyingPlanId, setApplyingPlanId] = useState<string | null>(null);

  // Onboarding fields prefilled from profile
  const [peso, setPeso] = useState(String(profile.peso));
  const [estatura, setEstatura] = useState(String(profile.estatura));
  const [edad, setEdad] = useState(String(profile.edad));
  const [actividad, setActividad] = useState<ActivityLevel>('moderado');
  const [objetivo, setObjetivo] = useState<NutritionGoal>('recomposicion');

  const endRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setShowOnboarding(initialMode === 'onboarding');
    setPeso(String(profile.peso));
    setEstatura(String(profile.estatura));
    setEdad(String(profile.edad));
    setErrorMsg(null);
  }, [open, initialMode, profile]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, showOnboarding]);

  const handleGeneratePlan = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    setShowOnboarding(false);

    const input = {
      peso: Number(peso) || profile.peso,
      estatura: Number(estatura) || profile.estatura,
      edad: Number(edad) || profile.edad,
      actividad,
      objetivo,
    };

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: `Calcular plan: ${input.peso} kg, ${input.estatura} cm, ${input.edad} años, actividad ${input.actividad}, objetivo ${input.objetivo}.`,
      },
    ]);

    try {
      const res = await generateNutritionPlan(input);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.mensaje,
          mode: res.mode,
          plan: res.data,
          planApplied: false,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error generando plan.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendText = async (e: FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || loading) return;
    setInputText('');
    setErrorMsg(null);
    setLoading(true);

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);

    try {
      const res = await sendNutritionChatMessage({
        message: text,
        profileContext: {
          peso: profile.peso,
          estatura: profile.estatura,
          edad: profile.edad,
          objetivo: profile.objetivo,
          kcalMeta: profile.kcalMeta,
        },
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.mensaje,
          mode: res.mode,
          plan: res.data.plan,
          analisis: res.data.analisis,
          analisisOrigen: res.data.analisis ? 'texto' : undefined,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo consultar al agente.');
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || loading) return;

    setErrorMsg(null);
    setLoading(true);
    try {
      const compressed = await fileToResizedBase64(file);
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: 'user',
          text: 'Analizar foto de comida',
          imagePreview: compressed.previewDataUrl,
        },
      ]);

      const res = await sendNutritionChatMessage({
        message: 'Analiza esta foto de comida o etiqueta nutricional y estima macros.',
        profileContext: {
          peso: profile.peso,
          estatura: profile.estatura,
          edad: profile.edad,
          objetivo: profile.objetivo,
          kcalMeta: profile.kcalMeta,
        },
        imageBase64: compressed.base64,
        imageMimeType: compressed.mimeType,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.mensaje,
          mode: res.mode,
          analisis: res.data.analisis,
          analisisOrigen: 'foto',
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error analizando la imagen.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyPlanClick = async (msgId: string, plan: NutritionPlanResult) => {
    setApplyingPlanId(msgId);
    try {
      await onApplyPlan(plan);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, planApplied: true } : m))
      );
    } finally {
      setApplyingPlanId(null);
    }
  };

  return (
    <BottomSheet open={open} title="Nutricionista IA" onClose={onClose}>
      {/* Estado de IA + acceso rápido onboarding */}
      <div className="kairo-row-between" style={{ marginTop: -4 }}>
        <span
          className="kairo-badge"
          style={{
            color: aiActive ? 'var(--accent-primary)' : 'var(--accent-warning)',
            background: aiActive ? 'var(--accent-primary-soft)' : 'var(--accent-warning-soft)',
            borderColor: 'transparent',
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              background: aiActive ? 'var(--accent-primary)' : 'var(--accent-warning)',
            }}
          />
          {aiActive ? 'Gemini activo' : 'Modo demo'}
        </span>

        <button
          type="button"
          className="kairo-btn kairo-btn-ghost kairo-btn-sm"
          onClick={() => setShowOnboarding((v) => !v)}
        >
          <Wand2 size={13} />
          {showOnboarding ? 'Ver chat' : 'Configurar plan'}
        </button>
      </div>

      {/* Onboarding estructurado para calcular macros */}
      {showOnboarding && (
        <form
          onSubmit={handleGeneratePlan}
          className="kairo-card kairo-card-compact"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'rgba(226, 241, 99, 0.25)',
            gap: 10,
          }}
        >
          <div className="kairo-row" style={{ gap: 6 }}>
            <Sparkles size={14} color="var(--accent-primary)" />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Onboarding nutricional</span>
          </div>

          <div className="kairo-grid-3">
            <label className="kairo-field">
              <span className="kairo-label">Peso (kg)</span>
              <input
                type="number"
                step="0.1"
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Altura (cm)</span>
              <input
                type="number"
                value={estatura}
                onChange={(e) => setEstatura(e.target.value)}
                required
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Edad</span>
              <input
                type="number"
                value={edad}
                onChange={(e) => setEdad(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Actividad</span>
              <select
                value={actividad}
                onChange={(e) => setActividad(e.target.value as ActivityLevel)}
              >
                {ACTIVITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Objetivo</span>
              <select
                value={objetivo}
                onChange={(e) => setObjetivo(e.target.value as NutritionGoal)}
              >
                {GOAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button type="submit" className="kairo-btn kairo-btn-accent" disabled={loading}>
            {loading ? <Loader2 size={16} className="kairo-spin" /> : <Sparkles size={15} />}
            Calcular macros y horario
          </button>
        </form>
      )}

      {/* Historial de mensajes */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxHeight: showOnboarding ? 220 : 380,
          overflowY: 'auto',
          paddingRight: 2,
        }}
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: isUser ? 'flex-end' : 'flex-start',
                gap: 8,
              }}
            >
              <div
                style={{
                  maxWidth: '92%',
                  padding: '10px 13px',
                  borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                  background: isUser ? 'var(--text-primary)' : 'var(--bg-elevated)',
                  color: isUser ? '#09090b' : 'var(--text-primary)',
                  border: isUser ? 'none' : '1px solid var(--border-subtle)',
                  fontSize: 13.5,
                  lineHeight: 1.4,
                }}
              >
                {msg.imagePreview && (
                  <img
                    src={msg.imagePreview}
                    alt="Foto enviada"
                    style={{
                      width: '100%',
                      maxHeight: 140,
                      objectFit: 'cover',
                      borderRadius: 10,
                      marginBottom: 8,
                    }}
                  />
                )}
                <span>{msg.text}</span>
              </div>

              {/* Tarjeta interactiva de plan nutricional generado */}
              {msg.plan && (
                <div
                  className="kairo-card kairo-card-compact"
                  style={{
                    width: '100%',
                    background: 'var(--bg-card)',
                    borderColor: 'rgba(226, 241, 99, 0.3)',
                    gap: 10,
                  }}
                >
                  <div className="kairo-row-between">
                    <span className="kairo-eyebrow" style={{ color: 'var(--accent-primary)' }}>
                      Plan diario propuesto
                    </span>
                    <span className="kairo-badge tabular">{msg.plan.kcalMeta} kcal</span>
                  </div>

                  <div className="kairo-grid-3">
                    <div
                      style={{
                        background: 'var(--bg-elevated)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        textAlign: 'center',
                      }}
                    >
                      <div className="tabular" style={{ fontSize: 15, fontWeight: 700 }}>
                        {msg.plan.protMeta}g
                      </div>
                      <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>Proteína</span>
                    </div>
                    <div
                      style={{
                        background: 'var(--bg-elevated)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        textAlign: 'center',
                      }}
                    >
                      <div
                        className="tabular"
                        style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-carb)' }}
                      >
                        {msg.plan.carbMeta}g
                      </div>
                      <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>Carbos</span>
                    </div>
                    <div
                      style={{
                        background: 'var(--bg-elevated)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        textAlign: 'center',
                      }}
                    >
                      <div
                        className="tabular"
                        style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-fat)' }}
                      >
                        {msg.plan.grasaMeta}g
                      </div>
                      <span style={{ fontSize: 10.5, color: 'var(--text-tertiary)' }}>Grasa</span>
                    </div>
                  </div>

                  <div className="kairo-stack-xs" style={{ gap: 6 }}>
                    {msg.plan.comidas.map((c, idx) => (
                      <div
                        key={`${c.nombre}-${idx}`}
                        className="kairo-row-between"
                        style={{
                          fontSize: 12.5,
                          padding: '7px 10px',
                          borderRadius: 9,
                          background: 'var(--bg-elevated)',
                        }}
                      >
                        <div className="kairo-row" style={{ gap: 8 }}>
                          <span className="kairo-badge tabular">{c.horaSugerida}</span>
                          <span style={{ fontWeight: 600 }}>{c.nombre}</span>
                        </div>
                        <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                          {c.kcalObj} kcal
                        </span>
                      </div>
                    ))}
                  </div>

                  {msg.planApplied ? (
                    <div
                      className="kairo-badge"
                      style={{
                        alignSelf: 'flex-start',
                        color: 'var(--accent-food)',
                        background: 'var(--accent-food-soft)',
                        borderColor: 'transparent',
                      }}
                    >
                      <Check size={12} /> Plan aplicado y sincronizado en Horario (L–D)
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="kairo-btn kairo-btn-accent kairo-btn-sm"
                      style={{ minHeight: 42 }}
                      disabled={applyingPlanId === msg.id}
                      onClick={() => handleApplyPlanClick(msg.id, msg.plan!)}
                    >
                      {applyingPlanId === msg.id ? (
                        'Sincronizando…'
                      ) : (
                        <>
                          <Check size={15} /> Aplicar plan y sincronizar horario
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Tarjeta editable de alimentos detectados */}
              {msg.analisis && msg.analisis.alimentos.length > 0 && (
                <div style={{ width: '100%' }}>
                  {msg.savedSlotName ? (
                    <FoodSavedBadge slotName={msg.savedSlotName} />
                  ) : (
                    <FoodReviewCard
                      initialItems={msg.analisis.alimentos}
                      confianza={msg.analisis.confianza}
                      notaConfianza={msg.analisis.notaConfianza}
                      origen={msg.analisisOrigen ?? 'texto'}
                      modeLabel={msg.mode}
                      slots={slots}
                      onConfirm={async (items, targetSlotId, orig) => {
                        await onSaveAnalyzedFoods(items, targetSlotId, orig);
                        const slotName =
                          slots.find((s) => s.id === targetSlotId)?.nombre ?? 'comida';
                        setMessages((prev) =>
                          prev.map((m) =>
                            m.id === msg.id ? { ...m, savedSlotName: slotName } : m
                          )
                        );
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div
            className="kairo-row"
            style={{ fontSize: 12.5, color: 'var(--text-secondary)', paddingLeft: 4 }}
          >
            <Loader2 size={14} className="kairo-spin" />
            <span>Analizando con {aiActive ? 'Gemini' : 'modo demo'}…</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {errorMsg && (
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
          {errorMsg}
        </div>
      )}

      {/* Composer multimodal */}
      <form
        onSubmit={handleSendText}
        className="kairo-row"
        style={{
          gap: 8,
          paddingTop: 6,
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={handlePhotoSelected}
        />
        <button
          type="button"
          className="kairo-icon-btn"
          aria-label="Enviar foto de comida"
          onClick={() => cameraInputRef.current?.click()}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <Camera size={17} />
        </button>

        <input
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Ej. 2 huevos y 100g de avena…"
          disabled={loading}
          style={{ padding: '11px 13px', fontSize: 14 }}
        />

        <button
          type="submit"
          className="kairo-btn kairo-btn-primary"
          aria-label="Enviar mensaje"
          disabled={loading || !inputText.trim()}
          style={{ minWidth: 44, padding: '0 13px', flexShrink: 0 }}
        >
          <Send size={16} />
        </button>
      </form>
    </BottomSheet>
  );
}
