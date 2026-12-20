import { getUserCacheDb } from '../../db/kairoDb';
import type { UserProfile, UserProfileRecord } from '../../models/types';
import { getTodayIso } from '../../services/dateUtils';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { UserProfileRepository } from '../contracts';
import { profileFromRow, profileToRow } from './mappers';

function buildDefaultCloudProfile(): UserProfileRecord {
  return {
    id: 'default',
    nombre: 'Atleta',
    fechaInicioCiclo: getTodayIso(),
    peso: 75,
    estatura: 175,
    edad: 25,
    objetivo: 'Recomposición corporal y disciplina diaria',
    estiloModa: 'Minimalismo urbano monocromático',
    paletaColores: ['#09090B', '#FAFAFA', '#52525B', '#1E293B', '#A8A29E'],
    metaSuenoHoras: 7.5,
    horaDormirObj: '23:15',
    horaDespertarObj: '06:45',
    kcalMeta: 2400,
    protMeta: 160,
    carbMeta: 240,
    grasaMeta: 75,
    presupuestoMensual: 1200,
    updatedAt: new Date().toISOString(),
  };
}

export class SupabaseProfileRepository implements UserProfileRepository {
  constructor(private readonly getUserId: () => string) {}

  async get(): Promise<UserProfileRecord | null> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        // Cuenta nueva sin filas en Postgres: crea solo su perfil base en la nube (sin datos demo)
        const fresh = buildDefaultCloudProfile();
        const { data: created, error: insertError } = await client
          .from('profiles')
          .upsert(profileToRow(userId, fresh), { onConflict: 'user_id' })
          .select('*')
          .single();
        if (insertError) throw insertError;
        const mapped = profileFromRow(created);
        await cache.userProfiles.put(mapped);
        markSyncSuccess();
        return mapped;
      }

      const mapped = profileFromRow(data);
      await cache.userProfiles.put(mapped);
      markSyncSuccess();
      return mapped;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return (await cache.userProfiles.get('default')) ?? null;
      }
      markSyncError(err);
      throw err;
    }
  }

  async update(
    patch: Partial<UserProfile> & { nombre?: string; fechaInicioCiclo?: string }
  ): Promise<UserProfileRecord> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    const current = (await cache.userProfiles.get('default')) ?? buildDefaultCloudProfile();
    const candidate: UserProfileRecord = {
      ...current,
      ...patch,
      id: 'default',
      updatedAt: new Date().toISOString(),
    };

    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('profiles')
        .upsert(profileToRow(userId, candidate), { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) throw error;
      const mapped = profileFromRow(data);
      await cache.userProfiles.put(mapped);
      markSyncSuccess();
      return mapped;
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.userProfiles.put(candidate);
        markSyncOfflineCache(true);
        return candidate;
      }
      markSyncError(err);
      throw err;
    }
  }
}
