import { CalendarDays, Dumbbell, Flame, Home, LayoutGrid } from 'lucide-react';
import type { AppTab } from '../../data/models/types';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Home }[] = [
  { id: 'hoy', label: 'Hoy', icon: Home },
  { id: 'horario', label: 'Horario', icon: CalendarDays },
  { id: 'gym', label: 'Gym', icon: Dumbbell },
  { id: 'macros', label: 'Macros', icon: Flame },
  { id: 'hub', label: 'Hub', icon: LayoutGrid },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav className="kairo-nav" aria-label="Navegación principal">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            className="kairo-nav-item"
            data-active={isActive}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(id)}
          >
            <Icon size={20} strokeWidth={isActive ? 2.25 : 1.75} />
            <span className="kairo-nav-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
