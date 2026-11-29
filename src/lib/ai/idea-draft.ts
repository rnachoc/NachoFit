import { generateId } from '@/lib/db/opencalory-db';
import { useLoggerStore, type AiDraftItem } from '@/stores/logger-store';
import type { AiMealIdea } from '@/lib/ai/schemas';
import type { UserGoals } from '@/types/nutrition';

/**
 * Lleva una idea de comida a la hoja de revisión de la IA (ai-scan), donde el
 * usuario ajusta gramos y la registra en el diario.
 */
export function openIdeaForReview(idea: AiMealIdea): void {
  const items: AiDraftItem[] = idea.items.map((it) => ({
    id: generateId(),
    name: it.name || 'Ingrediente',
    grams: typeof it.grams === 'number' && it.grams > 0 ? it.grams : 100,
    per100g: {
      calories: it.per100g?.calories ?? 0,
      protein: it.per100g?.protein ?? 0,
      carbs: it.per100g?.carbs ?? 0,
      fat: it.per100g?.fat ?? 0,
      fiber: it.per100g?.fiber ?? 0,
    },
    microsPer100g: it.microsPer100g ? { ...it.microsPer100g } : {},
    verifiedSource: null,
  }));
  const store = useLoggerStore.getState();
  store.setAiDraft({ imageDataUrl: null, contextPrompt: idea.title, items });
  store.openSheet('ai-scan');
}

/** Datos del perfil que la IA debe respetar (dieta y alergias). */
export function profileForAi(goals: UserGoals | undefined | null) {
  const a = goals?.athlete;
  if (!a) return undefined;
  return { dietType: a.dietType, allergies: a.allergies, goal: a.goal };
}

export function ideaTotals(idea: Pick<AiMealIdea, 'items'>) {
  return idea.items.reduce(
    (acc, it) => {
      const f = (it.grams ?? 0) / 100;
      return {
        calories: acc.calories + (it.per100g?.calories ?? 0) * f,
        protein: acc.protein + (it.per100g?.protein ?? 0) * f,
      };
    },
    { calories: 0, protein: 0 }
  );
}
