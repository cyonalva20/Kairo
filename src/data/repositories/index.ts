import { kairoDb, purgeOtherUserCaches, purgeUserCacheDb } from '../db/kairoDb';
import { buildSeedData } from '../db/seed';
import { isSupabaseConfigured } from '../supabase/client';
import { setSyncLocal, setSyncing } from '../supabase/syncStatus';
import type { KairoRepositories } from './contracts';
import { IndexedDbFinanceRepository } from './indexedDb/financeRepo';
import { IndexedDbHabitsRepository } from './indexedDb/habitsRepo';
import { IndexedDbNutritionRepository } from './indexedDb/nutritionRepo';
import { IndexedDbProfileRepository } from './indexedDb/profileRepo';
import { IndexedDbScheduleRepository } from './indexedDb/scheduleRepo';
import { IndexedDbSleepRepository } from './indexedDb/sleepRepo';
import { IndexedDbWardrobeRepository } from './indexedDb/wardrobeRepo';
import { IndexedDbWorkoutRepository } from './indexedDb/workoutRepo';
import { SupabaseFinanceRepository } from './supabase/financeRepo';
import { SupabaseHabitsRepository } from './supabase/habitsRepo';
import { SupabaseNutritionRepository } from './supabase/nutritionRepo';
import { SupabaseProfileRepository } from './supabase/profileRepo';
import { SupabaseScheduleRepository } from './supabase/scheduleRepo';
import { SupabaseSleepRepository } from './supabase/sleepRepo';
import { SupabaseWardrobeRepository } from './supabase/wardrobeRepo';
import { SupabaseWorkoutRepository } from './supabase/workoutRepo';

export type ActiveStorageBackend = 'local' | 'supabase';

const localRepos: KairoRepositories = {
  profile: new IndexedDbProfileRepository(),
  schedule: new IndexedDbScheduleRepository(),
  sleep: new IndexedDbSleepRepository(),
  habits: new IndexedDbHabitsRepository(),
  workout: new IndexedDbWorkoutRepository(),
  nutrition: new IndexedDbNutritionRepository(),
  wardrobe: new IndexedDbWardrobeRepository(),
  finance: new IndexedDbFinanceRepository(),
};

let activeUserId: string | null = null;
let activeRepos: KairoRepositories = localRepos;

const requireActiveUserId = (): string => {
  if (!activeUserId) {
    throw new Error('No hay sesión activa para acceder a Supabase.');
  }
  return activeUserId;
};

const supabaseRepos: KairoRepositories = {
  profile: new SupabaseProfileRepository(requireActiveUserId),
  schedule: new SupabaseScheduleRepository(requireActiveUserId),
  sleep: new SupabaseSleepRepository(requireActiveUserId),
  habits: new SupabaseHabitsRepository(requireActiveUserId),
  workout: new SupabaseWorkoutRepository(requireActiveUserId),
  nutrition: new SupabaseNutritionRepository(requireActiveUserId),
  wardrobe: new SupabaseWardrobeRepository(requireActiveUserId),
  finance: new SupabaseFinanceRepository(requireActiveUserId),
};

/**
 * Conmuta el backend activo y garantiza aislamiento físico de caché por `userId`.
 * Si cambia el usuario o se cierra sesión, purga la caché local de la sesión anterior.
 */
export async function setActiveSupabaseUser(nextUserId: string | null): Promise<void> {
  const prevUserId = activeUserId;

  if (prevUserId && prevUserId !== nextUserId) {
    await purgeUserCacheDb(prevUserId);
  }
  await purgeOtherUserCaches(nextUserId);

  activeUserId = nextUserId;
  activeRepos = nextUserId ? supabaseRepos : localRepos;

  if (nextUserId) {
    setSyncing();
  } else {
    setSyncLocal();
  }
}

export async function clearCurrentUserCache(): Promise<void> {
  if (activeUserId) {
    await purgeUserCacheDb(activeUserId);
  }
  await purgeOtherUserCaches(null);
}

export function getActiveBackend(): ActiveStorageBackend {
  return activeUserId ? 'supabase' : 'local';
}

export function getLocalRepositories(): KairoRepositories {
  return localRepos;
}

/**
 * Punto único de acceso a la persistencia de Kairo.
 * Los getters delegan dinámicamente al backend activo (local Dexie o Supabase).
 */
export const kairoRepos: KairoRepositories = {
  get profile() {
    return activeRepos.profile;
  },
  get schedule() {
    return activeRepos.schedule;
  },
  get sleep() {
    return activeRepos.sleep;
  },
  get habits() {
    return activeRepos.habits;
  },
  get workout() {
    return activeRepos.workout;
  },
  get nutrition() {
    return activeRepos.nutrition;
  },
  get wardrobe() {
    return activeRepos.wardrobe;
  },
  get finance() {
    return activeRepos.finance;
  },
};

let localSeedPromise: Promise<void> | null = null;

/**
 * Prepara la base local IndexedDB.
 * IMPORTANTE: Cuando Supabase está configurado, NO inyecta datos demo/seed locales;
 * las cuentas nuevas arrancan limpias desde Postgres.
 */
export async function ensureKairoDatabaseReady(): Promise<void> {
  if (isSupabaseConfigured) {
    await kairoDb.open();
    return;
  }

  if (localSeedPromise) return localSeedPromise;

  localSeedPromise = (async () => {
    await kairoDb.open();
    const existingProfile = await kairoDb.userProfiles.get('default');
    if (existingProfile) {
      const hasSleepSync = (await kairoDb.scheduleBlocks.get('sleep-sync-0')) != null;
      if (!hasSleepSync) {
        await localRepos.schedule.syncSleepBlocks(
          existingProfile.horaDormirObj,
          existingProfile.horaDespertarObj
        );
      }
      return;
    }

    const seed = buildSeedData();
    await kairoDb.transaction(
      'rw',
      [
        kairoDb.userProfiles,
        kairoDb.scheduleBlocks,
        kairoDb.sleepLogs,
        kairoDb.dailyHabitLogs,
        kairoDb.workoutSplits,
        kairoDb.exerciseLogs,
        kairoDb.mealPlanSlots,
        kairoDb.mealLogs,
        kairoDb.wardrobeItems,
        kairoDb.financeTxs,
      ],
      async () => {
        await kairoDb.userProfiles.put(seed.userProfile);
        await kairoDb.scheduleBlocks.bulkPut(seed.scheduleBlocks);
        await kairoDb.sleepLogs.bulkPut(seed.sleepLogs);
        await kairoDb.dailyHabitLogs.bulkPut(seed.dailyHabitLogs);
        await kairoDb.workoutSplits.bulkPut(seed.workoutSplits);
        await kairoDb.exerciseLogs.bulkPut(seed.exerciseLogs);
        await kairoDb.mealPlanSlots.bulkPut(seed.mealPlanSlots);
        await kairoDb.mealLogs.bulkPut(seed.mealLogs);
        await kairoDb.wardrobeItems.bulkPut(seed.wardrobeItems);
        await kairoDb.financeTxs.bulkPut(seed.financeTxs);
      }
    );
  })();

  return localSeedPromise;
}
