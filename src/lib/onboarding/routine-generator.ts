import type { AthleteProfile, EquipmentAccess, Limitation } from '@/types/athlete';
import type { WeekdayKey } from '@/types/nutrition';
import type { ExerciseScheme } from '@/lib/training/repo';

/**
 * Generador de rutinas a partir del perfil del cuestionario inicial.
 * Elige la división según los días disponibles, los ejercicios según el
 * material y evita los que cargan zonas con molestias.
 */

type Pattern =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'legCurl'
  | 'quadIso'
  | 'calf'
  | 'hPush'
  | 'inclinePush'
  | 'vPush'
  | 'hPull'
  | 'vPull'
  | 'lateral'
  | 'rearDelt'
  | 'fly'
  | 'biceps'
  | 'triceps'
  | 'core';

interface LibraryExercise {
  id: string;
  name: string;
  equipment: EquipmentAccess[];
  avoid?: Limitation[];
  compound: boolean;
  /** Incremento de peso en kg (0 = progresar en repeticiones). */
  inc: number;
  /** Solo para ciertos objetivos/experiencia. */
  onlyFor?: { strength?: boolean; minExperience?: 'intermediate' | 'advanced' };
}

const FULL: EquipmentAccess[] = ['full_gym'];
const GYM: EquipmentAccess[] = ['full_gym', 'basic_gym'];
const DB: EquipmentAccess[] = ['full_gym', 'basic_gym', 'home_dumbbells'];
const HOME: EquipmentAccess[] = ['home_dumbbells', 'bodyweight'];
const ALL: EquipmentAccess[] = ['full_gym', 'basic_gym', 'home_dumbbells', 'bodyweight'];

export const EXERCISE_LIBRARY: Record<Pattern, LibraryExercise[]> = {
  squat: [
    { id: 'ex:barbell-squat', name: 'Sentadilla con barra', equipment: FULL, avoid: ['knee', 'lower_back'], compound: true, inc: 2.5 },
    { id: 'ex:leg-press', name: 'Prensa de piernas', equipment: GYM, compound: true, inc: 5 },
    { id: 'ex:hack-squat', name: 'Sentadilla hack', equipment: FULL, avoid: ['knee'], compound: true, inc: 5 },
    { id: 'ex:goblet-squat', name: 'Sentadilla goblet', equipment: DB, avoid: ['knee'], compound: true, inc: 2 },
    { id: 'ex:bodyweight-squat', name: 'Sentadilla sin peso', equipment: ['bodyweight'], avoid: ['knee'], compound: true, inc: 0 },
    { id: 'ex:single-leg-glute-bridge', name: 'Puente de glúteo a una pierna', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  hinge: [
    { id: 'ex:barbell-deadlift', name: 'Peso muerto con barra', equipment: FULL, avoid: ['lower_back'], compound: true, inc: 2.5, onlyFor: { strength: true } },
    { id: 'ex:romanian-deadlift', name: 'Peso muerto rumano', equipment: FULL, avoid: ['lower_back'], compound: true, inc: 2.5 },
    { id: 'ex:barbell-hip-thrust', name: 'Hip thrust con barra', equipment: GYM, compound: true, inc: 2.5 },
    { id: 'ex:stiff-legged-dumbbell-deadlift', name: 'Peso muerto rumano con mancuernas', equipment: DB, avoid: ['lower_back'], compound: true, inc: 2 },
    { id: 'ex:single-leg-glute-bridge', name: 'Puente de glúteo a una pierna', equipment: HOME, compound: true, inc: 0 },
  ],
  lunge: [
    { id: 'ex:split-squat-with-dumbbells', name: 'Sentadilla búlgara con mancuernas', equipment: DB, avoid: ['knee'], compound: true, inc: 2 },
    { id: 'ex:dumbbell-step-ups', name: 'Subidas al cajón con mancuernas', equipment: DB, avoid: ['knee'], compound: true, inc: 2 },
    { id: 'ex:dumbbell-lunges', name: 'Zancadas con mancuernas', equipment: DB, avoid: ['knee'], compound: true, inc: 2 },
    { id: 'ex:bodyweight-walking-lunge', name: 'Zancadas caminando', equipment: ['bodyweight'], avoid: ['knee'], compound: true, inc: 0 },
    { id: 'ex:barbell-hip-thrust', name: 'Hip thrust con barra', equipment: GYM, compound: true, inc: 2.5 },
    { id: 'ex:single-leg-glute-bridge', name: 'Puente de glúteo a una pierna', equipment: HOME, compound: true, inc: 0 },
  ],
  legCurl: [
    { id: 'ex:lying-leg-curls', name: 'Curl femoral tumbado', equipment: GYM, compound: false, inc: 2.5 },
    { id: 'ex:seated-leg-curl', name: 'Curl femoral sentado', equipment: GYM, compound: false, inc: 2.5 },
    { id: 'ex:stiff-legged-dumbbell-deadlift', name: 'Peso muerto rumano con mancuernas', equipment: ['home_dumbbells'], avoid: ['lower_back'], compound: true, inc: 2 },
    { id: 'ex:single-leg-glute-bridge', name: 'Puente de glúteo a una pierna', equipment: HOME, compound: false, inc: 0 },
  ],
  quadIso: [
    { id: 'ex:leg-extensions', name: 'Extensión de cuádriceps', equipment: GYM, avoid: ['knee'], compound: false, inc: 2.5 },
    { id: 'ex:dumbbell-step-ups', name: 'Subidas al cajón con mancuernas', equipment: ['home_dumbbells'], avoid: ['knee'], compound: true, inc: 2 },
  ],
  calf: [
    { id: 'ex:standing-machine-calf-raise', name: 'Elevación de gemelos de pie en máquina', equipment: GYM, compound: false, inc: 5 },
    { id: 'ex:seated-machine-calf-raise', name: 'Elevación de gemelos sentado', equipment: GYM, compound: false, inc: 5 },
    { id: 'ex:standing-dumbbell-calf-raise', name: 'Elevación de gemelos con mancuerna', equipment: HOME, compound: false, inc: 2 },
  ],
  hPush: [
    { id: 'ex:barbell-bench-press', name: 'Press banca con barra', equipment: FULL, avoid: ['shoulder'], compound: true, inc: 2.5 },
    { id: 'ex:dumbbell-bench-press', name: 'Press banca con mancuernas', equipment: GYM, compound: true, inc: 2 },
    { id: 'ex:machine-bench-press', name: 'Press de pecho en máquina', equipment: GYM, compound: true, inc: 5 },
    { id: 'ex:dumbbell-floor-press', name: 'Press en suelo con mancuernas', equipment: ['home_dumbbells'], compound: true, inc: 2 },
    { id: 'ex:pushups', name: 'Flexiones', equipment: ['bodyweight'], avoid: ['wrist'], compound: true, inc: 0 },
    { id: 'ex:incline-push-up', name: 'Flexiones inclinadas', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  inclinePush: [
    { id: 'ex:incline-dumbbell-press', name: 'Press inclinado con mancuernas', equipment: GYM, compound: true, inc: 2 },
    { id: 'ex:barbell-incline-bench-press', name: 'Press inclinado con barra', equipment: FULL, avoid: ['shoulder'], compound: true, inc: 2.5 },
    { id: 'ex:dumbbell-floor-press', name: 'Press en suelo con mancuernas', equipment: ['home_dumbbells'], compound: true, inc: 2 },
    { id: 'ex:incline-push-up', name: 'Flexiones inclinadas', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  vPush: [
    { id: 'ex:standing-military-press', name: 'Press militar de pie', equipment: FULL, avoid: ['shoulder', 'lower_back'], compound: true, inc: 2.5 },
    { id: 'ex:seated-dumbbell-press', name: 'Press de hombro sentado con mancuernas', equipment: DB, avoid: ['shoulder'], compound: true, inc: 2 },
    { id: 'ex:machine-shoulder-military-press', name: 'Press de hombro en máquina', equipment: GYM, avoid: ['shoulder'], compound: true, inc: 2.5 },
    { id: 'ex:side-lateral-raise', name: 'Elevaciones laterales', equipment: DB, compound: false, inc: 1 },
    { id: 'ex:incline-push-up', name: 'Flexiones inclinadas', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  hPull: [
    { id: 'ex:seated-cable-rows', name: 'Remo sentado en polea', equipment: GYM, compound: true, inc: 2.5 },
    { id: 'ex:bent-over-barbell-row', name: 'Remo con barra', equipment: FULL, avoid: ['lower_back'], compound: true, inc: 2.5 },
    { id: 'ex:one-arm-dumbbell-row', name: 'Remo con mancuerna a una mano', equipment: DB, compound: true, inc: 2 },
    { id: 'ex:dumbbell-incline-row', name: 'Remo con mancuernas en banco inclinado', equipment: DB, compound: true, inc: 2 },
    { id: 'ex:inverted-row', name: 'Remo invertido', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  vPull: [
    { id: 'ex:pullups', name: 'Dominadas', equipment: GYM, avoid: ['shoulder', 'elbow'], compound: true, inc: 2.5, onlyFor: { minExperience: 'intermediate' } },
    { id: 'ex:wide-grip-lat-pulldown', name: 'Jalón al pecho agarre ancho', equipment: GYM, compound: true, inc: 2.5 },
    { id: 'ex:chin-up', name: 'Dominadas supinas', equipment: GYM, avoid: ['elbow', 'shoulder'], compound: true, inc: 2.5, onlyFor: { minExperience: 'intermediate' } },
    { id: 'ex:dumbbell-incline-row', name: 'Remo con mancuernas en banco inclinado', equipment: ['home_dumbbells'], compound: true, inc: 2 },
    { id: 'ex:inverted-row', name: 'Remo invertido', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  lateral: [
    { id: 'ex:cable-seated-lateral-raise', name: 'Elevaciones laterales en polea', equipment: GYM, compound: false, inc: 1 },
    { id: 'ex:side-lateral-raise', name: 'Elevaciones laterales', equipment: DB, compound: false, inc: 1 },
    { id: 'ex:plank', name: 'Plancha', equipment: ['bodyweight'], compound: false, inc: 0 },
  ],
  rearDelt: [
    { id: 'ex:face-pull', name: 'Face pull', equipment: GYM, compound: false, inc: 2.5 },
    { id: 'ex:reverse-flyes', name: 'Pájaros (aperturas inversas)', equipment: DB, compound: false, inc: 1 },
    { id: 'ex:inverted-row', name: 'Remo invertido', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  fly: [
    { id: 'ex:machine-chest-fly', name: 'Aperturas en máquina (contractor)', equipment: GYM, avoid: ['shoulder'], compound: false, inc: 2.5 },
    { id: 'ex:dumbbell-flyes', name: 'Aperturas con mancuernas', equipment: ['home_dumbbells'], avoid: ['shoulder'], compound: false, inc: 1 },
    { id: 'ex:pushups', name: 'Flexiones', equipment: ['bodyweight'], avoid: ['wrist'], compound: true, inc: 0 },
  ],
  biceps: [
    { id: 'ex:barbell-curl', name: 'Curl de bíceps con barra', equipment: FULL, avoid: ['elbow', 'wrist'], compound: false, inc: 1 },
    { id: 'ex:dumbbell-bicep-curl', name: 'Curl de bíceps con mancuernas', equipment: DB, compound: false, inc: 1 },
    { id: 'ex:hammer-curl', name: 'Curl martillo', equipment: DB, compound: false, inc: 1 },
    { id: 'ex:inverted-row', name: 'Remo invertido', equipment: ['bodyweight'], compound: true, inc: 0 },
  ],
  triceps: [
    { id: 'ex:triceps-pushdown-rope-attachment', name: 'Extensión de tríceps con cuerda', equipment: GYM, compound: false, inc: 2.5 },
    { id: 'ex:lying-triceps-press', name: 'Press francés', equipment: FULL, avoid: ['elbow'], compound: false, inc: 1 },
    { id: 'ex:tricep-dumbbell-kickback', name: 'Patada de tríceps', equipment: DB, compound: false, inc: 1 },
    { id: 'ex:bench-dips', name: 'Fondos en banco', equipment: ['bodyweight'], avoid: ['shoulder'], compound: false, inc: 0 },
    { id: 'ex:pushups', name: 'Flexiones', equipment: ['bodyweight'], avoid: ['wrist'], compound: true, inc: 0 },
  ],
  core: [
    { id: 'ex:cable-crunch', name: 'Crunch en polea', equipment: GYM, compound: false, inc: 2.5 },
    { id: 'ex:hanging-leg-raise', name: 'Elevación de piernas colgado', equipment: GYM, avoid: ['lower_back', 'shoulder'], compound: false, inc: 0 },
    { id: 'ex:dead-bug', name: 'Dead bug', equipment: ALL, compound: false, inc: 0 },
    { id: 'ex:plank', name: 'Plancha', equipment: ALL, compound: false, inc: 0 },
  ],
};

interface DayTemplate {
  name: string;
  slots: Array<{ pattern: Pattern; variant?: number }>;
}

const T = (pattern: Pattern, variant = 0) => ({ pattern, variant });

const FULL_A: DayTemplate = { name: 'Cuerpo completo A', slots: [T('squat'), T('hPush'), T('hPull'), T('hinge'), T('lateral'), T('biceps'), T('core')] };
const FULL_B: DayTemplate = { name: 'Cuerpo completo B', slots: [T('hinge', 1), T('inclinePush'), T('vPull'), T('lunge'), T('triceps'), T('calf'), T('core', 1)] };
const FULL_C: DayTemplate = { name: 'Cuerpo completo C', slots: [T('squat', 1), T('vPush'), T('hPull', 1), T('legCurl'), T('rearDelt'), T('biceps', 1), T('core')] };
const UPPER_A: DayTemplate = { name: 'Torso A', slots: [T('hPush'), T('hPull'), T('vPush'), T('vPull'), T('lateral'), T('biceps'), T('triceps')] };
const LOWER_A: DayTemplate = { name: 'Pierna A', slots: [T('squat'), T('hinge'), T('lunge'), T('quadIso'), T('calf'), T('core')] };
const UPPER_B: DayTemplate = { name: 'Torso B', slots: [T('inclinePush'), T('vPull', 1), T('hPull', 1), T('fly'), T('rearDelt'), T('triceps', 1), T('biceps', 1)] };
const LOWER_B: DayTemplate = { name: 'Pierna B', slots: [T('hinge', 1), T('squat', 1), T('legCurl'), T('lunge', 1), T('calf', 1), T('core', 1)] };
const PUSH_A: DayTemplate = { name: 'Empuje', slots: [T('hPush'), T('inclinePush'), T('vPush'), T('lateral'), T('fly'), T('triceps')] };
const PULL_A: DayTemplate = { name: 'Tirón', slots: [T('vPull'), T('hPull'), T('hPull', 1), T('rearDelt'), T('biceps'), T('biceps', 2)] };
const LEGS_A: DayTemplate = { name: 'Pierna', slots: [T('squat'), T('hinge'), T('lunge'), T('legCurl'), T('quadIso'), T('calf'), T('core')] };
const PUSH_B: DayTemplate = { name: 'Empuje B', slots: [T('inclinePush'), T('hPush', 1), T('vPush', 1), T('lateral', 1), T('triceps', 1), T('fly')] };
const PULL_B: DayTemplate = { name: 'Tirón B', slots: [T('hPull', 1), T('vPull', 1), T('hPull'), T('rearDelt', 1), T('biceps', 1), T('core')] };
const LEGS_B: DayTemplate = { name: 'Pierna B', slots: [T('hinge', 1), T('squat', 1), T('lunge', 1), T('legCurl', 1), T('calf', 1), T('core', 1)] };

export function splitForDays(days: number): { label: string; templates: DayTemplate[] } {
  if (days <= 2) return { label: 'Cuerpo completo (2 días)', templates: [FULL_A, FULL_B] };
  if (days === 3) return { label: 'Cuerpo completo (3 días)', templates: [FULL_A, FULL_B, FULL_C] };
  if (days === 4) return { label: 'Torso / Pierna', templates: [UPPER_A, LOWER_A, UPPER_B, LOWER_B] };
  if (days === 5) return { label: 'Torso / Pierna + Empuje / Tirón / Pierna', templates: [UPPER_A, LOWER_A, PUSH_A, PULL_A, LEGS_A] };
  return { label: 'Empuje / Tirón / Pierna ×2', templates: [PUSH_A, PULL_A, LEGS_A, PUSH_B, PULL_B, LEGS_B] };
}

export const DEFAULT_TRAINING_DAYS: Record<number, WeekdayKey[]> = {
  2: ['mon', 'thu'],
  3: ['mon', 'wed', 'fri'],
  4: ['mon', 'tue', 'thu', 'fri'],
  5: ['mon', 'tue', 'wed', 'fri', 'sat'],
  6: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
};

const EXPERIENCE_RANK = { beginner: 0, intermediate: 1, advanced: 2 } as const;

export function availableOptions(pattern: Pattern, profile: Pick<AthleteProfile, 'equipment' | 'limitations' | 'goal' | 'experience'>): LibraryExercise[] {
  return EXERCISE_LIBRARY[pattern].filter((ex) => {
    if (!ex.equipment.includes(profile.equipment)) return false;
    if (ex.avoid?.some((l) => profile.limitations.includes(l))) return false;
    if (ex.onlyFor?.strength && profile.goal !== 'strength') return false;
    if (ex.onlyFor?.minExperience && EXPERIENCE_RANK[profile.experience] < EXPERIENCE_RANK[ex.onlyFor.minExperience]) return false;
    return true;
  });
}

export function exercisesPerSession(profile: Pick<AthleteProfile, 'sessionMinutes' | 'experience'>): number {
  const base = profile.sessionMinutes <= 45 ? 4 : profile.sessionMinutes <= 60 ? 5 : profile.sessionMinutes <= 75 ? 6 : 7;
  const adj = profile.experience === 'beginner' ? -1 : profile.experience === 'advanced' ? 1 : 0;
  return Math.max(4, Math.min(8, base + adj));
}

export function schemeFor(
  ex: Pick<LibraryExercise, 'compound' | 'inc'>,
  profile: Pick<AthleteProfile, 'goal' | 'experience'>,
  isFirst: boolean
): ExerciseScheme {
  const sets = ex.compound
    ? profile.experience === 'advanced'
      ? 4
      : 3
    : profile.experience === 'beginner'
      ? 2
      : 3;
  if (ex.inc === 0) {
    return { sets, repMin: 8, repMax: 15, restSec: 75, weightIncrementKg: 0 };
  }
  if (ex.compound && profile.goal === 'strength' && isFirst) {
    return { sets: sets + 1, repMin: 3, repMax: 6, restSec: 180, weightIncrementKg: ex.inc };
  }
  if (ex.compound) {
    return profile.experience === 'beginner'
      ? { sets, repMin: 8, repMax: 12, restSec: 120, weightIncrementKg: ex.inc }
      : { sets, repMin: 6, repMax: 10, restSec: 150, weightIncrementKg: ex.inc };
  }
  return { sets, repMin: 10, repMax: 15, restSec: 75, weightIncrementKg: ex.inc };
}

export interface GeneratedExercise extends ExerciseScheme {
  exerciseId: string;
  exerciseName: string;
}

export interface GeneratedRoutine {
  name: string;
  weekdays: WeekdayKey[];
  exercises: GeneratedExercise[];
}

const ORDER: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export function generateRoutines(
  profile: Pick<AthleteProfile, 'equipment' | 'limitations' | 'goal' | 'experience' | 'trainingDays' | 'sessionMinutes'>
): { splitLabel: string; routines: GeneratedRoutine[] } {
  const days = ORDER.filter((d) => profile.trainingDays.includes(d));
  const count = Math.max(2, Math.min(6, days.length || 3));
  const { label, templates } = splitForDays(count);
  const max = exercisesPerSession(profile);

  const routines = templates.map((tpl, idx) => {
    const used = new Set<string>();
    const exercises: GeneratedExercise[] = [];
    for (const slot of tpl.slots) {
      if (exercises.length >= max) break;
      const options = availableOptions(slot.pattern, profile).filter((o) => !used.has(o.id));
      if (options.length === 0) continue;
      const pick = options[(slot.variant ?? 0) % options.length];
      used.add(pick.id);
      exercises.push({
        exerciseId: pick.id,
        exerciseName: pick.name,
        ...schemeFor(pick, profile, exercises.length === 0),
      });
    }
    return { name: tpl.name, weekdays: days[idx] ? [days[idx]] : [], exercises };
  });

  return { splitLabel: label, routines };
}
