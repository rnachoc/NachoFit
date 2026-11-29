import type { SessionExercise, WorkoutSet } from '@/types/training';

/**
 * Doble progresión:
 *  1. Con un peso fijo, sube repeticiones sesión a sesión dentro del rango
 *     [repMin, repMax].
 *  2. Cuando TODAS las series de trabajo llegan a repMax, sube el peso en
 *     `weightIncrementKg` y vuelve a repMin.
 */
export type ProgressionKind = 'start' | 'increase' | 'hold' | 'bodyweight-max';

export interface ProgressionSuggestion {
  kind: ProgressionKind;
  /** Peso sugerido para las series de trabajo (null = peso corporal / sin datos). */
  weightKg: number | null;
  /** Repeticiones objetivo por serie. */
  targetReps: number[];
  message: string;
}

type Scheme = Pick<SessionExercise, 'repMin' | 'repMax' | 'weightIncrementKg' | 'targetSets'>;

export function roundToIncrement(value: number, increment = 0.25): number {
  if (increment <= 0) return Math.round(value * 100) / 100;
  return Math.round(Math.round(value / increment) * increment * 100) / 100;
}

function fmt(kg: number): string {
  return Number.isInteger(kg) ? String(kg) : String(kg).replace('.', ',');
}

export function suggestNextSession(scheme: Scheme, lastSets: WorkoutSet[]): ProgressionSuggestion {
  const done = lastSets.filter((s) => s.completed && (s.reps ?? 0) > 0);
  const targetSets = Math.max(1, scheme.targetSets);

  if (done.length === 0) {
    return {
      kind: 'start',
      weightKg: null,
      targetReps: Array(targetSets).fill(scheme.repMin),
      message: `Primera vez: elige un peso con el que puedas hacer ${scheme.repMin}–${scheme.repMax} reps con buena técnica.`,
    };
  }

  const topWeight = Math.max(...done.map((s) => s.weightKg ?? 0));
  const working = done.filter((s) => (s.weightKg ?? 0) === topWeight);
  const allAtTop = working.length >= targetSets && working.every((s) => (s.reps ?? 0) >= scheme.repMax);

  if (topWeight <= 0) {
    if (allAtTop) {
      return {
        kind: 'bodyweight-max',
        weightKg: null,
        targetReps: Array(targetSets).fill(scheme.repMax),
        message: `Todas las series a ${scheme.repMax} reps: añade lastre o pasa a una variante más difícil.`,
      };
    }
    const targets = Array.from({ length: targetSets }, (_, i) =>
      Math.min(scheme.repMax, (working[i]?.reps ?? working[working.length - 1]?.reps ?? scheme.repMin) + 1)
    );
    return {
      kind: 'hold',
      weightKg: null,
      targetReps: targets,
      message: `Busca +1 rep por serie (objetivo: ${targets.join('/')}).`,
    };
  }

  if (allAtTop) {
    const next = roundToIncrement(topWeight + scheme.weightIncrementKg);
    return {
      kind: 'increase',
      weightKg: next,
      targetReps: Array(targetSets).fill(scheme.repMin),
      message: `¡Todas las series a ${scheme.repMax} reps! Sube a ${fmt(next)} kg y vuelve a ${scheme.repMin} reps.`,
    };
  }

  const targets = Array.from({ length: targetSets }, (_, i) => {
    const prev = working[i]?.reps ?? working[working.length - 1]?.reps ?? scheme.repMin;
    return Math.min(scheme.repMax, Math.max(scheme.repMin, prev + 1));
  });
  return {
    kind: 'hold',
    weightKg: topWeight,
    targetReps: targets,
    message: `Mantén ${fmt(topWeight)} kg y busca +1 rep por serie (objetivo: ${targets.join('/')}).`,
  };
}
