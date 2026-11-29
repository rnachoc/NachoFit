import React from 'react';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/opencalory-db';
import { addExerciseToSession, startSession } from '@/lib/training/repo';
import { useRestTimerStore } from '@/stores/rest-timer-store';
import { SessionExerciseCard, formatKg, parseDecimal } from '../session-exercise-card';

function LiveCard({ sessionId }: { sessionId: string }) {
  const session = useLiveQuery(() => db.workoutSessions.get(sessionId), [sessionId]);
  const sets = useLiveQuery(() => db.workoutSets.where('sessionId').equals(sessionId).sortBy('setIndex'), [sessionId]);
  if (!session || !sets) return null;
  const ex = session.exercises[0];
  return (
    <SessionExerciseCard
      sessionId={sessionId}
      exercise={ex}
      sets={sets.filter((s) => s.sessionExerciseId === ex.id)}
      previousSets={[]}
      isFirst
      isLast
    />
  );
}

describe('Tarjeta de ejercicio en la sesión en vivo', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    useRestTimerStore.getState().stop();
  });

  it('acepta coma decimal (teclado iOS en español)', () => {
    expect(parseDecimal('82,5')).toBe(82.5);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(formatKg(82.5)).toBe('82,5');
    expect(formatKg(80)).toBe('80');
  });

  it('guarda peso, reps y RPE al escribir y marca la serie iniciando el descanso', async () => {
    const session = await startSession({ date: '2026-12-01' });
    await addExerciseToSession(session.id, { exerciseId: 'ex:barbell-squat', exerciseName: 'Sentadilla con barra' }, { sets: 2, restSec: 150 });

    render(<LiveCard sessionId={session.id} />);
    const weight = await screen.findByLabelText('Peso serie 1');
    const reps = screen.getByLabelText('Repeticiones serie 1');

    fireEvent.focus(weight);
    fireEvent.change(weight, { target: { value: '102,5' } });
    fireEvent.blur(weight);
    fireEvent.focus(reps);
    fireEvent.change(reps, { target: { value: '6' } });
    fireEvent.blur(reps);
    fireEvent.change(screen.getByLabelText('RPE serie 1'), { target: { value: '8.5' } });

    await waitFor(async () => {
      const [first] = await db.workoutSets.where('sessionId').equals(session.id).sortBy('setIndex');
      expect(first).toMatchObject({ weightKg: 102.5, reps: 6, rpe: 8.5, completed: false });
    });

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Marcar serie 1 como hecha'));
    });
    await waitFor(async () => {
      const [first] = await db.workoutSets.where('sessionId').equals(session.id).sortBy('setIndex');
      expect(first.completed).toBe(true);
    });
    expect(useRestTimerStore.getState().durationSec).toBe(150);
    expect(useRestTimerStore.getState().label).toBe('Sentadilla con barra');

    await act(async () => {
      fireEvent.click(screen.getByText('Añadir serie'));
    });
    await waitFor(async () => {
      expect(await db.workoutSets.where('sessionId').equals(session.id).count()).toBe(3);
    });
  });

  it('guarda el texto aunque el componente se desmonte antes del autoguardado', async () => {
    const session = await startSession({ date: '2026-12-01' });
    await addExerciseToSession(session.id, { exerciseId: 'ex:plank', exerciseName: 'Plancha' }, { sets: 1 });
    const view = render(<LiveCard sessionId={session.id} />);
    const reps = await screen.findByLabelText('Repeticiones serie 1');
    fireEvent.focus(reps);
    fireEvent.change(reps, { target: { value: '12' } });
    view.unmount();
    await waitFor(async () => {
      const [only] = await db.workoutSets.where('sessionId').equals(session.id).toArray();
      expect(only.reps).toBe(12);
    });
  });
});
