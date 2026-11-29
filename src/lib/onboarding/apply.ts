import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS } from '@/lib/nutrition/goals';
import { buildRoutineExercise, createRoutine, nextUpdatedAt } from '@/lib/training/repo';
import type { AthleteProfile } from '@/types/athlete';
import type { UserGoals } from '@/types/nutrition';
import { computeNutritionTargets, type NutritionTargets } from './nutrition-targets';
import { generateRoutines, type GeneratedRoutine } from './routine-generator';

/** Marca en `notes` de las rutinas creadas por el cuestionario. */
export const GENERATED_ROUTINE_NOTE = 'Generada por Nacho Fit a partir de tu perfil.';

export const ONBOARDING_SKIP_KEY = 'nachofit_onboarding_skipped';

export interface OnboardingResult {
  targets: NutritionTargets;
  splitLabel: string;
  routines: GeneratedRoutine[];
}

export function previewOnboarding(profile: AthleteProfile): OnboardingResult {
  const targets = computeNutritionTargets(profile);
  const { splitLabel, routines } = generateRoutines(profile);
  return { targets, splitLabel, routines };
}

/**
 * Guarda el perfil y lo que se deriva de él. Cada escritura pasa por Dexie
 * (y por el middleware de sync), así que queda persistido y sincronizado.
 */
export async function applyOnboarding(
  profile: AthleteProfile,
  options: { createRoutines?: boolean; now?: number } = {}
): Promise<OnboardingResult> {
  const now = options.now ?? Date.now();
  const result = previewOnboarding(profile);
  const { targets } = result;

  await db.transaction('rw', db.userGoals, async () => {
    const existing = await db.userGoals.get('active');
    const next: UserGoals = {
      id: 'active',
      micronutrientTargets: existing?.micronutrientTargets ?? { ...DEFAULT_RDA_MICROS },
      mealSlots: existing?.mealSlots ?? [],
      ...existing,
      dailyCalories: targets.dailyCalories,
      proteinG: targets.proteinG,
      carbsG: targets.carbsG,
      fatG: targets.fatG,
      fiberG: targets.fiberG,
      targetMode: 'calculator',
      goalDeltaKcal: targets.goalDeltaKcal,
      weeklyCyclingEnabled: false,
      weightUnit: existing?.weightUnit ?? 'kg',
      profile: {
        sex: profile.sex,
        age: profile.age,
        weightKg: profile.weightKg,
        heightCm: profile.heightCm,
        activityMultiplier: targets.activityMultiplier,
        goalDeltaKcal: targets.goalDeltaKcal,
        proteinPerKg: targets.proteinPerKg,
      },
      athlete: { ...profile, onboardedAt: profile.onboardedAt || now },
      updatedAt: nextUpdatedAt(existing?.updatedAt, now),
    };
    await db.userGoals.put(next);
  });

  // Peso inicial al historial si aún no hay ninguno.
  if ((await db.weightLogs.count()) === 0) {
    const today = new Date(now);
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await db.weightLogs.put({
      id: `onboarding-${iso}`,
      date: iso,
      weightKg: profile.weightKg,
      source: 'manual',
      note: 'Peso inicial (cuestionario)',
      recordedAt: today.toISOString(),
      createdAt: now,
      updatedAt: now,
    });
  }

  if (options.createRoutines !== false) {
    const previous = (await db.workoutRoutines.toArray()).filter((r) => r.notes === GENERATED_ROUTINE_NOTE);
    if (previous.length > 0) await db.workoutRoutines.bulkDelete(previous.map((r) => r.id));
    for (const r of result.routines) {
      await createRoutine({
        name: r.name,
        weekdays: r.weekdays,
        notes: GENERATED_ROUTINE_NOTE,
        exercises: r.exercises.map(({ exerciseId, exerciseName, ...scheme }) =>
          buildRoutineExercise({ exerciseId, exerciseName }, scheme)
        ),
      });
    }
  }

  try {
    window.localStorage?.removeItem(ONBOARDING_SKIP_KEY);
  } catch {
    // sin almacenamiento
  }
  return result;
}
