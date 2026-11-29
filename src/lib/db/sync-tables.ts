import type { SyncTableName } from '@/types/nutrition';

/** Tablas originales de openCalory (esquema Dexie v1-v2). */
export const LEGACY_SYNC_TABLES = [
  'foodLogs',
  'foodsCache',
  'customRecipes',
  'userGoals',
  'weightLogs',
  'pinnedFoods',
] as const satisfies readonly SyncTableName[];

/**
 * Tablas añadidas por Nacho Fit (esquema Dexie v3). Todas comparten la misma
 * forma en el servidor (id, updated_at, data) y resuelven conflictos con
 * "gana el updatedAt más reciente".
 */
export const EXTENDED_SYNC_TABLES = [
  'customExercises',
  'workoutRoutines',
  'workoutSessions',
  'workoutSets',
  'mealPlanEntries',
  'pantryItems',
] as const satisfies readonly SyncTableName[];

export type LegacySyncTableName = (typeof LEGACY_SYNC_TABLES)[number];
export type ExtendedSyncTableName = (typeof EXTENDED_SYNC_TABLES)[number];

export const ALL_SYNC_TABLES: readonly SyncTableName[] = [
  ...LEGACY_SYNC_TABLES,
  ...EXTENDED_SYNC_TABLES,
];

export function isExtendedSyncTable(name: string): name is ExtendedSyncTableName {
  return (EXTENDED_SYNC_TABLES as readonly string[]).includes(name);
}

export function isSyncTable(name: string): name is SyncTableName {
  return (ALL_SYNC_TABLES as readonly string[]).includes(name);
}
