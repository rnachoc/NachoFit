"use client";

import React, { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChefHat, Clock, Loader2, Plus, ShoppingBasket, Sparkles, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { db } from "@/lib/db/opencalory-db";
import {
  PANTRY_LOCATIONS,
  PANTRY_SUGGESTIONS,
  addPantryItems,
  clearPantryLocation,
  pantryItemLabel,
  parseIngredientList,
  removePantryItem,
} from "@/lib/pantry/pantry";
import { normalizeText } from "@/lib/training/catalog";
import { aggregateDailySummary } from "@/lib/nutrition/daily-summary";
import { goalsForDate } from "@/lib/meal-plan/plan";
import { ideaTotals, openIdeaForReview, profileForAi } from "@/lib/ai/idea-draft";
import { getTodayIsoDate, useLoggerStore } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";
import type { AiMealIdea } from "@/lib/ai/schemas";
import type { PantryLocation } from "@/types/training";
import { isAiEnabled } from "@/lib/app-mode";

type MealType = "any" | "breakfast" | "lunch" | "dinner" | "snack";

const MEAL_TYPES: Array<{ value: MealType; label: string }> = [
  { value: "any", label: "Cualquiera" },
  { value: "breakfast", label: "Desayuno" },
  { value: "lunch", label: "Comida" },
  { value: "dinner", label: "Cena" },
  { value: "snack", label: "Merienda" },
];

const card = "bg-card border border-border rounded-2xl p-4";

export default function PantryPage() {
  const today = getTodayIsoDate();
  const [location, setLocation] = useState<PantryLocation>("fridge");
  const [text, setText] = useState("");
  const [mealType, setMealType] = useState<MealType>("any");
  const [strict, setStrict] = useState(true);
  const [ideas, setIdeas] = useState<AiMealIdea[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openSteps, setOpenSteps] = useState<number | null>(0);

  const items = useLiveQuery(() => db.pantryItems.toArray(), []);
  const goals = useLiveQuery(() => db.userGoals.get("active"), []);
  const logs = useLiveQuery(() => db.foodLogs.where("date").equals(today).toArray(), [today]);

  const summary = useMemo(
    () => aggregateDailySummary(logs ?? [], goalsForDate(goals, today)),
    [logs, goals, today]
  );

  const byLocation = useMemo(() => {
    const map: Record<PantryLocation, typeof items> = { fridge: [], freezer: [], pantry: [] };
    for (const it of (items ?? []).slice().sort((a, b) => a.name.localeCompare(b.name, "es"))) {
      map[it.location]!.push(it);
    }
    return map;
  }, [items]);

  const haveKeys = useMemo(() => new Set((items ?? []).map((i) => normalizeText(i.name))), [items]);
  const suggestions = PANTRY_SUGGESTIONS[location].filter((s) => !haveKeys.has(normalizeText(s))).slice(0, 10);
  const total = items?.length ?? 0;

  const add = async (raw: string) => {
    const names = parseIngredientList(raw);
    if (names.length === 0) return;
    triggerHaptic(8);
    await addPantryItems(names, location);
    setText("");
  };

  const generate = async () => {
    if (!items || items.length === 0 || loading) return;
    triggerHaptic(10);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/meal-ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remaining: {
            calories: summary.calories.remaining,
            protein: summary.protein.remaining,
            carbs: summary.carbs.remaining,
            fat: summary.fat.remaining,
            fiber: summary.fiber.remaining,
          },
          pantry: {
            ingredients: items.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map(pantryItemLabel),
            strict,
            mealType,
          },
          profile: profileForAi(goals),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        useLoggerStore.getState().setSyncAuthLocked(true);
        throw new Error("Introduce tu clave de acceso para usar la IA.");
      }
      if (!res.ok) throw new Error(data.error || `No se pudieron generar ideas (estado ${res.status})`);
      if (!Array.isArray(data.ideas) || data.ideas.length === 0) throw new Error("No llegaron ideas. Inténtalo de nuevo.");
      setIdeas(data.ideas as AiMealIdea[]);
      setOpenSteps(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-4 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8 max-w-3xl w-full mx-auto">
        <StaggerItem>
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Nevera y despensa</h1>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Apunta lo que tienes y te digo qué puedes cocinar
              </p>
            </div>
            <SettingsHeaderLink />
          </header>
        </StaggerItem>

        <StaggerItem className={`${card} space-y-3`}>
          <SegmentedControl<PantryLocation>
            ariaLabel="Dónde está"
            value={location}
            onChange={(v) => {
              triggerHaptic(6);
              setLocation(v);
            }}
            className="w-full bg-surface-sub p-1"
            buttonClassName="flex-1 text-xs py-2"
            options={PANTRY_LOCATIONS.map((l) => ({ value: l.id, label: `${l.emoji} ${l.label}` }))}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void add(text);
            }}
            className="flex gap-2"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Escribe: huevos, arroz, pollo…"
              aria-label="Añadir ingredientes"
              enterKeyHint="done"
              className="flex-1 min-w-0 h-12 px-4 rounded-xl bg-background border border-border text-base"
            />
            <button type="submit" aria-label="Añadir" className="w-12 h-12 rounded-xl liquid-pill-primary flex items-center justify-center shrink-0">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          </form>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Sugerencias">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void add(s)}
                  className="h-8 px-3 rounded-full liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  + {s}
                </button>
              ))}
            </div>
          )}
        </StaggerItem>

        {PANTRY_LOCATIONS.map((loc) => {
          const list = byLocation[loc.id] ?? [];
          if (list.length === 0) return null;
          return (
            <StaggerItem key={loc.id} className={card}>
              <section aria-label={loc.label}>
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="text-sm font-bold">
                    {loc.emoji} {loc.label} <span className="text-muted-foreground font-normal">({list.length})</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => void clearPantryLocation(loc.id)}
                    className="text-[11px] text-muted-foreground inline-flex items-center gap-1"
                    aria-label={`Vaciar ${loc.label}`}
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" /> Vaciar
                  </button>
                </div>
                <ul className="flex flex-wrap gap-1.5">
                  {list.map((it) => (
                    <li key={it.id}>
                      <span className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full bg-surface-sub border border-border text-sm" data-testid="pantry-item">
                        {pantryItemLabel(it)}
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            void removePantryItem(it.id);
                          }}
                          aria-label={`Quitar ${it.name}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </StaggerItem>
          );
        })}

        {isAiEnabled() && <StaggerItem className="rounded-2xl border border-brand/40 bg-brand-soft p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ChefHat className="w-5 h-5 text-brand" aria-hidden="true" />
            <h2 className="text-base font-bold">¿Qué me hago?</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Te quedan hoy <strong className="text-foreground">{Math.max(0, Math.round(summary.calories.remaining))} kcal</strong> y{" "}
            <strong className="text-foreground">{Math.max(0, Math.round(summary.protein.remaining))} g de proteína</strong>.
            {goals?.athlete?.allergies?.length ? ` Sin: ${goals.athlete.allergies.join(", ").toLowerCase()}.` : ""}
          </p>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1" role="group" aria-label="Tipo de comida">
            {MEAL_TYPES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={mealType === m.value}
                onClick={() => setMealType(m.value)}
                className={`shrink-0 h-9 px-3.5 rounded-full text-xs font-semibold border ${
                  mealType === m.value ? "bg-brand text-brand-foreground border-brand" : "bg-card border-border"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              Solo con lo que tengo
              <span className="block text-[11px] text-muted-foreground">Si lo desactivas puede añadir 1–2 cosas para comprar</span>
            </span>
            <input
              type="checkbox"
              checked={strict}
              onChange={(e) => setStrict(e.target.checked)}
              aria-label="Solo con lo que tengo"
              className="w-5 h-5 accent-[var(--brand)]"
            />
          </label>
          <button
            type="button"
            disabled={total === 0 || loading}
            onClick={() => void generate()}
            className="w-full h-12 rounded-xl liquid-pill-primary text-sm flex items-center justify-center gap-2 disabled:opacity-40"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
            {loading ? "Pensando recetas…" : total === 0 ? "Añade ingredientes primero" : "Dame ideas"}
          </button>
          {error && <p className="text-xs text-[var(--neutral-over)]">{error}</p>}
        </StaggerItem>}

        {ideas.map((idea, idx) => {
          const t = ideaTotals(idea);
          const missing = idea.missingIngredients ?? [];
          return (
            <StaggerItem key={`${idea.title}-${idx}`} className={`${card} space-y-2.5`}>
              <article data-testid="pantry-idea">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-bold leading-snug">{idea.title}</h3>
                  {idea.prepMinutes !== undefined && (
                    <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock className="w-3 h-3" aria-hidden="true" /> {idea.prepMinutes} min
                    </span>
                  )}
                </div>
                {idea.summary && <p className="text-xs text-muted-foreground mt-1">{idea.summary}</p>}
                <p className="text-sm font-semibold tabular-nums mt-2">
                  {Math.round(t.calories)} kcal · <span style={{ color: "var(--macro-protein)" }}>{Math.round(t.protein)} g proteína</span>
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {idea.items.map((it) => `${it.name} ${Math.round(it.grams)} g`).join(" · ")}
                </p>
                {missing.length > 0 && (
                  <p className="text-xs mt-2 inline-flex items-start gap-1.5 text-[var(--neutral-over)]">
                    <ShoppingBasket className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
                    Te falta: {missing.join(", ")}
                  </p>
                )}
                {idea.steps && idea.steps.length > 0 && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => setOpenSteps(openSteps === idx ? null : idx)}
                      aria-expanded={openSteps === idx}
                      className="text-xs font-semibold text-brand"
                    >
                      {openSteps === idx ? "Ocultar receta" : "Ver receta"}
                    </button>
                    {openSteps === idx && (
                      <ol className="list-decimal pl-5 mt-1.5 space-y-1 text-sm">
                        {idea.steps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => openIdeaForReview(idea)}
                  className="mt-3 w-full h-11 rounded-xl liquid-pill-glass text-sm font-semibold"
                >
                  Me lo hago: revisar y registrar
                </button>
              </article>
            </StaggerItem>
          );
        })}
      </PageStagger>
    </AppShell>
  );
}
