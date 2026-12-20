import type { UserProfileRecord, WardrobeItem } from '../models/types';
import { generateGeminiJson, type GeminiExecutionMode } from './geminiClient';

export const STYLIST_SYSTEM_PROMPT =
  "Eres un asesor de moda y estilista personal dentro de la app Kairo. Primero entrevistas al usuario sobre el estilo que busca, ocasiones frecuentes y paleta de colores. Cuando te envía una foto de un outfit o prenda, identificas las prendas (tipo, color, corte, textura), le das feedback honesto sobre proporciones y combinaciones, y le preguntas si desea guardarlas en su Armario. Cada vez que el usuario te envíe un nuevo outfit, revisas obligatoriamente el JSON de su armario guardado (WardrobeItem) y le sugieres mejoras específicas con prendas que ya tiene (ej. 'ese polo queda mejor con tu pantalón charcoal guardado').";

export interface StylistInterviewInput {
  estiloBuscado: string;
  ocasiones: string;
  paletaDeseada: string;
}

export interface StylistProfileResult {
  mensaje: string;
  estiloModa: string;
  paletaColores: string[];
  ocasionesFrecuentes: string[];
  consejosBase: string[];
}

export interface DetectedGarment {
  id: string;
  nombre: string;
  tipo: string;
  color: string;
  corte: string;
  textura: string;
  ocasion: string;
  notasEstilo: string;
}

export interface OutfitAnalysisResult {
  mensaje: string;
  feedbackProporciones: string;
  sugerenciasArmario: string[];
  prendasDetectadas: DetectedGarment[];
  preguntarGuardar: boolean;
}

export interface StylistChatResult {
  tipo: 'perfil' | 'outfit' | 'respuesta';
  mensaje: string;
  perfil?: StylistProfileResult;
  analisis?: OutfitAnalysisResult;
}

/**
 * Serializa únicamente los metadatos del armario (sin base64) para inyectar
 * obligatoriamente en el contexto del agente estilista.
 */
function serializeWardrobeContext(wardrobe: WardrobeItem[]): string {
  if (wardrobe.length === 0) return '[] (Armario vacío)';
  const compact = wardrobe.map((item) => ({
    id: item.id,
    nombre: item.nombre,
    tipo: item.tipo,
    color: item.color,
    corte: item.corte,
    ocasion: item.ocasion,
    notasEstilo: item.notasEstilo,
  }));
  return JSON.stringify(compact, null, 2);
}

function buildPaletteFromText(text: string): string[] {
  const lower = text.toLowerCase();
  if (lower.includes('tierra') || lower.includes('beige') || lower.includes('café') || lower.includes('cafe')) {
    return ['#1C1917', '#D6D3D1', '#78716C', '#44403C', '#57534E'];
  }
  if (lower.includes('azul') || lower.includes('navy') || lower.includes('marino')) {
    return ['#0F172A', '#1E3A5F', '#F8FAFC', '#64748B', '#334155'];
  }
  if (lower.includes('oliva') || lower.includes('verde')) {
    return ['#111114', '#3F4A3C', '#E4E4E7', '#52525B', '#27272A'];
  }
  return ['#09090B', '#FAFAFA', '#52525B', '#27272A', '#A8A29E'];
}

function buildMockProfile(input: StylistInterviewInput): StylistProfileResult {
  const ocasiones = input.ocasiones
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    mensaje: `Perfil de estilo actualizado (modo demo): "${input.estiloBuscado.trim() || 'Minimalismo urbano'}". Definimos una paleta sobria y fácil de combinar.`,
    estiloModa: input.estiloBuscado.trim() || 'Minimalismo urbano monocromático',
    paletaColores: buildPaletteFromText(input.paletaDeseada),
    ocasionesFrecuentes: ocasiones.length > 0 ? ocasiones : ['Casual', 'Smart casual'],
    consejosBase: [
      'Equilibra volumen: parte superior boxy con pantalón recto o relajado.',
      'Mantén máximo 3 tonos por outfit usando un neutro como base.',
      'Prioriza texturas limpias (algodón pesado, sarga, punto fino) para elevar básicos.',
    ],
  };
}

function buildMockOutfitAnalysis(wardrobe: WardrobeItem[]): OutfitAnalysisResult {
  const bottomMatch = wardrobe.find((w) =>
    w.tipo.toLowerCase().includes('pantalón') || w.tipo.toLowerCase().includes('pantalon')
  );
  const outerMatch = wardrobe.find((w) =>
    w.tipo.toLowerCase().includes('capa') ||
    w.nombre.toLowerCase().includes('sobrecamisa') ||
    w.nombre.toLowerCase().includes('chaqueta')
  );

  const sugerencias: string[] = [];
  if (bottomMatch) {
    sugerencias.push(
      `Ese corte superior se equilibra mejor con tu "${bottomMatch.nombre}" (${bottomMatch.color}, corte ${bottomMatch.corte}) para alargar la silueta.`
    );
  }
  if (outerMatch) {
    sugerencias.push(
      `Para clima fresco o noche, suma tu "${outerMatch.nombre}" abierta encima para generar contraste de capas.`
    );
  }
  if (sugerencias.length === 0) {
    sugerencias.push(
      'Guarda tus básicos en Mi Armario para que pueda sugerirte combinaciones exactas con lo que ya tienes.'
    );
  }

  return {
    mensaje: 'Revisé tu outfit junto con tu armario guardado (modo demo). ¿Quieres guardar alguna de estas prendas en memoria?',
    feedbackProporciones:
      'Buena silueta general; evita que la prenda superior caiga demasiado larga sobre la cadera para mantener proporción 1/3–2/3.',
    sugerenciasArmario: sugerencias,
    prendasDetectadas: [
      {
        id: `det-${Date.now().toString(36)}-0`,
        nombre: 'Polo estructurado negro',
        tipo: 'Camiseta',
        color: 'Negro',
        corte: 'Boxy',
        textura: 'Algodón pesado',
        ocasion: 'Casual',
        notasEstilo: 'Fácil de combinar con pantalón gris carbón o sarga oliva.',
      },
    ],
    preguntarGuardar: true,
  };
}

function normalizeGarments(raw: unknown): DetectedGarment[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => {
    const o = item as Record<string, unknown>;
    return {
      id: `det-${Date.now().toString(36)}-${idx}`,
      nombre: String(o.nombre ?? `Prenda ${idx + 1}`),
      tipo: String(o.tipo ?? 'Prenda'),
      color: String(o.color ?? 'Neutro'),
      corte: String(o.corte ?? 'Regular'),
      textura: String(o.textura ?? 'Algodón'),
      ocasion: String(o.ocasion ?? 'Casual'),
      notasEstilo: String(o.notasEstilo ?? ''),
    };
  });
}

function normalizeProfile(raw: Record<string, unknown>, fallback: StylistProfileResult): StylistProfileResult {
  const palette = Array.isArray(raw.paletaColores)
    ? raw.paletaColores.map(String).filter((h) => /^#[0-9a-fA-F]{3,8}$/.test(h)).slice(0, 6)
    : [];
  const ocasiones = Array.isArray(raw.ocasionesFrecuentes)
    ? raw.ocasionesFrecuentes.map(String)
    : fallback.ocasionesFrecuentes;
  const consejos = Array.isArray(raw.consejosBase)
    ? raw.consejosBase.map(String)
    : fallback.consejosBase;

  return {
    mensaje: String(raw.mensaje ?? fallback.mensaje),
    estiloModa: String(raw.estiloModa ?? fallback.estiloModa),
    paletaColores: palette.length > 0 ? palette : fallback.paletaColores,
    ocasionesFrecuentes: ocasiones,
    consejosBase: consejos,
  };
}

function normalizeAnalysis(raw: Record<string, unknown>, fallback: OutfitAnalysisResult): OutfitAnalysisResult {
  const sugerencias = Array.isArray(raw.sugerenciasArmario)
    ? raw.sugerenciasArmario.map(String)
    : fallback.sugerenciasArmario;
  const prendas = normalizeGarments(raw.prendasDetectadas);

  return {
    mensaje: String(raw.mensaje ?? fallback.mensaje),
    feedbackProporciones: String(raw.feedbackProporciones ?? fallback.feedbackProporciones),
    sugerenciasArmario: sugerencias,
    prendasDetectadas: prendas.length > 0 ? prendas : fallback.prendasDetectadas,
    preguntarGuardar: raw.preguntarGuardar !== false,
  };
}

export async function interviewStylistProfile(
  input: StylistInterviewInput,
  wardrobe: WardrobeItem[]
): Promise<{ data: StylistProfileResult; mode: GeminiExecutionMode }> {
  const fallback = buildMockProfile(input);
  const userText = `Entrevista inicial de estilo:
- Estilo buscado: ${input.estiloBuscado}
- Ocasiones frecuentes: ${input.ocasiones}
- Paleta deseada: ${input.paletaDeseada}
- Armario actual (WardrobeItem JSON): ${serializeWardrobeContext(wardrobe)}

Responde EXCLUSIVAMENTE en JSON:
{
  "mensaje": "resumen honesto y claro en español",
  "estiloModa": "nombre conciso del estilo",
  "paletaColores": ["#09090B", "#FAFAFA", ...],
  "ocasionesFrecuentes": ["Casual", "Smart casual"],
  "consejosBase": ["consejo 1", "consejo 2", "consejo 3"]
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: STYLIST_SYSTEM_PROMPT,
    userText,
    mockResponder: () => fallback as unknown as Record<string, unknown>,
  });

  return {
    mode: res.mode,
    data: normalizeProfile(res.data, fallback),
  };
}

export async function analyzeOutfitPhoto(params: {
  imageBase64: string;
  imageMimeType: string;
  texto?: string;
  wardrobe: WardrobeItem[];
  profile: UserProfileRecord;
}): Promise<{ data: OutfitAnalysisResult; mode: GeminiExecutionMode }> {
  const fallback = buildMockOutfitAnalysis(params.wardrobe);
  const userText = `Perfil de estilo: "${params.profile.estiloModa}", paleta: ${params.profile.paletaColores.join(', ')}.
Armario guardado OBLIGATORIO (WardrobeItem JSON):
${serializeWardrobeContext(params.wardrobe)}

El usuario envió esta foto de outfit/prenda.${
    params.texto?.trim() ? ` Comentario: "${params.texto.trim()}".` : ''
  }

Identifica cada prenda (tipo, color, corte, textura), da feedback honesto de proporciones y combinaciones, sugiere mejoras ESPECÍFICAS usando prendas reales del JSON del armario guardado y pregunta si desea guardar las prendas nuevas.

Devuelve EXCLUSIVAMENTE este JSON:
{
  "mensaje": "feedback directo en español y pregunta si desea guardar en Armario",
  "feedbackProporciones": "análisis concreto de silueta/fit/color",
  "sugerenciasArmario": ["sugerencia usando prenda guardada"],
  "prendasDetectadas": [
    {
      "nombre": string,
      "tipo": string,
      "color": string,
      "corte": string,
      "textura": string,
      "ocasion": string,
      "notasEstilo": string
    }
  ],
  "preguntarGuardar": true
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: STYLIST_SYSTEM_PROMPT,
    userText,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    mockResponder: () => fallback as unknown as Record<string, unknown>,
  });

  return {
    mode: res.mode,
    data: normalizeAnalysis(res.data, fallback),
  };
}

export async function sendStylistChatMessage(params: {
  message: string;
  imageBase64?: string;
  imageMimeType?: string;
  wardrobe: WardrobeItem[];
  profile: UserProfileRecord;
}): Promise<{ data: StylistChatResult; mode: GeminiExecutionMode }> {
  const userText = `Perfil de estilo: "${params.profile.estiloModa}", paleta: ${params.profile.paletaColores.join(', ')}.
Armario guardado OBLIGATORIO (WardrobeItem JSON):
${serializeWardrobeContext(params.wardrobe)}

Mensaje del usuario: "${params.message}"

Decide el tipo de respuesta:
- si define o cambia su perfil/estilo/paleta -> tipo "perfil" (incluye "perfil")
- si envía foto o describe una prenda/outfit para analizar -> tipo "outfit" (incluye "analisis")
- consulta general -> tipo "respuesta"

Devuelve EXCLUSIVAMENTE JSON con este esquema:
{
  "tipo": "perfil" | "outfit" | "respuesta",
  "mensaje": "respuesta directa en español",
  "perfil": { ... },
  "analisis": { ... }
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: STYLIST_SYSTEM_PROMPT,
    userText,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    mockResponder: () => {
      if (params.imageBase64) {
        const analisis = buildMockOutfitAnalysis(params.wardrobe);
        return { tipo: 'outfit', mensaje: analisis.mensaje, analisis };
      }
      const lower = params.message.toLowerCase();
      if (lower.includes('estilo') || lower.includes('paleta') || lower.includes('minimal')) {
        const perfil = buildMockProfile({
          estiloBuscado: params.message,
          ocasiones: 'Casual, Smart casual',
          paletaDeseada: params.message,
        });
        return { tipo: 'perfil', mensaje: perfil.mensaje, perfil };
      }
      const sample = params.wardrobe[0];
      return {
        tipo: 'respuesta',
        mensaje: sample
          ? `Revisé tus ${params.wardrobe.length} prendas guardadas (ej. "${sample.nombre}", ${sample.color}). Mándame una foto de tu outfit o prenda para darte feedback real de proporciones y combinaciones. (Modo demo activo).`
          : 'Aún no tienes prendas en Mi Armario. Sube una foto o agrega tus básicos para que pueda combinarlos contigo. (Modo demo activo).',
      };
    },
  });

  const raw = res.data;
  const tipo =
    raw.tipo === 'perfil' || raw.tipo === 'outfit' || raw.tipo === 'respuesta'
      ? raw.tipo
      : 'respuesta';

  const result: StylistChatResult = {
    tipo,
    mensaje: String(raw.mensaje ?? 'Listo.'),
  };

  if (tipo === 'perfil' && raw.perfil && typeof raw.perfil === 'object') {
    result.perfil = normalizeProfile(
      raw.perfil as Record<string, unknown>,
      buildMockProfile({
        estiloBuscado: params.profile.estiloModa,
        ocasiones: 'Casual, Smart casual',
        paletaDeseada: 'neutros',
      })
    );
  }

  if (tipo === 'outfit' && raw.analisis && typeof raw.analisis === 'object') {
    result.analisis = normalizeAnalysis(
      raw.analisis as Record<string, unknown>,
      buildMockOutfitAnalysis(params.wardrobe)
    );
  }

  return { data: result, mode: res.mode };
}
