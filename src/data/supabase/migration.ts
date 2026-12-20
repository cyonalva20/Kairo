import { kairoDb } from '../db/kairoDb';
import {
  exerciseLogToRow,
  financeToRow,
  habitToRow,
  mealLogToRow,
  mealSlotToRow,
  profileToRow,
  scheduleToRow,
  sleepToRow,
  wardrobeToRow,
  workoutSplitToRow,
} from '../repositories/supabase/mappers';
import { requireSupabaseClient } from './client';
import { isDataImageUrl, uploadDataImageToStorage } from './storage';
import { hasMigratedForUser, markMigratedForUser } from './syncFlags';

export { hasMigratedForUser, markMigratedForUser };

export interface LocalDataSummary {
  hasData: boolean;
  totalRecords: number;
}

export async function getLocalDataSummary(): Promise<LocalDataSummary> {
  await kairoDb.open();
  const [
    profiles,
    schedule,
    sleep,
    habits,
    splits,
    exLogs,
    mealSlots,
    mealLogs,
    wardrobe,
    finance,
  ] = await Promise.all([
    kairoDb.userProfiles.count(),
    kairoDb.scheduleBlocks.count(),
    kairoDb.sleepLogs.count(),
    kairoDb.dailyHabitLogs.count(),
    kairoDb.workoutSplits.count(),
    kairoDb.exerciseLogs.count(),
    kairoDb.mealPlanSlots.count(),
    kairoDb.mealLogs.count(),
    kairoDb.wardrobeItems.count(),
    kairoDb.financeTxs.count(),
  ]);

  const totalRecords =
    profiles + schedule + sleep + habits + splits + exLogs + mealSlots + mealLogs + wardrobe + finance;
  return { hasData: totalRecords > 0, totalRecords };
}

/**
 * Sube todos los registros locales de IndexedDB/Dexie a la cuenta autenticada en Supabase.
 * Las imágenes base64 de `wardrobeItems` se suben automáticamente a Supabase Storage
 * (`kairo-media/{userId}/wardrobe/{id}.jpg`) y nunca se guardan como base64 en Postgres.
 */
export async function migrateLocalDataToSupabase(userId: string): Promise<{ migratedCount: number }> {
  const client = requireSupabaseClient();
  await kairoDb.open();

  const [
    profile,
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
    kairoDb.userProfiles.get('default'),
    kairoDb.scheduleBlocks.toArray(),
    kairoDb.sleepLogs.toArray(),
    kairoDb.dailyHabitLogs.toArray(),
    kairoDb.workoutSplits.toArray(),
    kairoDb.exerciseLogs.toArray(),
    kairoDb.mealPlanSlots.toArray(),
    kairoDb.mealLogs.toArray(),
    kairoDb.wardrobeItems.toArray(),
    kairoDb.financeTxs.toArray(),
  ]);

  let migratedCount = 0;

  if (profile) {
    const { error } = await client
      .from('profiles')
      .upsert(profileToRow(userId, profile), { onConflict: 'user_id' });
    if (error) throw new Error(`Error migrando perfil: ${error.message}`);
    migratedCount += 1;
  }

  if (scheduleBlocks.length > 0) {
    const { error } = await client
      .from('schedule_blocks')
      .upsert(scheduleBlocks.map((b) => scheduleToRow(userId, b)), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando horario: ${error.message}`);
    migratedCount += scheduleBlocks.length;
  }

  if (sleepLogs.length > 0) {
    const { error } = await client
      .from('sleep_logs')
      .upsert(sleepLogs.map((s) => sleepToRow(userId, s)), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando sueño: ${error.message}`);
    migratedCount += sleepLogs.length;
  }

  if (dailyHabitLogs.length > 0) {
    const { error } = await client
      .from('habit_logs')
      .upsert(dailyHabitLogs.map((h) => habitToRow(userId, h)), { onConflict: 'user_id,fecha' });
    if (error) throw new Error(`Error migrando hábitos: ${error.message}`);
    migratedCount += dailyHabitLogs.length;
  }

  if (workoutSplits.length > 0) {
    const { error } = await client
      .from('workout_splits')
      .upsert(workoutSplits.map((w) => workoutSplitToRow(userId, w)), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando splits de gym: ${error.message}`);
    migratedCount += workoutSplits.length;
  }

  if (exerciseLogs.length > 0) {
    const { error } = await client
      .from('exercise_logs')
      .upsert(exerciseLogs.map((l) => exerciseLogToRow(userId, l)), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando historial de ejercicios: ${error.message}`);
    migratedCount += exerciseLogs.length;
  }

  if (mealPlanSlots.length > 0) {
    const { error } = await client
      .from('meal_plan_slots')
      .upsert(mealPlanSlots.map((s) => mealSlotToRow(userId, s)), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando plan de comidas: ${error.message}`);
    migratedCount += mealPlanSlots.length;
  }

  if (mealLogs.length > 0) {
    const mealRows = await Promise.all(
      mealLogs.map(async (m) => {
        let fotoPath = m.fotoPath ?? '';
        if (fotoPath && isDataImageUrl(fotoPath)) {
          fotoPath = await uploadDataImageToStorage({
            userId,
            folder: 'meals',
            itemId: m.id,
            dataUrl: fotoPath,
          });
        }
        return mealLogToRow(userId, m, fotoPath);
      })
    );
    const { error } = await client
      .from('meal_logs')
      .upsert(mealRows, { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando comidas: ${error.message}`);
    migratedCount += mealLogs.length;
  }

  if (wardrobeItems.length > 0) {
    const wardrobeRows = await Promise.all(
      wardrobeItems.map(async (item) => {
        let fotoPath = item.fotoPath ?? '';
        if (item.fotoBase64 && isDataImageUrl(item.fotoBase64)) {
          fotoPath = await uploadDataImageToStorage({
            userId,
            folder: 'wardrobe',
            itemId: item.id,
            dataUrl: item.fotoBase64,
          });
        }
        return wardrobeToRow(userId, item, fotoPath);
      })
    );
    const { error } = await client
      .from('wardrobe_items')
      .upsert(wardrobeRows, { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando armario: ${error.message}`);
    migratedCount += wardrobeItems.length;
  }

  if (financeTxs.length > 0) {
    const { error } = await client
      .from('finance_tx')
      .upsert(financeTxs.map((tx) => financeToRow(userId, tx)), { onConflict: 'user_id,id' });
    if (error) throw new Error(`Error migrando finanzas: ${error.message}`);
    migratedCount += financeTxs.length;
  }

  markMigratedForUser(userId);
  return { migratedCount };
}
