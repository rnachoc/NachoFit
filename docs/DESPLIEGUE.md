# Despliegue gratuito de Nacho Fit (Vercel + Turso) — checklist

Todo lo de esta guía es **gratis** (planes Hobby de Vercel y Free de Turso; la IA con la capa gratuita de Google Gemini). El código ya está preparado: tú solo tienes que crear las cuentas, copiar unas claves y pulsar unos botones.

Tiempo estimado: 20–30 minutos.

Repositorio: https://github.com/rnachoc/NachoFit

---

## 0. Antes de empezar

- [ ] Ten a mano tu cuenta de GitHub (`rnachoc`). Usaremos "Continuar con GitHub" en Vercel y en Turso.
- [ ] Genera una **clave de sincronización** (protege tus datos; sin ella cualquiera que conozca la URL podría leerlos). En la terminal del Mac:

  ```bash
  openssl rand -hex 32
  ```

  Copia el resultado y guárdalo en tu gestor de contraseñas como **NachoFit SYNC_ACCESS_KEY**. Es la "clave" que te pedirá la app la primera vez en cada dispositivo.

---

## 1. Base de datos en Turso (sincronización y copia en la nube)

- [ ] Entra en https://app.turso.tech y regístrate con **Continuar con GitHub**.
- [ ] Pulsa **Create Database**:
  - Nombre: `nachofit`
  - Región: la más cercana (por ejemplo una de Europa).
- [ ] Abre la base de datos `nachofit` y copia la **URL**, con forma `libsql://nachofit-rnachoc.<region>.turso.io`. Guárdala como **TURSO_DATABASE_URL**.
- [ ] En la misma pantalla pulsa **Create Token** (o "Generate token"), sin caducidad y con permisos de lectura y escritura. Cópialo y guárdalo como **TURSO_AUTH_TOKEN** (solo se muestra una vez).

No tienes que crear tablas: la app las crea sola la primera vez.

---

## 2. Clave de IA para las fotos de comida (Google Gemini, capa gratuita)

- [ ] Entra en https://aistudio.google.com con tu cuenta de Google.
- [ ] Menú **Get API key** → **Create API key**. Cópiala y guárdala como **AI_API_KEY**.
- [ ] Elige el modelo: en AI Studio abre el selector de modelos y apunta el identificador del modelo **Flash** más reciente que aparezca como disponible en la capa gratuita (por ejemplo `gemini-…-flash`; el nombre exacto cambia con frecuencia). Guárdalo como **AI_MODEL**.
- [ ] La URL base es siempre esta (cópiala tal cual, con la barra final):

  ```
  https://generativelanguage.googleapis.com/v1beta/openai/
  ```

  Guárdala como **AI_BASE_URL**.

> Aviso de privacidad: en la capa gratuita, Google puede usar lo que envías (las fotos de tus platos) para mejorar sus productos. Si no te importa, adelante; si prefieres evitarlo, activa la facturación en Google (de pago por uso, céntimos al mes con un uso personal) o usa otro proveedor compatible con OpenAI, como OpenRouter (`AI_BASE_URL=https://openrouter.ai/api/v1`).

---

## 3. Publicar en Vercel

- [ ] Entra en https://vercel.com/signup y regístrate con **Continue with GitHub** (plan **Hobby**, gratis).
- [ ] Autoriza a Vercel a ver tus repositorios (puedes limitarlo solo a `rnachoc/NachoFit`).
- [ ] Pulsa **Add New… → Project** e importa **rnachoc/NachoFit**. Vercel detecta Next.js solo: no cambies los comandos de build.
- [ ] Antes de pulsar Deploy, abre **Environment Variables** y añade estas variables (las de los pasos 0–2):

  | Nombre | Valor |
  | --- | --- |
  | `TURSO_DATABASE_URL` | `libsql://nachofit-….turso.io` |
  | `TURSO_AUTH_TOKEN` | el token de Turso |
  | `SYNC_ACCESS_KEY` | la clave generada con `openssl` |
  | `AI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai/` |
  | `AI_API_KEY` | tu clave de AI Studio |
  | `AI_MODEL` | el modelo Flash que apuntaste |

  Opcionales: `USDA_API_KEY` (gratis en https://fdc.nal.usda.gov/api-key-signup.html, mejora la búsqueda online de alimentos) y `SHORTCUT_API_KEY` (solo si quieres enviar tu peso a Apple Salud con Atajos; genérala también con `openssl rand -hex 32`).

- [ ] Pulsa **Deploy** y espera a que termine (2–3 minutos).
- [ ] Apunta la URL que te da Vercel, por ejemplo `https://nacho-fit.vercel.app`. (Puedes cambiar el nombre en **Settings → Domains**.)

Cada vez que se haga `git push` a `main`, Vercel volverá a desplegar solo.

> Si añades o cambias una variable de entorno después, ve a **Deployments → ⋯ → Redeploy** para que se aplique.

---

## 4. Comprobar que todo funciona (en el ordenador)

- [ ] Abre la URL de Vercel. Te pedirá la **clave de sincronización**: pega tu `SYNC_ACCESS_KEY`. Queda recordada 30 días en ese navegador.
- [ ] Ve a **Ajustes → Sync e IA**:
  - [ ] En "Sincronización y almacenamiento" debe poner **Turso Cloud (libSQL)**. Pulsa **Sincronizar**.
  - [ ] En "IA para fotos y etiquetas" pulsa **Probar conexión IA**: debe salir **Accesible**. Si no, revisa `AI_MODEL` (que el nombre exista en AI Studio) y vuelve a desplegar.

---

## 5. Instalar Nacho Fit en la pantalla de inicio del iPhone

- [ ] En el iPhone abre **Safari** (tiene que ser Safari) y entra en tu URL de Vercel.
- [ ] Introduce la clave de sincronización cuando la pida.
- [ ] Pulsa el botón **Compartir** (el cuadrado con la flecha hacia arriba).
- [ ] Desliza y pulsa **Añadir a pantalla de inicio**. (En iOS recientes puede estar dentro de "Más" o "Ver más".)
- [ ] Comprueba que el nombre es **Nacho Fit** y que tienes activado **Abrir como app web** si aparece la opción. Pulsa **Añadir**.
- [ ] Abre la app desde el icono **NF** de la pantalla de inicio. Se abre a pantalla completa, sin barra de Safari.
- [ ] La primera vez desde el icono vuelve a pedir la clave (la app instalada tiene su propio almacenamiento): pégala otra vez.
- [ ] Prueba la cámara: botón **+** → **Foto de comida con IA** → **Hacer foto**. iOS pedirá permiso de cámara: acéptalo.

Consejos:
- La app funciona sin conexión: todo se guarda en el iPhone al instante y se sube a Turso cuando hay red.
- Para actualizar a una versión nueva basta con cerrar y abrir la app (si no, ciérrala desde el multitarea y vuelve a abrirla).
- Haz de vez en cuando **Ajustes → Datos y tema → Exportar copia** y guarda el archivo en iCloud Drive.

---

## 6. (Opcional) Enviar tu peso a Apple Salud

- [ ] Añade `SHORTCUT_API_KEY` en Vercel y vuelve a desplegar.
- [ ] En la app: **Ajustes → Sync e IA → Atajo de iOS para Apple Salud → Guía de configuración** y sigue los 5 pasos (botones "Copiar URL", "Copiar cabecera" y "Copiar pasos").

---

## Resumen de lo que solo puedes hacer tú

1. Crear las cuentas de **Turso**, **Vercel** y **Google AI Studio** (todas con tu GitHub/Google).
2. Generar y guardar `SYNC_ACCESS_KEY` y copiar las claves de Turso y Gemini.
3. Pegar las variables en Vercel y pulsar **Deploy**.
4. Instalar la app en el iPhone desde Safari con **Añadir a pantalla de inicio**.

## Problemas frecuentes

| Síntoma | Solución |
| --- | --- |
| En Ajustes pone "Temporal (/tmp)" | Faltan `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` en Vercel o no se ha vuelto a desplegar. |
| "Clave incorrecta" | La clave debe ser exactamente `SYNC_ACCESS_KEY` (sin espacios). |
| La IA da error 401/403 | `AI_API_KEY` mal copiada o sin permisos. |
| La IA da error 404 o "model not found" | `AI_MODEL` no existe: copia el nombre exacto desde AI Studio. |
| La IA da error 429 | Has superado el límite gratuito del minuto/día; espera un poco. |
| En el iPhone no aparece "Añadir a pantalla de inicio" | Estás en Chrome u otro navegador: abre la URL en Safari. |
