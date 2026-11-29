import { NextResponse } from 'next/server';
import {
  getServerAiConfig,
  callVisionChatCompletion,
  AiServiceError,
} from '@/lib/ai/openai-compat';
import {
  parseAiJsonResponse,
  AiMealIdeasResponseSchema,
  type AiMealIdea,
} from '@/lib/ai/schemas';
import { enrichMealItemsWithStaples } from '@/lib/foods/staples-search';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { buildMealIdeasPrompt, sanitizePantry, sanitizeProfile } from '@/lib/ai/meal-ideas-prompt';

export const maxDuration = 60;

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

export async function POST(request: Request) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { remaining, preferencePrompt, preference, pantry, profile } = body as {
    remaining?: unknown;
    preferencePrompt?: unknown;
    preference?: unknown;
    pantry?: unknown;
    profile?: unknown;
  };

  if (!remaining || typeof remaining !== 'object' || Array.isArray(remaining)) {
    return NextResponse.json(
      { error: 'Missing or invalid remaining macros object' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const rem = remaining as Record<string, unknown>;
  if (
    !isFiniteNumber(rem.calories) ||
    !isFiniteNumber(rem.protein) ||
    !isFiniteNumber(rem.carbs) ||
    !isFiniteNumber(rem.fat) ||
    (rem.fiber !== undefined && rem.fiber !== null && !isFiniteNumber(rem.fiber))
  ) {
    return NextResponse.json(
      {
        error:
          'Invalid remaining macros: calories, protein, carbs, fat (and optional fiber) must be finite numbers',
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const safeRemaining = {
    calories: Math.max(0, Math.round(rem.calories)),
    protein: Math.max(0, Math.round(rem.protein * 10) / 10),
    carbs: Math.max(0, Math.round(rem.carbs * 10) / 10),
    fat: Math.max(0, Math.round(rem.fat * 10) / 10),
    fiber: isFiniteNumber(rem.fiber) ? Math.max(0, Math.round(rem.fiber * 10) / 10) : 0,
  };

  const rawPref =
    typeof preferencePrompt === 'string'
      ? preferencePrompt
      : typeof preference === 'string'
        ? preference
        : '';
  const trimmedPreference = rawPref.trim();

  const config = getServerAiConfig();
  if (!config.isConfigured) {
    return NextResponse.json(
      { error: 'AI service is not configured. Please set server environment variables.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const promptText = buildMealIdeasPrompt({
    remaining: safeRemaining,
    preference: trimmedPreference,
    pantry: sanitizePantry(pantry),
    profile: sanitizeProfile(profile),
  });

  try {
    const rawAiOutput = await callVisionChatCompletion(
      [
        {
          role: 'user',
          content: promptText,
        },
      ],
      {
        temperature: 0.3,
        maxTokens: 3000,
        signal: request.signal,
      }
    );

    const parsed = parseAiJsonResponse(rawAiOutput, AiMealIdeasResponseSchema);
    const enrichedIdeas: AiMealIdea[] = await Promise.all(
      parsed.ideas.map(async (idea) => ({
        ...idea,
        items: await enrichMealItemsWithStaples(idea.items),
      }))
    );

    return NextResponse.json(
      { ideas: enrichedIdeas },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    if (err instanceof AiServiceError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      );
    }
    const message = err instanceof Error ? err.message : 'Failed to generate meal ideas';
    return NextResponse.json(
      { error: message },
      { status: 422, headers: NO_STORE_HEADERS }
    );
  }
}
