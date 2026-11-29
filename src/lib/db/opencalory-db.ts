import Dexie, { type Table } from 'dexie';
import type {
  FoodItem,
  FoodLogEntry,
  CustomRecipe,
  UserGoals,
  WeightLogEntry,
  PinnedFood,
  SyncTombstone,
} from '@/types/nutrition';
import type {
  CustomExercise,
  MealPlanEntry,
  PantryItem,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSet,
} from '@/types/training';
import { createCentralSyncMiddleware } from './cloud-sync';

/**
 * Base de datos local (IndexedDB). El nombre interno 'openCaloryDB' se mantiene
 * a propósito: cambiarlo crearía una base vacía y "perdería" los datos actuales.
 */
export class OpenCaloryDB extends Dexie {
  foodLogs!: Table<FoodLogEntry, string>;
  foodsCache!: Table<FoodItem, string>;
  customRecipes!: Table<CustomRecipe, string>;
  userGoals!: Table<UserGoals, string>;
  weightLogs!: Table<WeightLogEntry, string>;
  pinnedFoods!: Table<PinnedFood, string>;
  tombstones!: Table<SyncTombstone, string>;
  customExercises!: Table<CustomExercise, string>;
  workoutRoutines!: Table<WorkoutRoutine, string>;
  workoutSessions!: Table<WorkoutSession, string>;
  workoutSets!: Table<WorkoutSet, string>;
  mealPlanEntries!: Table<MealPlanEntry, string>;
  pantryItems!: Table<PantryItem, string>;

  constructor(name = 'openCaloryDB') {
    super(name);
    this.version(1).stores({
      foodLogs: 'id, date, mealSlot, foodId, createdAt',
      foodsCache: 'id, barcode, source, name, updatedAt',
      customRecipes: 'id, name, createdAt',
      userGoals: 'id, updatedAt',
    });
    this.version(2).stores({
      weightLogs: 'id, date, createdAt, updatedAt',
      pinnedFoods: 'id, kind, pinnedAt',
      tombstones: 'id, tableName, deletedAt',
    });
    // v3 (Nacho Fit): solo AÑADE tablas nuevas. Las tablas v1/v2 no se tocan,
    // así que los datos existentes se conservan intactos al actualizar.
    this.version(3).stores({
      customExercises: 'id, name, updatedAt',
      workoutRoutines: 'id, name, updatedAt',
      workoutSessions: 'id, date, routineId, status, startedAt, updatedAt',
      workoutSets: 'id, sessionId, exerciseId, date, updatedAt, [exerciseId+date]',
      mealPlanEntries: 'id, weekday, mealSlot, updatedAt',
    });
    // v4 (Nacho Fit): nevera y despensa. Solo añade una tabla.
    this.version(4).stores({
      pantryItems: 'id, name, location, updatedAt',
    });
    this.use(createCentralSyncMiddleware(() => this));
  }
}

export const generateId = (): string => crypto.randomUUID();

export const db = new OpenCaloryDB();
