// F-101 (dueño 23-12): el servicio de toques con muchos teléfonos a la vez (un evento, o el día que se cae otra app). Sin red: Google y FCM simulados.
//  K1  N teléfonos distintos, un toque cada uno, de golpe: todos salen
//  K2  un mismo teléfono al que le escriben 100 a la vez: el tope por teléfono (8 cada 5 min) lo protege, y no quita sitio a los demás
//  K3  una caída corta de Google no se come los toques: lo que contesta el servicio deja que la app repita (no es 200)
// Mide además qué gasta cada toque del plan de Cloudflare: pedidos al Worker, al guardián (Durable Object) y escrituras.
// Uso: node test_carga.mjs [N=2000]
import worker, { makeTicket, WakeGuard } from './worker.js';
const N = Number(process.argv[2] || 2000);
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
const SA_B64 = JSON.stringify({ client_email: 'x@prueba.iam.gserviceaccount.com', private_key: pem });
const WAKE_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
let sent = [], oauth = 0, fcmMal = false; const gasto = { worker: 0, guardian: 0, escrituras: 0, lecturas: 0 };
globalThis.fetch = async (url, init) => {
  if (String(url).includes('oauth2')) { oauth++; return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200 }); }
  if (fcmMal) return new Response('{"error":{"status":"UNAVAILABLE"}}', { status: 503 });
  sent.push(JSON.parse(init.body).message); return new Response('{"name":"projects/x/messages/1"}', { status: 200 });
};
function fakeNs() {
  const objs = new Map();
  return { idFromName: (n) => n, get: (id) => {
    if (!objs.has(id)) { const m = new Map(); objs.set(id, new WakeGuard({ storage: { setAlarm: async () => {}, delete: async (k) => m.delete(k), get: async (k) => { gasto.lecturas++; return m.get(k); }, put: async (k, v) => { gasto.escrituras++; m.set(k, v); } } }, env)); }
    return { fetch: (u, init) => { gasto.guardian++; return objs.get(id).fetch(new Request(u, init)); } };
  } };
}
const env = { SA_B64, WAKE_KEY, WAKE_GUARD: fakeNs() }, espera = [], ctx = { waitUntil: (p) => espera.push(p) };
const post = async (body) => { gasto.worker++; const r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env, ctx); return r.status; };
const nowS = Math.floor(Date.now() / 1000), r = { prueba: 'test_carga', n: N };
const boleto = async (tok, cid) => { await post({ seal: tok }); const d = sent.pop().data; return makeTicket(d.s, d.k, cid, 0, nowS + 30 * 86400); };
const tk = []; for (let i = 0; i < N; i++) tk.push(await boleto('fcm-carga-' + String(i).padStart(6, '0') + 'x'.repeat(140), '0123456789abcdef'));
await Promise.all(espera); Object.keys(gasto).forEach((k) => { gasto[k] = 0; }); sent = []; oauth = 0;
// K1
const c0 = process.cpuUsage(), t0 = Date.now(), st = await Promise.all(tk.map((t) => post({ to: t }))); await Promise.all(espera); const c = process.cpuUsage(c0);
r.K1_todos_salen = st.every((x) => x === 200) && sent.length === N;
r.cpu_ms_por_toque = Math.round((c.user + c.system) / 10 / N) / 100; r.pared_s = (Date.now() - t0) / 1000; r.pedidos_a_google_por_permiso = oauth;
r.gasto_por_toque = Object.fromEntries(Object.entries(gasto).map(([k, v]) => [k, Math.round(v / N * 100) / 100]));
// K2
const uno = 'fcm-carga-uno' + 'x'.repeat(140), cien = []; const tu = await boleto(uno, 'fedcba9876543210'); sent = [];
const s2 = await Promise.all(Array.from({ length: 100 }, () => post({ to: tu }))), otro = await post({ to: await boleto('fcm-carga-otro' + 'x'.repeat(140), '0123456789abcdef') });
r.K2_info = { salen: s2.filter((x) => x === 200).length, frenados: s2.filter((x) => x === 429).length, otro }; r.K2_tope = r.K2_info.salen === 8 && r.K2_info.frenados === 92 && otro === 200;
// K3
const t3 = await boleto('fcm-carga-tres' + 'x'.repeat(140), '0123456789abcdef'); fcmMal = true; r.K3_google_caido = await post({ to: t3 }); fcmMal = false; r.K3_se_puede_repetir = r.K3_google_caido !== 200 && (await post({ to: t3 })) === 200;
r.resultado = r.K1_todos_salen && r.K2_tope && r.K3_se_puede_repetir ? 'OK' : 'FALLO';
console.log('TEST_CARGA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
