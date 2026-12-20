import { getUserCacheDb } from '../../db/kairoDb';
import type { SleepLog } from '../../models/types';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { SleepRepository } from '../contracts';
import { sleepFromRow, sleepToRow } from './mappers';

export class SupabaseSleepRepository implements SleepRepository {
  constructor(private readonly getUserId: () => string) {}

  async listRecent(limit = 14): Promise<SleepLog[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('sleep_logs')
        .select('*')
        .eq('user_id', userId)
        .order('fecha', { ascending: false })
        .limit(limit);
      if (error) throw error;
      const items = (data ?? []).map(sleepFromRow);
      if (items.length > 0) await cache.sleepLogs.bulkPut(items);
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.sleepLogs.orderBy('fecha').reverse().limit(limit).toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async getByDate(fecha: string): Promise<SleepLog | null> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('sleep_logs')
        .select('*')
        .eq('user_id', userId)
        .eq('fecha', fecha)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const item = sleepFromRow(data);
      await cache.sleepLogs.put(item);
      markSyncSuccess();
      return item;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return (await cache.sleepLogs.where('fecha').equals(fecha).first()) ?? null;
      }
      markSyncError(err);
      throw err;
    }
  }

  async upsert(log: SleepLog): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('sleep_logs')
        .upsert(sleepToRow(userId, log), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.sleepLogs.put(log);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.sleepLogs.put(log);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async remove(id: string): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('sleep_logs')
        .delete()
        .eq('user_id', userId)
        .eq('id', id);
      if (error) throw error;
      await cache.sleepLogs.delete(id);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.sleepLogs.delete(id);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }
}
