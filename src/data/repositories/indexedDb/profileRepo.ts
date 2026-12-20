import { kairoDb } from '../../db/kairoDb';
import type { UserProfile, UserProfileRecord } from '../../models/types';
import type { UserProfileRepository } from '../contracts';

export class IndexedDbProfileRepository implements UserProfileRepository {
  async get(): Promise<UserProfileRecord | null> {
    return (await kairoDb.userProfiles.get('default')) ?? null;
  }

  async update(
    patch: Partial<UserProfile> & { nombre?: string; fechaInicioCiclo?: string }
  ): Promise<UserProfileRecord> {
    const existing = await this.get();
    if (!existing) {
      throw new Error('UserProfile no inicializado en Kairo.');
    }
    const updated: UserProfileRecord = {
      ...existing,
      ...patch,
      id: 'default',
      updatedAt: new Date().toISOString(),
    };
    await kairoDb.userProfiles.put(updated);
    return updated;
  }
}
