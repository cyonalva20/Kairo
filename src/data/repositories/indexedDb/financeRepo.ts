import { kairoDb } from '../../db/kairoDb';
import type { FinanceTx } from '../../models/types';
import type { FinanceRepository } from '../contracts';

export class IndexedDbFinanceRepository implements FinanceRepository {
  async listAll(): Promise<FinanceTx[]> {
    return await kairoDb.financeTxs.orderBy('fecha').reverse().toArray();
  }

  async listByMonth(yearMonth: string): Promise<FinanceTx[]> {
    const all = await this.listAll();
    return all.filter((tx) => tx.fecha.startsWith(yearMonth));
  }

  async add(tx: FinanceTx): Promise<void> {
    await kairoDb.financeTxs.put(tx);
  }

  async remove(id: string): Promise<void> {
    await kairoDb.financeTxs.delete(id);
  }
}
