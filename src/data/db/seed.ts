import type {
  DailyHabitLog,
  ExerciseLog,
  FinanceTx,
  MealLog,
  MealPlanSlot,
  ScheduleBlock,
  SleepLog,
  UserProfileRecord,
  WardrobeItem,
  WorkoutSplit,
} from '../models/types';
import { getTodayIso, shiftDaysIso, getMondayBasedDayIndex } from '../services/dateUtils';
import { buildWeeklySleepBlocks } from '../services/scheduleUtils';

export function buildSeedData() {
  const today = getTodayIso();
  const yesterday = shiftDaysIso(today, -1);
  const twoDaysAgo = shiftDaysIso(today, -2);
  const cycleStart = shiftDaysIso(today, -11); // Día 12 de 90 como ejemplo inicial
  const todayDayIdx = getMondayBasedDayIndex(new Date());

  const userProfile: UserProfileRecord = {
    id: 'default',
    nombre: 'Atleta',
    fechaInicioCiclo: cycleStart,
    peso: 76.4,
    estatura: 178,
    edad: 25,
    objetivo: 'Recomposición corporal y disciplina diaria',
    estiloModa: 'Minimalismo urbano monocromático',
    paletaColores: ['#09090B', '#FAFAFA', '#52525B', '#1E293B', '#A8A29E'],
    metaSuenoHoras: 7.5,
    horaDormirObj: '23:15',
    horaDespertarObj: '06:45',
    kcalMeta: 2450,
    protMeta: 170,
    carbMeta: 255,
    grasaMeta: 75,
    presupuestoMensual: 1200,
    updatedAt: new Date().toISOString(),
  };

  const baseScheduleTemplate: Omit<ScheduleBlock, 'id' | 'diaSemana' | 'completed'>[] = [
    {
      horaInicio: '06:45',
      duracionMin: 30,
      titulo: 'Despertar, agua y skincare AM',
      categoria: 'habito',
      source: 'sleep',
    },
    {
      horaInicio: '07:30',
      duracionMin: 40,
      titulo: 'Desayuno alto en proteína',
      categoria: 'comida',
      source: 'nutrition_agent',
    },
    {
      horaInicio: '09:00',
      duracionMin: 120,
      titulo: 'Bloque profundo de enfoque',
      categoria: 'proyecto',
      source: 'manual',
    },
    {
      horaInicio: '13:00',
      duracionMin: 50,
      titulo: 'Almuerzo balanceado',
      categoria: 'comida',
      source: 'nutrition_agent',
    },
    {
      horaInicio: '17:30',
      duracionMin: 75,
      titulo: 'Sesión de entrenamiento',
      categoria: 'gym',
      source: 'gym_agent',
    },
    {
      horaInicio: '19:15',
      duracionMin: 35,
      titulo: 'Cena de recuperación',
      categoria: 'comida',
      source: 'nutrition_agent',
    },
    {
      horaInicio: '21:30',
      duracionMin: 45,
      titulo: 'Desconexión y lectura',
      categoria: 'ocio',
      source: 'manual',
    },
    {
      horaInicio: '22:45',
      duracionMin: 30,
      titulo: 'Skincare PM y cierre del día',
      categoria: 'sueno',
      source: 'sleep',
    },
  ];

  const scheduleBlocks: ScheduleBlock[] = [];
  for (let day = 0; day < 7; day++) {
    baseScheduleTemplate.forEach((tpl, idx) => {
      // Sábado/domingo con ligero ajuste visual
      const title =
        day === 6 && tpl.categoria === 'gym'
          ? 'Caminata activa y movilidad'
          : day === 5 && tpl.categoria === 'proyecto'
            ? 'Revisión semanal y orden'
            : tpl.titulo;
      scheduleBlocks.push({
        id: `sch-${day}-${idx}`,
        diaSemana: day,
        horaInicio: tpl.horaInicio,
        duracionMin: tpl.duracionMin,
        titulo: title,
        categoria: day === 6 && tpl.categoria === 'gym' ? 'habito' : tpl.categoria,
        source: tpl.source,
        completed: day === todayDayIdx ? idx < 2 : day < todayDayIdx,
      });
    });
  }

  // Bloques de sueño sincronizados (L–D) según horaDormirObj / horaDespertarObj del perfil
  scheduleBlocks.push(
    ...buildWeeklySleepBlocks(userProfile.horaDormirObj, userProfile.horaDespertarObj)
  );

  const sleepLogs: SleepLog[] = [
    {
      id: 'slp-1',
      fecha: today,
      horaDormir: '23:25',
      horaDespertar: '06:48',
      calidad: 4,
      notas: 'Descanso sólido, desperté antes de la alarma.',
    },
    {
      id: 'slp-2',
      fecha: yesterday,
      horaDormir: '23:45',
      horaDespertar: '06:50',
      calidad: 3,
      notas: 'Algo de pantalla tarde, corregir hoy.',
    },
    {
      id: 'slp-3',
      fecha: twoDaysAgo,
      horaDormir: '23:10',
      horaDespertar: '06:45',
      calidad: 5,
      notas: 'Excelente recuperación post-pierna.',
    },
  ];

  const dailyHabitLogs: DailyHabitLog[] = [
    {
      fecha: today,
      skincareAM: true,
      skincarePM: false,
      aguaMl: 1750,
      aguaMetaMl: 3000,
      pasos: 6420,
      pasosMeta: 10000,
      cardioMin: 15,
      notas: 'Buen ritmo en la mañana.',
    },
    {
      fecha: yesterday,
      skincareAM: true,
      skincarePM: true,
      aguaMl: 2900,
      aguaMetaMl: 3000,
      pasos: 10840,
      pasosMeta: 10000,
      cardioMin: 25,
      notas: 'Día completo y consistente.',
    },
  ];

  const workoutSplits: WorkoutSplit[] = [
    {
      id: 'spl-push',
      nombre: 'Empuje (Push)',
      diaSugerido: 'Lunes',
      ejercicios: [
        {
          id: 'ex-bench',
          nombre: 'Press banca inclinado mancuerna',
          series: 4,
          repsObjetivo: '8-10',
          ultimoPeso: 32,
          notas: 'Pausa de 1s abajo, escápulas retraídas.',
        },
        {
          id: 'ex-ohp',
          nombre: 'Press militar con barra',
          series: 3,
          repsObjetivo: '6-8',
          ultimoPeso: 50,
          notas: 'Controlar fase excéntrica.',
        },
        {
          id: 'ex-latraise',
          nombre: 'Elevaciones laterales polea',
          series: 4,
          repsObjetivo: '12-15',
          ultimoPeso: 10,
          notas: 'Tensión continua sin balanceo.',
        },
        {
          id: 'ex-triceps',
          nombre: 'Extensión tríceps cuerda',
          series: 3,
          repsObjetivo: '10-12',
          ultimoPeso: 27.5,
          notas: 'Abrir cuerda al final del rango.',
        },
      ],
    },
    {
      id: 'spl-pull',
      nombre: 'Tirón (Pull)',
      diaSugerido: 'Miércoles',
      ejercicios: [
        {
          id: 'ex-pullup',
          nombre: 'Dominadas lastradas',
          series: 4,
          repsObjetivo: '6-8',
          ultimoPeso: 12.5,
          notas: 'Barbilla limpia sobre la barra.',
        },
        {
          id: 'ex-row',
          nombre: 'Remo en máquina apoyo pecho',
          series: 3,
          repsObjetivo: '8-10',
          ultimoPeso: 65,
          notas: 'Apretar espalda 1s en contracción.',
        },
        {
          id: 'ex-facepull',
          nombre: 'Face pull en polea alta',
          series: 3,
          repsObjetivo: '15-18',
          ultimoPeso: 20,
          notas: 'Enfoque en deltoides posterior.',
        },
        {
          id: 'ex-curl',
          nombre: 'Curl inclinado mancuerna',
          series: 3,
          repsObjetivo: '10-12',
          ultimoPeso: 14,
          notas: 'Codos fijos atrás del torso.',
        },
      ],
    },
    {
      id: 'spl-legs',
      nombre: 'Pierna (Legs)',
      diaSugerido: 'Viernes',
      ejercicios: [
        {
          id: 'ex-squat',
          nombre: 'Sentadilla hack',
          series: 4,
          repsObjetivo: '8-10',
          ultimoPeso: 110,
          notas: 'Profundidad completa controlada.',
        },
        {
          id: 'ex-rdl',
          nombre: 'Peso muerto rumano',
          series: 3,
          repsObjetivo: '8-10',
          ultimoPeso: 95,
          notas: 'Bisagra de cadera, espalda neutra.',
        },
        {
          id: 'ex-legcurl',
          nombre: 'Curl femoral sentado',
          series: 3,
          repsObjetivo: '12-15',
          ultimoPeso: 52,
          notas: 'Subida explosiva, bajada 3s.',
        },
        {
          id: 'ex-calf',
          nombre: 'Gemelos de pie',
          series: 4,
          repsObjetivo: '12-15',
          ultimoPeso: 70,
          notas: 'Estirar 2s en la base.',
        },
      ],
    },
  ];

  const exerciseLogs: ExerciseLog[] = [
    {
      id: 'el-1',
      fecha: yesterday,
      ejercicioId: 'ex-bench',
      sets: [
        { peso: 32, reps: 10, rir: 2 },
        { peso: 32, reps: 9, rir: 1 },
        { peso: 32, reps: 8, rir: 1 },
      ],
    },
  ];

  const mealPlanSlots: MealPlanSlot[] = [
    {
      id: 'slot-desayuno',
      nombre: 'Desayuno',
      horaSugerida: '07:30',
      kcalObj: 620,
      protObj: 45,
      carbObj: 65,
      grasaObj: 18,
    },
    {
      id: 'slot-almuerzo',
      nombre: 'Almuerzo',
      horaSugerida: '13:00',
      kcalObj: 820,
      protObj: 58,
      carbObj: 90,
      grasaObj: 24,
    },
    {
      id: 'slot-snack',
      nombre: 'Snack pre-entreno',
      horaSugerida: '16:30',
      kcalObj: 340,
      protObj: 22,
      carbObj: 48,
      grasaObj: 7,
    },
    {
      id: 'slot-cena',
      nombre: 'Cena',
      horaSugerida: '19:15',
      kcalObj: 670,
      protObj: 45,
      carbObj: 52,
      grasaObj: 26,
    },
  ];

  const mealLogs: MealLog[] = [
    {
      id: 'ml-1',
      fecha: today,
      slotId: 'slot-desayuno',
      descripcion: 'Huevos revueltos, tostada integral y yogur griego',
      gramos: 380,
      kcal: 590,
      prot: 44,
      carb: 54,
      grasa: 21,
      origen: 'manual',
    },
    {
      id: 'ml-2',
      fecha: today,
      slotId: 'slot-almuerzo',
      descripcion: 'Pollo a la plancha, arroz jazmín y aguacate',
      gramos: 490,
      kcal: 765,
      prot: 56,
      carb: 82,
      grasa: 22,
      origen: 'texto',
    },
  ];

  const wardrobeItems: WardrobeItem[] = [
    {
      id: 'wd-1',
      nombre: 'Camiseta heavyweight negra',
      tipo: 'Camiseta',
      color: 'Negro',
      corte: 'Boxy',
      ocasion: 'Casual',
      notasEstilo: 'Base limpia para layering con sobrecamisa gris.',
      fotoBase64: '',
      fechaGuardado: yesterday,
    },
    {
      id: 'wd-2',
      nombre: 'Pantalón plisado carbón',
      tipo: 'Pantalón',
      color: 'Gris carbón',
      corte: 'Relaxed',
      ocasion: 'Smart casual',
      notasEstilo: 'Combina con sneakers blancos minimalistas.',
      fotoBase64: '',
      fechaGuardado: twoDaysAgo,
    },
    {
      id: 'wd-3',
      nombre: 'Sobrecamisa sarga oliva',
      tipo: 'Capa exterior',
      color: 'Oliva oscuro',
      corte: 'Straight',
      ocasion: 'Casual / Noche',
      notasEstilo: 'Aporta contraste sobrio sobre blanco o negro.',
      fotoBase64: '',
      fechaGuardado: twoDaysAgo,
    },
  ];

  const financeTxs: FinanceTx[] = [
    {
      id: 'tx-1',
      fecha: shiftDaysIso(today, -6),
      tipo: 'ingreso',
      monto: 2100,
      categoria: 'Ingreso principal',
      nota: 'Pago quincenal',
    },
    {
      id: 'tx-2',
      fecha: shiftDaysIso(today, -3),
      tipo: 'gasto',
      monto: 148.5,
      categoria: 'Supermercado',
      nota: 'Compra semanal proteína y básicos',
    },
    {
      id: 'tx-3',
      fecha: yesterday,
      tipo: 'gasto',
      monto: 45,
      categoria: 'Gym',
      nota: 'Renovación mensual',
    },
    {
      id: 'tx-4',
      fecha: today,
      tipo: 'gasto',
      monto: 12.8,
      categoria: 'Café',
      nota: 'Cold brew post-enfoque',
    },
  ];

  return {
    userProfile,
    scheduleBlocks,
    sleepLogs,
    dailyHabitLogs,
    workoutSplits,
    exerciseLogs,
    mealPlanSlots,
    mealLogs,
    wardrobeItems,
    financeTxs,
  };
}
