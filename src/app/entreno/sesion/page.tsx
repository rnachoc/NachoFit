"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, CheckCircle2, Dumbbell, Plus, Trash2, TrendingUp, Trophy } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ExercisePickerSheet } from "@/components/training/exercise-picker-sheet";
import { SessionExerciseCard } from "@/components/training/session-exercise-card";
import { DraftTextarea } from "@/components/training/draft-input";
import { db } from "@/lib/db/opencalory-db";
import {
  addExerciseToSession,
  applyProgressionToSession,
  computeVolumeKg,
  deleteSession,
  finishSession,
  getActiveSession,
  getLastCompletedSetsForExercise,
  updateSessionNotes,
  type SessionSummary,
} from "@/lib/training/repo";
import { formatShortDateEs } from "@/lib/training/weekdays";
import { suggestNextSession } from "@/lib/training/progression";
import { RECORD_LABELS, detectRecords, type RecordKind } from "@/lib/training/records";
import { useRestTimerStore } from "@/stores/rest-timer-store";
import { triggerHaptic } from "@/lib/motion";
import type { SessionExercise, WorkoutSet } from "@/types/training";

interface SessionRecord {
  exerciseName: string;
  set: WorkoutSet;
  kinds: RecordKind[];
}

function ProgressionHint({
  sessionId,
  exercise,
  previousSets,
  sets,
}: {
  sessionId: string;
  exercise: SessionExercise;
  previousSets: WorkoutSet[];
  sets: WorkoutSet[];
}) {
  const suggestion = useMemo(
    () => suggestNextSession({ ...exercise, targetSets: Math.max(exercise.targetSets, previousSets.length) }, previousSets),
    [exercise, previousSets]
  );
  const pending = sets.filter((s) => !s.completed);
  const alreadyApplied =
    pending.length > 0 &&
    pending.every(
      (s, i) =>
        (suggestion.weightKg === null || s.weightKg === suggestion.weightKg) &&
        s.reps === (suggestion.targetReps[i] ?? suggestion.targetReps[suggestion.targetReps.length - 1])
    );
  const canApply = suggestion.kind !== "start" && pending.length > 0 && !alreadyApplied;
  return (
    <div
      className={`rounded-xl px-3 py-2 text-xs flex items-start gap-2 ${
        suggestion.kind === "increase" ? "bg-foreground/[0.09] text-foreground" : "bg-surface-sub text-muted-foreground"
      }`}
      data-testid="progression-hint"
    >
      <TrendingUp className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{suggestion.message}</span>
      {canApply && (
        <button
          type="button"
          onClick={() => void applyProgressionToSession(sessionId, exercise.id, suggestion)}
          className="shrink-0 px-2.5 h-7 rounded-full bg-foreground text-background text-[11px] font-semibold"
        >
          Aplicar
        </button>
      )}
    </div>
  );
}

function useElapsed(startedAt: number | undefined): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  if (!startedAt) return "0 min";
  const min = Math.max(0, Math.floor((now - startedAt) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export default function LiveSessionPage() {
  const router = useRouter();
  const session = useLiveQuery(() => getActiveSession().then((s) => s ?? null), []);
  const sets = useLiveQuery(
    () => (session ? db.workoutSets.where("sessionId").equals(session.id).toArray() : []),
    [session?.id]
  );
  const exerciseIdsKey = session?.exercises.map((e) => e.exerciseId).join("|") ?? "";
  const previousByExercise = useLiveQuery(async () => {
    if (!session) return {} as Record<string, WorkoutSet[]>;
    const entries = await Promise.all(
      session.exercises.map(
        async (ex) => [ex.exerciseId, await getLastCompletedSetsForExercise(ex.exerciseId, session.id)] as const
      )
    );
    return Object.fromEntries(entries) as Record<string, WorkoutSet[]>;
  }, [session?.id, exerciseIdsKey]);

  const historyByExercise = useLiveQuery(async () => {
    if (!session) return {} as Record<string, WorkoutSet[]>;
    const ids = [...new Set(session.exercises.map((e) => e.exerciseId))];
    const all = ids.length ? await db.workoutSets.where("exerciseId").anyOf(ids).toArray() : [];
    const map: Record<string, WorkoutSet[]> = {};
    for (const s of all) (map[s.exerciseId] ??= []).push(s);
    return map;
  }, [session?.id, exerciseIdsKey, sets]);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [sessionRecords, setSessionRecords] = useState<SessionRecord[]>([]);
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const stopRest = useRestTimerStore((s) => s.stop);
  const elapsed = useElapsed(session?.startedAt);

  const orderedExercises = useMemo(
    () => (session?.exercises ?? []).slice().sort((a, b) => a.order - b.order),
    [session]
  );
  const setsByExercise = useMemo(() => {
    const map = new Map<string, WorkoutSet[]>();
    for (const s of (sets ?? []).slice().sort((a, b) => a.setIndex - b.setIndex)) {
      const list = map.get(s.sessionExerciseId) ?? [];
      list.push(s);
      map.set(s.sessionExerciseId, list);
    }
    return map;
  }, [sets]);

  const recordsBySet = useMemo(() => {
    const map = new Map<string, RecordKind[]>();
    for (const s of sets ?? []) {
      if (!s.completed) continue;
      const kinds = detectRecords(s, historyByExercise?.[s.exerciseId] ?? []);
      if (kinds.length > 0) map.set(s.id, kinds);
    }
    return map;
  }, [sets, historyByExercise]);

  const completed = (sets ?? []).filter((s) => s.completed);
  const pending = (sets ?? []).length - completed.length;

  if (summary) {
    return (
      <AppShell>
        <div className="px-4 sm:px-6 pt-6 pb-8 max-w-xl mx-auto w-full space-y-4">
          <div className="bg-card border border-border/50 rounded-3xl p-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 mx-auto text-foreground" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight">¡Sesión guardada!</h1>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-surface-sub rounded-2xl p-3">
                <dt className="text-[11px] text-muted-foreground">Series</dt>
                <dd className="text-xl font-bold tabular-nums">{summary.completedSets}</dd>
              </div>
              <div className="bg-surface-sub rounded-2xl p-3">
                <dt className="text-[11px] text-muted-foreground">Volumen</dt>
                <dd className="text-xl font-bold tabular-nums">{Math.round(summary.volumeKg).toLocaleString("es-ES")} kg</dd>
              </div>
              <div className="bg-surface-sub rounded-2xl p-3">
                <dt className="text-[11px] text-muted-foreground">Duración</dt>
                <dd className="text-xl font-bold tabular-nums">{summary.durationMin} min</dd>
              </div>
            </dl>
            {sessionRecords.length > 0 && (
              <div className="text-left bg-foreground/[0.07] rounded-2xl p-3 space-y-1.5" data-testid="session-records">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5" aria-hidden="true" /> Récords personales
                </p>
                {sessionRecords.map((r) => (
                  <p key={r.set.id} className="text-xs text-muted-foreground">
                    <span className="text-foreground font-medium">{r.exerciseName}</span>:{" "}
                    {r.kinds.map((k) => RECORD_LABELS[k]).join(", ")} ({String(r.set.weightKg ?? 0).replace(".", ",")} kg × {r.set.reps})
                  </p>
                ))}
              </div>
            )}
            {summary.discardedSets > 0 && (
              <p className="text-xs text-muted-foreground">
                {summary.discardedSets} series sin marcar se descartaron.
              </p>
            )}
          </div>
          <Link href="/entreno" className="block w-full h-12 rounded-full liquid-pill-primary text-sm font-semibold text-center leading-[3rem]">
            Volver a Entreno
          </Link>
        </div>
      </AppShell>
    );
  }

  if (session === undefined) {
    return (
      <AppShell>
        <p className="px-4 pt-8 text-sm text-muted-foreground">Cargando sesión…</p>
      </AppShell>
    );
  }

  if (session === null) {
    return (
      <AppShell>
        <div className="px-4 pt-10 max-w-md mx-auto text-center space-y-4">
          <Dumbbell className="w-10 h-10 mx-auto text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">No hay ninguna sesión en curso.</p>
          <Link href="/entreno" className="inline-flex h-11 px-5 items-center rounded-full liquid-pill-primary text-sm font-semibold">
            Ir a Entreno
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-3.5 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8 max-w-3xl w-full mx-auto">
        <header className="sticky top-[env(safe-area-inset-top)] z-30 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2 bg-background/85 backdrop-blur-md flex items-center justify-between gap-2">
          <Link
            href="/entreno"
            className="touch-target inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-pill-glass text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Entreno
          </Link>
          <button
            type="button"
            onClick={() => setFinishOpen(true)}
            className="h-10 px-5 rounded-full liquid-pill-primary text-sm font-semibold"
          >
            Terminar
          </button>
        </header>

        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{session.routineName}</h1>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
            {formatShortDateEs(session.date)} · {elapsed} · {completed.length} series ·{" "}
            {Math.round(computeVolumeKg(completed)).toLocaleString("es-ES")} kg de volumen
          </p>
        </div>

        {orderedExercises.length === 0 && (
          <p className="bg-surface-sub/50 rounded-2xl p-5 text-center text-sm text-muted-foreground">
            Sesión vacía. Añade el primer ejercicio para empezar.
          </p>
        )}

        {orderedExercises.map((ex, idx) => (
          <SessionExerciseCard
            key={ex.id}
            sessionId={session.id}
            exercise={ex}
            sets={setsByExercise.get(ex.id) ?? []}
            previousSets={previousByExercise?.[ex.exerciseId] ?? []}
            isFirst={idx === 0}
            isLast={idx === orderedExercises.length - 1}
            extra={
              <ProgressionHint
                sessionId={session.id}
                exercise={ex}
                previousSets={previousByExercise?.[ex.exerciseId] ?? []}
                sets={setsByExercise.get(ex.id) ?? []}
              />
            }
            setBadge={(set) => {
              const kinds = recordsBySet.get(set.id);
              if (!kinds) return null;
              return (
                <p className="ml-7 text-[11px] font-semibold text-foreground flex items-center gap-1" data-testid="pr-badge">
                  <Trophy className="w-3 h-3" aria-hidden="true" /> Récord: {kinds.map((k) => RECORD_LABELS[k]).join(" · ")}
                </p>
              );
            }}
          />
        ))}

        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="h-12 rounded-full liquid-pill-glass text-sm font-semibold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Añadir ejercicio
        </button>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Notas de la sesión
          </span>
          <DraftTextarea
            value={session.notes ?? ""}
            onCommit={(v) => updateSessionNotes(session.id, v)}
            rows={3}
            placeholder="Cómo te has sentido, sueño, molestias…"
            className="w-full rounded-2xl bg-card border border-border/50 p-3 text-base sm:text-sm"
          />
        </label>

        <button
          type="button"
          onClick={() => setDiscardOpen(true)}
          className="self-center inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive py-2"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Descartar sesión
        </button>
      </div>

      <ExercisePickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(picked) => {
          void addExerciseToSession(session.id, picked);
          setPickerOpen(false);
        }}
      />

      <BottomSheet
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title="¿Terminar la sesión?"
        subtitle={`${completed.length} series hechas`}
        footer={
          <button
            type="button"
            onClick={async () => {
              triggerHaptic(20);
              stopRest();
              const names = new Map(session.exercises.map((e) => [e.id, e.exerciseName]));
              setSessionRecords(
                completed
                  .filter((s) => recordsBySet.has(s.id))
                  .map((s) => ({
                    exerciseName: names.get(s.sessionExerciseId) ?? "",
                    set: s,
                    kinds: recordsBySet.get(s.id)!,
                  }))
              );
              const result = await finishSession(session.id);
              setFinishOpen(false);
              setSummary(result);
            }}
            className="w-full h-12 rounded-full liquid-pill-primary text-sm font-semibold"
          >
            Guardar y terminar
          </button>
        }
      >
        <p className="text-sm text-muted-foreground">
          {pending > 0
            ? `Hay ${pending} series sin marcar como hechas: se descartarán. Solo cuentan las series marcadas con ✓.`
            : "Todas las series están marcadas. ¡Buen trabajo!"}
        </p>
      </BottomSheet>

      <BottomSheet
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="¿Descartar la sesión?"
        subtitle="Se borrará la sesión y todas sus series"
        footer={
          <button
            type="button"
            onClick={async () => {
              stopRest();
              await deleteSession(session.id);
              setDiscardOpen(false);
              router.push("/entreno");
            }}
            className="w-full h-12 rounded-full bg-destructive text-white text-sm font-semibold"
          >
            Descartar definitivamente
          </button>
        }
      >
        <p className="text-sm text-muted-foreground">Esta acción no se puede deshacer.</p>
      </BottomSheet>
    </AppShell>
  );
}
