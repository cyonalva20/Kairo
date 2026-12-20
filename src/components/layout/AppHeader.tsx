import { AlertTriangle, Cloud, CloudOff, Loader2, SlidersHorizontal } from 'lucide-react';
import { getCycleDay } from '../../data/services/dateUtils';
import { isSupabaseConfigured } from '../../data/supabase/client';
import { useSyncStatus } from '../../data/supabase/syncStatus';

interface AppHeaderProps {
  fechaInicioCiclo: string;
  onOpenProfile: () => void;
}

export function AppHeader({ fechaInicioCiclo, onOpenProfile }: AppHeaderProps) {
  const cycleDay = getCycleDay(fechaInicioCiclo, 90);
  const progressPct = Math.min(100, Math.round((cycleDay / 90) * 100));
  const sync = useSyncStatus();

  const renderSyncChip = () => {
    if (!isSupabaseConfigured || sync.state === 'local') return null;

    if (sync.state === 'syncing') {
      return (
        <span
          className="kairo-badge"
          style={{
            padding: '2px 7px',
            fontSize: 10,
            color: 'var(--text-secondary)',
            gap: 4,
          }}
        >
          <Loader2 size={10} className="kairo-spin" /> Sync…
        </span>
      );
    }

    if (sync.state === 'offline_cache') {
      return (
        <span
          className="kairo-badge"
          style={{
            padding: '2px 7px',
            fontSize: 10,
            color: 'var(--accent-warning)',
            background: 'var(--accent-warning-soft)',
            borderColor: 'rgba(251, 191, 36, 0.3)',
            gap: 4,
          }}
          title="Mostrando caché local sin conexión al servidor"
        >
          <CloudOff size={10} /> Caché offline
        </span>
      );
    }

    if (sync.state === 'error') {
      return (
        <span
          className="kairo-badge"
          style={{
            padding: '2px 7px',
            fontSize: 10,
            color: 'var(--accent-expense)',
            background: 'var(--accent-expense-soft)',
            borderColor: 'rgba(248, 113, 113, 0.3)',
            gap: 4,
          }}
          title={sync.errorMessage ?? 'Error de sincronización'}
        >
          <AlertTriangle size={10} /> Error sync
        </span>
      );
    }

    return (
      <span
        className="kairo-badge"
        style={{
          padding: '2px 7px',
          fontSize: 10,
          color: 'var(--accent-food)',
          background: 'var(--accent-food-soft)',
          borderColor: 'transparent',
          gap: 4,
        }}
        title="Nube sincronizada con Supabase"
      >
        <Cloud size={10} /> Nube OK
      </span>
    );
  };

  return (
    <header className="kairo-header">
      <div className="kairo-brand">
        <div className="kairo-brand-row">
          <span className="kairo-wordmark">Kairo</span>
          <span className="kairo-dot" aria-hidden="true" />
          {renderSyncChip()}
        </div>
        <div className="kairo-cycle-pill tabular">
          <span>Día {cycleDay} de 90</span>
          <span className="kairo-cycle-bar" aria-hidden="true">
            <span className="kairo-cycle-fill" style={{ width: `${progressPct}%` }} />
          </span>
        </div>
      </div>

      <button
        type="button"
        className="kairo-icon-btn"
        onClick={onOpenProfile}
        aria-label="Abrir perfil y configuración"
      >
        <SlidersHorizontal size={18} strokeWidth={2} />
      </button>
    </header>
  );
}
