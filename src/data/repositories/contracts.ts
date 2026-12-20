import type {
  DailyHabitLog,
  ExerciseLog,
  FinanceTx,
  MealLog,
  MealPlanSlot,
  ScheduleBlock,
  SleepLog,
  UserProfile,
  UserProfileRecord,
  WardrobeItem,
  WorkoutSplit,
} from '../models/types';

// Contratos puros de repositorio — listos para intercambiar IndexedDB por Supabase/REST/etc.

export interface UserProfileRepository {
  get(): Promise<UserProfileRecord | null>;
  update(patch: Partial<UserProfile> & { nombre?: string; fechaInicioCiclo?: string }): Promise<UserProfileRecord>;
}

export interface ScheduleRepository {
  listByDay(diaSemana: number): Promise<ScheduleBlock[]>;
  listAll(): Promise<ScheduleBlock[]>;
  upsert(block: ScheduleBlock): Promise<void>;
  syncSleepBlocks(horaDormirObj: string, horaDespertarObj: string): Promise<void>;
  syncNutritionBlocks(slots: MealPlanSlot[]): Promise<void>;
  syncWorkoutBlocks(
    entries: Array<{ split: WorkoutSplit; diaSemana: number; horaInicio?: string; duracionMin?: number }>
  ): Promise<void>;
  syncGroomingBlocks(horaAM: string, horaPM: string): Promise<void>;
  toggleComplete(id: string): Promise<ScheduleBlock | null>;
  remove(id: string): Promise<void>;
}

export interface SleepRepository {
  listRecent(limit?: number): Promise<SleepLog[]>;
  getByDate(fecha: string): Promise<SleepLog | null>;
  upsert(log: SleepLog): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface HabitsRepository {
  getOrCreate(fecha: string): Promise<DailyHabitLog>;
  upsert(log: DailyHabitLog): Promise<void>;
  listRecent(limit?: number): Promise<DailyHabitLog[]>;
}

export interface WorkoutRepository {
  listSplits(): Promise<WorkoutSplit[]>;
  upsertSplit(split: WorkoutSplit): Promise<void>;
  replaceSplits(splits: WorkoutSplit[]): Promise<void>;
  removeSplit(id: string): Promise<void>;
  listLogsByExercise(ejercicioId: string, limit?: number): Promise<ExerciseLog[]>;
  listLogsByDate(fecha: string): Promise<ExerciseLog[]>;
  listAllLogs(limit?: number): Promise<ExerciseLog[]>;
  logExercise(log: ExerciseLog): Promise<void>;
  updateLastWeight(splitId: string, ejercicioId: string, peso: number): Promise<void>;
}

export interface NutritionRepository {
  listSlots(): Promise<MealPlanSlot[]>;
  upsertSlot(slot: MealPlanSlot): Promise<void>;
  replaceSlots(slots: MealPlanSlot[]): Promise<void>;
  listMealsByDate(fecha: string): Promise<MealLog[]>;
  addMeal(log: MealLog): Promise<void>;
  removeMeal(id: string): Promise<void>;
}

export interface WardrobeRepository {
  listAll(): Promise<WardrobeItem[]>;
  upsert(item: WardrobeItem): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface FinanceRepository {
  listAll(): Promise<FinanceTx[]>;
  listByMonth(yearMonth: string): Promise<FinanceTx[]>; // YYYY-MM
  add(tx: FinanceTx): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface KairoRepositories {
  profile: UserProfileRepository;
  schedule: ScheduleRepository;
  sleep: SleepRepository;
  habits: HabitsRepository;
  workout: WorkoutRepository;
  nutrition: NutritionRepository;
  wardrobe: WardrobeRepository;
  finance: FinanceRepository;
}
