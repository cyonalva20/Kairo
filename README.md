# Kairo

PWA mobile-first de disciplina personal (hábitos, sueño, horario semanal, gimnasio, macros, estilo y finanzas).

## Stack base
- **React 19 + TypeScript + Vite**
- **IndexedDB (Dexie)** detrás de una capa de repositorios desacoplada
- **PWA**: `public/manifest.json`, `public/sw.js`, iconos PNG (`192`, `512`, `maskable`, `apple-touch-icon`) y safe-areas iOS/Android

## Arquitectura de carpetas
- `src/data/models/types.ts` — Contratos de los 10 modelos de dominio (`UserProfile`, `ScheduleBlock`, `SleepLog`, `DailyHabitLog`, `WorkoutSplit`, `ExerciseLog`, `MealPlanSlot`, `MealLog`, `WardrobeItem`, `FinanceTx`).
- `src/data/db/` — Esquema Dexie (`kairoDb.ts`) y seed inicial (`seed.ts`).
- `src/data/repositories/` — Interfaces (`contracts.ts`), adaptadores IndexedDB (`indexedDb/`) y punto único de inyección (`index.ts`) listo para migrar a backend remoto.
- `src/data/services/` — Utilidades de fecha/ciclo de 90 días y exportación JSON / reset de datos demo.
- `src/components/` — Shell mobile-first (`AppHeader`, `BottomNav`, `ProfileSheet`) y primitivas UI (`BottomSheet`, `ProgressRing`, `ProgressBar`).
- `src/features/` — Pantallas funcionales: `hoy`, `horario`, `gym`, `macros`, `hub`.

## Comandos
```bash
npm install
npm run dev
npm run build
npm run preview
```
