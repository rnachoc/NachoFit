import type { WeekdayKey } from './nutrition';

export type FitnessGoal = 'lose_fat' | 'gain_muscle' | 'recomp' | 'maintain' | 'strength';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type DailyActivity = 'sedentary' | 'light' | 'active' | 'very_active';
export type EquipmentAccess = 'full_gym' | 'basic_gym' | 'home_dumbbells' | 'bodyweight';
export type Limitation = 'shoulder' | 'knee' | 'lower_back' | 'wrist' | 'elbow';
export type DietType = 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian';
export type GoalPace = 'slow' | 'moderate' | 'fast';

/** Perfil que se rellena en el cuestionario inicial. Se guarda dentro de userGoals. */
export interface AthleteProfile {
  name?: string;
  goal: FitnessGoal;
  pace: GoalPace;
  sex: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg?: number | null;
  dailyActivity: DailyActivity;
  experience: ExperienceLevel;
  trainingDays: WeekdayKey[];
  sessionMinutes: number;
  equipment: EquipmentAccess;
  limitations: Limitation[];
  limitationsNote?: string;
  dietType: DietType;
  mealsPerDay: number;
  allergies: string[];
  onboardedAt: number;
}
