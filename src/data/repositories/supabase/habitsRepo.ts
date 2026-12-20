import { getUserCacheDb } from '../../db/kairoDb';
import type { DailyHabitLog } from '../../models/types';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { HabitsRepository } from '../contracts';
import { habitFromRow, habitToRow } from './mappers';

function buildEmptyHabitLog(fecha: string): DailyHabitLog {
  return {
    fecha,
    skincareAM: false,
    skincarePM: false,
    aguaMl: 0,
    aguaMetaMl: 3000,
    pasos: 0,
    pasosMeta: 10000,
    cardioMin: 0,
    notas: '',
  };
}

export class SupabaseHabitsRepository implements HabitsRepository {
  constructor(private readonly getUserId: () => string) {}

  async getOrCreate(fecha: string): Promise<DailyHabitLog> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('habit_logs')
        .select('*')
        .eq('user_id', userId)
        .eq('fecha', fecha)
        .maybeSingle();
      if (error) throw error;

      if (data) {
        const mapped = habitFromRow(data);
        await cache.dailyHabitLogs.put(mapped);
        markSyncSuccess();
        return mapped;
      }

      const fresh = buildEmptyHabitLog(fecha);
      const { error: upErr } = await client
        .from('habit_logs')
        .upsert(habitToRow(userId, fresh), { onConflict: 'user_id,fecha' });
      if (upErr) throw upErr;
      await cache.dailyHabitLogs.put(fresh);
      markSyncSuccess();
      return fresh;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        const existing = await cache.dailyHabitLogs.get(fecha);
        if (existing) return existing;
        const fresh = buildEmptyHabitLog(fecha);
        await cache.dailyHabitLogs.put(fresh);
        return fresh;
      }
      markSyncError(err);
      throw err;
    }
  }

  async upsert(log: DailyHabitLog): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('habit_logs')
        .upsert(habitToRow(userId, log), { onConflict: 'user_id,fecha' });
      if (error) throw error;
      await cache.dailyHabitLogs.put(log);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.dailyHabitLogs.put(log);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async listRecent(limit = 14): Promise<DailyHabitLog[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('habit_logs')
        .select('*')
        .eq('user_id', userId)
        .order('fecha', { ascending: false })
        .limit(limit);
      if (error) throw error;
      const items = (data ?? []).map(habitFromRow);
      if (items.length > 0) await cache.dailyHabitLogs.bulkPut(items);
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.dailyHabitLogs.orderBy('fecha').reverse().limit(limit).toArray();
      }
      markSyncError(err);
      throw err;
    }
  }
}
