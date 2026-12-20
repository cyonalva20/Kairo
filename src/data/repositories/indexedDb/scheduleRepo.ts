import { kairoDb } from '../../db/kairoDb';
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
import type { ScheduleRepository } from '../contracts';

export class IndexedDbScheduleRepository implements ScheduleRepository {
  async listByDay(diaSemana: number): Promise<ScheduleBlock[]> {
    const items = await kairoDb.scheduleBlocks.where('diaSemana').equals(diaSemana).toArray();
    return items.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  }

  async listAll(): Promise<ScheduleBlock[]> {
    const items = await kairoDb.scheduleBlocks.toArray();
    return items.sort((a, b) =>
      a.diaSemana !== b.diaSemana
        ? a.diaSemana - b.diaSemana
        : a.horaInicio.localeCompare(b.horaInicio)
    );
  }

  async upsert(block: ScheduleBlock): Promise<void> {
    await kairoDb.scheduleBlocks.put(block);
  }

  async syncSleepBlocks(horaDormirObj: string, horaDespertarObj: string): Promise<void> {
    await kairoDb.transaction('rw', kairoDb.scheduleBlocks, async () => {
      const existing = await kairoDb.scheduleBlocks.toArray();
      const sleepBlocks = buildWeeklySleepBlocks(horaDormirObj, horaDespertarObj, existing);
      await kairoDb.scheduleBlocks.bulkPut(sleepBlocks);
    });
  }

  async syncNutritionBlocks(slots: MealPlanSlot[]): Promise<void> {
    await kairoDb.transaction('rw', kairoDb.scheduleBlocks, async () => {
      const existing = await kairoDb.scheduleBlocks.toArray();
      const nutritionIdsToRemove = existing
        .filter((b) => isNutritionSyncBlock(b) || b.source === 'nutrition_agent')
        .map((b) => b.id);

      const newBlocks = buildWeeklyNutritionBlocks(slots, existing);
      if (nutritionIdsToRemove.length > 0) {
        await kairoDb.scheduleBlocks.bulkDelete(nutritionIdsToRemove);
      }
      if (newBlocks.length > 0) {
        await kairoDb.scheduleBlocks.bulkPut(newBlocks);
      }
    });
  }

  async syncWorkoutBlocks(
    entries: Array<{ split: WorkoutSplit; diaSemana: number; horaInicio?: string; duracionMin?: number }>
  ): Promise<void> {
    await kairoDb.transaction('rw', kairoDb.scheduleBlocks, async () => {
      const existing = await kairoDb.scheduleBlocks.toArray();
      const gymIdsToRemove = existing
        .filter((b) => isGymSyncBlock(b) || b.source === 'gym_agent')
        .map((b) => b.id);

      const newBlocks = buildWeeklyGymBlocks(entries, existing);
      if (gymIdsToRemove.length > 0) {
        await kairoDb.scheduleBlocks.bulkDelete(gymIdsToRemove);
      }
      if (newBlocks.length > 0) {
        await kairoDb.scheduleBlocks.bulkPut(newBlocks);
      }
    });
  }

  async syncGroomingBlocks(horaAM: string, horaPM: string): Promise<void> {
    await kairoDb.transaction('rw', kairoDb.scheduleBlocks, async () => {
      const existing = await kairoDb.scheduleBlocks.toArray();
      const toRemove = existing.filter((b) => isGroomingSyncBlock(b)).map((b) => b.id);
      const newBlocks = buildWeeklyGroomingBlocks({ horaAM, horaPM, existingBlocks: existing });
      if (toRemove.length > 0) {
        await kairoDb.scheduleBlocks.bulkDelete(toRemove);
      }
      await kairoDb.scheduleBlocks.bulkPut(newBlocks);
    });
  }

  async toggleComplete(id: string): Promise<ScheduleBlock | null> {
    const existing = await kairoDb.scheduleBlocks.get(id);
    if (!existing) return null;
    const updated = { ...existing, completed: !existing.completed };
    await kairoDb.scheduleBlocks.put(updated);
    return updated;
  }

  async remove(id: string): Promise<void> {
    await kairoDb.scheduleBlocks.delete(id);
  }
}
