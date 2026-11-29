import React from 'react';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { getWeekdayKey } from '@/lib/nutrition/goals';
import { getTodayIsoDate } from '@/stores/logger-store';
import { createRoutine, addRoutineExercise } from '@/lib/training/repo';
import type { CustomRecipe } from '@/types/nutrition';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/plan',
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));

import MealPlanPage from '../plan/page';
import TrainingPage from '../entreno/page';
import OnboardingPage from '../bienvenida/page';

const recipe: CustomRecipe = {
  id: 'r1',
  name: 'Tortilla de patatas',
  ingredients: [],
  basis: 'perServing',
  totalGrams: 800,
  nutrientsPerBasis: { calories: 450, protein: 20, carbs: 30, fat: 28, fiber: 3 },
  micronutrientsPerBasis: {},
  defaultServings: 4,
  createdAt: 1,
};

describe('Páginas de Nacho Fit', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    push.mockReset();
  });

  it('Plan: añade una receta al día de hoy y la pasa al diario', async () => {
    await db.customRecipes.put(recipe);
    render(<MealPlanPage />);
    expect(await screen.findByText('Plan de comidas')).toBeInTheDocument();

    const addButtons = await screen.findAllByText('Añadir receta');
    await act(async () => {
      fireEvent.click(addButtons[1]); // Comida
    });
    await act(async () => {
      fireEvent.click(await screen.findByText('Tortilla de patatas'));
    });

    await waitFor(async () => {
      const entries = await db.mealPlanEntries.toArray();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ weekday: getWeekdayKey(getTodayIsoDate()), mealSlot: 'lunch', servings: 1 });
    });

    await act(async () => {
      fireEvent.click(await screen.findByLabelText('Más ración'));
    });
    await waitFor(async () => expect((await db.mealPlanEntries.toArray())[0].servings).toBe(1.5));

    await act(async () => {
      fireEvent.click(await screen.findByText('Al diario'));
    });
    await waitFor(async () => {
      const logs = await db.foodLogs.where('date').equals(getTodayIsoDate()).toArray();
      expect(logs).toHaveLength(1);
      expect(logs[0].nutritionSnapshot.calories).toBe(675);
    });
  });

  it('Entreno: muestra la rutina de hoy y empieza la sesión', async () => {
    const today = getWeekdayKey(getTodayIsoDate());
    const r = await createRoutine({ name: 'Torso', weekdays: [today] });
    await addRoutineExercise(r.id, { exerciseId: 'ex:barbell-bench-press', exerciseName: 'Press banca con barra' }, { sets: 4 });
    render(<TrainingPage />);
    expect((await screen.findAllByText('Torso')).length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.click(screen.getAllByText('Empezar')[0]);
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/entreno/sesion'));
    const [session] = await db.workoutSessions.toArray();
    expect(session).toMatchObject({ routineName: 'Torso', status: 'active' });
    expect(await db.workoutSets.where('sessionId').equals(session.id).count()).toBe(4);
  });

  it('Cuestionario: recorre los pasos, guarda el perfil, los objetivos y crea la rutina', async () => {
    localStorage.clear();
    render(<OnboardingPage />);
    expect(await screen.findByText(/conocerte/i)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Nacho'), { target: { value: 'Nacho' } });
    fireEvent.click(screen.getByRole('button', { name: /empezar/i }));
    fireEvent.click(await screen.findByText('Perder grasa'));
    // Avanza hasta el resumen
    for (let i = 0; i < 8; i++) {
      fireEvent.click(screen.getByRole('button', { name: /siguiente/i }));
    }
    const summary = await screen.findByTestId('onboarding-summary');
    expect(summary).toHaveTextContent(/Nacho, este es tu plan/);
    expect(summary).toHaveTextContent(/Torso \/ Pierna/);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /empezar con este plan/i }));
    });
    await waitFor(async () => {
      const goals = await db.userGoals.get('active');
      expect(goals?.athlete).toMatchObject({ name: 'Nacho', goal: 'lose_fat' });
      expect(goals?.dailyCalories).toBeGreaterThan(1500);
      expect(await db.workoutRoutines.count()).toBe(4);
    });
  });
});
