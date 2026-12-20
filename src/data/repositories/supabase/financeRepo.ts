import { getUserCacheDb } from '../../db/kairoDb';
import type { FinanceTx } from '../../models/types';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { FinanceRepository } from '../contracts';
import { financeFromRow, financeToRow } from './mappers';

export class SupabaseFinanceRepository implements FinanceRepository {
  constructor(private readonly getUserId: () => string) {}

  async listAll(): Promise<FinanceTx[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('finance_tx')
        .select('*')
        .eq('user_id', userId)
        .order('fecha', { ascending: false });
      if (error) throw error;
      const items = (data ?? []).map(financeFromRow);
      await cache.transaction('rw', cache.financeTxs, async () => {
        await cache.financeTxs.clear();
        if (items.length > 0) await cache.financeTxs.bulkPut(items);
      });
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.financeTxs.orderBy('fecha').reverse().toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async listByMonth(yearMonth: string): Promise<FinanceTx[]> {
    const all = await this.listAll();
    return all.filter((tx) => tx.fecha.startsWith(yearMonth));
  }

  async add(tx: FinanceTx): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('finance_tx')
        .upsert(financeToRow(userId, tx), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.financeTxs.put(tx);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.financeTxs.put(tx);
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
        .from('finance_tx')
        .delete()
        .eq('user_id', userId)
        .eq('id', id);
      if (error) throw error;
      await cache.financeTxs.delete(id);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.financeTxs.delete(id);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }
}
