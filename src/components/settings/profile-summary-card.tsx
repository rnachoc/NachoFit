"use client";

import React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { UserRound } from "lucide-react";
import { db } from "@/lib/db/opencalory-db";

const GOAL_LABEL = {
  lose_fat: "Perder grasa",
  gain_muscle: "Ganar músculo",
  recomp: "Recomposición",
  strength: "Ganar fuerza",
  maintain: "Mantenerme",
} as const;

const EXPERIENCE_LABEL = { beginner: "Principiante", intermediate: "Intermedio", advanced: "Avanzado" } as const;
const EQUIPMENT_LABEL = {
  full_gym: "Gimnasio completo",
  basic_gym: "Gimnasio básico",
  home_dumbbells: "Casa con mancuernas",
  bodyweight: "Sin material",
} as const;

export function ProfileSummaryCard() {
  const goals = useLiveQuery(() => db.userGoals.get("active"), []);
  const a = goals?.athlete;
  return (
    <section className="bg-card border border-border rounded-2xl p-4 space-y-3" aria-label="Tu perfil" data-testid="profile-summary-card">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand text-brand-foreground flex items-center justify-center">
          <UserRound className="w-5 h-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold">{a?.name ? `Perfil de ${a.name}` : "Tu perfil"}</h2>
          <p className="text-xs text-muted-foreground truncate">
            {a
              ? `${GOAL_LABEL[a.goal]} · ${EXPERIENCE_LABEL[a.experience]} · ${a.trainingDays.length} días · ${EQUIPMENT_LABEL[a.equipment]}`
              : "Aún no has respondido el cuestionario inicial"}
          </p>
        </div>
      </div>
      <Link href="/bienvenida" className="flex items-center justify-center h-11 rounded-xl liquid-pill-primary text-sm">
        {a ? "Rehacer cuestionario" : "Empezar cuestionario"}
      </Link>
      {a && (
        <p className="text-[11px] text-muted-foreground">
          Al rehacerlo se recalculan tus objetivos y se sustituyen solo las rutinas generadas automáticamente; las tuyas se mantienen.
        </p>
      )}
    </section>
  );
}
