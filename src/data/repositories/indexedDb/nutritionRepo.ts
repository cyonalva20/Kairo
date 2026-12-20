import { kairoDb } from '../../db/kairoDb';
import type { MealLog, MealPlanSlot } from '../../models/types';
import type { NutritionRepository } from '../contracts';

export class IndexedDbNutritionRepository implements NutritionRepository {
  async listSlots(): Promise<MealPlanSlot[]> {
    return await kairoDb.mealPlanSlots.orderBy('horaSugerida').toArray();
  }

  async upsertSlot(slot: MealPlanSlot): Promise<void> {
    await kairoDb.mealPlanSlots.put(slot);
  }

  async replaceSlots(slots: MealPlanSlot[]): Promise<void> {
    await kairoDb.transaction('rw', kairoDb.mealPlanSlots, async () => {
      await kairoDb.mealPlanSlots.clear();
      if (slots.length > 0) {
        await kairoDb.mealPlanSlots.bulkPut(slots);
      }
    });
  }

  async listMealsByDate(fecha: string): Promise<MealLog[]> {
    return await kairoDb.mealLogs.where('fecha').equals(fecha).toArray();
  }

  async addMeal(log: MealLog): Promise<void> {
    await kairoDb.mealLogs.put(log);
  }

  async removeMeal(id: string): Promise<void> {
    await kairoDb.mealLogs.delete(id);
  }
}
