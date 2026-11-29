import { create } from 'zustand';

/**
 * Temporizador de descanso. Se guarda la HORA DE FIN, no un contador: así
 * sigue siendo correcto aunque iOS congele la PWA en segundo plano o se
 * recargue la página a mitad del descanso.
 */
export interface RestTimerState {
  endsAt: number | null;
  durationSec: number;
  label: string;
  start: (durationSec: number, label?: string, now?: number) => void;
  addTime: (deltaSec: number, now?: number) => void;
  stop: () => void;
}

const STORAGE_KEY = 'nachofit_rest_timer';

function readPersisted(): Pick<RestTimerState, 'endsAt' | 'durationSec' | 'label'> {
  try {
    if (typeof window === 'undefined') throw new Error('ssr');
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error('empty');
    const parsed = JSON.parse(raw) as { endsAt?: unknown; durationSec?: unknown; label?: unknown };
    const endsAt = typeof parsed.endsAt === 'number' ? parsed.endsAt : null;
    return {
      endsAt: endsAt && endsAt > Date.now() ? endsAt : null,
      durationSec: typeof parsed.durationSec === 'number' ? parsed.durationSec : 0,
      label: typeof parsed.label === 'string' ? parsed.label : '',
    };
  } catch {
    return { endsAt: null, durationSec: 0, label: '' };
  }
}

function persist(state: Pick<RestTimerState, 'endsAt' | 'durationSec' | 'label'>): void {
  try {
    if (typeof window === 'undefined') return;
    if (state.endsAt === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // almacenamiento no disponible (modo privado): el temporizador sigue en memoria
  }
}

export const useRestTimerStore = create<RestTimerState>((set, get) => ({
  ...readPersisted(),
  start: (durationSec, label = '', now = Date.now()) => {
    const safe = Math.max(0, Math.round(durationSec));
    const next = { endsAt: safe > 0 ? now + safe * 1000 : null, durationSec: safe, label };
    persist(next);
    set(next);
  },
  addTime: (deltaSec, now = Date.now()) => {
    const { endsAt, durationSec, label } = get();
    if (endsAt === null) return;
    const newEnd = Math.max(now, endsAt + deltaSec * 1000);
    const next = {
      endsAt: newEnd > now ? newEnd : null,
      durationSec: Math.max(0, durationSec + deltaSec),
      label,
    };
    persist(next);
    set(next);
  },
  stop: () => {
    const next = { endsAt: null, durationSec: 0, label: '' };
    persist(next);
    set(next);
  },
}));

export function getRemainingMs(endsAt: number | null, now = Date.now()): number {
  return endsAt === null ? 0 : Math.max(0, endsAt - now);
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
