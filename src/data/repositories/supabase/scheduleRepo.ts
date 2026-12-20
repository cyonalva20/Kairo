import { getUserCacheDb } from '../../db/kairoDb';
import type { MealPlanSlot, ScheduleBlock, WorkoutSplit } from '../../models/types';
import {
  buildWeeklyGroomingBlocks,
  buildWeeklyGymBlocks,
  buildWeeklyNutritionBlocks,
  buildWeeklySleepBlocks,
  isGroomingSyncBlock,
  isGymSyncBlock,
  isNutritionSyncBlock,
} from '../../services/scheduleUtils';
import { isNetworkError, requireSupabaseClient } from '../../supabase/client';
import { markSyncError, markSyncOfflineCache, markSyncSuccess } from '../../supabase/syncStatus';
import type { ScheduleRepository } from '../contracts';
import { scheduleFromRow, scheduleToRow } from './mappers';

export class SupabaseScheduleRepository implements ScheduleRepository {
  constructor(private readonly getUserId: () => string) {}

  async listByDay(diaSemana: number): Promise<ScheduleBlock[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('schedule_blocks')
        .select('*')
        .eq('user_id', userId)
        .eq('dia_semana', diaSemana)
        .order('hora_inicio', { ascending: true });
      if (error) throw error;
      const items = (data ?? []).map(scheduleFromRow);
      if (items.length > 0) await cache.scheduleBlocks.bulkPut(items);
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        const cached = await cache.scheduleBlocks.where('diaSemana').equals(diaSemana).toArray();
        return cached.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
      }
      markSyncError(err);
      throw err;
    }
  }

  async listAll(): Promise<ScheduleBlock[]> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { data, error } = await client
        .from('schedule_blocks')
        .select('*')
        .eq('user_id', userId)
        .order('dia_semana', { ascending: true })
        .order('hora_inicio', { ascending: true });
      if (error) throw error;
      const items = (data ?? []).map(scheduleFromRow);
      await cache.transaction('rw', cache.scheduleBlocks, async () => {
        await cache.scheduleBlocks.clear();
        if (items.length > 0) await cache.scheduleBlocks.bulkPut(items);
      });
      markSyncSuccess();
      return items;
    } catch (err) {
      if (isNetworkError(err)) {
        markSyncOfflineCache(false);
        const cached = await cache.scheduleBlocks.toArray();
        return cached.sort((a, b) =>
          a.diaSemana !== b.diaSemana
            ? a.diaSemana - b.diaSemana
            : a.horaInicio.localeCompare(b.horaInicio)
        );
      }
      markSyncError(err);
      throw err;
    }
  }

  async upsert(block: ScheduleBlock): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('schedule_blocks')
        .upsert(scheduleToRow(userId, block), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.scheduleBlocks.put(block);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.scheduleBlocks.put(block);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async syncSleepBlocks(horaDormirObj: string, horaDespertarObj: string): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const existing = await this.listAll();
      const sleepBlocks = buildWeeklySleepBlocks(horaDormirObj, horaDespertarObj, existing);
      const client = requireSupabaseClient();
      const { error } = await client
        .from('schedule_blocks')
        .upsert(sleepBlocks.map((b) => scheduleToRow(userId, b)), { onConflict: 'user_id,id' });
      if (error) throw error;
      await cache.scheduleBlocks.bulkPut(sleepBlocks);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        const existing = await cache.scheduleBlocks.toArray();
        const sleepBlocks = buildWeeklySleepBlocks(horaDormirObj, horaDespertarObj, existing);
        await cache.scheduleBlocks.bulkPut(sleepBlocks);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async syncNutritionBlocks(slots: MealPlanSlot[]): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const existing = await this.listAll();
      const toRemove = existing
        .filter((b) => isNutritionSyncBlock(b) || b.source === 'nutrition_agent')
        .map((b) => b.id);
      const newBlocks = buildWeeklyNutritionBlocks(slots, existing);
      const client = requireSupabaseClient();

      if (toRemove.length > 0) {
        const { error: delErr } = await client
          .from('schedule_blocks')
          .delete()
          .eq('user_id', userId)
          .in('id', toRemove);
        if (delErr) throw delErr;
      }
      if (newBlocks.length > 0) {
        const { error } = await client
          .from('schedule_blocks')
          .upsert(newBlocks.map((b) => scheduleToRow(userId, b)), { onConflict: 'user_id,id' });
        if (error) throw error;
      }

      await cache.transaction('rw', cache.scheduleBlocks, async () => {
        if (toRemove.length > 0) await cache.scheduleBlocks.bulkDelete(toRemove);
        if (newBlocks.length > 0) await cache.scheduleBlocks.bulkPut(newBlocks);
      });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        const existing = await cache.scheduleBlocks.toArray();
        const toRemove = existing
          .filter((b) => isNutritionSyncBlock(b) || b.source === 'nutrition_agent')
          .map((b) => b.id);
        const newBlocks = buildWeeklyNutritionBlocks(slots, existing);
        await cache.transaction('rw', cache.scheduleBlocks, async () => {
          if (toRemove.length > 0) await cache.scheduleBlocks.bulkDelete(toRemove);
          if (newBlocks.length > 0) await cache.scheduleBlocks.bulkPut(newBlocks);
        });
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async syncWorkoutBlocks(
    entries: Array<{ split: WorkoutSplit; diaSemana: number; horaInicio?: string; duracionMin?: number }>
  ): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const existing = await this.listAll();
      const toRemove = existing
        .filter((b) => isGymSyncBlock(b) || b.source === 'gym_agent')
        .map((b) => b.id);
      const newBlocks = buildWeeklyGymBlocks(entries, existing);
      const client = requireSupabaseClient();

      if (toRemove.length > 0) {
        const { error: delErr } = await client
          .from('schedule_blocks')
          .delete()
          .eq('user_id', userId)
          .in('id', toRemove);
        if (delErr) throw delErr;
      }
      if (newBlocks.length > 0) {
        const { error } = await client
          .from('schedule_blocks')
          .upsert(newBlocks.map((b) => scheduleToRow(userId, b)), { onConflict: 'user_id,id' });
        if (error) throw error;
      }

      await cache.transaction('rw', cache.scheduleBlocks, async () => {
        if (toRemove.length > 0) await cache.scheduleBlocks.bulkDelete(toRemove);
        if (newBlocks.length > 0) await cache.scheduleBlocks.bulkPut(newBlocks);
      });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        const existing = await cache.scheduleBlocks.toArray();
        const toRemove = existing
          .filter((b) => isGymSyncBlock(b) || b.source === 'gym_agent')
          .map((b) => b.id);
        const newBlocks = buildWeeklyGymBlocks(entries, existing);
        await cache.transaction('rw', cache.scheduleBlocks, async () => {
          if (toRemove.length > 0) await cache.scheduleBlocks.bulkDelete(toRemove);
          if (newBlocks.length > 0) await cache.scheduleBlocks.bulkPut(newBlocks);
        });
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async syncGroomingBlocks(horaAM: string, horaPM: string): Promise<void> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    try {
      const existing = await this.listAll();
      const toRemove = existing.filter((b) => isGroomingSyncBlock(b)).map((b) => b.id);
      const newBlocks = buildWeeklyGroomingBlocks({ horaAM, horaPM, existingBlocks: existing });
      const client = requireSupabaseClient();

      if (toRemove.length > 0) {
        const { error: delErr } = await client
          .from('schedule_blocks')
          .delete()
          .eq('user_id', userId)
          .in('id', toRemove);
        if (delErr) throw delErr;
      }
      if (newBlocks.length > 0) {
        const { error } = await client
          .from('schedule_blocks')
          .upsert(newBlocks.map((b) => scheduleToRow(userId, b)), { onConflict: 'user_id,id' });
        if (error) throw error;
      }

      await cache.transaction('rw', cache.scheduleBlocks, async () => {
        if (toRemove.length > 0) await cache.scheduleBlocks.bulkDelete(toRemove);
        if (newBlocks.length > 0) await cache.scheduleBlocks.bulkPut(newBlocks);
      });
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        const existing = await cache.scheduleBlocks.toArray();
        const toRemove = existing.filter((b) => isGroomingSyncBlock(b)).map((b) => b.id);
        const newBlocks = buildWeeklyGroomingBlocks({ horaAM, horaPM, existingBlocks: existing });
        await cache.transaction('rw', cache.scheduleBlocks, async () => {
          if (toRemove.length > 0) await cache.scheduleBlocks.bulkDelete(toRemove);
          if (newBlocks.length > 0) await cache.scheduleBlocks.bulkPut(newBlocks);
        });
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }

  async toggleComplete(id: string): Promise<ScheduleBlock | null> {
    const userId = this.getUserId();
    const cache = getUserCacheDb(userId);
    const existing = await cache.scheduleBlocks.get(id);
    if (!existing) return null;
    const updated: ScheduleBlock = { ...existing, completed: !existing.completed };

    try {
      const client = requireSupabaseClient();
      const { error } = await client
        .from('schedule_blocks')
        .update({ completed: updated.completed })
        .eq('user_id', userId)
        .eq('id', id);
      if (error) throw error;
      await cache.scheduleBlocks.put(updated);
      markSyncSuccess();
      return updated;
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.scheduleBlocks.put(updated);
        markSyncOfflineCache(true);
        return updated;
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
        .from('schedule_blocks')
        .delete()
        .eq('user_id', userId)
        .eq('id', id);
      if (error) throw error;
      await cache.scheduleBlocks.delete(id);
      markSyncSuccess();
    } catch (err) {
      if (isNetworkError(err)) {
        await cache.scheduleBlocks.delete(id);
        markSyncOfflineCache(true);
        return;
      }
      markSyncError(err);
      throw err;
    }
  }
}
