import type { AthleteProfile, DailyActivity, FitnessGoal, GoalPace } from '@/types/athlete';

export interface NutritionTargets {
  bmr: number;
  tdee: number;
  activityMultiplier: number;
  goalDeltaKcal: number;
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  proteinPerKg: number;
  /** Cambio de peso semanal esperado (kg, negativo = perder). */
  weeklyChangeKg: number;
  explanation: string[];
}

const BASE_ACTIVITY: Record<DailyActivity, number> = {
  sedentary: 1.2,
  light: 1.32,
  active: 1.45,
  very_active: 1.6,
};

/** % del peso corporal por semana al perder grasa. */
const LOSS_RATE: Record<GoalPace, number> = { slow: 0.0025, moderate: 0.005, fast: 0.0075 };
/** Superávit diario al ganar músculo (más con menos experiencia). */
const GAIN_SURPLUS: Record<GoalPace, number> = { slow: 150, moderate: 250, fast: 400 };

const PROTEIN_PER_KG: Record<FitnessGoal, number> = {
  lose_fat: 2.2,
  recomp: 2.2,
  gain_muscle: 1.8,
  strength: 1.8,
  maintain: 1.6,
};

const KCAL_PER_KG_FAT = 7700;

export function mifflinStJeor(p: Pick<AthleteProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return Math.round(p.sex === 'male' ? base + 5 : base - 161);
}

/** Multiplicador de actividad: actividad diaria + volumen de entreno semanal. */
export function activityMultiplier(p: Pick<AthleteProfile, 'dailyActivity' | 'trainingDays' | 'sessionMinutes'>): number {
  const weeklyHours = (p.trainingDays.length * p.sessionMinutes) / 60;
  const training = Math.min(0.25, weeklyHours * 0.035);
  return Math.round((BASE_ACTIVITY[p.dailyActivity] + training) * 1000) / 1000;
}

function round5(n: number): number {
  return Math.round(n / 5) * 5;
}

export function computeNutritionTargets(p: AthleteProfile): NutritionTargets {
  const bmr = mifflinStJeor(p);
  const mult = activityMultiplier(p);
  const tdee = Math.round(bmr * mult);
  const explanation: string[] = [];

  let delta = 0;
  switch (p.goal) {
    case 'lose_fat': {
      const kgPerWeek = p.weightKg * LOSS_RATE[p.pace];
      delta = -Math.round((kgPerWeek * KCAL_PER_KG_FAT) / 7);
      delta = Math.max(delta, -Math.round(tdee * 0.25)); // nunca más de un 25 % de déficit
      explanation.push(`Déficit de ${Math.abs(delta)} kcal/día para perder unos ${kgPerWeek.toFixed(2).replace('.', ',')} kg/semana.`);
      break;
    }
    case 'gain_muscle': {
      const bonus = p.experience === 'beginner' ? 50 : p.experience === 'advanced' ? -50 : 0;
      delta = GAIN_SURPLUS[p.pace] + bonus;
      explanation.push(`Superávit de ${delta} kcal/día para ganar músculo minimizando la grasa.`);
      break;
    }
    case 'recomp':
      delta = -Math.round(tdee * 0.1);
      explanation.push(`Ligero déficit (${Math.abs(delta)} kcal) con proteína alta para recomposición.`);
      break;
    case 'strength':
      delta = 100;
      explanation.push('Ligero superávit (+100 kcal) para rendir y recuperar en fuerza.');
      break;
    default:
      explanation.push('Calorías de mantenimiento.');
  }

  const minKcal = p.sex === 'male' ? 1500 : 1200;
  const dailyCalories = Math.max(minKcal, round5(tdee + delta));

  const proteinPerKg = PROTEIN_PER_KG[p.goal] + (p.dietType === 'vegan' ? 0.2 : 0);
  // En personas con mucho sobrepeso, la proteína se calcula sobre un peso de referencia.
  const heightM = p.heightCm / 100;
  const bmi = p.weightKg / (heightM * heightM);
  const referenceKg = bmi > 30 ? 27 * heightM * heightM : p.weightKg;
  const proteinG = round5(referenceKg * proteinPerKg);

  const fatG = Math.max(round5(p.weightKg * 0.8), round5((dailyCalories * 0.25) / 9));
  const carbsG = Math.max(0, round5((dailyCalories - proteinG * 4 - fatG * 9) / 4));
  const fiberG = Math.round((dailyCalories / 1000) * 14);

  explanation.unshift(
    `Metabolismo basal ${bmr} kcal × actividad ${mult.toString().replace('.', ',')} = gasto estimado ${tdee} kcal.`
  );
  explanation.push(`Proteína: ${proteinPerKg.toFixed(1).replace('.', ',')} g/kg${bmi > 30 ? ' (sobre peso de referencia)' : ''}.`);

  return {
    bmr,
    tdee,
    activityMultiplier: mult,
    goalDeltaKcal: dailyCalories - tdee,
    dailyCalories,
    proteinG,
    carbsG,
    fatG,
    fiberG,
    proteinPerKg,
    weeklyChangeKg: Math.round((((dailyCalories - tdee) * 7) / KCAL_PER_KG_FAT) * 100) / 100,
    explanation,
  };
}
