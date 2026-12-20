interface ProgressBarProps {
  value: number;
  max: number;
  color?: string;
}

export function ProgressBar({ value, max, color = 'var(--accent-primary)' }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="kairo-progress-track">
      <div
        className="kairo-progress-fill"
        style={{ width: `${pct}%`, background: color }}
      />
    </div>
  );
}
