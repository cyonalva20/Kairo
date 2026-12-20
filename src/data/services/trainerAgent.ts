import type { ExerciseLog, WorkoutSplit } from '../models/types';
import { uploadDataImageToStorage } from '../supabase/storage';
import { DAY_LABELS_FULL } from './dateUtils';
import {
  generateGeminiJson,
  isGeminiConfigured,
  type GeminiExecutionMode,
  type GeminiImagePart,
} from './geminiClient';
import { MissingGeminiKeyError } from './groomingAgent';

export { MissingGeminiKeyError };

export const TRAINER_SYSTEM_PROMPT = `Eres un personal trainer certificado y conversacional dentro de la app Kairo.
Tu flujo es 100% flexible y guiado por chat (SIN splits rígidos ni horarios obligatorios).

Reglas clave:
1. Cuando inicia la conversación o faltan datos, haz preguntas breves y naturales para conocer:
   - Modalidad (gym, casa o calistenia)
   - Días disponibles por semana
   - Objetivo (recomposición, hipertrofia, fuerza o salud general)
   - Tiempo disponible por sesión (min)
   - Lesiones o molestias/limitaciones
   - Equipo o máquinas disponibles
2. Entrega las rutinas como **bloques reutilizables independientes** (sin día de la semana fijo ni hora obligatoria). El usuario decidirá cuándo usarlos o enviarlos a su Horario.
3. Si el usuario adjunta 1 o más fotos de máquinas o equipo de gimnasio:
   - Identifica cada máquina claramente (ideal para novatos que no saben el nombre)
   - Explica músculos principales y cómo usarla con buena técnica
   - Indica a qué ejercicio puede sustituir y cómo integrarla en alguno de los bloques activos.
4. Cuando el usuario pida modificar un bloque (cambiar un ejercicio, quitar algo que molesta, acortar duración, hacer swap por una máquina), actualiza SOLO el/los bloques necesarios y devuélvelos con el mismo \`id\` dentro de \`bloquesActualizados\` para edición iterativa.
5. Cuando pregunte por cargas o sobrecarga progresiva, apóyate en el historial real (\`ExerciseLog\` / \`ultimoPeso\`) sin inventar marcas.`;

export interface WorkoutBlockExercise {
  id: string;
  nombre: string;
  series: number;
  repsObjetivo: string;
  ultimoPeso: number;
  notas: string;
}

/** Bloque de entrenamiento reutilizable (sin día de la semana ni hora fija). */
export interface WorkoutBlockDraft {
  id: string;
  nombre: string;
  duracionMin: number;
  enfoque: string;
  ejercicios: WorkoutBlockExercise[];
}

export interface MachineIdentification {
  nombre: string;
  musculosPrincipales: string;
  comoSeUsa: string;
  sustituyeA: string;
  sugerenciaIntegracion: string;
}

export interface ProgressionRecommendation {
  ejercicioNombre: string;
  ultimoPeso: number;
  pesoSugerido: number;
  repsObjetivo: string;
  motivo: string;
}

export interface ProgressionAnalysisResult {
  mensaje: string;
  recomendaciones: ProgressionRecommendation[];
}

export interface TrainerChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** Solo vistas previas locales/temporales en memoria (no se persisten en localStorage ni Storage salvo opt-in). */
  imagePreviews?: string[];
  maquinas?: MachineIdentification[];
  progresion?: ProgressionAnalysisResult;
  bloquesTocaronIds?: string[];
}

export interface TrainerConversationState {
  messages: TrainerChatMessage[];
  draftBlocks: WorkoutBlockDraft[];
  updatedAt: string;
}

export interface TrainerChatResponse {
  mensaje: string;
  bloquesActualizados: WorkoutBlockDraft[];
  maquinasIdentificadas: MachineIdentification[];
  progresion?: ProgressionAnalysisResult;
  mode: GeminiExecutionMode;
}

export function buildInitialTrainerMessage(): TrainerChatMessage {
  return {
    id: 'intake-welcome',
    role: 'assistant',
    text:
      '¡Hola! Soy tu Personal Trainer en Kairo. Vamos a armar bloques de entrenamiento flexibles (sin días ni horas fijas).\n\n' +
      'Para empezar, cuéntame en un mensaje:\n' +
      '• Modalidad: ¿gym, casa o calistenia?\n' +
      '• ¿Cuántos días por semana y cuánto tiempo por sesión?\n' +
      '• Tu objetivo (recomposición, hipertrofia, fuerza)\n' +
      '• ¿Alguna lesión/molestia y qué equipo tienes?\n\n' +
      'También puedes adjuntar 1 o más fotos de máquinas si no sabes cómo se llaman.',
  };
}

const TRAINER_STORAGE_PREFIX = 'kairo_trainer_chat_';

function storageKey(userId: string | null): string {
  return `${TRAINER_STORAGE_PREFIX}${userId ?? 'local'}`;
}

export function loadTrainerState(userId: string | null): TrainerConversationState {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) {
      return {
        messages: [buildInitialTrainerMessage()],
        draftBlocks: [],
        updatedAt: new Date().toISOString(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<TrainerConversationState>;
    const msgs = Array.isArray(parsed.messages) && parsed.messages.length > 0
      ? parsed.messages.map((m) => ({ ...m, imagePreviews: undefined }))
      : [buildInitialTrainerMessage()];
    return {
      messages: msgs.slice(-28),
      draftBlocks: Array.isArray(parsed.draftBlocks) ? parsed.draftBlocks : [],
      updatedAt: String(parsed.updatedAt ?? new Date().toISOString()),
    };
  } catch {
    return {
      messages: [buildInitialTrainerMessage()],
      draftBlocks: [],
      updatedAt: new Date().toISOString(),
    };
  }
}

export function saveTrainerState(
  userId: string | null,
  state: TrainerConversationState
): void {
  try {
    // Nunca persistimos base64 de fotos en localStorage
    const sanitized: TrainerConversationState = {
      updatedAt: new Date().toISOString(),
      draftBlocks: state.draftBlocks,
      messages: state.messages.slice(-28).map((m) => ({ ...m, imagePreviews: undefined })),
    };
    localStorage.setItem(storageKey(userId), JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
}

export function clearTrainerState(userId: string | null): void {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    // ignore
  }
}

/** Sube una foto de máquina a Supabase Storage solo cuando el usuario dio consentimiento explícito. */
export async function saveGymPhotoIfConsented(params: {
  userId: string;
  previewDataUrl: string;
  index?: number;
}): Promise<string> {
  return uploadDataImageToStorage({
    userId: params.userId,
    folder: 'gym',
    itemId: `machine-${Date.now().toString(36)}-${params.index ?? 0}`,
    dataUrl: params.previewDataUrl,
  });
}

function makeSlug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function buildHistorySummary(splits: WorkoutSplit[], logs: ExerciseLog[]): string {
  const lines: string[] = [];
  const exNameMap = new Map<string, string>();

  for (const s of splits) {
    lines.push(`Bloque guardado "${s.nombre}" (id=${s.id}):`);
    for (const ex of s.ejercicios) {
      exNameMap.set(ex.id, ex.nombre);
      lines.push(`  - ${ex.nombre}: ${ex.series}x${ex.repsObjetivo}, ultimoPeso=${ex.ultimoPeso}kg`);
    }
  }

  const recentLogs = logs.slice(0, 14);
  if (recentLogs.length > 0) {
    lines.push('Historial real reciente (ExerciseLog):');
    for (const log of recentLogs) {
      const name = exNameMap.get(log.ejercicioId) ?? log.ejercicioId;
      const setsStr = log.sets.map((st) => `${st.peso}kg×${st.reps}(RIR ${st.rir})`).join(', ');
      lines.push(`  - ${log.fecha} · ${name}: ${setsStr}`);
    }
  }

  return lines.join('\n') || 'Sin bloques ni series previas registradas.';
}

function normalizeBlocks(raw: unknown): WorkoutBlockDraft[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkoutBlockDraft[] = [];

  for (let bIdx = 0; bIdx < raw.length; bIdx++) {
    const item = raw[bIdx];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawExercises = Array.isArray(obj.ejercicios) ? obj.ejercicios : [];
    const ejercicios: WorkoutBlockExercise[] = [];

    for (let eIdx = 0; eIdx < rawExercises.length; eIdx++) {
      const e = rawExercises[eIdx];
      if (!e || typeof e !== 'object') continue;
      const ex = e as Record<string, unknown>;
      const exName = String(ex.nombre ?? '').trim();
      if (!exName) continue;
      const nombre = String(obj.nombre ?? `Bloque ${bIdx + 1}`).trim();
      const idBase = String(obj.id ?? '').trim() || `blk-${makeSlug(nombre) || bIdx}`;
      ejercicios.push({
        id: String(ex.id ?? '').trim() || `${idBase}-ex-${eIdx}`,
        nombre: exName,
        series: Math.max(1, Math.round(Number(ex.series ?? 3))),
        repsObjetivo: String(ex.repsObjetivo ?? '8-10'),
        ultimoPeso: Math.max(0, Number(ex.ultimoPeso ?? 0)),
        notas: String(ex.notas ?? ''),
      });
    }

    // No descartar todo el turno si un bloque vino vacío o incompleto
    if (ejercicios.length === 0) continue;

    const nombre = String(obj.nombre ?? `Bloque ${bIdx + 1}`).trim();
    const rawId = String(obj.id ?? '').trim();
    const id = rawId || `blk-${makeSlug(nombre) || bIdx}-${Date.now().toString(36).slice(-4)}`;

    out.push({
      id,
      nombre,
      duracionMin: Math.max(20, Math.round(Number(obj.duracionMin ?? 55))),
      enfoque: String(obj.enfoque ?? 'Fuerza e hipertrofia'),
      ejercicios,
    });
  }

  return out;
}

function normalizeMachines(raw: unknown): MachineIdentification[] {
  if (!Array.isArray(raw)) return [];
  const out: MachineIdentification[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const o = m as Record<string, unknown>;
    const nombre = String(o.nombre ?? '').trim();
    if (!nombre) continue;
    out.push({
      nombre,
      musculosPrincipales: String(o.musculosPrincipales ?? ''),
      comoSeUsa: String(o.comoSeUsa ?? ''),
      sustituyeA: String(o.sustituyeA ?? ''),
      sugerenciaIntegracion: String(o.sugerenciaIntegracion ?? ''),
    });
  }
  return out;
}

/**
 * Resume los bloques activos a campos esenciales para turnos multimodales (con fotos),
 * evitando payloads gigantes que truncan el JSON de respuesta.
 */
function summarizeDraftBlocksCompact(draftBlocks: WorkoutBlockDraft[]): string {
  if (draftBlocks.length === 0) return '[] (ningún borrador aún)';
  const compact = draftBlocks.map((b) => ({
    id: b.id,
    nombre: b.nombre,
    enfoque: b.enfoque,
    ejercicios: b.ejercicios.slice(0, 8).map((e) => e.nombre),
  }));
  return JSON.stringify(compact);
}

const IMAGE_BATCH_SIZE = 2;

function normalizeProgression(raw: unknown): ProgressionAnalysisResult | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const rawRecs = Array.isArray(obj.recomendaciones) ? obj.recomendaciones : [];
  if (rawRecs.length === 0) return undefined;
  return {
    mensaje: String(obj.mensaje ?? 'Análisis de sobrecarga progresiva listo.'),
    recomendaciones: rawRecs.map((r) => {
      const o = r as Record<string, unknown>;
      return {
        ejercicioNombre: String(o.ejercicioNombre ?? ''),
        ultimoPeso: Number(o.ultimoPeso ?? 0),
        pesoSugerido: Number(o.pesoSugerido ?? 0),
        repsObjetivo: String(o.repsObjetivo ?? '8-10'),
        motivo: String(o.motivo ?? ''),
      };
    }),
  };
}

/**
 * Fusiona los bloques actualizados devueltos por Gemini dentro del borrador activo.
 * Si un bloque comparte `id` se reemplaza; si es nuevo se añade.
 */
export function mergeDraftBlocks(
  current: WorkoutBlockDraft[],
  updated: WorkoutBlockDraft[]
): WorkoutBlockDraft[] {
  if (updated.length === 0) return current;
  const next = [...current];
  for (const block of updated) {
    const idx = next.findIndex((b) => b.id === block.id);
    if (idx >= 0) {
      next[idx] = block;
    } else {
      next.push(block);
    }
  }
  return next;
}

export async function sendTrainerChatMessage(params: {
  message: string;
  history: TrainerChatMessage[];
  draftBlocks: WorkoutBlockDraft[];
  profileContext: { peso: number; estatura: number; edad: number; objetivo: string };
  savedSplits: WorkoutSplit[];
  recentLogs: ExerciseLog[];
  images?: GeminiImagePart[];
}): Promise<TrainerChatResponse> {
  if (!isGeminiConfigured()) {
    throw new MissingGeminiKeyError();
  }

  const allImages = (params.images ?? []).filter((img) => Boolean(img.base64));
  const hasImages = allImages.length > 0;

  // Procesamiento en lotes de máximo 2 fotos por solicitud para evitar truncamiento JSON
  if (allImages.length > IMAGE_BATCH_SIZE) {
    const batches: GeminiImagePart[][] = [];
    for (let i = 0; i < allImages.length; i += IMAGE_BATCH_SIZE) {
      batches.push(allImages.slice(i, i + IMAGE_BATCH_SIZE));
    }

    const combinedMachines: MachineIdentification[] = [];
    const combinedMessages: string[] = [];
    let latestBlocks: WorkoutBlockDraft[] = params.draftBlocks;
    const touchedBlocks: WorkoutBlockDraft[] = [];
    let progression: ProgressionAnalysisResult | undefined;
    let mode: GeminiExecutionMode = 'live';

    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      const batch = batches[bIdx];
      const batchNote =
        batches.length > 1
          ? ` (lote ${bIdx + 1}/${batches.length}: identifica las ${batch.length} máquinas de estas fotos de forma concisa)`
          : '';
      const batchRes = await sendTrainerChatSingle({
        ...params,
        draftBlocks: latestBlocks,
        message: `${params.message || 'Identifica las máquinas de estas fotos y cómo integrarlas.'}${batchNote}`,
        images: batch,
      });
      mode = batchRes.mode;
      if (batchRes.mensaje) combinedMessages.push(batchRes.mensaje);
      if (batchRes.maquinasIdentificadas.length > 0) {
        combinedMachines.push(...batchRes.maquinasIdentificadas);
      }
      if (batchRes.bloquesActualizados.length > 0) {
        latestBlocks = mergeDraftBlocks(latestBlocks, batchRes.bloquesActualizados);
        touchedBlocks.push(...batchRes.bloquesActualizados);
      }
      if (batchRes.progresion) progression = batchRes.progresion;
    }

    return {
      mensaje:
        combinedMessages.length > 0
          ? combinedMessages.join('\n\n')
          : `Identifiqué ${combinedMachines.length} máquinas en ${batches.length} lotes.`,
      bloquesActualizados: touchedBlocks,
      maquinasIdentificadas: combinedMachines,
      progresion: progression,
      mode,
    };
  }

  return sendTrainerChatSingle({
    ...params,
    images: hasImages ? allImages : undefined,
  });
}

async function sendTrainerChatSingle(params: {
  message: string;
  history: TrainerChatMessage[];
  draftBlocks: WorkoutBlockDraft[];
  profileContext: { peso: number; estatura: number; edad: number; objetivo: string };
  savedSplits: WorkoutSplit[];
  recentLogs: ExerciseLog[];
  images?: GeminiImagePart[];
}): Promise<TrainerChatResponse> {
  const hasImages = Boolean(params.images && params.images.length > 0);
  const historyText = hasImages
    ? params.savedSplits.map((s) => `${s.nombre} (${s.ejercicios.length} ej.)`).join(', ') || 'Sin bloques guardados.'
    : buildHistorySummary(params.savedSplits, params.recentLogs);

  const recentChat = params.history
    .slice(hasImages ? -4 : -8)
    .map((m) => `${m.role === 'user' ? 'Usuario' : 'Trainer'}: ${m.text.slice(0, 260)}`)
    .join('\n');

  // Contexto acotado en turnos multimodales para reducir tamaño y evitar truncamiento
  const draftContext = hasImages
    ? summarizeDraftBlocksCompact(params.draftBlocks)
    : params.draftBlocks.length > 0
      ? JSON.stringify(params.draftBlocks)
      : '[] (ningún borrador aún)';

  const userText = `Perfil: ${params.profileContext.peso}kg, ${params.profileContext.estatura}cm, ${params.profileContext.edad} años, objetivo "${params.profileContext.objetivo}".

${hasImages ? 'Bloques guardados' : 'Historial real del atleta en Kairo'}:
${historyText}

${hasImages ? 'Resumen de bloques activos (id, nombre, enfoque, ejercicios)' : 'Borrador / Bloques activos (JSON)'}:
${draftContext}

Contexto reciente:
${recentChat || '(inicio)'}

Nuevo mensaje del usuario: "${params.message || (hasImages ? 'Identifica las máquinas de estas fotos y dime cómo integrarlas.' : '')}"
${
  hasImages
    ? `El usuario adjuntó ${params.images!.length} foto(s) de máquinas/equipo. Identifica cada una de forma concisa en "maquinasIdentificadas". Si el usuario NO pidió reescribir un bloque completo ahora mismo, devuelve "bloquesActualizados": [] para mantener el JSON compacto.`
    : ''
}

Devuelve EXCLUSIVAMENTE un objeto JSON válido (sin texto fuera, sin markdown, SIN días/horas fijas):
{
  "mensaje": "respuesta conversacional clara y breve en español",
  "bloquesActualizados": [
    {
      "id": "id-estable-del-bloque (conserva el id existente si lo editas)",
      "nombre": "Ej. Push (Empuje)",
      "duracionMin": 55,
      "enfoque": "Pecho, hombro y tríceps",
      "ejercicios": [
        { "id": "opcional", "nombre": string, "series": number, "repsObjetivo": "8-10", "ultimoPeso": number, "notas": string }
      ]
    }
  ],
  "maquinasIdentificadas": [
    {
      "nombre": "nombre común de la máquina",
      "musculosPrincipales": "qué trabaja",
      "comoSeUsa": "guía breve (1 línea)",
      "sustituyeA": "ejercicio alternativo",
      "sugerenciaIntegracion": "en qué bloque integrarla (1 línea)"
    }
  ],
  "progresion": {
    "mensaje": "opcional — solo si pregunta por cargas/progresión",
    "recomendaciones": [
      { "ejercicioNombre": string, "ultimoPeso": number, "pesoSugerido": number, "repsObjetivo": string, "motivo": string }
    ]
  }
}

Reglas:
- Si solo haces preguntas de intake, respondes dudas o identificas máquinas sin petición de reescritura completa, deja "bloquesActualizados": [].
- Mantén textos breves para evitar truncamiento.
- Omite "progresion" o deja "recomendaciones": [] si no se pidió análisis de cargas.`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: TRAINER_SYSTEM_PROMPT,
    userText,
    images: params.images,
    maxOutputTokens: hasImages ? 3584 : 2560,
    mockResponder: () => {
      throw new MissingGeminiKeyError();
    },
  });

  const raw = res.data;
  const maquinasIdentificadas = normalizeMachines(raw.maquinasIdentificadas);
  const bloquesActualizados = normalizeBlocks(raw.bloquesActualizados);
  const fallbackMsg =
    maquinasIdentificadas.length > 0
      ? `Identifiqué ${maquinasIdentificadas.length} máquina(s). Revisa las tarjetas para integrarlas.`
      : 'Listo.';

  return {
    mensaje: String(raw.mensaje ?? fallbackMsg),
    bloquesActualizados,
    maquinasIdentificadas,
    progresion: normalizeProgression(raw.progresion),
    mode: res.mode,
  };
}

export async function suggestProgression(
  splits: WorkoutSplit[],
  recentLogs: ExerciseLog[]
): Promise<{ data: ProgressionAnalysisResult; mode: GeminiExecutionMode }> {
  if (!isGeminiConfigured()) {
    throw new MissingGeminiKeyError();
  }

  const history = buildHistorySummary(splits, recentLogs);
  const userText = `Analiza EXCLUSIVAMENTE el historial real y sugiere progresión de cargas (sobrecarga progresiva segura con RIR 1–2, sin inventar series):
${history}

Devuelve EXCLUSIVAMENTE este JSON:
{
  "mensaje": "resumen corto en español",
  "recomendaciones": [
    { "ejercicioNombre": string, "ultimoPeso": number, "pesoSugerido": number, "repsObjetivo": string, "motivo": string }
  ]
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: TRAINER_SYSTEM_PROMPT,
    userText,
    mockResponder: () => {
      throw new MissingGeminiKeyError();
    },
  });

  const parsed = normalizeProgression(res.data) ?? {
    mensaje: String(res.data.mensaje ?? 'Aún no hay suficientes datos para sugerir progresión.'),
    recomendaciones: [],
  };
  return { mode: res.mode, data: parsed };
}

export function getDayLabelFromIndex(idx: number): string {
  return DAY_LABELS_FULL[((idx % 7) + 7) % 7] ?? 'Lunes';
}
