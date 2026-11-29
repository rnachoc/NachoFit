import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenCaloryDB, db } from '@/lib/db/opencalory-db';
import {
  addExerciseToSession,
  addRoutineExercise,
  addSet,
  createCustomExercise,
  createRoutine,
  deleteSession,
  finishSession,
  getActiveSession,
  getLastCompletedSetsForExercise,
  getSessionSets,
  moveRoutineExercise,
  nextUpdatedAt,
  patchRoutineExercise,
  setSetCompleted,
  startSession,
  updateSessionExerciseNotes,
  updateSessionNotes,
  updateSet,
} from '../repo';

/** Abre una conexión NUEVA a la misma base, como si la app se hubiera cerrado y reabierto. */
async function reopen(): Promise<OpenCaloryDB> {
  const fresh = new OpenCaloryDB();
  await fresh.open();
  return fresh;
}

describe('Entreno: cada acción queda guardada en IndexedDB', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('migra una base v2 existente a la última versión sin perder comidas, peso ni fijados', async () => {
    db.close();
    await Dexie.delete('openCaloryDB');

    const v2 = new Dexie('openCaloryDB');
    v2.version(1).stores({
      foodLogs: 'id, date, mealSlot, foodId, createdAt',
      foodsCache: 'id, barcode, source, name, updatedAt',
      customRecipes: 'id, name, createdAt',
      userGoals: 'id, updatedAt',
    });
    v2.version(2).stores({
      weightLogs: 'id, date, createdAt, updatedAt',
      pinnedFoods: 'id, kind, pinnedAt',
      tombstones: 'id, tableName, deletedAt',
    });
    await v2.open();
    await v2.table('foodLogs').put({
      id: 'old-log',
      date: '2026-11-01',
      mealSlot: 'lunch',
      foodId: 'staple:rice',
      name: 'Arroz',
      source: 'staple',
      amount: 200,
      unit: 'g',
      nutritionSnapshot: { calories: 260, protein: 5, carbs: 56, fat: 1, fiber: 1, micros: {} },
      createdAt: 1,
    });
    await v2.table('weightLogs').put({
      id: 'old-w',
      date: '2026-11-01',
      weightKg: 80,
      source: 'manual',
      recordedAt: '2026-11-01T07:00:00.000Z',
      createdAt: 1,
      updatedAt: 1,
    });
    await v2.table('pinnedFoods').put({ id: 'food:x', kind: 'food', refId: 'x', pinnedAt: 1 });
    v2.close();

    await db.open();
    expect(db.verno).toBe(4);
    expect(await db.pantryItems.count()).toBe(0);
    expect((await db.foodLogs.get('old-log'))?.name).toBe('Arroz');
    expect((await db.weightLogs.get('old-w'))?.weightKg).toBe(80);
    expect(await db.pinnedFoods.count()).toBe(1);
    // Las tablas nuevas existen y están vacías
    expect(await db.workoutRoutines.count()).toBe(0);
    expect(await db.workoutSets.count()).toBe(0);
    expect(await db.mealPlanEntries.count()).toBe(0);
  });

  it('guarda rutina, sesión, series, repeticiones, peso, RPE y notas en cada acción', async () => {
    const routine = await createRoutine({ name: 'Empuje', weekdays: ['mon', 'thu'] });
    await addRoutineExercise(routine.id, { exerciseId: 'ex:barbell-bench-press', exerciseName: 'Press banca con barra' }, { sets: 2, repMin: 6, repMax: 10 });
    await addRoutineExercise(routine.id, { exerciseId: 'ex:side-lateral-raise', exerciseName: 'Elevaciones laterales' }, { sets: 1 });
    const bench = (await db.workoutRoutines.get(routine.id))!.exercises[0];
    await patchRoutineExercise(routine.id, bench.id, { restSec: 180 });
    await moveRoutineExercise(routine.id, bench.id, 1);

    let check = await reopen();
    const savedRoutine = await check.workoutRoutines.get(routine.id);
    check.close();
    expect(savedRoutine?.weekdays).toEqual(['mon', 'thu']);
    expect(savedRoutine?.exercises.map((e) => e.exerciseName)).toEqual(['Elevaciones laterales', 'Press banca con barra']);
    expect(savedRoutine?.exercises[1]).toMatchObject({ sets: 2, repMin: 6, repMax: 10, restSec: 180 });

    const session = await startSession({ routineId: routine.id, date: '2026-11-30', now: 1_000 });
    const sets = await getSessionSets(session.id);
    expect(sets).toHaveLength(3);
    const benchSet = sets.find((s) => s.exerciseId === 'ex:barbell-bench-press')!;

    await updateSet(benchSet.id, { weightKg: 82.5, reps: 8, rpe: 8.5, note: 'Buena' });
    await setSetCompleted(benchSet.id, true, 2_000);
    await updateSessionNotes(session.id, 'Dormí poco');
    const benchSessionEx = session.exercises.find((e) => e.exerciseId === 'ex:barbell-bench-press')!;
    await updateSessionExerciseNotes(session.id, benchSessionEx.id, 'Agarre medio');

    // "Cierro la app" a mitad de sesión: todo sigue ahí
    check = await reopen();
    const savedSet = await check.workoutSets.get(benchSet.id);
    const savedSession = await check.workoutSessions.get(session.id);
    check.close();
    expect(savedSet).toMatchObject({ weightKg: 82.5, reps: 8, rpe: 8.5, note: 'Buena', completed: true, completedAt: 2_000 });
    expect(savedSession?.status).toBe('active');
    expect(savedSession?.notes).toBe('Dormí poco');
    expect(savedSession?.exercises.find((e) => e.id === benchSessionEx.id)?.notes).toBe('Agarre medio');
    expect((await getActiveSession())?.id).toBe(session.id);

    const summary = await finishSession(session.id, 1_000 + 45 * 60_000);
    expect(summary).toMatchObject({ completedSets: 1, discardedSets: 2, totalReps: 8, volumeKg: 660, durationMin: 45 });

    check = await reopen();
    const finished = await check.workoutSessions.get(session.id);
    const remaining = await check.workoutSets.where('sessionId').equals(session.id).toArray();
    check.close();
    expect(finished?.status).toBe('completed');
    expect(finished?.finishedAt).toBe(1_000 + 45 * 60_000);
    expect(remaining.map((s) => s.id)).toEqual([benchSet.id]);
  });

  it('precarga en la siguiente sesión los pesos y repeticiones de la anterior', async () => {
    const routine = await createRoutine({
      name: 'Pierna',
      exercises: [],
    });
    await addRoutineExercise(routine.id, { exerciseId: 'ex:barbell-squat', exerciseName: 'Sentadilla con barra' }, { sets: 3 });

    const first = await startSession({ routineId: routine.id, date: '2026-11-23' });
    const firstSets = await getSessionSets(first.id);
    const values = [
      [100, 8],
      [100, 7],
      [95, 8],
    ];
    for (let i = 0; i < firstSets.length; i++) {
      await updateSet(firstSets[i].id, { weightKg: values[i][0], reps: values[i][1] });
      await setSetCompleted(firstSets[i].id, true);
    }
    await finishSession(first.id);

    const second = await startSession({ routineId: routine.id, date: '2026-11-30' });
    const secondSets = await getSessionSets(second.id);
    expect(secondSets.map((s) => [s.weightKg, s.reps])).toEqual(values);
    expect(secondSets.every((s) => !s.completed)).toBe(true);

    // Serie extra copia la última
    const extra = await addSet(second.id, second.exercises[0].id);
    expect([extra.weightKg, extra.reps, extra.setIndex]).toEqual([95, 8, 3]);

    // Un ejercicio añadido sobre la marcha también se precarga
    const prev = await getLastCompletedSetsForExercise('ex:barbell-squat', second.id);
    expect(prev).toHaveLength(3);
  });

  it('no crea dos sesiones activas a la vez y descartar borra sesión y series', async () => {
    const a = await startSession({});
    const b = await startSession({});
    expect(b.id).toBe(a.id);
    const custom = await createCustomExercise({ name: 'Remo Hammer', primaryMuscles: ['middle back'] });
    await addExerciseToSession(a.id, { exerciseId: custom.id, exerciseName: custom.name }, { sets: 2 });
    expect(await db.workoutSets.count()).toBe(2);
    await deleteSession(a.id);
    expect(await db.workoutSessions.count()).toBe(0);
    expect(await db.workoutSets.count()).toBe(0);
    expect((await db.customExercises.get(custom.id))?.name).toBe('Remo Hammer');
  });

  it('valida y normaliza los valores de las series', async () => {
    const s = await startSession({});
    const ex = await addExerciseToSession(s.id, { exerciseId: 'ex:plank', exerciseName: 'Plancha' }, { sets: 1 });
    const [set] = (await getSessionSets(s.id)).filter((x) => x.sessionExerciseId === ex.id);
    const updated = await updateSet(set.id, { weightKg: 22.555, reps: 9.6, rpe: 14 });
    expect(updated.weightKg).toBe(22.56);
    expect(updated.reps).toBe(10);
    expect(updated.rpe).toBe(10);
    const cleared = await updateSet(set.id, { weightKg: null, rpe: null });
    expect(cleared.weightKg).toBeNull();
    expect(cleared.rpe).toBeNull();
  });

  it('ediciones simultáneas de una misma serie no se pisan', async () => {
    const s = await startSession({});
    await addExerciseToSession(s.id, { exerciseId: 'ex:barbell-curl', exerciseName: 'Curl' }, { sets: 1 });
    const [set] = await getSessionSets(s.id);
    await Promise.all([
      updateSet(set.id, { weightKg: 30 }),
      updateSet(set.id, { reps: 11 }),
      updateSet(set.id, { rpe: 9 }),
      setSetCompleted(set.id, true),
    ]);
    expect(await db.workoutSets.get(set.id)).toMatchObject({ weightKg: 30, reps: 11, rpe: 9, completed: true });
  });

  it('updatedAt siempre crece aunque dos ediciones caigan en el mismo milisegundo', () => {
    expect(nextUpdatedAt(undefined, 100)).toBe(100);
    expect(nextUpdatedAt(100, 100)).toBe(101);
    expect(nextUpdatedAt(150, 100)).toBe(151);
    expect(nextUpdatedAt(50, 100)).toBe(100);
  });
});
