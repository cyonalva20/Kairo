import { kairoDb } from '../../db/kairoDb';
import type { DailyHabitLog } from '../../models/types';
import type { HabitsRepository } from '../contracts';

export class IndexedDbHabitsRepository implements HabitsRepository {
  async getOrCreate(fecha: string): Promise<DailyHabitLog> {
    const existing = await kairoDb.dailyHabitLogs.get(fecha);
    if (existing) return existing;

    const fresh: DailyHabitLog = {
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
    await kairoDb.dailyHabitLogs.put(fresh);
    return fresh;
  }

  async upsert(log: DailyHabitLog): Promise<void> {
    await kairoDb.dailyHabitLogs.put(log);
  }

  async listRecent(limit = 14): Promise<DailyHabitLog[]> {
    return await kairoDb.dailyHabitLogs.orderBy('fecha').reverse().limit(limit).toArray();
  }
}
