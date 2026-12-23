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
  // D-8b: mensajes de grupo. grupo = el id que va por fuera (sin cifrar); grupos = nexo_groups.json de B
  const st = (o) => ({ s: Object.assign({ m: [A.nx, B.nx], ad: [B.nx], ow: 0 }, o) });
  const grupos = JSON.stringify({ groups: { graaaaaaa1: { name: 'Familia', members: [A.nx, B.nx] }, graaaaaaa2: { name: 'Sin A', members: [B.nx, 'nxcccccccc'] }, graaaaaaa3: Object.assign({ name: 'Solo admins', members: [A.nx, B.nx] }, st({ ow: 1 })),
    graaaaaaa4: Object.assign({ name: 'A es admin', members: [A.nx, B.nx] }, st({ ow: 1, ad: [A.nx] })), graaaaaaa5: Object.assign({ name: 'A ya no está', members: [A.nx, B.nx] }, st({ m: [B.nx] })), graaaaaaa6: { name: 'Salí', members: [A.nx, B.nx], left: true }, graaaaaaa7: { name: 'Sin aceptar', members: [A.nx, B.nx], inv: 1 } } });
  const gr = async (nombre, dentro, fuera, c, texto, x) => { const id = 'g' + casos.length; caso(nombre, e1, id, await enc(A, B, JSON.stringify(Object.assign({ type: 'nexo_grp', g: dentro, n: 'F', m: [A.nx, B.nx], i: 'gm1', c }, x)), id), texto); casos[casos.length - 1].grupo = fuera; };
  const tx = JSON.stringify({ type: 'nexo_txt', t: '¿quién lleva el pan?' });
  await gr('grupo: texto de un miembro', 'graaaaaaa1', 'graaaaaaa1', tx, '¿quién lleva el pan?');
  await gr('grupo: texto a secas y largo', 'graaaaaaa1', 'graaaaaaa1', 'y'.repeat(300), 'y'.repeat(80));
  await gr('grupo: por fuera dice otro grupo', 'graaaaaaa1', 'graaaaaaa4', tx, null);
  await gr('grupo: por fuera no dice grupo', 'graaaaaaa1', '', tx, null);
  await gr('grupo que no conozco', 'graaaaaaa9', 'graaaaaaa9', tx, null);
  await gr('grupo: quien lo manda no es miembro', 'graaaaaaa2', 'graaaaaaa2', tx, null);
  await gr('grupo: solo escriben los administradores', 'graaaaaaa3', 'graaaaaaa3', tx, null);
  await gr('grupo: solo administradores, y lo es', 'graaaaaaa4', 'graaaaaaa4', tx, '¿quién lleva el pan?');
  await gr('grupo: el estado firmado ya no lo tiene', 'graaaaaaa5', 'graaaaaaa5', tx, null);
  await gr('grupo del que salí', 'graaaaaaa6', 'graaaaaaa6', tx, null);
  await gr('grupo que aún no acepté', 'graaaaaaa7', 'graaaaaaa7', tx, null);
  await gr('grupo: aviso interno', 'graaaaaaa1', 'graaaaaaa1', JSON.stringify({ type: 'nexo_txt', t: 'Se unió', gj: 1 }), null);
  await gr('grupo: trae un cambio de estado', 'graaaaaaa1', 'graaaaaaa1', tx, null, { s: [{}] });
  await gr('grupo: una foto', 'graaaaaaa1', 'graaaaaaa1', JSON.stringify({ type: 'attachment', attachment: {} }), null);
  casos.push(Object.assign({}, casos[casos.length - 1], { nombre: 'uno a uno con marca de grupo por fuera', id: 'm4', packed: p4, texto: null, grupo: 'graaaaaaa1' }));
  fs.writeFileSync(path.join(__dirname, 'aviso_descifra.json'), JSON.stringify({ de: A.nx, para: B.nx, clave: A.ik, otra: B.ik, grupos, casos }, null, 1) + '\n');
  fs.rmSync(tmp, { recursive: true, force: true });
  say('aviso_descifra.json: ' + casos.length + ' casos'); process.exit(0);
})().catch((e) => { say(e); process.exit(1); });
