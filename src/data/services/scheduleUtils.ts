import type { MealPlanSlot, ScheduleBlock, WorkoutSplit } from '../models/types';
import { calcSleepDurationMinutes } from './dateUtils';

export const SLEEP_SYNC_ID_PREFIX = 'sleep-sync-';
export const NUTRITION_SYNC_ID_PREFIX = 'nutrition-sync-';
export const GYM_SYNC_ID_PREFIX = 'gym-sync-';
export const GROOMING_SYNC_ID_PREFIX = 'grooming-sync-';

export function getGroomingSyncBlockId(diaSemana: number, periodo: 'am' | 'pm'): string {
  return `${GROOMING_SYNC_ID_PREFIX}${diaSemana}-${periodo}`;
}

export function isGroomingSyncBlock(block: ScheduleBlock): boolean {
  return block.id.startsWith(GROOMING_SYNC_ID_PREFIX);
}

/**
 * Crea/actualiza bloques semanales idempotentes para la rutina de skincare/grooming AM y PM.
 */
export function buildWeeklyGroomingBlocks(params: {
  horaAM: string;
  horaPM: string;
  existingBlocks?: ScheduleBlock[];
}): ScheduleBlock[] {
  const existingMap = new Map((params.existingBlocks ?? []).map((b) => [b.id, b]));
  const result: ScheduleBlock[] = [];
  for (let diaSemana = 0; diaSemana < 7; diaSemana++) {
    const amId = getGroomingSyncBlockId(diaSemana, 'am');
    const pmId = getGroomingSyncBlockId(diaSemana, 'pm');
    result.push({
      id: amId,
      diaSemana,
      horaInicio: params.horaAM,
      duracionMin: existingMap.get(amId)?.duracionMin ?? 10,
      titulo: 'Rutina Grooming AM (skincare)',
      categoria: 'habito',
      source: 'manual',
      completed: existingMap.get(amId)?.completed ?? false,
    });
    result.push({
      id: pmId,
      diaSemana,
      horaInicio: params.horaPM,
      duracionMin: existingMap.get(pmId)?.duracionMin ?? 10,
      titulo: 'Rutina Grooming PM (skincare)',
      categoria: 'habito',
      source: 'manual',
      completed: existingMap.get(pmId)?.completed ?? false,
    });
  }
  return result;
}

export function getSleepSyncBlockId(diaSemana: number): string {
  return `${SLEEP_SYNC_ID_PREFIX}${diaSemana}`;
}

export function isSleepSyncBlock(block: ScheduleBlock): boolean {
  return block.id.startsWith(SLEEP_SYNC_ID_PREFIX);
}

export function getNutritionSyncBlockId(diaSemana: number, slotId: string): string {
  return `${NUTRITION_SYNC_ID_PREFIX}${diaSemana}-${slotId}`;
}

export function isNutritionSyncBlock(block: ScheduleBlock): boolean {
  return block.id.startsWith(NUTRITION_SYNC_ID_PREFIX);
}

export function getGymSyncBlockId(diaSemana: number, splitId: string): string {
  return `${GYM_SYNC_ID_PREFIX}${diaSemana}-${splitId}`;
}

export function isGymSyncBlock(block: ScheduleBlock): boolean {
  return block.id.startsWith(GYM_SYNC_ID_PREFIX);
}

export interface WorkoutScheduleSyncEntry {
  split: WorkoutSplit;
  diaSemana: number; // 0 = Lunes ... 6 = Domingo
  horaInicio?: string; // HH:mm
  duracionMin?: number;
}

/**
 * Construye bloques idempotentes (`gym-sync-{dia}-{splitId}`) para las sesiones
 * del agente Personal Trainer sin afectar bloques manuales, de comida ni de sueño.
 */
export function buildWeeklyGymBlocks(
  entries: WorkoutScheduleSyncEntry[],
  existingBlocks: ScheduleBlock[] = []
): ScheduleBlock[] {
  const existingMap = new Map(existingBlocks.map((b) => [b.id, b]));
  return entries.map(({ split, diaSemana, horaInicio = '17:30', duracionMin = 70 }) => {
    const id = getGymSyncBlockId(diaSemana, split.id);
    const prev = existingMap.get(id);
    return {
      id,
      diaSemana,
      horaInicio: prev?.horaInicio ?? horaInicio,
      duracionMin: prev?.duracionMin ?? duracionMin,
      titulo: split.nombre,
      categoria: 'gym',
      source: 'gym_agent',
      completed: prev?.completed ?? false,
    };
  });
}

/** Construye los 7 bloques de sueño sincronizados (L–D) a partir de la meta del perfil. */
export function buildWeeklySleepBlocks(
  horaDormirObj: string,
  horaDespertarObj: string,
  existingBlocks: ScheduleBlock[] = []
): ScheduleBlock[] {
  const duracionMin = calcSleepDurationMinutes(horaDormirObj, horaDespertarObj);
  const existingMap = new Map(existingBlocks.map((b) => [b.id, b]));

  return Array.from({ length: 7 }, (_, diaSemana) => {
    const id = getSleepSyncBlockId(diaSemana);
    const prev = existingMap.get(id);
    return {
      id,
      diaSemana,
      horaInicio: horaDormirObj,
      duracionMin,
      titulo: 'Sueño objetivo',
      categoria: 'sueno',
      source: 'sleep',
      completed: prev?.completed ?? false,
    };
  });
}

/**
 * Construye bloques semanales (L–D) idempotentes para cada comida del plan nutricional.
 * Usa `categoria: 'comida'` y `source: 'nutrition_agent'`, preservando `completed` si ya existían.
 */
export function buildWeeklyNutritionBlocks(
  slots: MealPlanSlot[],
  existingBlocks: ScheduleBlock[] = []
): ScheduleBlock[] {
  const existingMap = new Map(existingBlocks.map((b) => [b.id, b]));
  const result: ScheduleBlock[] = [];

  for (let diaSemana = 0; diaSemana < 7; diaSemana++) {
    for (const slot of slots) {
      const id = getNutritionSyncBlockId(diaSemana, slot.id);
      const prev = existingMap.get(id);
      result.push({
        id,
        diaSemana,
        horaInicio: slot.horaSugerida,
        duracionMin: prev?.duracionMin ?? 35,
        titulo: slot.nombre,
        categoria: 'comida',
        source: 'nutrition_agent',
        completed: prev?.completed ?? false,
      });
    }
  }

  return result;
}

export interface TimeSegment {
  start: number; // [0, 1440)
  end: number; // (start, 1440]
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return ((h * 60 + m) % 1440 + 1440) % 1440;
}

/** Convierte un bloque horario en segmentos dentro de un día (0–1440 min), soportando cruce de medianoche. */
export function getDaySegments(horaInicio: string, duracionMin: number): TimeSegment[] {
  const start = parseTimeToMinutes(horaInicio);
  const dur = Math.max(1, Math.min(1440, duracionMin));
  const rawEnd = start + dur;

  if (rawEnd <= 1440) {
    return [{ start, end: rawEnd }];
  }

  return [
    { start, end: 1440 },
    { start: 0, end: rawEnd - 1440 },
  ];
}

function segmentsOverlap(a: TimeSegment, b: TimeSegment): boolean {
  return a.start < b.end && b.start < a.end;
}

export interface ScheduleCandidate {
  id?: string;
  diaSemana: number;
  horaInicio: string;
  duracionMin: number;
}

export interface ScheduleCollision {
  block: ScheduleBlock;
  /** True si el solapamiento ocurre con el tramo post-medianoche del día anterior. */
  fromPreviousDay: boolean;
}

/**
 * Detecta colisiones horarias para un bloque candidato contra todos los bloques existentes,
 * contemplando bloques que cruzan la medianoche (ej. sueño 23:15–06:45).
 */
export function findScheduleCollisions(
  candidate: ScheduleCandidate,
  allBlocks: ScheduleBlock[]
): ScheduleCollision[] {
  const candidateSegments = getDaySegments(candidate.horaInicio, candidate.duracionMin);
  const prevDay = (candidate.diaSemana + 6) % 7;
  const nextDay = (candidate.diaSemana + 1) % 7;

  // Segmento del candidato que se desborda hacia la madrugada del día siguiente
  const startMin = parseTimeToMinutes(candidate.horaInicio);
  const durMin = Math.max(1, Math.min(1440, candidate.duracionMin));
  const overflowNextDay: TimeSegment | null =
    startMin + durMin > 1440 ? { start: 0, end: startMin + durMin - 1440 } : null;

  const collisions: ScheduleCollision[] = [];
  const seenIds = new Set<string>();

  for (const block of allBlocks) {
    if (candidate.id && block.id === candidate.id) continue;

    // 1. Bloque en el mismo día
    if (block.diaSemana === candidate.diaSemana) {
      const blockSegments = getDaySegments(block.horaInicio, block.duracionMin);
      const overlaps = candidateSegments.some((cs) =>
        blockSegments.some((bs) => segmentsOverlap(cs, bs))
      );
      if (overlaps && !seenIds.has(block.id)) {
        seenIds.add(block.id);
        collisions.push({ block, fromPreviousDay: false });
      }
      continue;
    }

    // 2. Bloque del día anterior que cruza medianoche hacia la madrugada de este día
    if (block.diaSemana === prevDay) {
      const bStart = parseTimeToMinutes(block.horaInicio);
      const bDur = Math.max(1, Math.min(1440, block.duracionMin));
      if (bStart + bDur > 1440) {
        const carrySegment: TimeSegment = { start: 0, end: bStart + bDur - 1440 };
        const overlaps = candidateSegments.some((cs) => segmentsOverlap(cs, carrySegment));
        if (overlaps && !seenIds.has(block.id)) {
          seenIds.add(block.id);
          collisions.push({ block, fromPreviousDay: true });
        }
      }
      continue;
    }

    // 3. El candidato cruza medianoche y choca con un bloque en la madrugada del día siguiente
    if (overflowNextDay && block.diaSemana === nextDay) {
      const blockSegments = getDaySegments(block.horaInicio, block.duracionMin);
      const overlaps = blockSegments.some((bs) => segmentsOverlap(overflowNextDay, bs));
      if (overlaps && !seenIds.has(block.id)) {
        seenIds.add(block.id);
        collisions.push({ block, fromPreviousDay: false });
      }
    }
  }

  return collisions.sort((a, b) => a.block.horaInicio.localeCompare(b.block.horaInicio));
}
