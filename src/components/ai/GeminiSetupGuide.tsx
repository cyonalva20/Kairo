import { ExternalLink, KeyRound, Sparkles, X } from 'lucide-react';
import { BottomSheet } from '../ui/BottomSheet';

const SESSION_DISMISS_KEY = 'kairo_gemini_onboarding_dismissed';

export function isGeminiOnboardingDismissed(): boolean {
  try {
    return sessionStorage.getItem(SESSION_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissGeminiOnboardingForSession(): void {
  try {
    sessionStorage.setItem(SESSION_DISMISS_KEY, '1');
  } catch {
    // ignore
  }
}

interface GeminiStepsProps {
  onOpenProfile: () => void;
  onDismiss?: () => void;
  compact?: boolean;
}

export function GeminiSetupCard({ onOpenProfile, onDismiss, compact = false }: GeminiStepsProps) {
  return (
    <div
      className="kairo-card kairo-card-compact"
      style={{
        background: 'rgba(226, 241, 99, 0.055)',
        borderColor: 'rgba(226, 241, 99, 0.3)',
        gap: 10,
      }}
    >
      <div className="kairo-row-between" style={{ alignItems: 'flex-start' }}>
        <div className="kairo-row" style={{ gap: 8 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              background: 'var(--accent-primary-soft)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <KeyRound size={15} color="var(--accent-primary)" />
          </div>
          <div className="kairo-stack-xs" style={{ gap: 1 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
              Conecta tu API Key de Gemini
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Activa análisis real con IA y fotos en 3 pasos
            </span>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={onDismiss}
            style={{ color: 'var(--text-tertiary)', padding: 4 }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      <ol
        style={{
          margin: 0,
          paddingLeft: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: compact ? 4 : 6,
          fontSize: 12.5,
          color: 'var(--text-secondary)',
          lineHeight: 1.4,
        }}
      >
        <li>
          Entra a{' '}
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: 'var(--accent-primary)',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              fontWeight: 600,
            }}
          >
            Google AI Studio <ExternalLink size={11} />
          </a>{' '}
          con tu cuenta de Google.
        </li>
        <li>Pulsa <strong>Create API key</strong> y copia la clave generada.</li>
        <li>Pégala en <strong>Perfil → Inteligencia Artificial (Gemini)</strong>. Se guarda solo en tu dispositivo.</li>
      </ol>

      <div className="kairo-row" style={{ gap: 8 }}>
        <button
          type="button"
          className="kairo-btn kairo-btn-accent kairo-btn-sm"
          style={{ flex: 1 }}
          onClick={onOpenProfile}
        >
          <Sparkles size={14} /> Configurar API Key
        </button>
        {onDismiss && (
          <button
            type="button"
            className="kairo-btn kairo-btn-ghost kairo-btn-sm"
            onClick={onDismiss}
          >
            Recordar después
          </button>
        )}
      </div>
    </div>
  );
}

interface GeminiOnboardingModalProps {
  open: boolean;
  onOpenProfile: () => void;
  onDismiss: () => void;
}

export function GeminiOnboardingModal({
  open,
  onOpenProfile,
  onDismiss,
}: GeminiOnboardingModalProps) {
  return (
    <BottomSheet open={open} title="Activa la IA en Kairo" onClose={onDismiss}>
      <p className="kairo-sub">
        Para usar el análisis de comidas por foto, tu Personal Trainer, el Estilista y el Agente de
        Grooming con inteligencia real, conecta tu propia clave gratuita de Google AI Studio.
      </p>
      <GeminiSetupCard
        onOpenProfile={onOpenProfile}
        onDismiss={onDismiss}
      />
      <p style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.35 }}>
        Tu clave nunca se sube a servidores de Kairo ni a Supabase; permanece únicamente en{' '}
        <code>localStorage</code> de este navegador.
      </p>
    </BottomSheet>
  );
}
