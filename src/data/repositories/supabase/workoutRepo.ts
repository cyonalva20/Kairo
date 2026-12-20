import { getUserCacheDb } from '../../db/kairoDb';
import type { ExerciseLog, WorkoutSplit } from '../../models/types';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { WorkoutRepository } from '../contracts';
import {
  exerciseLogFromRow,
  exerciseLogToRow,
  workoutSplitFromRow,
  workoutSplitToRow,
} from './mappers';

export class SupabaseWorkoutRepository implements WorkoutRepository {
  constructor(private readonly getUserId: () => string) {}

  async listSplits(): Promise<WorkoutSplit[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('workout_splits')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      const items = (data ?? []).map(workoutSplitFromRow);
      await cache.transaction('rw', cache.workoutSplits, async () => {
        await cache.workoutSplits.clear();
        if (items.length > 0) await cache.workoutSplits.bulkPut(items);
      });
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.workoutSplits.toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async upsertSplit(split: WorkoutSplit): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('workout_splits')
        .upsert(workoutSplitToRow(userId, split), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.workoutSplits.put(split);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.workoutSplits.put(split);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async replaceSplits(splits: WorkoutSplit[]): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error: delErr } = await client.from('workout_splits').delete().eq('user_id', userId);
      if (delErr) throw delErr;
      if (splits.length > 0) {
        const { error } = await client
          .from('workout_splits')
          .upsert(splits.map((s) => workoutSplitToRow(userId, s)), { onConflict: 'user_id,id' });
        if (error) throw error;
      }
      await cache.transaction('rw', cache.workoutSplits, async () => {
        await cache.workoutSplits.clear();
        if (splits.length > 0) await cache.workoutSplits.bulkPut(splits);
      });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.transaction('rw', cache.workoutSplits, async () => {
          await cache.workoutSplits.clear();
          if (splits.length > 0) await cache.workoutSplits.bulkPut(splits);
        });
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async removeSplit(id: string): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('workout_splits')
        .delete()
        .eq('user_id', userId)
        .eq('id', id);
      if (error) throw error;
      await cache.workoutSplits.delete(id);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.workoutSplits.delete(id);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async listLogsByExercise(ejercicioId: string, limit = 10): Promise<ExerciseLog[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('exercise_logs')
        .select('*')
        .eq('user_id', userId)
        .eq('ejercicio_id', ejercicioId)
        .order('fecha', { ascending: false })
        .limit(limit);
      if (error) throw error;
      markSyncSuccess();
      return (data ?? []).map(exerciseLogFromRow);
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        const items = await cache.exerciseLogs.where('ejercicioId').equals(ejercicioId).toArray();
        return items.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, limit);
      }
      markSyncError(err);
      throw err;
    }
  }

  async listLogsByDate(fecha: string): Promise<ExerciseLog[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('exercise_logs')
        .select('*')
        .eq('user_id', userId)
        .eq('fecha', fecha);
      if (error) throw error;
      const items = (data ?? []).map(exerciseLogFromRow);
      if (items.length > 0) await cache.exerciseLogs.bulkPut(items);
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.exerciseLogs.where('fecha').equals(fecha).toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async listAllLogs(limit = 60): Promise<ExerciseLog[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('exercise_logs')
        .select('*')
        .eq('user_id', userId)
        .order('fecha', { ascending: false })
        .limit(limit);
      if (error) throw error;
      const items = (data ?? []).map(exerciseLogFromRow);
      if (items.length > 0) await cache.exerciseLogs.bulkPut(items);
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        return await cache.exerciseLogs.orderBy('fecha').reverse().limit(limit).toArray();
      }
      markSyncError(err);
      throw err;
    }
  }

  async logExercise(log: ExerciseLog): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('exercise_logs')
        .upsert(exerciseLogToRow(userId, log), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.exerciseLogs.put(log);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.exerciseLogs.put(log);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async updateLastWeight(splitId: string, ejercicioId: string, peso: number): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    const split = await cache.workoutSplits.get(splitId);
    if (!split) return;
    const updated: WorkoutSplit = {
      ...split,
      ejercicios: split.ejercicios.map((ex) =>
        ex.id === ejercicioId ? { ...ex, ultimoPeso: peso } : ex
      ),
    };
    await this.upsertSplit(updated);
  }
}
