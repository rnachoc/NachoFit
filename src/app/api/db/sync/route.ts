import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  applyTableMutation,
  getAllCentralTables,
  getServerDbStatus,
  syncCentralTables,
  type CentralTableName,
} from '@/lib/db/server-db';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { ALL_SYNC_TABLES } from '@/lib/db/sync-tables';

export const dynamic = 'force-dynamic';

const VALID_TABLES = new Set<CentralTableName>(ALL_SYNC_TABLES);
const VALID_OPS = new Set(['put', 'delete', 'clear']);

export async function GET(request?: Request) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const status = getServerDbStatus();
    const data = await getAllCentralTables();
    return NextResponse.json(
      { ok: true, ...status, ...data },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[sync] GET 500: ${err instanceof Error ? err.name : ''} ${message.slice(0, 500)}`);
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as Record<string, unknown>;

    if (body?.action === 'mutate') {
      const table = body.table as CentralTableName;
      const op = body.op as 'put' | 'delete' | 'clear';

      if (!VALID_TABLES.has(table) || !VALID_OPS.has(op)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid table or operation' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      await applyTableMutation({
        table,
        op,
        values: Array.isArray(body.values) ? body.values : undefined,
        keys: Array.isArray(body.keys) ? body.keys.map(String) : undefined,
        deletedAt:
          typeof body.deletedAt === 'number' && Number.isFinite(body.deletedAt)
            ? body.deletedAt
            : undefined,
      });

      return NextResponse.json(
        { ok: true },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (body?.action === 'sync') {
      const mode = body.mode === 'replace' ? 'replace' : 'merge';
      const tables = body.tables ?? {};
      const result = await syncCentralTables(tables, mode);
      const status = getServerDbStatus();

      return NextResponse.json(
        { ok: true, ...status, ...result },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: false, error: 'Invalid sync action' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const statusCode =
      err instanceof ZodError || err instanceof SyntaxError ? 400 : 500;
    const message = err instanceof Error ? err.message : String(err);
    // Diagnóstico en los logs del servidor (los errores de libSQL no incluyen el token).
    const cause = err instanceof Error && err.cause instanceof Error ? ` | causa: ${err.cause.message.slice(0, 300)}` : '';
    console.error(`[sync] POST ${statusCode}: ${err instanceof Error ? err.name : ''} ${message.slice(0, 500)}${cause}`);
    return NextResponse.json(
      { ok: false, error: message },
      { status: statusCode, headers: NO_STORE_HEADERS }
    );
  }
}
