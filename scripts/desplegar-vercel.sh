#!/usr/bin/env bash
# Publica Nacho Fit en Vercel y configura sus claves.
#
# Uso (desde la carpeta del proyecto):
#   bash scripts/desplegar-vercel.sh
#
# - Las claves se escriben aquí, en tu Terminal: no se muestran en pantalla,
#   no se guardan en ningún archivo y van directas a Vercel (cifradas).
# - SYNC_ACCESS_KEY se genera sola; apúntala cuando aparezca.
set -euo pipefail

cd "$(dirname "$0")/.."

# Node instalado con nvm: cárgalo si la Terminal no lo tiene en el PATH.
if ! command -v npx >/dev/null 2>&1; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 || true
fi
if ! command -v npx >/dev/null 2>&1; then
  latest_node_bin="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
  [ -n "$latest_node_bin" ] && export PATH="$latest_node_bin:$PATH"
fi
if ! command -v npx >/dev/null 2>&1; then
  echo "No encuentro Node.js (npx). Instálalo desde https://nodejs.org y vuelve a ejecutar este script."
  exit 1
fi

VERCEL="npx --yes vercel@68"

echo "== 1/4 Iniciar sesión en Vercel =="
echo "Se abrirá el navegador: entra con GitHub (cuenta rnachoc)."
$VERCEL whoami >/dev/null 2>&1 || $VERCEL login

echo
echo "== 2/4 Crear o enlazar el proyecto =="
$VERCEL link --yes --project nachofit

add_env() {
  local name="$1" value="$2"
  # Sustituye el valor si ya existía.
  $VERCEL env rm "$name" production --yes >/dev/null 2>&1 || true
  printf '%s' "$value" | $VERCEL env add "$name" production >/dev/null
  echo "   ✓ $name guardada en Vercel"
}

ask_secret() {
  local prompt="$1" value=""
  while [ -z "$value" ]; do
    read -r -s -p "$prompt: " value
    echo >&2
  done
  printf '%s' "$value"
}

echo
echo "== 3/4 Claves =="
SYNC_KEY="$(openssl rand -hex 32)"
echo
echo "   Tu clave de acceso a la app (SYNC_ACCESS_KEY). APÚNTALA en tu gestor de contraseñas:"
echo
echo "      $SYNC_KEY"
echo
read -r -p "   Pulsa Enter cuando la hayas guardado..." _
add_env SYNC_ACCESS_KEY "$SYNC_KEY"
unset SYNC_KEY

add_env TURSO_DATABASE_URL "$(ask_secret '   Pega la URL de Turso (libsql://...)')"
add_env TURSO_AUTH_TOKEN "$(ask_secret '   Pega el token de Turso')"
add_env AI_BASE_URL "https://generativelanguage.googleapis.com/v1beta/openai/"
add_env AI_API_KEY "$(ask_secret '   Pega la clave de Google AI Studio')"
read -r -p "   Escribe el nombre del modelo de AI Studio (p. ej. gemini-...-flash): " AI_MODEL_NAME
add_env AI_MODEL "$AI_MODEL_NAME"

echo
echo "== 4/4 Publicar =="
$VERCEL deploy --prod --yes | tee /dev/stderr | tail -n 1 > /dev/null

echo
echo "Listo. Copia la URL que termina en .vercel.app de arriba y pásamela (la URL no es secreta)."
