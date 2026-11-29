"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarDays, ChevronDown, ChevronRight, Dumbbell, Play, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { TrainingHeatmap } from "@/components/training/training-heatmap";
import { RoutineEditorSheet } from "@/components/training/routine-editor-sheet";
import { formatKg, formatSetShort } from "@/components/training/session-exercise-card";
import { computeExerciseRecords } from "@/lib/training/records";
import { db } from "@/lib/db/opencalory-db";
import { computeVolumeKg, createRoutine, deleteSession, startSession } from "@/lib/training/repo";
import { WEEKDAY_ORDER, WEEKDAY_SHORT_ES, formatShortDateEs } from "@/lib/training/weekdays";
import { getWeekdayKey } from "@/lib/nutrition/goals";
import { getTodayIsoDate } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";
import type { WorkoutRoutine, WorkoutSession, WorkoutSet } from "@/types/training";

type Tab = "today" | "routines" | "history" | "progress";
const TABS: Tab[] = ["today", "routines", "history", "progress"];

const cardClass = "bg-card border border-border/50 rounded-2xl p-4";

export default function TrainingPage() {
  return (
    <Suspense fallback={null}>
      <TrainingPageInner />
    </Suspense>
  );
}

function TrainingPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialTab = params?.get("tab");
  const [tab, setTab] = useState<Tab>(TABS.includes(initialTab as Tab) ? (initialTab as Tab) : "today");
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const today = getTodayIsoDate();
  const todayKey = getWeekdayKey(today);

  const routines = useLiveQuery(() => db.workoutRoutines.toArray(), []);
  const activeSession = useLiveQuery(
    () => db.workoutSessions.where("status").equals("active").first().then((s) => s ?? null),
    []
  );
  const history = useLiveQuery(
    () =>
      db.workoutSessions
        .where("status")
        .equals("completed")
        .toArray()
        .then((list) => list.sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)),
    []
  );

  const sortedRoutines = useMemo(
    () => (routines ?? []).filter((r) => !r.archived).sort((a, b) => a.name.localeCompare(b.name, "es")),
    [routines]
  );
  const todaysRoutines = sortedRoutines.filter((r) => r.weekdays.includes(todayKey));

  const begin = async (routineId: string | null) => {
    triggerHaptic(14);
    await startSession({ routineId });
    router.push("/entreno/sesion");
  };

  const newRoutine = async () => {
    triggerHaptic(8);
    const r = await createRoutine({ name: "Nueva rutina", weekdays: [todayKey] });
    setEditingRoutineId(r.id);
  };

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-4 sm:gap-5 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8">
        <StaggerItem>
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Entreno</h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Rutinas por día, sesión en vivo e historial
              </p>
            </div>
            <SettingsHeaderLink />
          </header>
        </StaggerItem>

        <StaggerItem>
          <SegmentedControl<Tab>
            role="tablist"
            ariaLabel="Secciones de entreno"
            value={tab}
            onChange={(next) => {
              triggerHaptic(6);
              setTab(next);
            }}
            className="w-full bg-card border border-border/50 p-1"
            buttonClassName="flex-1 text-xs py-2"
            options={[
              { value: "today", label: "Hoy" },
              { value: "routines", label: "Rutinas" },
              { value: "history", label: "Historial" },
              { value: "progress", label: "Progreso" },
            ]}
          />
        </StaggerItem>

        {tab === "today" && (
          <StaggerItem className="space-y-4">
            {activeSession && (
              <Link
                href="/entreno/sesion"
                className="block rounded-2xl p-4 bg-foreground text-background"
                data-testid="resume-session"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider opacity-70">Sesión en curso</span>
                <span className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-lg font-bold">{activeSession.routineName}</span>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold">
                    Continuar <Play className="w-4 h-4" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            )}

            <section className={cardClass}>
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Hoy · {WEEKDAY_SHORT_ES[todayKey].long}
              </h2>
              {todaysRoutines.length === 0 ? (
                <p className="text-sm text-muted-foreground mt-2">
                  No tienes rutina asignada hoy. Descansa o haz un entreno libre.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {todaysRoutines.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-foreground truncate">{r.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {r.exercises.map((e) => e.exerciseName).join(" · ") || "Sin ejercicios"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(activeSession)}
                        onClick={() => void begin(r.id)}
                        className="shrink-0 h-11 px-4 rounded-full liquid-pill-primary text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <Play className="w-4 h-4" aria-hidden="true" /> Empezar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={Boolean(activeSession)}
                onClick={() => void begin(null)}
                className="mt-3 w-full h-11 rounded-full liquid-pill-glass text-sm font-semibold disabled:opacity-40"
              >
                Entreno libre
              </button>
            </section>

            <TrainingHeatmap />

            <section className={cardClass} aria-label="Semana">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> Tu semana
              </h2>
              <ul className="mt-2 divide-y divide-border/60">
                {WEEKDAY_ORDER.map((day) => {
                  const list = sortedRoutines.filter((r) => r.weekdays.includes(day));
                  return (
                    <li key={day} className={`py-2 flex items-center gap-3 ${day === todayKey ? "font-semibold" : ""}`}>
                      <span className="w-10 text-xs text-muted-foreground">{WEEKDAY_SHORT_ES[day].short}</span>
                      <span className="flex-1 min-w-0 text-sm text-foreground truncate">
                        {list.length > 0 ? list.map((r) => r.name).join(", ") : <span className="text-muted-foreground font-normal">Descanso</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            {(history ?? []).length > 0 && (
              <section className={cardClass}>
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Últimas sesiones</h2>
                <ul className="mt-2 space-y-1.5">
                  {(history ?? []).slice(0, 3).map((s) => (
                    <li key={s.id} className="flex justify-between text-sm">
                      <span className="truncate">{s.routineName}</span>
                      <span className="text-muted-foreground text-xs shrink-0">{formatShortDateEs(s.date)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </StaggerItem>
        )}

        {tab === "routines" && (
          <StaggerItem className="space-y-3">
            <button
              type="button"
              onClick={() => void newRoutine()}
              className="w-full h-12 rounded-full liquid-pill-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Nueva rutina
            </button>
            {sortedRoutines.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">
                Aún no tienes rutinas. Crea una (p. ej. &quot;Empuje&quot;, &quot;Tirón&quot;, &quot;Pierna&quot;) y asígnale días.
              </p>
            )}
            {sortedRoutines.map((r) => (
              <RoutineCard
                key={r.id}
                routine={r}
                onEdit={() => setEditingRoutineId(r.id)}
                onStart={() => void begin(r.id)}
                canStart={!activeSession}
              />
            ))}
          </StaggerItem>
        )}

        {tab === "history" && (
          <StaggerItem className="space-y-3">
            {(history ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">Aquí aparecerán tus sesiones terminadas.</p>
            )}
            {(history ?? []).map((s) => (
              <HistoryCard key={s.id} session={s} />
            ))}
          </StaggerItem>
        )}
        {tab === "progress" && (
          <StaggerItem>
            <ProgressList />
          </StaggerItem>
        )}
      </PageStagger>

      <RoutineEditorSheet routineId={editingRoutineId} onClose={() => setEditingRoutineId(null)} />
    </AppShell>
  );
}

function RoutineCard({
  routine,
  onEdit,
  onStart,
  canStart,
}: {
  routine: WorkoutRoutine;
  onEdit: () => void;
  onStart: () => void;
  canStart: boolean;
}) {
  return (
    <article className={cardClass} data-testid="routine-card">
      <button type="button" onClick={onEdit} className="w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground truncate">{routine.name}</h3>
          <span className="text-[11px] text-muted-foreground shrink-0">{routine.exercises.length} ejercicios</span>
        </div>
        <div className="flex gap-1 mt-2" aria-label="Días">
          {WEEKDAY_ORDER.map((d) => (
            <span
              key={d}
              className={`w-7 h-7 rounded-lg text-[11px] font-semibold flex items-center justify-center ${
                routine.weekdays.includes(d) ? "bg-brand text-brand-foreground" : "bg-surface-sub text-muted-foreground"
              }`}
            >
              {WEEKDAY_SHORT_ES[d].letter}
            </span>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground mt-2 line-clamp-2">
          {routine.exercises.map((e) => `${e.exerciseName} ${e.sets}×${e.repMin}-${e.repMax}`).join(" · ") ||
            "Toca para añadir ejercicios"}
        </p>
      </button>
      <div className="flex gap-2 mt-3">
        <button type="button" onClick={onEdit} className="flex-1 h-10 rounded-full liquid-pill-glass text-xs font-semibold">
          Editar
        </button>
        <button
          type="button"
          onClick={onStart}
          disabled={!canStart || routine.exercises.length === 0}
          className="flex-1 h-10 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" /> Empezar
        </button>
      </div>
    </article>
  );
}

function HistoryCard({ session }: { session: WorkoutSession }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const sets = useLiveQuery(
    () => (open ? db.workoutSets.where("sessionId").equals(session.id).toArray() : Promise.resolve([] as WorkoutSet[])),
    [open, session.id]
  );
  const durationMin =
    session.finishedAt !== null ? Math.max(0, Math.round((session.finishedAt - session.startedAt) / 60000)) : null;

  return (
    <article className={cardClass} data-testid="history-card">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center justify-between gap-2 text-left">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-foreground truncate">{session.routineName}</h3>
          <p className="text-[11px] text-muted-foreground">
            {formatShortDateEs(session.date)}
            {durationMin !== null ? ` · ${durationMin} min` : ""} · {session.exercises.length} ejercicios
          </p>
        </div>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-3 space-y-2.5">
          {session.exercises
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((ex) => {
              const exSets = (sets ?? []).filter((s) => s.sessionExerciseId === ex.id).sort((a, b) => a.setIndex - b.setIndex);
              return (
                <div key={ex.id}>
                  <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                    <Dumbbell className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                    {ex.exerciseName}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {exSets.length > 0
                      ? exSets.map((s) => `${formatSetShort(s)}${s.rpe ? ` @${String(s.rpe).replace(".", ",")}` : ""}`).join(" · ")
                      : "Sin series"}
                  </p>
                  {ex.notes && <p className="text-xs text-muted-foreground italic">{ex.notes}</p>}
                </div>
              );
            })}
          {session.notes && <p className="text-xs text-muted-foreground border-t border-border/60 pt-2">📝 {session.notes}</p>}
          <p className="text-xs text-muted-foreground tabular-nums">
            Volumen: {Math.round(computeVolumeKg(sets ?? [])).toLocaleString("es-ES")} kg
          </p>
          {confirm ? (
            <button type="button" onClick={() => void deleteSession(session.id)} className="h-9 px-4 rounded-full bg-destructive text-white text-xs font-semibold">
              Confirmar: borrar sesión
            </button>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Borrar del historial
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function ProgressList() {
  const rows = useLiveQuery(async () => {
    const [sets, sessions] = await Promise.all([db.workoutSets.toArray(), db.workoutSessions.toArray()]);
    const names = new Map<string, string>();
    for (const s of sessions) for (const e of s.exercises) names.set(e.exerciseId, e.exerciseName);
    const byExercise = new Map<string, WorkoutSet[]>();
    for (const set of sets) {
      if (!set.completed) continue;
      const list = byExercise.get(set.exerciseId) ?? [];
      list.push(set);
      byExercise.set(set.exerciseId, list);
    }
    return [...byExercise.entries()]
      .map(([exerciseId, list]) => ({
        exerciseId,
        name: names.get(exerciseId) ?? exerciseId,
        records: computeExerciseRecords(list),
        lastDate: list.reduce((max, s) => (s.date > max ? s.date : max), ""),
      }))
      .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name, "es"));
  }, []);

  if (!rows) return null;
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-6">
        Cuando completes series verás aquí tus récords y la evolución de cada ejercicio.
      </p>
    );
  }
  return (
    <ul className="space-y-2" aria-label="Ejercicios">
      {rows.map((r) => (
        <li key={r.exerciseId}>
          <Link
            href={`/entreno/ejercicio?id=${encodeURIComponent(r.exerciseId)}`}
            className="bg-card border border-border/50 rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground truncate">{r.name}</span>
              <span className="block text-[11px] text-muted-foreground tabular-nums">
                1RM est. {r.records.bestE1rm ? `${formatKg(r.records.bestE1rm.value)} kg` : "—"} · máx{" "}
                {r.records.heaviest ? `${formatKg(r.records.heaviest.value)} kg` : "—"} · {r.records.totalSessions} {r.records.totalSessions === 1 ? "sesión" : "sesiones"}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
