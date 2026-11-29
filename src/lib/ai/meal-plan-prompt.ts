import { z } from 'zod';
import type { MealIdeasProfile } from './meal-ideas-prompt';

/**
 * Planificación de comidas con IA: la IA propone platos por día y franja y
 * la app reajusta las cantidades para clavar las calorías de cada día.
 */

export type PlanSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export const SLOT_ES: Record<PlanSlot, string> = {
  breakfast: 'desayuno',
  lunch: 'comida (almuerzo, plato principal del día)',
  snack: 'merienda',
  dinner: 'cena',
};

/** Reparto orientativo de calorías por franja. */
export const SLOT_SHARE: Record<PlanSlot, number> = { breakfast: 0.25, lunch: 0.35, snack: 0.12, dinner: 0.28 };

export function slotsForMealsPerDay(n: number | undefined): PlanSlot[] {
  if (!n || n >= 4) return ['breakfast', 'lunch', 'snack', 'dinner'];
  if (n === 3) return ['breakfast', 'lunch', 'dinner'];
  return ['lunch', 'dinner'];
}

export interface PlanDayRequest {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  slots: PlanSlot[];
}

const Macro = z.preprocess((v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0), z.number());

export const AiPlanItemSchema = z.object({
  name: z.string().trim().min(1),
  grams: z.preprocess((v) => Number(v), z.number().positive()),
  per100g: z.object({ calories: Macro, protein: Macro, carbs: Macro, fat: Macro, fiber: Macro.optional() }),
});

/** Acepta la franja en inglés o español; lo irreconocible queda como '' y se asigna después. */
export function normalizeSlot(raw: unknown): PlanSlot | '' {
  const v = String(raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (/breakfast|desayuno/.test(v)) return 'breakfast';
  if (/snack|merienda|tentempie|media manana|almuerzo de media/.test(v)) return 'snack';
  if (/dinner|cena|supper/.test(v)) return 'dinner';
  if (/lunch|comida|almuerzo|mediodia|plato principal/.test(v)) return 'lunch';
  return '';
}

export const AiPlanMealSchema = z.object({
  slot: z.preprocess(normalizeSlot, z.enum(['breakfast', 'lunch', 'snack', 'dinner', ''])),
  title: z.string().trim().min(1),
  summary: z.string().optional(),
  prepMinutes: z.preprocess((v) => (typeof v === 'number' && v >= 0 ? v : undefined), z.number().optional()),
  steps: z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : undefined), z.array(z.string()).optional()),
  items: z.array(AiPlanItemSchema).min(1),
});

export const AiPlanResponseSchema = z.object({
  days: z.array(z.object({ date: z.string(), meals: z.array(AiPlanMealSchema) })).min(1),
});

export type AiPlanMeal = Omit<z.infer<typeof AiPlanMealSchema>, 'slot'> & { slot: PlanSlot };

/**
 * Asigna una comida por franja pedida: primero las que vienen bien etiquetadas
 * y las que no se reconocen ocupan, en orden, las franjas que queden libres.
 */
export function assignSlots(meals: Array<z.infer<typeof AiPlanMealSchema>>, wanted: PlanSlot[]): AiPlanMeal[] {
  const out = new Map<PlanSlot, AiPlanMeal>();
  const leftovers: Array<z.infer<typeof AiPlanMealSchema>> = [];
  for (const m of meals) {
    if (m.slot && wanted.includes(m.slot) && !out.has(m.slot)) out.set(m.slot, { ...m, slot: m.slot });
    else leftovers.push(m);
  }
  for (const s of wanted) {
    if (out.has(s)) continue;
    const next = leftovers.shift();
    if (next) out.set(s, { ...next, slot: s });
  }
  return wanted.filter((s) => out.has(s)).map((s) => out.get(s)!);
}
export type AiPlanResponse = z.infer<typeof AiPlanResponseSchema>;

export function sanitizePlanDays(raw: unknown): PlanDayRequest[] {
  if (!Array.isArray(raw)) return [];
  const out: PlanDayRequest[] = [];
  for (const d of raw.slice(0, 7)) {
    if (!d || typeof d !== 'object') continue;
    const r = d as Record<string, unknown>;
    if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    const num = (v: unknown, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
    const slots = Array.isArray(r.slots)
      ? (r.slots.filter((s) => typeof s === 'string' && s in SLOT_ES) as PlanSlot[])
      : [];
    if (slots.length === 0) continue;
    out.push({
      date: r.date,
      calories: num(r.calories, 100, 6000),
      protein: num(r.protein, 0, 400),
      carbs: num(r.carbs, 0, 900),
      fat: num(r.fat, 0, 300),
      slots,
    });
  }
  return out;
}

export function buildMealPlanPrompt(input: {
  days: PlanDayRequest[];
  profile?: MealIdeasProfile | null;
  pantry?: string[];
  recipes?: string[];
  avoidTitles?: string[];
  preference?: string;
}): string {
  const { days, profile, pantry, recipes, avoidTitles, preference } = input;
  const lines = [
    'Output JSON immediately without extended thinking.',
    'You are a sports nutritionist planning Spanish home-cooked meals (cocina casera española/mediterránea) that are realistic, varied and easy to cook.',
    'Plan these days. For each day, plan exactly the listed meal slots, and make the day totals hit the targets (calories within ±5%, protein at least the target):',
    ...days.map((d) => `- ${d.date}: ${d.calories} kcal, ${d.protein} g protein, ${d.carbs} g carbs, ${d.fat} g fat. Slots: ${d.slots.map((s) => `${s} (${SLOT_ES[s]})`).join(', ')}.`),
    'Spread protein across meals. Vary dishes across days; reusing a batch-cooked dish as leftovers on the next day is fine. Weekday lunches and dinners should take at most 30 minutes.',
  ];
  if (profile?.dietType && profile.dietType !== 'omnivore') lines.push(`Diet: ${profile.dietType}. Every meal MUST comply.`);
  if (profile?.allergies?.length) lines.push(`NEVER include: ${profile.allergies.join(', ')}.`);
  if (profile?.goal) lines.push(`Goal: ${profile.goal}.`);
  if (pantry?.length) lines.push(`Prefer ingredients the user already has at home: ${pantry.slice(0, 80).join(', ')}.`);
  if (recipes?.length) lines.push(`The user's saved recipes (use some when they fit): ${recipes.slice(0, 30).join('; ')}.`);
  if (avoidTitles?.length) lines.push(`Do not repeat these dishes: ${avoidTitles.slice(0, 40).join('; ')}.`);
  const pref = (preference ?? '').trim();
  if (pref) lines.push(`User notes: "${pref.replace(/"/g, "'").slice(0, 300)}".`);
  lines.push(
    'Write titles, summaries, steps and ingredient names in Spanish (Spain).',
    'Each meal: slot (EXACTLY one of: breakfast, lunch, snack, dinner — in English), title, summary (1 short sentence), prepMinutes, steps (2-5 short steps), items[] with name, grams (cooked/edible weight as eaten) and per100g {calories, protein, carbs, fat, fiber}.',
    'Return ONLY compact JSON: {"days":[{"date":"YYYY-MM-DD","meals":[{"slot":"breakfast","title":"Tostadas con tomate, jamón y huevo","summary":"Desayuno completo y saciante.","prepMinutes":10,"steps":["Tuesta el pan.","Ralla el tomate por encima.","Añade el jamón y el huevo a la plancha."],"items":[{"name":"Pan integral","grams":80,"per100g":{"calories":247,"protein":13,"carbs":41,"fat":3.4,"fiber":7}}]}]}]}'
  );
  return lines.join('\n');
}

function round5(n: number): number {
  return Math.max(5, Math.round(n / 5) * 5);
}

export function mealCalories(meal: Pick<AiPlanMeal, 'items'>): number {
  return meal.items.reduce((s, it) => s + (it.per100g.calories * it.grams) / 100, 0);
}

/**
 * Reajusta las cantidades de un día para acercarse a las calorías objetivo
 * (la IA no suma bien). El factor se limita para no desfigurar los platos.
 */
export function scaleDayToTarget(meals: AiPlanMeal[], targetKcal: number): AiPlanMeal[] {
  const total = meals.reduce((s, m) => s + mealCalories(m), 0);
  if (total <= 0) return meals;
  const factor = Math.min(1.35, Math.max(0.7, targetKcal / total));
  if (Math.abs(factor - 1) < 0.02) return meals;
  return meals.map((m) => ({ ...m, items: m.items.map((it) => ({ ...it, grams: round5(it.grams * factor) })) }));
}
