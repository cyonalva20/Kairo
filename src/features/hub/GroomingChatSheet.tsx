import {
  AlertCircle,
  CalendarPlus,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Lock,
  Scissors,
  Send,
  Sparkles,
  Sun,
  Moon,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { GeminiSetupCard } from '../../components/ai/GeminiSetupGuide';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { fileToResizedBase64, isGeminiConfigured } from '../../data/services/geminiClient';
import {
  GROOMING_DISCLAIMER,
  generateGroomingPlan,
  MissingGeminiKeyError,
  saveGroomingPhotoIfConsented,
  sendGroomingChatMessage,
  type BeardStyle,
  type BreakoutTendency,
  type FaceShape,
  type GroomingPlanResult,
  type GroomingProfile,
  type HairType,
  type SkinType,
} from '../../data/services/groomingAgent';

interface GroomingChatSheetProps {
  open: boolean;
  authUserId: string | null;
  initialProfile: GroomingProfile;
  initialPlan: GroomingPlanResult | null;
  onClose: () => void;
  onOpenProfileGemini: () => void;
  onSavePlan: (profile: GroomingProfile, plan: GroomingPlanResult) => Promise<void>;
  onCreateScheduleBlocks: (horaAM: string, horaPM: string) => Promise<void>;
  onSaveHabitReminder: (note: string) => Promise<void>;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export function GroomingChatSheet({
  open,
  authUserId,
  initialProfile,
  initialPlan,
  onClose,
  onOpenProfileGemini,
  onSavePlan,
  onCreateScheduleBlocks,
  onSaveHabitReminder,
}: GroomingChatSheetProps) {
  const aiActive = isGeminiConfigured();
  const [tab, setTab] = useState<'perfil' | 'chat'>('perfil');
  const [profile, setProfile] = useState<GroomingProfile>(initialProfile);
  const [plan, setPlan] = useState<GroomingPlanResult | null>(initialPlan);

  // Foto en memoria por defecto — NO se sube a Storage salvo opt-in explícito
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [photoBase64, setPhotoBase64] = useState<string>('');
  const [photoMime, setPhotoMime] = useState<string>('image/jpeg');
  const [savePhotoConsent, setSavePhotoConsent] = useState(false);

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Completa tu perfil de grooming o envíame una foto (solo en memoria por defecto) para recibir una rutina de skincare, aseo, cabello y barba personalizada.',
    },
  ]);
  const [chatText, setChatText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingKey, setMissingKey] = useState(!aiActive);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [horaAM, setHoraAM] = useState('07:00');
  const [horaPM, setHoraPM] = useState('22:30');

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setProfile(initialProfile);
    setPlan(initialPlan);
    setMissingKey(!isGeminiConfigured());
    setErrorMsg(null);
    setFeedback(null);
  }, [open, initialProfile, initialPlan]);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((c) => (c === msg ? null : c)), 2600);
  };

  const clearPhoto = () => {
    setPhotoPreview('');
    setPhotoBase64('');
    setSavePhotoConsent(false);
  };

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await fileToResizedBase64(file, 960, 0.8);
      setPhotoPreview(compressed.previewDataUrl);
      setPhotoBase64(compressed.base64);
      setPhotoMime(compressed.mimeType);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo leer la imagen.');
    }
  };

  const maybeUploadConsentedPhoto = async (): Promise<string | undefined> => {
    if (!savePhotoConsent || !photoPreview || !authUserId) return undefined;
    const { fotoPath } = await saveGroomingPhotoIfConsented({
      userId: authUserId,
      previewDataUrl: photoPreview,
    });
    return fotoPath;
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isGeminiConfigured()) {
      setMissingKey(true);
      return;
    }

    setLoading(true);
    try {
      const result = await generateGroomingPlan({
        profile,
        imageBase64: photoBase64 || undefined,
        imageMimeType: photoMime,
      });
      const fotoPath = await maybeUploadConsentedPhoto();
      const finalPlan: GroomingPlanResult = fotoPath ? { ...result, fotoPath } : result;
      setPlan(finalPlan);
      await onSavePlan(profile, finalPlan);
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: finalPlan.mensaje },
      ]);
      flash(
        fotoPath
          ? 'Plan guardado y foto subida de forma privada'
          : 'Plan guardado (foto mantenida solo en memoria)'
      );
      setTab('chat');
    } catch (err) {
      if (err instanceof MissingGeminiKeyError) {
        setMissingKey(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'No se pudo generar el plan.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    const text = chatText.trim();
    if (!text || loading) return;
    if (!isGeminiConfigured()) {
      setMissingKey(true);
      return;
    }
    setChatText('');
    setErrorMsg(null);
    setLoading(true);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);

    try {
      const res = await sendGroomingChatMessage({
        message: text,
        profile,
        currentPlan: plan,
        imageBase64: photoBase64 || undefined,
        imageMimeType: photoMime,
      });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: res.mensaje },
      ]);
      if (res.plan) {
        const fotoPath = await maybeUploadConsentedPhoto();
        const nextPlan: GroomingPlanResult = fotoPath ? { ...res.plan, fotoPath } : res.plan;
        setPlan(nextPlan);
        await onSavePlan(profile, nextPlan);
        flash('Rutina de grooming actualizada');
      }
    } catch (err) {
      if (err instanceof MissingGeminiKeyError) {
        setMissingKey(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Error consultando al agente.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <BottomSheet open={open} title="Agente de Grooming" onClose={onClose}>
      {/* Disclaimer visible obligatorio */}
      <div
        role="note"
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          padding: '10px 12px',
          borderRadius: 'var(--radius-sm)',
          background: 'rgba(255,255,255,0.035)',
          border: '1px solid var(--border-strong)',
          fontSize: 11.5,
          color: 'var(--text-secondary)',
          lineHeight: 1.38,
        }}
      >
        <AlertCircle size={14} color="var(--accent-warning)" style={{ flexShrink: 0, marginTop: 1 }} />
        <span>{GROOMING_DISCLAIMER}</span>
      </div>

      {/* Si no hay API Key de Gemini, muestra el mini-tutorial en vez de fallar en silencio */}
      {missingKey && (
        <GeminiSetupCard
          compact
          onOpenProfile={() => {
            onClose();
            onOpenProfileGemini();
          }}
        />
      )}

      <div className="kairo-segmented" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={tab === 'perfil'}
          onClick={() => setTab('perfil')}
        >
          Cuestionario
        </button>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={tab === 'chat'}
          onClick={() => setTab('chat')}
        >
          Plan y chat
        </button>
      </div>

      {feedback && (
        <div
          className="kairo-badge"
          style={{
            alignSelf: 'flex-start',
            color: 'var(--accent-food)',
            background: 'var(--accent-food-soft)',
            borderColor: 'rgba(52, 211, 153, 0.28)',
            whiteSpace: 'normal',
          }}
        >
          <Check size={12} /> {feedback}
        </div>
      )}

      {tab === 'perfil' ? (
        <form onSubmit={handleGenerate} className="kairo-stack-sm" style={{ gap: 11 }}>
          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Tipo de piel</span>
              <select
                value={profile.tipoPiel}
                onChange={(e) => setProfile({ ...profile, tipoPiel: e.target.value as SkinType })}
              >
                <option value="grasa">Grasa</option>
                <option value="seca">Seca</option>
                <option value="mixta">Mixta</option>
                <option value="sensible">Sensible</option>
                <option value="normal">Normal</option>
              </select>
            </label>

            <label className="kairo-field">
              <span className="kairo-label">Tendencia a brotes</span>
              <select
                value={profile.tendenciaBrotes}
                onChange={(e) =>
                  setProfile({ ...profile, tendenciaBrotes: e.target.value as BreakoutTendency })
                }
              >
                <option value="baja">Baja</option>
                <option value="moderada">Moderada</option>
                <option value="frecuente">Frecuente</option>
              </select>
            </label>

            <label className="kairo-field">
              <span className="kairo-label">Forma de rostro</span>
              <select
                value={profile.formaRostro}
                onChange={(e) =>
                  setProfile({ ...profile, formaRostro: e.target.value as FaceShape })
                }
              >
                <option value="ovalado">Ovalado</option>
                <option value="cuadrado">Cuadrado</option>
                <option value="redondo">Redondo</option>
                <option value="diamante">Diamante</option>
                <option value="corazon">Corazón</option>
                <option value="rectangular">Rectangular</option>
                <option value="no_seguro">No estoy seguro</option>
              </select>
            </label>

            <label className="kairo-field">
              <span className="kairo-label">Tipo de cabello</span>
              <select
                value={profile.tipoCabello}
                onChange={(e) =>
                  setProfile({ ...profile, tipoCabello: e.target.value as HairType })
                }
              >
                <option value="lacio">Lacio</option>
                <option value="ondulado">Ondulado</option>
                <option value="rizado">Rizado</option>
                <option value="afro">Afro / coily</option>
                <option value="fino">Fino / poco volumen</option>
              </select>
            </label>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">Barba / vello facial</span>
            <select
              value={profile.barba}
              onChange={(e) => setProfile({ ...profile, barba: e.target.value as BeardStyle })}
            >
              <option value="sin_barba">Afeitado / sin barba</option>
              <option value="corta">Barba corta / de 3 días</option>
              <option value="media_larga">Media o larga</option>
              <option value="irregular">Irregular / en crecimiento</option>
            </select>
          </label>

          <label className="kairo-field">
            <span className="kairo-label">Preferencias, presupuesto o alergias</span>
            <textarea
              rows={2}
              value={profile.preferencias}
              onChange={(e) => setProfile({ ...profile, preferencias: e.target.value })}
              placeholder="Ej. sin fragancia, rutina minimalista, piel se irrita con alcohol"
            />
          </label>

          {/* Foto opcional (solo en memoria por defecto) */}
          <div
            className="kairo-card kairo-card-compact"
            style={{ background: 'var(--bg-elevated)', gap: 8 }}
          >
            <div className="kairo-row-between">
              <div className="kairo-row" style={{ gap: 6 }}>
                <Lock size={13} color="var(--accent-primary)" />
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Foto opcional (en memoria)</span>
              </div>
              {photoPreview && (
                <button
                  type="button"
                  onClick={clearPhoto}
                  aria-label="Quitar foto"
                  style={{ color: 'var(--text-tertiary)', padding: 4 }}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="user"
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

            {photoPreview && (
              <img
                src={photoPreview}
                alt="Referencia en memoria"
                style={{
                  width: '100%',
                  maxHeight: 150,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                }}
              />
            )}

            <div className="kairo-grid-2">
              <button
                type="button"
                className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                onClick={() => cameraRef.current?.click()}
              >
                <Camera size={14} /> Selfie / Foto
              </button>
              <button
                type="button"
                className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                onClick={() => galleryRef.current?.click()}
              >
                <ImagePlus size={14} /> Galería
              </button>
            </div>

            {photoPreview && authUserId && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={savePhotoConsent}
                  onChange={(e) => setSavePhotoConsent(e.target.checked)}
                  style={{ width: 16, height: 16 }}
                />
                <span>
                  Guardar foto de forma privada en mi cuenta (bucket <code>kairo-media</code>). Por
                  defecto solo se analiza en memoria.
                </span>
              </label>
            )}
          </div>

          <button type="submit" className="kairo-btn kairo-btn-accent" disabled={loading}>
            {loading ? <Loader2 size={16} className="kairo-spin" /> : <Sparkles size={15} />}
            {loading ? 'Analizando…' : 'Generar plan de grooming'}
          </button>
        </form>
      ) : (
        <div className="kairo-stack-sm" style={{ gap: 12 }}>
          {plan && (
            <div
              className="kairo-card kairo-card-compact"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'rgba(226, 241, 99, 0.28)',
                gap: 10,
              }}
            >
              <span className="kairo-eyebrow" style={{ color: 'var(--accent-primary)' }}>
                Plan de grooming guardado
              </span>

              {plan.resumenRostroCabello && (
                <p className="kairo-sub" style={{ color: 'var(--text-primary)' }}>
                  {plan.resumenRostroCabello}
                </p>
              )}

              <div className="kairo-grid-2">
                <div style={{ background: 'var(--bg-card)', padding: 10, borderRadius: 10 }}>
                  <div className="kairo-row" style={{ gap: 5, marginBottom: 4 }}>
                    <Sun size={13} color="var(--accent-primary)" />
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Skincare AM</span>
                  </div>
                  <div className="kairo-stack-xs" style={{ gap: 3 }}>
                    {plan.rutinaSkincare.am.map((step, i) => (
                      <span key={i} style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        • {step}
                      </span>
                    ))}
                  </div>
                </div>
                <div style={{ background: 'var(--bg-card)', padding: 10, borderRadius: 10 }}>
                  <div className="kairo-row" style={{ gap: 5, marginBottom: 4 }}>
                    <Moon size={13} color="var(--accent-sleep)" />
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Skincare PM</span>
                  </div>
                  <div className="kairo-stack-xs" style={{ gap: 3 }}>
                    {plan.rutinaSkincare.pm.map((step, i) => (
                      <span key={i} style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        • {step}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {plan.aseoHigiene.length > 0 && (
                <div className="kairo-stack-xs" style={{ gap: 3 }}>
                  <span className="kairo-eyebrow">Aseo e higiene</span>
                  {plan.aseoHigiene.map((it, i) => (
                    <span key={i} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      • {it}
                    </span>
                  ))}
                </div>
              )}

              {plan.cabelloCortes.length > 0 && (
                <div className="kairo-stack-xs" style={{ gap: 3 }}>
                  <div className="kairo-row" style={{ gap: 5 }}>
                    <Scissors size={12} color="var(--accent-primary)" />
                    <span className="kairo-eyebrow">Cabello y cortes</span>
                  </div>
                  {plan.cabelloCortes.map((it, i) => (
                    <span key={i} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      • {it}
                    </span>
                  ))}
                </div>
              )}

              {plan.barbaCejasLabios.length > 0 && (
                <div className="kairo-stack-xs" style={{ gap: 3 }}>
                  <span className="kairo-eyebrow">Barba, cejas y labios</span>
                  {plan.barbaCejasLabios.map((it, i) => (
                    <span key={i} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      • {it}
                    </span>
                  ))}
                </div>
              )}

              {/* Sincronizar con Horario o recordatorio en Hábitos */}
              <div
                style={{
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="kairo-grid-2">
                  <label className="kairo-field">
                    <span className="kairo-label">Hora AM</span>
                    <input type="time" value={horaAM} onChange={(e) => setHoraAM(e.target.value)} />
                  </label>
                  <label className="kairo-field">
                    <span className="kairo-label">Hora PM</span>
                    <input type="time" value={horaPM} onChange={(e) => setHoraPM(e.target.value)} />
                  </label>
                </div>
                <div className="kairo-grid-2">
                  <button
                    type="button"
                    className="kairo-btn kairo-btn-accent kairo-btn-sm"
                    onClick={async () => {
                      await onCreateScheduleBlocks(horaAM, horaPM);
                      flash('Bloques Grooming AM/PM añadidos a Horario (L–D)');
                    }}
                  >
                    <CalendarPlus size={14} /> Añadir a Horario
                  </button>
                  <button
                    type="button"
                    className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                    onClick={async () => {
                      const reminder = `Grooming AM: ${plan.rutinaSkincare.am.slice(0, 2).join(', ')} | PM: ${plan.rutinaSkincare.pm.slice(0, 2).join(', ')}`;
                      await onSaveHabitReminder(reminder);
                      flash('Recordatorio guardado en hábitos de hoy');
                    }}
                  >
                    <Check size={14} /> Recordar en hábitos
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Chat */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              maxHeight: 200,
              overflowY: 'auto',
            }}
          >
            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '92%',
                  padding: '9px 12px',
                  borderRadius: m.role === 'user' ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  background: m.role === 'user' ? 'var(--text-primary)' : 'var(--bg-elevated)',
                  color: m.role === 'user' ? '#09090b' : 'var(--text-primary)',
                  fontSize: 13,
                  lineHeight: 1.4,
                }}
              >
                {m.text}
              </div>
            ))}
          </div>

          <form onSubmit={handleSendChat} className="kairo-row" style={{ gap: 8 }}>
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Ej. ajusta para piel más sensible o qué corte probar…"
              disabled={loading}
              style={{ fontSize: 13.5 }}
            />
            <button
              type="submit"
              className="kairo-btn kairo-btn-primary"
              disabled={loading || !chatText.trim()}
              style={{ minWidth: 44, padding: '0 13px' }}
            >
              {loading ? <Loader2 size={15} className="kairo-spin" /> : <Send size={15} />}
            </button>
          </form>
        </div>
      )}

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
    </BottomSheet>
  );
}
