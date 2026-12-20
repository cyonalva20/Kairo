export const DAY_LABELS_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
export const DAY_LABELS_FULL = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentYearMonth(): string {
  return getTodayIso().slice(0, 7);
}

export function shiftDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Convierte Date a índice semanal donde 0 = Lunes y 6 = Domingo. */
export function getMondayBasedDayIndex(date: Date = new Date()): number {
  const jsDay = date.getDay(); // 0 = Dom ... 6 = Sab
  return (jsDay + 6) % 7;
}

export function getCycleDay(fechaInicioCiclo: string, totalDays = 90): number {
  const [sy, sm, sd] = fechaInicioCiclo.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = today.getTime() - start.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000) + 1;
  return Math.max(1, Math.min(totalDays, diffDays));
}

export function formatReadableDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatTimeRange(horaInicio: string, duracionMin: number): string {
  const [h, m] = horaInicio.split(':').map(Number);
  const endTotal = h * 60 + m + duracionMin;
  const endH = String(Math.floor(endTotal / 60) % 24).padStart(2, '0');
  const endM = String(endTotal % 60).padStart(2, '0');
  return `${horaInicio} – ${endH}:${endM}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function calcSleepDurationMinutes(horaDormir: string, horaDespertar: string): number {
  const [sh, sm] = horaDormir.split(':').map(Number);
  const [eh, em] = horaDespertar.split(':').map(Number);
  let diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin <= 0) diffMin += 24 * 60;
  return diffMin;
}

export function calcSleepDurationHours(horaDormir: string, horaDespertar: string): number {
  const diffMin = calcSleepDurationMinutes(horaDormir, horaDespertar);
  return Math.round((diffMin / 60) * 10) / 10;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const CURRENCY_CODE = 'PEN' as const;
export const CURRENCY_SYMBOL = 'S/' as const;

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}${CURRENCY_SYMBOL} ${formatted}`;
}
