import { kairoDb } from '../../db/kairoDb';
import type { WardrobeItem } from '../../models/types';
import type { WardrobeRepository } from '../contracts';

export class IndexedDbWardrobeRepository implements WardrobeRepository {
  async listAll(): Promise<WardrobeItem[]> {
    return await kairoDb.wardrobeItems.orderBy('fechaGuardado').reverse().toArray();
  }

  async upsert(item: WardrobeItem): Promise<void> {
    await kairoDb.wardrobeItems.put(item);
  }

  async remove(id: string): Promise<void> {
    await kairoDb.wardrobeItems.delete(id);
  }
}
