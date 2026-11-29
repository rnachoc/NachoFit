import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { OpenCaloryDB, db } from '@/lib/db/opencalory-db';
import {
  addRecipeToPlan,
  compareDay,
  copyPlanDay,
  logPlanEntry,
  plannedTotalsForWeekday,
  recipePerServingNutrition,
  refreshPlanNutrition,
  removePlanEntry,
  setCalorieProteinGoals,
  setPlanEntryServings,
} from '../plan';
import type { CustomRecipe, UserGoals } from '@/types/nutrition';

const perServingRecipe: CustomRecipe = {
  id: 'r-pollo',
  name: 'Pollo con arroz',
  ingredients: [],
  basis: 'perServing',
  totalGrams: 900,
  nutrientsPerBasis: { calories: 600, protein: 45, carbs: 70, fat: 12, fiber: 3 },
  micronutrientsPerBasis: {},
  defaultServings: 3,
  createdAt: 1,
};

const per100gRecipe: CustomRecipe = {
  id: 'r-lentejas',
  name: 'Lentejas',
  ingredients: [],
  basis: 'per100g',
  totalGrams: 1200,
  cookedWeightGrams: 1600,
  nutrientsPerBasis: { calories: 120, protein: 8, carbs: 18, fat: 2, fiber: 5 },
  micronutrientsPerBasis: {},
  defaultServings: 4,
  createdAt: 1,
};

async function reopen() {
  const fresh = new OpenCaloryDB();
  await fresh.open();
  return fresh;
}

describe('Plan de comidas semanal', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await db.customRecipes.bulkPut([perServingRecipe, per100gRecipe]);
  });

  it('calcula la nutrición de una ración para recetas por ración y por 100 g (peso cocinado)', () => {
    expect(recipePerServingNutrition(perServingRecipe)).toEqual(perServingRecipe.nutrientsPerBasis);
    // 1600 g cocinados / 4 raciones = 400 g por ración -> x4 los valores por 100 g
    expect(recipePerServingNutrition(per100gRecipe)).toEqual({ calories: 480, protein: 32, carbs: 72, fat: 8, fiber: 20 });
  });

  it('cada cambio del plan se guarda al instante y sobrevive a reabrir la app', async () => {
    const lunch = await addRecipeToPlan({ weekday: 'mon', mealSlot: 'lunch', recipe: perServingRecipe, servings: 1 });
    const dinner = await addRecipeToPlan({ weekday: 'mon', mealSlot: 'dinner', recipe: per100gRecipe });
    await setPlanEntryServings(lunch.id, 1.5);
    await setPlanEntryServings(dinner.id, 0.1); // se limita a 0,25

    const check = await reopen();
    const saved = await check.mealPlanEntries.where('weekday').equals('mon').toArray();
    check.close();
    expect(saved).toHaveLength(2);
    expect(saved.find((e) => e.id === lunch.id)?.servings).toBe(1.5);
    expect(saved.find((e) => e.id === dinner.id)?.servings).toBe(0.25);

    const totals = plannedTotalsForWeekday(saved, 'mon');
    expect(totals.calories).toBe(600 * 1.5 + 480 * 0.25);
    expect(totals.protein).toBe(45 * 1.5 + 32 * 0.25);

    await removePlanEntry(dinner.id);
    expect(await db.mealPlanEntries.count()).toBe(1);
  });

  it('copia un día entero a otro reemplazando el destino', async () => {
    await addRecipeToPlan({ weekday: 'mon', mealSlot: 'lunch', recipe: perServingRecipe });
    await addRecipeToPlan({ weekday: 'mon', mealSlot: 'dinner', recipe: per100gRecipe });
    await addRecipeToPlan({ weekday: 'tue', mealSlot: 'snack', recipe: per100gRecipe });
    expect(await copyPlanDay('mon', 'tue')).toBe(2);
    const tue = await db.mealPlanEntries.where('weekday').equals('tue').toArray();
    expect(tue.map((e) => e.mealSlot).sort()).toEqual(['dinner', 'lunch']);
    expect(await db.mealPlanEntries.where('weekday').equals('mon').count()).toBe(2);
  });

  it('pasa lo planificado al diario con sus raciones', async () => {
    const entry = await addRecipeToPlan({ weekday: 'mon', mealSlot: 'lunch', recipe: perServingRecipe, servings: 2 });
    const log = await logPlanEntry(entry, '2026-11-30');
    expect(log).toMatchObject({ date: '2026-11-30', mealSlot: 'lunch', name: 'Pollo con arroz' });
    expect(log.nutritionSnapshot.calories).toBe(1200);
    expect(log.nutritionSnapshot.protein).toBe(90);
    expect(await db.foodLogs.where('date').equals('2026-11-30').count()).toBe(1);

    // Si la receta se borró, se registra con la nutrición congelada del plan
    await db.customRecipes.delete(perServingRecipe.id);
    const fallback = await logPlanEntry(entry, '2026-11-30');
    expect(fallback.nutritionSnapshot.calories).toBe(1200);
    expect(fallback.source).toBe('quick_add');
  });

  it('actualiza el plan cuando cambia una receta', async () => {
    await addRecipeToPlan({ weekday: 'fri', mealSlot: 'lunch', recipe: perServingRecipe });
    await db.customRecipes.put({ ...perServingRecipe, name: 'Pollo con arroz integral', nutrientsPerBasis: { ...perServingRecipe.nutrientsPerBasis, calories: 550 } });
    expect(await refreshPlanNutrition()).toBe(1);
    const [e] = await db.mealPlanEntries.toArray();
    expect(e.name).toBe('Pollo con arroz integral');
    expect(e.nutritionPerServing.calories).toBe(550);
  });

  it('guarda objetivos de calorías y proteínas recalculando carbohidratos', async () => {
    const goals = await setCalorieProteinGoals(2600, 180);
    expect(goals).toMatchObject({ dailyCalories: 2600, proteinG: 180, targetMode: 'custom' });
    expect(goals.carbsG).toBe(Math.round((2600 - 180 * 4 - goals.fatG * 9) / 4));
    const check = await reopen();
    expect((await check.userGoals.get('active'))?.dailyCalories).toBe(2600);
    check.close();
  });

  it('compara plan, real y objetivo de un día', async () => {
    const goals: UserGoals = {
      id: 'active',
      dailyCalories: 2500,
      proteinG: 170,
      carbsG: 280,
      fatG: 70,
      fiberG: 30,
      micronutrientTargets: {},
      updatedAt: 1,
    };
    const entry = await addRecipeToPlan({ weekday: 'mon', mealSlot: 'lunch', recipe: perServingRecipe });
    const result = compareDay(
      [entry],
      [{ nutritionSnapshot: { calories: 700, protein: 40, carbs: 80, fat: 15, fiber: 3, micros: {} } }],
      goals,
      '2026-11-30' // lunes
    );
    expect(result.planned.calories).toBe(600);
    expect(result.actual.calories).toBe(700);
    expect(result.diff).toEqual({ calories: 100, protein: -5 });
    expect(result.target).toEqual({ calories: 2500, protein: 170 });
  });
});
