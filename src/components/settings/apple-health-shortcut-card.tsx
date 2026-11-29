'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { getTodayIsoDate } from '@/stores/logger-store';
import { KG_TO_LB } from '@/components/weight/weigh-in-drawer';
import { triggerHaptic } from '@/lib/motion';

export function AppleHealthShortcutCard() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [connected, setConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [copiedField, setCopiedField] = useState<'url' | 'header' | 'steps' | null>(
    null
  );
  const [origin, setOrigin] = useState('https://tu-nachofit.vercel.app');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const endpointUrl = `${origin}/api/weight/latest?tz=Asia/Manila`;
  const authHeaderSnippet = 'Authorization: Bearer TU_SHORTCUT_API_KEY';

  const latestEntry = useLiveQuery(async () => {
    const all = await db.weightLogs.toArray();
    if (all.length === 0) return null;
    all.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.recordedAt !== b.recordedAt) {
        return b.recordedAt.localeCompare(a.recordedAt);
      }
      return b.createdAt - a.createdAt;
    });
    return all[0] ?? null;
  }, []);

  const checkShortcutStatus = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await fetch('/api/weight/status', {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          configured?: boolean;
          connected?: boolean;
          lastSyncedAt?: string | null;
        };
        setConfigured(Boolean(data.configured));
        setConnected(Boolean(data.connected));
        setLastSyncedAt(data.lastSyncedAt ?? null);
      } else {
        setConfigured(false);
        setConnected(false);
        setLastSyncedAt(null);
      }
    } catch {
      setConfigured(false);
      setConnected(false);
      setLastSyncedAt(null);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void checkShortcutStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [checkShortcutStatus]);

  const handleCopy = async (
    field: 'url' | 'header' | 'steps',
    text: string
  ) => {
    triggerHaptic(8);
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard API may be unavailable in test/insecure contexts
    }
    setCopiedField(field);
    setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1800);
  };

  const fallbackDate = getTodayIsoDate();
  const previewPayload = latestEntry
    ? {
        id: latestEntry.id,
        date: latestEntry.date,
        weight_kg: Number(latestEntry.weightKg.toFixed(2)),
        weight_lb: Number((latestEntry.weightKg * KG_TO_LB).toFixed(2)),
        recorded_at: latestEntry.recordedAt,
      }
    : {
        id: 'w_example_01',
        date: fallbackDate,
        weight_kg: 76.5,
        weight_lb: 168.65,
        recorded_at: `${fallbackDate}T08:00:00.000Z`,
      };

  const shortcutStepsText = [
    `1. Obtener contenido de URL: llama a GET ${endpointUrl} con la cabecera ${authHeaderSnippet}.`,
    `2. Obtener valor de diccionario y validar:\n   - Obtener valor de "id" en Contenido de URL.\n   - Obtener valor de "weight_kg" en Contenido de URL.\n   - Si "weight_kg" (Valor de diccionario) es menor o igual que 0 -> Detener este atajo. (Comprueba también que "id" tiene valor si hoy no hay registro.)\n   - Finalizar si`,
    `3. Leer la fecha y comprobar el archivo de duplicados:\n   - Obtener valor de "recorded_at" en Contenido de URL.\n   - Obtener fechas de "recorded_at" (Valor de diccionario).\n   - Obtener archivo de Atajos en la ruta "nachofit-last-weight-id.txt" (con "Error si no se encuentra" desactivado).`,
    `4. Registrar muestra de salud y guardar el ID:\n   - Si Archivo no es "id" (Valor de diccionario):\n     - Registrar muestra de salud: Tipo = Peso, Valor = "weight_kg" (Valor de diccionario) kg, Fecha = Fechas.\n     - Texto: "id" (Valor de diccionario).\n     - Guardar Texto en Atajos (ruta: "nachofit-last-weight-id.txt", con "Sobrescribir si el archivo existe" activado).\n   - Finalizar si`,
    `5. Automatizar a diario: en Atajos abre la pestaña Automatización -> + -> Hora del día -> elige la hora (p. ej. 23:30), Diariamente y Ejecutar inmediatamente -> Siguiente y elige tu atajo (Ejecutar atajo -> el atajo que has creado).`,
  ].join('\n\n');

  return (
    <section
      aria-label="Atajo de iOS para Apple Salud"
      className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-2xl bg-[var(--macro-fiber)]/15 flex items-center justify-center text-[var(--macro-fiber)] shrink-0">
            <Smartphone className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground tracking-tight">
              Atajo de iOS para Apple Salud
            </h2>
            <p className="text-xs text-muted-foreground">
              Envía tus pesos a Apple Salud con Atajos (opcional)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void checkShortcutStatus()}
          disabled={isChecking}
          aria-label="Actualizar estado del atajo"
          className="touch-target tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-surface-sub text-foreground hover:bg-surface-elevated disabled:opacity-50 shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{isChecking ? 'Comprobando…' : 'Comprobar'}</span>
        </button>
      </div>

      {/* Server Key Status & Collapsible Setup Guide */}
      <details className="group rounded-xl bg-surface-sub/60 border border-border/50 p-3 space-y-2.5 text-xs">
        <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-foreground">Guía de configuración y detalles</span>
            {configured === true && connected ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--macro-carbs)]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Conectado</span>
              </span>
            ) : configured === true ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Pendiente de configurar el atajo</span>
              </span>
            ) : configured === false ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--neutral-over)]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Sin configurar</span>
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">Comprobando…</span>
            )}
          </div>
          <span className="text-[10px] text-muted-foreground group-open:hidden shrink-0">Mostrar</span>
          <span className="text-[10px] text-muted-foreground hidden group-open:inline shrink-0">Ocultar</span>
        </summary>

      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5 text-xs mt-2.5">
        {configured === false && (
          <p className="text-[11px] text-[var(--neutral-over)]">
            Define <code className="font-mono text-[10px]">SHORTCUT_API_KEY</code> en las variables de entorno del servidor para activar este endpoint.
          </p>
        )}
        {configured === true && !connected && (
          <p className="text-[11px] text-muted-foreground">
            La clave del servidor está lista. Crea y ejecuta el atajo una vez para verificarlo y marcar la integración como <strong className="text-foreground font-medium">Conectado</strong>.
          </p>
        )}
        {configured === true && connected && lastSyncedAt && (
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Última sincronización del atajo</span>
            <span className="font-mono text-[10px] text-foreground tabular-nums">
              {new Date(lastSyncedAt).toLocaleString()}
            </span>
          </div>
        )}

        {/* Endpoint URL */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">URL del endpoint</span>
            <button
              type="button"
              onClick={() => void handleCopy('url', endpointUrl)}
              className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
            >
              {copiedField === 'url' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copiar URL</span>
                </>
              )}
            </button>
          </div>
          <div className="font-mono text-[11px] text-foreground bg-card border border-border rounded-lg px-2.5 py-1.5 break-all">
            {endpointUrl}
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Solo devuelve el peso registrado hoy (ignora los de días pasados). Si hoy no hay registro, devuelve{' '}
            <code className="font-mono text-[10px]">200 OK</code> con{' '}
            <code className="font-mono text-[10px]">&quot;id&quot;: null</code> para que{' '}
            <em>Si id tiene valor</em> no registre nada.
          </p>
        </div>

        {/* Authorization Header */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">Cabecera de la petición</span>
            <button
              type="button"
              onClick={() => void handleCopy('header', authHeaderSnippet)}
              className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
            >
              {copiedField === 'header' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copiar cabecera</span>
                </>
              )}
            </button>
          </div>
          <div className="font-mono text-[11px] text-foreground bg-card border border-border rounded-lg px-2.5 py-1.5 break-all">
            {authHeaderSnippet}
          </div>
        </div>
      </div>

      {/* Latest Weigh-In JSON Preview */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-foreground">
            {latestEntry ? 'Vista previa JSON del último peso' : 'Respuesta JSON de ejemplo'}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {previewPayload.weight_kg} kg &middot; {previewPayload.weight_lb} lb
          </span>
        </div>
        <pre className="font-mono text-[11px] tabular-nums text-foreground bg-card border border-border rounded-lg p-2.5 overflow-x-auto leading-relaxed">
          {JSON.stringify(previewPayload, null, 2)}
        </pre>
      </div>

      {/* 5-Step iOS Personal Automation Guide */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-foreground">
            Guía en 5 pasos (Automatización personal de iOS)
          </span>
          <button
            type="button"
            onClick={() => void handleCopy('steps', shortcutStepsText)}
            className="tactile-press inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:opacity-80"
          >
            {copiedField === 'steps' ? (
              <>
                <Check className="w-3 h-3 text-[var(--macro-carbs)]" aria-hidden="true" />
                <span>Guía copiada</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copiar pasos</span>
              </>
            )}
          </button>
        </div>
        <ol className="list-decimal list-inside space-y-2.5 text-[11px] text-muted-foreground leading-relaxed">
          <li>
            <span className="text-foreground font-medium">Obtener contenido de URL:</span>{' '}
            llama a <code className="font-mono text-[10px]">GET {endpointUrl}</code> con la cabecera{' '}
            <code className="font-mono text-[10px]">Authorization: Bearer &lt;clave&gt;</code>.
          </li>
          <li>
            <span className="text-foreground font-medium">Obtener valor de diccionario y validar:</span>
            <ul className="list-disc list-inside pl-3 mt-1 space-y-1">
              <li>Obtener valor de <code className="font-mono text-[10px]">id</code> en <code className="font-mono text-[10px]">Contenido de URL</code>.</li>
              <li>Obtener valor de <code className="font-mono text-[10px]">weight_kg</code> en <code className="font-mono text-[10px]">Contenido de URL</code>.</li>
              <li>
                <strong className="text-foreground font-medium">Si</strong> <code className="font-mono text-[10px]">weight_kg</code> es menor o igual que{' '}
                <code className="font-mono text-[10px]">0</code> &rarr; <strong className="text-foreground font-medium">Detener este atajo</strong>. (Comprueba también que{' '}
                <code className="font-mono text-[10px]">id</code> tiene valor si hoy no hay registro.)
              </li>
              <li>
                <strong className="text-foreground font-medium">Finalizar si</strong>
              </li>
            </ul>
          </li>
          <li>
            <span className="text-foreground font-medium">Leer la fecha y comprobar duplicados:</span>
            <ul className="list-disc list-inside pl-3 mt-1 space-y-1">
              <li>Obtener valor de <code className="font-mono text-[10px]">recorded_at</code> en <code className="font-mono text-[10px]">Contenido de URL</code>.</li>
              <li>
                <strong className="text-foreground font-medium">Obtener fechas de</strong> <code className="font-mono text-[10px]">recorded_at</code>.
              </li>
              <li>
                <strong className="text-foreground font-medium">Obtener archivo</strong> de <code className="font-mono text-[10px]">Atajos</code> en la ruta{' '}
                <code className="font-mono text-[10px]">nachofit-last-weight-id.txt</code> (con <em>Error si no se encuentra</em> desactivado).
              </li>
            </ul>
          </li>
          <li>
            <span className="text-foreground font-medium">Registrar muestra de salud y guardar el ID:</span>
            <ul className="list-disc list-inside pl-3 mt-1 space-y-1">
              <li>
                <strong className="text-foreground font-medium">Si</strong> <code className="font-mono text-[10px]">Archivo</code> no es <code className="font-mono text-[10px]">id</code>:
                <ul className="list-disc list-inside pl-3.5 mt-1 space-y-1">
                  <li>
                    <strong className="text-foreground font-medium">Registrar muestra de salud:</strong> Tipo ={' '}
                    <code className="font-mono text-[10px]">Peso</code>, Valor = <code className="font-mono text-[10px]">weight_kg</code> <code className="font-mono text-[10px]">kg</code>, Fecha ={' '}
                    <code className="font-mono text-[10px]">Fechas</code>.
                  </li>
                  <li>
                    <strong className="text-foreground font-medium">Texto:</strong> <code className="font-mono text-[10px]">id</code>.
                  </li>
                  <li>
                    <strong className="text-foreground font-medium">Guardar</strong> <code className="font-mono text-[10px]">Texto</code> en{' '}
                    <code className="font-mono text-[10px]">Atajos</code> (ruta: <code className="font-mono text-[10px]">nachofit-last-weight-id.txt</code>, con{' '}
                    <em>Sobrescribir si el archivo existe</em> activado).
                  </li>
                </ul>
              </li>
              <li>
                <strong className="text-foreground font-medium">Finalizar si</strong>
              </li>
            </ul>
          </li>
          <li>
            <span className="text-foreground font-medium">Automatizar a diario:</span> en Atajos abre{' '}
            <strong className="text-foreground font-medium">Automatización</strong> &rarr;{' '}
            <strong className="text-foreground font-medium">+</strong> &rarr;{' '}
            <strong className="text-foreground font-medium">Hora del día</strong> &rarr; elige la hora (p. ej.{' '}
            <code className="font-mono text-[10px]">23:30</code>), <strong className="text-foreground font-medium">Diariamente</strong> y{' '}
            <strong className="text-foreground font-medium">Ejecutar inmediatamente</strong> &rarr;{' '}
            <strong className="text-foreground font-medium">Siguiente</strong> y elige tu atajo.
          </li>
        </ol>
      </div>
      </details>
    </section>
  );
}
