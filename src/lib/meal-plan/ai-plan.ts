import { db } from '@/lib/db/opencalory-db';
import { profileForAi } from '@/lib/ai/idea-draft';
import { SLOT_SHARE, slotsForMealsPerDay, type PlanSlot } from '@/lib/ai/meal-plan-prompt';
import { pantryItemLabel } from '@/lib/pantry/pantry';
import { addDaysIso } from '@/lib/training/weekdays';
import { useLoggerStore } from '@/stores/logger-store';
import type { WeekdayKey } from '@/types/nutrition';
import type { MealPlanEntry } from '@/types/training';
import { entriesForWeek, goalsForDate, saveAiMeals, type AiMealInput } from './plan';

const ORDER: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const CHUNK = 4;

export interface PlanWithAiOptions {
  weekStart: string;
  weekdays: WeekdayKey[];
  replace: boolean;
  usePantry: boolean;
  preference?: string;
  onProgress?: (message: string) => void;
  fetchImpl?: typeof fetch;
}

async function postPlan(body: unknown, fetchImpl: typeof fetch): Promise<{ days: Array<{ date: string; meals: Omit<AiMealInput, 'date'>[] }> }> {
  const res = await fetchImpl('/api/ai/meal-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    useLoggerStore.getState().setSyncAuthLocked(true);
    throw new Error('Introduce tu clave de acceso para usar la IA.');
  }
  if (!res.ok) throw new Error(data.error || `No se pudo planificar (estado ${res.status})`);
  return data;
}

/** Planifica con la IA los días indicados de una semana y los guarda en el plan. */
export async function planWeekWithAi(opts: PlanWithAiOptions): Promise<number> {
  const fetchImpl = opts.fetchImpl ?? ((...a) => fetch(...a));
  const [goals, entries, pantry, recipes] = await Promise.all([
    db.userGoals.get('active'),
    db.mealPlanEntries.toArray(),
    opts.usePantry ? db.pantryItems.toArray() : Promise.resolve([]),
    db.customRecipes.toArray(),
  ]);
  const slots = slotsForMealsPerDay(goals?.athlete?.mealsPerDay);
  const weekEntries = entriesForWeek(entries, opts.weekStart);

  const days = ORDER.filter((d) => opts.weekdays.includes(d)).map((d) => {
    const date = addDaysIso(opts.weekStart, ORDER.indexOf(d));
    const g = goalsForDate(goals, date);
    // Sin "reemplazar": solo las franjas vacías de ese día.
    const daySlots = opts.replace
      ? slots
      : slots.filter((s) => !weekEntries.some((e) => e.weekday === d && e.mealSlot === s));
    const share = daySlots.reduce((sum, s) => sum + SLOT_SHARE[s], 0) / slots.reduce((sum, s) => sum + SLOT_SHARE[s], 0);
    return {
      date,
      calories: Math.round(g.dailyCalories * share),
      protein: Math.round(g.proteinG * share),
      carbs: Math.round(g.carbsG * share),
      fat: Math.round(g.fatG * share),
      slots: daySlots,
    };
  }).filter((d) => d.slots.length > 0);

  if (days.length === 0) return 0;

  const avoid = new Set(weekEntries.filter((e) => e.kind === 'ai').map((e) => e.name));
  let saved = 0;
  for (let i = 0; i < days.length; i += CHUNK) {
    const chunk = days.slice(i, i + CHUNK);
    opts.onProgress?.(`Planificando ${chunk.length === 1 ? '1 día' : `${chunk.length} días`} (${Math.min(i + CHUNK, days.length)}/${days.length})…`);
    const data = await postPlan(
      {
        days: chunk,
        profile: profileForAi(goals),
        pantry: pantry.map(pantryItemLabel),
        recipes: recipes.map((r) => r.name),
        avoidTitles: [...avoid],
        preference: opts.preference,
      },
      fetchImpl
    );
    const meals: AiMealInput[] = data.days.flatMap((d) => d.meals.map((m) => ({ ...m, date: d.date })));
    meals.forEach((m) => avoid.add(m.title));
    saved += (await saveAiMeals(meals, { replace: opts.replace })).length;
  }
  return saved;
}

/** Cambia un plato concreto por otra propuesta de la IA para esa franja. */
export async function regenerateMeal(entry: MealPlanEntry, date: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<MealPlanEntry | null> {
  const goals = await db.userGoals.get('active');
  const slots = slotsForMealsPerDay(goals?.athlete?.mealsPerDay);
  const slot = entry.mealSlot as PlanSlot;
  const totalShare = slots.reduce((sum, s) => sum + SLOT_SHARE[s], 0);
  const share = (SLOT_SHARE[slot] ?? 0.25) / totalShare;
  const g = goalsForDate(goals, date);
  const data = await postPlan(
    {
      days: [{ date, calories: Math.round(g.dailyCalories * share), protein: Math.round(g.proteinG * share), carbs: Math.round(g.carbsG * share), fat: Math.round(g.fatG * share), slots: [slot] }],
      profile: profileForAi(goals),
      avoidTitles: [entry.name],
    },
    fetchImpl
  );
  const meal = data.days[0]?.meals[0];
  if (!meal) return null;
  const [saved] = await saveAiMeals([{ ...meal, date }], { replace: true });
  if (entry.weekStart !== saved?.weekStart || !entry.weekStart) {
    // Entrada plantilla (sin semana): se quita para que no aparezcan dos platos.
    await db.mealPlanEntries.delete(entry.id);
  }
  return saved ?? null;
}
