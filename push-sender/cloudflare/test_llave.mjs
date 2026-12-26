// F-161 (24-12): el servicio de toques no pide a Google una llave nueva en cada toque ni escribe la cuenta en cada toque. Sin red: todo simulado.
//  L1 la llave se reutiliza        L2 caducada, se pide otra        L3 Google la rechaza (401): una nueva y el toque sale
//  L4 la rechaza siempre: un solo reintento, sin vueltas            L5 sin fecha de caducidad no se guarda      L6 otra cuenta, otra llave
//  C1 la cuenta de boletos (s2) va junta y es exacta                C2 crudo y s1 (deciden ONLY_TICKETS) se escriben en el acto
//  C3 si la escritura falla, lo contado no se pierde
// Uso: node test_llave.mjs
import worker, { makeTicket, WakeGuard } from './worker.js';
const cuentaDe = async (mail) => {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const b = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64');
  return JSON.stringify({ client_email: mail, private_key: '-----BEGIN PRIVATE KEY-----\n' + b.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n' });
};
let oauth = 0, fcm = 0, sent = [], malas = new Set(), todasMalas = false, conFecha = true;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('oauth2')) { oauth++; const d = { access_token: 'at' + oauth }; if (conFecha) d.expires_in = 3600; return new Response(JSON.stringify(d), { status: 200 }); }
  fcm++; const t = init.headers.Authorization.slice(7);
  if (todasMalas || malas.has(t)) return new Response('{"error":{"status":"UNAUTHENTICATED"}}', { status: 401 });
  sent.push(JSON.parse(init.body).message); return new Response('{"name":"projects/x/messages/1"}', { status: 200 });
};
let fallaCuenta = false, escrituras = 0;
const objs = new Map(), WAKE_GUARD = { idFromName: (n) => n, get: (id) => {
  if (!objs.has(id)) { const m = new Map(); objs.set(id, new WakeGuard({ storage: { setAlarm: async () => {}, delete: async (k) => m.delete(k), get: async (k) => m.get(k), put: async (k, v) => { if (id === 'nexo-stats-v1') escrituras++; m.set(k, v); } } }, env)); }
  return { fetch: async (u, init) => { if (fallaCuenta && id === 'nexo-stats-v1' && JSON.parse(init.body).stats) throw new Error('sin cupo'); return objs.get(id).fetch(new Request(u, init)); } };
} };
const env = { SA_B64: await cuentaDe('a@prueba'), WAKE_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'), WAKE_GUARD };
let espera = []; const ctx = { waitUntil: (p) => espera.push(p) }, acaba = async () => { const e = espera; espera = []; await Promise.all(e); };
const post = async (body, e) => { const r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), e || env, ctx); return r.status; };
const cuentas = async () => { const r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: '{"stats":1}' }), env, ctx); return Object.values((await r.json()).dias)[0] || {}; };
let n = 0; const tel = () => 'fcm-llave-' + String(++n).padStart(5, '0') + 'x'.repeat(140);
const r = {}, ahora = Date.now;
// llave
await post({ to: tel() }); const o1 = oauth; for (let i = 0; i < 20; i++) await post({ to: tel() });
r.L1_se_reutiliza = o1 === 1 && oauth === 1 && sent.length === 21;
Date.now = () => ahora() + 58 * 60000; await post({ to: tel() }); r.L2_caducada_otra = oauth === 2; Date.now = ahora;
malas.add('at2'); malas.add('at1'); const o3 = oauth, s3 = sent.length; const st3 = await post({ to: tel() });
r.L3_rechazada_otra = st3 === 200 && oauth === o3 + 1 && sent.length === s3 + 1;
todasMalas = true; const o4 = oauth, f4 = fcm, st4 = await post({ to: tel() }); r.L4_sin_vueltas = st4 === 502 && oauth === o4 + 1 && fcm === f4 + 2; todasMalas = false;
const envB = { ...env, SA_B64: await cuentaDe('b@prueba') }, o6 = oauth; await post({ to: tel() }); const o6a = oauth; await post({ to: tel() }, envB); r.L6_otra_cuenta = oauth === o6a + 1 && o6a - o6 <= 1;
conFecha = false; const envC = { ...env, SA_B64: await cuentaDe('c@prueba') }, o5 = oauth; await post({ to: tel() }, envC); await post({ to: tel() }, envC); r.L5_sin_fecha_no_se_guarda = oauth === o5 + 2; conFecha = true;
await acaba();
// cuenta
const nowS = Math.floor(Date.now() / 1000), boleto = async () => { await post({ seal: tel() }); const d = sent.pop().data; return makeTicket(d.s, d.k, '0123456789abcdef', 0, nowS + 86400); };
const tk = []; let s1 = ''; for (let i = 0; i < 60; i++) tk.push(await boleto()); await post({ seal: tel() }); s1 = sent.pop().data.s; await acaba();
const c0 = await cuentas(), e0 = escrituras; for (const t of tk.slice(0, 50)) await post({ to: t }); await acaba(); const c1 = await cuentas();
r.C1_info = { escrituras: escrituras - e0, contados: (c1.s2 || 0) - (c0.s2 || 0) }; r.C1_junta_y_exacta = r.C1_info.escrituras <= 2 && r.C1_info.contados === 50;
await post({ to: tel() }); await post({ to: s1 }); await new Promise((x) => setTimeout(x, 50)); const c2 = await cuentas();
r.C2_en_el_acto = c2.crudo === (c1.crudo || 0) + 1 && c2.s1 === (c1.s1 || 0) + 1;
fallaCuenta = true; for (const t of tk.slice(50, 55)) await post({ to: t }); await acaba(); fallaCuenta = false;
for (const t of tk.slice(55)) await post({ to: t }); await acaba(); r.C3_no_se_pierde = (await cuentas()).s2 === c1.s2 + 10;
const ok = Object.entries(r).every(([k, v]) => /_info$/.test(k) || v === true);
r.resultado = ok ? 'OK' : 'FALLO'; console.log('TEST_LLAVE ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
