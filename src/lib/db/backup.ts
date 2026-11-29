import { z } from 'zod';
import { db } from './opencalory-db';
import { isCloudSyncEnabled, syncWithCentralDb } from './cloud-sync';
import type {
  FoodLogEntry,
  FoodItem,
  CustomRecipe,
  UserGoals,
  WeightLogEntry,
  PinnedFood,
} from '@/types/nutrition';
import type {
  CustomExercise,
  MealPlanEntry,
  PantryItem,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSet,
} from '@/types/training';

export const MacroNutrientsSchema = z.object({
  calories: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  fiber: z.number(),
});

export const MicronutrientsSchema = z
  .record(z.string(), z.number().optional())
  .default({});

export const FoodSourceSchema = z.enum([
  'staple',
  'usda',
  'off',
  'catalog',
  'fatsecret',
  'edamam',
  'nutritionix',
  'custom_barcode',
  'custom_food',
  'ai_scan',
  'quick_add',
  'recipe',
]);

export const FoodLogEntrySchema = z.object({
  id: z.string(),
  date: z.string(),
  mealSlot: z.string().optional(),
  foodId: z.string(),
  name: z.string(),
  source: FoodSourceSchema,
  amount: z.number(),
  unit: z.string(),
  nutritionSnapshot: MacroNutrientsSchema.extend({
    micros: MicronutrientsSchema,
  }),
  note: z.string().optional(),
  createdAt: z.number(),
});

export const FoodServingOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  unit: z.string(),
  grams: z.number(),
  defaultAmount: z.number().optional(),
});

export const FoodItemSchema = z.object({
  id: z.string(),
  barcode: z.string().nullable().optional(),
  source: z.enum([
    'staple',
    'usda',
    'off',
    'catalog',
    'fatsecret',
    'edamam',
    'nutritionix',
    'custom_barcode',
    'custom_food',
  ]),
  accuracyTier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  category: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  name: z.string(),
  brand: z.string().optional(),
  region: z.string().optional(),
  basis: z.enum(['per100g', 'per100ml', 'perServing']),
  servingSize: z.number(),
  servingUnit: z.string(),
  servingWeightGrams: z.number().optional(),
  servingOptions: z.array(FoodServingOptionSchema).optional(),
  nutrientsPerBasis: MacroNutrientsSchema,
  micronutrientsPerBasis: MicronutrientsSchema,
  updatedAt: z.number(),
});

export const CustomRecipeIngredientSchema = z.object({
  foodId: z.string(),
  name: z.string(),
  amount: z.number(),
  unit: z.string(),
  nutritionSnapshot: MacroNutrientsSchema.extend({
    micros: MicronutrientsSchema,
  }),
  gramWeight: z.number().optional(),
  gramsPerUnit: z.number().optional(),
  servingSize: z.number().optional(),
  baseBasis: z.enum(['per100g', 'per100ml', 'perServing']).optional(),
  baseNutrients: MacroNutrientsSchema.optional(),
  baseMicros: MicronutrientsSchema.optional(),
});

export const CustomRecipeSchema = z.object({
  id: z.string(),
  name: z.string(),
  ingredients: z.array(CustomRecipeIngredientSchema),
  basis: z.enum(['per100g', 'perServing']),
  totalGrams: z.number(),
  cookedWeightGrams: z.number().nullable().optional(),
  nutrientsPerBasis: MacroNutrientsSchema,
  micronutrientsPerBasis: MicronutrientsSchema,
  defaultServings: z.number(),
  createdAt: z.number(),
});

export const MealSlotConfigSchema = z.object({
  id: z.string(),
  name: z.string(),
  weightPct: z.number(),
});

export const DailyMacroTargetsSchema = z.object({
  calories: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  fiberG: z.number(),
});

export const WeeklyScheduleSchema = z.object({
  mon: DailyMacroTargetsSchema,
  tue: DailyMacroTargetsSchema,
  wed: DailyMacroTargetsSchema,
  thu: DailyMacroTargetsSchema,
  fri: DailyMacroTargetsSchema,
  sat: DailyMacroTargetsSchema,
  sun: DailyMacroTargetsSchema,
});

export const UserProfileSchema = z.object({
  sex: z.enum(['male', 'female']),
  age: z.number(),
  weightKg: z.number(),
  heightCm: z.number(),
  activityMultiplier: z.number(),
  goalDeltaKcal: z.number(),
  proteinPerKg: z.number(),
});

export const AthleteProfileSchema = z.object({
  name: z.string().optional(),
  goal: z.enum(['lose_fat', 'gain_muscle', 'recomp', 'maintain', 'strength']),
  pace: z.enum(['slow', 'moderate', 'fast']),
  sex: z.enum(['male', 'female']),
  age: z.number(),
  heightCm: z.number(),
  weightKg: z.number(),
  targetWeightKg: z.number().nullable().optional(),
  dailyActivity: z.enum(['sedentary', 'light', 'active', 'very_active']),
  experience: z.enum(['beginner', 'intermediate', 'advanced']),
  trainingDays: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])),
  sessionMinutes: z.number(),
  equipment: z.enum(['full_gym', 'basic_gym', 'home_dumbbells', 'bodyweight']),
  limitations: z.array(z.enum(['shoulder', 'knee', 'lower_back', 'wrist', 'elbow'])),
  limitationsNote: z.string().optional(),
  dietType: z.enum(['omnivore', 'vegetarian', 'vegan', 'pescatarian']),
  mealsPerDay: z.number(),
  allergies: z.array(z.string()),
  onboardedAt: z.number(),
});

export const UserGoalsSchema = z.object({
  id: z.string(),
  dailyCalories: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  fiberG: z.number(),
  micronutrientTargets: z.record(z.string(), z.number().optional()).default({}),
  mealSlots: z.array(MealSlotConfigSchema).optional(),
  targetMode: z.enum(['calculator', 'custom']).optional(),
  goalDeltaKcal: z.number().optional(),
  weeklyCyclingEnabled: z.boolean().optional(),
  weeklySchedule: WeeklyScheduleSchema.optional(),
  weightUnit: z.enum(['kg', 'lb']).optional(),
  lastCheckInAt: z.number().optional(),
  lastCheckInDismissedAt: z.number().optional(),
  profile: UserProfileSchema.optional(),
  athlete: AthleteProfileSchema.optional(),
  updatedAt: z.number(),
});

export const WeightLogEntrySchema = z.object({
  id: z.string(),
  date: z.string(),
  weightKg: z.number(),
  note: z.string().optional(),
  source: z.enum(['manual', 'apple_health']),
  recordedAt: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const PinnedFoodSchema = z.object({
  id: z.string(),
  kind: z.enum(['food', 'recipe']),
  refId: z.string(),
  pinnedAt: z.number(),
});

export const WeekdayKeySchema = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

const ExerciseDefinitionFields = {
  id: z.string().min(1),
  name: z.string(),
  nameEs: z.string().optional(),
  category: z.string(),
  equipment: z.array(z.string()).default([]),
  primaryMuscles: z.array(z.string()).default([]),
  secondaryMuscles: z.array(z.string()).default([]),
  instructions: z.array(z.string()).optional(),
};

export const CustomExerciseSchema = z.object({
  ...ExerciseDefinitionFields,
  custom: z.literal(true),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const RoutineExerciseSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  exerciseName: z.string(),
  sets: z.number().int().min(1).max(20),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  restSec: z.number().int().min(0).max(1800),
  weightIncrementKg: z.number().min(0).max(50),
  notes: z.string().optional(),
});

export const WorkoutRoutineSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  weekdays: z.array(WeekdayKeySchema).default([]),
  exercises: z.array(RoutineExerciseSchema).default([]),
  notes: z.string().optional(),
  archived: z.boolean().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const SessionExerciseSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  exerciseName: z.string(),
  order: z.number(),
  targetSets: z.number().int().min(0).max(20),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  restSec: z.number().int().min(0).max(1800),
  weightIncrementKg: z.number().min(0).max(50),
  notes: z.string().optional(),
});

export const WorkoutSessionSchema = z.object({
  id: z.string().min(1),
  routineId: z.string().nullable(),
  routineName: z.string(),
  date: z.string(),
  status: z.enum(['active', 'completed']),
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  exercises: z.array(SessionExerciseSchema).default([]),
  notes: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const WorkoutSetSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  sessionExerciseId: z.string().min(1),
  exerciseId: z.string().min(1),
  date: z.string(),
  setIndex: z.number().int().min(0),
  reps: z.number().min(0).max(1000).nullable(),
  weightKg: z.number().min(0).max(2000).nullable(),
  rpe: z.number().min(1).max(10).nullable(),
  completed: z.boolean(),
  completedAt: z.number().nullable(),
  note: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const MealPlanEntrySchema = z.object({
  id: z.string().min(1),
  weekday: WeekdayKeySchema,
  mealSlot: z.string(),
  kind: z.enum(['recipe', 'food', 'ai']),
  refId: z.string(),
  name: z.string(),
  servings: z.number().min(0),
  nutritionPerServing: MacroNutrientsSchema,
  weekStart: z.string().optional(),
  items: z
    .array(z.object({ name: z.string(), grams: z.number().min(0), per100g: MacroNutrientsSchema }))
    .optional(),
  steps: z.array(z.string()).optional(),
  summary: z.string().optional(),
  prepMinutes: z.number().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const PantryItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  location: z.enum(['fridge', 'freezer', 'pantry']),
  quantity: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const SyncTableNameSchema = z.enum([
  'foodLogs',
  'foodsCache',
  'customRecipes',
  'userGoals',
  'weightLogs',
  'pinnedFoods',
  'customExercises',
  'workoutRoutines',
  'workoutSessions',
  'workoutSets',
  'mealPlanEntries',
  'pantryItems',
]);

export const SyncTombstoneSchema = z.object({
  id: z.string(),
  tableName: SyncTableNameSchema,
  recordId: z.string(),
  deletedAt: z.number(),
});

export const CentralTablesSyncSchema = z.object({
  foodLogs: z.array(FoodLogEntrySchema).default([]),
  foodsCache: z.array(FoodItemSchema).default([]),
  customRecipes: z.array(CustomRecipeSchema).default([]),
  userGoals: z.array(UserGoalsSchema).default([]),
  weightLogs: z.array(WeightLogEntrySchema).default([]),
  pinnedFoods: z.array(PinnedFoodSchema).default([]),
  customExercises: z.array(CustomExerciseSchema).default([]),
  workoutRoutines: z.array(WorkoutRoutineSchema).default([]),
  workoutSessions: z.array(WorkoutSessionSchema).default([]),
  workoutSets: z.array(WorkoutSetSchema).default([]),
  mealPlanEntries: z.array(MealPlanEntrySchema).default([]),
  pantryItems: z.array(PantryItemSchema).default([]),
  tombstones: z.array(SyncTombstoneSchema).default([]),
});

export const OpenCaloryBackupV1Schema = z.object({
  version: z.literal(1),
  exportedAt: z.number(),
  tables: z.object({
    foodLogs: z.array(FoodLogEntrySchema).default([]),
    foodsCache: z.array(FoodItemSchema).default([]),
    customRecipes: z.array(CustomRecipeSchema).default([]),
    userGoals: z.array(UserGoalsSchema).default([]),
  }),
});

export const OpenCaloryBackupV2Schema = z.object({
  version: z.literal(2),
  exportedAt: z.number(),
  tables: z.object({
    foodLogs: z.array(FoodLogEntrySchema).default([]),
    foodsCache: z.array(FoodItemSchema).default([]),
    customRecipes: z.array(CustomRecipeSchema).default([]),
    userGoals: z.array(UserGoalsSchema).default([]),
    weightLogs: z.array(WeightLogEntrySchema).default([]),
    pinnedFoods: z.array(PinnedFoodSchema).default([]),
  }),
});

/** v3 (Nacho Fit): añade entrenamiento y plan de comidas. */
export const OpenCaloryBackupV3Schema = z.object({
  version: z.literal(3),
  app: z.string().optional(),
  exportedAt: z.number(),
  tables: z.object({
    foodLogs: z.array(FoodLogEntrySchema).default([]),
    foodsCache: z.array(FoodItemSchema).default([]),
    customRecipes: z.array(CustomRecipeSchema).default([]),
    userGoals: z.array(UserGoalsSchema).default([]),
    weightLogs: z.array(WeightLogEntrySchema).default([]),
    pinnedFoods: z.array(PinnedFoodSchema).default([]),
    customExercises: z.array(CustomExerciseSchema).default([]),
    workoutRoutines: z.array(WorkoutRoutineSchema).default([]),
    workoutSessions: z.array(WorkoutSessionSchema).default([]),
    workoutSets: z.array(WorkoutSetSchema).default([]),
    mealPlanEntries: z.array(MealPlanEntrySchema).default([]),
    pantryItems: z.array(PantryItemSchema).default([]),
  }),
});

export const OpenCaloryBackupSchema = z.discriminatedUnion('version', [
  OpenCaloryBackupV1Schema,
  OpenCaloryBackupV2Schema,
  OpenCaloryBackupV3Schema,
]);

export type OpenCaloryBackup = z.infer<typeof OpenCaloryBackupSchema>;
export type OpenCaloryBackupV2 = z.infer<typeof OpenCaloryBackupV2Schema>;
export type OpenCaloryBackupV3 = z.infer<typeof OpenCaloryBackupV3Schema>;

export interface ImportBackupResult {
  importedCounts: {
    foodLogs: number;
    foodsCache: number;
    customRecipes: number;
    userGoals: number;
    weightLogs: number;
    pinnedFoods: number;
    /** También: customExercises, workoutRoutines, workoutSessions, workoutSets, mealPlanEntries */
    [key: string]: number;
  };
  syncPending?: boolean;
}

/**
 * Exporta TODAS las tablas de datos de IndexedDB (comidas, alimentos, recetas,
 * objetivos, peso, fijados, entrenamiento y plan de comidas) a un JSON v3.
 */
export async function exportBackupJson(): Promise<string> {
  const [
    foodLogs,
    foodsCache,
    customRecipes,
    userGoals,
    weightLogs,
    pinnedFoods,
    customExercises,
    workoutRoutines,
    workoutSessions,
    workoutSets,
    mealPlanEntries,
    pantryItems,
  ] = await Promise.all([
    db.foodLogs.toArray(),
    db.foodsCache.toArray(),
    db.customRecipes.toArray(),
    db.userGoals.toArray(),
    db.weightLogs.toArray(),
    db.pinnedFoods.toArray(),
    db.customExercises.toArray(),
    db.workoutRoutines.toArray(),
    db.workoutSessions.toArray(),
    db.workoutSets.toArray(),
    db.mealPlanEntries.toArray(),
    db.pantryItems.toArray(),
  ]);

  const backupData: OpenCaloryBackupV3 = {
    version: 3,
    app: 'Nacho Fit',
    exportedAt: Date.now(),
    tables: {
      foodLogs,
      foodsCache,
      customRecipes,
      userGoals,
      weightLogs,
      pinnedFoods,
      customExercises,
      workoutRoutines,
      workoutSessions,
      workoutSets,
      mealPlanEntries,
      pantryItems,
    },
  };

  return JSON.stringify(backupData, null, 2);
}

/**
 * Validates and imports a JSON backup string (v1 or v2) into openCaloryDB.
 *
 * Pre-validation:
 * Strictly parses and validates with Zod (version 1 or 2, tables schema) BEFORE
 * opening any IndexedDB transaction. Any corrupt data throws immediately, leaving
 * existing tables completely untouched.
 *
 * Modes:
 * - 'replace': Clears all backup tables (and stale tombstones) and puts backup records in a single Dexie transaction.
 * - 'merge': Upserts foodLogs, foodsCache, customRecipes, pinnedFoods by ID, and resolves
 *   userGoals & weightLogs via updatedAt-wins (overwrites only if incoming.updatedAt > existing.updatedAt or if absent).
 */
export async function importBackupJson(
  rawJson: string,
  mode: 'replace' | 'merge'
): Promise<ImportBackupResult> {
  // 1. Parse JSON string
  let parsed: unknown;
  try {
    parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch (err) {
    throw new Error(`No se pudo leer el JSON de la copia: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2. Validar estrictamente con Zod ANTES de tocar IndexedDB
  const validated = OpenCaloryBackupSchema.parse(parsed);
  const { foodLogs, foodsCache, customRecipes, userGoals } = validated.tables;
  const v2plus = validated.version >= 2 ? (validated as OpenCaloryBackupV2 | OpenCaloryBackupV3) : null;
  const v3 = validated.version === 3 ? validated : null;
  const weightLogs = v2plus ? v2plus.tables.weightLogs : [];
  const pinnedFoods = v2plus ? v2plus.tables.pinnedFoods : [];
  const customExercises = (v3?.tables.customExercises ?? []) as CustomExercise[];
  const workoutRoutines = (v3?.tables.workoutRoutines ?? []) as WorkoutRoutine[];
  const workoutSessions = (v3?.tables.workoutSessions ?? []) as WorkoutSession[];
  const workoutSets = (v3?.tables.workoutSets ?? []) as WorkoutSet[];
  const mealPlanEntries = (v3?.tables.mealPlanEntries ?? []) as MealPlanEntry[];
  const pantryItems = (v3?.tables.pantryItems ?? []) as PantryItem[];

  const importedCounts = {
    foodLogs: 0,
    foodsCache: 0,
    customRecipes: 0,
    userGoals: 0,
    weightLogs: 0,
    pinnedFoods: 0,
    customExercises: 0,
    workoutRoutines: 0,
    workoutSessions: 0,
    workoutSets: 0,
    mealPlanEntries: 0,
    pantryItems: 0,
  };

  const updatedAtTables = [
    { table: db.customExercises, rows: customExercises, key: 'customExercises' },
    { table: db.workoutRoutines, rows: workoutRoutines, key: 'workoutRoutines' },
    { table: db.workoutSessions, rows: workoutSessions, key: 'workoutSessions' },
    { table: db.workoutSets, rows: workoutSets, key: 'workoutSets' },
    { table: db.mealPlanEntries, rows: mealPlanEntries, key: 'mealPlanEntries' },
    { table: db.pantryItems, rows: pantryItems, key: 'pantryItems' },
  ] as const;

  // 3. Una única transacción atómica de lectura/escritura sobre todas las tablas
  await db.transaction(
    'rw',
    [
      db.foodLogs,
      db.foodsCache,
      db.customRecipes,
      db.userGoals,
      db.weightLogs,
      db.pinnedFoods,
      db.tombstones,
      db.customExercises,
      db.workoutRoutines,
      db.workoutSessions,
      db.workoutSets,
      db.mealPlanEntries,
      db.pantryItems,
    ],
    async () => {
      if (mode === 'replace') {
        // Una copia v1/v2 no contiene entrenamiento: en ese caso NO se borran
        // las tablas de entrenamiento/plan, para no perder datos sin querer.
        await Promise.all([
          db.foodLogs.clear(),
          db.foodsCache.clear(),
          db.customRecipes.clear(),
          db.userGoals.clear(),
          db.weightLogs.clear(),
          db.pinnedFoods.clear(),
          db.tombstones.clear(),
          ...(v3 ? updatedAtTables.map(({ table }) => table.clear()) : []),
        ]);

        if (foodLogs.length > 0) {
          await db.foodLogs.bulkPut(foodLogs as FoodLogEntry[]);
        }
        if (foodsCache.length > 0) {
          await db.foodsCache.bulkPut(foodsCache as FoodItem[]);
        }
        if (customRecipes.length > 0) {
          await db.customRecipes.bulkPut(customRecipes as CustomRecipe[]);
        }
        if (userGoals.length > 0) {
          await db.userGoals.bulkPut(userGoals as UserGoals[]);
        }
        if (weightLogs.length > 0) {
          await db.weightLogs.bulkPut(weightLogs as WeightLogEntry[]);
        }
        if (pinnedFoods.length > 0) {
          await db.pinnedFoods.bulkPut(pinnedFoods as PinnedFood[]);
        }
        for (const { table, rows, key } of updatedAtTables) {
          if (rows.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (table as any).bulkPut(rows);
          }
          importedCounts[key] = rows.length;
        }

        importedCounts.foodLogs = foodLogs.length;
        importedCounts.foodsCache = foodsCache.length;
        importedCounts.customRecipes = customRecipes.length;
        importedCounts.userGoals = userGoals.length;
        importedCounts.weightLogs = weightLogs.length;
        importedCounts.pinnedFoods = pinnedFoods.length;
      } else {
        // mode === 'merge'
        if (foodLogs.length > 0) {
          await db.foodLogs.bulkPut(foodLogs as FoodLogEntry[]);
        }
        if (foodsCache.length > 0) {
          await db.foodsCache.bulkPut(foodsCache as FoodItem[]);
        }
        if (customRecipes.length > 0) {
          await db.customRecipes.bulkPut(customRecipes as CustomRecipe[]);
        }
        if (pinnedFoods.length > 0) {
          await db.pinnedFoods.bulkPut(pinnedFoods as PinnedFood[]);
        }

        importedCounts.foodLogs = foodLogs.length;
        importedCounts.foodsCache = foodsCache.length;
        importedCounts.customRecipes = customRecipes.length;
        importedCounts.pinnedFoods = pinnedFoods.length;

        let goalsUpdated = 0;
        for (const incomingGoal of userGoals) {
          const existing = await db.userGoals.get(incomingGoal.id);
          if (!existing || incomingGoal.updatedAt > existing.updatedAt) {
            await db.userGoals.put(incomingGoal as UserGoals);
            goalsUpdated++;
          }
        }
        importedCounts.userGoals = goalsUpdated;

        let weightsUpdated = 0;
        for (const incomingWeight of weightLogs) {
          const existing = await db.weightLogs.get(incomingWeight.id);
          if (!existing || incomingWeight.updatedAt > existing.updatedAt) {
            await db.weightLogs.put(incomingWeight as WeightLogEntry);
            weightsUpdated++;
          }
        }
        importedCounts.weightLogs = weightsUpdated;

        // Entrenamiento y plan: gana el updatedAt más reciente (empates: local)
        for (const { table, rows, key } of updatedAtTables) {
          if (rows.length === 0) continue;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const anyTable = table as any;
          const existingRows = (await anyTable.bulkGet(rows.map((r) => r.id))) as Array<
            { updatedAt: number } | undefined
          >;
          const winners = rows.filter((row, idx) => {
            const current = existingRows[idx];
            return !current || row.updatedAt > current.updatedAt;
          });
          if (winners.length > 0) {
            await anyTable.bulkPut(winners);
          }
          importedCounts[key] = winners.length;
        }
      }
    }
  );

  let syncPending = false;
  if (isCloudSyncEnabled()) {
    try {
      await syncWithCentralDb(db, { forcePushMode: mode });
    } catch {
      syncPending = true;
    }
  }

  return syncPending ? { importedCounts, syncPending } : { importedCounts };
}
