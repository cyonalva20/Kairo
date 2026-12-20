// Capa compartida de IA para Kairo (Gemini API + modo mock local)
// La API Key se almacena únicamente en localStorage del dispositivo, nunca hardcodeada.

const GEMINI_API_KEY_STORAGE = 'kairo_gemini_api_key';

export const DEFAULT_GEMINI_MODEL =
  import.meta.env.VITE_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

export function getGeminiModel(override?: string): string {
  return override?.trim() || DEFAULT_GEMINI_MODEL;
}

export type GeminiExecutionMode = 'live' | 'mock';

export interface GeminiImagePart {
  base64: string;
  mimeType?: string;
}

export interface GeminiJsonRequest<T> {
  systemPrompt: string;
  userText: string;
  /** Imagen opcional en base64 sin el prefijo data:image/...;base64, */
  imageBase64?: string;
  imageMimeType?: string;
  /** Múltiples imágenes opcionales en base64 (ej. varias máquinas de gym). */
  images?: GeminiImagePart[];
  model?: string;
  temperature?: number;
  /** Límite máximo de tokens de salida (aumenta automáticamente en el reintento). */
  maxOutputTokens?: number;
  /** Respuesta de respaldo realista cuando no hay API Key configurada. */
  mockResponder: () => T | Promise<T>;
}

export interface GeminiJsonResponse<T> {
  data: T;
  mode: GeminiExecutionMode;
}

export function getGeminiApiKey(): string {
  try {
    return localStorage.getItem(GEMINI_API_KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setGeminiApiKey(apiKey: string): void {
  try {
    const cleaned = apiKey.trim();
    if (cleaned) {
      localStorage.setItem(GEMINI_API_KEY_STORAGE, cleaned);
    } else {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE);
    }
  } catch {
    // Ignorar errores de almacenamiento restringido
  }
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey().length > 0;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

/**
 * Extrae el primer objeto JSON `{...}` balanceado respetando strings y escapes.
 * Útil cuando el modelo devuelve texto explicativo antes o después del JSON.
 */
function extractBalancedJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return raw.slice(start, i + 1);
      }
    }
  }

  return null;
}

function removeTrailingCommas(jsonText: string): string {
  return jsonText.replace(/,\s*([}\]])/g, '$1');
}

function parseJsonResilient<T>(raw: string): T | null {
  const trimmed = raw.trim();
  const candidates: string[] = [trimmed];

  const unfenced = stripJsonCodeFences(trimmed);
  if (unfenced !== trimmed) candidates.push(unfenced);

  const balanced = extractBalancedJsonObject(unfenced);
  if (balanced && balanced !== unfenced) candidates.push(balanced);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      try {
        return JSON.parse(removeTrailingCommas(candidate)) as T;
      } catch {
        // continuar con el siguiente candidato
      }
    }
  }

  return null;
}

interface GeminiCandidateResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

/**
 * Envía una solicitud multimodal (texto + 1 o más imágenes opcionales) a Gemini esperando JSON estructurado.
 * Incluye limpieza de fences, extracción de JSON balanceado y 1 reintento automático con mayor `maxOutputTokens`.
 * Si no existe una API key en localStorage, utiliza automáticamente `mockResponder`.
 */
export async function generateGeminiJson<T>(
  request: GeminiJsonRequest<T>
): Promise<GeminiJsonResponse<T>> {
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    // Pausa breve para que la experiencia de carga se sienta natural en modo demo
    await new Promise((resolve) => setTimeout(resolve, 650));
    const data = await request.mockResponder();
    return { data, mode: 'mock' };
  }

  const model = getGeminiModel(request.model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const imageParts: Array<Record<string, unknown>> = [];
  if (request.images && request.images.length > 0) {
    for (const img of request.images) {
      if (!img.base64) continue;
      imageParts.push({
        inlineData: {
          mimeType: img.mimeType ?? 'image/jpeg',
          data: img.base64,
        },
      });
    }
  } else if (request.imageBase64) {
    imageParts.push({
      inlineData: {
        mimeType: request.imageMimeType ?? 'image/jpeg',
        data: request.imageBase64,
      },
    });
  }

  const baseMaxTokens = request.maxOutputTokens ?? (imageParts.length > 1 ? 3072 : 2048);

  const runAttempt = async (attempt: 0 | 1): Promise<{ parsed: T | null; truncated: boolean; empty: boolean }> => {
    const isRetry = attempt === 1;
    const textPrompt = isRetry
      ? `${request.userText}\n\nIMPORTANTE: Tu respuesta anterior fue inválida o quedó truncada. Responde ÚNICAMENTE con un objeto JSON válido, compacto y completo, sin texto extra, sin markdown y sin bloques \`\`\`. Si las listas son largas, resume las notas para no truncar el JSON.`
      : request.userText;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: request.systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: textPrompt }, ...imageParts],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: isRetry ? 0.1 : (request.temperature ?? 0.25),
          maxOutputTokens: isRetry ? Math.max(4096, baseMaxTokens * 2) : baseMaxTokens,
        },
      }),
    });

    if (!response.ok) {
      let detail = `Error HTTP ${response.status}`;
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) {
          detail = errJson.error.message;
        }
      } catch {
        // Mantener mensaje HTTP por defecto
      }
      throw new Error(
        response.status === 400 || response.status === 403
          ? `API Key de Gemini inválida o sin permisos (${detail}).`
          : response.status === 404
            ? `El modelo de Gemini "${model}" no está disponible para tu clave (${detail}). Configura VITE_GEMINI_MODEL si necesitas otro.`
            : `No se pudo conectar con Gemini (${detail}).`
      );
    }

    const payload = (await response.json()) as GeminiCandidateResponse;
    const candidate = payload.candidates?.[0];
    const finishReason = candidate?.finishReason ?? '';
    const text = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      return { parsed: null, truncated: finishReason === 'MAX_TOKENS', empty: true };
    }

    const parsed = parseJsonResilient<T>(text);
    return { parsed, truncated: finishReason === 'MAX_TOKENS', empty: false };
  };

  // Intento 1
  const first = await runAttempt(0);
  if (first.parsed !== null) {
    return { data: first.parsed, mode: 'live' };
  }

  // Intento 2 (reintento único con JSON estricto y mayor maxOutputTokens)
  const retry = await runAttempt(1);
  if (retry.parsed !== null) {
    return { data: retry.parsed, mode: 'live' };
  }

  if (retry.empty && first.empty) {
    throw new Error('Gemini devolvió una respuesta vacía. Intenta de nuevo o reduce la cantidad de fotos.');
  }
  if (retry.truncated || first.truncated) {
    throw new Error(
      'La respuesta de Gemini se cortó por ser muy larga. Prueba enviando 1 o 2 fotos por turno y pulsa Reintentar.'
    );
  }
  throw new Error(
    'La respuesta de Gemini no tuvo formato JSON válido tras reintentar. Tus fotos siguen adjuntas; pulsa Reintentar.'
  );
}

export interface CompressedImagePayload {
  base64: string;
  mimeType: string;
  previewDataUrl: string;
}

/**
 * Redimensiona y comprime imágenes de cámara/galería móvil antes de enviarlas a Gemini.
 */
export async function fileToResizedBase64(
  file: File,
  maxDimension = 1024,
  quality = 0.82
): Promise<CompressedImagePayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = 'image/jpeg';
        const previewDataUrl = canvas.toDataURL(mimeType, quality);
        const base64 = previewDataUrl.split(',')[1] ?? '';
        resolve({ base64, mimeType, previewDataUrl });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
