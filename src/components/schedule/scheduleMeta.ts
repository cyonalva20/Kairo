import type { ScheduleBlock, ScheduleCategory } from '../../data/models/types';

export const CATEGORY_META: Record<
  ScheduleCategory,
  { label: string; color: string; bg: string }
> = {
  gym: { label: 'Gym', color: 'var(--accent-primary)', bg: 'var(--accent-primary-soft)' },
  comida: { label: 'Comida', color: 'var(--accent-food)', bg: 'var(--accent-food-soft)' },
  sueno: { label: 'Sueño', color: 'var(--accent-sleep)', bg: 'var(--accent-sleep-soft)' },
  habito: { label: 'Hábito', color: 'var(--accent-water)', bg: 'var(--accent-water-soft)' },
  ocio: { label: 'Ocio', color: '#e4e4e7', bg: 'rgba(255,255,255,0.08)' },
  proyecto: { label: 'Proyecto', color: 'var(--accent-fat)', bg: 'var(--accent-fat-soft)' },
};

export const SOURCE_LABELS: Record<ScheduleBlock['source'], string> = {
  manual: 'Manual',
  nutrition_agent: 'Nutrición',
  gym_agent: 'Gym',
  sleep: 'Sueño',
};
