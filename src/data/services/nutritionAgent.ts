import { generateGeminiJson, type GeminiExecutionMode } from './geminiClient';

export const NUTRITION_SYSTEM_PROMPT =
  'Eres un nutricionista deportivo y asesor de dieta dentro de la app Kairo. En el onboarding preguntas peso, estatura, edad, nivel de actividad y objetivo (ej. recomposición, volumen, definición). Con esos datos devuelves en JSON estructurado: calorías, proteína, carbohidratos y grasas diarias, además de un plan de comidas diarias (nombre y hora sugerida). Cuando el usuario te mande una foto de comida/etiqueta o escriba exactamente lo que comió, devuelves un estimado lo más preciso posible en JSON: lista de alimentos, gramos, kcal, proteína, carbohidratos, grasas y nivel de confianza.';

export type ActivityLevel = 'sedentario' | 'ligero' | 'moderado' | 'alto' | 'atleta';
export type NutritionGoal = 'definicion' | 'recomposicion' | 'volumen' | 'mantenimiento';
export type ConfidenceLevel = 'alta' | 'media' | 'baja';

export interface NutritionOnboardingInput {
  peso: number;
  estatura: number;
  edad: number;
  actividad: ActivityLevel;
  objetivo: NutritionGoal;
}

export interface GeneratedMealSlot {
  nombre: string;
  horaSugerida: string; // HH:mm
  kcalObj: number;
  protObj: number;
  carbObj: number;
  grasaObj: number;
}

export interface NutritionPlanResult {
  mensaje: string;
  kcalMeta: number;
  protMeta: number;
  carbMeta: number;
  grasaMeta: number;
  comidas: GeneratedMealSlot[];
}

export interface AnalyzedFoodItem {
  id: string;
  nombre: string;
  gramos: number;
  kcal: number;
  prot: number;
  carb: number;
  grasa: number;
}

export interface FoodAnalysisResult {
  mensaje: string;
  alimentos: AnalyzedFoodItem[];
  confianza: ConfidenceLevel;
  notaConfianza: string;
}

export interface NutritionChatResult {
  tipo: 'plan' | 'alimentos' | 'respuesta';
  mensaje: string;
  plan?: NutritionPlanResult;
  analisis?: FoodAnalysisResult;
}

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentario: 1.2,
  ligero: 1.375,
  moderado: 1.55,
  alto: 1.725,
  atleta: 1.85,
};

const GOAL_LABEL: Record<NutritionGoal, string> = {
  definicion: 'definición (déficit controlado)',
  recomposicion: 'recomposición corporal',
  volumen: 'volumen limpio (superávit moderado)',
  mantenimiento: 'mantenimiento y rendimiento',
};

function computeMockNutritionPlan(input: NutritionOnboardingInput): NutritionPlanResult {
  // Fórmula Mifflin-St Jeor base (referencia conservadora) + ajuste por objetivo
  const bmr = 10 * input.peso + 6.25 * input.estatura - 5 * input.edad + 5;
  const tdee = bmr * ACTIVITY_FACTOR[input.actividad];
  const delta =
    input.objetivo === 'definicion'
      ? -400
      : input.objetivo === 'volumen'
        ? 300
        : input.objetivo === 'recomposicion'
          ? -120
          : 0;

  const kcalMeta = Math.round((tdee + delta) / 25) * 25;
  const protMeta = Math.round(input.peso * (input.objetivo === 'definicion' ? 2.2 : 2.0));
  const grasaMeta = Math.round((kcalMeta * 0.27) / 9);
  const carbMeta = Math.max(80, Math.round((kcalMeta - protMeta * 4 - grasaMeta * 9) / 4));

  const weights = [
    { nombre: 'Desayuno', horaSugerida: '07:30', share: 0.25 },
    { nombre: 'Almuerzo', horaSugerida: '13:00', share: 0.34 },
    { nombre: 'Snack pre-entreno', horaSugerida: '16:30', share: 0.14 },
    { nombre: 'Cena', horaSugerida: '19:30', share: 0.27 },
  ];

  const comidas: GeneratedMealSlot[] = weights.map((w) => ({
    nombre: w.nombre,
    horaSugerida: w.horaSugerida,
    kcalObj: Math.round(kcalMeta * w.share),
    protObj: Math.round(protMeta * w.share),
    carbObj: Math.round(carbMeta * w.share),
    grasaObj: Math.round(grasaMeta * w.share),
  }));

  return {
    mensaje: `Plan calculado para ${GOAL_LABEL[input.objetivo]} (modo demo): ${kcalMeta} kcal diarias con énfasis en proteína (${protMeta}g) y 4 comidas distribuidas.`,
    kcalMeta,
    protMeta,
    carbMeta,
    grasaMeta,
    comidas,
  };
}

function mockAnalyzeTextMeal(text: string): FoodAnalysisResult {
  const lower = text.toLowerCase();
  const items: AnalyzedFoodItem[] = [];

  const push = (
    nombre: string,
    gramos: number,
    kcal: number,
    prot: number,
    carb: number,
    grasa: number
  ) => {
    items.push({
      id: `food-${Date.now().toString(36)}-${items.length}`,
      nombre,
      gramos,
      kcal,
      prot,
      carb,
      grasa,
    });
  };

  if (lower.includes('huevo')) {
    const qtyMatch = lower.match(/(\d+)\s*huevos?/);
    const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 2;
    push(`${qty} huevos revueltos`, qty * 55, qty * 78, qty * 6.5, qty * 0.6, qty * 5.3);
  }
  if (lower.includes('avena')) {
    const gMatch = lower.match(/(\d+)\s*g\s*(de\s*)?avena/);
    const g = gMatch ? Math.max(10, Number(gMatch[1])) : 80;
    const f = g / 100;
    push('Avena en hojuelas', g, Math.round(379 * f), Math.round(13 * f), Math.round(67 * f), Math.round(7 * f));
  }
  if (lower.includes('pollo')) {
    const gMatch = lower.match(/(\d+)\s*g\s*(de\s*)?pollo/);
    const g = gMatch ? Math.max(30, Number(gMatch[1])) : 180;
    const f = g / 100;
    push('Pechuga de pollo cocida', g, Math.round(165 * f), Math.round(31 * f), 0, Math.round(3.6 * f));
  }
  if (lower.includes('arroz')) {
    const gMatch = lower.match(/(\d+)\s*g\s*(de\s*)?arroz/);
    const g = gMatch ? Math.max(30, Number(gMatch[1])) : 200;
    const f = g / 100;
    push('Arroz cocido', g, Math.round(130 * f), Math.round(2.7 * f), Math.round(28 * f), Math.round(0.3 * f));
  }
  if (lower.includes('yogur')) {
    push('Yogur griego natural', 170, 130, 15, 7, 4);
  }
  if (lower.includes('aguacate')) {
    push('Aguacate', 70, 112, 1, 6, 10);
  }
  if (lower.includes('proteina') || lower.includes('proteína') || lower.includes('whey')) {
    push('Batido de proteína whey', 32, 125, 25, 3, 2);
  }
  if (lower.includes('banano') || lower.includes('platano') || lower.includes('plátano')) {
    push('Banano mediano', 118, 105, 1, 27, 0);
  }

  if (items.length === 0) {
    push(text.trim().slice(0, 48) || 'Comida estimada', 320, 480, 32, 46, 16);
  }

  return {
    mensaje: 'Estimado listo (modo demo). Revisa y edita gramos o macros antes de guardarlo.',
    alimentos: items,
    confianza: items.length > 1 || lower.match(/\d+\s*g/) ? 'media' : 'baja',
    notaConfianza: 'Sin API Key de Gemini se usa un estimado local de demostración.',
  };
}

function mockAnalyzePhotoMeal(): FoodAnalysisResult {
  return {
    mensaje: 'Análisis visual completado (modo demo). Ajusta porciones si es necesario.',
    alimentos: [
      { id: `food-${Date.now().toString(36)}-0`, nombre: 'Pechuga de pollo a la plancha', gramos: 180, kcal: 297, prot: 56, carb: 0, grasa: 6 },
      { id: `food-${Date.now().toString(36)}-1`, nombre: 'Arroz blanco cocido', gramos: 190, kcal: 247, prot: 5, carb: 53, grasa: 1 },
      { id: `food-${Date.now().toString(36)}-2`, nombre: 'Aguacate en rodajas', gramos: 65, kcal: 104, prot: 1, carb: 6, grasa: 9 },
    ],
    confianza: 'media',
    notaConfianza: 'Estimado demo; añade tu API Key de Gemini en Perfil para visión real.',
  };
}

function normalizeFoodItems(raw: unknown): AnalyzedFoodItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => {
    const obj = item as Record<string, unknown>;
    return {
      id: `food-${Date.now().toString(36)}-${idx}`,
      nombre: String(obj.nombre ?? obj.name ?? `Alimento ${idx + 1}`),
      gramos: Math.max(0, Math.round(Number(obj.gramos ?? obj.grams ?? 0))),
      kcal: Math.max(0, Math.round(Number(obj.kcal ?? obj.calorias ?? 0))),
      prot: Math.max(0, Math.round(Number(obj.prot ?? obj.proteina ?? 0))),
      carb: Math.max(0, Math.round(Number(obj.carb ?? obj.carbohidratos ?? 0))),
      grasa: Math.max(0, Math.round(Number(obj.grasa ?? obj.grasas ?? 0))),
    };
  });
}

function normalizeConfidence(value: unknown): ConfidenceLevel {
  const s = String(value ?? '').toLowerCase();
  if (s.includes('alta') || s === 'high') return 'alta';
  if (s.includes('baja') || s === 'low') return 'baja';
  return 'media';
}

export async function generateNutritionPlan(
  input: NutritionOnboardingInput
): Promise<{ data: NutritionPlanResult; mode: GeminiExecutionMode }> {
  const userText = `Genera un plan nutricional diario para:
- Peso: ${input.peso} kg
- Estatura: ${input.estatura} cm
- Edad: ${input.edad} años
- Nivel de actividad: ${input.actividad}
- Objetivo: ${input.objetivo}

Responde EXCLUSIVAMENTE con este esquema JSON:
{
  "mensaje": "resumen corto en español",
  "kcalMeta": number,
  "protMeta": number,
  "carbMeta": number,
  "grasaMeta": number,
  "comidas": [
    {
      "nombre": "Desayuno",
      "horaSugerida": "07:30",
      "kcalObj": number,
      "protObj": number,
      "carbObj": number,
      "grasaObj": number
    }
  ]
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: NUTRITION_SYSTEM_PROMPT,
    userText,
    mockResponder: () => computeMockNutritionPlan(input) as unknown as Record<string, unknown>,
  });

  const raw = res.data;
  const rawMeals = Array.isArray(raw.comidas) ? raw.comidas : [];
  const comidas: GeneratedMealSlot[] = rawMeals.map((m, idx) => {
    const obj = m as Record<string, unknown>;
    return {
      nombre: String(obj.nombre ?? `Comida ${idx + 1}`),
      horaSugerida: String(obj.horaSugerida ?? '12:00'),
      kcalObj: Math.round(Number(obj.kcalObj ?? 500)),
      protObj: Math.round(Number(obj.protObj ?? 35)),
      carbObj: Math.round(Number(obj.carbObj ?? 50)),
      grasaObj: Math.round(Number(obj.grasaObj ?? 15)),
    };
  });

  return {
    mode: res.mode,
    data: {
      mensaje: String(raw.mensaje ?? 'Plan nutricional generado.'),
      kcalMeta: Math.round(Number(raw.kcalMeta ?? 2200)),
      protMeta: Math.round(Number(raw.protMeta ?? 150)),
      carbMeta: Math.round(Number(raw.carbMeta ?? 220)),
      grasaMeta: Math.round(Number(raw.grasaMeta ?? 70)),
      comidas: comidas.length > 0 ? comidas : computeMockNutritionPlan(input).comidas,
    },
  };
}

export async function analyzeFoodInput(params: {
  texto?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ data: FoodAnalysisResult; mode: GeminiExecutionMode }> {
  const isPhoto = Boolean(params.imageBase64);
  const userText = isPhoto
    ? `Analiza esta foto de comida o etiqueta nutricional.${
        params.texto?.trim() ? ` Contexto del usuario: "${params.texto.trim()}".` : ''
      }
Devuelve EXCLUSIVAMENTE este JSON:
{
  "mensaje": "resumen breve en español",
  "confianza": "alta" | "media" | "baja",
  "notaConfianza": "razón breve del nivel de confianza",
  "alimentos": [
    { "nombre": string, "gramos": number, "kcal": number, "prot": number, "carb": number, "grasa": number }
  ]
}`
    : `Estima calorías y macronutrientes exactos para lo que comió el usuario: "${params.texto ?? ''}".
Devuelve EXCLUSIVAMENTE este JSON:
{
  "mensaje": "resumen breve en español",
  "confianza": "alta" | "media" | "baja",
  "notaConfianza": "razón breve del nivel de confianza",
  "alimentos": [
    { "nombre": string, "gramos": number, "kcal": number, "prot": number, "carb": number, "grasa": number }
  ]
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: NUTRITION_SYSTEM_PROMPT,
    userText,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    mockResponder: () =>
      (isPhoto
        ? mockAnalyzePhotoMeal()
        : mockAnalyzeTextMeal(params.texto ?? '')) as unknown as Record<string, unknown>,
  });

  const raw = res.data;
  return {
    mode: res.mode,
    data: {
      mensaje: String(raw.mensaje ?? 'Análisis completado.'),
      alimentos: normalizeFoodItems(raw.alimentos),
      confianza: normalizeConfidence(raw.confianza),
      notaConfianza: String(raw.notaConfianza ?? ''),
    },
  };
}

export async function sendNutritionChatMessage(params: {
  message: string;
  profileContext: { peso: number; estatura: number; edad: number; objetivo: string; kcalMeta: number };
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ data: NutritionChatResult; mode: GeminiExecutionMode }> {
  const userText = `Perfil actual del usuario: peso ${params.profileContext.peso}kg, estatura ${params.profileContext.estatura}cm, edad ${params.profileContext.edad}, objetivo "${params.profileContext.objetivo}", meta actual ${params.profileContext.kcalMeta} kcal.
Mensaje del usuario: "${params.message}"

Decide si el usuario:
- pide un plan / cálculo de macros -> tipo "plan" (incluye objeto "plan")
- envía comida (texto o foto) para registrar -> tipo "alimentos" (incluye objeto "analisis")
- hace una consulta general de nutrición -> tipo "respuesta"

Devuelve EXCLUSIVAMENTE JSON con esta estructura:
{
  "tipo": "plan" | "alimentos" | "respuesta",
  "mensaje": "respuesta útil y concisa en español",
  "plan": {
    "mensaje": string,
    "kcalMeta": number,
    "protMeta": number,
    "carbMeta": number,
    "grasaMeta": number,
    "comidas": [{ "nombre": string, "horaSugerida": "HH:mm", "kcalObj": number, "protObj": number, "carbObj": number, "grasaObj": number }]
  },
  "analisis": {
    "mensaje": string,
    "confianza": "alta" | "media" | "baja",
    "notaConfianza": string,
    "alimentos": [{ "nombre": string, "gramos": number, "kcal": number, "prot": number, "carb": number, "grasa": number }]
  }
}`;

  const res = await generateGeminiJson<Record<string, unknown>>({
    systemPrompt: NUTRITION_SYSTEM_PROMPT,
    userText,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    mockResponder: () => {
      if (params.imageBase64) {
        return {
          tipo: 'alimentos',
          mensaje: 'Detecté el plato en la imagen (modo demo). Verifica las porciones antes de sumar.',
          analisis: mockAnalyzePhotoMeal(),
        };
      }
      const lower = params.message.toLowerCase();
      if (lower.includes('plan') || lower.includes('macro') || lower.includes('caloria') || lower.includes('caloría')) {
        const plan = computeMockNutritionPlan({
          peso: params.profileContext.peso,
          estatura: params.profileContext.estatura,
          edad: params.profileContext.edad,
          actividad: 'moderado',
          objetivo: lower.includes('volumen')
            ? 'volumen'
            : lower.includes('defini') || lower.includes('bajar')
              ? 'definicion'
              : 'recomposicion',
        });
        return {
          tipo: 'plan',
          mensaje: plan.mensaje,
          plan,
        };
      }
      if (
        lower.includes('comi') ||
        lower.includes('comí') ||
        lower.includes('huevo') ||
        lower.includes('avena') ||
        lower.includes('pollo') ||
        lower.includes('arroz') ||
        lower.includes('yogur') ||
        lower.includes('batido') ||
        /\d+\s*g\b/.test(lower)
      ) {
        const analisis = mockAnalyzeTextMeal(params.message);
        return {
          tipo: 'alimentos',
          mensaje: analisis.mensaje,
          analisis,
        };
      }
      return {
        tipo: 'respuesta',
        mensaje:
          'Puedo calcular tu plan de macros y sincronizar tus comidas en Horario, o analizar lo que comiste por texto o foto. (Modo demo activo: añade tu API Key en Perfil para usar Gemini real).',
      };
    },
  });

  const raw = res.data;
  const tipo =
    raw.tipo === 'plan' || raw.tipo === 'alimentos' || raw.tipo === 'respuesta'
      ? raw.tipo
      : 'respuesta';

  const result: NutritionChatResult = {
    tipo,
    mensaje: String(raw.mensaje ?? 'Listo.'),
  };

  if (tipo === 'plan' && raw.plan && typeof raw.plan === 'object') {
    const p = raw.plan as Record<string, unknown>;
    const meals = Array.isArray(p.comidas) ? p.comidas : [];
    result.plan = {
      mensaje: String(p.mensaje ?? result.mensaje),
      kcalMeta: Math.round(Number(p.kcalMeta ?? 2200)),
      protMeta: Math.round(Number(p.protMeta ?? 150)),
      carbMeta: Math.round(Number(p.carbMeta ?? 220)),
      grasaMeta: Math.round(Number(p.grasaMeta ?? 70)),
      comidas: meals.map((m, i) => {
        const o = m as Record<string, unknown>;
        return {
          nombre: String(o.nombre ?? `Comida ${i + 1}`),
          horaSugerida: String(o.horaSugerida ?? '12:00'),
          kcalObj: Math.round(Number(o.kcalObj ?? 500)),
          protObj: Math.round(Number(o.protObj ?? 35)),
          carbObj: Math.round(Number(o.carbObj ?? 50)),
          grasaObj: Math.round(Number(o.grasaObj ?? 15)),
        };
      }),
    };
  }

  if (tipo === 'alimentos' && raw.analisis && typeof raw.analisis === 'object') {
    const a = raw.analisis as Record<string, unknown>;
    result.analisis = {
      mensaje: String(a.mensaje ?? result.mensaje),
      alimentos: normalizeFoodItems(a.alimentos),
      confianza: normalizeConfidence(a.confianza),
      notaConfianza: String(a.notaConfianza ?? ''),
    };
  }

  return { data: result, mode: res.mode };
}
