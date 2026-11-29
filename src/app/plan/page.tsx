"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarRange, Check, ChefHat, ChevronLeft, ChevronRight, Copy, Loader2, RefreshCw, Sparkles, Minus, NotebookPen, Plus, Search, Target, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { DraftInput } from "@/components/training/draft-input";
import { db } from "@/lib/db/opencalory-db";
import {
  PLAN_MEALS,
  actualTotals,
  addRecipeToPlan,
  entriesForWeek,
  copyPlanDay,
  entryMacros,
  goalsForDate,
  logPlanEntry,
  plannedTotalsForWeekday,
  recipePerServingNutrition,
  refreshPlanNutrition,
  removePlanEntry,
  setCalorieProteinGoals,
  setPlanEntryServings,
} from "@/lib/meal-plan/plan";
import { WEEKDAY_ORDER, WEEKDAY_SHORT_ES, addDaysIso, formatShortDateEs, startOfWeekIso } from "@/lib/training/weekdays";
import { normalizeText } from "@/lib/training/catalog";
import { planWeekWithAi, regenerateMeal } from "@/lib/meal-plan/ai-plan";
import { isAiEnabled } from "@/lib/app-mode";
import { getWeekdayKey } from "@/lib/nutrition/goals";
import { getTodayIsoDate } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";
import type { WeekdayKey } from "@/types/nutrition";
import type { MealPlanEntry } from "@/types/training";

const card = "bg-card border border-border/50 rounded-2xl p-4";
const fmtInt = (n: number) => Math.round(n).toLocaleString("es-ES");
const fmtServings = (n: number) => String(n).replace(".", ",");

function Bar({ value, target, label, unit }: { value: number; target: number; label: string; unit: string }) {
  const pct = target > 0 ? Math.min(1.25, value / target) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs tabular-nums">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-foreground font-semibold">
          {fmtInt(value)} / {fmtInt(target)} {unit}
        </span>
      </div>
      <div className="h-2 rounded-full bg-surface-sub overflow-hidden">
        <div className="h-full rounded-full bg-foreground/80" style={{ width: `${Math.min(100, pct * 100)}%` }} />
      </div>
    </div>
  );
}

export default function MealPlanPage() {
  const today = getTodayIsoDate();
  const currentWeek = startOfWeekIso(today);
  const [weekStart, setWeekStart] = useState(currentWeek);
  const weekDates = Object.fromEntries(
    WEEKDAY_ORDER.map((d, i) => [d, addDaysIso(weekStart, i)])
  ) as Record<WeekdayKey, string>;
  const [day, setDay] = useState<WeekdayKey>(getWeekdayKey(today));
  const [pickerSlot, setPickerSlot] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [logged, setLogged] = useState<Record<string, boolean>>({});
  const [aiScope, setAiScope] = useState<"week" | "day">("week");
  const [aiReplace, setAiReplace] = useState(false);
  const [aiPantry, setAiPantry] = useState(true);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [openRecipe, setOpenRecipe] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [touchX, setTouchX] = useState<number | null>(null);

  const allEntries = useLiveQuery(() => db.mealPlanEntries.toArray(), []);
  const entries = allEntries ? entriesForWeek(allEntries, weekStart) : undefined;

  const changeWeek = (delta: number) => {
    triggerHaptic(8);
    const next = addDaysIso(weekStart, 7 * delta);
    setWeekStart(next);
    setDay(next === currentWeek ? getWeekdayKey(today) : "mon");
  };
  const weekLabel =
    weekStart === currentWeek
      ? "Esta semana"
      : weekStart === addDaysIso(currentWeek, 7)
        ? "Semana que viene"
        : weekStart === addDaysIso(currentWeek, -7)
          ? "Semana pasada"
          : `Semana del ${formatShortDateEs(weekStart)}`;

  const runAiPlan = async () => {
    if (aiBusy) return;
    triggerHaptic(12);
    setAiError(null);
    setAiBusy("Preparando…");
    try {
      const n = await planWeekWithAi({
        weekStart,
        weekdays: aiScope === "week" ? WEEKDAY_ORDER : [day],
        replace: aiReplace,
        usePantry: aiPantry,
        onProgress: setAiBusy,
      });
      if (n === 0) setAiError(aiReplace ? "La IA no devolvió platos. Inténtalo otra vez." : "No hay huecos libres: marca «Rehacer» para cambiar lo que ya hay.");
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiBusy(null);
    }
  };
  const goals = useLiveQuery(() => db.userGoals.get("active"), []);
  const weekLogs = useLiveQuery(
    () => db.foodLogs.where("date").between(weekDates.mon, weekDates.sun, true, true).toArray(),
    [weekDates.mon, weekDates.sun]
  );

  // Si se edita una receta, el plan se actualiza con su nueva nutrición.
  useEffect(() => {
    void refreshPlanNutrition().catch(() => {});
  }, []);

  const date = weekDates[day];
  const dayGoals = goalsForDate(goals, date);
  const dayEntries = (entries ?? []).filter((e) => e.weekday === day);
  const planned = plannedTotalsForWeekday(entries ?? [], day);

  const weekRows = WEEKDAY_ORDER.map((d) => {
    const iso = weekDates[d];
    const g = goalsForDate(goals, iso);
    const p = plannedTotalsForWeekday(entries ?? [], d);
    const logs = (weekLogs ?? []).filter((l) => l.date === iso);
    const a = actualTotals(logs);
    return { d, iso, target: g, planned: p, actual: a, hasLogs: logs.length > 0 };
  });

  const logEntry = async (entry: MealPlanEntry) => {
    triggerHaptic(12);
    await logPlanEntry(entry, date);
    setLogged((prev) => ({ ...prev, [`${entry.id}:${date}`]: true }));
  };

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-4 sm:gap-5 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8">
        <StaggerItem>
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Plan de comidas</h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Tu semana con tus recetas, frente a tus objetivos y lo que comes de verdad
              </p>
            </div>
            <SettingsHeaderLink />
          </header>
        </StaggerItem>

        <StaggerItem>
          <Link
            href="/despensa"
            className="flex items-center gap-3 rounded-2xl border border-brand/40 bg-brand-soft p-4"
            data-testid="pantry-link"
          >
            <span className="w-11 h-11 rounded-xl bg-brand text-brand-foreground flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-base font-bold text-foreground">Nevera y despensa</span>
              <span className="block text-xs text-muted-foreground">Dime qué tienes y te digo qué cocinar</span>
            </span>
            <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" aria-hidden="true" />
          </Link>
        </StaggerItem>

        <StaggerItem>
          <section className={card} aria-label="Objetivos diarios">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" aria-hidden="true" /> Objetivos diarios
            </h2>
            <div className="grid grid-cols-2 gap-3 mt-2.5">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Calorías (kcal)</span>
                <DraftInput
                  type="text"
                  inputMode="numeric"
                  value={String(goals?.dailyCalories ?? 2000)}
                  onCommit={(v) => {
                    const n = Number(v);
                    if (Number.isFinite(n) && n > 0) return setCalorieProteinGoals(n, goals?.proteinG ?? 150);
                  }}
                  aria-label="Objetivo de calorías"
                  className="w-full h-11 px-3 rounded-xl bg-background border border-border text-base font-semibold tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Proteínas (g)</span>
                <DraftInput
                  type="text"
                  inputMode="numeric"
                  value={String(goals?.proteinG ?? 150)}
                  onCommit={(v) => {
                    const n = Number(v);
                    if (Number.isFinite(n) && n >= 0) return setCalorieProteinGoals(goals?.dailyCalories ?? 2000, n);
                  }}
                  aria-label="Objetivo de proteínas"
                  className="w-full h-11 px-3 rounded-xl bg-background border border-border text-base font-semibold tabular-nums"
                />
              </label>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              {goals?.weeklyCyclingEnabled
                ? "Tienes ciclado semanal activo: los objetivos de cada día se ajustan en "
                : "Calculadora TDEE, macros completos y ciclado semanal en "}
              <Link href="/settings" className="underline">
                Ajustes
              </Link>
              .
            </p>
          </section>
        </StaggerItem>

        <StaggerItem className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => changeWeek(-1)} aria-label="Semana anterior" className="w-10 h-10 rounded-full liquid-pill-glass flex items-center justify-center">
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="text-center min-w-0">
              <p className="text-sm font-bold" data-testid="week-label">{weekLabel}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {formatShortDateEs(weekDates.mon)} – {formatShortDateEs(weekDates.sun)}
              </p>
            </div>
            <button type="button" onClick={() => changeWeek(1)} aria-label="Semana siguiente" className="w-10 h-10 rounded-full liquid-pill-glass flex items-center justify-center">
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div
            className="grid grid-cols-7 gap-1.5 touch-pan-y"
            role="tablist"
            aria-label="Día de la semana"
            onTouchStart={(e) => setTouchX(e.touches[0]?.clientX ?? null)}
            onTouchEnd={(e) => {
              const end = e.changedTouches[0]?.clientX;
              if (touchX !== null && end !== undefined && Math.abs(end - touchX) > 50) changeWeek(end < touchX ? 1 : -1);
              setTouchX(null);
            }}
          >
            {WEEKDAY_ORDER.map((d) => {
              const active = d === day;
              const hasPlan = (entries ?? []).some((e) => e.weekday === d);
              return (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={WEEKDAY_SHORT_ES[d].long}
                  onClick={() => {
                    triggerHaptic(6);
                    setDay(d);
                  }}
                  className={`h-14 rounded-2xl flex flex-col items-center justify-center gap-0.5 ${
                    active ? "bg-brand text-brand-foreground" : "bg-card border border-border/50 text-foreground"
                  }`}
                >
                  <span className="text-xs font-semibold">{WEEKDAY_SHORT_ES[d].letter}</span>
                  <span className={`text-[10px] tabular-nums ${active ? "opacity-70" : "text-muted-foreground"}`}>
                    {Number(weekDates[d].slice(8))}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`w-1 h-1 rounded-full ${hasPlan ? (active ? "bg-background" : "bg-foreground") : "bg-transparent"}`}
                  />
                </button>
              );
            })}
          </div>
        </StaggerItem>

        {isAiEnabled() && <StaggerItem>
          <section className="rounded-2xl border border-brand/40 bg-brand-soft p-4 space-y-3" aria-label="Planificar con IA">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-brand" aria-hidden="true" />
              <h2 className="text-base font-bold">Planificar con IA</h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Te propongo desayuno, comida, merienda y cena para cumplir tus calorías y proteínas, con tu dieta y alergias.
            </p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Qué planificar">
              {(["week", "day"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={aiScope === v}
                  onClick={() => setAiScope(v)}
                  className={`h-10 rounded-xl text-xs font-semibold border ${aiScope === v ? "bg-brand text-brand-foreground border-brand" : "bg-card border-border"}`}
                >
                  {v === "week" ? "Toda la semana" : `Solo el ${WEEKDAY_SHORT_ES[day].long.toLowerCase()}`}
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Usar lo que tengo en la despensa</span>
              <input type="checkbox" checked={aiPantry} onChange={(e) => setAiPantry(e.target.checked)} aria-label="Usar la despensa" className="w-5 h-5 accent-[var(--brand)]" />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>
                Rehacer lo que ya hay
                <span className="block text-[11px] text-muted-foreground">Si no, solo rellena los huecos vacíos</span>
              </span>
              <input type="checkbox" checked={aiReplace} onChange={(e) => setAiReplace(e.target.checked)} aria-label="Rehacer lo que ya hay" className="w-5 h-5 accent-[var(--brand)]" />
            </label>
            <button
              type="button"
              disabled={Boolean(aiBusy)}
              onClick={() => void runAiPlan()}
              className="w-full h-12 rounded-xl liquid-pill-primary text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
              {aiBusy ?? (aiScope === "week" ? `Planificar ${weekLabel.toLowerCase()}` : "Planificar este día")}
            </button>
            {aiBusy && <p className="text-[11px] text-muted-foreground">Puede tardar hasta un minuto. No cierres la app.</p>}
            {aiError && <p className="text-xs text-[var(--neutral-over)]">{aiError}</p>}
          </section>
        </StaggerItem>}

        <StaggerItem className="space-y-3">
          <section className={card} aria-label="Resumen del día">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h2 className="text-sm font-semibold">
                {WEEKDAY_SHORT_ES[day].long} · {formatShortDateEs(date)}
              </h2>
              <button
                type="button"
                onClick={() => setCopyOpen(true)}
                disabled={dayEntries.length === 0}
                className="h-8 px-3 rounded-full liquid-pill-glass text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Copy className="w-3 h-3" aria-hidden="true" /> Copiar día
              </button>
            </div>
            <div className="space-y-2.5">
              <Bar label="Plan · calorías" value={planned.calories} target={dayGoals.dailyCalories} unit="kcal" />
              <Bar label="Plan · proteínas" value={planned.protein} target={dayGoals.proteinG} unit="g" />
            </div>
          </section>

          {PLAN_MEALS.map((meal) => {
            const list = dayEntries.filter((e) => e.mealSlot === meal.id).sort((a, b) => a.createdAt - b.createdAt);
            const totals = list.reduce((acc, e) => acc + entryMacros(e).calories, 0);
            return (
              <section key={meal.id} className={card} aria-label={meal.label}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{meal.label}</h3>
                  <span className="text-xs text-muted-foreground tabular-nums">{fmtInt(totals)} kcal</span>
                </div>
                <ul className="mt-2 space-y-2">
                  {list.map((e) => {
                    const m = entryMacros(e);
                    const isLogged = logged[`${e.id}:${date}`];
                    return (
                      <li key={e.id} className="bg-surface-sub rounded-xl p-2.5 space-y-2" data-testid="plan-entry">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium">
                              {e.kind === "ai" && <Sparkles className="inline w-3 h-3 mr-1 text-brand align-[-1px]" aria-label="Propuesto por la IA" />}
                              {e.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                              {fmtInt(m.calories)} kcal · {fmtInt(m.protein)} g prot · {fmtInt(m.carbs)} g HC · {fmtInt(m.fat)} g grasa
                              {e.prepMinutes !== undefined ? ` · ${e.prepMinutes} min` : ""}
                            </p>
                            {e.items && e.items.length > 0 && (
                              <p className="text-[11px] text-muted-foreground mt-0.5">
                                {e.items.map((it) => `${it.name} ${fmtInt(it.grams * e.servings)} g`).join(" · ")}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void removePlanEntry(e.id)}
                            aria-label={`Quitar ${e.name} del plan`}
                            className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:bg-background"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1" role="group" aria-label="Raciones">
                            <button
                              type="button"
                              aria-label="Menos ración"
                              onClick={() => void setPlanEntryServings(e.id, e.servings - 0.5)}
                              className="w-8 h-8 rounded-full liquid-pill-glass flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span className="min-w-[4.5rem] text-center text-xs tabular-nums">
                              {fmtServings(e.servings)} {e.servings === 1 ? "ración" : "raciones"}
                            </span>
                            <button
                              type="button"
                              aria-label="Más ración"
                              onClick={() => void setPlanEntryServings(e.id, e.servings + 0.5)}
                              className="w-8 h-8 rounded-full liquid-pill-glass flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                          {e.kind === "ai" && isAiEnabled() && (
                            <button
                              type="button"
                              disabled={regenerating === e.id}
                              onClick={async () => {
                                setRegenerating(e.id);
                                setAiError(null);
                                try {
                                  await regenerateMeal(e, date);
                                } catch (err) {
                                  setAiError(err instanceof Error ? err.message : String(err));
                                } finally {
                                  setRegenerating(null);
                                }
                              }}
                              aria-label={`Otra idea en lugar de ${e.name}`}
                              className="h-8 w-8 rounded-full liquid-pill-glass flex items-center justify-center disabled:opacity-50"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${regenerating === e.id ? "animate-spin" : ""}`} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void logEntry(e)}
                            className={`h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
                              isLogged ? "bg-foreground text-background" : "liquid-pill-glass"
                            }`}
                          >
                            {isLogged ? <Check className="w-3 h-3" aria-hidden="true" /> : <NotebookPen className="w-3 h-3" aria-hidden="true" />}
                            {isLogged ? "Registrado" : "Al diario"}
                          </button>
                        </div>
                        {e.steps && e.steps.length > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setOpenRecipe(openRecipe === e.id ? null : e.id)}
                              aria-expanded={openRecipe === e.id}
                              className="text-[11px] font-semibold text-brand"
                            >
                              {openRecipe === e.id ? "Ocultar receta" : "Ver receta"}
                            </button>
                            {openRecipe === e.id && (
                              <ol className="list-decimal pl-5 mt-1 space-y-0.5 text-xs">
                                {e.steps.map((st, i) => (
                                  <li key={i}>{st}</li>
                                ))}
                              </ol>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  onClick={() => setPickerSlot(meal.id)}
                  className="mt-2 w-full h-9 rounded-full liquid-pill-glass text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Añadir receta
                </button>
              </section>
            );
          })}
        </StaggerItem>

        <StaggerItem>
          <section className={card} aria-label="Plan frente a lo real esta semana">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" /> Semana: objetivo · plan · real
            </h2>
            <table className="w-full mt-2 text-xs tabular-nums">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="text-left font-medium py-1">Día</th>
                  <th className="text-right font-medium">Obj.</th>
                  <th className="text-right font-medium">Plan</th>
                  <th className="text-right font-medium">Real</th>
                  <th className="text-right font-medium">Prot. real</th>
                </tr>
              </thead>
              <tbody>
                {weekRows.map((r) => {
                  const diff = r.actual.calories - r.planned.calories;
                  return (
                    <tr key={r.d} className={`border-t border-border/50 ${r.d === day ? "font-semibold" : ""}`}>
                      <td className="py-1.5">{WEEKDAY_SHORT_ES[r.d].short}</td>
                      <td className="text-right">{fmtInt(r.target.dailyCalories)}</td>
                      <td className="text-right">{r.planned.calories > 0 ? fmtInt(r.planned.calories) : "—"}</td>
                      <td className="text-right">
                        {r.hasLogs ? fmtInt(r.actual.calories) : r.iso > today ? "" : "—"}
                        {r.hasLogs && r.planned.calories > 0 && (
                          <span className="block text-[10px] text-muted-foreground font-normal">
                            {diff > 0 ? "+" : ""}
                            {fmtInt(diff)} vs plan
                          </span>
                        )}
                      </td>
                      <td className="text-right">
                        {r.hasLogs ? `${fmtInt(r.actual.protein)}/${fmtInt(r.target.proteinG)} g` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-[11px] text-muted-foreground mt-2">
              &quot;Real&quot; es lo que has registrado en el diario. Sin juicios: es información para ajustar.
            </p>
          </section>
        </StaggerItem>
      </PageStagger>

      <RecipePickerSheet
        open={pickerSlot !== null}
        onClose={() => setPickerSlot(null)}
        onPick={async (recipeId, servings) => {
          const recipe = await db.customRecipes.get(recipeId);
          if (recipe && pickerSlot) await addRecipeToPlan({ weekday: day, mealSlot: pickerSlot, recipe, servings, weekStart });
          setPickerSlot(null);
        }}
      />

      <BottomSheet open={copyOpen} onClose={() => setCopyOpen(false)} title={`Copiar ${WEEKDAY_SHORT_ES[day].long.toLowerCase()} a…`} subtitle="Reemplaza el plan del día de destino">
        <div className="grid grid-cols-2 gap-2">
          {WEEKDAY_ORDER.filter((d) => d !== day).map((d) => (
            <button
              key={d}
              type="button"
              onClick={async () => {
                await copyPlanDay(day, d, weekStart);
                setCopyOpen(false);
                setDay(d);
              }}
              className="h-11 rounded-full liquid-pill-glass text-sm font-semibold"
            >
              {WEEKDAY_SHORT_ES[d].long}
            </button>
          ))}
        </div>
      </BottomSheet>
    </AppShell>
  );
}

function RecipePickerSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (recipeId: string, servings: number) => void;
}) {
  const recipes = useLiveQuery(() => db.customRecipes.toArray(), []);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return (recipes ?? [])
      .filter((r) => !q || normalizeText(r.name).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [recipes, query]);

  return (
    <BottomSheet open={open} onClose={onClose} title="Añadir receta al plan" subtitle="Tus recetas guardadas" icon={<ChefHat className="w-4 h-4" aria-hidden="true" />}>
      <div className="space-y-3">
        <label className="liquid-input-well rounded-full h-11 px-3.5 flex items-center gap-2">
          <Search className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar receta"
            aria-label="Buscar receta"
            className="flex-1 bg-transparent outline-none text-base sm:text-sm"
          />
        </label>
        {recipes && recipes.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            Aún no tienes recetas.{" "}
            <Link href="/recipes" className="underline">
              Crea la primera en Recetas
            </Link>
            .
          </p>
        )}
        <ul className="divide-y divide-border/60">
          {filtered.map((r) => {
            const n = recipePerServingNutrition(r);
            return (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r.id, 1)} className="w-full text-left py-2.5 flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium truncate">{r.name}</span>
                    <span className="block text-[11px] text-muted-foreground tabular-nums">
                      1 ración: {fmtInt(n.calories)} kcal · {fmtInt(n.protein)} g prot
                    </span>
                  </span>
                  <Plus className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </BottomSheet>
  );
}
