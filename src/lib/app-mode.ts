/**
 * Modo "solo local": una copia de la app en la que todo se guarda únicamente
 * en el dispositivo (IndexedDB), sin sincronizar con ningún servidor y sin IA.
 * Se activa al compilar con NEXT_PUBLIC_LOCAL_ONLY=1.
 */
export function isLocalOnly(): boolean {
  return process.env.NEXT_PUBLIC_LOCAL_ONLY === '1';
}

/** La IA necesita el servidor con su clave; en modo solo local no existe. */
export function isAiEnabled(): boolean {
  return !isLocalOnly();
}

export const LOCAL_ONLY_AI_NOTE = 'Esta versión guarda todo solo en tu móvil y no incluye IA.';
