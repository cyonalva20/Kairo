import {
  AlertTriangle,
  Check,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  RotateCcw,
  Smartphone,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UserProfileRecord } from '../../data/models/types';
import { kairoRepos } from '../../data/repositories';
import { getGeminiApiKey, setGeminiApiKey } from '../../data/services/geminiClient';
import { exportKairoBackup, resetKairoDemoData } from '../../data/services/kairoService';
import { isSupabaseConfigured } from '../../data/supabase/client';
import { useSyncStatus } from '../../data/supabase/syncStatus';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { BottomSheet } from '../ui/BottomSheet';

interface ProfileSheetProps {
  open: boolean;
  focusGemini?: boolean;
  profile: UserProfileRecord;
  authUserId: string | null;
  authUserEmail: string | null;
  hasLocalDataToMigrate: boolean;
  migrating: boolean;
  onOpenAuth: () => void;
  onSignOut: () => Promise<void>;
  onMigrateLocal: () => Promise<void>;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function ProfileSheet({
  open,
  focusGemini = false,
  profile,
  authUserId,
  authUserEmail,
  hasLocalDataToMigrate,
  migrating,
  onOpenAuth,
  onSignOut,
  onMigrateLocal,
  onClose,
  onUpdated,
}: ProfileSheetProps) {
  const [peso, setPeso] = useState(String(profile.peso));
  const [estatura, setEstatura] = useState(String(profile.estatura));
  const [edad, setEdad] = useState(String(profile.edad));
  const [objetivo, setObjetivo] = useState(profile.objetivo);
  const [metaSuenoHoras, setMetaSuenoHoras] = useState(String(profile.metaSuenoHoras));
  const [horaDormirObj, setHoraDormirObj] = useState(profile.horaDormirObj);
  const [horaDespertarObj, setHoraDespertarObj] = useState(profile.horaDespertarObj);
  const [kcalMeta, setKcalMeta] = useState(String(profile.kcalMeta));
  const [protMeta, setProtMeta] = useState(String(profile.protMeta));
  const [carbMeta, setCarbMeta] = useState(String(profile.carbMeta));
  const [grasaMeta, setGrasaMeta] = useState(String(profile.grasaMeta));
  const [presupuestoMensual, setPresupuestoMensual] = useState(String(profile.presupuestoMensual));
  const [estiloModa, setEstiloModa] = useState(profile.estiloModa);
  const [geminiKey, setGeminiKey] = useState(() => getGeminiApiKey());
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const geminiInputRef = useRef<HTMLInputElement | null>(null);

  const { canPromptInstall, isIos, isInstalled, promptInstall } = useInstallPrompt();
  const syncStatus = useSyncStatus();

  const aiActive = geminiKey.trim().length > 0;

  const syncMeta = (() => {
    if (!authUserEmail) {
      return {
        label: 'Modo local (IndexedDB)',
        color: 'var(--text-tertiary)',
        bg: 'var(--bg-elevated)',
        border: 'var(--border-subtle)',
        badgeText: 'Local',
      };
    }
    if (syncStatus.state === 'syncing') {
      return {
        label: 'Sincronizando…',
        color: 'var(--text-secondary)',
        bg: 'var(--bg-elevated)',
        border: 'var(--border-strong)',
        badgeText: 'Sincronizando',
      };
    }
    if (syncStatus.state === 'offline_cache') {
      return {
        label: 'Sin conexión (usando caché)',
        color: 'var(--accent-warning)',
        bg: 'var(--accent-warning-soft)',
        border: 'rgba(251, 191, 36, 0.34)',
        badgeText: 'Sin conexión (usando caché)',
      };
    }
    if (syncStatus.state === 'error') {
      return {
        label: 'Error de sync',
        color: 'var(--accent-expense)',
        bg: 'var(--accent-expense-soft)',
        border: 'rgba(248, 113, 113, 0.34)',
        badgeText: 'Error de sync',
      };
    }
    return {
      label: 'Nube sincronizada',
      color: 'var(--accent-food)',
      bg: 'var(--accent-food-soft)',
      border: 'rgba(52, 211, 153, 0.28)',
      badgeText: 'Nube sincronizada',
    };
  })();

  // Mantiene sincronizados los inputs si el perfil cambió desde otra pantalla (ej. tarjeta de sueño)
  useEffect(() => {
    if (!open) return;
    setPeso(String(profile.peso));
    setEstatura(String(profile.estatura));
    setEdad(String(profile.edad));
    setObjetivo(profile.objetivo);
    setMetaSuenoHoras(String(profile.metaSuenoHoras));
    setHoraDormirObj(profile.horaDormirObj);
    setHoraDespertarObj(profile.horaDespertarObj);
    setKcalMeta(String(profile.kcalMeta));
    setProtMeta(String(profile.protMeta));
    setCarbMeta(String(profile.carbMeta));
    setGrasaMeta(String(profile.grasaMeta));
    setPresupuestoMensual(String(profile.presupuestoMensual));
    setEstiloModa(profile.estiloModa);
    setGeminiKey(getGeminiApiKey());
    setShowGeminiKey(false);
    if (focusGemini) {
      window.setTimeout(() => {
        geminiInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        geminiInputRef.current?.focus();
      }, 220);
    }
  }, [open, focusGemini, profile]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const sleepChanged =
      horaDormirObj !== profile.horaDormirObj || horaDespertarObj !== profile.horaDespertarObj;

    setGeminiApiKey(geminiKey);

    await kairoRepos.profile.update({
      peso: Number(peso) || profile.peso,
      estatura: Number(estatura) || profile.estatura,
      edad: Number(edad) || profile.edad,
      objetivo: objetivo.trim() || profile.objetivo,
      metaSuenoHoras: Number(metaSuenoHoras) || profile.metaSuenoHoras,
      horaDormirObj,
      horaDespertarObj,
      kcalMeta: Number(kcalMeta) || profile.kcalMeta,
      protMeta: Number(protMeta) || profile.protMeta,
      carbMeta: Number(carbMeta) || profile.carbMeta,
      grasaMeta: Number(grasaMeta) || profile.grasaMeta,
      presupuestoMensual: Number(presupuestoMensual) || profile.presupuestoMensual,
      estiloModa: estiloModa.trim() || profile.estiloModa,
    });

    if (sleepChanged) {
      await kairoRepos.schedule.syncSleepBlocks(horaDormirObj, horaDespertarObj);
    }

    await onUpdated();
    setSavedFeedback(true);
    setTimeout(() => {
      setSavedFeedback(false);
      onClose();
    }, 550);
  };

  const handleExport = async () => {
    const payload = await exportKairoBackup(authUserId);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kairo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = async () => {
    await resetKairoDemoData();
    await onUpdated();
    onClose();
  };

  return (
    <BottomSheet open={open} title="Perfil y sistema" onClose={onClose}>
      {!isInstalled && (
        <div
          className="kairo-card kairo-card-compact"
          style={{
            background: 'rgba(226, 241, 99, 0.06)',
            borderColor: 'rgba(226, 241, 99, 0.22)',
          }}
        >
          <div className="kairo-row-between">
            <div className="kairo-row">
              <Smartphone size={16} color="var(--accent-primary)" />
              <div className="kairo-stack-xs" style={{ gap: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>Instalar Kairo</span>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  {isIos
                    ? 'Safari: Compartir → Añadir a pantalla de inicio'
                    : 'Úsala como app nativa en pantalla completa'}
                </span>
              </div>
            </div>
            {canPromptInstall && (
              <button
                type="button"
                className="kairo-btn kairo-btn-accent kairo-btn-sm"
                onClick={promptInstall}
              >
                Instalar
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className="kairo-card kairo-card-compact"
        style={{
          background: syncMeta.bg,
          borderColor: syncMeta.border,
          gap: 10,
        }}
      >
        <div className="kairo-row-between">
          <div className="kairo-row" style={{ gap: 8, minWidth: 0 }}>
            {!authUserEmail || syncStatus.state === 'offline_cache' ? (
              <CloudOff size={16} color={syncMeta.color} />
            ) : syncStatus.state === 'error' ? (
              <AlertTriangle size={16} color={syncMeta.color} />
            ) : syncStatus.state === 'syncing' ? (
              <Loader2 size={16} color={syncMeta.color} className="kairo-spin" />
            ) : (
              <Cloud size={16} color={syncMeta.color} />
            )}
            <div className="kairo-stack-xs" style={{ gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{syncMeta.label}</span>
              <span
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-secondary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {authUserEmail
                  ? authUserEmail
                  : isSupabaseConfigured
                    ? 'Sesión requerida para acceder a la nube'
                    : 'Añade VITE_SUPABASE_URL y ANON_KEY para activar nube'}
              </span>
            </div>
          </div>

          {authUserEmail ? (
            <button
              type="button"
              className="kairo-btn kairo-btn-danger kairo-btn-sm"
              onClick={async () => {
                await onSignOut();
                onClose();
              }}
            >
              <LogOut size={13} /> Salir
            </button>
          ) : (
            <button
              type="button"
              className="kairo-btn kairo-btn-primary kairo-btn-sm"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
            >
              Entrar
            </button>
          )}
        </div>

        {authUserEmail && syncStatus.state === 'offline_cache' && (
          <span style={{ fontSize: 11.5, color: 'var(--accent-warning)', lineHeight: 1.35 }}>
            Mostrando tu caché local aislada. Los cambios recientes no están confirmados en
            Supabase hasta recuperar conexión.
          </span>
        )}

        {authUserEmail && syncStatus.state === 'error' && syncStatus.errorMessage && (
          <span style={{ fontSize: 11.5, color: 'var(--accent-expense)', lineHeight: 1.35 }}>
            {syncStatus.errorMessage}
          </span>
        )}

        {authUserEmail && syncStatus.state === 'synced' && syncStatus.lastSyncedAt && (
          <span className="tabular" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
            Última confirmación en servidor:{' '}
            {new Date(syncStatus.lastSyncedAt).toLocaleTimeString('es-ES', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </span>
        )}

        {authUserEmail && hasLocalDataToMigrate && (
          <button
            type="button"
            className="kairo-btn kairo-btn-accent kairo-btn-sm"
            disabled={migrating}
            onClick={onMigrateLocal}
            style={{ width: '100%' }}
          >
            {migrating ? (
              <>
                <Loader2 size={14} className="kairo-spin" /> Migrando datos…
              </>
            ) : (
              <>
                <UploadCloud size={14} /> Migrar mis datos locales a mi cuenta
              </>
            )}
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="kairo-stack-sm" style={{ gap: 12 }}>
        <div
          className="kairo-card kairo-card-compact"
          style={{
            background: aiActive ? 'rgba(226, 241, 99, 0.05)' : 'var(--bg-elevated)',
            borderColor: aiActive ? 'rgba(226, 241, 99, 0.25)' : 'var(--border-subtle)',
            gap: 10,
          }}
        >
          <div className="kairo-row-between">
            <div className="kairo-row" style={{ gap: 7 }}>
              <Sparkles
                size={15}
                color={aiActive ? 'var(--accent-primary)' : 'var(--text-tertiary)'}
              />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Inteligencia Artificial (Gemini)</span>
            </div>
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
              {aiActive ? 'IA activa' : 'Modo demo'}
            </span>
          </div>

          <label className="kairo-field">
            <span className="kairo-label">API Key de Gemini</span>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                ref={geminiInputRef}
                type={showGeminiKey ? 'text' : 'password'}
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                style={{ paddingRight: 44 }}
              />
              <button
                type="button"
                aria-label={showGeminiKey ? 'Ocultar API Key' : 'Mostrar API Key'}
                onClick={() => setShowGeminiKey((v) => !v)}
                style={{
                  position: 'absolute',
                  right: 6,
                  width: 34,
                  height: 34,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                }}
              >
                {showGeminiKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          <span style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.35 }}>
            Se guarda solo en este dispositivo (localStorage). Sin clave, Kairo usa respuestas
            mock realistas para probar toda la interfaz.
          </span>
        </div>

        <span className="kairo-eyebrow">Datos base</span>
        <div className="kairo-grid-3">
          <label className="kairo-field">
            <span className="kairo-label">Peso (kg)</span>
            <input type="number" step="0.1" value={peso} onChange={(e) => setPeso(e.target.value)} />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Estatura (cm)</span>
            <input type="number" value={estatura} onChange={(e) => setEstatura(e.target.value)} />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Edad</span>
            <input type="number" value={edad} onChange={(e) => setEdad(e.target.value)} />
          </label>
        </div>

        <label className="kairo-field">
          <span className="kairo-label">Objetivo actual</span>
          <input value={objetivo} onChange={(e) => setObjetivo(e.target.value)} />
        </label>

        <span className="kairo-eyebrow" style={{ marginTop: 4 }}>Sueño</span>
        <div className="kairo-grid-3">
          <label className="kairo-field">
            <span className="kairo-label">Meta (h)</span>
            <input
              type="number"
              step="0.5"
              value={metaSuenoHoras}
              onChange={(e) => setMetaSuenoHoras(e.target.value)}
            />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Dormir</span>
            <input type="time" value={horaDormirObj} onChange={(e) => setHoraDormirObj(e.target.value)} />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Despertar</span>
            <input
              type="time"
              value={horaDespertarObj}
              onChange={(e) => setHoraDespertarObj(e.target.value)}
            />
          </label>
        </div>

        <span className="kairo-eyebrow" style={{ marginTop: 4 }}>Macros diarios</span>
        <div className="kairo-grid-2">
          <label className="kairo-field">
            <span className="kairo-label">Calorías (kcal)</span>
            <input type="number" value={kcalMeta} onChange={(e) => setKcalMeta(e.target.value)} />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Proteína (g)</span>
            <input type="number" value={protMeta} onChange={(e) => setProtMeta(e.target.value)} />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Carbos (g)</span>
            <input type="number" value={carbMeta} onChange={(e) => setCarbMeta(e.target.value)} />
          </label>
          <label className="kairo-field">
            <span className="kairo-label">Grasa (g)</span>
            <input type="number" value={grasaMeta} onChange={(e) => setGrasaMeta(e.target.value)} />
          </label>
        </div>

        <span className="kairo-eyebrow" style={{ marginTop: 4 }}>Moda y finanzas</span>
        <label className="kairo-field">
          <span className="kairo-label">Estilo de moda</span>
          <input value={estiloModa} onChange={(e) => setEstiloModa(e.target.value)} />
        </label>
        <label className="kairo-field">
          <span className="kairo-label">Presupuesto mensual (S/)</span>
          <input
            type="number"
            value={presupuestoMensual}
            onChange={(e) => setPresupuestoMensual(e.target.value)}
          />
        </label>

        <button type="submit" className="kairo-btn kairo-btn-primary" style={{ marginTop: 6 }}>
          {savedFeedback ? (
            <>
              <Check size={16} /> Guardado
            </>
          ) : (
            'Guardar perfil'
          )}
        </button>
      </form>

      <div
        className={isSupabaseConfigured ? 'kairo-stack-sm' : 'kairo-grid-2'}
        style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}
      >
        <button type="button" className="kairo-btn kairo-btn-ghost kairo-btn-sm" onClick={handleExport}>
          <Download size={14} /> Exportar JSON
        </button>
        {!isSupabaseConfigured && (
          <button type="button" className="kairo-btn kairo-btn-danger kairo-btn-sm" onClick={handleReset}>
            <RotateCcw size={14} /> Reset demo
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
