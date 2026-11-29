"use client";

import React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell, Moon, Play } from "lucide-react";
import { db } from "@/lib/db/opencalory-db";
import { getWeekdayKey } from "@/lib/nutrition/goals";
import { getTodayIsoDate } from "@/stores/logger-store";
import { WEEKDAY_SHORT_ES } from "@/lib/training/weekdays";

/** Tarjeta de Inicio: entreno asignado hoy, sesión en curso o día de descanso. */
export function TodayWorkoutCard() {
  const today = getTodayIsoDate();
  const day = getWeekdayKey(today);
  const data = useLiveQuery(async () => {
    const [routines, active, doneToday] = await Promise.all([
      db.workoutRoutines.toArray(),
      db.workoutSessions.where("status").equals("active").first(),
      db.workoutSessions.where("date").equals(today).filter((s) => s.status === "completed").count(),
    ]);
    return {
      todays: routines.filter((r) => !r.archived && r.weekdays.includes(day)),
      active: active ?? null,
      doneToday,
      hasRoutines: routines.length > 0,
    };
  }, [today, day]);

  if (!data) return null;
  const { todays, active, doneToday, hasRoutines } = data;

  if (active) {
    return (
      <Link href="/entreno/sesion" className="block rounded-2xl bg-brand text-brand-foreground p-4" data-testid="today-workout-card">
        <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">Sesión en curso</span>
        <span className="flex items-center justify-between mt-1">
          <span className="text-lg font-black">{active.routineName}</span>
          <span className="inline-flex items-center gap-1 text-sm font-bold">
            Continuar <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          </span>
        </span>
      </Link>
    );
  }

  const routine = todays[0];
  return (
    <Link
      href="/entreno"
      className="flex items-center gap-3 rounded-2xl bg-card border border-border p-4"
      data-testid="today-workout-card"
    >
      <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${routine ? "bg-brand text-brand-foreground" : "bg-surface-sub text-muted-foreground"}`}>
        {routine ? <Dumbbell className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Entreno de hoy · {WEEKDAY_SHORT_ES[day].long}
        </span>
        <span className="block text-base font-bold text-foreground truncate">
          {doneToday > 0
            ? "¡Hecho! Buen trabajo 💪"
            : routine
              ? `${routine.name} · ${routine.exercises.length} ejercicios`
              : hasRoutines
                ? "Descanso"
                : "Crea tu primera rutina"}
        </span>
      </span>
      {routine && doneToday === 0 && (
        <span className="inline-flex items-center gap-1 h-9 px-3 rounded-full bg-brand text-brand-foreground text-xs font-bold shrink-0">
          <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" /> Empezar
        </span>
      )}
    </Link>
  );
}
