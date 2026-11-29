"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, ChevronRight, Dumbbell, Flame, Loader2 } from "lucide-react";
import { db } from "@/lib/db/opencalory-db";
import { ONBOARDING_SKIP_KEY, applyOnboarding, previewOnboarding } from "@/lib/onboarding/apply";
import { DEFAULT_TRAINING_DAYS } from "@/lib/onboarding/routine-generator";
import { WEEKDAY_ORDER, WEEKDAY_SHORT_ES } from "@/lib/training/weekdays";
import { EASE_EXPRESSIVE, isTestEnvironment, triggerHaptic } from "@/lib/motion";
import type {
  AthleteProfile,
  DailyActivity,
  DietType,
  EquipmentAccess,
  ExperienceLevel,
  FitnessGoal,
  GoalPace,
  Limitation,
} from "@/types/athlete";

const DRAFT_KEY = "nachofit_onboarding_draft";

type Draft = Omit<AthleteProfile, "onboardedAt">;

const DEFAULT_DRAFT: Draft = {
  name: "",
  goal: "gain_muscle",
  pace: "moderate",
  sex: "male",
  age: 30,
  heightCm: 175,
  weightKg: 75,
  targetWeightKg: null,
  dailyActivity: "light",
  experience: "beginner",
  trainingDays: DEFAULT_TRAINING_DAYS[4],
  sessionMinutes: 60,
  equipment: "full_gym",
  limitations: [],
  limitationsNote: "",
  dietType: "omnivore",
  mealsPerDay: 4,
  allergies: [],
};

const GOALS: Array<{ value: FitnessGoal; title: string; desc: string; emoji: string }> = [
  { value: "lose_fat", title: "Perder grasa", desc: "Bajar de peso manteniendo el músculo", emoji: "🔥" },
  { value: "gain_muscle", title: "Ganar músculo", desc: "Volumen con el mínimo de grasa", emoji: "💪" },
  { value: "recomp", title: "Recomposición", desc: "Perder grasa y ganar músculo a la vez", emoji: "⚖️" },
  { value: "strength", title: "Ganar fuerza", desc: "Mover más kilos en los básicos", emoji: "🏋️" },
  { value: "maintain", title: "Mantenerme", desc: "Estar en forma y sano", emoji: "✅" },
];

const ACTIVITY: Array<{ value: DailyActivity; title: string; desc: string }> = [
  { value: "sedentary", title: "Sedentaria", desc: "Trabajo sentado, menos de 5.000 pasos" },
  { value: "light", title: "Ligera", desc: "5.000–8.000 pasos al día" },
  { value: "active", title: "Activa", desc: "8.000–12.000 pasos o trabajo de pie" },
  { value: "very_active", title: "Muy activa", desc: "Más de 12.000 pasos o trabajo físico" },
];

const EXPERIENCE: Array<{ value: ExperienceLevel; title: string; desc: string }> = [
  { value: "beginner", title: "Principiante", desc: "Menos de 1 año entrenando con constancia" },
  { value: "intermediate", title: "Intermedio", desc: "1–3 años, conozco los ejercicios básicos" },
  { value: "advanced", title: "Avanzado", desc: "Más de 3 años, progreso cuesta" },
];

const EQUIPMENT: Array<{ value: EquipmentAccess; title: string; desc: string }> = [
  { value: "full_gym", title: "Gimnasio completo", desc: "Barras, rack, máquinas, poleas y mancuernas" },
  { value: "basic_gym", title: "Gimnasio básico", desc: "Máquinas, poleas y mancuernas (sin rack)" },
  { value: "home_dumbbells", title: "En casa con mancuernas", desc: "Mancuernas y quizá un banco" },
  { value: "bodyweight", title: "Sin material", desc: "Peso corporal" },
];

const LIMITATIONS: Array<{ value: Limitation; label: string }> = [
  { value: "shoulder", label: "Hombro" },
  { value: "knee", label: "Rodilla" },
  { value: "lower_back", label: "Zona lumbar" },
  { value: "wrist", label: "Muñeca" },
  { value: "elbow", label: "Codo" },
];

const DIETS: Array<{ value: DietType; title: string }> = [
  { value: "omnivore", title: "Como de todo" },
  { value: "pescatarian", title: "Pescetariana" },
  { value: "vegetarian", title: "Vegetariana" },
  { value: "vegan", title: "Vegana" },
];

const ALLERGIES = ["Lactosa", "Gluten", "Frutos secos", "Huevo", "Marisco", "Pescado", "Soja"];

const PACES: Record<"lose" | "gain", Array<{ value: GoalPace; title: string; desc: string }>> = {
  lose: [
    { value: "slow", title: "Suave", desc: "≈0,25 % del peso por semana, muy llevadero" },
    { value: "moderate", title: "Moderado", desc: "≈0,5 % por semana (recomendado)" },
    { value: "fast", title: "Rápido", desc: "≈0,75 % por semana, más exigente" },
  ],
  gain: [
    { value: "slow", title: "Limpio", desc: "+150 kcal: poca grasa, más lento" },
    { value: "moderate", title: "Equilibrado", desc: "+250 kcal (recomendado)" },
    { value: "fast", title: "Rápido", desc: "+400 kcal: más rápido, algo más de grasa" },
  ],
};

const STEPS = ["intro", "goal", "body", "activity", "experience", "schedule", "equipment", "limits", "diet", "summary"] as const;
type Step = (typeof STEPS)[number];

function readDraft(): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? ({ ...DEFAULT_DRAFT, ...JSON.parse(raw) } as Draft) : null;
  } catch {
    return null;
  }
}

function OptionCard({
  selected,
  onClick,
  title,
  desc,
  emoji,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  desc?: string;
  emoji?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={() => {
        triggerHaptic(8);
        onClick();
      }}
      className={`w-full text-left rounded-2xl border px-4 py-3.5 flex items-center gap-3 transition-colors ${
        selected ? "border-brand bg-brand-soft" : "border-border bg-card hover:border-[var(--border-hairline)]"
      }`}
    >
      {emoji && <span className="text-2xl" aria-hidden="true">{emoji}</span>}
      <span className="flex-1 min-w-0">
        <span className="block text-base font-semibold text-foreground">{title}</span>
        {desc && <span className="block text-xs text-muted-foreground mt-0.5">{desc}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
          selected ? "border-brand bg-brand text-brand-foreground" : "border-[var(--border-hairline)]"
        }`}
      >
        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
      </span>
    </button>
  );
}

function Stepper({
  label,
  value,
  unit,
  step,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  step: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  return (
    <div className="bg-card border border-border rounded-2xl p-3.5 flex items-center justify-between gap-3">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Menos ${label}`} onClick={() => set(value - step)} className="w-10 h-10 rounded-full liquid-pill-glass text-lg font-bold">
          −
        </button>
        <label className="flex items-baseline gap-1">
          <input
            type="text"
            inputMode="decimal"
            aria-label={label}
            value={String(value).replace(".", ",")}
            onChange={(e) => {
              const n = Number(e.target.value.replace(",", "."));
              if (Number.isFinite(n)) onChange(n);
            }}
            onBlur={() => set(value)}
            className="w-16 h-10 bg-transparent border-0 text-center text-2xl font-bold tabular-nums !shadow-none"
          />
          <span className="text-xs text-muted-foreground">{unit}</span>
        </label>
        <button type="button" aria-label={`Más ${label}`} onClick={() => set(value + step)} className="w-10 h-10 rounded-full liquid-pill-glass text-lg font-bold">
          +
        </button>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        triggerHaptic(6);
        onClick();
      }}
      className={`h-11 px-4 rounded-full text-sm font-semibold border transition-colors ${
        active ? "bg-brand text-brand-foreground border-brand" : "bg-card text-foreground border-border"
      }`}
    >
      {children}
    </button>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const existing = useLiveQuery(() => db.userGoals.get("active"), []);
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [stepIdx, setStepIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carga: borrador en curso > perfil guardado > valores por defecto.
  useEffect(() => {
    if (loaded || existing === undefined) return;
    const fromDraft = readDraft();
    const athlete = existing?.athlete;
    const next = fromDraft ?? (athlete ? { ...DEFAULT_DRAFT, ...athlete } : DEFAULT_DRAFT);
    queueMicrotask(() => {
      setDraft(next);
      setLoaded(true);
    });
  }, [existing, loaded]);

  // Guardado automático del borrador en cada cambio.
  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // sin almacenamiento
    }
  }, [draft, loaded]);

  const step: Step = STEPS[stepIdx];
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const preview = useMemo(() => previewOnboarding({ ...draft, onboardedAt: 0 }), [draft]);

  const canContinue =
    step === "schedule"
      ? draft.trainingDays.length >= 2
      : step === "body"
        ? draft.age >= 14 && draft.heightCm >= 120 && draft.weightKg >= 35
        : true;

  const go = (dir: 1 | -1) => {
    triggerHaptic(10);
    setStepIdx((i) => Math.min(STEPS.length - 1, Math.max(0, i + dir)));
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  const finish = async () => {
    setSaving(true);
    setError(null);
    try {
      await applyOnboarding({ ...draft, onboardedAt: Date.now() });
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // sin almacenamiento
      }
      triggerHaptic(30);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  const skip = () => {
    try {
      window.localStorage.setItem(ONBOARDING_SKIP_KEY, "1");
    } catch {
      // sin almacenamiento
    }
    router.replace("/");
  };

  const lossOrGain = draft.goal === "lose_fat" ? "lose" : draft.goal === "gain_muscle" ? "gain" : null;
  const isTest = isTestEnvironment();

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-4" data-testid="onboarding">
      <div className="max-w-md w-full mx-auto flex-1 flex flex-col">
        <div className="flex items-center gap-3 h-11">
          {stepIdx > 0 ? (
            <button type="button" onClick={() => go(-1)} aria-label="Atrás" className="w-10 h-10 rounded-full liquid-pill-glass flex items-center justify-center">
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <span className="w-10" />
          )}
          <div className="flex-1 h-1.5 rounded-full bg-surface-sub overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length - 1} aria-valuenow={stepIdx}>
            <div className="h-full bg-brand rounded-full transition-[width] duration-300" style={{ width: `${(stepIdx / (STEPS.length - 1)) * 100}%` }} />
          </div>
          <button type="button" onClick={skip} className="text-xs text-muted-foreground px-2 h-10">
            Saltar
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={isTest ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={isTest ? undefined : { opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: EASE_EXPRESSIVE }}
            className="flex-1 pt-6 pb-4 space-y-4"
          >
            {step === "intro" && (
              <div className="space-y-6 pt-6">
                <div className="w-16 h-16 rounded-2xl bg-brand text-brand-foreground flex items-center justify-center text-2xl font-black tracking-tight">NF</div>
                <div className="space-y-2">
                  <h1 className="text-4xl font-black leading-[1.05]">
                    Vamos a <span className="text-brand">conocerte</span>.
                  </h1>
                  <p className="text-muted-foreground">
                    Unas preguntas rápidas (2 minutos) para calcular tus calorías y macros y montarte una rutina de gimnasio a tu medida. Podrás cambiarlo todo cuando quieras.
                  </p>
                </div>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">¿Cómo te llamas? (opcional)</span>
                  <input
                    value={draft.name ?? ""}
                    onChange={(e) => patch({ name: e.target.value })}
                    placeholder="Nacho"
                    className="w-full h-12 px-4 rounded-2xl bg-card border border-border text-base"
                  />
                </label>
              </div>
            )}

            {step === "goal" && (
              <>
                <h1 className="text-2xl font-black">¿Cuál es tu objetivo principal?</h1>
                <div role="radiogroup" className="space-y-2.5">
                  {GOALS.map((g) => (
                    <OptionCard key={g.value} selected={draft.goal === g.value} onClick={() => patch({ goal: g.value })} title={g.title} desc={g.desc} emoji={g.emoji} />
                  ))}
                </div>
              </>
            )}

            {step === "body" && (
              <>
                <h1 className="text-2xl font-black">Tus datos</h1>
                <p className="text-sm text-muted-foreground">Sirven para estimar tu gasto calórico.</p>
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Sexo">
                  <Chip active={draft.sex === "male"} onClick={() => patch({ sex: "male" })}>Hombre</Chip>
                  <Chip active={draft.sex === "female"} onClick={() => patch({ sex: "female" })}>Mujer</Chip>
                </div>
                <Stepper label="Edad" value={draft.age} unit="años" step={1} min={14} max={99} onChange={(v) => patch({ age: v })} />
                <Stepper label="Altura" value={draft.heightCm} unit="cm" step={1} min={120} max={230} onChange={(v) => patch({ heightCm: v })} />
                <Stepper label="Peso" value={draft.weightKg} unit="kg" step={0.5} min={35} max={250} onChange={(v) => patch({ weightKg: v })} />
                <Stepper
                  label="Peso objetivo"
                  value={draft.targetWeightKg ?? draft.weightKg}
                  unit="kg"
                  step={0.5}
                  min={35}
                  max={250}
                  onChange={(v) => patch({ targetWeightKg: v })}
                />
              </>
            )}

            {step === "activity" && (
              <>
                <h1 className="text-2xl font-black">¿Cómo es tu día a día fuera del gimnasio?</h1>
                <div role="radiogroup" className="space-y-2.5">
                  {ACTIVITY.map((a) => (
                    <OptionCard key={a.value} selected={draft.dailyActivity === a.value} onClick={() => patch({ dailyActivity: a.value })} title={a.title} desc={a.desc} />
                  ))}
                </div>
              </>
            )}

            {step === "experience" && (
              <>
                <h1 className="text-2xl font-black">¿Cuánta experiencia tienes con las pesas?</h1>
                <div role="radiogroup" className="space-y-2.5">
                  {EXPERIENCE.map((e) => (
                    <OptionCard key={e.value} selected={draft.experience === e.value} onClick={() => patch({ experience: e.value })} title={e.title} desc={e.desc} />
                  ))}
                </div>
              </>
            )}

            {step === "schedule" && (
              <>
                <h1 className="text-2xl font-black">¿Qué días puedes entrenar?</h1>
                <p className="text-sm text-muted-foreground">Elige entre 2 y 6 días. Con eso decidimos la división de tu rutina.</p>
                <div className="grid grid-cols-7 gap-1.5">
                  {WEEKDAY_ORDER.map((d) => {
                    const active = draft.trainingDays.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={active}
                        aria-label={WEEKDAY_SHORT_ES[d].long}
                        onClick={() => {
                          triggerHaptic(6);
                          const next = active ? draft.trainingDays.filter((x) => x !== d) : WEEKDAY_ORDER.filter((x) => x === d || draft.trainingDays.includes(x));
                          if (next.length <= 6) patch({ trainingDays: next });
                        }}
                        className={`h-14 rounded-2xl text-base font-bold border ${active ? "bg-brand text-brand-foreground border-brand" : "bg-card border-border"}`}
                      >
                        {WEEKDAY_SHORT_ES[d].letter}
                      </button>
                    );
                  })}
                </div>
                <p className="text-sm text-brand font-semibold">{draft.trainingDays.length} días · {preview.splitLabel}</p>
                <h2 className="text-lg font-bold pt-2">¿Cuánto dura cada sesión?</h2>
                <div className="flex flex-wrap gap-2">
                  {[45, 60, 75, 90].map((m) => (
                    <Chip key={m} active={draft.sessionMinutes === m} onClick={() => patch({ sessionMinutes: m })}>
                      {m} min
                    </Chip>
                  ))}
                </div>
              </>
            )}

            {step === "equipment" && (
              <>
                <h1 className="text-2xl font-black">¿Dónde entrenas?</h1>
                <div role="radiogroup" className="space-y-2.5">
                  {EQUIPMENT.map((e) => (
                    <OptionCard key={e.value} selected={draft.equipment === e.value} onClick={() => patch({ equipment: e.value })} title={e.title} desc={e.desc} />
                  ))}
                </div>
              </>
            )}

            {step === "limits" && (
              <>
                <h1 className="text-2xl font-black">¿Alguna lesión o molestia?</h1>
                <p className="text-sm text-muted-foreground">Evitaremos los ejercicios que más cargan esa zona.</p>
                <div className="flex flex-wrap gap-2">
                  <Chip active={draft.limitations.length === 0} onClick={() => patch({ limitations: [] })}>
                    Ninguna
                  </Chip>
                  {LIMITATIONS.map((l) => (
                    <Chip
                      key={l.value}
                      active={draft.limitations.includes(l.value)}
                      onClick={() =>
                        patch({
                          limitations: draft.limitations.includes(l.value)
                            ? draft.limitations.filter((x) => x !== l.value)
                            : [...draft.limitations, l.value],
                        })
                      }
                    >
                      {l.label}
                    </Chip>
                  ))}
                </div>
                <textarea
                  value={draft.limitationsNote ?? ""}
                  onChange={(e) => patch({ limitationsNote: e.target.value })}
                  rows={3}
                  placeholder="Detalles (opcional): p. ej. tendinitis en el hombro derecho"
                  className="w-full rounded-2xl bg-card border border-border p-3 text-base"
                />
              </>
            )}

            {step === "diet" && (
              <>
                <h1 className="text-2xl font-black">Tu alimentación</h1>
                <div className="grid grid-cols-2 gap-2">
                  {DIETS.map((d) => (
                    <Chip key={d.value} active={draft.dietType === d.value} onClick={() => patch({ dietType: d.value })}>
                      {d.title}
                    </Chip>
                  ))}
                </div>
                <h2 className="text-lg font-bold pt-1">¿Cuántas comidas haces al día?</h2>
                <div className="flex flex-wrap gap-2">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <Chip key={n} active={draft.mealsPerDay === n} onClick={() => patch({ mealsPerDay: n })}>
                      {n}
                    </Chip>
                  ))}
                </div>
                <h2 className="text-lg font-bold pt-1">Alergias o cosas que no tomas</h2>
                <div className="flex flex-wrap gap-2">
                  {ALLERGIES.map((a) => (
                    <Chip
                      key={a}
                      active={draft.allergies.includes(a)}
                      onClick={() =>
                        patch({ allergies: draft.allergies.includes(a) ? draft.allergies.filter((x) => x !== a) : [...draft.allergies, a] })
                      }
                    >
                      {a}
                    </Chip>
                  ))}
                </div>
                {lossOrGain && (
                  <>
                    <h2 className="text-lg font-bold pt-1">¿A qué ritmo?</h2>
                    <div role="radiogroup" className="space-y-2">
                      {PACES[lossOrGain].map((p) => (
                        <OptionCard key={p.value} selected={draft.pace === p.value} onClick={() => patch({ pace: p.value })} title={p.title} desc={p.desc} />
                      ))}
                    </div>
                  </>
                )}
              </>
            )}

            {step === "summary" && (
              <div className="space-y-4" data-testid="onboarding-summary">
                <h1 className="text-3xl font-black leading-tight">
                  {draft.name ? `${draft.name}, este` : "Este"} es <span className="text-brand">tu plan</span>
                </h1>
                <section className="rounded-3xl bg-card border border-border p-5 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Flame className="w-4 h-4 text-brand" aria-hidden="true" /> Dieta diaria
                  </div>
                  <div>
                    <span className="text-5xl font-black tabular-nums" data-testid="summary-kcal">
                      {preview.targets.dailyCalories.toLocaleString("es-ES")}
                    </span>
                    <span className="text-muted-foreground ml-1">kcal</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      { label: "Proteína", v: preview.targets.proteinG, color: "var(--macro-protein)" },
                      { label: "Hidratos", v: preview.targets.carbsG, color: "var(--macro-carbs)" },
                      { label: "Grasas", v: preview.targets.fatG, color: "var(--macro-fat)" },
                    ].map((m) => (
                      <div key={m.label} className="rounded-2xl bg-surface-sub p-3">
                        <div className="text-xl font-bold tabular-nums" style={{ color: m.color }}>{m.v} g</div>
                        <div className="text-[11px] text-muted-foreground">{m.label}</div>
                      </div>
                    ))}
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
                    {preview.targets.explanation.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </section>
                <section className="rounded-3xl bg-card border border-border p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Dumbbell className="w-4 h-4 text-brand" aria-hidden="true" /> {preview.splitLabel}
                  </div>
                  {preview.routines.map((r) => (
                    <div key={r.name} className="border-t border-border pt-2.5 first:border-0 first:pt-0">
                      <p className="text-sm font-bold">
                        {r.weekdays[0] ? WEEKDAY_SHORT_ES[r.weekdays[0]].long : ""} · {r.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.exercises.map((e) => `${e.exerciseName} ${e.sets}×${e.repMin}-${e.repMax}`).join(" · ")}
                      </p>
                    </div>
                  ))}
                  <p className="text-[11px] text-muted-foreground">
                    Doble progresión: cuando completes todas las series en el máximo de repeticiones, la app te dirá cuándo subir peso.
                  </p>
                </section>
                {error && <p className="text-sm text-[var(--neutral-over)]">{error}</p>}
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] pt-2">
          {step === "summary" ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void finish()}
              className="w-full h-14 rounded-2xl liquid-pill-primary text-base flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Check className="w-5 h-5" aria-hidden="true" />}
              Empezar con este plan
            </button>
          ) : (
            <button
              type="button"
              disabled={!canContinue}
              onClick={() => go(1)}
              className="w-full h-14 rounded-2xl liquid-pill-primary text-base flex items-center justify-center gap-1 disabled:opacity-40"
            >
              {step === "intro" ? "Empezar" : "Siguiente"} <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
