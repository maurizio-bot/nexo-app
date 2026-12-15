// S11 (14A, diseño 16 E3): contadores de toques por tipo y día (statsOp). Sin red: almacén en memoria. Uso: node test_stats.mjs
import worker, { statsOp, STAT_TIPOS } from './worker.js';

const m = new Map();
const store = { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } };
const DIA = 86400000, T0 = Date.UTC(2026, 11, 15, 12, 0, 0);
const r = {};

r.tipos = JSON.stringify(STAT_TIPOS) === JSON.stringify(['crudo', 's1', 's2', 'seal', 'revoke']);
// 1) cada tipo suma 1 por llamada, por día
for (const t of STAT_TIPOS) { const x = await statsOp(store, { stats: t }, T0); if (!x.ok) r.tipos = false; }
await statsOp(store, { stats: 'crudo' }, T0); await statsOp(store, { stats: 'crudo' }, T0);
const hoy = (await statsOp(store, { statsGet: 1 }, T0)).dias['2026-12-15'];
r.cuenta_por_tipo = !!hoy && hoy.crudo === 3 && hoy.s1 === 1 && hoy.s2 === 1 && hoy.seal === 1 && hoy.revoke === 1;
// 2) otro día va aparte
await statsOp(store, { stats: 's2' }, T0 - DIA);
const g = (await statsOp(store, { statsGet: 1 }, T0)).dias;
r.dias_separados = g['2026-12-14'].s2 === 1 && !g['2026-12-14'].crudo && g['2026-12-15'].s2 === 1;
// 3) tipo desconocido: ok:false y no cuenta nada
const antes = JSON.stringify([...m.entries()]);
const bad = await statsOp(store, { stats: 'otro' }, T0), bad2 = await statsOp(store, {}, T0);
r.desconocido_no_cuenta = bad.ok === false && bad2.ok === false && JSON.stringify([...m.entries()]) === antes;
// 4) statsGet devuelve solo los últimos 14 días
await statsOp(store, { stats: 's1' }, T0 - 13 * DIA); await statsOp(store, { stats: 's1' }, T0 - 14 * DIA); await statsOp(store, { stats: 's1' }, T0 - 30 * DIA);
const ds = Object.keys((await statsOp(store, { statsGet: 1 }, T0)).dias);
r.solo_14_dias = ds.includes('2026-12-02') && !ds.includes('2026-12-01') && !ds.includes('2026-11-15') && ds.every((d) => d >= '2026-12-02');

// 5) S11 CAMBIOS (revisora 05:05): por el worker, lo que no pasa la validación NO cuenta; lo válido cuenta por ctx.waitUntil
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
const env = { SA_B64: JSON.stringify({ client_email: 'x@nexo-7994a.iam.gserviceaccount.com', private_key: pem }), WAKE_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64') };
globalThis.fetch = async (url) => String(url).includes('oauth2') ? new Response(JSON.stringify({ access_token: 'at' }), { status: 200 }) : new Response(JSON.stringify({ name: 'projects/x/messages/1' }), { status: 200 });
const espera = [], ctx = { waitUntil: (p) => espera.push(p) };
const post = async (body) => { const x = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env, ctx); return x.status; };
const hoyW = async () => { await Promise.all(espera); const d = new Date().toISOString().slice(0, 10); return ((await (await worker.fetch(new Request('https://w.test/', { method: 'POST', body: '{"stats":1}' }), env, ctx)).json()).dias || {})[d] || {}; };
const h0 = await hoyW();
const malos = [await post({ seal: 'corto' }), await post({ to: 's1.' + 'A'.repeat(80) }), await post({ to: 'corto' }), await post({ revoke: 'x' })];
const h1 = await hoyW();
r.invalido_no_cuenta = malos.every((s) => s >= 400) && JSON.stringify(h0) === JSON.stringify(h1);
const n0 = espera.length, okW = await post({ to: 'fcm-token-de-prueba-' + 'x'.repeat(140) });
const h2 = await hoyW();
r.valido_cuenta_con_waitUntil = okW === 200 && espera.length === n0 + 1 && (h2.crudo || 0) === (h1.crudo || 0) + 1;

const ok = Object.values(r).every((v) => v === true);
console.log('TEST_STATS ' + JSON.stringify(r) + ' → ' + (ok ? 'OK' : 'FAIL'));
process.exit(ok ? 0 : 1);
