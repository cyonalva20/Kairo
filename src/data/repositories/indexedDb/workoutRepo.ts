import { kairoDb } from '../../db/kairoDb';
import type { ExerciseLog, WorkoutSplit } from '../../models/types';
import type { WorkoutRepository } from '../contracts';

export class IndexedDbWorkoutRepository implements WorkoutRepository {
  async listSplits(): Promise<WorkoutSplit[]> {
    return await kairoDb.workoutSplits.toArray();
  }

  async upsertSplit(split: WorkoutSplit): Promise<void> {
    await kairoDb.workoutSplits.put(split);
  }

  async replaceSplits(splits: WorkoutSplit[]): Promise<void> {
    await kairoDb.transaction('rw', kairoDb.workoutSplits, async () => {
      await kairoDb.workoutSplits.clear();
      if (splits.length > 0) {
        await kairoDb.workoutSplits.bulkPut(splits);
      }
    });
  }

  async removeSplit(id: string): Promise<void> {
    await kairoDb.workoutSplits.delete(id);
  }

  async listLogsByExercise(ejercicioId: string, limit = 10): Promise<ExerciseLog[]> {
    const items = await kairoDb.exerciseLogs
      .where('ejercicioId')
      .equals(ejercicioId)
      .toArray();
    return items.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, limit);
  }

  async listLogsByDate(fecha: string): Promise<ExerciseLog[]> {
    return await kairoDb.exerciseLogs.where('fecha').equals(fecha).toArray();
  }

  async listAllLogs(limit = 60): Promise<ExerciseLog[]> {
    const items = await kairoDb.exerciseLogs.orderBy('fecha').reverse().limit(limit).toArray();
    return items;
  }

  async logExercise(log: ExerciseLog): Promise<void> {
    await kairoDb.exerciseLogs.put(log);
  }

  async updateLastWeight(splitId: string, ejercicioId: string, peso: number): Promise<void> {
    const split = await kairoDb.workoutSplits.get(splitId);
    if (!split) return;
    const updated: WorkoutSplit = {
      ...split,
      ejercicios: split.ejercicios.map((ex) =>
        ex.id === ejercicioId ? { ...ex, ultimoPeso: peso } : ex
      ),
    };
    await kairoDb.workoutSplits.put(updated);
  }
}
