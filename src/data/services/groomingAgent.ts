import { generateGeminiJson, isGeminiConfigured } from './geminiClient';
import { createSignedMediaUrl, uploadDataImageToStorage } from '../supabase/storage';

export const GROOMING_DISCLAIMER =
  'Estas recomendaciones son orientativas y no sustituyen la valoración de un dermatólogo o profesional de salud, especialmente ante acné severo, dermatitis o alergias.';

export const GROOMING_SYSTEM_PROMPT = `Eres un especialista en grooming masculino/unisex (cuidado facial, skincare, aseo personal, higiene y estilismo capilar) dentro de la app Kairo.
Analizas el perfil del usuario (tipo de piel, tendencia a brotes/imperfecciones, forma de rostro/estructura, tipo de cabello, barba y preferencias/restricciones) y, si envía una foto, describes rasgos generales visibles de forma respetuosa y práctica (sin hacer diagnósticos médicos).
Devuelves SIEMPRE JSON estructurado en español con:
- rutinaSkincare: pasos claros AM y PM (limpieza, tratamiento opcional suave, hidratación, FPS en AM)
- aseoHigiene: productos de aseo e higiene personal adecuados
- cabelloCortes: cortes favorecedores según estructura facial/textura y mantenimiento
- barbaCejasLabios: cuidado de barba, cejas y labios si aplica
- nota orientativa recordando consultar a un dermatólogo ante condiciones severas.`;

export type SkinType = 'grasa' | 'seca' | 'mixta' | 'sensible' | 'normal';
export type BreakoutTendency = 'baja' | 'moderada' | 'frecuente';
export type FaceShape =
  | 'ovalado'
  | 'cuadrado'
  | 'redondo'
  | 'diamante'
  | 'corazon'
  | 'rectangular'
  | 'no_seguro';
export type HairType = 'lacio' | 'ondulado' | 'rizado' | 'afro' | 'fino';
export type BeardStyle = 'sin_barba' | 'corta' | 'media_larga' | 'irregular';

export interface GroomingProfile {
  tipoPiel: SkinType;
  tendenciaBrotes: BreakoutTendency;
  formaRostro: FaceShape;
  tipoCabello: HairType;
  barba: BeardStyle;
  preferencias: string;
}

export interface GroomingPlanResult {
  mensaje: string;
  resumenRostroCabello: string;
  rutinaSkincare: {
    am: string[];
    pm: string[];
  };
  aseoHigiene: string[];
  cabelloCortes: string[];
  barbaCejasLabios: string[];
  disclaimer: string;
  updatedAt: string;
  /** Solo presente si el usuario activó explícitamente guardar la foto en su cuenta. */
  fotoPath?: string;
}

export interface SavedGroomingState {
  profile: GroomingProfile;
  plan: GroomingPlanResult | null;
}

export const DEFAULT_GROOMING_PROFILE: GroomingProfile = {
  tipoPiel: 'mixta',
  tendenciaBrotes: 'moderada',
  formaRostro: 'ovalado',
  tipoCabello: 'ondulado',
  barba: 'corta',
  preferencias: '',
};

const GROOMING_STORAGE_PREFIX = 'kairo_grooming_state_';

function storageKey(userId: string | null): string {
  return `${GROOMING_STORAGE_PREFIX}${userId ?? 'local'}`;
}

export function loadSavedGroomingState(userId: string | null): SavedGroomingState {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { profile: DEFAULT_GROOMING_PROFILE, plan: null };
    const parsed = JSON.parse(raw) as Partial<SavedGroomingState>;
    return {
      profile: { ...DEFAULT_GROOMING_PROFILE, ...(parsed.profile ?? {}) },
      plan: parsed.plan ?? null,
    };
  } catch {
    return { profile: DEFAULT_GROOMING_PROFILE, plan: null };
  }
}

export function saveGroomingState(userId: string | null, state: SavedGroomingState): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function clearGroomingStateForUser(userId: string): void {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    // ignore
  }
}

/** Error tipado para mostrar el mini-tutorial de Gemini API en vez de fallar en silencio. */
export class MissingGeminiKeyError extends Error {
  constructor() {
    super('Configura tu API Key de Gemini en Perfil para usar el Agente de Grooming.');
    this.name = 'MissingGeminiKeyError';
  }
}

/**
 * Sube una foto de grooming a Supabase Storage (`kairo-media/{userId}/grooming/...`)
 * únicamente cuando el usuario ha dado consentimiento explícito.
 */
export async function saveGroomingPhotoIfConsented(params: {
  userId: string;
  previewDataUrl: string;
}): Promise<{ fotoPath: string; signedUrl: string }> {
  const fotoPath = await uploadDataImageToStorage({
    userId: params.userId,
    folder: 'grooming',
    itemId: `ref-${Date.now().toString(36)}`,
    dataUrl: params.previewDataUrl,
  });
  const signedUrl = await createSignedMediaUrl(fotoPath);
  return { fotoPath, signedUrl };
}

export async function resolveGroomingPhotoUrl(fotoPath?: string): Promise<string> {
  if (!fotoPath) return '';
  return createSignedMediaUrl(fotoPath);
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : [];
}

function normalizeGroomingPlan(raw: Record<string, unknown>): GroomingPlanResult {
  const skinRaw = (raw.rutinaSkincare ?? {}) as Record<string, unknown>;
  return {
    mensaje: String(raw.mensaje ?? 'Plan de grooming generado.'),
    resumenRostroCabello: String(raw.resumenRostroCabello ?? ''),
    rutinaSkincare: {
      am: asStringArray(skinRaw.am),
      pm: asStringArray(skinRaw.pm),
    },
    aseoHigiene: asStringArray(raw.aseoHigiene),
    cabelloCortes: asStringArray(raw.cabelloCortes),
    barbaCejasLabios: asStringArray(raw.barbaCejasLabios),
    disclaimer: GROOMING_DISCLAIMER,
    updatedAt: new Date().toISOString(),
  };
}

export async function generateGroomingPlan(params: {
  profile: GroomingProfile;
  imageBase64?: string;
  imageMimeType?: string;
  extraNotes?: string;
}): Promise<GroomingPlanResult> {
  if (!isGeminiConfigured()) {
    throw new MissingGeminiKeyError();
  }

  const hasPhoto = Boolean(params.imageBase64);
  const userText = `Perfil de grooming del usuario:
- Tipo de piel: ${params.profile.tipoPiel}
- Tendencia a brotes/imperfecciones: ${params.profile.tendenciaBrotes}
- Forma de rostro / estructura: ${params.profile.formaRostro}
- Tipo de cabello: ${params.profile.tipoCabello}
- Barba: ${params.profile.barba}
- Preferencias / restricciones / alergias: ${params.profile.preferencias.trim() || 'Ninguna indicada'}
${params.extraNotes?.trim() ? `- Comentario adicional: ${params.extraNotes.trim()}` : ''}
${
  hasPhoto
    ? 'Se adjunta una foto de referencia. Observa rasgos generales (textura aparente, brillo, forma facial, densidad capilar/barba) de forma respetuosa y práctica SIN realizar diagnósticos médicos.'
    : 'No se adjuntó foto; basa las recomendaciones en el cuestionario.'
}

Devuelve EXCLUSIVAMENTE este JSON:
{
  "mensaje": "resumen directo y práctico en español",
  "resumenRostroCabello": "observaciones generales de piel, rostro y cabello",
  "rutinaSkincare": {
    "am": ["Paso 1 limpieza...", "Paso 2 hidratación...", "Paso 3 FPS..."],
    "pm": ["Paso 1 limpieza...", "Paso 2 tratamiento suave...", "Paso 3 hidratación..."]
  },
  "aseoHigiene": ["recomendación 1", "recomendación 2"],
  "cabelloCortes": ["corte/estilo 1 y cómo pedirlo", "mantenimiento/productos"],
  "barbaCejasLabios": ["cuidado de barba/cejas/labios"]
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: GROOMING_SYSTEM_PROMPT,
    userText,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    mockResponder: () => {
      throw new MissingGeminiKeyError();
    },
  });

  return normalizeGroomingPlan(res.data);
}

export async function sendGroomingChatMessage(params: {
  message: string;
  profile: GroomingProfile;
  currentPlan: GroomingPlanResult | null;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ mensaje: string; plan?: GroomingPlanResult }> {
  if (!isGeminiConfigured()) {
    throw new MissingGeminiKeyError();
  }

  const userText = `Perfil actual de grooming: ${JSON.stringify(params.profile)}
Plan actual guardado: ${params.currentPlan ? JSON.stringify(params.currentPlan.rutinaSkincare) : 'Ninguno todavía'}
Mensaje del usuario: "${params.message}"

Si el usuario pide ajustar la rutina o manda una foto, devuelve "tipo": "plan" con "plan" completo actualizado. Si hace una pregunta puntual, devuelve "tipo": "respuesta".

Devuelve EXCLUSIVAMENTE JSON:
{
  "tipo": "plan" | "respuesta",
  "mensaje": "respuesta clara y accionable en español",
  "plan": {
    "mensaje": string,
    "resumenRostroCabello": string,
    "rutinaSkincare": { "am": [string], "pm": [string] },
    "aseoHigiene": [string],
    "cabelloCortes": [string],
    "barbaCejasLabios": [string]
  }
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: GROOMING_SYSTEM_PROMPT,
    userText,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    mockResponder: () => {
      throw new MissingGeminiKeyError();
    },
  });

  const raw = res.data;
  const plan =
    raw.tipo === 'plan' && raw.plan && typeof raw.plan === 'object'
      ? normalizeGroomingPlan(raw.plan as Record<string, unknown>)
      : undefined;

  return {
    mensaje: String(raw.mensaje ?? 'Listo.'),
    plan,
  };
}
