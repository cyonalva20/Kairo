import type { FinanceTx } from '../models/types';
import {
  formatCurrency,
  getCurrentYearMonth,
  getTodayIso,
  shiftDaysIso,
} from './dateUtils';
import { generateGeminiJson, isGeminiConfigured } from './geminiClient';
import { MissingGeminiKeyError } from './groomingAgent';

export { MissingGeminiKeyError };

export const FINANCE_DISCLAIMER =
  'Este análisis es orientativo y educativo; no constituye asesoría financiera, contable ni tributaria profesional.';

export const FINANCE_SYSTEM_PROMPT = `Eres un coach financiero personal dentro de la app Kairo.
Trabajas siempre en Soles peruanos (PEN, símbolo S/).
Analizas EXCLUSIVAMENTE los movimientos reales de finance_tx y el objetivo financiero/presupuesto del usuario, SIN inventar ingresos, gastos ni montos.
Devuelves SIEMPRE JSON estructurado en español con:
- mensaje: resumen claro, directo y práctico en S/
- alertas: lista de alertas accionables (gastos hormiga, ritmo de gasto, concentración por categoría, balance)
- planAccion: pasos concretos para la semana/mes en S/
- ahorroSemanalSugerido: monto numérico en S/ (0 si no aplica).`;

export type FinanceAlertSeverity = 'info' | 'warning' | 'danger';
export type FinanceAlertKind = 'hormiga' | 'ritmo' | 'categoria' | 'balance';

export interface FinanceAlert {
  id: string;
  kind: FinanceAlertKind;
  severity: FinanceAlertSeverity;
  titulo: string;
  detalle: string;
  monto?: number;
}

export interface FinanceGoalConfig {
  objetivo: string;
  metaAhorroMensual: number; // S/
  presupuestoSemanal: number; // S/ (0 = derivar de presupuestoMensual / 4)
}

export interface FinanceAIPlanResult {
  mensaje: string;
  alertas: Array<{ titulo: string; detalle: string; prioridad: FinanceAlertSeverity }>;
  planAccion: string[];
  ahorroSemanalSugerido: number;
  updatedAt: string;
}

export interface FinanceChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  plan?: FinanceAIPlanResult;
}

export interface SavedFinanceAgentState {
  goal: FinanceGoalConfig;
  lastPlan: FinanceAIPlanResult | null;
  messages: FinanceChatMessage[];
}

export const DEFAULT_FINANCE_GOAL: FinanceGoalConfig = {
  objetivo: 'Reducir gastos hormiga y ahorrar cada semana',
  metaAhorroMensual: 400,
  presupuestoSemanal: 0,
};

const FINANCE_STORAGE_PREFIX = 'kairo_finance_agent_';

function storageKey(userId: string | null): string {
  return `${FINANCE_STORAGE_PREFIX}${userId ?? 'local'}`;
}

export function loadFinanceAgentState(userId: string | null): SavedFinanceAgentState {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { goal: DEFAULT_FINANCE_GOAL, lastPlan: null, messages: [] };
    const parsed = JSON.parse(raw) as Partial<SavedFinanceAgentState>;
    return {
      goal: { ...DEFAULT_FINANCE_GOAL, ...(parsed.goal ?? {}) },
      lastPlan: parsed.lastPlan ?? null,
      messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-20) : [],
    };
  } catch {
    return { goal: DEFAULT_FINANCE_GOAL, lastPlan: null, messages: [] };
  }
}

export function saveFinanceAgentState(userId: string | null, state: SavedFinanceAgentState): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export interface LocalFinanceSummary {
  yearMonth: string;
  gastoUltimos7Dias: number;
  ingresosMes: number;
  gastosMes: number;
  balanceMes: number;
  gastosHormigaCount: number;
  gastosHormigaTotal: number;
  topCategoria: { nombre: string; monto: number; pctPresupuesto: number } | null;
  presupuestoSemanalEfectivo: number;
  disponibleParaMeta: number;
  alertas: FinanceAlert[];
}

const ANT_EXPENSE_THRESHOLD = 35; // S/ 35 o menos cuenta como compra pequeña para detectar gastos hormiga
const ANT_EXPENSE_CATEGORIES = /(snack|caf[eé]|delivery|app|pasaje|comida|otros|salida|bodega|taxi)/i;

/**
 * Calcula alertas locales 100% reales a partir de `finance_tx` (sin inventar datos).
 */
export function computeLocalFinanceAlerts(params: {
  txs: FinanceTx[];
  presupuestoMensual: number;
  goal: FinanceGoalConfig;
  yearMonth?: string;
}): LocalFinanceSummary {
  const today = getTodayIso();
  const weekStart = shiftDaysIso(today, -6);
  const yearMonth = params.yearMonth ?? getCurrentYearMonth();
  const presupuestoMensual = Math.max(0, params.presupuestoMensual);

  const monthTxs = params.txs.filter((t) => t.fecha.startsWith(yearMonth));
  const weekExpenses = params.txs.filter(
    (t) => t.tipo === 'gasto' && t.fecha >= weekStart && t.fecha <= today
  );

  const ingresosMes = monthTxs
    .filter((t) => t.tipo === 'ingreso')
    .reduce((sum, t) => sum + t.monto, 0);
  const gastosMes = monthTxs
    .filter((t) => t.tipo === 'gasto')
    .reduce((sum, t) => sum + t.monto, 0);
  const balanceMes = ingresosMes - gastosMes;
  const gastoUltimos7Dias = weekExpenses.reduce((sum, t) => sum + t.monto, 0);

  const presupuestoSemanalEfectivo =
    params.goal.presupuestoSemanal > 0
      ? params.goal.presupuestoSemanal
      : presupuestoMensual > 0
        ? Math.round((presupuestoMensual / 4.33) * 100) / 100
        : 0;

  // 1. Gastos hormiga (compras pequeñas repetidas en los últimos 7 días)
  const smallPurchases = weekExpenses.filter(
    (t) =>
      t.monto > 0 &&
      t.monto <= ANT_EXPENSE_THRESHOLD &&
      (ANT_EXPENSE_CATEGORIES.test(t.categoria) || ANT_EXPENSE_CATEGORIES.test(t.nota) || t.monto <= 20)
  );
  const gastosHormigaCount = smallPurchases.length;
  const gastosHormigaTotal = smallPurchases.reduce((sum, t) => sum + t.monto, 0);

  // 2. Concentración por categoría en el mes
  const catTotals = new Map<string, number>();
  for (const tx of monthTxs) {
    if (tx.tipo !== 'gasto') continue;
    const key = tx.categoria.trim() || 'Otros';
    catTotals.set(key, (catTotals.get(key) ?? 0) + tx.monto);
  }
  let topCategoria: LocalFinanceSummary['topCategoria'] = null;
  for (const [nombre, monto] of catTotals.entries()) {
    const base = presupuestoMensual > 0 ? presupuestoMensual : gastosMes;
    const pctPresupuesto = base > 0 ? Math.round((monto / base) * 100) : 0;
    if (!topCategoria || monto > topCategoria.monto) {
      topCategoria = { nombre, monto, pctPresupuesto };
    }
  }

  // 3. Disponible para la meta
  const disponibleParaMeta =
    ingresosMes > 0 ? balanceMes : Math.max(0, presupuestoMensual - gastosMes);

  const alertas: FinanceAlert[] = [];

  if (gastosHormigaCount >= 3 || gastosHormigaTotal >= 60) {
    alertas.push({
      id: 'alert-hormiga',
      kind: 'hormiga',
      severity: gastosHormigaTotal >= 120 || gastosHormigaCount >= 5 ? 'danger' : 'warning',
      titulo: `Gastos hormiga (${gastosHormigaCount} en 7 días)`,
      detalle: `Acumulas ${formatCurrency(gastosHormigaTotal)} en compras pequeñas (≤ S/ ${ANT_EXPENSE_THRESHOLD}).`,
      monto: gastosHormigaTotal,
    });
  }

  if (presupuestoSemanalEfectivo > 0 && gastoUltimos7Dias > presupuestoSemanalEfectivo * 0.8) {
    const over = gastoUltimos7Dias > presupuestoSemanalEfectivo;
    alertas.push({
      id: 'alert-ritmo',
      kind: 'ritmo',
      severity: over ? 'danger' : 'warning',
      titulo: over ? 'Ritmo semanal excedido' : 'Ritmo semanal alto',
      detalle: `Llevas ${formatCurrency(gastoUltimos7Dias)} en 7 días frente a ${formatCurrency(presupuestoSemanalEfectivo)} sugeridos/semana.`,
      monto: gastoUltimos7Dias,
    });
  }

  if (topCategoria && topCategoria.pctPresupuesto >= 35 && topCategoria.monto >= 50) {
    alertas.push({
      id: 'alert-categoria',
      kind: 'categoria',
      severity: topCategoria.pctPresupuesto >= 55 ? 'danger' : 'warning',
      titulo: `${topCategoria.nombre} concentra ${topCategoria.pctPresupuesto}%`,
      detalle: `${formatCurrency(topCategoria.monto)} gastados en esta categoría este mes.`,
      monto: topCategoria.monto,
    });
  }

  if (monthTxs.length > 0) {
    const meta = params.goal.metaAhorroMensual;
    const okMeta = meta <= 0 || disponibleParaMeta >= meta;
    alertas.push({
      id: 'alert-balance',
      kind: 'balance',
      severity: balanceMes < 0 ? 'danger' : okMeta ? 'info' : 'warning',
      titulo:
        balanceMes < 0
          ? 'Balance mensual negativo'
          : meta > 0
            ? okMeta
              ? 'Meta de ahorro en ruta'
              : 'Margen ajustado para tu meta'
            : 'Balance del mes',
      detalle: `Ingresos ${formatCurrency(ingresosMes)} − Gastos ${formatCurrency(gastosMes)} = ${formatCurrency(balanceMes)}.${
        meta > 0 ? ` Meta ahorro: ${formatCurrency(meta)}.` : ''
      }`,
      monto: balanceMes,
    });
  }

  return {
    yearMonth,
    gastoUltimos7Dias,
    ingresosMes,
    gastosMes,
    balanceMes,
    gastosHormigaCount,
    gastosHormigaTotal,
    topCategoria,
    presupuestoSemanalEfectivo,
    disponibleParaMeta,
    alertas,
  };
}

function asSeverity(val: unknown): FinanceAlertSeverity {
  const s = String(val ?? '').toLowerCase();
  if (s === 'danger' || s === 'alta' || s === 'rojo') return 'danger';
  if (s === 'warning' || s === 'media' || s === 'ambar') return 'warning';
  return 'info';
}

function normalizePlan(raw: Record<string, unknown>): FinanceAIPlanResult {
  const rawAlertas = Array.isArray(raw.alertas) ? raw.alertas : [];
  const rawPlan = Array.isArray(raw.planAccion) ? raw.planAccion : [];
  return {
    mensaje: String(raw.mensaje ?? 'Análisis financiero listo.'),
    alertas: rawAlertas.map((a) => {
      const o = a as Record<string, unknown>;
      return {
        titulo: String(o.titulo ?? 'Alerta'),
        detalle: String(o.detalle ?? ''),
        prioridad: asSeverity(o.prioridad),
      };
    }),
    planAccion: rawPlan.map((p) => String(p).trim()).filter(Boolean),
    ahorroSemanalSugerido: Math.max(0, Math.round(Number(raw.ahorroSemanalSugerido ?? 0) * 100) / 100),
    updatedAt: new Date().toISOString(),
  };
}

export async function analyzeFinanceWithAI(params: {
  txs: FinanceTx[];
  presupuestoMensual: number;
  goal: FinanceGoalConfig;
  userMessage?: string;
}): Promise<FinanceAIPlanResult> {
  if (!isGeminiConfigured()) {
    throw new MissingGeminiKeyError();
  }

  const summary = computeLocalFinanceAlerts({
    txs: params.txs,
    presupuestoMensual: params.presupuestoMensual,
    goal: params.goal,
  });

  const recentTxs = params.txs.slice(0, 50).map((t) => ({
    fecha: t.fecha,
    tipo: t.tipo,
    montoPEN: t.monto,
    categoria: t.categoria,
    nota: t.nota,
  }));

  const userText = `Objetivo financiero del usuario: "${params.goal.objetivo}"
Meta de ahorro mensual: S/ ${params.goal.metaAhorroMensual}
Presupuesto mensual: S/ ${params.presupuestoMensual}
Presupuesto semanal efectivo: S/ ${summary.presupuestoSemanalEfectivo}

Resumen calculado de datos reales (${summary.yearMonth}):
- Ingresos mes: S/ ${summary.ingresosMes}
- Gastos mes: S/ ${summary.gastosMes}
- Balance mes: S/ ${summary.balanceMes}
- Gastos últimos 7 días: S/ ${summary.gastoUltimos7Dias}
- Gastos hormiga (≤ S/ ${ANT_EXPENSE_THRESHOLD} en 7 días): ${summary.gastosHormigaCount} compras por S/ ${summary.gastosHormigaTotal}
- Categoría principal: ${
    summary.topCategoria
      ? `${summary.topCategoria.nombre} (S/ ${summary.topCategoria.monto}, ${summary.topCategoria.pctPresupuesto}%)`
      : 'Sin gastos registrados'
  }

Movimientos reales recientes (finance_tx JSON):
${JSON.stringify(recentTxs)}

${params.userMessage?.trim() ? `Pregunta del usuario: "${params.userMessage.trim()}"` : 'Haz una auditoría clara con alertas reales y un plan práctico para esta semana.'}

NO inventes transacciones ni montos que no estén arriba. Responde EXCLUSIVAMENTE con este JSON:
{
  "mensaje": "análisis directo y práctico en español usando S/",
  "alertas": [
    { "titulo": string, "detalle": string, "prioridad": "info" | "warning" | "danger" }
  ],
  "planAccion": ["paso concreto 1", "paso concreto 2", "paso concreto 3"],
  "ahorroSemanalSugerido": number
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: FINANCE_SYSTEM_PROMPT,
    userText,
    mockResponder: () => {
      throw new MissingGeminiKeyError();
    },
  });

  return normalizePlan(res.data);
}
