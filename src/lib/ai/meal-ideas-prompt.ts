/**
 * Prompt de "ideas de comidas". Se usa tanto para las ideas generales como
 * para "¿qué me hago con lo que tengo?" (con la despensa del usuario).
 */

export interface MealIdeasRemaining {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface MealIdeasPantry {
  ingredients: string[];
  /** true: solo lo que hay (más básicos como sal, aceite o especias). */
  strict: boolean;
  mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'any';
}

export interface MealIdeasProfile {
  dietType?: 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian';
  allergies?: string[];
  goal?: string;
}

const MEAL_TYPE_ES: Record<NonNullable<MealIdeasPantry['mealType']>, string> = {
  breakfast: 'desayuno',
  lunch: 'comida (almuerzo)',
  dinner: 'cena',
  snack: 'merienda o tentempié',
  any: 'cualquier comida del día',
};

const DIET_ES: Record<NonNullable<MealIdeasProfile['dietType']>, string> = {
  omnivore: 'omnívora',
  vegetarian: 'vegetariana (sin carne ni pescado)',
  vegan: 'vegana (sin ningún producto animal)',
  pescatarian: 'pescetariana (sin carne, sí pescado)',
};

function clean(list: unknown, max: number): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.replace(/["\n\r]/g, ' ').trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, max);
}

export function sanitizePantry(raw: unknown): MealIdeasPantry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const ingredients = clean(r.ingredients, 120);
  if (ingredients.length === 0) return null;
  const mealType = typeof r.mealType === 'string' && r.mealType in MEAL_TYPE_ES ? (r.mealType as MealIdeasPantry['mealType']) : 'any';
  return { ingredients, strict: r.strict !== false, mealType };
}

export function sanitizeProfile(raw: unknown): MealIdeasProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const dietType = typeof r.dietType === 'string' && r.dietType in DIET_ES ? (r.dietType as MealIdeasProfile['dietType']) : undefined;
  const allergies = clean(r.allergies, 20);
  const goal = typeof r.goal === 'string' ? r.goal.slice(0, 40) : undefined;
  if (!dietType && allergies.length === 0 && !goal) return null;
  return { dietType, allergies, goal };
}

export function buildMealIdeasPrompt(input: {
  remaining: MealIdeasRemaining;
  preference?: string;
  pantry?: MealIdeasPantry | null;
  profile?: MealIdeasProfile | null;
}): string {
  const { remaining: r, preference, pantry, profile } = input;
  const budget = `${r.calories} kcal, ${r.protein}g protein, ${r.carbs}g carbs, ${r.fat}g fat, ${r.fiber}g fiber`;
  const lines: string[] = ['Output JSON immediately without extended thinking.'];

  if (pantry) {
    lines.push(
      `Generate 3 to 4 practical meal ideas for ${MEAL_TYPE_ES[pantry.mealType ?? 'any']} in Spanish home-cooking style, cooked from the user's fridge and pantry.`,
      `AVAILABLE INGREDIENTS (the user's fridge, freezer and pantry): ${pantry.ingredients.join(', ')}.`,
      pantry.strict
        ? 'Use ONLY the available ingredients plus basic staples (salt, pepper, water, olive oil, vinegar, dried herbs and spices). Do not add anything else; "missingIngredients" must be an empty array.'
        : 'Prefer the available ingredients. Each idea may add at most 2 ingredients the user does not have; list them in "missingIngredients" (basic staples like salt, oil or spices do not count).',
      `Try to fit (without exceeding by much) the user's remaining daily budget: ${budget}. If the budget is small, propose lighter portions.`
    );
  } else {
    lines.push(
      `Generate 3 to 4 practical, delicious whole-food meal ideas in Spanish-style home cooking (cocina casera española / mediterránea) tailored to fit this remaining daily macro budget: ${budget}.`
    );
  }

  if (profile?.dietType && profile.dietType !== 'omnivore') {
    lines.push(`The user's diet is ${DIET_ES[profile.dietType]}: every idea MUST comply.`);
  }
  if (profile?.allergies && profile.allergies.length > 0) {
    lines.push(`NEVER include these (allergies/intolerances): ${profile.allergies.join(', ')}.`);
  }
  if (profile?.goal) {
    lines.push(`User goal: ${profile.goal}. Favor high protein.`);
  }

  const trimmed = (preference ?? '').trim();
  if (trimmed) {
    lines.push(`USER PREFERENCE NOTES (honor closely): "${trimmed.replace(/"/g, "'").slice(0, 400)}".`);
  } else if (!pantry) {
    lines.push('Include a practical mix of high-protein Spanish/Mediterranean home-cooking staples and quick whole-food meals.');
  }

  lines.push(
    'Write all meal titles, summaries, steps and ingredient names in Spanish (Spain).',
    'Decompose each meal idea into non-overlapping whole-food/ingredient components with realistic gram weights.',
    'For each idea provide: title (non-empty string), prepMinutes (number >= 0), summary (short 1-sentence description), steps (2 to 6 short cooking steps in Spanish), missingIngredients (array of strings, may be empty), and items[] where each item MUST have name, grams (>0), per100g (calories, protein, carbs, fat, fiber in g), and microsPer100g (sodiumMg, potassiumMg, calciumMg, ironMg, magnesiumMg, zincMg, vitaminAMcg, vitaminCMg, vitaminDMcg, vitaminB6Mg, vitaminB12Mcg, folateMcg, sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG per 100g).',
    'Always estimate non-zero vitamins, minerals, and extended nutrients in microsPer100g; only omit keys equal to 0.',
    'Return ONLY compact JSON matching this schema:',
    '{"ideas":[{"title":"Tortilla francesa con espinacas y pan","prepMinutes":10,"summary":"Cena rápida alta en proteína.","steps":["Bate los huevos con sal.","Saltea las espinacas en una sartén con un poco de aceite.","Añade el huevo y cuaja a fuego medio."],"missingIngredients":[],"items":[{"name":"Huevo","grams":120,"per100g":{"calories":143,"protein":12.6,"carbs":0.7,"fat":9.5,"fiber":0},"microsPer100g":{"sodiumMg":142,"potassiumMg":138,"ironMg":1.8,"vitaminB12Mcg":0.9,"saturatedFatG":3.1,"cholesterolMg":372}}]}]}'
  );

  return lines.join('\n');
}
