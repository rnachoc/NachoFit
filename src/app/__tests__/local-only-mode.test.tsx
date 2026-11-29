import React from 'react';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { isAiEnabled, isLocalOnly } from '@/lib/app-mode';
import { isCloudSyncEnabled } from '@/lib/db/cloud-sync';
import { addPantryItems } from '@/lib/pantry/pantry';

vi.mock('next/navigation', () => ({
  usePathname: () => '/plan',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));

import MealPlanPage from '../plan/page';
import PantryPage from '../despensa/page';

describe('Modo solo local (versión sin servidor ni IA)', () => {
  beforeEach(async () => {
    vi.stubEnv('NEXT_PUBLIC_LOCAL_ONLY', '1');
    await db.delete();
    await db.open();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('desactiva la sincronización y la IA', () => {
    expect(isLocalOnly()).toBe(true);
    expect(isAiEnabled()).toBe(false);
    expect(isCloudSyncEnabled()).toBe(false);
  });

  it('el plan no ofrece planificar con IA', async () => {
    render(<MealPlanPage />);
    expect(await screen.findByText('Plan de comidas')).toBeInTheDocument();
    expect(screen.queryByText('Planificar con IA')).not.toBeInTheDocument();
  });

  it('la despensa guarda en el móvil y no ofrece ideas con IA', async () => {
    await addPantryItems(['Huevos', 'Tomate'], 'fridge');
    render(<PantryPage />);
    expect(await screen.findByText('Huevos')).toBeInTheDocument();
    expect(screen.queryByText('¿Qué me hago?')).not.toBeInTheDocument();
    await waitFor(async () => expect(await db.pantryItems.count()).toBe(2));
  });

  it('sin la variable, la versión normal mantiene la IA', () => {
    vi.unstubAllEnvs();
    vi.stubEnv('NEXT_PUBLIC_LOCAL_ONLY', '');
    expect(isAiEnabled()).toBe(true);
  });
});
