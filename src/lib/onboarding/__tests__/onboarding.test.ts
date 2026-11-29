import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { OpenCaloryDB, db } from '@/lib/db/opencalory-db';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';
import { activityMultiplier, computeNutritionTargets, mifflinStJeor } from '../nutrition-targets';
import { EXERCISE_LIBRARY, availableOptions, generateRoutines } from '../routine-generator';
import { GENERATED_ROUTINE_NOTE, applyOnboarding } from '../apply';
import type { AthleteProfile } from '@/types/athlete';

const base: AthleteProfile = {
  name: 'Nacho',
  goal: 'lose_fat',
  pace: 'moderate',
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 85,
  dailyActivity: 'light',
  experience: 'intermediate',
  trainingDays: ['mon', 'tue', 'thu', 'fri'],
  sessionMinutes: 60,
  equipment: 'full_gym',
  limitations: [],
  dietType: 'omnivore',
  mealsPerDay: 4,
  allergies: [],
  onboardedAt: 0,
};

const catalogIds = new Set(
  (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../public/data/exercises.json'), 'utf8')).exercises as Array<{ id: string }>).map((e) => e.id)
);

describe('Cálculo de objetivos de dieta', () => {
  it('usa Mifflin-St Jeor', () => {
    expect(mifflinStJeor(base)).toBe(1830); // 850 + 1125 − 150 + 5
    expect(mifflinStJeor({ ...base, sex: 'female' })).toBe(1664);
  });

  it('suma el volumen de entreno a la actividad diaria', () => {
    expect(activityMultiplier(base)).toBeCloseTo(1.32 + 4 * 0.035, 3);
    expect(activityMultiplier({ ...base, trainingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], sessionMinutes: 120 })).toBeCloseTo(1.57, 3);
  });

  it('crea déficit para perder grasa con proteína alta y macros que cuadran', () => {
    const t = computeNutritionTargets(base);
    expect(t.goalDeltaKcal).toBeLessThan(-300);
    expect(t.weeklyChangeKg).toBeLessThan(0);
    expect(t.proteinG).toBe(185); // 85 kg × 2,2
    const kcalFromMacros = t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
    expect(Math.abs(kcalFromMacros - t.dailyCalories)).toBeLessThan(25);
    expect(t.explanation.length).toBeGreaterThan(1);
  });

  it('crea superávit para ganar músculo y respeta mínimos', () => {
    expect(computeNutritionTargets({ ...base, goal: 'gain_muscle' }).goalDeltaKcal).toBeGreaterThan(150);
    const tiny = computeNutritionTargets({ ...base, sex: 'female', weightKg: 45, heightCm: 150, age: 60, dailyActivity: 'sedentary', trainingDays: [], pace: 'fast' });
    expect(tiny.dailyCalories).toBeGreaterThanOrEqual(1200);
  });
});

describe('Generador de rutinas', () => {
  it('todos los ejercicios de la biblioteca existen en el catálogo local', () => {
    for (const list of Object.values(EXERCISE_LIBRARY)) {
      for (const ex of list) expect(catalogIds.has(ex.id), ex.id).toBe(true);
    }
  });

  it.each([
    [2, ['Cuerpo completo A', 'Cuerpo completo B']],
    [3, ['Cuerpo completo A', 'Cuerpo completo B', 'Cuerpo completo C']],
    [4, ['Torso A', 'Pierna A', 'Torso B', 'Pierna B']],
    [5, ['Torso A', 'Pierna A', 'Empuje', 'Tirón', 'Pierna']],
    [6, ['Empuje', 'Tirón', 'Pierna', 'Empuje B', 'Tirón B', 'Pierna B']],
  ])('elige la división adecuada para %i días', (n, names) => {
    const days = (['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const).slice(0, n);
    const { routines } = generateRoutines({ ...base, trainingDays: [...days] });
    expect(routines.map((r) => r.name)).toEqual(names);
    expect(routines.map((r) => r.weekdays[0])).toEqual([...days]);
  });

  it('respeta material, lesiones, duración y no repite ejercicios en un día', () => {
    for (const equipment of ['full_gym', 'basic_gym', 'home_dumbbells', 'bodyweight'] as const) {
      for (const limitations of [[], ['knee', 'lower_back', 'shoulder']] as const) {
        const profile = { ...base, equipment, limitations: [...limitations] };
        const { routines } = generateRoutines(profile);
        for (const r of routines) {
          expect(r.exercises.length).toBeGreaterThanOrEqual(3);
          expect(r.exercises.length).toBeLessThanOrEqual(5);
          expect(new Set(r.exercises.map((e) => e.exerciseId)).size).toBe(r.exercises.length);
          for (const e of r.exercises) {
            const libs = Object.values(EXERCISE_LIBRARY).flat().filter((x) => x.id === e.exerciseId);
            const ok = libs.some(
              (lib) =>
                lib.equipment.includes(equipment) &&
                !(lib.avoid?.some((l) => (limitations as readonly string[]).includes(l)) ?? false)
            );
            expect(ok, `${e.exerciseId} con ${equipment}`).toBe(true);
            expect(e.repMax).toBeGreaterThanOrEqual(e.repMin);
          }
        }
      }
    }
  });

  it('peso muerto solo con objetivo de fuerza y dominadas desde intermedio', () => {
    expect(availableOptions('hinge', base).some((e) => e.id === 'ex:barbell-deadlift')).toBe(false);
    expect(availableOptions('hinge', { ...base, goal: 'strength' }).some((e) => e.id === 'ex:barbell-deadlift')).toBe(true);
    expect(availableOptions('vPull', { ...base, experience: 'beginner' }).some((e) => e.id === 'ex:pullups')).toBe(false);
  });

  it('fuerza: el primer básico va a 3-6 repeticiones con descanso largo', () => {
    const { routines } = generateRoutines({ ...base, goal: 'strength' });
    expect(routines[0].exercises[0]).toMatchObject({ repMin: 3, repMax: 6, restSec: 180 });
  });
});

describe('Aplicar el cuestionario', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('guarda perfil, objetivos, peso inicial y rutinas de forma persistente y sincronizable', async () => {
    const res = await applyOnboarding(base, { now: 1_000 });
    const fresh = new OpenCaloryDB();
    await fresh.open();
    const goals = await fresh.userGoals.get('active');
    const routines = await fresh.workoutRoutines.toArray();
    const weights = await fresh.weightLogs.toArray();
    fresh.close();

    expect(goals?.athlete).toMatchObject({ goal: 'lose_fat', experience: 'intermediate', onboardedAt: 1_000 });
    expect(goals?.dailyCalories).toBe(res.targets.dailyCalories);
    expect(goals?.proteinG).toBe(res.targets.proteinG);
    expect(goals?.updatedAt).toBeGreaterThan(0);
    expect(weights[0]).toMatchObject({ weightKg: 85 });
    expect(routines).toHaveLength(4);
    expect(routines.every((r) => r.notes === GENERATED_ROUTINE_NOTE && r.exercises.length > 0)).toBe(true);
  });

  it('al repetirlo reemplaza solo las rutinas generadas y conserva las propias', async () => {
    await applyOnboarding(base);
    await db.workoutRoutines.put({ id: 'mine', name: 'Mi rutina', weekdays: ['sun'], exercises: [], createdAt: 1, updatedAt: 1 });
    await applyOnboarding({ ...base, trainingDays: ['mon', 'wed', 'fri'] });
    const names = (await db.workoutRoutines.toArray()).map((r) => r.name).sort();
    expect(names).toEqual(['Cuerpo completo A', 'Cuerpo completo B', 'Cuerpo completo C', 'Mi rutina']);
  });

  it('el perfil viaja en la copia de seguridad', async () => {
    await applyOnboarding(base);
    const json = await exportBackupJson();
    await db.userGoals.clear();
    await importBackupJson(json, 'replace');
    expect((await db.userGoals.get('active'))?.athlete?.equipment).toBe('full_gym');
  });
});
