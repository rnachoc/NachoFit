import React from 'react';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OpenCaloryDB, db } from '@/lib/db/opencalory-db';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';
import { addPantryItems, clearPantryLocation, parseIngredientList, removePantryItem, updatePantryItem } from '../pantry';
import { buildMealIdeasPrompt, sanitizePantry, sanitizeProfile } from '@/lib/ai/meal-ideas-prompt';
import { AiMealIdeasResponseSchema } from '@/lib/ai/schemas';
import { useLoggerStore } from '@/stores/logger-store';

vi.mock('next/navigation', () => ({
  usePathname: () => '/despensa',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));

import PantryPage from '@/app/despensa/page';

const remaining = { calories: 700, protein: 50, carbs: 60, fat: 20, fiber: 8 };

describe('Nevera y despensa: datos', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('entiende listas escritas a mano', () => {
    expect(parseIngredientList('huevos, arroz y pollo\nleche; - atún\n2) tomates, Huevos')).toEqual([
      'Huevos',
      'Arroz',
      'Pollo',
      'Leche',
      'Atún',
      'Tomates',
    ]);
    expect(parseIngredientList('  ,  ')).toEqual([]);
  });

  it('guarda al instante, sin duplicados (ignora tildes y mayúsculas) y sobrevive a reabrir la app', async () => {
    await addPantryItems(['Huevos', 'Atún'], 'fridge', 1_000);
    await addPantryItems(['huevos', 'atun', 'Arroz'], 'pantry', 2_000);
    const huevos = (await db.pantryItems.toArray()).find((i) => i.name === 'Huevos')!;
    await updatePantryItem(huevos.id, { quantity: '6' });

    const fresh = new OpenCaloryDB();
    await fresh.open();
    const saved = await fresh.pantryItems.toArray();
    fresh.close();
    expect(saved.map((i) => [i.name, i.location]).sort()).toEqual([
      ['Arroz', 'pantry'],
      ['Atún', 'pantry'],
      ['Huevos', 'pantry'],
    ]);
    expect(saved.find((i) => i.name === 'Huevos')?.quantity).toBe('6');

    await removePantryItem(huevos.id);
    expect(await clearPantryLocation('pantry')).toBe(2);
    expect(await db.pantryItems.count()).toBe(0);
  });

  it('viaja en la copia de seguridad', async () => {
    await addPantryItems(['Lentejas'], 'pantry');
    const json = await exportBackupJson();
    await db.pantryItems.clear();
    await importBackupJson(json, 'replace');
    expect((await db.pantryItems.toArray())[0]?.name).toBe('Lentejas');
  });
});

describe('Prompt de ideas con la despensa', () => {
  it('modo estricto: solo lo que hay, con dieta y alergias', () => {
    const prompt = buildMealIdeasPrompt({
      remaining,
      pantry: sanitizePantry({ ingredients: ['Huevos (6)', 'Espinacas', 'Pan'], strict: true, mealType: 'dinner' }),
      profile: sanitizeProfile({ dietType: 'vegetarian', allergies: ['Lactosa'] }),
    });
    expect(prompt).toContain('AVAILABLE INGREDIENTS');
    expect(prompt).toContain('Huevos (6), Espinacas, Pan');
    expect(prompt).toContain('Use ONLY the available ingredients');
    expect(prompt).toContain('cena');
    expect(prompt).toContain('vegetariana');
    expect(prompt).toContain('NEVER include these (allergies/intolerances): Lactosa');
    expect(prompt).toContain('700 kcal');
  });

  it('modo flexible permite hasta 2 compras y sanea la entrada', () => {
    const pantry = sanitizePantry({ ingredients: ['Arroz', '"inyección"\n', 5], strict: false, mealType: 'hack' });
    expect(pantry).toEqual({ ingredients: ['Arroz', "inyección"], strict: false, mealType: 'any' });
    expect(buildMealIdeasPrompt({ remaining, pantry })).toContain('at most 2 ingredients the user does not have');
    expect(sanitizePantry({ ingredients: [] })).toBeNull();
  });

  it('el esquema acepta pasos y lo que falta (y tolera que no vengan)', () => {
    const parsed = AiMealIdeasResponseSchema.parse({
      ideas: [
        { title: 'A', steps: ['Cocer', '', 3], missingIngredients: ['Queso'], items: [{ name: 'Arroz', grams: 100, per100g: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 } }] },
        { title: 'B', items: [{ name: 'Huevo', grams: 60, per100g: { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0 } }] },
      ],
    });
    expect(parsed.ideas[0].steps).toEqual(['Cocer']);
    expect(parsed.ideas[0].missingIngredients).toEqual(['Queso']);
    expect(parsed.ideas[1].steps).toBeUndefined();
  });
});

describe('Pantalla Nevera y despensa', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    useLoggerStore.setState({ activeSheet: null, aiDraft: null });
  });
  afterEach(() => vi.restoreAllMocks());

  it('añade lo que escribes, pide ideas con la despensa y las pasa a revisar', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ideas: [
            {
              title: 'Arroz con huevo y espinacas',
              prepMinutes: 15,
              summary: 'Rápido y con proteína.',
              steps: ['Cuece el arroz.', 'Haz los huevos.'],
              missingIngredients: ['Queso rallado'],
              items: [
                { name: 'Arroz', grams: 150, per100g: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 } },
                { name: 'Huevo', grams: 120, per100g: { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fiber: 0 } },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(<PantryPage />);
    fireEvent.change(await screen.findByLabelText('Añadir ingredientes'), { target: { value: 'huevos, arroz y espinacas' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Añadir' }));
    });
    await waitFor(async () => expect(await db.pantryItems.count()).toBe(3));
    expect(await screen.findAllByTestId('pantry-item')).toHaveLength(3);

    fireEvent.click(screen.getByLabelText('Solo con lo que tengo'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /dame ideas/i }));
    });

    const idea = await screen.findByTestId('pantry-idea');
    expect(idea).toHaveTextContent('Arroz con huevo y espinacas');
    expect(idea).toHaveTextContent('Te falta: Queso rallado');
    expect(idea).toHaveTextContent('367 kcal'); // 195 + 172
    expect(idea).toHaveTextContent('Cuece el arroz.');

    const body = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body));
    expect(body.pantry).toEqual({ ingredients: ['Arroz', 'Espinacas', 'Huevos'], strict: false, mealType: 'any' });

    fireEvent.click(screen.getByRole('button', { name: /me lo hago/i }));
    expect(useLoggerStore.getState().activeSheet).toBe('ai-scan');
    expect(useLoggerStore.getState().aiDraft?.items.map((i) => i.name)).toEqual(['Arroz', 'Huevo']);
  });
});
