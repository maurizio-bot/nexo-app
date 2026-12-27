# Nexbeat — Despertador en Cloudflare Workers (GRATIS, sin tarjeta)

Alternativa a Firebase Functions para quien **no quiere activar Blaze / poner tarjeta**. Hace lo mismo: recibe
`POST { "to": "<token FCM>" }` y le pide a Firebase (FCM) que despierte ese teléfono. **El despertar lo sigue
haciendo Firebase**; esto solo se lo pide, firmando con la cuenta de servicio del proyecto `nexo-7994a`.

- **Costo: $0** (plan gratis de Cloudflare: da para unos 50.000 toques al día; la app usa muchísimo menos).
- **Sin tarjeta, sin facturación** → no aparecen los errores de billing de Google.
- La criptografía (firma del token de Google) está **probada**: `node push-sender/cloudflare/test_sign.mjs`.

> **Estado (27-12-2026): publicado, con su almacén (`WAKE_GUARD`) creado.** Para volver a publicar, usar wrangler: pegar el código en el panel
> no crea el almacén. En producción `compatibility_date` es 2026-11-03 y NO hay reloj de cada 5 min (solo sirve con el servidor de paso, sin
> configurar): no publicar tal cual el `wrangler.toml` de aquí. Los pasos de abajo son para montarlo desde cero.

## Pasos (una vez, ~10 min, en 2 lugares: consola de Firebase y Cloudflare)

### 1) Bajar la «llave» de Google (gratis, NO necesita Blaze)
1. Entrá a **console.firebase.google.com** → proyecto **nexo-7994a**.
2. Arriba a la izquierda, ⚙️ **Configuración del proyecto** → pestaña **Cuentas de servicio**.
3. Botón **Generar nueva clave privada** → **Generar clave**. Se descarga un archivo **`.json`**. Guardalo
   (es secreto: deja despertar teléfonos de tu proyecto, pero **nunca** el contenido de los mensajes).

### 2) Crear el Worker en Cloudflare (gratis, sin tarjeta)
1. **dash.cloudflare.com** → **Sign up** (solo email y contraseña; **no pide tarjeta**).
2. Menú **Workers & Pages** → **Create** → **Create Worker** → ponele nombre `nexo-wake` → **Deploy**.
3. **Edit code** → borrá el ejemplo y pegá TODO el contenido de **`push-sender/cloudflare/worker.js`**
   (lo tenés en el repo: github.com/maurizio-bot/nexo-app → `push-sender/cloudflare/worker.js` → botón «Raw» → copiar). → **Deploy**.

### 3) Pegar la llave como SECRETO
1. En el Worker → **Settings** → **Variables and Secrets** → **Add**.
2. Tipo **Secret** · Nombre exactamente **`SA_B64`** · Valor: **pegá todo el contenido del archivo `.json`** del paso 1.
3. **Deploy** / Save.
   - *(Si diera error al leer la llave, usá base64: en Cloud Shell `base64 -w0 archivo.json` y pegá ESE texto como `SA_B64`. El worker acepta las dos formas.)*

### 4) Probar (opcional pero recomendado, para confirmar «a la primera»)
Tomá el `Token FCM:` del diagnóstico de un teléfono (Perfil → Copiar diagnóstico) y, con Nexbeat **cerrada** en ese teléfono:
```bash
curl -X POST https://nexo-wake.TU-SUBDOMINIO.workers.dev \
  -H 'Content-Type: application/json' \
  -d '{"to":"<PEGA_AQUI_EL_TOKEN_FCM>"}'
```
Debe responder `{"ok":true,...}` y el teléfono despertar con el aviso «Mensaje nuevo».

### 5) Pasame la URL
La **URL del Worker** (arriba, algo como `https://nexo-wake.TU-SUBDOMINIO.workers.dev`). La dejo fija en la app.

## Alternativa por terminal (Cloud Shell, si preferís)
```bash
cd ~/nexo-app/push-sender/cloudflare
npm i -g wrangler
wrangler login            # abre un link para autorizar
wrangler deploy
# pegar la llave como secreto (en base64, a prueba de saltos de línea):
base64 -w0 /ruta/al/archivo.json | wrangler secret put SA_B64
```

## 14A — Toque SELLADO (dueño 23-11): publicar la versión nueva (~5 min)
Qué cambia: cada teléfono pide su «sello» y el servicio se lo manda **solo a él** por FCM; los contactos despiertan con el sello y
no con el token. Un desconocido con un token no podrá gastarle batería a nadie (cuando se active el paso 3). Prueba: `node test_seal.mjs`.
1. **Código nuevo:** Worker `nexo-wake` → **Edit code** → pegar TODO `push-sender/cloudflare/worker.js` (botón «Raw» en GitHub) → **Deploy**.
   *(Por terminal: `cd push-sender/cloudflare && npx wrangler deploy`.)*
2. **NO hace falta `WAKE_KEY`** (F-161): sin ella la clave sale de `SA_B64`. No ponerla ni cambiar `SA_B64` con sellos ya repartidos: dejarían de abrirse y la app no pide otro. Solo en un servicio nuevo: (32 bytes al azar en base64): sacarlo con `openssl rand -base64 32` (Cloud Shell o cualquier terminal) y
   ponerlo en **Settings → Variables and Secrets → Add → Secret**, nombre exactamente **`WAKE_KEY`**. *(Terminal: `openssl rand -base64 32 | npx wrangler secret put WAKE_KEY`.)*
   No cambiarlo después: los sellos ya repartidos dejarían de servir (cada teléfono pediría otro, como mucho en 6 h).
3. **Más adelante** (cuando todos tengan la APK con sello): secreto **`ONLY_SEALED`** = `1`. Desde ahí los toques sin sello se rechazan.
   Hasta entonces se aceptan los dos (así nadie se queda sin despertar durante la transición).
Orden: da igual publicar el servicio antes o después de la APK: la app solo usa el sello si el servicio ya se lo mandó.

## SEG-1 — Boletos por contacto (07-12): publicar la versión nueva
Qué cambia: junto al sello, el servicio manda al teléfono (solo a él) su **llave de boletos**. Con ella cada teléfono da a CADA contacto
un boleto propio (caduca en 4–5 meses y se renueva solo con cada mensaje). Al **borrar un contacto**, su boleto se retira aquí y deja de
servir. El tope antiabuso y la lista de retirados viven en un **Durable Object** (`WakeGuard`), compartido por todas las copias.
Prueba: `node test_ticket.mjs`; contadores S11: `node test_stats.mjs`.
1. **Publicar por terminal:** `cd push-sender/cloudflare && npx wrangler deploy`. El Durable Object se crea solo con lo que ya dice
   `wrangler.toml` (tipo SQLite, plan gratis). *(Si se pega el código en el panel en vez de usar wrangler, el Durable Object no se crea
   y el servicio sigue con el tope en memoria: funciona, pero la retirada de boletos solo dura lo que viva la copia.)*
2. **Más adelante** (cuando ya no quede ninguna APK anterior a los boletos): secreto **`ONLY_TICKETS`** = `1`. Desde ahí solo valen
   boletos; el sello general y el token crudo se rechazan. Antes NO: los teléfonos con la APK vieja solo reparten el sello general.

## F-76b — Servidor de paso para llamadas (22-12)
Qué cambia: si la red no deja la conexión directa, la app pide aquí credenciales de **1 hora** para el TURN de Cloudflare. La llamada sigue
cifrada de punta a punta. Solo se dan a quien tiene la llave que llegó por FCM a ese teléfono. Prueba: `node test_turn.mjs`.
1. **dash.cloudflare.com** → **Realtime** → **TURN Server** → **Create** (nombre `nexbeat`). Da un **Turn Token ID** y un **API Token** (se ve una sola vez).
2. Publicar: `cd push-sender/cloudflare && npx wrangler deploy`. Hace falta wrangler: sin el Durable Object no se dan credenciales (lleva los topes).
3. Secretos: `npx wrangler secret put TURN_KEY_ID` (el ID) y `npx wrangler secret put TURN_API_TOKEN` (el token).
   Opcional: `TURN_MAX_GB`, para bajar el tope del mes (800 si no se pone; nunca más de 800). Con `0` se corta el servicio de paso.
4. **Corte por consumo real** (opcional, recomendado): **My Profile** → **API Tokens** → **Create Token** → **Create Custom Token**, con UN solo
   permiso: **Account** · **Account Analytics** · **Read**, y en **Account Resources** solo esta cuenta. No deja cambiar nada ni ver llamadas.
   `npx wrangler secret put TURN_USAGE_TOKEN` (ese token) y `npx wrangler secret put TURN_ACCOUNT_ID` (el **Account ID**, en Workers & Pages).
   Comprobar: `npx wrangler tail`, y que al hacer una llamada por el servidor de paso NO salga «No se pudo leer el consumo real».
   Con esto, al llegar los GB reales de los últimos 31 días al tope (800) no se dan más credenciales y se anulan las que estén en uso.
   Retraso: Cloudflare dice que el consumo aparece en unos 30 segundos; el servicio lo mira como mucho cada minuto al pedir una credencial y cada
   5 minutos por su cuenta. Los 200 GB hasta los 1000 gratis son el margen para ese retraso. Los 1000 son compartidos con el SFU de Cloudflare (no se usa).
   Si falta o la consulta falla, manda el último dato leído y siempre el tope estimado de abajo.
Topes: 20 credenciales por teléfono y día y 4 a la vez; entre todos, 80 GB al día y 800 GB al mes **reservados** (2,5 GB por hora de credencial; al colgar se devuelve lo no usado).
Es una estimación: un cliente manipulado puede gastar más de lo reservado, y eso solo lo corta el paso 4. Conviene mirar el consumo en el panel de Cloudflare y poner ahí un aviso de gasto.
Sin los secretos contesta 503 y todo lo demás sigue igual.

## Seguridad / antiabuso
- Tope de 8 toques / 5 min por token, compartido (Durable Object `WAKE_GUARD`); sin él, best-effort en memoria.
- Lo vencido se borra con la alarma de cada teléfono: horas de los toques, 5 min después del último; boletos retirados, a los 160 días. Lo que
  dejó la versión anterior se limpia la primera vez que se toca ese teléfono (Cloudflare no deja recorrer los objetos desde el servicio).
- 14A: con el sello, lo que conocen los contactos es el sello (no el token); con `ONLY_SEALED=1` solo vale el sello.
