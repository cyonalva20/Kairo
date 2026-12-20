import { Cloud, Loader2, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { isSupabaseConfigured, supabase } from '../../data/supabase/client';
import { BottomSheet } from '../ui/BottomSheet';

interface AuthFormProps {
  allowLocalSkip: boolean;
  onSkipLocal?: () => void;
  onAuthSuccess: () => Promise<void>;
}

function AuthForm({ allowLocalSkip, onSkipLocal, onAuthSuccess }: AuthFormProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setPassword('');
        await onAuthSuccess();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.session) {
          setPassword('');
          await onAuthSuccess();
        } else {
          setInfoMsg(
            'Cuenta creada. Revisa tu correo para confirmar el registro y luego inicia sesión.'
          );
          setMode('login');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de autenticación.';
      setErrorMsg(
        /invalid login credentials/i.test(msg)
          ? 'Correo o contraseña incorrectos.'
          : /already registered/i.test(msg)
            ? 'Este correo ya está registrado. Inicia sesión.'
            : /email not confirmed/i.test(msg)
              ? 'Debes confirmar tu correo antes de iniciar sesión.'
              : msg
      );
    } finally {
      setLoading(false);
    }
  };

  if (!isSupabaseConfigured) {
    return (
      <div
        className="kairo-card kairo-card-compact"
        style={{
          background: 'var(--accent-warning-soft)',
          borderColor: 'rgba(251, 191, 36, 0.35)',
          gap: 8,
        }}
      >
        <div className="kairo-row" style={{ gap: 8 }}>
          <Cloud size={16} color="var(--accent-warning)" />
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-warning)' }}>
            Supabase no configurado
          </span>
        </div>
        <p className="kairo-sub" style={{ fontSize: 12.5 }}>
          Añade <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en tu archivo{' '}
          <code>.env</code> y ejecuta <code>supabase/schema.sql</code> para habilitar la nube.
          Mientras tanto, Kairo funciona 100% local en IndexedDB.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="kairo-stack-sm" style={{ gap: 12 }}>
      <div className="kairo-segmented" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={mode === 'login'}
          onClick={() => {
            setMode('login');
            setErrorMsg(null);
            setInfoMsg(null);
          }}
        >
          <LogIn size={14} /> Iniciar sesión
        </button>
        <button
          type="button"
          className="kairo-segmented-btn"
          data-active={mode === 'register'}
          onClick={() => {
            setMode('register');
            setErrorMsg(null);
            setInfoMsg(null);
          }}
        >
          <UserPlus size={14} /> Registrarme
        </button>
      </div>

      <label className="kairo-field">
        <span className="kairo-label">Correo electrónico</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@email.com"
          autoComplete="email"
          required
        />
      </label>

      <label className="kairo-field">
        <span className="kairo-label">Contraseña</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mínimo 6 caracteres"
          minLength={6}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          required
        />
      </label>

      {errorMsg && (
        <div
          role="alert"
          style={{
            fontSize: 12.5,
            color: 'var(--accent-expense)',
            background: 'var(--accent-expense-soft)',
            border: '1px solid rgba(248, 113, 113, 0.3)',
            borderRadius: 'var(--radius-sm)',
            padding: '9px 12px',
          }}
        >
          {errorMsg}
        </div>
      )}

      {infoMsg && (
        <div
          style={{
            fontSize: 12.5,
            color: 'var(--accent-food)',
            background: 'var(--accent-food-soft)',
            border: '1px solid rgba(52, 211, 153, 0.3)',
            borderRadius: 'var(--radius-sm)',
            padding: '9px 12px',
          }}
        >
          {infoMsg}
        </div>
      )}

      <button type="submit" className="kairo-btn kairo-btn-accent" disabled={loading}>
        {loading ? (
          <Loader2 size={16} className="kairo-spin" />
        ) : mode === 'login' ? (
          'Entrar a Kairo'
        ) : (
          'Crear cuenta'
        )}
      </button>

      {/* Cuando Supabase está configurado nunca se permite saltar el login a modo local */}
      {allowLocalSkip && !isSupabaseConfigured && onSkipLocal && (
        <button
          type="button"
          className="kairo-btn kairo-btn-ghost kairo-btn-sm"
          onClick={onSkipLocal}
        >
          Seguir en modo local (offline)
        </button>
      )}
    </form>
  );
}

interface AuthScreenProps {
  onAuthSuccess: () => Promise<void>;
}

/** Pantalla obligatoria de autenticación cuando Supabase está configurado y no hay sesión. */
export function AuthScreen({ onAuthSuccess }: AuthScreenProps) {
  return (
    <div className="kairo-viewport">
      <div
        className="kairo-shell"
        style={{
          justifyContent: 'center',
          padding: 'calc(24px + var(--safe-top)) 20px calc(24px + var(--safe-bottom))',
          gap: 20,
        }}
      >
        <div className="kairo-stack-xs" style={{ alignItems: 'center', textAlign: 'center', gap: 8 }}>
          <div className="kairo-brand-row">
            <span className="kairo-wordmark" style={{ fontSize: 32 }}>
              Kairo
            </span>
            <span className="kairo-dot" style={{ width: 8, height: 8 }} />
          </div>
          <p className="kairo-sub" style={{ maxWidth: 290 }}>
            Inicia sesión para acceder a tu cuenta sincronizada en la nube.
          </p>
        </div>

        <div className="kairo-card kairo-card-hero" style={{ gap: 14 }}>
          <div className="kairo-row" style={{ gap: 7, justifyContent: 'center' }}>
            <ShieldCheck size={15} color="var(--accent-primary)" />
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
              Datos privados aislados por cuenta
            </span>
          </div>
          <AuthForm allowLocalSkip={false} onAuthSuccess={onAuthSuccess} />
        </div>

        <p
          style={{
            fontSize: 11.5,
            color: 'var(--text-tertiary)',
            textAlign: 'center',
            lineHeight: 1.4,
          }}
        >
          Supabase es la fuente de verdad de tu cuenta. IndexedDB se mantiene como caché offline
          aislada para tu sesión.
        </p>
      </div>
    </div>
  );
}

interface AuthSheetProps {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: () => Promise<void>;
}

export function AuthSheet({ open, onClose, onAuthSuccess }: AuthSheetProps) {
  return (
    <BottomSheet open={open} title="Cuenta en la nube" onClose={onClose}>
      <AuthForm
        allowLocalSkip={!isSupabaseConfigured}
        onSkipLocal={onClose}
        onAuthSuccess={async () => {
          await onAuthSuccess();
          onClose();
        }}
      />
    </BottomSheet>
  );
}
