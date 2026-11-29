# Nacho Fit

<p align="center"><img src="public/icons/icon-192.png" width="96" alt="Icono de Nacho Fit"></p>

App personal y **100 % gratuita** para el iPhone (PWA) que junta en un solo sitio:

- **Nutrición**: diario de comidas, calorías y macros, búsqueda en un catálogo de alimentos sin conexión, código de barras, fotos de comida con IA, recetas y peso corporal.
- **Plan de comidas**: objetivos de calorías y proteínas, plan semanal con tus recetas y comparación objetivo · plan · real.
- **Entreno de gimnasio**: rutinas por día de la semana, sesión en vivo (series, repeticiones, peso, RPE y notas), temporizador de descanso, pesos de la sesión anterior precargados, doble progresión, récords personales y gráficas por ejercicio.

Funciona sin conexión: **cada acción se guarda al instante** en el dispositivo (IndexedDB) y, si lo configuras, se sincroniza con tu propia base de datos en Turso.

Basada en [openCalory](https://github.com/NathanP278/openCalory) (MIT), traducida al español y ampliada.

---

## Instalarla en el iPhone

Guía paso a paso (cuentas, claves, Vercel, Turso, IA y "Añadir a pantalla de inicio"): **[docs/DESPLIEGUE.md](docs/DESPLIEGUE.md)**.

---

## Funciones

### Entreno (`/entreno`)
- **Hoy**: la rutina asignada al día de la semana, botón *Empezar*, entreno libre y vista de la semana.
- **Rutinas**: ejercicios del catálogo con series, rango de repeticiones (p. ej. 8–12), descanso e incremento de peso. Todo se guarda mientras editas.
- **Sesión en vivo** (`/entreno/sesion`): peso (acepta coma), repeticiones, RPE, notas por ejercicio y por sesión, marcar serie como hecha (lanza el descanso), añadir/quitar series y ejercicios, reordenar. Si cierras la app a mitad de sesión, al volver está todo.
- **Temporizador de descanso**: guarda la hora de fin, así sigue bien aunque iOS congele la app; ±15 s y aviso sonoro.
- **Doble progresión**: con el mismo peso sube repeticiones hasta el máximo del rango; cuando todas las series llegan, sugiere subir el incremento y volver al mínimo. Botón *Aplicar*.
- **Récords**: 1RM estimado (Epley), peso máximo, más reps con un peso, mejor serie y mejor sesión, con medalla al batirlos.
- **Progreso**: gráfica por ejercicio (1RM, peso, volumen) e historial.
- **Catálogo**: 872 ejercicios de [exercemus/exercises](https://github.com/exercemus/exercises) (MIT) servidos en local, con nombres en español para los habituales y búsqueda sin tildes. Puedes crear ejercicios propios.

### Plan (`/plan`)
- Objetivos diarios de calorías y proteínas (la calculadora TDEE completa y el ciclado semanal siguen en Ajustes).
- Plan por día y comida (desayuno, comida, merienda, cena) con tus recetas y raciones; copiar un día a otro.
- *Al diario*: registra lo planificado con un toque.
- Tabla semanal objetivo · plan · real.

### Nutrición
Diario, inicio con resumen, tendencias de peso y gasto real (TDEE adaptativo), recetas, alimentos personalizados, código de barras y fotos con IA, heredado de openCalory y traducido.

### Datos
- Esquema Dexie **v3**: solo añade tablas nuevas, los datos antiguos se conservan.
- Sincronización opcional con **Turso** (libSQL): cada escritura se replica; en conflictos gana la versión más reciente.
- **Copia de seguridad** JSON v3 (exportar/importar, combinar o reemplazar) en *Ajustes → Datos y tema*, que incluye entrenos y plan.

---

## Desarrollo

```bash
npm ci
cp .env.example .env.local   # todo es opcional
npm run dev                   # http://localhost:3000
```

| Comando | Qué hace |
| --- | --- |
| `npm test` | Tests (Vitest + Testing Library + fake-indexeddb) |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Comprobación de tipos |
| `npm run build` | Build de producción |
| `node scripts/build-exercise-catalog.mjs <exercises.json>` | Regenera `public/data/exercises.json` desde exercemus |
| `node scripts/generate-icons.mjs` | Regenera los iconos de la PWA (monograma NF) |

Estructura de lo añadido:

```
src/app/entreno/            páginas de entreno (hoy/rutinas/historial/progreso, sesión, ejercicio)
src/app/plan/               plan de comidas
src/components/training/    selector de ejercicios, editor de rutinas, tarjeta de sesión, temporizador, gráfica
src/lib/training/           repositorio (Dexie), catálogo, progresión, récords
src/lib/meal-plan/          lógica del plan de comidas y objetivos
src/lib/db/                 esquema v3, sync (cliente y servidor) y copia de seguridad
```

Los tests de persistencia (`src/lib/training/__tests__`, `src/lib/meal-plan/__tests__`) reabren la base de datos con una conexión nueva tras cada acción para demostrar que todo queda guardado, prueban la migración v2→v3, la réplica al servidor y la copia de seguridad.

---

## Variables de entorno

Ver [`.env.example`](.env.example). Las importantes para el despliegue:

| Variable | Para qué |
| --- | --- |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Base de datos en la nube para sincronizar |
| `SYNC_ACCESS_KEY` | Clave que protege tus datos y la IA (muy recomendable) |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | IA compatible con OpenAI para fotos de comida, etiquetas e ideas |
| `USDA_API_KEY` | (Opcional) búsqueda online en USDA |
| `SHORTCUT_API_KEY` | (Opcional) atajo de iOS para Apple Salud |

---

## Licencias

- Código: MIT (ver [LICENSE](LICENSE)), basado en openCalory.
- Catálogo de alimentos: ODbL-1.0 y otras (ver [DATA_LICENSES.md](DATA_LICENSES.md)).
- Catálogo de ejercicios: exercemus/exercises, MIT (ver [DATA_LICENSES.md](DATA_LICENSES.md)).
