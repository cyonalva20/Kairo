import { getUserCacheDb, kairoDb } from '../db/kairoDb';
import { buildSeedData } from '../db/seed';
import type { KairoBackupPayload } from '../models/types';
import { kairoRepos } from '../repositories';

export async function exportKairoBackup(activeUserId?: string | null): Promise<KairoBackupPayload> {
  const mealDb = activeUserId ? getUserCacheDb(activeUserId) : kairoDb;
  const [
    userProfile,
    scheduleBlocks,
    sleepLogs,
    dailyHabitLogs,
    workoutSplits,
    exerciseLogs,
    mealPlanSlots,
    mealLogs,
    wardrobeItems,
    financeTxs,
  ] = await Promise.all([
    kairoRepos.profile.get(),
    kairoRepos.schedule.listAll(),
    kairoRepos.sleep.listRecent(365),
    kairoRepos.habits.listRecent(365),
    kairoRepos.workout.listSplits(),
    kairoRepos.workout.listAllLogs(500),
    kairoRepos.nutrition.listSlots(),
    mealDb.mealLogs.toArray(),
    kairoRepos.wardrobe.listAll(),
    kairoRepos.finance.listAll(),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    userProfile: userProfile ?? null,
    scheduleBlocks,
    sleepLogs,
    dailyHabitLogs,
    workoutSplits,
    exerciseLogs,
    mealPlanSlots,
    mealLogs,
    wardrobeItems,
    financeTxs,
  };
}

export async function resetKairoDemoData(): Promise<void> {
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
      await Promise.all([
        kairoDb.userProfiles.clear(),
        kairoDb.scheduleBlocks.clear(),
        kairoDb.sleepLogs.clear(),
        kairoDb.dailyHabitLogs.clear(),
        kairoDb.workoutSplits.clear(),
        kairoDb.exerciseLogs.clear(),
        kairoDb.mealPlanSlots.clear(),
        kairoDb.mealLogs.clear(),
        kairoDb.wardrobeItems.clear(),
        kairoDb.financeTxs.clear(),
      ]);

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
}
