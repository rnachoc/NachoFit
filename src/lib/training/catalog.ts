import type { CustomExercise, ExerciseDefinition } from '@/types/training';

/**
 * Catálogo local de ejercicios (exercemus/exercises, MIT) servido como
 * fichero estático en /data/exercises.json y cacheado por el service worker.
 */
export interface ExerciseCatalog {
  version: number;
  source: string;
  license: string;
  muscles: Record<string, string>;
  equipment: Record<string, string>;
  categories: Record<string, string>;
  exercises: ExerciseDefinition[];
}

export const CATALOG_URL = '/data/exercises.json';

let catalogPromise: Promise<ExerciseCatalog> | null = null;

export function loadExerciseCatalog(
  fetchImpl: typeof fetch = (...args) => fetch(...args)
): Promise<ExerciseCatalog> {
  if (!catalogPromise) {
    catalogPromise = fetchImpl(CATALOG_URL)
      .then(async (res) => {
        if (!res.ok) throw new Error(`No se pudo cargar el catálogo (${res.status})`);
        return (await res.json()) as ExerciseCatalog;
      })
      .catch((err) => {
        catalogPromise = null;
        throw err;
      });
  }
  return catalogPromise;
}

export function resetExerciseCatalogForTests(): void {
  catalogPromise = null;
}

/** Quita tildes y pasa a minúsculas para buscar sin importar acentos. */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export function displayExerciseName(ex: Pick<ExerciseDefinition, 'name' | 'nameEs'>): string {
  return ex.nameEs ?? ex.name;
}

export function translateMuscle(muscle: string, catalog?: Pick<ExerciseCatalog, 'muscles'> | null): string {
  return catalog?.muscles?.[muscle] ?? FALLBACK_MUSCLES_ES[muscle] ?? muscle;
}

export function translateEquipment(
  equipment: string,
  catalog?: Pick<ExerciseCatalog, 'equipment'> | null
): string {
  return catalog?.equipment?.[equipment] ?? equipment;
}

export const FALLBACK_MUSCLES_ES: Record<string, string> = {
  chest: 'Pecho',
  lats: 'Dorsales',
  'middle back': 'Espalda media',
  'lower back': 'Lumbares',
  traps: 'Trapecios',
  shoulders: 'Hombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebrazos',
  abs: 'Abdominales',
  obliques: 'Oblicuos',
  quads: 'Cuádriceps',
  hamstrings: 'Isquiotibiales',
  glutes: 'Glúteos',
  calves: 'Gemelos',
  adductors: 'Aductores',
  abductors: 'Abductores',
  neck: 'Cuello',
};

/** Grupos de filtro rápidos (los chips del buscador). */
export const MUSCLE_FILTERS: Array<{ id: string; label: string; muscles: string[] }> = [
  { id: 'chest', label: 'Pecho', muscles: ['chest', 'serratus anterior'] },
  { id: 'back', label: 'Espalda', muscles: ['lats', 'middle back', 'lower back', 'traps'] },
  { id: 'shoulders', label: 'Hombros', muscles: ['shoulders'] },
  { id: 'arms', label: 'Brazos', muscles: ['biceps', 'triceps', 'forearms', 'brachialis'] },
  { id: 'legs', label: 'Pierna', muscles: ['quads', 'hamstrings', 'adductors', 'abductors'] },
  { id: 'glutes', label: 'Glúteo', muscles: ['glutes'] },
  { id: 'calves', label: 'Gemelo', muscles: ['calves', 'soleus'] },
  { id: 'core', label: 'Core', muscles: ['abs', 'obliques'] },
];

export interface ExerciseSearchOptions {
  muscleFilter?: string | null;
  limit?: number;
}

/**
 * Búsqueda por palabras: todas las palabras deben aparecer en el nombre en
 * inglés, en español o en los músculos. Los nombres que empiezan por la
 * consulta y los que tienen traducción salen primero.
 */
export function searchExercises<T extends ExerciseDefinition>(
  exercises: readonly T[],
  query: string,
  options: ExerciseSearchOptions = {}
): T[] {
  const { muscleFilter = null, limit = 60 } = options;
  const filterMuscles = muscleFilter
    ? MUSCLE_FILTERS.find((f) => f.id === muscleFilter)?.muscles ?? []
    : null;
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);

  const scored: Array<{ ex: T; score: number }> = [];
  for (const ex of exercises) {
    if (filterMuscles && !ex.primaryMuscles.some((m) => filterMuscles.includes(m))) {
      continue;
    }
    const es = normalizeText(ex.nameEs ?? '');
    const en = normalizeText(ex.name);
    const muscles = normalizeText(
      [...ex.primaryMuscles, ...ex.primaryMuscles.map((m) => FALLBACK_MUSCLES_ES[m] ?? '')].join(' ')
    );
    const haystack = `${es} ${en} ${muscles}`;
    if (!terms.every((t) => haystack.includes(t))) continue;

    let score = 0;
    const q = terms.join(' ');
    if (q && (es.startsWith(q) || en.startsWith(q))) score += 50;
    if (q && (es.includes(q) || en.includes(q))) score += 20;
    if (ex.nameEs) score += 10;
    if ((ex as Partial<CustomExercise>).custom) score += 30;
    if (ex.category === 'strength') score += 5;
    scored.push({ ex, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      displayExerciseName(a.ex).localeCompare(displayExerciseName(b.ex), 'es')
  );
  return scored.slice(0, limit).map((s) => s.ex);
}
