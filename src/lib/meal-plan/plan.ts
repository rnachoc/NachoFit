import { db, generateId } from '@/lib/db/opencalory-db';
import { logCustomRecipe } from '@/lib/recipes/recipe-builder';
import { DEFAULT_RDA_MICROS, getWeekdayKey, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { nextUpdatedAt } from '@/lib/training/repo';
import { startOfWeekIso } from '@/lib/training/weekdays';
import { normalizeText as normalizeName } from '@/lib/training/catalog';
import type {
  CustomRecipe,
  FoodLogEntry,
  MacroNutrients,
  UserGoals,
  WeekdayKey,
} from '@/types/nutrition';
import type { MealPlanEntry } from '@/types/training';

/** Comidas del plan (los ids se usan también como mealSlot en el diario). */
export const PLAN_MEALS: Array<{ id: string; label: string }> = [
  { id: 'breakfast', label: 'Desayuno' },
  { id: 'lunch', label: 'Comida' },
  { id: 'snack', label: 'Merienda' },
  { id: 'dinner', label: 'Cena' },
];

export const EMPTY_MACROS: MacroNutrients = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Nutrición de UNA ración de la receta, sea cual sea su base. */
export function recipePerServingNutrition(recipe: CustomRecipe): MacroNutrients {
  if (recipe.basis === 'perServing') return { ...recipe.nutrientsPerBasis };
  const effectiveGrams =
    typeof recipe.cookedWeightGrams === 'number' && recipe.cookedWeightGrams > 0
      ? recipe.cookedWeightGrams
      : recipe.totalGrams;
  const servings = Math.max(1, recipe.defaultServings || 1);
  const factor = effectiveGrams > 0 ? effectiveGrams / servings / 100 : 1;
  const n = recipe.nutrientsPerBasis;
  return {
    calories: Math.round(n.calories * factor),
    protein: round1(n.protein * factor),
    carbs: round1(n.carbs * factor),
    fat: round1(n.fat * factor),
    fiber: round1(n.fiber * factor),
  };
}

export function scaleMacros(m: MacroNutrients, factor: number): MacroNutrients {
  return {
    calories: m.calories * factor,
    protein: m.protein * factor,
    carbs: m.carbs * factor,
    fat: m.fat * factor,
    fiber: m.fiber * factor,
  };
}

export function sumMacros(list: MacroNutrients[]): MacroNutrients {
  return list.reduce(
    (acc, m) => ({
      calories: acc.calories + (m.calories || 0),
      protein: acc.protein + (m.protein || 0),
      carbs: acc.carbs + (m.carbs || 0),
      fat: acc.fat + (m.fat || 0),
      fiber: acc.fiber + (m.fiber || 0),
    }),
    { ...EMPTY_MACROS }
  );
}

export function entryMacros(entry: MealPlanEntry): MacroNutrients {
  return scaleMacros(entry.nutritionPerServing, entry.servings);
}

/**
 * Entradas que se ven en una semana: las de esa semana más las "plantilla"
 * sin semana (planes creados antes de que existieran las semanas).
 */
export function entriesForWeek(entries: MealPlanEntry[], weekStart: string): MealPlanEntry[] {
  return entries.filter((e) => !e.weekStart || e.weekStart === weekStart);
}

export function plannedTotalsForWeekday(entries: MealPlanEntry[], weekday: WeekdayKey): MacroNutrients {
  return sumMacros(entries.filter((e) => e.weekday === weekday).map(entryMacros));
}

export function actualTotals(logs: Pick<FoodLogEntry, 'nutritionSnapshot'>[]): MacroNutrients {
  return sumMacros(logs.map((l) => l.nutritionSnapshot));
}

// ---------------------------------------------------------------------------
// Escrituras (cada una se guarda al instante y se sincroniza)
// ---------------------------------------------------------------------------

export async function addRecipeToPlan(input: {
  weekday: WeekdayKey;
  mealSlot: string;
  recipe: CustomRecipe;
  servings?: number;
  weekStart?: string;
}): Promise<MealPlanEntry> {
  const now = Date.now();
  const entry: MealPlanEntry = {
    id: generateId(),
    weekday: input.weekday,
    mealSlot: input.mealSlot,
    kind: 'recipe',
    refId: input.recipe.id,
    name: input.recipe.name,
    servings: clampServings(input.servings ?? 1),
    nutritionPerServing: recipePerServingNutrition(input.recipe),
    ...(input.weekStart ? { weekStart: input.weekStart } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await db.mealPlanEntries.put(entry);
  return entry;
}

function clampServings(n: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 1;
  return Math.min(20, Math.max(0.25, Math.round(v * 4) / 4));
}

export function setPlanEntryServings(id: string, servings: number): Promise<MealPlanEntry> {
  return db.transaction('rw', db.mealPlanEntries, async () => {
    const existing = await db.mealPlanEntries.get(id);
    if (!existing) throw new Error('Elemento del plan no encontrado');
    const next = { ...existing, servings: clampServings(servings), updatedAt: nextUpdatedAt(existing.updatedAt) };
    await db.mealPlanEntries.put(next);
    return next;
  });
}

export async function removePlanEntry(id: string): Promise<void> {
  await db.mealPlanEntries.delete(id);
}

/** Copia todo un día del plan a otro (reemplaza lo que hubiera en el destino). */
export async function copyPlanDay(from: WeekdayKey, to: WeekdayKey, weekStart?: string): Promise<number> {
  if (from === to) return 0;
  return db.transaction('rw', db.mealPlanEntries, async () => {
    const inWeek = (e: MealPlanEntry) => !weekStart || !e.weekStart || e.weekStart === weekStart;
    const source = (await db.mealPlanEntries.where('weekday').equals(from).toArray()).filter(inWeek);
    const target = (await db.mealPlanEntries.where('weekday').equals(to).toArray()).filter(
      (e) => !weekStart || e.weekStart === weekStart || !e.weekStart
    );
    await db.mealPlanEntries.bulkDelete(target.map((e) => e.id));
    const now = Date.now();
    await db.mealPlanEntries.bulkPut(
      source.map((e) => ({
        ...e,
        id: generateId(),
        weekday: to,
        ...(weekStart ? { weekStart } : {}),
        createdAt: now,
        updatedAt: now,
      }))
    );
    return source.length;
  });
}

/** Nutrición total de un plato de la IA a partir de sus ingredientes. */
export function aiItemsNutrition(items: NonNullable<MealPlanEntry['items']>): MacroNutrients {
  return sumMacros(items.map((it) => scaleMacros(it.per100g, it.grams / 100)));
}

export interface AiMealInput {
  date: string;
  slot: string;
  title: string;
  summary?: string;
  prepMinutes?: number;
  steps?: string[];
  items: Array<{ name: string; grams: number; per100g: { calories: number; protein: number; carbs: number; fat: number; fiber?: number } }>;
}

/**
 * Guarda los platos propuestos por la IA en la semana indicada. Con
 * `replace`, sustituye lo que hubiera en esas mismas franjas y días.
 */
export async function saveAiMeals(meals: AiMealInput[], options: { replace: boolean; now?: number }): Promise<MealPlanEntry[]> {
  const now = options.now ?? Date.now();
  return db.transaction('rw', db.mealPlanEntries, async () => {
    const saved: MealPlanEntry[] = [];
    for (const m of meals) {
      const weekday = getWeekdayKey(m.date);
      const weekStart = startOfWeekIso(m.date);
      const existing = (await db.mealPlanEntries.where('weekday').equals(weekday).toArray()).filter(
        (e) => e.mealSlot === m.slot && (e.weekStart === weekStart || !e.weekStart)
      );
      if (existing.length > 0) {
        if (!options.replace) continue;
        // Las plantillas antiguas sin semana no se borran: solo las de esta semana.
        await db.mealPlanEntries.bulkDelete(existing.filter((e) => e.weekStart === weekStart).map((e) => e.id));
      }
      const items = m.items.map((it) => ({
        name: it.name,
        grams: Math.round(it.grams),
        per100g: { calories: it.per100g.calories, protein: it.per100g.protein, carbs: it.per100g.carbs, fat: it.per100g.fat, fiber: it.per100g.fiber ?? 0 },
      }));
      const entry: MealPlanEntry = {
        id: generateId(),
        weekday,
        weekStart,
        mealSlot: m.slot,
        kind: 'ai',
        refId: '',
        name: m.title,
        servings: 1,
        nutritionPerServing: aiItemsNutrition(items),
        items,
        ...(m.steps?.length ? { steps: m.steps } : {}),
        ...(m.summary ? { summary: m.summary } : {}),
        ...(m.prepMinutes !== undefined ? { prepMinutes: m.prepMinutes } : {}),
        createdAt: now,
        updatedAt: now,
      };
      await db.mealPlanEntries.put(entry);
      saved.push(entry);
    }
    return saved;
  });
}

/** Refresca la nutrición congelada si la receta ha cambiado desde que se planificó. */
export async function refreshPlanNutrition(): Promise<number> {
  const [entries, recipes] = await Promise.all([db.mealPlanEntries.toArray(), db.customRecipes.toArray()]);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  let changed = 0;
  for (const e of entries) {
    const r = e.kind === 'recipe' ? byId.get(e.refId) : undefined;
    if (!r) continue;
    const fresh = recipePerServingNutrition(r);
    if (JSON.stringify(fresh) !== JSON.stringify(e.nutritionPerServing) || r.name !== e.name) {
      await db.mealPlanEntries.put({ ...e, name: r.name, nutritionPerServing: fresh, updatedAt: nextUpdatedAt(e.updatedAt) });
      changed++;
    }
  }
  return changed;
}

/**
 * Pasa al diario lo planificado: registra la receta con sus raciones en la
 * fecha indicada usando el mismo flujo que el resto de la app.
 */
export async function logPlanEntry(entry: MealPlanEntry, date: string): Promise<FoodLogEntry> {
  // Plato de la IA: un registro por ingrediente (gramos × raciones).
  if (entry.kind === 'ai' && entry.items && entry.items.length > 0) {
    const now = Date.now();
    const logs: FoodLogEntry[] = entry.items.map((it, idx) => {
      const grams = Math.round(it.grams * entry.servings);
      const m = scaleMacros(it.per100g, grams / 100);
      return {
        id: generateId(),
        date,
        mealSlot: entry.mealSlot,
        foodId: `plan-ai:${normalizeName(it.name)}`,
        name: it.name,
        source: 'ai_scan',
        amount: grams,
        unit: 'g',
        nutritionSnapshot: { ...m, micros: {} },
        note: `${entry.name} (plan de comidas)`,
        createdAt: now + idx,
      };
    });
    await db.foodLogs.bulkPut(logs);
    return logs[0];
  }

  const recipe = entry.kind === 'recipe' ? await db.customRecipes.get(entry.refId) : undefined;
  if (recipe) {
    return logCustomRecipe(recipe, {
      date,
      mealSlot: entry.mealSlot,
      servings: entry.servings,
      unit: 'servings',
      note: 'Desde el plan de comidas',
    });
  }
  // Receta borrada: se registra con la nutrición congelada del plan
  const macros = entryMacros(entry);
  const log: FoodLogEntry = {
    id: generateId(),
    date,
    mealSlot: entry.mealSlot,
    foodId: `plan:${entry.refId}`,
    name: entry.name,
    source: 'quick_add',
    amount: entry.servings,
    unit: 'serving',
    nutritionSnapshot: { ...macros, micros: {} },
    note: 'Desde el plan de comidas',
    createdAt: Date.now(),
  };
  await db.foodLogs.put(log);
  return log;
}

// ---------------------------------------------------------------------------
// Objetivos de calorías y proteínas
// ---------------------------------------------------------------------------

const FALLBACK_GOALS: UserGoals = {
  id: 'active',
  dailyCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS },
  mealSlots: [],
  updatedAt: 0,
};

/**
 * Guarda objetivos de calorías y proteínas. Los carbohidratos se recalculan
 * para cuadrar las kcal manteniendo la grasa (mínimo 0 g).
 */
export async function setCalorieProteinGoals(calories: number, proteinG: number): Promise<UserGoals> {
  const kcal = Math.min(8000, Math.max(800, Math.round(calories)));
  const protein = Math.min(500, Math.max(0, Math.round(proteinG)));
  return db.transaction('rw', db.userGoals, async () => {
    const existing = (await db.userGoals.get('active')) ?? FALLBACK_GOALS;
    const fat = existing.fatG;
    const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
    const next: UserGoals = {
      ...existing,
      dailyCalories: kcal,
      proteinG: protein,
      carbsG: carbs,
      targetMode: 'custom',
      updatedAt: nextUpdatedAt(existing.updatedAt),
    };
    await db.userGoals.put(next);
    return next;
  });
}

export function goalsForDate(goals: UserGoals | undefined, isoDate: string): UserGoals {
  return resolveGoalsForDate(goals ?? FALLBACK_GOALS, isoDate);
}

export interface DayComparison {
  planned: MacroNutrients;
  actual: MacroNutrients;
  target: { calories: number; protein: number };
  /** actual - plan (positivo: has comido más de lo planificado). */
  diff: { calories: number; protein: number };
}

export function compareDay(
  planEntries: MealPlanEntry[],
  logs: Pick<FoodLogEntry, 'nutritionSnapshot'>[],
  goals: UserGoals | undefined,
  isoDate: string
): DayComparison {
  const planned = plannedTotalsForWeekday(planEntries, getWeekdayKey(isoDate));
  const actual = actualTotals(logs);
  const g = goalsForDate(goals, isoDate);
  return {
    planned,
    actual,
    target: { calories: g.dailyCalories, protein: g.proteinG },
    diff: {
      calories: Math.round(actual.calories - planned.calories),
      protein: round1(actual.protein - planned.protein),
    },
  };
}
