import type { WeekdayKey } from '@/types/nutrition';

export const WEEKDAY_ORDER: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const WEEKDAY_SHORT_ES: Record<WeekdayKey, { letter: string; short: string; long: string }> = {
  mon: { letter: 'L', short: 'Lun', long: 'Lunes' },
  tue: { letter: 'M', short: 'Mar', long: 'Martes' },
  wed: { letter: 'X', short: 'Mié', long: 'Miércoles' },
  thu: { letter: 'J', short: 'Jue', long: 'Jueves' },
  fri: { letter: 'V', short: 'Vie', long: 'Viernes' },
  sat: { letter: 'S', short: 'Sáb', long: 'Sábado' },
  sun: { letter: 'D', short: 'Dom', long: 'Domingo' },
};

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-11-29" -> "dom 29 nov" (sin desfases de zona horaria). */
export function formatShortDateEs(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const weekday = WEEKDAY_ORDER[(d.getDay() + 6) % 7];
  return `${WEEKDAY_SHORT_ES[weekday].short.toLowerCase()} ${d.getDate()} ${MONTHS_ES[d.getMonth()]}`;
}

/** Lunes de la semana de una fecha ISO, en ISO. */
export function startOfWeekIso(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIso(d);
}

export function addDaysIso(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + days);
  return toIso(d);
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
