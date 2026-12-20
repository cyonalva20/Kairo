import {
  BookmarkPlus,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BottomSheet } from '../../components/ui/BottomSheet';
import type { UserProfileRecord, WardrobeItem } from '../../data/models/types';
import { fileToResizedBase64, isGeminiConfigured } from '../../data/services/geminiClient';
import {
  analyzeOutfitPhoto,
  interviewStylistProfile,
  sendStylistChatMessage,
  type DetectedGarment,
  type OutfitAnalysisResult,
  type StylistProfileResult,
} from '../../data/services/stylistAgent';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreview?: string;
  perfil?: StylistProfileResult;
  perfilApplied?: boolean;
  analisis?: OutfitAnalysisResult;
  savedGarmentIds?: string[];
}

interface StylistChatSheetProps {
  open: boolean;
  initialMode?: 'chat' | 'onboarding';
  profile: UserProfileRecord;
  wardrobe: WardrobeItem[];
  onClose: () => void;
  onApplyStyleProfile: (perfil: StylistProfileResult) => Promise<void>;
  onSaveGarment: (garment: DetectedGarment, fotoBase64: string) => Promise<void>;
}

export function StylistChatSheet({
  open,
  initialMode = 'chat',
  profile,
  wardrobe,
  onClose,
  onApplyStyleProfile,
  onSaveGarment,
}: StylistChatSheetProps) {
  const aiActive = isGeminiConfigured();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Soy tu estilista personal en Kairo. Tengo en memoria tus ${wardrobe.length} prendas guardadas. Envíame una foto de tu outfit para darte feedback real o definamos tu estilo y paleta.`,
    },
  ]);
  const [showOnboarding, setShowOnboarding] = useState(initialMode === 'onboarding');
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Onboarding state
  const [estiloBuscado, setEstiloBuscado] = useState(profile.estiloModa);
  const [ocasiones, setOcasiones] = useState('Casual, Smart casual, Noche');
  const [paletaDeseada, setPaletaDeseada] = useState('Negro, blanco, gris carbón y oliva');

  const endRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setShowOnboarding(initialMode === 'onboarding');
    setEstiloBuscado(profile.estiloModa);
    setErrorMsg(null);
  }, [open, initialMode, profile.estiloModa]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, showOnboarding]);

  const handleInterview = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    setShowOnboarding(false);

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: `Definir estilo: ${estiloBuscado}. Ocasiones: ${ocasiones}. Paleta: ${paletaDeseada}.`,
      },
    ]);

    try {
      const res = await interviewStylistProfile(
        { estiloBuscado, ocasiones, paletaDeseada },
        wardrobe
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.mensaje,
          perfil: res.data,
          perfilApplied: false,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar tu perfil de estilo.');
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
      const res = await sendStylistChatMessage({
        message: text,
        wardrobe,
        profile,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.mensaje,
          perfil: res.data.perfil,
          analisis: res.data.analisis,
          savedGarmentIds: [],
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error consultando al estilista.');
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
    setShowOnboarding(false);

    try {
      const compressed = await fileToResizedBase64(file, 900, 0.78);
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: 'user',
          text: inputText.trim() || '¿Cómo ves este outfit con mi armario?',
          imagePreview: compressed.previewDataUrl,
        },
      ]);
      const note = inputText.trim();
      setInputText('');

      const res = await analyzeOutfitPhoto({
        imageBase64: compressed.base64,
        imageMimeType: compressed.mimeType,
        texto: note || undefined,
        wardrobe,
        profile,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.data.mensaje,
          imagePreview: compressed.previewDataUrl,
          analisis: res.data,
          savedGarmentIds: [],
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error analizando la foto.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <BottomSheet open={open} title="Estilista IA" onClose={onClose}>
      <div className="kairo-row-between" style={{ marginTop: -4, flexWrap: 'wrap', gap: 6 }}>
        <div className="kairo-row" style={{ gap: 6 }}>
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
          <span className="kairo-badge tabular">{wardrobe.length} en memoria</span>
        </div>

        <button
          type="button"
          className="kairo-btn kairo-btn-ghost kairo-btn-sm"
          onClick={() => setShowOnboarding((v) => !v)}
        >
          <Wand2 size={13} />
          {showOnboarding ? 'Ver chat' : 'Entrevista estilo'}
        </button>
      </div>

      {showOnboarding && (
        <form
          onSubmit={handleInterview}
          className="kairo-card kairo-card-compact"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'rgba(226, 241, 99, 0.25)',
            gap: 10,
          }}
        >
          <div className="kairo-row" style={{ gap: 6 }}>
            <Sparkles size={14} color="var(--accent-primary)" />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Perfil y paleta objetivo</span>
          </div>
          <label className="kairo-field">
            <span className="kairo-label">¿Qué estilo buscas?</span>
            <input
              value={estiloBuscado}
              onChange={(e) => setEstiloBuscado(e.target.value)}
              placeholder="Ej. Minimalismo urbano monocromático"
              required
            />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Ocasiones frecuentes</span>
            <input
              value={ocasiones}
              onChange={(e) => setOcasiones(e.target.value)}
              placeholder="Casual, Smart casual, Oficina"
              required
            />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Paleta preferida</span>
            <input
              value={paletaDeseada}
              onChange={(e) => setPaletaDeseada(e.target.value)}
              placeholder="Negro, blanco, carbón, oliva"
              required
            />
          </label>
          <button type="submit" className="kairo-btn kairo-btn-accent" disabled={loading}>
            {loading ? <Loader2 size={16} className="kairo-spin" /> : <Sparkles size={15} />}
            Crear guía de estilo
          </button>
        </form>
      )}

      {/* Conversación */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxHeight: showOnboarding ? 200 : 380,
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
                {isUser && msg.imagePreview && (
                  <img
                    src={msg.imagePreview}
                    alt="Outfit enviado"
                    style={{
                      width: '100%',
                      maxHeight: 150,
                      objectFit: 'cover',
                      borderRadius: 10,
                      marginBottom: 8,
                    }}
                  />
                )}
                {msg.text}
              </div>

              {/* Perfil propuesto */}
              {msg.perfil && (
                <div
                  className="kairo-card kairo-card-compact"
                  style={{
                    width: '100%',
                    background: 'var(--bg-card)',
                    borderColor: 'rgba(226, 241, 99, 0.3)',
                    gap: 10,
                  }}
                >
                  <span className="kairo-eyebrow" style={{ color: 'var(--accent-primary)' }}>
                    {msg.perfil.estiloModa}
                  </span>
                  <div className="kairo-row" style={{ gap: 8 }}>
                    {msg.perfil.paletaColores.map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: hex,
                          border: '1px solid rgba(255,255,255,0.2)',
                        }}
                      />
                    ))}
                  </div>
                  <div className="kairo-stack-xs" style={{ gap: 4 }}>
                    {msg.perfil.consejosBase.map((c, idx) => (
                      <span key={idx} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        • {c}
                      </span>
                    ))}
                  </div>
                  {msg.perfilApplied ? (
                    <span
                      className="kairo-badge"
                      style={{
                        alignSelf: 'flex-start',
                        color: 'var(--accent-food)',
                        background: 'var(--accent-food-soft)',
                        borderColor: 'transparent',
                      }}
                    >
                      <Check size={12} /> Perfil de estilo aplicado
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="kairo-btn kairo-btn-accent kairo-btn-sm"
                      onClick={async () => {
                        await onApplyStyleProfile(msg.perfil!);
                        setMessages((prev) =>
                          prev.map((m) => (m.id === msg.id ? { ...m, perfilApplied: true } : m))
                        );
                      }}
                    >
                      <Check size={14} /> Aplicar perfil de estilo
                    </button>
                  )}
                </div>
              )}

              {/* Análisis de outfit + memoria de armario + guardar prendas */}
              {msg.analisis && (
                <div
                  className="kairo-card kairo-card-compact"
                  style={{
                    width: '100%',
                    background: 'var(--bg-card)',
                    borderColor: 'var(--border-strong)',
                    gap: 10,
                  }}
                >
                  <div className="kairo-stack-xs" style={{ gap: 4 }}>
                    <span className="kairo-eyebrow">Feedback de proporciones</span>
                    <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {msg.analisis.feedbackProporciones}
                    </p>
                  </div>

                  {msg.analisis.sugerenciasArmario.length > 0 && (
                    <div
                      style={{
                        background: 'var(--accent-primary-soft)',
                        border: '1px solid rgba(226, 241, 99, 0.22)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '9px 11px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.07em',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        Con tu armario guardado
                      </span>
                      {msg.analisis.sugerenciasArmario.map((sug, idx) => (
                        <span
                          key={idx}
                          style={{ fontSize: 12, color: 'var(--text-primary)', lineHeight: 1.35 }}
                        >
                          • {sug}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.analisis.prendasDetectadas.length > 0 && (
                    <div className="kairo-stack-sm" style={{ gap: 8 }}>
                      <span className="kairo-eyebrow">Prendas detectadas</span>
                      {msg.analisis.prendasDetectadas.map((g) => {
                        const isSaved = msg.savedGarmentIds?.includes(g.id);
                        return (
                          <div
                            key={g.id}
                            style={{
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: 'var(--radius-sm)',
                              padding: 10,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 7,
                            }}
                          >
                            <div className="kairo-stack-xs" style={{ gap: 4 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{g.nombre}</span>
                              <div className="kairo-row" style={{ flexWrap: 'wrap', gap: 5 }}>
                                <span className="kairo-badge">{g.tipo}</span>
                                <span className="kairo-badge">{g.color}</span>
                                <span className="kairo-badge">{g.corte}</span>
                                <span className="kairo-badge">{g.textura}</span>
                              </div>
                              {g.notasEstilo && (
                                <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                                  {g.notasEstilo}
                                </span>
                              )}
                            </div>

                            {isSaved ? (
                              <span
                                className="kairo-badge"
                                style={{
                                  alignSelf: 'flex-start',
                                  color: 'var(--accent-food)',
                                  background: 'var(--accent-food-soft)',
                                  borderColor: 'transparent',
                                }}
                              >
                                <Check size={12} /> Guardada en Mi Armario
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="kairo-btn kairo-btn-accent kairo-btn-sm"
                                onClick={async () => {
                                  await onSaveGarment(g, msg.imagePreview ?? '');
                                  setMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id
                                        ? {
                                            ...m,
                                            savedGarmentIds: [
                                              ...(m.savedGarmentIds ?? []),
                                              g.id,
                                            ],
                                          }
                                        : m
                                    )
                                  );
                                }}
                              >
                                <BookmarkPlus size={14} /> Guardar prenda en memoria
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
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
            <span>Revisando tu armario con {aiActive ? 'Gemini' : 'modo demo'}…</span>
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
        style={{ gap: 6, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}
      >
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={handlePhotoSelected}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handlePhotoSelected}
        />

        <button
          type="button"
          className="kairo-icon-btn"
          aria-label="Tomar foto de outfit"
          onClick={() => cameraRef.current?.click()}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <Camera size={16} />
        </button>
        <button
          type="button"
          className="kairo-icon-btn"
          aria-label="Elegir foto de galería"
          onClick={() => galleryRef.current?.click()}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <ImagePlus size={16} />
        </button>

        <input
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Pregunta sobre un outfit…"
          disabled={loading}
          style={{ padding: '11px 12px', fontSize: 14 }}
        />
        <button
          type="submit"
          className="kairo-btn kairo-btn-primary"
          aria-label="Enviar mensaje"
          disabled={loading || !inputText.trim()}
          style={{ minWidth: 42, padding: '0 12px', flexShrink: 0 }}
        >
          <Send size={15} />
        </button>
      </form>
    </BottomSheet>
  );
}
