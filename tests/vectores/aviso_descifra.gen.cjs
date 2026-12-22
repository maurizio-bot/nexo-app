// D-8: de aquí sale tests/vectores/aviso_descifra.json (los lee AvisoDescifraTest.kt): paquetes y estados hechos por el
// src/vault/e2e_ratchet.js DE VERDAD (dos «teléfonos» en este proceso, como tests/sim/ratchet.js). Las llaves son de usar y tirar.
// Tras cambiar el formato del protocolo 2:  node tests/vectores/aviso_descifra.gen.cjs   (necesita tests/sim/.deps)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');
const SRC = path.resolve(__dirname, '../../src/vault');
const PQ = require.resolve('@noble/post-quantum/ml-kem.js', { paths: [path.resolve(__dirname, '../sim/.deps'), path.resolve(__dirname, '../..')] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-aviso-'));
const stores = {}; let current = null;
globalThis.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { get NexoBLE() {
  const st = stores[current];
  return { loadFromFile: async ({ filename }) => (filename in st ? { exists: true, content: st[filename] } : { exists: false }), saveToFile: async ({ filename, content }) => { st[filename] = content; return { success: true }; } };
} } } };
const say = console.log; console.log = () => {};
async function phone(name, nx) {
  stores[name] = {}; const dir = path.join(tmp, name); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'e2e_crypto.mjs'), fs.readFileSync(path.join(SRC, 'e2e_crypto.js')));
  fs.writeFileSync(path.join(dir, 'e2e_ratchet.mjs'), fs.readFileSync(path.join(SRC, 'e2e_ratchet.js'), 'utf8').replace("'./e2e_crypto.js'", "'./e2e_crypto.mjs'").replace("'@noble/post-quantum/ml-kem.js'", "'" + pathToFileURL(PQ).href + "'"));
  const m = await import(pathToFileURL(path.join(dir, 'e2e_ratchet.mjs')).href), c = await import(pathToFileURL(path.join(dir, 'e2e_crypto.mjs')).href);
  const p = { name, nx, run: async (fn) => { current = name; try { return await fn(m, c); } finally { current = null; } } };
  await p.run((m) => m.ratchetInit());
  p.ik = await p.run((m, c) => c.e2eMyPublicKey()); p.bundle = await p.run((m) => m.ratchetMyBundle());
  return p;
}
const enc = (f, t, text, id) => f.run((m) => m.ratchetEncryptText(t.nx, t.ik, text, f.nx + '|' + t.nx + '|' + id));
const dec = (t, f, packed, id) => t.run((m) => m.ratchetDecryptText(f.nx, packed, f.nx + '|' + t.nx + '|' + id));
(async () => {
  const A = await phone('A', 'nxaaaaaaaa'), B = await phone('B', 'nxbbbbbbbb');
  await B.run((m) => m.ratchetNotePeerBundle(A.nx, A.bundle)); await A.run((m) => m.ratchetNotePeerBundle(B.nx, B.bundle));
  // B solo guarda del estado lo que hace falta aquí (sus sesiones)
  const estado = () => JSON.stringify({ sessions: JSON.parse(stores.B['nexo_ratchet.json']).sessions });
  const casos = []; const caso = (nombre, est, id, packed, texto) => casos.push({ nombre, estado: est, id, packed, texto });
  const p0 = await enc(A, B, 'primero', 'm0');
  caso('primer mensaje (X3DH): lo abre la app', JSON.stringify({ sessions: {} }), 'm0', p0, null);
  await dec(B, A, p0, 'm0');
  await dec(A, B, await enc(B, A, 'respuesta', 'r0'), 'r0');
  const p1 = await enc(A, B, '¿Cenamos hoy? 🍕', 'm1'), p2 = await enc(A, B, JSON.stringify({ type: 'nexo_txt', t: 'a las 9', rp: { id: 'm1' } }), 'm2'), p3 = await enc(A, B, 'tercero', 'm3');
  const e0 = estado();
  caso('paso nuevo del ratchet', e0, 'm1', p1, '¿Cenamos hoy? 🍕');
  caso('paso nuevo, el segundo (la app aún no abrió el primero), nexo_txt', e0, 'm2', p2, 'a las 9');
  caso('paso nuevo, el tercero', e0, 'm3', p3, 'tercero');
  await dec(B, A, p3, 'm3');
  const e1 = estado();
  caso('saltado con su clave guardada', e1, 'm1', p1, '¿Cenamos hoy? 🍕');
  caso('ya recibido', e1, 'm3', p3, null);
  const p4 = await enc(A, B, 'cuarto', 'm4'), p5 = await enc(A, B, JSON.stringify({ type: 'nexo_act', act: 'del', id: 'm1' }), 'm5'), p6 = await enc(A, B, 'x'.repeat(79) + '🍕 y más', 'm6');
  caso('misma cadena', e1, 'm4', p4, 'cuarto');
  caso('una acción no es un texto', e1, 'm5', p5, null);
  caso('largo: 80 sin partir un emoji', e1, 'm6', p6, 'x'.repeat(79));
  fs.writeFileSync(path.join(__dirname, 'aviso_descifra.json'), JSON.stringify({ de: A.nx, para: B.nx, clave: A.ik, otra: B.ik, casos }, null, 1) + '\n');
  fs.rmSync(tmp, { recursive: true, force: true });
  say('aviso_descifra.json: ' + casos.length + ' casos'); process.exit(0);
})().catch((e) => { say(e); process.exit(1); });
