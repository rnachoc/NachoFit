import { db, generateId } from '@/lib/db/opencalory-db';
import { normalizeText } from '@/lib/training/catalog';
import { nextUpdatedAt } from '@/lib/training/repo';
import type { PantryItem, PantryLocation } from '@/types/training';

export const PANTRY_LOCATIONS: Array<{ id: PantryLocation; label: string; emoji: string }> = [
  { id: 'fridge', label: 'Nevera', emoji: '🧊' },
  { id: 'freezer', label: 'Congelador', emoji: '❄️' },
  { id: 'pantry', label: 'Despensa', emoji: '🥫' },
];

/** Sugerencias rápidas para añadir con un toque. */
export const PANTRY_SUGGESTIONS: Record<PantryLocation, string[]> = {
  fridge: ['Huevos', 'Leche', 'Yogur griego', 'Pechuga de pollo', 'Queso fresco', 'Jamón cocido', 'Tomates', 'Lechuga', 'Pimientos', 'Cebolla', 'Zanahorias', 'Calabacín', 'Espinacas', 'Limones'],
  freezer: ['Salmón', 'Merluza', 'Gambas', 'Carne picada', 'Guisantes', 'Brócoli', 'Judías verdes', 'Frutos rojos'],
  pantry: ['Arroz', 'Pasta', 'Avena', 'Pan', 'Patatas', 'Garbanzos', 'Lentejas', 'Atún en lata', 'Tomate triturado', 'Aceite de oliva', 'Frutos secos', 'Plátanos', 'Proteína en polvo', 'Ajo'],
};

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase('es-ES') + s.slice(1);
}

/** "huevos, arroz y pollo\nleche" -> ["Huevos", "Arroz", "Pollo", "Leche"] (sin repetidos). */
export function parseIngredientList(text: string): string[] {
  const parts = text
    .split(/[,;\n]+|\s+y\s+|\s+e\s+/i)
    .map((p) => p.replace(/^[-•*\d.)\s]+/, '').trim())
    .filter((p) => p.length > 1 && p.length <= 60);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = normalizeText(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(capitalize(p));
  }
  return out;
}

/**
 * Añade ingredientes. Si ya existían (sin importar tildes/mayúsculas) se
 * actualiza su ubicación en vez de duplicarlos.
 */
export async function addPantryItems(names: string[], location: PantryLocation, now = Date.now()): Promise<PantryItem[]> {
  return db.transaction('rw', db.pantryItems, async () => {
    const existing = await db.pantryItems.toArray();
    const byKey = new Map(existing.map((i) => [normalizeText(i.name), i]));
    const saved: PantryItem[] = [];
    for (const raw of names) {
      const name = raw.trim();
      if (!name) continue;
      const key = normalizeText(name);
      const current = byKey.get(key);
      const item: PantryItem = current
        ? { ...current, location, updatedAt: nextUpdatedAt(current.updatedAt, now) }
        : { id: generateId(), name: capitalize(name), location, createdAt: now, updatedAt: now };
      await db.pantryItems.put(item);
      byKey.set(key, item);
      saved.push(item);
    }
    return saved;
  });
}

export async function removePantryItem(id: string): Promise<void> {
  await db.pantryItems.delete(id);
}

export async function updatePantryItem(
  id: string,
  patch: Partial<Pick<PantryItem, 'name' | 'location' | 'quantity'>>
): Promise<PantryItem> {
  return db.transaction('rw', db.pantryItems, async () => {
    const current = await db.pantryItems.get(id);
    if (!current) throw new Error('Ingrediente no encontrado');
    const next: PantryItem = { ...current, ...patch, updatedAt: nextUpdatedAt(current.updatedAt) };
    if (next.quantity !== undefined && !next.quantity.trim()) delete next.quantity;
    await db.pantryItems.put(next);
    return next;
  });
}

export async function clearPantryLocation(location: PantryLocation): Promise<number> {
  const ids = await db.pantryItems.where('location').equals(location).primaryKeys();
  await db.pantryItems.bulkDelete(ids);
  return ids.length;
}

/** "Huevos (6)" — formato con cantidad para la IA y la interfaz. */
export function pantryItemLabel(item: Pick<PantryItem, 'name' | 'quantity'>): string {
  return item.quantity ? `${item.name} (${item.quantity})` : item.name;
}
