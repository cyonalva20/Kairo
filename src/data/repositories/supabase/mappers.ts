import type {
  DailyHabitLog,
  ExerciseLog,
  ExerciseSet,
  FinanceTx,
  MealLog,
  MealPlanSlot,
  ScheduleBlock,
  SleepLog,
  UserProfileRecord,
  WardrobeItem,
  WorkoutExercise,
  WorkoutSplit,
} from '../../models/types';

// Conversiones limpias camelCase (dominio Kairo) <-> snake_case (Postgres/Supabase)

export function profileFromRow(row: Record<string, unknown>): UserProfileRecord {
  return {
    id: 'default',
    nombre: String(row.nombre ?? 'Atleta'),
    fechaInicioCiclo: String(row.fecha_inicio_ciclo ?? new Date().toISOString().slice(0, 10)),
    peso: Number(row.peso ?? 75),
    estatura: Number(row.estatura ?? 175),
    edad: Number(row.edad ?? 25),
    objetivo: String(row.objetivo ?? 'Recomposición corporal y disciplina diaria'),
    estiloModa: String(row.estilo_moda ?? 'Minimalismo urbano monocromático'),
    paletaColores: Array.isArray(row.paleta_colores)
      ? row.paleta_colores.map(String)
      : ['#09090B', '#FAFAFA', '#52525B', '#1E293B', '#A8A29E'],
    metaSuenoHoras: Number(row.meta_sueno_horas ?? 7.5),
    horaDormirObj: String(row.hora_dormir_obj ?? '23:15'),
    horaDespertarObj: String(row.hora_despertar_obj ?? '06:45'),
    kcalMeta: Number(row.kcal_meta ?? 2400),
    protMeta: Number(row.prot_meta ?? 160),
    carbMeta: Number(row.carb_meta ?? 240),
    grasaMeta: Number(row.grasa_meta ?? 75),
    presupuestoMensual: Number(row.presupuesto_mensual ?? 1200),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function profileToRow(userId: string, profile: UserProfileRecord) {
  return {
    user_id: userId,
    nombre: profile.nombre ?? 'Atleta',
    fecha_inicio_ciclo: profile.fechaInicioCiclo,
    peso: profile.peso,
    estatura: profile.estatura,
    edad: profile.edad,
    objetivo: profile.objetivo,
    estilo_moda: profile.estiloModa,
    paleta_colores: profile.paletaColores,
    meta_sueno_horas: profile.metaSuenoHoras,
    hora_dormir_obj: profile.horaDormirObj,
    hora_despertar_obj: profile.horaDespertarObj,
    kcal_meta: profile.kcalMeta,
    prot_meta: profile.protMeta,
    carb_meta: profile.carbMeta,
    grasa_meta: profile.grasaMeta,
    presupuesto_mensual: profile.presupuestoMensual,
  };
}

export function scheduleFromRow(row: Record<string, unknown>): ScheduleBlock {
  return {
    id: String(row.id),
    diaSemana: Number(row.dia_semana ?? 0),
    horaInicio: String(row.hora_inicio ?? '08:00'),
    duracionMin: Number(row.duracion_min ?? 30),
    titulo: String(row.titulo ?? ''),
    categoria: row.categoria as ScheduleBlock['categoria'],
    source: row.source as ScheduleBlock['source'],
    completed: Boolean(row.completed),
  };
}

export function scheduleToRow(userId: string, block: ScheduleBlock) {
  return {
    user_id: userId,
    id: block.id,
    dia_semana: block.diaSemana,
    hora_inicio: block.horaInicio,
    duracion_min: block.duracionMin,
    titulo: block.titulo,
    categoria: block.categoria,
    source: block.source,
    completed: block.completed,
  };
}

export function sleepFromRow(row: Record<string, unknown>): SleepLog {
  const q = Number(row.calidad ?? 3);
  return {
    id: String(row.id),
    fecha: String(row.fecha),
    horaDormir: String(row.hora_dormir),
    horaDespertar: String(row.hora_despertar),
    calidad: Math.max(1, Math.min(5, Math.round(q))) as 1 | 2 | 3 | 4 | 5,
    notas: String(row.notas ?? ''),
  };
}

export function sleepToRow(userId: string, log: SleepLog) {
  return {
    user_id: userId,
    id: log.id,
    fecha: log.fecha,
    hora_dormir: log.horaDormir,
    hora_despertar: log.horaDespertar,
    calidad: log.calidad,
    notas: log.notas,
  };
}

export function habitFromRow(row: Record<string, unknown>): DailyHabitLog {
  return {
    fecha: String(row.fecha),
    skincareAM: Boolean(row.skincare_am),
    skincarePM: Boolean(row.skincare_pm),
    aguaMl: Number(row.agua_ml ?? 0),
    aguaMetaMl: Number(row.agua_meta_ml ?? 3000),
    pasos: Number(row.pasos ?? 0),
    pasosMeta: Number(row.pasos_meta ?? 10000),
    cardioMin: Number(row.cardio_min ?? 0),
    notas: String(row.notas ?? ''),
  };
}

export function habitToRow(userId: string, log: DailyHabitLog) {
  return {
    user_id: userId,
    fecha: log.fecha,
    skincare_am: log.skincareAM,
    skincare_pm: log.skincarePM,
    agua_ml: log.aguaMl,
    agua_meta_ml: log.aguaMetaMl,
    pasos: log.pasos,
    pasos_meta: log.pasosMeta,
    cardio_min: log.cardioMin,
    notas: log.notas,
  };
}

export function workoutSplitFromRow(row: Record<string, unknown>): WorkoutSplit {
  return {
    id: String(row.id),
    nombre: String(row.nombre),
    diaSugerido: String(row.dia_sugerido),
    ejercicios: Array.isArray(row.ejercicios) ? (row.ejercicios as WorkoutExercise[]) : [],
  };
}

export function workoutSplitToRow(userId: string, split: WorkoutSplit) {
  return {
    user_id: userId,
    id: split.id,
    nombre: split.nombre,
    dia_sugerido: split.diaSugerido,
    ejercicios: split.ejercicios,
  };
}

export function exerciseLogFromRow(row: Record<string, unknown>): ExerciseLog {
  return {
    id: String(row.id),
    fecha: String(row.fecha),
    ejercicioId: String(row.ejercicio_id),
    sets: Array.isArray(row.sets) ? (row.sets as ExerciseSet[]) : [],
  };
}

export function exerciseLogToRow(userId: string, log: ExerciseLog) {
  return {
    user_id: userId,
    id: log.id,
    fecha: log.fecha,
    ejercicio_id: log.ejercicioId,
    sets: log.sets,
  };
}

export function mealSlotFromRow(row: Record<string, unknown>): MealPlanSlot {
  return {
    id: String(row.id),
    nombre: String(row.nombre),
    horaSugerida: String(row.hora_sugerida),
    kcalObj: Number(row.kcal_obj ?? 0),
    protObj: Number(row.prot_obj ?? 0),
    carbObj: Number(row.carb_obj ?? 0),
    grasaObj: Number(row.grasa_obj ?? 0),
  };
}

export function mealSlotToRow(userId: string, slot: MealPlanSlot) {
  return {
    user_id: userId,
    id: slot.id,
    nombre: slot.nombre,
    hora_sugerida: slot.horaSugerida,
    kcal_obj: slot.kcalObj,
    prot_obj: slot.protObj,
    carb_obj: slot.carbObj,
    grasa_obj: slot.grasaObj,
  };
}

export function mealLogFromRow(row: Record<string, unknown>): MealLog {
  const fotoPath = String(row.foto_path ?? '');
  return {
    id: String(row.id),
    fecha: String(row.fecha),
    slotId: String(row.slot_id),
    descripcion: String(row.descripcion),
    gramos: Number(row.gramos ?? 0),
    kcal: Number(row.kcal ?? 0),
    prot: Number(row.prot ?? 0),
    carb: Number(row.carb ?? 0),
    grasa: Number(row.grasa ?? 0),
    origen: row.origen as MealLog['origen'],
    fotoPath: fotoPath || undefined,
  };
}

export function mealLogToRow(userId: string, log: MealLog, fotoPath = '') {
  return {
    user_id: userId,
    id: log.id,
    fecha: log.fecha,
    slot_id: log.slotId,
    descripcion: log.descripcion,
    gramos: log.gramos,
    kcal: log.kcal,
    prot: log.prot,
    carb: log.carb,
    grasa: log.grasa,
    origen: log.origen,
    foto_path: fotoPath || log.fotoPath || '',
  };
}

export function wardrobeFromRow(row: Record<string, unknown>, signedUrl = ''): WardrobeItem {
  const fotoPath = String(row.foto_path ?? '');
  return {
    id: String(row.id),
    nombre: String(row.nombre),
    tipo: String(row.tipo),
    color: String(row.color),
    corte: String(row.corte),
    ocasion: String(row.ocasion),
    notasEstilo: String(row.notas_estilo ?? ''),
    fotoBase64: signedUrl,
    fotoPath: fotoPath || undefined,
    fechaGuardado: String(row.fecha_guardado),
  };
}

export function wardrobeToRow(userId: string, item: WardrobeItem, fotoPath = '') {
  return {
    user_id: userId,
    id: item.id,
    nombre: item.nombre,
    tipo: item.tipo,
    color: item.color,
    corte: item.corte,
    ocasion: item.ocasion,
    notas_estilo: item.notasEstilo,
    foto_path: fotoPath || item.fotoPath || '',
    fecha_guardado: item.fechaGuardado,
  };
}

export function financeFromRow(row: Record<string, unknown>): FinanceTx {
  return {
    id: String(row.id),
    fecha: String(row.fecha),
    tipo: row.tipo as FinanceTx['tipo'],
    monto: Number(row.monto ?? 0),
    categoria: String(row.categoria),
    nota: String(row.nota ?? ''),
  };
}

export function financeToRow(userId: string, tx: FinanceTx) {
  return {
    user_id: userId,
    id: tx.id,
    fecha: tx.fecha,
    tipo: tx.tipo,
    monto: tx.monto,
    categoria: tx.categoria,
    nota: tx.nota,
  };
}
