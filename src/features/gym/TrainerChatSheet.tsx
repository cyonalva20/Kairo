import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  ImagePlus,
  Loader2,
  Lock,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { GeminiSetupCard } from '../../components/ai/GeminiSetupGuide';
import { BottomSheet } from '../../components/ui/BottomSheet';
import type {
  ExerciseLog,
  UserProfileRecord,
  WorkoutSplit,
} from '../../data/models/types';
import { fileToResizedBase64, isGeminiConfigured } from '../../data/services/geminiClient';
import {
  buildInitialTrainerMessage,
  clearTrainerState,
  loadTrainerState,
  mergeDraftBlocks,
  MissingGeminiKeyError,
  saveGymPhotoIfConsented,
  saveTrainerState,
  sendTrainerChatMessage,
  suggestProgression,
  type TrainerChatMessage,
  type WorkoutBlockDraft,
} from '../../data/services/trainerAgent';

interface PendingPhoto {
  id: string;
  base64: string;
  mimeType: string;
  previewDataUrl: string;
}

interface TrainerChatSheetProps {
  open: boolean;
  authUserId: string | null;
  profile: UserProfileRecord;
  splits: WorkoutSplit[];
  allExerciseLogs: ExerciseLog[];
  onClose: () => void;
  onOpenProfileGemini: () => void;
  onSaveBlock: (block: WorkoutBlockDraft) => Promise<void>;
}

export function TrainerChatSheet({
  open,
  authUserId,
  profile,
  splits,
  allExerciseLogs,
  onClose,
  onOpenProfileGemini,
  onSaveBlock,
}: TrainerChatSheetProps) {
  const aiActive = isGeminiConfigured();
  const [messages, setMessages] = useState<TrainerChatMessage[]>(
    () => loadTrainerState(authUserId).messages
  );
  const [draftBlocks, setDraftBlocks] = useState<WorkoutBlockDraft[]>(
    () => loadTrainerState(authUserId).draftBlocks
  );
  const [draftsExpanded, setDraftsExpanded] = useState(true);
  const [savedBlockIds, setSavedBlockIds] = useState<string[]>([]);

  // Fotos en memoria por defecto (1 o más)
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [savePhotosConsent, setSavePhotosConsent] = useState(false);

  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingKey, setMissingKey] = useState(!aiActive);
  const [savingBlockId, setSavingBlockId] = useState<string | null>(null);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const saved = loadTrainerState(authUserId);
    setMessages(saved.messages);
    setDraftBlocks(saved.draftBlocks);
    setMissingKey(!isGeminiConfigured());
    setErrorMsg(null);
    setPendingPhotos([]);
    setSavePhotosConsent(false);
  }, [open, authUserId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const persist = (nextMsgs: TrainerChatMessage[], nextDrafts: WorkoutBlockDraft[]) => {
    saveTrainerState(authUserId, {
      messages: nextMsgs,
      draftBlocks: nextDrafts,
      updatedAt: new Date().toISOString(),
    });
  };

  const flash = (msg: string) => {
    setFlashMsg(msg);
    window.setTimeout(() => setFlashMsg((c) => (c === msg ? null : c)), 2600);
  };

  const handleNewConversation = () => {
    clearTrainerState(authUserId);
    const freshMsgs = [buildInitialTrainerMessage()];
    setMessages(freshMsgs);
    setDraftBlocks([]);
    setSavedBlockIds([]);
    setPendingPhotos([]);
    setSavePhotosConsent(false);
    setErrorMsg(null);
    persist(freshMsgs, []);
    flash('Nueva conversación iniciada');
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    try {
      const processed: PendingPhoto[] = [];
      for (const file of files.slice(0, 4)) {
        const compressed = await fileToResizedBase64(file, 960, 0.8);
        processed.push({
          id: `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          previewDataUrl: compressed.previewDataUrl,
        });
      }
      setPendingPhotos((prev) => [...prev, ...processed].slice(0, 4));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo procesar la foto.');
    }
  };

  const removePhoto = (id: string) => {
    setPendingPhotos((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (next.length === 0) setSavePhotosConsent(false);
      return next;
    });
  };

  const executeSend = async () => {
    const text = inputText.trim();
    const photosToSend = [...pendingPhotos];
    if ((!text && photosToSend.length === 0) || loading) return;

    if (!isGeminiConfigured()) {
      setMissingKey(true);
      return;
    }

    const previousMessages = messages;
    setErrorMsg(null);
    setLoading(true);

    const userMsg: TrainerChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text:
        text ||
        (photosToSend.length === 1
          ? '¿Qué máquina es esta y cómo la integro en mis bloques?'
          : `Identifica estas ${photosToSend.length} máquinas y dime cómo integrarlas.`),
      imagePreviews:
        photosToSend.length > 0 ? photosToSend.map((p) => p.previewDataUrl) : undefined,
    };

    const nextHistory = [...previousMessages, userMsg];
    setMessages(nextHistory);

    try {
      const res = await sendTrainerChatMessage({
        message: text,
        history: nextHistory,
        draftBlocks,
        profileContext: {
          peso: profile.peso,
          estatura: profile.estatura,
          edad: profile.edad,
          objetivo: profile.objetivo,
        },
        savedSplits: splits,
        recentLogs: allExerciseLogs,
        images: photosToSend.map((p) => ({ base64: p.base64, mimeType: p.mimeType })),
      });

      // Solo subimos a Storage tras respuesta exitosa y consentimiento explícito
      if (savePhotosConsent && authUserId && photosToSend.length > 0) {
        await Promise.all(
          photosToSend.map((p, idx) =>
            saveGymPhotoIfConsented({
              userId: authUserId,
              previewDataUrl: p.previewDataUrl,
              index: idx,
            })
          )
        );
      }

      // Limpiamos texto y fotos únicamente cuando el envío salió bien
      setInputText('');
      setPendingPhotos([]);
      setSavePhotosConsent(false);

      const mergedDrafts = mergeDraftBlocks(draftBlocks, res.bloquesActualizados);
      const modifiedIds = res.bloquesActualizados.map((b) => b.id);

      const assistantMsg: TrainerChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.mensaje,
        maquinas:
          res.maquinasIdentificadas.length > 0 ? res.maquinasIdentificadas : undefined,
        progresion: res.progresion,
        bloquesTocaronIds: modifiedIds.length > 0 ? modifiedIds : undefined,
      };

      const finalMsgs = [...nextHistory, assistantMsg];
      setMessages(finalMsgs);
      setDraftBlocks(mergedDrafts);
      if (modifiedIds.length > 0) {
        setSavedBlockIds((prev) => prev.filter((id) => !modifiedIds.includes(id)));
        setDraftsExpanded(true);
        flash(
          modifiedIds.length === 1
            ? 'Borrador actualizado en el chat'
            : `${modifiedIds.length} bloques actualizados en borrador`
        );
      }
      persist(finalMsgs, mergedDrafts);
    } catch (err) {
      // Revertimos la burbuja fallida y conservamos las fotos/texto adjuntos para reintentar
      setMessages(previousMessages);
      if (err instanceof MissingGeminiKeyError) {
        setMissingKey(true);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No se pudo procesar tu consulta. Tus fotos siguen adjuntas; pulsa Reintentar.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    await executeSend();
  };

  const handleAnalyzeProgression = async () => {
    if (loading) return;
    if (!isGeminiConfigured()) {
      setMissingKey(true);
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    const userMsg: TrainerChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: 'Analiza mi historial real y dime dónde subir peso.',
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    try {
      const res = await suggestProgression(splits, allExerciseLogs);
      const assistantMsg: TrainerChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.data.mensaje,
        progresion: res.data,
      };
      const finalMsgs = [...nextHistory, assistantMsg];
      setMessages(finalMsgs);
      persist(finalMsgs, draftBlocks);
    } catch (err) {
      if (err instanceof MissingGeminiKeyError) {
        setMissingKey(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'No se pudo analizar la progresión.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSingleBlock = async (block: WorkoutBlockDraft) => {
    setSavingBlockId(block.id);
    try {
      await onSaveBlock(block);
      setSavedBlockIds((prev) => (prev.includes(block.id) ? prev : [...prev, block.id]));
      flash(`Bloque "${block.nombre}" guardado`);
    } finally {
      setSavingBlockId(null);
    }
  };

  const handleRemoveDraftBlock = (blockId: string) => {
    const next = draftBlocks.filter((b) => b.id !== blockId);
    setDraftBlocks(next);
    persist(messages, next);
  };

  return (
    <BottomSheet open={open} title="Personal Trainer IA" onClose={onClose}>
      {/* Cabecera compacta: estado + Progresión + Nueva charla */}
      <div className="kairo-row-between" style={{ marginTop: -4, flexWrap: 'wrap', gap: 6 }}>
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
          {aiActive ? 'Gemini activo' : 'Requiere key'}
        </span>

        <div className="kairo-row" style={{ gap: 6 }}>
          <button
            type="button"
            className="kairo-btn kairo-btn-ghost kairo-btn-sm"
            onClick={handleAnalyzeProgression}
            disabled={loading}
          >
            <TrendingUp size={13} color="var(--accent-primary)" />
            Progresión
          </button>
          <button
            type="button"
            className="kairo-btn kairo-btn-ghost kairo-btn-sm"
            onClick={handleNewConversation}
            disabled={loading}
          >
            <RotateCcw size={13} />
            Nueva
          </button>
        </div>
      </div>

      {missingKey && (
        <GeminiSetupCard
          compact
          onOpenProfile={() => {
            onClose();
            onOpenProfileGemini();
          }}
        />
      )}

      {flashMsg && (
        <div
          className="kairo-badge"
          style={{
            alignSelf: 'flex-start',
            color: 'var(--accent-food)',
            background: 'var(--accent-food-soft)',
            borderColor: 'rgba(52, 211, 153, 0.28)',
          }}
        >
          <Check size={12} /> {flashMsg}
        </div>
      )}

      {/* Bandeja de Borrador / Bloques activos editables en la conversación */}
      {draftBlocks.length > 0 && (
        <section
          className="kairo-card kairo-card-compact"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'rgba(226, 241, 99, 0.3)',
            gap: 8,
          }}
        >
          <button
            type="button"
            onClick={() => setDraftsExpanded((v) => !v)}
            className="kairo-row-between"
            style={{ width: '100%' }}
          >
            <div className="kairo-row" style={{ gap: 6 }}>
              <Dumbbell size={14} color="var(--accent-primary)" />
              <span className="kairo-eyebrow" style={{ color: 'var(--accent-primary)' }}>
                Borrador / Bloques activos ({draftBlocks.length})
              </span>
            </div>
            {draftsExpanded ? (
              <ChevronUp size={15} color="var(--text-secondary)" />
            ) : (
              <ChevronDown size={15} color="var(--text-secondary)" />
            )}
          </button>

          {draftsExpanded && (
            <div className="kairo-stack-xs" style={{ gap: 8 }}>
              {draftBlocks.map((blk) => {
                const isSaved = savedBlockIds.includes(blk.id);
                return (
                  <div
                    key={blk.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 11,
                      padding: 10,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div className="kairo-row-between" style={{ alignItems: 'flex-start' }}>
                      <div className="kairo-stack-xs" style={{ gap: 2, minWidth: 0 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700 }}>{blk.nombre}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                          {blk.enfoque}
                        </span>
                      </div>
                      <div className="kairo-row" style={{ gap: 4, flexShrink: 0 }}>
                        <span className="kairo-badge tabular" style={{ fontSize: 10.5 }}>
                          <Clock size={10} /> {blk.duracionMin}m
                        </span>
                        <button
                          type="button"
                          aria-label={`Descartar borrador ${blk.nombre}`}
                          onClick={() => handleRemoveDraftBlock(blk.id)}
                          style={{ color: 'var(--text-tertiary)', padding: 4 }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="kairo-stack-xs" style={{ gap: 3 }}>
                      {blk.ejercicios.map((ex) => (
                        <span
                          key={ex.id}
                          style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.3 }}
                        >
                          • <strong style={{ color: 'var(--text-primary)' }}>{ex.nombre}</strong>{' '}
                          <span className="tabular">
                            ({ex.series}×{ex.repsObjetivo}
                            {ex.ultimoPeso > 0 ? ` · ${ex.ultimoPeso}kg` : ''})
                          </span>
                          {ex.notas ? ` — ${ex.notas}` : ''}
                        </span>
                      ))}
                    </div>

                    <div className="kairo-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                        onClick={() =>
                          setInputText(`En el bloque "${blk.nombre}", `)
                        }
                      >
                        <Sparkles size={12} /> Ajustar
                      </button>

                      {isSaved ? (
                        <span
                          className="kairo-badge"
                          style={{
                            marginLeft: 'auto',
                            color: 'var(--accent-food)',
                            background: 'var(--accent-food-soft)',
                            borderColor: 'transparent',
                          }}
                        >
                          <Check size={12} /> Guardado en Gym
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="kairo-btn kairo-btn-accent kairo-btn-sm"
                          style={{ marginLeft: 'auto' }}
                          disabled={savingBlockId === blk.id}
                          onClick={() => handleSaveSingleBlock(blk)}
                        >
                          {savingBlockId === blk.id ? (
                            <Loader2 size={13} className="kairo-spin" />
                          ) : (
                            <Check size={13} />
                          )}
                          Guardar bloque
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Historial conversacional */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxHeight: draftBlocks.length > 0 && draftsExpanded ? 240 : 370,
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
                gap: 7,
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
                  lineHeight: 1.42,
                  whiteSpace: 'pre-line',
                }}
              >
                {msg.imagePreviews && msg.imagePreviews.length > 0 && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns:
                        msg.imagePreviews.length > 1 ? 'repeat(2, 1fr)' : '1fr',
                      gap: 5,
                      marginBottom: 8,
                    }}
                  >
                    {msg.imagePreviews.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt={`Equipo ${i + 1}`}
                        style={{
                          width: '100%',
                          maxHeight: 120,
                          objectFit: 'cover',
                          borderRadius: 9,
                        }}
                      />
                    ))}
                  </div>
                )}
                {msg.text}
              </div>

              {/* Máquinas identificadas por foto */}
              {msg.maquinas && msg.maquinas.length > 0 && (
                <div className="kairo-stack-xs" style={{ width: '100%', gap: 6 }}>
                  {msg.maquinas.map((mac, i) => (
                    <div
                      key={`${mac.nombre}-${i}`}
                      className="kairo-card kairo-card-compact"
                      style={{
                        background: 'var(--bg-card)',
                        borderColor: 'rgba(56, 189, 248, 0.28)',
                        gap: 5,
                      }}
                    >
                      <div className="kairo-row-between">
                        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-water)' }}>
                          {mac.nombre}
                        </span>
                        <span className="kairo-badge" style={{ fontSize: 10 }}>
                          {mac.musculosPrincipales}
                        </span>
                      </div>
                      {mac.comoSeUsa && (
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                          <strong style={{ color: 'var(--text-primary)' }}>Uso: </strong>
                          {mac.comoSeUsa}
                        </span>
                      )}
                      {mac.sustituyeA && (
                        <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          <strong style={{ color: 'var(--text-primary)' }}>Sustituye a: </strong>
                          {mac.sustituyeA}
                        </span>
                      )}
                      {mac.sugerenciaIntegracion && (
                        <span style={{ fontSize: 11.5, color: 'var(--accent-primary)' }}>
                          {mac.sugerenciaIntegracion}
                        </span>
                      )}
                      <button
                        type="button"
                        className="kairo-btn kairo-btn-ghost kairo-btn-sm"
                        style={{ alignSelf: 'flex-start', marginTop: 2 }}
                        onClick={() =>
                          setInputText(`Integra la máquina "${mac.nombre}" en mi bloque activo.`)
                        }
                      >
                        <Sparkles size={12} /> Integrar en bloque
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Sobrecarga progresiva */}
              {msg.progresion && msg.progresion.recomendaciones.length > 0 && (
                <div
                  className="kairo-card kairo-card-compact"
                  style={{ width: '100%', background: 'var(--bg-card)', gap: 7 }}
                >
                  <span className="kairo-eyebrow" style={{ color: 'var(--accent-primary)' }}>
                    Recomendaciones de carga
                  </span>
                  {msg.progresion.recomendaciones.map((rec, i) => {
                    const increases = rec.pesoSugerido > rec.ultimoPeso;
                    return (
                      <div
                        key={`${rec.ejercicioNombre}-${i}`}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: 'var(--bg-elevated)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        <div className="kairo-row-between">
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{rec.ejercicioNombre}</span>
                          <span
                            className="kairo-badge tabular"
                            style={{
                              color: increases ? 'var(--accent-primary)' : 'var(--text-secondary)',
                              background: increases
                                ? 'var(--accent-primary-soft)'
                                : 'rgba(255,255,255,0.04)',
                              borderColor: 'transparent',
                            }}
                          >
                            {rec.ultimoPeso} → {rec.pesoSugerido} kg
                          </span>
                        </div>
                        <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                          {rec.motivo}
                        </span>
                      </div>
                    );
                  })}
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
            <span>Pensando con Gemini…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {errorMsg && (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 12,
            color: 'var(--accent-expense)',
            background: 'var(--accent-expense-soft)',
            border: '1px solid rgba(248, 113, 113, 0.3)',
            borderRadius: 'var(--radius-sm)',
            padding: '10px 11px',
            lineHeight: 1.38,
          }}
        >
          <span>{errorMsg}</span>
          {(inputText.trim() || pendingPhotos.length > 0) && (
            <button
              type="button"
              className="kairo-btn kairo-btn-sm"
              disabled={loading}
              onClick={() => void executeSend()}
              style={{
                alignSelf: 'flex-start',
                background: 'rgba(248, 113, 113, 0.18)',
                border: '1px solid rgba(248, 113, 113, 0.38)',
                color: '#fafafa',
              }}
            >
              <RotateCcw size={13} /> Reintentar{pendingPhotos.length > 0 ? ` (${pendingPhotos.length} foto${pendingPhotos.length > 1 ? 's' : ''})` : ''}
            </button>
          )}
        </div>
      )}

      {/* Previews de fotos en memoria antes de enviar */}
      {pendingPhotos.length > 0 && (
        <div
          className="kairo-card kairo-card-compact"
          style={{ background: 'var(--bg-elevated)', gap: 8 }}
        >
          <div className="kairo-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {pendingPhotos.map((p) => (
              <div key={p.id} style={{ position: 'relative', width: 58, height: 58 }}>
                <img
                  src={p.previewDataUrl}
                  alt="Foto adjunta"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: 9,
                    border: '1px solid var(--border-strong)',
                  }}
                />
                <button
                  type="button"
                  aria-label="Quitar foto"
                  onClick={() => removePhoto(p.id)}
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: -6,
                    width: 20,
                    height: 20,
                    borderRadius: 999,
                    background: '#09090b',
                    border: '1px solid var(--border-strong)',
                    color: '#fafafa',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>

          <div className="kairo-row" style={{ gap: 6, fontSize: 11, color: 'var(--text-tertiary)' }}>
            <Lock size={11} color="var(--accent-primary)" />
            <span>Las fotos se analizan solo en memoria por defecto.</span>
          </div>

          {pendingPhotos.length > 2 && (
            <div
              style={{
                fontSize: 11,
                color: 'var(--accent-warning)',
                background: 'var(--accent-warning-soft)',
                border: '1px solid rgba(251, 191, 36, 0.28)',
                borderRadius: 8,
                padding: '6px 8px',
                lineHeight: 1.35,
              }}
            >
              Adjuntaste {pendingPhotos.length} fotos: se enviarán automáticamente en lotes de 2
              para evitar respuestas truncadas.
            </div>
          )}

          {authUserId && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={savePhotosConsent}
                onChange={(e) => setSavePhotosConsent(e.target.checked)}
                style={{ width: 15, height: 15 }}
              />
              <span>Guardar fotos de equipo en mi cuenta (bucket kairo-media)</span>
            </label>
          )}
        </div>
      )}

      {/* Composer multimodal (1 o más fotos) */}
      <form
        onSubmit={handleSend}
        className="kairo-row"
        style={{ gap: 6, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}
      >
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={handleFilesSelected}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={handleFilesSelected}
        />

        <button
          type="button"
          className="kairo-icon-btn"
          aria-label="Tomar foto de máquina"
          onClick={() => cameraRef.current?.click()}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <Camera size={16} />
        </button>
        <button
          type="button"
          className="kairo-icon-btn"
          aria-label="Adjuntar una o más fotos"
          onClick={() => galleryRef.current?.click()}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <ImagePlus size={16} />
        </button>

        <input
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Cuéntame tu objetivo o pide un ajuste…"
          disabled={loading}
          style={{ padding: '11px 12px', fontSize: 14 }}
        />
        <button
          type="submit"
          className="kairo-btn kairo-btn-primary"
          aria-label="Enviar mensaje"
          disabled={loading || (!inputText.trim() && pendingPhotos.length === 0)}
          style={{ minWidth: 42, padding: '0 12px', flexShrink: 0 }}
        >
          <Send size={15} />
        </button>
      </form>
    </BottomSheet>
  );
}
