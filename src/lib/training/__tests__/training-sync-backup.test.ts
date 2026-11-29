import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import {
  flushPendingMutationsForTests,
  setCloudSyncEnabledForTests,
  syncWithCentralDb,
} from '@/lib/db/cloud-sync';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';
import {
  applyTableMutation,
  ensureServerSchema,
  getAllCentralTables,
  resetServerDbForTests,
  syncCentralTables,
} from '@/lib/db/server-db';
import { GET as syncGetRoute, POST as syncPostRoute } from '@/app/api/db/sync/route';
import { useLoggerStore } from '@/stores/logger-store';
import {
  addRoutineExercise,
  createRoutine,
  finishSession,
  getSessionSets,
  setSetCompleted,
  startSession,
  updateSet,
} from '../repo';
import type { MealPlanEntry, WorkoutRoutine } from '@/types/training';

function mockServerFetch() {
  const calls: Array<{ method: string; body?: string }> = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ method, body });
    if (method === 'GET') return syncGetRoute();
    return syncPostRoute(
      new Request('http://localhost/api/db/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
    );
  });
  return calls;
}

const routineFixture = (id: string, name: string, updatedAt: number): WorkoutRoutine => ({
  id,
  name,
  weekdays: ['mon'],
  exercises: [],
  createdAt: 1,
  updatedAt,
});

describe('Entreno: sincronización con Turso (libSQL) y copia de seguridad', () => {
  beforeEach(async () => {
    delete process.env.SYNC_ACCESS_KEY;
    useLoggerStore.setState({ syncAuthLocked: false });
    resetServerDbForTests();
    await ensureServerSchema();
    await db.delete();
    await db.open();
    localStorage.clear();
    setCloudSyncEnabledForTests(false);
  });

  afterEach(() => {
    setCloudSyncEnabledForTests(false);
    vi.restoreAllMocks();
    resetServerDbForTests();
  });

  it('cada escritura de entrenamiento se replica al servidor vía middleware de sync', async () => {
    mockServerFetch();
    setCloudSyncEnabledForTests(true);
    await syncWithCentralDb(db);

    const routine = await createRoutine({ name: 'Tirón', weekdays: ['tue'] });
    await addRoutineExercise(routine.id, { exerciseId: 'ex:pullups', exerciseName: 'Dominadas' }, { sets: 2 });
    const session = await startSession({ routineId: routine.id, date: '2026-12-01' });
    const [first] = await getSessionSets(session.id);
    await updateSet(first.id, { reps: 9, weightKg: 10, rpe: 9 });
    await setSetCompleted(first.id, true);
    await flushPendingMutationsForTests();

    let server = await getAllCentralTables();
    expect(server.tables.workoutRoutines[0].exercises[0].exerciseName).toBe('Dominadas');
    expect(server.tables.workoutSessions[0].status).toBe('active');
    const serverSet = server.tables.workoutSets.find((s) => s.id === first.id);
    expect(serverSet).toMatchObject({ reps: 9, weightKg: 10, rpe: 9, completed: true });

    await finishSession(session.id);
    await flushPendingMutationsForTests();
    server = await getAllCentralTables();
    expect(server.tables.workoutSessions[0].status).toBe('completed');
    // La serie no marcada se borró también en el servidor (con tombstone)
    expect(server.tables.workoutSets.map((s) => s.id)).toEqual([first.id]);
    expect(server.tables.tombstones.some((t) => t.tableName === 'workoutSets')).toBe(true);
  });

  it('un dispositivo nuevo recupera todo el entrenamiento al sincronizar', async () => {
    const calls = mockServerFetch();
    await applyTableMutation({ table: 'workoutRoutines', op: 'put', values: [routineFixture('r-remote', 'Pierna', 10)] });
    localStorage.setItem('opencalory_central_migrated_v1', '1');
    setCloudSyncEnabledForTests(true);

    const result = await syncWithCentralDb(db);
    await flushPendingMutationsForTests();
    expect(result.counts.workoutRoutines).toBe(1);
    expect((await db.workoutRoutines.get('r-remote'))?.name).toBe('Pierna');
    // Hidratar no provoca ecos (solo el GET)
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('un servidor antiguo sin tablas de entrenamiento NO vacía los datos locales', async () => {
    await db.workoutRoutines.put(routineFixture('r-local', 'Local', 5));
    localStorage.setItem('opencalory_central_migrated_v1', '1');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          configured: true,
          mode: 'turso-cloud',
          label: 'viejo',
          tables: { foodLogs: [], foodsCache: [], customRecipes: [], userGoals: [], weightLogs: [], pinnedFoods: [], tombstones: [] },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    setCloudSyncEnabledForTests(true);
    await syncWithCentralDb(db);
    expect((await db.workoutRoutines.get('r-local'))?.name).toBe('Local');
  });

  it('un servidor sin base de datos persistente (Vercel sin Turso) nunca borra los datos locales', async () => {
    await db.workoutRoutines.put(routineFixture('r-local', 'Local', 5));
    localStorage.setItem('opencalory_central_migrated_v1', '1');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({ ok: true, configured: false, mode: 'vercel-ephemeral', label: 'Temporal', tables: { workoutRoutines: [], foodLogs: [] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    setCloudSyncEnabledForTests(true);
    const result = await syncWithCentralDb(db);
    expect(result.configured).toBe(false);
    expect((await db.workoutRoutines.get('r-local'))?.name).toBe('Local');
    expect(localStorage.getItem('opencalory_dirty_sync')).toBe('1');
  });

    it('merge del servidor: gana el updatedAt más reciente en tablas de entrenamiento', async () => {
    await applyTableMutation({ table: 'workoutRoutines', op: 'put', values: [routineFixture('r1', 'Nueva', 200)] });
    // Una escritura vieja que llega tarde no pisa la nueva
    await applyTableMutation({ table: 'workoutRoutines', op: 'put', values: [routineFixture('r1', 'Vieja', 100)] });
    expect((await getAllCentralTables()).tables.workoutRoutines[0].name).toBe('Nueva');

    await syncCentralTables({ workoutRoutines: [routineFixture('r1', 'Vieja otra vez', 150)] }, 'merge');
    expect((await getAllCentralTables()).tables.workoutRoutines[0].name).toBe('Nueva');
    await syncCentralTables({ workoutRoutines: [routineFixture('r1', 'Más nueva', 300)] }, 'merge');
    expect((await getAllCentralTables()).tables.workoutRoutines[0].name).toBe('Más nueva');
  });

  it('exporta e importa una copia v3 con entrenamiento y plan de comidas', async () => {
    const routine = await createRoutine({ name: 'Full body' });
    await addRoutineExercise(routine.id, { exerciseId: 'ex:barbell-deadlift', exerciseName: 'Peso muerto con barra' });
    const session = await startSession({ routineId: routine.id, date: '2026-11-28' });
    const sets = await getSessionSets(session.id);
    await updateSet(sets[0].id, { weightKg: 140, reps: 5, rpe: 8, note: 'Cinturón' });
    await setSetCompleted(sets[0].id, true);
    await finishSession(session.id);
    const plan: MealPlanEntry = {
      id: 'plan-1',
      weekday: 'mon',
      mealSlot: 'lunch',
      kind: 'recipe',
      refId: 'recipe-1',
      name: 'Pollo con arroz',
      servings: 1.5,
      nutritionPerServing: { calories: 600, protein: 45, carbs: 70, fat: 12, fiber: 4 },
      createdAt: 1,
      updatedAt: 1,
    };
    await db.mealPlanEntries.put(plan);

    const json = await exportBackupJson();
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(3);
    expect(parsed.app).toBe('Nacho Fit');
    expect(parsed.tables.workoutSets).toHaveLength(1);

    await Promise.all([db.workoutRoutines.clear(), db.workoutSessions.clear(), db.workoutSets.clear(), db.mealPlanEntries.clear()]);
    const result = await importBackupJson(json, 'replace');
    expect(result.importedCounts).toMatchObject({ workoutRoutines: 1, workoutSessions: 1, workoutSets: 1, mealPlanEntries: 1 });
    expect((await db.workoutSets.get(sets[0].id))).toMatchObject({ weightKg: 140, reps: 5, rpe: 8, note: 'Cinturón', completed: true });
    expect((await db.mealPlanEntries.get('plan-1'))?.servings).toBe(1.5);
  });

  it('importar en modo combinar respeta la versión más reciente y una copia v2 no borra el entrenamiento', async () => {
    await db.workoutRoutines.put(routineFixture('r1', 'Local reciente', 500));
    const backup = {
      version: 3,
      exportedAt: 1,
      tables: { workoutRoutines: [routineFixture('r1', 'Copia antigua', 100), routineFixture('r2', 'Solo en copia', 100)] },
    };
    const merged = await importBackupJson(JSON.stringify(backup), 'merge');
    expect(merged.importedCounts.workoutRoutines).toBe(1);
    expect((await db.workoutRoutines.get('r1'))?.name).toBe('Local reciente');
    expect((await db.workoutRoutines.get('r2'))?.name).toBe('Solo en copia');

    const v2 = { version: 2, exportedAt: 1, tables: {} };
    await importBackupJson(JSON.stringify(v2), 'replace');
    expect(await db.workoutRoutines.count()).toBe(2);
  });

  it('rechaza copias corruptas sin tocar los datos', async () => {
    await db.workoutRoutines.put(routineFixture('r1', 'Intacta', 1));
    const bad = { version: 3, exportedAt: 1, tables: { workoutSets: [{ id: 'x', reps: 'muchas' }] } };
    await expect(importBackupJson(JSON.stringify(bad), 'replace')).rejects.toThrow();
    expect((await db.workoutRoutines.get('r1'))?.name).toBe('Intacta');
  });
});
