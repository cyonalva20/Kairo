import { kairoDb } from '../../db/kairoDb';
import type { SleepLog } from '../../models/types';
import type { SleepRepository } from '../contracts';

export class IndexedDbSleepRepository implements SleepRepository {
  async listRecent(limit = 14): Promise<SleepLog[]> {
    const items = await kairoDb.sleepLogs.orderBy('fecha').reverse().limit(limit).toArray();
    return items;
  }

  async getByDate(fecha: string): Promise<SleepLog | null> {
    return (await kairoDb.sleepLogs.where('fecha').equals(fecha).first()) ?? null;
  }

  async upsert(log: SleepLog): Promise<void> {
    await kairoDb.sleepLogs.put(log);
  }

  async remove(id: string): Promise<void> {
    await kairoDb.sleepLogs.delete(id);
  }
}
