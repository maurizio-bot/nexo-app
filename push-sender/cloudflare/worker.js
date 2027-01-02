// NEXO — Enviador de «toques» FCM en Cloudflare Workers (alternativa GRATIS a Firebase Functions, SIN tarjeta).
//
// Hace EXACTAMENTE lo mismo que push-sender/index.js: POST { "to": "<token FCM>" } -> manda un mensaje SOLO-DATOS
// de alta prioridad a ese token para que Android ejecute NexoFcmService con la app cerrada. NUNCA ve el contenido.
//
// El «despertar» lo sigue haciendo Firebase (FCM); esto solo le PIDE a FCM que lo haga, firmando con la cuenta de
// servicio del proyecto nexo-7994a. La diferencia con Firebase Functions es solo DÓNDE vive este programita (aquí,
// en Cloudflare, que es gratis y no pide facturación).
//
// Configuración (una vez): en el panel de Cloudflare, variable SECRETA `SA_B64` = el JSON de la cuenta de servicio
// (puede ir el JSON crudo o en base64). Ver push-sender/cloudflare/README.md.

const PROJECT_ID = 'nexo-7994a';
const FCM_URL = 'https://fcm.googleapis.com/v1/projects/' + PROJECT_ID + '/messages:send';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

// 14A (decisión del dueño 23-11, auditoría T-P1: «firmar el toque»). Antes cualquiera con el token FCM de un teléfono podía mandarle toques
// (no lee nada, pero le gasta batería). Ahora el teléfono pide su SELLO: POST { "seal": "<su token>" }. El servicio NO lo devuelve a quien
// pregunta: se lo manda por FCM al propio teléfono dueño de ese token ({ t: 'seal', s }); solo el teléfono de verdad lo recibe. El sello
// (s1.…) es el token cifrado con WAKE_KEY (AES-GCM, secreto de este servicio) y es lo que el teléfono comparte con sus contactos. Un toque
// { "to": "s1.…" } se abre aquí; uno con el token crudo se acepta mientras ONLY_SEALED no sea "1" (transición: teléfonos aún sin sello).
// Secretos: WAKE_KEY = 32 bytes en base64 (wrangler secret put WAKE_KEY); ONLY_SEALED = "1" cuando todos tengan la versión con sello.
const SEAL_PREFIX = 's1.', SEAL_AAD = new TextEncoder().encode('nexo-wake-v1');
function bytesFromB64(s) { const raw = atob(String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '')); const b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); return b; }
// F-161: sin WAKE_KEY puesta a mano, la clave sale de la llave de Google (ya es un secreto de este servicio): basta con pegar este archivo.
// Si más tarde se pone o se cambia WAKE_KEY (o la llave de Google), los sellos dados dejan de abrirse: no hacerlo sin plan.
async function claveServicio(env) {
  if (env && env.WAKE_KEY) return env.WAKE_KEY;
  let sa = null; try { sa = loadServiceAccount(env); } catch (e) {}
  if (!sa || !sa.private_key) return null;
  return btoa(String.fromCharCode(...await hmacRaw(enc(sa.private_key), 'nexo-wake-clave1')));
}
async function sealKey(env) {
  const k = await claveServicio(env);
  if (!k) return null;
  const raw = bytesFromB64(k);
  if (raw.length !== 32) throw new Error('WAKE_KEY debe ser de 32 bytes');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
export async function sealToken(env, token) {
  const key = await sealKey(env); if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: SEAL_AAD }, key, new TextEncoder().encode(token)));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return SEAL_PREFIX + b64urlFromBytes(out);
}
export async function unsealToken(env, sealed) {
  if (typeof sealed !== 'string' || !sealed.startsWith(SEAL_PREFIX) || sealed.length > 6000) return null;
  const key = await sealKey(env); if (!key) return null;
  try {
    const b = bytesFromB64(sealed.slice(SEAL_PREFIX.length));
    if (b.length < 12 + 16 + 20) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: SEAL_AAD }, key, b.subarray(12));
    return new TextDecoder().decode(pt);
  } catch (e) { return null; }
}

// SEG-1 (sesión de seguridad 07-12): el sello s1 vale para TODOS los contactos, no caduca y no se puede retirar a uno solo. Ahora,
// además del sello, el enviador le da al teléfono (por el mismo FCM, solo a él) su LLAVE DE BOLETOS k = HMAC(WAKE_KEY, token). Con ella
// el teléfono hace un BOLETO por contacto y por periodo, sin volver a preguntar aquí:
//   s2.<sello>.<cid>.<ep>.<exp>.<mac>    mac = HMAC(k, 'nexo-wake-t2|cid|ep|exp') (16 bytes, base64url)
//   cid = id opaco de la pareja (16 hex, no dice quién es), ep = época de ese contacto, exp = caducidad (segundos unix).
// El boleto viaja DENTRO del sobre cifrado de la pareja, como el sello. Aquí se abre el sello (el token real), se recalcula k y se
// comprueba la firma y la caducidad (como mucho TICKET_MAX_S por delante: nada de boletos eternos). Al BORRAR un contacto, su teléfono
// manda { revoke: <sello>, cid, ep, m } (m = HMAC(k, 'nexo-wake-r2|cid|ep')): desde ahí los boletos de ese cid con época < ep no valen.
// «Borrar mis datos de internet» (27-12): { borra: <sello>, ts, m } (m = HMAC(k, 'nexo-wake-b1|ts'), ts en segundos) borra el toque guardado de
// ese teléfono. Los retirados y los topes NO se borran (volverían a valer boletos retirados): vencen solos.
// La lista de retirados y el tope antiabuso viven en un Durable Object (WakeGuard, uno por token), compartido por todas las copias del
// servicio; si el binding WAKE_GUARD no existe aún, se cae al tope en memoria (como antes) y la retirada solo dura lo que la copia viva.
// Transición: el s1 y el token crudo se siguen aceptando; ONLY_TICKETS = "1" rechaza todo lo que no sea boleto (ver wrangler.toml).
const TICKET_PREFIX = 's2.', TICKET_MAX_S = 160 * 86400;
const enc = (s) => new TextEncoder().encode(s);
async function hmacRaw(keyBytes, msg) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(msg)));
}
/** La llave de boletos del teléfono dueño de `token` (base64url, 32 bytes). Solo se le manda a él por FCM. */
export async function phoneKey(env, token) {
  const k = await claveServicio(env); if (!k) return null;
  return b64urlFromBytes(await hmacRaw(bytesFromB64(k), 'nexo-wake-k1|' + token));
}
async function macOf(kB64, msg) { return b64urlFromBytes((await hmacRaw(bytesFromB64(kB64), msg)).subarray(0, 16)); }
function sameStr(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const CID_RE = /^[0-9a-f]{16}$/;
const epOk = (n) => Number.isInteger(n) && n >= 0 && n <= 1e9;
/** Boleto por contacto (lo hace la app; aquí, para las pruebas). */
export async function makeTicket(sealed, kB64, cid, ep, exp) {
  return TICKET_PREFIX + String(sealed).slice(SEAL_PREFIX.length) + '.' + cid + '.' + ep + '.' + exp + '.' + await macOf(kB64, 'nexo-wake-t2|' + cid + '|' + ep + '|' + exp);
}
/** Abre un boleto: { tok, cid, ep } si es auténtico y vigente; si no, null. */
export async function openTicket(env, t, nowS) {
  if (typeof t !== 'string' || !t.startsWith(TICKET_PREFIX) || t.length > 6200) return null;
  const parts = t.slice(TICKET_PREFIX.length).split('.');
  if (parts.length !== 5) return null;
  const [sb, cid, epS, expS, mac] = parts;
  const ep = Number(epS), exp = Number(expS);
  if (!CID_RE.test(cid) || !/^\d{1,10}$/.test(epS) || !/^\d{1,12}$/.test(expS) || !epOk(ep)) return null;
  nowS = nowS || Math.floor(Date.now() / 1000);
  if (exp <= nowS || exp - nowS > TICKET_MAX_S) return null;
  const tok = await unsealToken(env, SEAL_PREFIX + sb); if (!tok) return null;
  const k = await phoneKey(env, tok); if (!k) return null;
  if (!sameStr(mac, await macOf(k, 'nexo-wake-t2|' + cid + '|' + ep + '|' + exp))) return null;
  return { tok, cid, ep };
}
export async function revokeMac(kB64, cid, ep) { return macOf(kB64, 'nexo-wake-r2|' + cid + '|' + ep); }

// Antiabuso: tope por token (8 toques cada 5 min; los sellos aparte). Con WAKE_GUARD (Durable Object) es compartido por todas las copias
// del servicio y sobrevive a un arranque en frío; sin él, best-effort en memoria del isolate (lo de antes).
const WINDOW_MS = 5 * 60 * 1000, MAX_PER_WINDOW = 8, MAX_TRACKED = 5000;
const MAX_TEL = 8; // por teléfono, entre todos sus contactos; con 24, 8 por contacto (test_freno.mjs lee este número y prueba lo que toca)
// F-165/F-166 (dueño 2-01: «junto a la búsqueda vas a mandar un despertador»): { busca: <43 car.> } despierta a quien aparece con ese correo o número. Es un
// tema de FCM cuyo nombre es un hash que cambia cada mes: aquí no se sabe de quién es ni si alguien lo escucha, y no se guarda ninguna lista.
// Uno por búsqueda (lo cuida la app); estos topes son solo contra programas: cada 5 min, 50 por persona buscada (600 por hora) y 30 por conexión.
const BUSCA_RE = /^[A-Za-z0-9_-]{43}$/, BUSCA_TEMA_MAX = 50, BUSCA_IP_MAX = 30, BUSCA_TTL_S = 259200;
const hits = new Map(), memRevoked = new Map();
function rateLimitedMem(key, max) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= (max || MAX_PER_WINDOW)) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr);
  if (hits.size > MAX_TRACKED) { for (const k of hits.keys()) { if (hits.size <= MAX_TRACKED) break; hits.delete(k); } }
  return false;
}
async function tokHash(tok) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc('nexo-wake-g1|' + tok))); return b64urlFromBytes(h.subarray(0, 18)); }
/** Lógica del guardián (la misma con Durable Object o en memoria). store: get/put asíncronos. */
export async function guardOp(store, op, now) {
  now = now || Date.now();
  if (op.op === 'revoke') {
    const cur = (await store.get('rv:' + op.cid)) || null;
    if (!cur || op.ep > cur.ep) await store.put('rv:' + op.cid, { ep: op.ep, until: now + TICKET_MAX_S * 1000 });
    return { ok: true };
  }
  if (op.op === 'borra') { await store.delete('p'); return { ok: true }; }
  if (op.cid) {
    const rv = await store.get('rv:' + op.cid);
    if (rv && rv.until > now && op.ep < rv.ep) return { ok: false, why: 'retirado' };
  }
  const key = 'h:' + (op.kind === 'seal' ? 'seal' : 'wake');
  const arr = ((await store.get(key)) || []).filter((x) => now - x[0] < WINDOW_MS), c = op.cid || '';
  // F-161: MAX_PER_WINDOW por contacto (con boleto) y MAX_TEL por teléfono. Sin boleto no se sabe de quién es: todos esos comparten los suyos.
  if (op.kind === 'busca') { if (arr.length >= BUSCA_TEMA_MAX) return { ok: false, why: 'tope' }; } else
  if (arr.length >= MAX_TEL || arr.filter((x) => x[1] === c).length >= MAX_PER_WINDOW) return { ok: false, why: 'tope' };
  const n = Math.max(now, (arr.length ? arr[arr.length - 1][0] : 0) + 1); // cada toque, su número: la hora
  arr.push([n, c]); await store.put(key, arr);
  return { ok: true, n };
}
// F-161 (26-12): cada toque sale de dos formas. El del MOMENTO va sin collapse_key: con ella Google deja 20 seguidos por teléfono y luego 1
// cada 3 min, y los toques (también los de llamada) esperaban. Vale 5 min, por si la conexión del teléfono con Google se estaba rehaciendo.
// El GUARDADO (24 h, uno solo por teléfono: 3246) sale a los 200 s del primer toque sin cubrir y vale por todos los de ese rato: si el
// teléfono estaba sin red o apagado, le espera. 1 cada 200 s no llega nunca al freno. Lleva
// en g el último toque: la app no hace nada si ya despertó con él. Sin confirmación del teléfono a propósito: diría aquí su IP y su hora.
const MOMENTO_TTL_S = 300, GUARDADO_MS = 200000, GUARDADO_OTRA_MS = 60000, GUARDADO_LENTO_MS = 3600000, GUARDADO_MAX_MS = 86400000;
const tocaYa = (env, to, n) => fcmSend(env, { token: to, data: n ? { t: 'wake', n: String(n) } : { t: 'wake' }, android: { priority: 'high', ttl: MOMENTO_TTL_S + 's' } });
const tocaGuardado = (env, to, g) => fcmSend(env, { token: to, data: g ? { t: 'wake', g: String(g) } : { t: 'wake' }, android: { priority: 'high', ttl: '86400s', collapse_key: 'nexo_wake' } });
/** Deja preparado el guardado de este teléfono. false = no se pudo: quien llama lo manda ya. El token se guarda cifrado.
 *  frenado: este toque no salió por el tope: el guardado irá sin g (nadie recibió ese toque). vuela: la alarma está mandando el anterior. */
export async function guardaToque(st, env, tok, now, frenado, vuela) {
  try {
    const p = await st.get('p');
    if (p && p.at > now + GUARDADO_MS) { p.at = now + GUARDADO_MS; await st.setAlarm(p.at); await st.put('p', p); } // Google fallaba y se dejó para más tarde: este toque no espera tanto
    // vencido y sin mandar todavía (la alarma se atrasó): vale por este toque; no se le empuja la alarma
    if (p && (p.at > now || (!vuela && now - p.at < GUARDADO_MS))) { if (frenado && !p.f) await st.put('p', { ...p, f: 1 }); return true; }
    const s = await sealToken(env, tok); if (!s) return false;
    const at = now + GUARDADO_MS; await st.setAlarm(at); await st.put('p', frenado ? { s, at, desde: now, f: 1 } : { s, at, desde: now });
    return true;
  } catch (e) { return false; }
}
/** La alarma: manda el guardado. Un toque que entra mientras tanto pone el suyo, y ese no se borra. */
export async function sueltaToque(st, env, now) {
  const p = await st.get('p'); if (!p) return;
  if (p.at > now + 1000) { await st.setAlarm(p.at); return; }
  const arr = (await st.get('h:wake')) || []; let bien = false;
  try {
    const tok = await unsealToken(env, p.s);
    if (!tok) bien = true; // otra llave del servicio: ese token ya no se puede abrir
    else { const r = await tocaGuardado(env, tok, p.f || !arr.length ? 0 : arr[arr.length - 1][0]); bien = r.ok || r.status === 404 || (await r.json()).status === 400; }
  } catch (e) {}
  const q = await st.get('p'); if (!q || q.at !== p.at) return;
  if (bien || now - p.desde > GUARDADO_MAX_MS) { await st.delete('p'); return; }
  const x = (p.x || 0) + 1, at = now + (x <= 5 ? GUARDADO_OTRA_MS : GUARDADO_LENTO_MS);
  await st.setAlarm(at); await st.put('p', { ...p, at, x });
}
// Lo vencido se borra (26-12): la misma alarma del teléfono (solo hay una) quita las horas de los toques a los 5 min del último, los boletos
// retirados al cumplir TICKET_MAX_S y lo del servidor de paso al acabar su día. El guardado manda: mientras espera, su alarma y su hora no se
// tocan. El toque no escribe nada de más: esto va después de mandar el guardado (2 filas por toque suelto; 1 por guardado conversando).
const ultima = (arr, f) => Math.max(0, ...(Array.isArray(arr) ? arr : []).map(f).filter(Number.isFinite));
export async function limpiaVencido(st, now) {
  const todo = await st.list(), espera = todo.has('p'), quita = []; let prox = Infinity, paso = 0;
  for (const [k, v] of todo) {
    let vence;
    if (k === 'h:wake' || k === 'h:seal') { if (espera && k === 'h:wake') continue; vence = ultima(v, (x) => x[0]) + WINDOW_MS; } // el guardado lleva esa hora en g
    else if (k.startsWith('rv:')) vence = v.until;
    else if (k === 'tc') vence = ultima(v, (c) => c.exp);
    else if (k === 'tts') vence = ultima(v, (c) => c.ts * 1000) + TURN_SKEW_S * 1000 + 5000;
    else if (k === 'td') vence = Date.parse(v.dia) + 86400000;
    else continue;
    if (!(vence > now)) quita.push(k); else if (k[0] === 't') paso = Math.max(paso, vence); else prox = Math.min(prox, vence);
  }
  if (paso) prox = Math.min(prox, paso); // lo del servidor de paso, todo de una vez: una alarma y no tres
  if (!espera && prox < Infinity) await st.setAlarm(prox);
  for (const k of quita) await st.delete(k);
}
/** Que haya una alarma que limpie: si no hay ninguna (lo que dejó la versión de antes) o, con pronto, si la que hay queda lejos. */
async function programaLimpieza(st, now, pronto) {
  try { const a = await st.getAlarm(); if (a === null || (pronto && a > now + WINDOW_MS)) await st.setAlarm(now + WINDOW_MS); } catch (e) {} // sin cupo: lo hará el siguiente toque
}
// S11 (14A, diseño 16 E3): cuántos toques llegan de cada tipo por día (crudo / s1 / s2, y peticiones de sello y retiros), en UN objeto
// global aparte (no en el de cada token: hay que sumarlos todos). Sin tokens ni ids: solo cuentas. Con crudo + s1 = 0 durante 7 días
// (o el 18-12) el dueño pone ONLY_TICKETS = "1". Se leen con POST { "stats": 1 } (últimos 14 días).
export const STAT_TIPOS = ['crudo', 's1', 's2', 'seal', 'revoke'];
export async function statsOp(store, op, now) {
  now = now || Date.now();
  const dia = (ms) => new Date(ms).toISOString().slice(0, 10);
  if (op.statsGet) {
    const out = {};
    for (let i = 0; i < 14; i++) { const d = dia(now - i * 86400000), v = await store.get('d:' + d); if (v) out[d] = v; }
    return { ok: true, dias: out };
  }
  if (!STAT_TIPOS.includes(op.stats)) return { ok: false };
  const k = 'd:' + dia(now), v = (await store.get(k)) || {};
  v[op.stats] = (v[op.stats] || 0) + (Number.isInteger(op.n) && op.n > 0 ? op.n : 1); await store.put(k, v);
  return { ok: true };
}
const memStats = new Map();
async function cuenta(env, op) {
  try {
    if (env && env.WAKE_GUARD) {
      const stub = env.WAKE_GUARD.get(env.WAKE_GUARD.idFromName('nexo-stats-v1'));
      return await (await stub.fetch('https://guard/', { method: 'POST', body: JSON.stringify(op) })).json();
    }
    return await statsOp({ get: async (k) => memStats.get(k), put: async (k, v) => { memStats.set(k, v); } }, op);
  } catch (e) { return { ok: false }; } // contar nunca frena un toque
}
// F-161: las cuentas que no deciden nada (boletos, sellos, retiros) se juntan unos segundos y se escriben de una vez. crudo y s1 NO: con
// ellas a cero se activa ONLY_TICKETS, y perder una cortaría el despertar de un teléfono viejo. Solo se comparten números entre
// peticiones: Cloudflare no deja esperar una promesa de otra petición. Si la que espera se corta, la siguiente toma el relevo.
const JUNTA_MS = 10000, JUNTA_MUERTA_MS = 25000, JUNTAN = ['s2', 'seal', 'revoke'];
const junto = new Map(); let juntaDesde = 0;
async function vaciaJunto(env) {
  await new Promise((r) => setTimeout(r, JUNTA_MS));
  const va = [...junto]; junto.clear(); juntaDesde = 0;
  for (const [tipo, n] of va) { if (!(await cuenta(env, { stats: tipo, n })).ok) junto.set(tipo, (junto.get(tipo) || 0) + n); }
}
function anotaToque(env, ctx, tipo) {
  const luego = ctx && typeof ctx.waitUntil === 'function';
  if (!luego || !JUNTAN.includes(tipo)) { const p = cuenta(env, { stats: tipo }); if (luego) ctx.waitUntil(p); return; }
  junto.set(tipo, (junto.get(tipo) || 0) + 1);
  const t = Date.now(); if (juntaDesde && t - juntaDesde < JUNTA_MUERTA_MS) return;
  juntaDesde = t; ctx.waitUntil(vaciaJunto(env));
}
async function guard(env, tok, op) {
  if (env && env.WAKE_GUARD) {
    try {
      const stub = env.WAKE_GUARD.get(env.WAKE_GUARD.idFromName(await tokHash(tok)));
      return await (await stub.fetch('https://guard/', { method: 'POST', body: JSON.stringify(op) })).json();
    } catch (e) { if (op.kind !== 'wake' && op.kind !== 'busca') throw e; } // F-161: sin cupo del día en el objeto, el toque sale con el tope en memoria: antes se perdía
  }
  if (op.op === 'revoke') { const k = tok + '|' + op.cid; if (!(memRevoked.get(k) >= op.ep)) memRevoked.set(k, op.ep); return { ok: true }; }
  if (op.op === 'borra') return { ok: true }; // en memoria no se guarda ningún toque
  if (op.cid && op.ep < (memRevoked.get(tok + '|' + op.cid) || 0)) return { ok: false, why: 'retirado' };
  if (op.kind === 'busca') return rateLimitedMem(tok, BUSCA_TEMA_MAX) ? { ok: false, why: 'tope' } : { ok: true };
  return rateLimitedMem((op.kind === 'seal' ? 'seal:' : '') + tok + '|' + (op.cid || '')) || (op.kind === 'wake' && rateLimitedMem('tel:' + tok, MAX_TEL)) ? { ok: false, why: 'tope' } : { ok: true, n: Date.now() };
}
// F-76b (dueño 22-12): SERVIDOR DE PASO (TURN de Cloudflare) para las llamadas cuya red no deja la conexión directa. Aquí solo se dan
// credenciales de vida corta; la llamada va cifrada de punta a punta igual que en la directa. Secretos: TURN_KEY_ID y TURN_API_TOKEN.
//   { turn: <sello s1>, ts, m }       m = HMAC(k, 'nexo-turn-t1|ts')    → { ok, iceServers, ttl }
//   { turnEnd: <sello s1>, ts, u, m } m = HMAC(k, 'nexo-turn-e1|ts|u')  → al colgar: anula la credencial u y devuelve el tiempo no usado
// k es la llave de boletos: solo la tiene el teléfono (le llega por FCM). ts (segundos) vale una vez y no va a más de TURN_SKEW_S.
// Topes (Durable Object; sin él no se dan credenciales): por teléfono (al día y vivas a la vez) y, entre todos, del día y del mes.
// El Worker NO ve los GB reales: cada credencial RESERVA su hora a TURN_GB_H (vídeo en los dos sentidos) y se deja de dar al llegar a
// TURN_MAX_GB (nunca más de 800; 0 o un valor mal puesto = no se da ninguna). Es una estimación para teléfonos normales: un cliente
// manipulado puede mover más que su reserva. Para eso está el consumo REAL: con TURN_USAGE_TOKEN (solo lectura) y TURN_ACCOUNT_ID se
// leen los GB de los últimos 31 días (cualquier mes de factura cabe ahí) y al llegar al tope no se dan más y se anulan las vivas
// (scheduled, cada 5 min). Si falta o falla la consulta, vale el último dato leído y siempre sigue mandando el tope estimado.
const TURN_API = 'https://rtc.live.cloudflare.com/v1/turn/keys/';
const TURN_TTL_S = 3600, TURN_SKEW_S = 600, TURN_DAY_MAX = 20, TURN_LIVE_MAX = 4, TURN_GB_DAY = 80, TURN_GB_H = 2.5, TURN_GB_TOP = 800, TURN_MIN_S = 300;
const diaDe = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Topes del servidor de paso. t: 'pide' | 'deshace' | 'anota' | 'busca' | 'fin' (objeto del teléfono) · 'reserva' | 'devuelve' | 'real' | 'vivas' (objeto global). */
export async function turnOp(store, op, now) {
  now = now || Date.now();
  if (op.t === 'reserva' || op.t === 'devuelve') {
    const dia = op.dia || diaDe(now), km = 'm:' + dia.slice(0, 7), kd = 'd:' + dia;
    const m = (await store.get(km)) || 0, d = (await store.get(kd)) || 0, s = op.t === 'reserva' ? op.s : -op.s;
    if (op.t === 'reserva' && (m + s > op.max || d + s > TURN_GB_DAY / TURN_GB_H * 3600)) return { ok: false };
    await store.put(km, Math.max(0, m + s)); await store.put(kd, Math.max(0, d + s));
    return { ok: true, dia };
  }
  if (op.t === 'real') { if (op.gb !== undefined) await store.put('real', { gb: op.gb, at: now }); return (await store.get('real')) || {}; }
  if (op.t === 'vivas') { // las que siguen vigentes, para poder anularlas todas
    const v = ((await store.get('tv')) || []).filter((c) => c.exp > now && c.u !== op.quita);
    if (op.pon) v.push({ u: op.pon, exp: now + TURN_TTL_S * 1000 });
    await store.put('tv', v); return { ok: true, us: v.map((c) => c.u) };
  }
  const creds = ((await store.get('tc')) || []).filter((c) => c.exp > now);
  if (op.t === 'anota') { creds.push({ u: op.u, exp: now + TURN_TTL_S * 1000, dia: op.dia }); await store.put('tc', creds); return { ok: true }; }
  if (op.t === 'fin') {
    const c = creds.find((x) => x.u === op.u); if (!c) return { ok: false };
    await store.put('tc', creds.filter((x) => x !== c));
    return { ok: true, dia: c.dia, s: Math.max(0, Math.min(TURN_TTL_S - TURN_MIN_S, Math.floor((c.exp - now) / 1000))) };
  }
  const dia = diaDe(now), d = (await store.get('td')) || {}, n = d.dia === dia ? d.n : 0;
  if (op.t === 'deshace') { await store.put('td', { dia, n: Math.max(0, n - 1) }); return { ok: true }; }
  // 'pide' y 'busca' traen la hora firmada: cada firma vale una vez (se recuerdan las que aún caben en la ventana)
  const marca = op.t + op.ts + (op.u || ''), vistas = ((await store.get('tts')) || []).filter((v) => v.ts * 1000 > now - TURN_SKEW_S * 1000 - 5000);
  if (vistas.some((v) => v.m === marca)) return { ok: false, why: 'repetida' };
  if (vistas.length >= 100) return { ok: false, why: 'tope' };
  vistas.push({ m: marca, ts: op.ts }); await store.put('tts', vistas);
  if (op.t === 'busca') return { ok: creds.some((c) => c.u === op.u), why: 'no está' };
  if (n >= TURN_DAY_MAX || creds.length >= TURN_LIVE_MAX) return { ok: false, why: 'tope' };
  await store.put('td', { dia, n: n + 1 });
  return { ok: true };
}
async function turnDo(env, name, op) {
  const stub = env.WAKE_GUARD.get(env.WAKE_GUARD.idFromName(name));
  return (await stub.fetch('https://guard/', { method: 'POST', body: JSON.stringify(op) })).json();
}
const turnFetch = (env, path, body) => fetch(TURN_API + encodeURIComponent(env.TURN_KEY_ID) + '/credentials/' + path, {
  method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_API_TOKEN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(6000),
});
const TURN_TODOS = 'nexo-turn-v1';
/** Tope en GB: 800 si no se pone; 0 o NaN = cortado. */
const turnGb = (env) => env.TURN_MAX_GB !== undefined ? Math.min(Number(env.TURN_MAX_GB), TURN_GB_TOP) : TURN_GB_TOP;
async function turnAnula(env, u) {
  try { const r = await turnFetch(env, encodeURIComponent(u) + '/revoke'); return r.ok || r.status === 404; } catch (e) { return false; }
}
/** ¿El consumo real llegó al tope? Sin secreto de lectura, o sin haber podido leer nunca, false (manda el tope estimado). */
async function turnLleno(env) {
  if (!env.TURN_USAGE_TOKEN || !env.TURN_ACCOUNT_ID) return false;
  let v = await turnDo(env, TURN_TODOS, { t: 'real' });
  if (!(Date.now() - v.at < 60000)) {
    try {
      const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_USAGE_TOKEN, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          query: 'query ($cuenta: string!, $desde: Date!, $hasta: Date!) { viewer { accounts(filter: { accountTag: $cuenta }) { callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $desde, date_leq: $hasta }) { sum { egressBytes } } } } }',
          variables: { cuenta: env.TURN_ACCOUNT_ID, desde: diaDe(Date.now() - 31 * 86400000), hasta: diaDe(Date.now()) },
        }),
      });
      const d = await r.json(), g = d.data.viewer.accounts[0].callsTurnUsageAdaptiveGroups, gb = g.length ? g[0].sum.egressBytes / 1e9 : 0;
      if (!(d.errors && d.errors.length) && Number.isFinite(gb)) v = await turnDo(env, TURN_TODOS, { t: 'real', gb });
      else throw new Error('respuesta sin consumo');
    } catch (e) { console.warn('[TURN] No se pudo leer el consumo real; manda el tope estimado'); }
  }
  return v.gb >= turnGb(env);
}
/** Cada 5 min: con el tope alcanzado (o TURN_MAX_GB = 0) anula las credenciales vivas; la que falle se reintenta a la siguiente. */
async function turnReloj(env) {
  if (!env || !env.TURN_KEY_ID || !env.TURN_API_TOKEN || !env.WAKE_GUARD) return;
  if (turnGb(env) > 0 && !(await turnLleno(env))) return;
  const { us } = await turnDo(env, TURN_TODOS, { t: 'vivas' });
  for (const u of us) if (await turnAnula(env, u)) await turnDo(env, TURN_TODOS, { t: 'vivas', quita: u });
}
async function turnCreds(env) {
  try {
    const r = await turnFetch(env, 'generate-ice-servers', { ttl: TURN_TTL_S }); if (!r.ok) return null;
    const d = await r.json(), list = Array.isArray(d.iceServers) ? d.iceServers : [d.iceServers];
    // el puerto 53 lo bloquean los navegadores y solo retrasa la conexión
    const ice = list.filter(Boolean).map((x) => Object.assign({}, x, { urls: [].concat(x.urls || []).filter((u) => !/:53(\?|$)/.test(u)) })).filter((x) => x.urls.length);
    const c = ice.find((x) => x.username && x.credential);
    return c ? { ice, u: String(c.username) } : null;
  } catch (e) { return null; }
}
async function turnReply(env, body) {
  if (!env || !env.TURN_KEY_ID || !env.TURN_API_TOKEN || !env.WAKE_GUARD || !(turnGb(env) > 0)) return reply({ error: 'sin servidor de paso' }, { status: 503 });
  const fin = body.turnEnd !== undefined, ts = Number(body.ts), u = String(body.u || '');
  const tok = await unsealToken(env, String((fin ? body.turnEnd : body.turn) || ''));
  const k = tok && validToken(tok) ? await phoneKey(env, tok) : null;
  const msg = fin ? 'nexo-turn-e1|' + ts + '|' + u : 'nexo-turn-t1|' + ts;
  if (!k || !Number.isInteger(ts) || u.length > 512 || !sameStr(String(body.m || ''), await macOf(k, msg))) return reply({ error: 'petición no válida' }, { status: 403 });
  const ahora = Math.floor(Date.now() / 1000);
  if (Math.abs(ts - ahora) > TURN_SKEW_S) return reply({ error: 'hora', ahora }, { status: 403 }); // reloj del teléfono mal: la app corrige con «ahora»
  const mio = await tokHash(tok), todos = TURN_TODOS;
  const g = await turnDo(env, mio, { t: fin ? 'busca' : 'pide', ts, u });
  if (!g.ok) return g.why === 'repetida' ? reply({ error: 'repetida', ahora }, { status: 403 }) : g.why === 'no está' ? reply({ error: 'no está' }, { status: 404 }) : reply({ error: 'tope del teléfono' }, { status: 429 });
  if (fin) {
    if (!(await turnAnula(env, u))) return reply({ error: 'no se pudo anular' }, { status: 502 });
    await turnDo(env, todos, { t: 'vivas', quita: u });
    const f = await turnDo(env, mio, { t: 'fin', u });
    if (f.ok) await turnDo(env, todos, { t: 'devuelve', s: f.s, dia: f.dia });
    return reply({ ok: true });
  }
  const q = (await turnLleno(env)) ? { ok: false } : await turnDo(env, todos, { t: 'reserva', s: TURN_TTL_S, max: turnGb(env) / TURN_GB_H * 3600 });
  if (!q.ok) { await turnDo(env, mio, { t: 'deshace' }); return reply({ error: 'tope de todos' }, { status: 429 }); }
  const c = await turnCreds(env);
  if (!c) { await turnDo(env, todos, { t: 'devuelve', s: TURN_TTL_S, dia: q.dia }); await turnDo(env, mio, { t: 'deshace' }); return reply({ error: 'servidor de paso no disponible' }, { status: 502 }); }
  await turnDo(env, todos, { t: 'vivas', pon: c.u });
  await turnDo(env, mio, { t: 'anota', u: c.u, dia: q.dia });
  return reply({ ok: true, iceServers: c.ice, ttl: TURN_TTL_S }, { headers: { 'Cache-Control': 'no-store' } });
}

// F-104 (dueño 26-12): LA SEÑAL.
//   { fecha: <resumen de la huella de la cuenta y un número al azar, 64 hex: aquí no se sabe de quién es> } → { ok, d, f, p }: sello de fecha. d = el día de hoy, o 'antes' hasta SENAL_ANTES_HASTA (las cuentas
//   que ya existían no son nuevas; sin esa fecha, 503); f = firma del servicio sobre 'nexo-fecha-1|resumen|d'; p = su clave pública.
//   { senal: { k, q, f, n }, g } → señalar. k = clave de la cuenta señalada; q = clave de la pareja, que sale de la de quien recibió su solicitud sin
//   decir cuál es; f = firma de k sobre 'nexo-vale-2|k|q' (la dio ella misma en su solicitud: sin haber recibido una no se puede); g = firma de q
//   sobre 'nexo-senal-pon|k|q|n': solo quien la recibió, no quien copie el vale ni quien lo dio. Cada pareja cuenta una sola vez. n = número de
//   la vez, que sube al volver a señalar: así una petición ya usada no vale otra vez.
//   { quita: { k, q, n }, g } → quitarla: g = firma de q sobre 'nexo-senal-quita|k|q|n'. Contestan lo mismo hubiera o no: no sirven para averiguar nada.
//   { mira: <2 primeras letras de la huella> } → { ok, l, p }: las cuentas de ese grupo con SENAL_MIN personas o más (letras 3 a 26 de su huella).
// Se guarda, hasta que se quite: huella de la señalada, resumen de la clave de cada pareja y n. Quitada, queda solo ese resumen con n, sin la
// cuenta a la que era. Ni quién señala ni la IP. Del sello de fecha no se guarda
// nada. La clave de firma sale de la del servicio: no hay que poner otro secreto.
// AL PEGAR ESTE ARCHIVO: poner aquí la fecha de ese día + 14 días ('2027-01-15'). Hasta ella los sellos dicen «de antes»; ya no se cambia. Vacía: no da sellos.
const SENAL_ANTES_HASTA = '2027-01-09';
const SENAL_IP_MAX = 100, HUELLA_RE = /^[0-9a-f]{64}$/, SENAL_N_MAX = 1e8;
const SENAL_MIN = 3, SENAL_MIRA_MS = 5 * 60000, SENAL_LISTA_MAX = 5000, CLAVE_RE = /^[A-Za-z0-9+/]{87}=$/, FIRMA_RE = /^[A-Za-z0-9+/]{86}==$/;
const senalMirado = new Map(); // grupo → { t, l }: preguntas seguidas no gastan objeto
let senalFirma = null; // { de, priv, p }
const b64De = (u) => btoa(String.fromCharCode(...u));
async function senalClave(env) {
  const de = await claveServicio(env); if (!de) return null;
  if (senalFirma && senalFirma.de === de) return senalFirma;
  const alg = { name: 'ECDSA', namedCurve: 'P-256' }, cab = Uint8Array.from('3041020100301306072a8648ce3d020106082a8648ce3d030107042730250201010420'.match(/../g), (x) => parseInt(x, 16));
  for (let i = 0; i < 9; i++) { // un número fuera del rango de la curva (1 de 4.000 millones) no entra: el siguiente
    try {
      const pk8 = new Uint8Array(cab.length + 32); pk8.set(cab); pk8.set(await hmacRaw(bytesFromB64(de), 'nexo-senal-firma1|' + i), cab.length);
      const priv = await crypto.subtle.importKey('pkcs8', pk8, alg, true, ['sign']), j = await crypto.subtle.exportKey('jwk', priv);
      senalFirma = { de, priv, p: b64De([4, ...bytesFromB64(j.x), ...bytesFromB64(j.y)]) };
      return senalFirma;
    } catch (e) {}
  }
  return null;
}
async function senalDo(env, name, op) {
  return (await env.WAKE_GUARD.get(env.WAKE_GUARD.idFromName(name)).fetch('https://guard/', { method: 'POST', body: JSON.stringify(op) })).json();
}
export async function senalOp(st, op) {
  if (op.sn === 'mira') return { ok: true, l: [...(await st.list({ prefix: 'a:', limit: SENAL_LISTA_MAX })).keys()].map((k) => k.slice(4, 28)) };
  const kv = 'v:' + op.h + ':' + op.q, kn = 'n:' + op.h, ka = 'a:' + op.h, kx = 'x:' + op.q, hay = (await st.get(kv)) || 0, ido = (await st.get(kx)) || 0, pon = op.sn === 'pon';
  if (pon ? hay || op.n <= ido : op.n < hay) return { ok: true };
  if (!pon && op.n > ido) await st.put(kx, op.n);
  if (!pon && !hay) return { ok: true };
  const n = Math.max(0, ((await st.get(kn)) || 0) + (pon ? 1 : -1));
  if (pon) await st.put(kv, op.n); else await st.delete(kv);
  if (n) await st.put(kn, n); else await st.delete(kn);
  if (pon && n === SENAL_MIN) { await st.put(ka, 1); return { ok: true, cambia: true }; }
  if (!pon && n === SENAL_MIN - 1) { await st.delete(ka); return { ok: true, cambia: true }; }
  return { ok: true };
}
const senalHex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc(s)))].map((b) => (b + 256).toString(16).slice(1)).join('');
const senalGrupo = (g) => 'nexo-senal-g|' + g;
async function senalFirmo(clave, firma, texto) {
  try { return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', bytesFromB64(clave), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), bytesFromB64(firma), enc(texto)); } catch (e) { return false; }
}
async function senalCambia(env, body) {
  const pon = body.senal !== undefined, v = (pon ? body.senal : body.quita) || {}, es = (re, x) => typeof x === 'string' && re.test(x);
  if (!es(CLAVE_RE, v.k) || !es(CLAVE_RE, v.q) || !es(FIRMA_RE, body.g) || (pon && !es(FIRMA_RE, v.f)) || !(Number.isInteger(v.n) && v.n > 0 && v.n < SENAL_N_MAX)) return reply({ error: 'petición no válida' }, { status: 400 });
  const kq = v.k + '|' + v.q;
  if (!(await senalFirmo(v.q, body.g, (pon ? 'nexo-senal-pon|' : 'nexo-senal-quita|') + kq + '|' + v.n)) || (pon && !(await senalFirmo(v.k, v.f, 'nexo-vale-2|' + kq)))) return reply({ error: 'vale no válido' }, { status: 403 });
  const h = await senalHex('nexo-huella-1|' + v.k), g = h.slice(0, 2);
  const r = await senalDo(env, senalGrupo(g), { sn: pon ? 'pon' : 'quita', h, q: await senalHex(v.q), n: v.n });
  if (r.cambia) senalMirado.delete(g); // solo si cambió la lista: si no, cualquiera obligaría a releerla sin parar
  return r.ok ? reply({ ok: true }) : reply({ error: 'interno' }, { status: 500 });
}
async function senalReply(env, body, ip) {
  if (!env || !env.WAKE_GUARD) return reply({ error: 'sin señal' }, { status: 503 });
  if (rateLimitedMem('ip:' + ip, SENAL_IP_MAX)) return reply({ error: 'demasiadas peticiones; espera' }, { status: 429 });
  if (body.senal !== undefined || body.quita !== undefined) return await senalCambia(env, body);
  const now = Date.now(), h = body.fecha;
  if (body.mira !== undefined) {
    const g = body.mira; if (typeof g !== 'string' || !/^[0-9a-f]{2}$/.test(g)) return reply({ error: 'petición no válida' }, { status: 400 });
    const c = await senalClave(env); if (!c) return reply({ error: 'sin señal' }, { status: 503 });
    let v = senalMirado.get(g);
    if (!v || !(now - v.t < SENAL_MIRA_MS && now >= v.t)) { v = { t: now, l: (await senalDo(env, senalGrupo(g), { sn: 'mira' })).l }; if (!Array.isArray(v.l)) return reply({ error: 'interno' }, { status: 500 }); senalMirado.set(g, v); }
    return reply({ ok: true, l: v.l, p: c.p }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (typeof h !== 'string' || !HUELLA_RE.test(h)) return reply({ error: 'petición no válida' }, { status: 400 });
  const c = await senalClave(env); if (!c) return reply({ error: 'sin señal' }, { status: 503 });
  const hasta = Date.parse(env.SENAL_ANTES_HASTA !== undefined ? env.SENAL_ANTES_HASTA : SENAL_ANTES_HASTA);
  if (!hasta) return reply({ error: 'sin señal' }, { status: 503 });
  const d = now < hasta ? 'antes' : diaDe(now);
  const f = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, c.priv, enc('nexo-fecha-1|' + h + '|' + d)));
  return reply({ ok: true, d, f: b64De(f), p: c.p }, { headers: { 'Cache-Control': 'no-store' } });
}

// El Durable Object: uno por token (por su huella), con su almacenamiento propio. Declarado en wrangler.toml (se crea al publicar).
export class WakeGuard {
  constructor(state, env) { this.state = state; this.env = env; }
  async alarm() {
    this.vuela = true; try { await sueltaToque(this.state.storage, this.env, Date.now()); } finally { this.vuela = false; }
    const st = this.state.storage; try { await limpiaVencido(st, Date.now()); } catch (e) { await programaLimpieza(st, Date.now()); }
  }
  async fetch(request) {
    let op = {}; try { op = await request.json(); } catch (e) {}
    const st = this.state.storage;
    if (op.sn) return Response.json(await senalOp(st, op));
    if (op.stats || op.statsGet) return Response.json(await statsOp({ get: (k) => st.get(k), put: (k, v) => st.put(k, v) }, op));
    if (op.t) {
      const t = await turnOp({ get: (k) => st.get(k), put: (k, v) => st.put(k, v) }, op);
      if (op.t === 'pide' || op.t === 'anota') await programaLimpieza(st, Date.now()); // solo el objeto del teléfono; el de todos, no
      return Response.json(t);
    }
    const r = await guardOp({ get: (k) => st.get(k), put: (k, v) => st.put(k, v), delete: (k) => st.delete(k) }, op);
    if (op.tok && (r.ok || r.why === 'tope')) r.guarda = await guardaToque(st, this.env, op.tok, Date.now(), !r.ok, this.vuela);
    if (!r.guarda) await programaLimpieza(st, Date.now(), r.ok && !op.op); // con guardado ya hay alarma
    return Response.json(r);
  }
}

function b64urlFromBytes(bytes) {
  let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlFromString(s) { return b64urlFromBytes(new TextEncoder().encode(s)); }

function pemToPkcs8(pem) {
  const body = String(pem).replace(/-----BEGIN PRIVATE KEY-----/, '').replace(/-----END PRIVATE KEY-----/, '').replace(/\s+/g, '');
  const raw = atob(body); const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return buf.buffer;
}

export function loadServiceAccount(env) {
  const txt = env && env.SA_B64;
  if (!txt) throw new Error('falta el secreto SA_B64');
  try { return JSON.parse(txt); } catch (e) { return JSON.parse(atob(String(txt).replace(/\s+/g, ''))); } // JSON crudo o base64
}

// Arma y FIRMA el JWT (RS256) del OAuth de Google. Pura (sin red): probada en test_sign.mjs.
export async function buildSignedJwt(sa, now) {
  now = now || Math.floor(Date.now() / 1000);
  const header = b64urlFromString(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64urlFromString(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const signingInput = header + '.' + claim;
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput)));
  return signingInput + '.' + b64urlFromBytes(sig);
}

// F-161: la llave de Google vale una hora; se guarda en memoria (nunca en disco ni en el registro) hasta 5 min antes de caducar.
const LLAVE_MARGEN_MS = 5 * 60000; let llave = null; // { sa: de qué cuenta es, tok, hasta }
async function getAccessToken(sa) {
  const de = sa.client_email + '|' + sa.private_key;
  if (llave && llave.sa === de && Date.now() < llave.hasta) return llave.tok;
  const jwt = await buildSignedJwt(sa);
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + encodeURIComponent(jwt),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error('oauth sin access_token: ' + JSON.stringify(data));
  const hasta = Date.now() + Math.min(Number(data.expires_in) || 0, 3600) * 1000 - LLAVE_MARGEN_MS;
  llave = hasta > Date.now() ? { sa: de, tok: data.access_token, hasta } : null;
  return data.access_token;
}

// 3248 (dueño 19-11, diagnóstico del S24: «toque a …: no salió (Failed to fetch)» en TODOS los toques): la app llama a este servicio
// desde el WebView, que antes de un POST con JSON manda una pregunta previa (OPTIONS). Este servicio la contestaba 405 y sin permisos
// CORS → el WebView bloqueaba el toque (nunca llegaba a Google). Ahora contesta la pregunta previa y manda CORS en todas las respuestas.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
function reply(body, init) { init = init || {}; init.headers = Object.assign({}, CORS, init.headers || {}); return Response.json(body, init); }

async function fcmSend(env, message) {
  const sa = loadServiceAccount(env);
  const manda = (token) => fetch(FCM_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
  const token = await getAccessToken(sa);
  let r = await manda(token);
  if (r.status === 401) { if (llave && llave.tok === token) llave = null; r = await manda(await getAccessToken(sa)); } // llave anulada: una nueva, una sola vez
  if (r.ok) { const d = await r.json(); return reply({ ok: true, id: d.name || '' }); }
  const errTxt = await r.text();
  const gone = r.status === 404 || /UNREGISTERED|registration-token-not-registered|NOT_FOUND|invalid-argument/i.test(errTxt);
  return reply({ error: 'fcm', status: r.status, gone: gone }, { status: gone ? 404 : 502 });
}
const validToken = (t) => typeof t === 'string' && t.length >= 20 && t.length <= 4096 && !t.startsWith(SEAL_PREFIX) && !t.startsWith(TICKET_PREFIX);

export default {
  async scheduled(event, env, ctx) { await turnReloj(env); },
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'POST') return reply({ error: 'usa POST' }, { status: 405 });
    let body = {};
    try { body = (await request.json()) || {}; } catch (e) {}
    // S11 CAMBIOS (revisora 05:05): se cuenta solo lo que pasó la validación y la guarda de frecuencia (si no, cualquiera inflaría las
    // cuentas que deciden ONLY_TICKETS), y sin esperar: ctx.waitUntil no retrasa el toque. {stats:1} va sin autenticación a propósito:
    // solo da cuentas por tipo y día, sin tokens ni ids.
    const anota = (tipo) => anotaToque(env, ctx, tipo);
    try {
      // 14A: pedir el sello → va SOLO al teléfono dueño del token (nunca en la respuesta). SEG-1: con su llave de boletos (k).
      if (body.stats !== undefined) return reply(await cuenta(env, { statsGet: 1 }));
      if (body.fecha !== undefined || body.mira !== undefined || body.senal !== undefined || body.quita !== undefined) return await senalReply(env, body, request.headers.get('CF-Connecting-IP') || '');
      if (body.turn !== undefined || body.turnEnd !== undefined) {
        const p = turnReply(env, body);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p.catch(() => {})); // si el teléfono corta, la cuenta se termina igual
        return await p;
      }
      if (body.seal !== undefined) {
        const tok = String(body.seal || '').trim();
        if (!validToken(tok)) return reply({ error: 'falta "seal" (token FCM)' }, { status: 400 });
        if (!(await guard(env, tok, { kind: 'seal' })).ok) return reply({ error: 'demasiadas peticiones de sello; espera' }, { status: 429 });
        anota('seal');
        const s = await sealToken(env, tok);
        if (!s) return reply({ error: 'sello no disponible' }, { status: 503 });
        const k = await phoneKey(env, tok);
        return await fcmSend(env, { token: tok, data: { t: 'seal', s, k }, android: { priority: 'normal', ttl: '86400s', collapse_key: 'nexo_seal' } });
      }
      // SEG-1: retirar los boletos de un contacto borrado (lo pide el dueño del teléfono: solo él tiene k)
      if (body.revoke !== undefined) {
        const tok = await unsealToken(env, String(body.revoke || ''));
        const cid = String(body.cid || ''), ep = Number(body.ep);
        if (!tok || !validToken(tok) || !CID_RE.test(cid) || !epOk(ep) || ep < 1) return reply({ error: 'retiro no válido' }, { status: 400 });
        const k = await phoneKey(env, tok);
        if (!k || !sameStr(String(body.m || ''), await revokeMac(k, cid, ep))) return reply({ error: 'retiro no válido' }, { status: 403 });
        await guard(env, tok, { op: 'revoke', cid, ep });
        anota('revoke');
        return reply({ ok: true });
      }
      if (body.busca !== undefined) {
        const h = body.busca; if (typeof h !== 'string' || !BUSCA_RE.test(h)) return reply({ error: 'petición no válida' }, { status: 400 });
        if (rateLimitedMem('busca-ip:' + (request.headers.get('CF-Connecting-IP') || ''), BUSCA_IP_MAX) || !(await guard(env, 'busca:' + h, { kind: 'busca' })).ok) return reply({ error: 'demasiadas peticiones; espera' }, { status: 429 });
        // 3 días, lo que vive la pregunta: el teléfono apagado o sin red despierta al volver, y uno solo por muchos que lo buscaran
        const f = await fcmSend(env, { topic: 'nxb-' + h, data: { t: 'wake', b: '1' }, android: { priority: 'high', ttl: BUSCA_TTL_S + 's', collapse_key: 'nexo_busca' } });
        return f.ok ? reply({ ok: true }) : reply({ error: 'fcm' }, { status: 502 });
      }
      if (body.borra !== undefined) {
        const tok = await unsealToken(env, String(body.borra || '')), ts = Number(body.ts), k = tok && validToken(tok) ? await phoneKey(env, tok) : null;
        if (!k || !Number.isInteger(ts) || !sameStr(String(body.m || ''), await macOf(k, 'nexo-wake-b1|' + ts))) return reply({ error: 'petición no válida' }, { status: 403 });
        const ahora = Math.floor(Date.now() / 1000);
        if (Math.abs(ts - ahora) > TURN_SKEW_S) return reply({ error: 'hora', ahora }, { status: 403 });
        const r = await guard(env, tok, { op: 'borra' });
        return r.ok ? reply({ ok: true, borrado: true }) : reply({ error: 'interno' }, { status: 500 });
      }
      let to = String(body.to || '').trim(), tk = null;
      const tipo = to.startsWith(TICKET_PREFIX) ? 's2' : to.startsWith(SEAL_PREFIX) ? 's1' : 'crudo';
      if (to.startsWith(TICKET_PREFIX)) {
        tk = await openTicket(env, to);
        if (!tk || !validToken(tk.tok)) return reply({ error: 'boleto no válido' }, { status: 403 });
        to = tk.tok;
      } else if (env && env.ONLY_TICKETS === '1') {
        return reply({ error: 'toque sin boleto' }, { status: 403 });
      } else if (to.startsWith(SEAL_PREFIX)) {
        const opened = await unsealToken(env, to);
        if (!opened || !validToken(opened)) return reply({ error: 'sello no válido' }, { status: 403 });
        to = opened;
      } else if (env && env.ONLY_SEALED === '1') {
        return reply({ error: 'toque sin sello' }, { status: 403 });
      }
      if (!validToken(to)) return reply({ error: 'falta "to" (token FCM)' }, { status: 400 });
      const g = await guard(env, to, tk ? { kind: 'wake', cid: tk.cid, ep: tk.ep, tok: to } : { kind: 'wake', tok: to });
      if (!g.ok && g.why === 'retirado') return reply({ error: 'boleto retirado' }, { status: 403 });
      if (!g.ok) return reply({ error: 'demasiados toques para ese token; espera' }, { status: 429 });
      anota(tipo);
      // Solo datos, alta prioridad, sin nada del mensaje. El guardado (3246: teléfono apagado o sin red) lo manda luego la alarma; si no se
      // pudo preparar, sale ya: dos toques antes que ninguno.
      if (g.guarda) return await tocaYa(env, to, g.n);
      const [ya, luego] = await Promise.all([tocaYa(env, to, g.n), tocaGuardado(env, to, g.n)].map((p) => p.catch(() => null)));
      return (ya && ya.ok ? ya : luego && luego.ok ? luego : ya || luego) || reply({ error: 'interno' }, { status: 500 });
    } catch (e) {
      // T-P1: sin detalles internos hacia fuera
      return reply({ error: 'interno' }, { status: 500 });
    }
  },
};
