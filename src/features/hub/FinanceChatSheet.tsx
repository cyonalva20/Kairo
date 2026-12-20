import {
  AlertCircle,
  AlertTriangle,
  Check,
  Loader2,
  Send,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GeminiSetupCard } from '../../components/ai/GeminiSetupGuide';
import { BottomSheet } from '../../components/ui/BottomSheet';
import type { FinanceTx } from '../../data/models/types';
import { formatCurrency } from '../../data/services/dateUtils';
import {
  analyzeFinanceWithAI,
  computeLocalFinanceAlerts,
  FINANCE_DISCLAIMER,
  loadFinanceAgentState,
  MissingGeminiKeyError,
  saveFinanceAgentState,
  type FinanceAIPlanResult,
  type FinanceAlertSeverity,
  type FinanceChatMessage,
  type FinanceGoalConfig,
} from '../../data/services/financeAgent';
import { isGeminiConfigured } from '../../data/services/geminiClient';

interface FinanceChatSheetProps {
  open: boolean;
  authUserId: string | null;
  txs: FinanceTx[];
  presupuestoMensual: number;
  onClose: () => void;
  onOpenProfileGemini: () => void;
  onStateChanged?: () => void;
}

const SEV_STYLE: Record<FinanceAlertSeverity, { color: string; bg: string; border: string }> = {
  danger: {
    color: 'var(--accent-expense)',
    bg: 'var(--accent-expense-soft)',
    border: 'rgba(248, 113, 113, 0.34)',
  },
  warning: {
    color: 'var(--accent-warning)',
    bg: 'var(--accent-warning-soft)',
    border: 'rgba(251, 191, 36, 0.34)',
  },
  info: {
    color: 'var(--accent-food)',
    bg: 'var(--accent-food-soft)',
    border: 'rgba(52, 211, 153, 0.28)',
  },
};

export function FinanceChatSheet({
  open,
  authUserId,
  txs,
  presupuestoMensual,
  onClose,
  onOpenProfileGemini,
  onStateChanged,
}: FinanceChatSheetProps) {
  const [tab, setTab] = useState<'objetivo' | 'chat'>('chat');
  const [goal, setGoal] = useState<FinanceGoalConfig>(() => loadFinanceAgentState(authUserId).goal);
  const [lastPlan, setLastPlan] = useState<FinanceAIPlanResult | null>(
    () => loadFinanceAgentState(authUserId).lastPlan
  );
  const [messages, setMessages] = useState<FinanceChatMessage[]>(
    () => loadFinanceAgentState(authUserId).messages
  );

  const [chatInput, setChatInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingKey, setMissingKey] = useState(!isGeminiConfigured());
  const [feedback, setFeedback] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const saved = loadFinanceAgentState(authUserId);
    setGoal(saved.goal);
    setLastPlan(saved.lastPlan);
    setMessages(saved.messages);
    setMissingKey(!isGeminiConfigured());
    setErrorMsg(null);
  }, [open, authUserId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const localSummary = computeLocalFinanceAlerts({
    txs,
    presupuestoMensual,
    goal,
  });

  const persist = (
    nextGoal: FinanceGoalConfig,
    nextPlan: FinanceAIPlanResult | null,
    nextMsgs: FinanceChatMessage[]
  ) => {
    saveFinanceAgentState(authUserId, {
      goal: nextGoal,
      lastPlan: nextPlan,
      messages: nextMsgs.slice(-20),
    });
    onStateChanged?.();
  };

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((c) => (c === msg ? null : c)), 2500);
  };

  const handleSaveGoal = (e: FormEvent) => {
    e.preventDefault();
    persist(goal, lastPlan, messages);
    flash('Objetivo financiero guardado');
    setTab('chat');
  };

  const runAnalysis = async (userMessage?: string) => {
    setErrorMsg(null);
    if (!isGeminiConfigured()) {
      setMissingKey(true);
      return;
    }

    setLoading(true);
    const nextMessages: FinanceChatMessage[] = userMessage
      ? [...messages, { id: `u-${Date.now()}`, role: 'user', text: userMessage }]
      : messages;
    if (userMessage) setMessages(nextMessages);

    try {
      const plan = await analyzeFinanceWithAI({
        txs,
        presupuestoMensual,
        goal,
        userMessage,
      });
      const updatedMsgs: FinanceChatMessage[] = [
        ...nextMessages,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: plan.mensaje,
          plan,
        },
      ];
      setLastPlan(plan);
      setMessages(updatedMsgs);
      persist(goal, plan, updatedMsgs);
    } catch (err) {
      if (err instanceof MissingGeminiKeyError) {
        setMissingKey(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'No se pudo analizar tus finanzas.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || loading) return;
    setChatInput('');
    await runAnalysis(text);
  };

  return (
    <BottomSheet open={open} title="Coach Financiero IA" onClose={onClose}>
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
        <span>{FINANCE_DISCLAIMER}</span>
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

      <div className="kairo-segmented" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={tab === 'chat'}
          onClick={() => setTab('chat')}
        >
          <Sparkles size={14} /> Alertas y chat
        </button>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={tab === 'objetivo'}
          onClick={() => setTab('objetivo')}
        >
          <Target size={14} /> Mi objetivo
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
          }}
        >
          <Check size={12} /> {feedback}
        </div>
      )}

      {tab === 'objetivo' ? (
        <form onSubmit={handleSaveGoal} className="kairo-stack-sm" style={{ gap: 12 }}>
          <label className="kairo-field">
            <span className="kairo-label">Objetivo financiero principal</span>
            <textarea
              rows={2}
              value={goal.objetivo}
              onChange={(e) => setGoal({ ...goal, objetivo: e.target.value })}
              placeholder="Ej. Juntar fondo de emergencia de S/ 5,000 o reducir delivery"
              required
            />
          </label>
          <div className="kairo-grid-2">
            <label className="kairo-field">
              <span className="kairo-label">Meta ahorro mensual (S/)</span>
              <input
                type="number"
                min="0"
                step="10"
                value={goal.metaAhorroMensual}
                onChange={(e) =>
                  setGoal({ ...goal, metaAhorroMensual: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </label>
            <label className="kairo-field">
              <span className="kairo-label">Tope semanal (S/, 0 = auto)</span>
              <input
                type="number"
                min="0"
                step="10"
                value={goal.presupuestoSemanal}
                onChange={(e) =>
                  setGoal({ ...goal, presupuestoSemanal: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </label>
          </div>
          <span className="kairo-sub" style={{ fontSize: 12 }}>
            Presupuesto mensual actual: <strong className="tabular">{formatCurrency(presupuestoMensual)}</strong>.
            Si dejas el tope semanal en 0, se calcula automáticamente como{' '}
            <strong className="tabular">{formatCurrency(localSummary.presupuestoSemanalEfectivo)}</strong>.
          </span>
          <button type="submit" className="kairo-btn kairo-btn-accent">
            <Check size={15} /> Guardar objetivo
          </button>
        </form>
      ) : (
        <div className="kairo-stack-sm" style={{ gap: 11 }}>
          {/* Resumen real basado en finance_tx */}
          <div
            className="kairo-card kairo-card-compact"
            style={{ background: 'var(--bg-elevated)', gap: 8 }}
          >
            <div className="kairo-row-between">
              <span className="kairo-eyebrow">Datos reales (sin inventar)</span>
              <span className="kairo-badge tabular">{txs.length} mov.</span>
            </div>
            <div className="kairo-grid-2">
              <div>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>Últimos 7 días</span>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 700 }}>
                  {formatCurrency(localSummary.gastoUltimos7Dias)}
                </div>
              </div>
              <div>
                <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>Gastos hormiga</span>
                <div
                  className="tabular"
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    color:
                      localSummary.gastosHormigaTotal >= 60
                        ? 'var(--accent-warning)'
                        : 'var(--text-primary)',
                  }}
                >
                  {formatCurrency(localSummary.gastosHormigaTotal)}
                </div>
              </div>
            </div>

            {localSummary.alertas.length > 0 && (
              <div className="kairo-stack-xs" style={{ gap: 5 }}>
                {localSummary.alertas.map((a) => {
                  const st = SEV_STYLE[a.severity];
                  return (
                    <div
                      key={a.id}
                      style={{
                        display: 'flex',
                        gap: 7,
                        padding: '7px 9px',
                        borderRadius: 9,
                        background: st.bg,
                        border: `1px solid ${st.border}`,
                        fontSize: 11.5,
                        lineHeight: 1.35,
                      }}
                    >
                      <AlertTriangle size={13} color={st.color} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <strong style={{ color: st.color }}>{a.titulo}: </strong>
                        <span style={{ color: 'var(--text-primary)' }}>{a.detalle}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              className="kairo-btn kairo-btn-accent kairo-btn-sm"
              disabled={loading}
              onClick={() => runAnalysis()}
            >
              {loading ? <Loader2 size={14} className="kairo-spin" /> : <TrendingUp size={14} />}
              Auditar mis finanzas con IA
            </button>
          </div>

          {/* Chat y plan IA */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
              maxHeight: 260,
              overflowY: 'auto',
            }}
          >
            {messages.length === 0 && (
              <p className="kairo-sub" style={{ textAlign: 'center', padding: '8px 4px' }}>
                Pulsa <strong>Auditar mis finanzas con IA</strong> o pregunta cómo ajustar tus gastos
                de esta semana en soles.
              </p>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: m.role === 'user' ? 'flex-end' : 'flex-start',
                  gap: 6,
                }}
              >
                <div
                  style={{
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

                {m.plan && (
                  <div
                    className="kairo-card kairo-card-compact"
                    style={{
                      width: '100%',
                      background: 'var(--bg-card)',
                      borderColor: 'rgba(226, 241, 99, 0.28)',
                      gap: 8,
                    }}
                  >
                    {m.plan.ahorroSemanalSugerido > 0 && (
                      <span
                        className="kairo-badge tabular"
                        style={{
                          alignSelf: 'flex-start',
                          color: 'var(--accent-primary)',
                          background: 'var(--accent-primary-soft)',
                          borderColor: 'transparent',
                        }}
                      >
                        Ahorro semanal sugerido: {formatCurrency(m.plan.ahorroSemanalSugerido)}
                      </span>
                    )}

                    {m.plan.planAccion.length > 0 && (
                      <div className="kairo-stack-xs" style={{ gap: 4 }}>
                        <span className="kairo-eyebrow">Plan de acción</span>
                        {m.plan.planAccion.map((step, i) => (
                          <span key={i} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            • {step}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form onSubmit={handleSend} className="kairo-row" style={{ gap: 8 }}>
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ej. ¿Cómo recorto S/ 150 esta semana?"
              disabled={loading}
              style={{ fontSize: 13.5 }}
            />
            <button
              type="submit"
              className="kairo-btn kairo-btn-primary"
              disabled={loading || !chatInput.trim()}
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
