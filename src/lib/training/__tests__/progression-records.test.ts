import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import { roundToIncrement, suggestNextSession } from '../progression';
import { buildExerciseTimeline, computeExerciseRecords, detectRecords, estimateOneRepMax } from '../records';
import {
  addRoutineExercise,
  applyProgressionToSession,
  createRoutine,
  finishSession,
  getLastCompletedSetsForExercise,
  getSessionSets,
  setSetCompleted,
  startSession,
  updateSet,
} from '../repo';
import type { WorkoutSet } from '@/types/training';

let seq = 0;
function set(p: Partial<WorkoutSet> & { weightKg: number | null; reps: number | null }): WorkoutSet {
  seq++;
  return {
    id: `s${seq}`,
    sessionId: p.sessionId ?? 'sess',
    sessionExerciseId: 'se',
    exerciseId: 'ex:barbell-bench-press',
    date: p.date ?? '2026-11-01',
    setIndex: p.setIndex ?? 0,
    rpe: null,
    completed: p.completed ?? true,
    completedAt: p.completedAt ?? seq,
    createdAt: seq,
    updatedAt: seq,
    ...p,
  };
}

const scheme = { repMin: 8, repMax: 12, weightIncrementKg: 2.5, targetSets: 3 };

describe('Doble progresión', () => {
  it('sin historial pide elegir un peso dentro del rango', () => {
    const s = suggestNextSession(scheme, []);
    expect(s.kind).toBe('start');
    expect(s.weightKg).toBeNull();
  });

  it('si no todas las series llegan al máximo, mantiene peso y pide +1 rep', () => {
    const s = suggestNextSession(scheme, [
      set({ weightKg: 60, reps: 12 }),
      set({ weightKg: 60, reps: 10 }),
      set({ weightKg: 60, reps: 9 }),
    ]);
    expect(s).toMatchObject({ kind: 'hold', weightKg: 60, targetReps: [12, 11, 10] });
    expect(s.message).toContain('Mantén 60 kg');
  });

  it('cuando todas las series llegan a repMax sube el peso y vuelve a repMin', () => {
    const s = suggestNextSession(scheme, [
      set({ weightKg: 60, reps: 12 }),
      set({ weightKg: 60, reps: 12 }),
      set({ weightKg: 60, reps: 13 }),
    ]);
    expect(s).toMatchObject({ kind: 'increase', weightKg: 62.5, targetReps: [8, 8, 8] });
    expect(s.message).toContain('62,5 kg');
  });

  it('no sube si faltan series de trabajo al peso máximo', () => {
    const s = suggestNextSession(scheme, [set({ weightKg: 60, reps: 12 }), set({ weightKg: 60, reps: 12 })]);
    expect(s.kind).toBe('hold');
  });

  it('en ejercicios de peso corporal progresa en reps y luego pide lastre', () => {
    expect(suggestNextSession(scheme, [set({ weightKg: null, reps: 9 })]).targetReps[0]).toBe(10);
    const max = suggestNextSession({ ...scheme, targetSets: 1 }, [set({ weightKg: 0, reps: 12 })]);
    expect(max.kind).toBe('bodyweight-max');
  });

  it('redondea al incremento de discos', () => {
    expect(roundToIncrement(62.4)).toBe(62.5);
    expect(roundToIncrement(61.1)).toBe(61);
  });

  it('aplicar la sugerencia rellena solo las series pendientes y se guarda', async () => {
    await db.delete();
    await db.open();
    const routine = await createRoutine({ name: 'Empuje' });
    await addRoutineExercise(routine.id, { exerciseId: 'ex:bench', exerciseName: 'Press banca' }, { sets: 3 });
    const first = await startSession({ routineId: routine.id, date: '2026-11-20' });
    for (const s of await getSessionSets(first.id)) {
      await updateSet(s.id, { weightKg: 60, reps: 12 });
      await setSetCompleted(s.id, true);
    }
    await finishSession(first.id);

    const second = await startSession({ routineId: routine.id, date: '2026-11-27' });
    const sets = await getSessionSets(second.id);
    await updateSet(sets[0].id, { weightKg: 60, reps: 12 });
    await setSetCompleted(sets[0].id, true);
    const prev = await getLastCompletedSetsForExercise('ex:bench', second.id);
    const suggestion = suggestNextSession({ ...second.exercises[0] }, prev);
    expect(suggestion.kind).toBe('increase');
    await applyProgressionToSession(second.id, second.exercises[0].id, suggestion);
    const after = await getSessionSets(second.id);
    expect(after.map((s) => [s.weightKg, s.reps, s.completed])).toEqual([
      [60, 12, true],
      [62.5, 8, false],
      [62.5, 8, false],
    ]);
  });
});

describe('Récords personales', () => {
  beforeEach(() => {
    seq = 0;
  });

  it('calcula el 1RM estimado con Epley', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBe(133.3);
    expect(estimateOneRepMax(null, 10)).toBe(0);
  });

  it('detecta récords solo frente a series anteriores', () => {
    const history = [
      set({ weightKg: 80, reps: 8, date: '2026-11-01' }),
      set({ weightKg: 85, reps: 5, date: '2026-11-08' }),
    ];
    const better = set({ weightKg: 85, reps: 7, date: '2026-11-15' });
    expect(detectRecords(better, [...history, better])).toEqual(['e1rm', 'reps']); // 85×7=595 < 80×8=640: no es récord de volumen
    const bigVolume = set({ weightKg: 80, reps: 9, date: '2026-11-15' });
    expect(detectRecords(bigVolume, [...history, bigVolume])).toEqual(['e1rm', 'reps', 'volume']); // e1RM 104 > 101,3

    const heavier = set({ weightKg: 90, reps: 2, date: '2026-11-15' });
    expect(detectRecords(heavier, [...history, heavier])).toEqual(['weight']);

    const equal = set({ weightKg: 85, reps: 5, date: '2026-11-15' });
    expect(detectRecords(equal, [...history, equal])).toEqual([]);

    // La primera vez que haces un ejercicio no hay "récord" (no hay con qué comparar)
    const firstEver = set({ weightKg: 50, reps: 10 });
    expect(detectRecords(firstEver, [firstEver])).toEqual([]);
    // Las series no completadas no cuentan
    expect(detectRecords(set({ weightKg: 200, reps: 1, completed: false, date: '2026-12-01' }), history)).toEqual([]);
  });

  it('resume récords y construye la línea temporal por sesión', () => {
    const sets = [
      set({ sessionId: 'a', date: '2026-11-01', weightKg: 80, reps: 8, setIndex: 0 }),
      set({ sessionId: 'a', date: '2026-11-01', weightKg: 80, reps: 7, setIndex: 1 }),
      set({ sessionId: 'b', date: '2026-11-08', weightKg: 85, reps: 6, setIndex: 0 }),
      set({ sessionId: 'b', date: '2026-11-08', weightKg: null, reps: null, completed: false, setIndex: 1 }),
    ];
    const r = computeExerciseRecords(sets);
    expect(r.heaviest?.value).toBe(85);
    expect(r.bestE1rm?.value).toBe(estimateOneRepMax(85, 6));
    expect(r.bestSessionVolume).toMatchObject({ value: 1200, sessionId: 'a' });
    expect(r.totalSessions).toBe(2);
    expect(r.totalSets).toBe(3);

    const timeline = buildExerciseTimeline(sets);
    expect(timeline.map((p) => [p.date, p.topWeight, p.volume, p.sets.length])).toEqual([
      ['2026-11-01', 80, 1200, 2],
      ['2026-11-08', 85, 510, 1],
    ]);
  });
});
