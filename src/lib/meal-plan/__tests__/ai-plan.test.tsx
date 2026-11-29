import React from 'react';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { AiPlanResponseSchema, assignSlots, buildMealPlanPrompt, normalizeSlot, sanitizePlanDays, scaleDayToTarget, slotsForMealsPerDay, type AiPlanMeal } from '@/lib/ai/meal-plan-prompt';
import { planWeekWithAi, regenerateMeal } from '../ai-plan';
import { addRecipeToPlan, entriesForWeek, logPlanEntry, plannedTotalsForWeekday } from '../plan';
import { addDaysIso, startOfWeekIso } from '@/lib/training/weekdays';
import { getTodayIsoDate } from '@/stores/logger-store';
import type { UserGoals } from '@/types/nutrition';

vi.mock('next/navigation', () => ({
  usePathname: () => '/plan',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));
import MealPlanPage from '@/app/plan/page';

const goals: UserGoals = {
  id: 'active',
  dailyCalories: 2400,
  proteinG: 170,
  carbsG: 260,
  fatG: 75,
  fiberG: 30,
  micronutrientTargets: {},
  athlete: {
    goal: 'gain_muscle', pace: 'moderate', sex: 'male', age: 30, heightCm: 180, weightKg: 80, dailyActivity: 'light',
    experience: 'intermediate', trainingDays: ['mon', 'wed', 'fri'], sessionMinutes: 60, equipment: 'full_gym', limitations: [],
    dietType: 'pescatarian', mealsPerDay: 4, allergies: ['Lactosa'], onboardedAt: 1,
  },
  updatedAt: 1,
};

const meal = (slot: AiPlanMeal['slot'], title: string, kcalPer100 = 200): AiPlanMeal => ({
  slot,
  title,
  summary: 'Rico.',
  prepMinutes: 15,
  steps: ['Paso 1', 'Paso 2'],
  items: [{ name: `${title} base`, grams: 100, per100g: { calories: kcalPer100, protein: 10, carbs: 20, fat: 5, fiber: 2 } }],
});

/** Simula /api/ai/meal-plan: devuelve un plato por franja pedida. */
function mockPlanApi() {
  type PlanBody = {
    days: Array<{ date: string; calories: number; protein: number; slots: AiPlanMeal['slot'][] }>;
    profile?: Record<string, unknown>;
    avoidTitles?: string[];
  };
  const bodies: PlanBody[] = [];
  const spy = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as PlanBody;
    bodies.push(body);
    return new Response(
      JSON.stringify({
        days: body.days.map((d) => ({
          date: d.date,
          meals: d.slots.map((s) => meal(s, `${s} ${d.date}`)),
        })),
      }),
      { status: 200 }
    );
  });
  return { spy: spy as unknown as typeof fetch, bodies };
}

describe('Planificación con IA', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await db.userGoals.put(goals);
  });
  afterEach(() => vi.restoreAllMocks());

  it('franjas según comidas al día y prompt con dieta, alergias y objetivos', () => {
    expect(slotsForMealsPerDay(2)).toEqual(['lunch', 'dinner']);
    expect(slotsForMealsPerDay(3)).toEqual(['breakfast', 'lunch', 'dinner']);
    expect(slotsForMealsPerDay(5)).toEqual(['breakfast', 'lunch', 'snack', 'dinner']);
    const days = sanitizePlanDays([{ date: '2026-11-30', calories: 2400, protein: 170, carbs: 260, fat: 75, slots: ['breakfast', 'hack', 'dinner'] }, { date: 'mal' }]);
    expect(days).toEqual([{ date: '2026-11-30', calories: 2400, protein: 170, carbs: 260, fat: 75, slots: ['breakfast', 'dinner'] }]);
    const prompt = buildMealPlanPrompt({ days, profile: { dietType: 'pescatarian', allergies: ['Lactosa'] }, pantry: ['Arroz'], avoidTitles: ['Lentejas'] });
    expect(prompt).toContain('2026-11-30: 2400 kcal, 170 g protein');
    expect(prompt).toContain('pescatarian');
    expect(prompt).toContain('NEVER include: Lactosa');
    expect(prompt).toContain('Arroz');
    expect(prompt).toContain('Do not repeat these dishes: Lentejas');
  });

  it('acepta franjas en español o mal escritas sin perder el día', () => {
    expect(['Desayuno', 'comida', 'Almuerzo', 'MERIENDA', 'cena', 'Dinner', 'plato'].map(normalizeSlot)).toEqual([
      'breakfast', 'lunch', 'lunch', 'snack', 'dinner', 'dinner', '',
    ]);
    const item = { name: 'Arroz', grams: 100, per100g: { calories: 130, protein: 3, carbs: 28, fat: 0.3, fiber: 0.4 } };
    const parsed = AiPlanResponseSchema.parse({
      days: [{ date: '2026-12-03', meals: [
        { slot: 'breakfast', title: 'A', items: [item] },
        { slot: 'comida', title: 'B', items: [item] },
        { slot: 'merienda', title: 'C', items: [item] },
        { slot: '¿?', title: 'D', items: [item] },
      ] }],
    });
    const meals = assignSlots(parsed.days[0].meals, ['breakfast', 'lunch', 'snack', 'dinner']);
    expect(meals.map((m) => [m.slot, m.title])).toEqual([['breakfast', 'A'], ['lunch', 'B'], ['snack', 'C'], ['dinner', 'D']]);
  });

  it('reajusta las cantidades para clavar las calorías del día (con límites)', () => {
    const meals = [meal('lunch', 'A', 200), meal('dinner', 'B', 200)]; // 400 kcal
    const scaled = scaleDayToTarget(meals, 500);
    expect(scaled[0].items[0].grams).toBe(125);
    expect(scaleDayToTarget(meals, 4000)[0].items[0].grams).toBe(135); // máximo ×1,35
  });

  it('planifica la semana que viene día a día, sin repetir platos, y lo guarda en esa semana', async () => {
    const next = addDaysIso(startOfWeekIso(getTodayIsoDate()), 7);
    const { spy, bodies } = mockPlanApi();
    const n = await planWeekWithAi({ weekStart: next, weekdays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], replace: false, usePantry: false, fetchImpl: spy });
    expect(n).toBe(28);
    expect(bodies).toHaveLength(7); // un día por petición
    expect(bodies.every((b) => b.days.length === 1)).toBe(true);
    expect(bodies[0].days[0]).toMatchObject({ date: next, calories: 2400, protein: 170, slots: ['breakfast', 'lunch', 'snack', 'dinner'] });
    expect(bodies[0].profile).toMatchObject({ dietType: 'pescatarian', allergies: ['Lactosa'] });
    // Los días de la siguiente tanda ya evitan los platos del lunes
    expect(bodies[2].avoidTitles).toContain(`lunch ${next}`);

    const all = await db.mealPlanEntries.toArray();
    expect(all.every((e) => e.weekStart === next && e.kind === 'ai' && e.items?.length === 1 && e.steps?.length === 2)).toBe(true);
    expect(entriesForWeek(all, startOfWeekIso(getTodayIsoDate()))).toHaveLength(0);
    expect(plannedTotalsForWeekday(entriesForWeek(all, next), 'mon').calories).toBe(800);
  });

  it('si un día falla lo reintenta una vez, guarda el resto y dice cuál falló', async () => {
    const week = startOfWeekIso(getTodayIsoDate());
    const tuesday = addDaysIso(week, 1);
    const ok = mockPlanApi();
    let tuesdayCalls = 0;
    const flaky = (async (url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { days: Array<{ date: string }> };
      if (body.days[0].date === tuesday) {
        tuesdayCalls++;
        return new Response(JSON.stringify({ error: 'timeout' }), { status: 504 });
      }
      return (ok.spy as unknown as (u: unknown, i?: RequestInit) => Promise<Response>)(url, init);
    }) as unknown as typeof fetch;
    await expect(
      planWeekWithAi({ weekStart: week, weekdays: ['mon', 'tue', 'wed'], replace: false, usePantry: false, fetchImpl: flaky })
    ).rejects.toThrow('Planificados 2 de 3 días. No se pudo el martes');
    expect(tuesdayCalls).toBe(2);
    const saved = await db.mealPlanEntries.toArray();
    expect(new Set(saved.map((e) => e.weekday))).toEqual(new Set(['mon', 'wed']));
  });

  it('sin "rehacer" solo rellena huecos; con "rehacer" sustituye', async () => {
    const week = startOfWeekIso(getTodayIsoDate());
    await addRecipeToPlan({
      weekday: 'mon',
      mealSlot: 'lunch',
      weekStart: week,
      recipe: { id: 'r', name: 'Mi paella', ingredients: [], basis: 'perServing', totalGrams: 500, nutrientsPerBasis: { calories: 700, protein: 35, carbs: 90, fat: 20, fiber: 3 }, micronutrientsPerBasis: {}, defaultServings: 1, createdAt: 1 },
    });
    const { spy, bodies } = mockPlanApi();
    await planWeekWithAi({ weekStart: week, weekdays: ['mon'], replace: false, usePantry: false, fetchImpl: spy });
    expect(bodies[0].days[0].slots).toEqual(['breakfast', 'snack', 'dinner']);
    expect(bodies[0].days[0].calories).toBe(Math.round(2400 * 0.65));
    expect((await db.mealPlanEntries.toArray()).filter((e) => e.mealSlot === 'lunch').map((e) => e.name)).toEqual(['Mi paella']);

    await planWeekWithAi({ weekStart: week, weekdays: ['mon'], replace: true, usePantry: false, fetchImpl: spy });
    const lunches = (await db.mealPlanEntries.toArray()).filter((e) => e.mealSlot === 'lunch');
    expect(lunches.map((e) => e.name)).toEqual([`lunch ${week}`]);
  });

  it('"otra idea" cambia un plato y "al diario" registra cada ingrediente', async () => {
    const week = startOfWeekIso(getTodayIsoDate());
    const { spy, bodies } = mockPlanApi();
    await planWeekWithAi({ weekStart: week, weekdays: ['tue'], replace: false, usePantry: false, fetchImpl: spy });
    const dinner = (await db.mealPlanEntries.toArray()).find((e) => e.mealSlot === 'dinner')!;
    const date = addDaysIso(week, 1);
    await regenerateMeal(dinner, date, spy);
    expect(bodies.at(-1)!.days[0]).toMatchObject({ slots: ['dinner'], calories: Math.round(2400 * 0.28) });
    expect(bodies.at(-1)!.avoidTitles).toEqual([dinner.name]);
    const dinners = (await db.mealPlanEntries.toArray()).filter((e) => e.mealSlot === 'dinner');
    expect(dinners).toHaveLength(1);
    expect(dinners[0].id).not.toBe(dinner.id);

    await logPlanEntry({ ...dinners[0], servings: 1.5 }, date);
    const logs = await db.foodLogs.where('date').equals(date).toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ mealSlot: 'dinner', unit: 'g', source: 'ai_scan' });
    expect(logs[0].amount).toBe(Math.round(dinners[0].items![0].grams * 1.5));
  });
});

describe('Pantalla del plan por semanas', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('pasa a la semana que viene con la flecha y deslizando, y vuelve', async () => {
    render(<MealPlanPage />);
    expect(await screen.findByTestId('week-label')).toHaveTextContent('Esta semana');
    fireEvent.click(screen.getByLabelText('Semana siguiente'));
    expect(screen.getByTestId('week-label')).toHaveTextContent('Semana que viene');
    const days = screen.getByRole('tablist', { name: 'Día de la semana' });
    fireEvent.touchStart(days, { touches: [{ clientX: 100 }] });
    fireEvent.touchEnd(days, { changedTouches: [{ clientX: 300 }] });
    expect(screen.getByTestId('week-label')).toHaveTextContent('Esta semana');
    fireEvent.touchStart(days, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(days, { changedTouches: [{ clientX: 100 }] });
    await waitFor(() => expect(screen.getByTestId('week-label')).toHaveTextContent('Semana que viene'));
    await act(async () => {});
  });
});
