import { NextResponse } from 'next/server';
import { AiServiceError, callVisionChatCompletion, getServerAiConfig } from '@/lib/ai/openai-compat';
import { parseAiJsonResponse } from '@/lib/ai/schemas';
import { sanitizeProfile } from '@/lib/ai/meal-ideas-prompt';
import {
  AiPlanResponseSchema,
  buildMealPlanPrompt,
  sanitizePlanDays,
  scaleDayToTarget,
} from '@/lib/ai/meal-plan-prompt';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';

// Un día de comidas puede tardar; margen amplio (el cliente pide día a día).
export const maxDuration = 120;

function strings(v: unknown, max: number): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string').map((x) => x.replace(/[\n\r"]/g, ' ').trim().slice(0, 80)).filter(Boolean).slice(0, max)
    : [];
}

/** Planifica comidas (1 a 7 días) con la IA y reajusta las cantidades a las kcal de cada día. */
export async function POST(request: Request) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON no válido' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const days = sanitizePlanDays(body?.days);
  if (days.length === 0) {
    return NextResponse.json({ error: 'Faltan los días a planificar' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  if (!getServerAiConfig().isConfigured) {
    return NextResponse.json({ error: 'La IA no está configurada en el servidor.' }, { status: 503, headers: NO_STORE_HEADERS });
  }

  const prompt = buildMealPlanPrompt({
    days,
    profile: sanitizeProfile(body.profile),
    pantry: strings(body.pantry, 120),
    recipes: strings(body.recipes, 30),
    avoidTitles: strings(body.avoidTitles, 40),
    preference: typeof body.preference === 'string' ? body.preference : undefined,
  });

  try {
    const raw = await callVisionChatCompletion([{ role: 'user', content: prompt }], {
      temperature: 0.6,
      maxTokens: 4000 * days.length,
      timeoutMs: 100_000,
      signal: request.signal,
    });
    const parsed = parseAiJsonResponse(raw, AiPlanResponseSchema);
    const requested = new Map(days.map((d) => [d.date, d]));
    const result = parsed.days
      .filter((d) => requested.has(d.date))
      .map((d) => {
        const req = requested.get(d.date)!;
        // Solo las franjas pedidas, una comida por franja.
        const seen = new Set<string>();
        const meals = d.meals.filter((m) => req.slots.includes(m.slot) && !seen.has(m.slot) && seen.add(m.slot));
        // `calories` es el objetivo de las franjas pedidas (el día entero o una comida).
        return { date: d.date, meals: scaleDayToTarget(meals, req.calories) };
      });
    if (result.length === 0) throw new Error('La IA no devolvió los días pedidos. Inténtalo de nuevo.');
    return NextResponse.json({ days: result }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    if (err instanceof AiServiceError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: NO_STORE_HEADERS });
    }
    const message = err instanceof Error ? err.message : 'No se pudo planificar';
    return NextResponse.json({ error: message }, { status: 422, headers: NO_STORE_HEADERS });
  }
}
