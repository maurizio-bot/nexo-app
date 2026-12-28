// F-233: de aquí sale tests/vectores/resp_llaves.json (RespLlavesTest.kt): llaves apartadas por el src/vault/e2e_ratchet.js DE VERDAD y el
// paquete que tiene que hacer el teléfono con ellas. Cada paquete se comprueba aquí: el otro lo abre, en cualquier orden y tras seguir hablando.
// Uso: node tests/vectores/resp_llaves.gen.cjs [--mira]   (necesita tests/sim/.deps; --mira: solo comprueba, no escribe)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { pathToFileURL } = require('url'), nc = require('crypto');
const SRC = path.resolve(__dirname, '../../src/vault'), PQ = require.resolve('@noble/post-quantum/ml-kem.js', { paths: [path.resolve(__dirname, '../sim/.deps'), path.resolve(__dirname, '../..')] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-resp-')), stores = {}; let current = null, sinDisco = false;
globalThis.window = { crypto: globalThis.crypto, dispatchEvent: () => true, Capacitor: { Plugins: { get NexoBLE() {
  const st = stores[current];
  return { loadFromFile: async ({ filename }) => (filename in st ? { exists: true, content: st[filename] } : { exists: false }), saveToFile: async ({ filename, content }) => { if (sinDisco) throw new Error('disco'); st[filename] = content; return { success: true }; } };
} } } };
const say = console.log; console.log = () => {};
async function phone(name, nx) {
  stores[name] = {}; const dir = path.join(tmp, name); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'e2e_crypto.mjs'), fs.readFileSync(path.join(SRC, 'e2e_crypto.js')));
  fs.writeFileSync(path.join(dir, 'e2e_ratchet.mjs'), fs.readFileSync(path.join(SRC, 'e2e_ratchet.js'), 'utf8').replace("'./e2e_crypto.js'", "'./e2e_crypto.mjs'").replace("'@noble/post-quantum/ml-kem.js'", "'" + pathToFileURL(PQ).href + "'"));
  const m = await import(pathToFileURL(path.join(dir, 'e2e_ratchet.mjs')).href), c = await import(pathToFileURL(path.join(dir, 'e2e_crypto.mjs')).href);
  const p = { nx, run: async (fn) => { current = name; try { return await fn(m, c); } finally { current = null; } } };
  await p.run((m) => m.ratchetInit()); p.ik = await p.run((m, c) => c.e2eMyPublicKey()); p.bundle = await p.run((m) => m.ratchetMyBundle()); return p;
}
const ad = (f, t, id) => f.nx + '|' + t.nx + '|' + id;
const enc = (f, t, x, id) => f.run((m) => m.ratchetEncryptText(t.nx, t.ik, x, ad(f, t, id)));
const dec = (t, f, p, id) => t.run((m) => m.ratchetDecryptText(f.nx, p, ad(f, t, id))).then((r) => r.text);
// Lo mismo que _seal y ratchetPad, escrito aparte: si el formato de la app cambia, el otro deja de abrirlo y esto falla
function sella(e, sad, outer, texto) {
  const o = Buffer.from(nc.hkdfSync('sha256', Buffer.from(e.k, 'base64'), Buffer.alloc(32), 'NEXO-MK-v2', 44)), b = Buffer.from(texto), n = b.length + 1; let l = Math.ceil(n / 160) * 160;
  if (n > 4096) { const x = Math.floor(Math.log2(n)), m = Math.pow(2, x - Math.floor(Math.log2(x)) - 1) - 1; l = (n + m) & ~m; }
  const pt = Buffer.alloc(l); b.copy(pt); pt[b.length] = 0x80; const c = nc.createCipheriv('aes-256-gcm', o.subarray(0, 32), o.subarray(32)); c.setAAD(Buffer.from('NEXO2|' + sad + '|' + e.h + '|' + outer));
  return 'E2:' + e.h + ':' + Buffer.concat([c.update(pt), c.final(), c.getAuthTag()]).toString('base64');
}
(async () => {
  const A = await phone('A', 'nxaaaaaaaa'), B = await phone('B', 'nxbbbbbbbb');
  await B.run((m) => m.ratchetNotePeerBundle(A.nx, A.bundle)); await A.run((m) => m.ratchetNotePeerBundle(B.nx, B.bundle));
  const aparta = (n) => A.run((m) => m.ratchetReserva([{ nx: B.nx, ik: B.ik, n }]));
  assert.deepStrictEqual(await aparta(2), {}, 'sin sesión no se abre ninguna');
  await dec(B, A, await enc(A, B, 'hola', 'm0'), 'm0'); await dec(A, B, await enc(B, A, 'qué tal', 'r0'), 'r0'); await dec(B, A, await enc(A, B, 'bien', 'm1'), 'm1');
  const r = (await aparta(4))[B.nx], casos = [], T = ['voy', '¿Cenamos? 🍕\n«sí»', 'x'.repeat(159), 'y'.repeat(4500)];
  assert.strictEqual(new Set(r.es.map((e) => e.h)).size, 4); assert.strictEqual(await A.run((m) => m.ratchetSesionDe(B.nx, B.ik)), r.sid); assert.strictEqual(await A.run((m) => m.ratchetSesionDe(B.nx, A.ik)), '');
  // guardado ANTES de entregarlas: lo del disco ya va por delante
  const s = JSON.parse(stores.A['nexo_ratchet.json']).sessions[B.nx][0], n = (h) => Number(h.split('.')[2]); assert.ok(r.es.every((e) => n(e.h) < s.ns), 'la cadena guardada va por delante');
  r.es.forEach((e, i) => { const id = 'msg180000000000' + i + 'abcdefghi'; casos.push({ id, t: T[i], p: sella(e, r.ad, ad(A, B, id), T[i]) }); });
  // si no se puede guardar, no se entregan
  sinDisco = true; await assert.rejects(aparta(1)); sinDisco = false;
  // la app sigue mandando: ni se repite una cabecera ni se estorban; el otro abre las apartadas después, en desorden y tras cambiar de cadena
  const p2 = await enc(A, B, 'sigo', 'm2'); assert.ok(!r.es.some((e) => p2.indexOf('E2:' + e.h + ':') === 0)); assert.strictEqual(await dec(B, A, p2, 'm2'), 'sigo');
  const ab = async (i) => assert.strictEqual(await dec(B, A, casos[i].p, casos[i].id), casos[i].t, 'caso ' + i);
  await ab(2); await dec(A, B, await enc(B, A, 'y tú', 'r1'), 'r1'); await dec(B, A, await enc(A, B, 'aquí', 'm3'), 'm3'); await ab(0); await ab(3); await ab(1);
  await assert.rejects(dec(B, A, casos[1].p, 'otro'), 'atado a su id');
  // las que se cambian sin usar no agotan el hueco del otro: 40 cambios seguidos (120 días), y siguen valiendo las últimas, lo normal y lo que llega tarde
  const tarde = await enc(A, B, 'llega tarde', 'm4'); let u = null;
  for (let i = 0; i < 40; i++) { u = (await aparta(6))[B.nx]; if (i % 10 === 0) assert.strictEqual(await dec(B, A, await enc(A, B, 'n' + i, 'n' + i), 'n' + i), 'n' + i); if (i % 20 === 7) { await dec(A, B, await enc(B, A, 'z', 'z' + i), 'z' + i); } }
  await enc(A, B, 'sigue', 'm5').then((x) => dec(B, A, x, 'm5')); for (const e of u.es) assert.strictEqual(await dec(B, A, sella(e, u.ad, ad(A, B, 'q' + e.h.slice(-4)), 'última'), 'q' + e.h.slice(-4)), 'última');
  assert.strictEqual(await dec(B, A, tarde, 'm4'), 'llega tarde');
  const out = { yo: A.nx, para: B.nx, ik: B.ik, sid: r.sid, ad: r.ad, es: r.es, casos };
  if (!process.argv.includes('--mira')) fs.writeFileSync(path.join(__dirname, 'resp_llaves.json'), JSON.stringify(out, null, 1) + '\n');
  say('RESPLLAVES ' + JSON.stringify({ resultado: 'OK', casos: casos.length })); process.exit(0);
})().catch((e) => { say('RESPLLAVES ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
