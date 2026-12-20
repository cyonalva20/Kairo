// Modelos de dominio de Kairo — nombres exactos del contrato de datos
// Diseñados para persistir en IndexedDB hoy y migrar a backend sin fricción.

export type ScheduleCategory =
  | 'gym'
  | 'comida'
  | 'sueno'
  | 'habito'
  | 'ocio'
  | 'proyecto';

export type ScheduleSource =
  | 'manual'
  | 'nutrition_agent'
  | 'gym_agent'
  | 'sleep';

export type MealOrigin = 'foto' | 'texto' | 'manual';

export type FinanceTxType = 'ingreso' | 'gasto';

export type AppTab = 'hoy' | 'horario' | 'gym' | 'macros' | 'hub';

export interface UserProfile {
  peso: number; // kg
  estatura: number; // cm
  edad: number;
  objetivo: string;
  estiloModa: string;
  paletaColores: string[];
  metaSuenoHoras: number;
  horaDormirObj: string; // HH:mm
  horaDespertarObj: string; // HH:mm
  kcalMeta: number;
  protMeta: number; // g
  carbMeta: number; // g
  grasaMeta: number; // g
  presupuestoMensual: number;
}

/**
 * Registro persistido en IndexedDB con metadatos internos del ciclo de 90 días.
 */
export interface UserProfileRecord extends UserProfile {
  id: 'default';
  fechaInicioCiclo: string; // YYYY-MM-DD para calcular "Día X de 90"
  nombre?: string;
  updatedAt: string;
}

export interface ScheduleBlock {
  id: string;
  diaSemana: number; // 0 = Lunes ... 6 = Domingo
  horaInicio: string; // HH:mm
  duracionMin: number;
  titulo: string;
  categoria: ScheduleCategory;
  source: ScheduleSource;
  completed: boolean;
}

export interface SleepLog {
  id: string;
  fecha: string; // YYYY-MM-DD
  horaDormir: string; // HH:mm
  horaDespertar: string; // HH:mm
  calidad: 1 | 2 | 3 | 4 | 5;
  notas: string;
}

export interface DailyHabitLog {
  fecha: string; // YYYY-MM-DD (clave primaria)
  skincareAM: boolean;
  skincarePM: boolean;
  aguaMl: number;
  aguaMetaMl: number;
  pasos: number;
  pasosMeta: number;
  cardioMin: number;
  notas: string;
}

export interface WorkoutExercise {
  id: string;
  nombre: string;
  series: number;
  repsObjetivo: string; // e.g., "8-10"
  ultimoPeso: number; // kg
  notas: string;
}

export interface WorkoutSplit {
  id: string;
  nombre: string;
  diaSugerido: string; // e.g., "Lunes", "Miércoles"
  ejercicios: WorkoutExercise[];
}

export interface ExerciseSet {
  peso: number; // kg
  reps: number;
  rir: number;
}

export interface ExerciseLog {
  id: string;
  fecha: string; // YYYY-MM-DD
  ejercicioId: string;
  sets: ExerciseSet[];
}

export interface MealPlanSlot {
  id: string;
  nombre: string;
  horaSugerida: string; // HH:mm
  kcalObj: number;
  protObj: number;
  carbObj: number;
  grasaObj: number;
}

export interface MealLog {
  id: string;
  fecha: string; // YYYY-MM-DD
  slotId: string;
  descripcion: string;
  gramos: number;
  kcal: number;
  prot: number;
  carb: number;
  grasa: number;
  origen: MealOrigin;
  /** Ruta en Supabase Storage (opcional) si la foto se persiste en la nube. */
  fotoPath?: string;
}

export interface WardrobeItem {
  id: string;
  nombre: string;
  tipo: string; // e.g., "Camisa", "Pantalón", "Sneakers"
  color: string;
  corte: string; // e.g., "Boxy", "Relaxed", "Slim"
  ocasion: string; // e.g., "Casual", "Smart casual"
  notasEstilo: string;
  /** Data URL base64 en modo local o URL firmada temporal cuando viene de Supabase Storage. */
  fotoBase64: string;
  /** Ruta en Supabase Storage (ej. `{userId}/wardrobe/{id}.jpg`). */
  fotoPath?: string;
  fechaGuardado: string; // YYYY-MM-DD
}

export interface FinanceTx {
  id: string;
  fecha: string; // YYYY-MM-DD
  tipo: FinanceTxType;
  monto: number;
  categoria: string;
  nota: string;
}

export interface KairoBackupPayload {
  version: number;
  exportedAt: string;
  userProfile: UserProfileRecord | null;
  scheduleBlocks: ScheduleBlock[];
  sleepLogs: SleepLog[];
  dailyHabitLogs: DailyHabitLog[];
  workoutSplits: WorkoutSplit[];
  exerciseLogs: ExerciseLog[];
  mealPlanSlots: MealPlanSlot[];
  mealLogs: MealLog[];
  wardrobeItems: WardrobeItem[];
  financeTxs: FinanceTx[];
}
