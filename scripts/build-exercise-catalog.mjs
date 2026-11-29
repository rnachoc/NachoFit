#!/usr/bin/env node
/**
 * Genera public/data/exercises.json a partir de exercemus/exercises (MIT).
 *
 * Uso:
 *   node scripts/build-exercise-catalog.mjs <ruta/a/exercises.json>
 *
 * Fuente: https://github.com/exercemus/exercises (licencia MIT, ver DATA_LICENSES.md)
 * El fichero resultante es compacto (sin vídeos ni campos raros) y añade un
 * nombre en español para los ejercicios más habituales, para poder buscar
 * "press banca", "sentadilla", "dominadas", etc.
 */
import fs from 'node:fs';
import path from 'node:path';

const SPANISH_NAMES = {
  'Barbell Bench Press': 'Press banca con barra',
  'Dumbbell Bench Press': 'Press banca con mancuernas',
  'Barbell Incline Bench Press': 'Press inclinado con barra',
  'Incline Dumbbell Press': 'Press inclinado con mancuernas',
  'Barbell Decline Bench Press': 'Press declinado con barra',
  'Machine Bench Press': 'Press de pecho en máquina',
  'Smith Machine Bench Press': 'Press banca en multipower',
  'Dumbbell Flyes': 'Aperturas con mancuernas',
  'Incline Dumbbell Flyes': 'Aperturas inclinadas con mancuernas',
  'Machine Chest Fly': 'Aperturas en máquina (contractor)',
  'Flat Bench Cable Flyes': 'Aperturas en polea',
  'Dips (Chest Focus)': 'Fondos en paralelas (pecho)',
  'Dips (Triceps Focus)': 'Fondos en paralelas (tríceps)',
  'Bench Dips': 'Fondos en banco',
  Pushups: 'Flexiones',
  'Barbell Squat': 'Sentadilla con barra',
  'Barbell Full Squat': 'Sentadilla profunda con barra',
  'Front Barbell Squat': 'Sentadilla frontal',
  'Goblet Squat': 'Sentadilla goblet',
  'Hack Squat': 'Sentadilla hack',
  'Smith Machine Squat': 'Sentadilla en multipower',
  'Bodyweight Squat': 'Sentadilla sin peso',
  'Split Squat with Dumbbells': 'Sentadilla búlgara con mancuernas',
  'Leg Press': 'Prensa de piernas',
  'Leg Extensions': 'Extensión de cuádriceps',
  'Lying Leg Curls': 'Curl femoral tumbado',
  'Seated Leg Curl': 'Curl femoral sentado',
  'Standing Leg Curl': 'Curl femoral de pie',
  'Barbell Lunge': 'Zancadas con barra',
  'Dumbbell Lunges': 'Zancadas con mancuernas',
  'Bodyweight Walking Lunge': 'Zancadas caminando',
  'Dumbbell Step Ups': 'Subidas al cajón con mancuernas',
  'Barbell Deadlift': 'Peso muerto con barra',
  'Romanian Deadlift': 'Peso muerto rumano',
  'Sumo Deadlift': 'Peso muerto sumo',
  'Trap Bar Deadlift': 'Peso muerto con barra hexagonal',
  'Good Morning': 'Buenos días',
  'Barbell Hip Thrust': 'Hip thrust con barra',
  'Barbell Glute Bridge': 'Puente de glúteo con barra',
  'Glute Kickback': 'Patada de glúteo',
  'Standing Barbell Calf Raise': 'Elevación de gemelos de pie con barra',
  'Standing Machine Calf Raise': 'Elevación de gemelos de pie en máquina',
  'Seated Machine Calf Raise': 'Elevación de gemelos sentado',
  Pullups: 'Dominadas',
  'Chin-Up': 'Dominadas supinas',
  'Weighted Pull Ups': 'Dominadas lastradas',
  'Wide-Grip Lat Pulldown': 'Jalón al pecho agarre ancho',
  'Close-Grip Front Lat Pulldown': 'Jalón al pecho agarre estrecho',
  'One Arm Lat Pulldown': 'Jalón a una mano',
  'Bent Over Barbell Row': 'Remo con barra',
  'One-Arm Dumbbell Row': 'Remo con mancuerna a una mano',
  'Seated Cable Rows': 'Remo sentado en polea',
  'Inverted Row': 'Remo invertido',
  'T-Bar Row with Handle': 'Remo en T',
  'Face Pull': 'Face pull',
  'Barbell Shrug': 'Encogimientos con barra',
  'Dumbbell Shrug': 'Encogimientos con mancuernas',
  'Standing Military Press': 'Press militar de pie',
  'Barbell Shoulder Press': 'Press de hombro con barra',
  'Dumbbell Shoulder Press': 'Press de hombro con mancuernas',
  'Seated Dumbbell Press': 'Press de hombro sentado con mancuernas',
  'Arnold Dumbbell Press': 'Press Arnold',
  'Side Lateral Raise': 'Elevaciones laterales',
  'Cable Seated Lateral Raise': 'Elevaciones laterales en polea',
  'Front Dumbbell Raise': 'Elevaciones frontales',
  'Reverse Flyes': 'Pájaros (aperturas inversas)',
  'Reverse Machine Flyes': 'Aperturas inversas en máquina',
  'Upright Barbell Row': 'Remo al mentón',
  'Barbell Curl': 'Curl de bíceps con barra',
  'Dumbbell Bicep Curl': 'Curl de bíceps con mancuernas',
  'Hammer Curl': 'Curl martillo',
  'Preacher Curl': 'Curl predicador',
  'Concentration Curls': 'Curl concentrado',
  'Incline Dumbbell Curl': 'Curl inclinado con mancuernas',
  'Standing Biceps Cable Curl': 'Curl de bíceps en polea',
  'Triceps Pushdown': 'Extensión de tríceps en polea',
  'Triceps Pushdown - Rope Attachment': 'Extensión de tríceps con cuerda',
  'Lying Triceps Press': 'Press francés',
  'Tricep Dumbbell Kickback': 'Patada de tríceps',
  'Close-Grip Barbell Bench Press': 'Press banca agarre estrecho',
  Plank: 'Plancha',
  Crunches: 'Abdominales (crunch)',
  'Cable Crunch': 'Crunch en polea',
  'Hanging Leg Raise': 'Elevación de piernas colgado',
  'Russian Twist': 'Giros rusos',
  'Ab Roller': 'Rueda abdominal',
  'Hyperextensions (Back Extensions)': 'Hiperextensiones lumbares',
};

const MUSCLE_ES = {
  forearms: 'Antebrazos',
  abductors: 'Abductores',
  adductors: 'Aductores',
  'middle back': 'Espalda media',
  neck: 'Cuello',
  biceps: 'Bíceps',
  shoulders: 'Hombros',
  'serratus anterior': 'Serrato',
  chest: 'Pecho',
  triceps: 'Tríceps',
  abs: 'Abdominales',
  calves: 'Gemelos',
  glutes: 'Glúteos',
  traps: 'Trapecios',
  quads: 'Cuádriceps',
  hamstrings: 'Isquiotibiales',
  lats: 'Dorsales',
  brachialis: 'Braquial',
  obliques: 'Oblicuos',
  soleus: 'Sóleo',
  'lower back': 'Lumbares',
};

const EQUIPMENT_ES = {
  none: 'Sin material',
  'ez curl bar': 'Barra Z',
  barbell: 'Barra',
  dumbbell: 'Mancuernas',
  'gym mat': 'Esterilla',
  'exercise ball': 'Fitball',
  'medicine ball': 'Balón medicinal',
  'pull-up bar': 'Barra de dominadas',
  bench: 'Banco',
  'incline bench': 'Banco inclinado',
  kettlebell: 'Kettlebell',
  machine: 'Máquina',
  cable: 'Polea',
  bands: 'Bandas',
  'foam roll': 'Rodillo',
  other: 'Otro',
};

const CATEGORY_ES = {
  strength: 'Fuerza',
  stretching: 'Estiramientos',
  plyometrics: 'Pliometría',
  strongman: 'Strongman',
  cardio: 'Cardio',
  'olympic weightlifting': 'Halterofilia',
  crossfit: 'CrossFit',
  calisthenics: 'Calistenia',
};

function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function main() {
  const input = process.argv[2];
  if (!input) {
    console.error('Uso: node scripts/build-exercise-catalog.mjs <exercises.json>');
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(input, 'utf8'));
  const source = Array.isArray(raw) ? raw : raw.exercises;
  const seen = new Set();
  const missing = new Set(Object.keys(SPANISH_NAMES));

  const exercises = [];
  for (const ex of source) {
    if (!ex || typeof ex.name !== 'string') continue;
    const id = `ex:${slugify(ex.name)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const nameEs = SPANISH_NAMES[ex.name];
    if (nameEs) missing.delete(ex.name);
    exercises.push({
      id,
      name: ex.name,
      ...(nameEs ? { nameEs } : {}),
      category: ex.category ?? 'strength',
      equipment: Array.isArray(ex.equipment) ? ex.equipment : [],
      primaryMuscles: Array.isArray(ex.primary_muscles) ? ex.primary_muscles : [],
      secondaryMuscles: Array.isArray(ex.secondary_muscles) ? ex.secondary_muscles : [],
      instructions: Array.isArray(ex.instructions)
        ? ex.instructions.map((s) => String(s).trim()).filter(Boolean)
        : [],
    });
  }

  exercises.sort((a, b) => {
    // Los que tienen nombre en español primero, luego alfabético.
    if (Boolean(a.nameEs) !== Boolean(b.nameEs)) return a.nameEs ? -1 : 1;
    return (a.nameEs ?? a.name).localeCompare(b.nameEs ?? b.name, 'es');
  });

  const out = {
    version: 1,
    source: 'https://github.com/exercemus/exercises',
    license: 'MIT',
    muscles: MUSCLE_ES,
    equipment: EQUIPMENT_ES,
    categories: CATEGORY_ES,
    exercises,
  };

  const outPath = path.resolve('public/data/exercises.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out));
  console.log(`OK: ${exercises.length} ejercicios -> ${outPath}`);
  if (missing.size > 0) {
    console.warn(`Aviso: ${missing.size} nombres en español sin coincidencia:`);
    for (const m of missing) console.warn(`  - ${m}`);
  }
}

main();
