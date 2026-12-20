import { getUserCacheDb } from '../../db/kairoDb';
import type { MealLog, MealPlanSlot } from '../../models/types';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { isDataImageUrl, uploadDataImageToStorage } from '../../supabase/storage';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { NutritionRepository } from '../contracts';
import {
  mealLogFromRow,
  mealLogToRow,
  mealSlotFromRow,
  mealSlotToRow,
} from './mappers';

export class SupabaseNutritionRepository implements NutritionRepository {
  constructor(private readonly getUserId: () => string) {}

  async listSlots(): Promise<MealPlanSlot[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('meal_plan_slots')
        .select('*')
        .eq('user_id', userId)
        .order('hora_sugerida', { ascending: true });
      if (error) throw error;
      const items = (data ?? []).map(mealSlotFromRow);
      await cache.transaction('rw', cache.mealPlanSlots, async () => {
        await cache.mealPlanSlots.clear();
        if (items.length > 0) await cache.mealPlanSlots.bulkPut(items);
      });
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.mealPlanSlots.orderBy('horaSugerida').toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async upsertSlot(slot: MealPlanSlot): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('meal_plan_slots')
        .upsert(mealSlotToRow(userId, slot), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.mealPlanSlots.put(slot);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.mealPlanSlots.put(slot);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async replaceSlots(slots: MealPlanSlot[]): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error: delErr } = await client
        .from('meal_plan_slots')
        .delete()
        .eq('user_id', userId);
      if (delErr) throw delErr;
      if (slots.length > 0) {
        const { error } = await client
          .from('meal_plan_slots')
          .upsert(slots.map((s) => mealSlotToRow(userId, s)), { onConflict: 'user_id,id' });
        if (error) throw error;
      }
      await cache.transaction('rw', cache.mealPlanSlots, async () => {
        await cache.mealPlanSlots.clear();
        if (slots.length > 0) await cache.mealPlanSlots.bulkPut(slots);
      });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.transaction('rw', cache.mealPlanSlots, async () => {
          await cache.mealPlanSlots.clear();
          if (slots.length > 0) await cache.mealPlanSlots.bulkPut(slots);
        });
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async listMealsByDate(fecha: string): Promise<MealLog[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('meal_logs')
        .select('*')
        .eq('user_id', userId)
        .eq('fecha', fecha);
      if (error) throw error;
      const items = (data ?? []).map(mealLogFromRow);
      if (items.length > 0) await cache.mealLogs.bulkPut(items);
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.mealLogs.where('fecha').equals(fecha).toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async addMeal(log: MealLog): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      let fotoPath = log.fotoPath ?? '';
      if (fotoPath && isDataImageUrl(fotoPath)) {
        fotoPath = await uploadDataImageToStorage({
          userId,
          folder: 'meals',
          itemId: log.id,
          dataUrl: fotoPath,
        });
      }
      const client = requireSupabaseClient();
      const { error } = await client
        .from('meal_logs')
        .upsert(mealLogToRow(userId, log, fotoPath), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.mealLogs.put({ ...log, fotoPath: fotoPath || log.fotoPath });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.mealLogs.put(log);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async removeMeal(id: string): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('meal_logs')
        .delete()
        .eq('user_id', userId)
        .eq('id', id);
      if (error) throw error;
      await cache.mealLogs.delete(id);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.mealLogs.delete(id);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }
}
