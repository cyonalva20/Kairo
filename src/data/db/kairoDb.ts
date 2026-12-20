import Dexie, { type EntityTable } from 'dexie';
import type {
  DailyHabitLog,
  ExerciseLog,
  FinanceTx,
  MealLog,
  MealPlanSlot,
  ScheduleBlock,
  SleepLog,
  UserProfileRecord,
  WardrobeItem,
  WorkoutSplit,
} from '../models/types';

export class KairoDatabase extends Dexie {
  userProfiles!: EntityTable<UserProfileRecord, 'id'>;
  scheduleBlocks!: EntityTable<ScheduleBlock, 'id'>;
  sleepLogs!: EntityTable<SleepLog, 'id'>;
  dailyHabitLogs!: EntityTable<DailyHabitLog, 'fecha'>;
  workoutSplits!: EntityTable<WorkoutSplit, 'id'>;
  exerciseLogs!: EntityTable<ExerciseLog, 'id'>;
  mealPlanSlots!: EntityTable<MealPlanSlot, 'id'>;
  mealLogs!: EntityTable<MealLog, 'id'>;
  wardrobeItems!: EntityTable<WardrobeItem, 'id'>;
  financeTxs!: EntityTable<FinanceTx, 'id'>;

  constructor(name = 'kairo_db') {
    super(name);

    // Versión 1: Esquema base de los 10 modelos de dominio
    this.version(1).stores({
      userProfiles: 'id',
      scheduleBlocks: 'id, diaSemana, categoria, source, horaInicio, [diaSemana+horaInicio]',
      sleepLogs: 'id, fecha',
      dailyHabitLogs: 'fecha',
      workoutSplits: 'id, diaSugerido',
      exerciseLogs: 'id, fecha, ejercicioId, [fecha+ejercicioId]',
      mealPlanSlots: 'id, horaSugerida',
      mealLogs: 'id, fecha, slotId, origen, [fecha+slotId]',
      wardrobeItems: 'id, tipo, ocasion, fechaGuardado',
      financeTxs: 'id, fecha, tipo, categoria',
    });
  }
}

/** Base local (solo cuando Supabase NO está configurado o para leer datos legacy a migrar). */
export const kairoDb = new KairoDatabase('kairo_db');

// Caché IndexedDB aislada por `userId` para sesiones de Supabase
const userCacheRegistry = new Map<string, KairoDatabase>();

export function getUserCacheDbName(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `kairo_cache_${safeId}`;
}

export function getUserCacheDb(userId: string): KairoDatabase {
  const existing = userCacheRegistry.get(userId);
  if (existing) return existing;

  const db = new KairoDatabase(getUserCacheDbName(userId));
  userCacheRegistry.set(userId, db);
  return db;
}

export async function clearAllTables(db: KairoDatabase): Promise<void> {
  await db.open();
  await db.transaction(
    'rw',
    [
      db.userProfiles,
      db.scheduleBlocks,
      db.sleepLogs,
      db.dailyHabitLogs,
      db.workoutSplits,
      db.exerciseLogs,
      db.mealPlanSlots,
      db.mealLogs,
      db.wardrobeItems,
      db.financeTxs,
    ],
    async () => {
      await Promise.all([
        db.userProfiles.clear(),
        db.scheduleBlocks.clear(),
        db.sleepLogs.clear(),
        db.dailyHabitLogs.clear(),
        db.workoutSplits.clear(),
        db.exerciseLogs.clear(),
        db.mealPlanSlots.clear(),
        db.mealLogs.clear(),
        db.wardrobeItems.clear(),
        db.financeTxs.clear(),
      ]);
    }
  );
}

/**
 * Purga por completo la base IndexedDB de caché local de una cuenta al cerrar
 * sesión o cambiar de usuario, garantizando aislamiento total entre cuentas.
 */
export async function purgeUserCacheDb(userId: string): Promise<void> {
  const dbName = getUserCacheDbName(userId);
  const existing = userCacheRegistry.get(userId);
  if (existing) {
    existing.close();
    userCacheRegistry.delete(userId);
  }
  await Dexie.delete(dbName);
}

/** Purga también el listado de cachés `kairo_cache_*` de sesiones anteriores si quedaron huérfanas. */
export async function purgeOtherUserCaches(keepUserId: string | null): Promise<void> {
  const keepName = keepUserId ? getUserCacheDbName(keepUserId) : null;
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
    return;
  }
  try {
    const dbs = await indexedDB.databases();
    const toDelete = dbs
      .map((d) => d.name ?? '')
      .filter((name) => name.startsWith('kairo_cache_') && name !== keepName);
    await Promise.all(
      toDelete.map(async (name) => {
        for (const [uid, db] of userCacheRegistry.entries()) {
          if (getUserCacheDbName(uid) === name) {
            db.close();
            userCacheRegistry.delete(uid);
          }
        }
        await Dexie.delete(name);
      })
    );
  } catch {
    // Algunos navegadores restringen indexedDB.databases(); el purgado explícito por userId sigue cubriendo el caso normal.
  }
}
