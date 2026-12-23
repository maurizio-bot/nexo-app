// Pérdida de datos, mismo patrón que A2 (análisis 07-12): «lista de grupos pisada». PRUEBA «ROJA ANTES».
// ANTES groups.js: si nexo_groups.json no se podía LEER (el plugin rechaza: Keystore aún no listo, error de E/S) o no era JSON, _load
// seguía con la lista VACÍA y el siguiente _save (cualquier mensaje, un grupo nuevo, un no leído) la escribía encima = TODOS los grupos
// borrados. Y un sobre de grupo que llegaba entretanto rehacía su grupo de cero (o se descartaba con ✓✓ ya dado).
// AHORA: sin leer la lista no se escribe nada (se guarda al leerla), se reintenta sola, se avisa (síntoma), un archivo dañado se guarda
// aparte (.roto) y se usa su copia (.bak); los sobres de grupo que llegan entretanto se atienden al leerla (ble_receive, sin ✓✓ antes).
//  G1 la lectura falla SOLO al arrancar y se crea un grupo → al reintentar están los 2 guardados + el nuevo (en memoria y en el archivo);
//  G2 la lectura falla un rato → el archivo NO se toca aunque haya cambios, aviso al diagnóstico; al volver, todo junto;
//  G3 el archivo no es JSON → se usan los grupos de la copia .bak y lo dañado queda aparte (.roto);
//  G4 con la lista ya leída, queda su copia .bak;
//  G4b (F-23b) los sobres que esperan en disco: con 300 ya guardados, el siguiente NO se guarda (keepLate = false → sin ✓✓, quien lo manda lo
//     reenvía) y no echa al más viejo, ya confirmado; y uno que termina de guardarse cuando la lista ya se leyó no queda para el próximo arranque;
//  G5 (de punta a punta, simulador) B reinicia sin poder leer su lista y A escribe en uno de sus 2 grupos: el mensaje llega al leerla,
//     el grupo es el mismo (no se rehízo: misma hora de entrada) y el otro grupo sigue en su archivo;
//  G6 igual con un sobre LARGO (se confirma ✓✓ al descifrarlo) y B reinicia otra vez antes de poder leer la lista: el mensaje NO se
//     pierde (se guardó en disco antes de confirmarlo y se atiende al leerla). Roja antes: confirmado y solo en memoria.
// Uso: node grupospisados.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const { pathToFileURL } = require('url');
const { buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const realLog = console.log;
const out = (s) => process.stdout.write(s + '\n');
const F = 'nexo_groups.json', BAK = 'nexo_groups.bak.json';
const ME = 'nxme000001', B1 = 'nxbbbbbbb1', C1 = 'nxccccccc1';

async function unidad(r, ok) {
  if (!global.crypto) global.crypto = webcrypto;
  global.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  const disk = new Map(); let failRe = null; const failOnce = new Set(); const symptoms = [];
  const plugin = {
    saveToFile(o) { disk.set(o.filename, o.content); return Promise.resolve({ ok: true }); },
    loadFromFile(o) {
      if ((failRe && failRe.test(o.filename)) || failOnce.delete(o.filename)) return Promise.reject(new Error('cifrado no disponible (simulado)'));
      return Promise.resolve(disk.has(o.filename) ? { exists: true, content: disk.get(o.filename) } : { exists: false, content: '' });
    },
  };
  global.window = { Capacitor: { Plugins: { NexoBLE: plugin } }, addEventListener() {}, removeEventListener() {},
    dispatchEvent(e) { if (e && e.type === 'nexo:diag:symptom') symptoms.push(e.detail && e.detail.kind); return true; } };
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  const { Groups } = await import(pathToFileURL(path.join(buildDir, 'src', 'ui/groups.js')).href);
  const grp = (id, name) => ({ id, name, members: [ME, B1], createdBy: B1, createdAt: 1, joinedAt: 2, lastMessageAt: 3, unreadCount: 0 });
  const stored = () => JSON.stringify({ groups: { graaaaaaa1: grp('graaaaaaa1', 'Uno'), grbbbbbbb2: grp('grbbbbbbb2', 'Dos') }, st: {} });
  const ids = (txt) => { try { return Object.keys(JSON.parse(txt).groups || {}).sort(); } catch (e) { return null; } };
  const ble = { localNexoId: ME };

  // G1
  disk.clear(); disk.set(F, stored()); failOnce.add(F);
  let gs = new Groups(ble);
  const nuevo = gs.create('Nuevo', [C1]).id;
  await sleep(1600);
  r.g1 = { lista: Object.keys(gs.list).length, archivo: ids(disk.get(F)) };
  ok.G1 = Object.keys(gs.list).length === 3 && JSON.stringify(ids(disk.get(F))) === JSON.stringify(['graaaaaaa1', 'grbbbbbbb2', nuevo].sort());

  // G2
  disk.clear(); disk.set(F, stored()); symptoms.length = 0;
  failRe = /^nexo_groups/;
  gs = new Groups(ble);
  let listo = false; gs.ready.then(() => { listo = true; });
  const n2 = gs.create('Otro', [C1]).id;
  await sleep(2500);
  const intacto = disk.get(F) === stored() && !listo;
  failRe = null;
  for (let i = 0; i < 40 && !listo; i++) await sleep(150);
  r.g2 = { intacto, listo, archivo: ids(disk.get(F)), sintomas: symptoms.slice() };
  ok.G2 = intacto && listo && JSON.stringify(ids(disk.get(F))) === JSON.stringify(['graaaaaaa1', 'grbbbbbbb2', n2].sort()) && symptoms.indexOf('grupos_ilegible') >= 0;

  // G3
  disk.clear(); disk.set(F, '{"groups":{"graaaaaaa1":{"id":'); disk.set(BAK, stored());
  gs = new Groups(ble); await gs.ready;
  gs.bumpUnread('graaaaaaa1'); await sleep(100);
  const roto = Array.from(disk.keys()).filter((k) => disk.get(k) === '{"groups":{"graaaaaaa1":{"id":');
  r.g3 = { lista: Object.keys(gs.list).sort(), archivo: ids(disk.get(F)), copia_de_lo_danado: roto };
  ok.G3 = Object.keys(gs.list).length === 2 && JSON.stringify(ids(disk.get(F))) === JSON.stringify(['graaaaaaa1', 'grbbbbbbb2']) && roto.length === 1 && roto[0] !== F;

  // G4
  disk.clear(); disk.set(F, stored());
  gs = new Groups(ble); await gs.ready; await sleep(100);
  r.g4 = { bak: ids(disk.get(BAK)) };
  ok.G4 = disk.get(BAK) === stored();

  // G4b
  const ls = new Map(); global.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { ls.set(k, String(v)); }, removeItem: (k) => { ls.delete(k); } };
  plugin.deleteFile = (o) => { disk.delete(o.filename); return Promise.resolve({ ok: true }); };
  const espera = () => Array.from(disk.keys()).filter((k) => /^nexo_grpw_/.test(k)).length;
  disk.clear(); disk.set(F, stored()); failRe = /^nexo_groups/;
  gs = new Groups(ble);
  const guarda = (i) => gs.keepLate('gm' + i, { s: B1, t: '{}', d: null, m: { fr: B1 } });
  const todos = await Promise.all(Array.from({ length: 301 }, (x, i) => guarda(i)));
  const indice = JSON.parse(ls.get('nexo_groups_late') || '[]');
  r.g4b = { guardados: todos.filter(Boolean).length, el_301: todos[300], sigue_el_primero: indice.indexOf(B1 + '|gm0') >= 0, archivos: espera(), repetido: await guarda(5) };
  // uno que se está escribiendo cuando se lee la lista
  ls.clear(); disk.clear(); disk.set(F, stored());
  gs = new Groups(ble);
  let suelta; const save0 = plugin.saveToFile;
  plugin.saveToFile = (o) => (/^nexo_grpw_/.test(o.filename) ? new Promise((res) => { suelta = () => res(save0(o)); }) : save0(o));
  const lento = guarda('lento');
  failRe = null; await gs.ready; suelta(); const okLento = await lento;
  plugin.saveToFile = save0;
  for (let i = 0; i < 60 && (espera() || ls.get('nexo_groups_late')); i++) await sleep(100);
  r.g4b.tarde = { ok: okLento, archivos: espera(), indice: ls.get('nexo_groups_late') || '' };
  ok.G4b = r.g4b.guardados === 300 && r.g4b.el_301 === false && r.g4b.sigue_el_primero && r.g4b.archivos === 300 && r.g4b.repetido === true && okLento === true && !r.g4b.tarde.archivos && !r.g4b.tarde.indice;
  delete global.localStorage;
  console.log = realLog;
  delete global.window;
}

// ---- G5: de punta a punta (como groups.js) ----
async function puntaApunta(r, ok) {
  const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
  const NM = require('./native_mock');
  const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
  class DistLoader extends ResourceLoader {
    constructor(dir) { super(); this.dir = dir; }
    fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
  }
  const logs = [];
  async function boot(name, native, ls) {
    const vc = new VirtualConsole();
    ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
    const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
      url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
      resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(win) { (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); /* la vista web conserva su localStorage al reiniciar */ win.CapacitorCustomPlatform = { name: 'android' }; NM.installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
    });
    const win = dom.window;
    win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
    for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
    await sleep(800);
    return { name, native, win };
  }
  async function restart(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); p.win.close(); p.native.moveFrozen = false; p.native.restartWanted = false; p.native.destroyActivity(); await sleep(1500); p.native.load(); return boot(p.name, p.native, ls); }
  const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  async function addFound(p) {
    let add = null;
    for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
    click(p.win, add); await sleep(2000);
  }
  async function newGroup(p, name) {
    p.win.NEXO_newGroupWith(); await sleep(400);
    const sh = p.win.document.getElementById('nexo-group-sheet');
    sh.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new p.win.Event('change')); });
    const nm = sh.querySelector('#nexo-group-name'); nm.value = name; nm.dispatchEvent(new p.win.Event('input'));
    click(p.win, sh.querySelector('#nexo-group-create')); await sleep(800);
    const gs = p.win.bleInterface.groups.list;
    return Object.keys(gs).find((k) => gs[k].name === name);
  }
  const wait = async (c, s) => { for (let i = 0; i < s * 5 && !c(); i++) await sleep(200); return !!c(); };
  const radio = new NM.Radio();
  const nA = new NM.NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NM.NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  A.win.bleInterface.togglePanel(); await addFound(A); A.win.bleInterface.togglePanel();
  await sleep(2500);
  const g1 = await newGroup(A, 'Uno'), g2 = await newGroup(A, 'Dos');
  const enB = await wait(() => { const l = B.win.bleInterface.groups.list; return !!(l[g1] && l[g2] && !l[g1].inv && !l[g2].inv && l[g1].joinedAt); }, 60);
  await sleep(1500);
  const join1 = enB ? B.win.bleInterface.groups.list[g1].joinedAt : null;
  const ids = (txt) => { try { return Object.keys(JSON.parse(txt).groups || {}).sort(); } catch (e) { return null; } };
  // B reinicia y su lista de grupos no se puede leer
  nB.failLoads = /^nexo_groups/;
  B = await restart(B);
  const fileB = nB.files.get(F);
  A.win.bleInterface.groups.sendText(g1, 'texto mientras B no lee su lista');
  await sleep(5000);
  const intacto = nB.files.get(F) === fileB && B.win.bleInterface.groups.loaded !== true;
  nB.failLoads = null;
  const has = async () => (await B.win.vaultLoadMessages(g1)).some((m) => /texto mientras B no lee/.test(m.content || ''));
  let llego = false; for (let i = 0; i < 90 && !llego; i++) { await sleep(500); llego = await has(); }
  await sleep(1000);
  const gB = B.win.bleInterface.groups.list[g1];
  r.g5 = { grupos_en_B: enB, archivo_intacto_mientras: intacto, llego, mismo_grupo: !!gB && gB.joinedAt === join1, archivo: ids(nB.files.get(F)), lecturas_fallidas: nB.stats.failedLoads || 0 };
  ok.G5 = enB && intacto && llego && !!gB && gB.joinedAt === join1 && JSON.stringify(ids(nB.files.get(F))) === JSON.stringify([g1, g2].sort());
  // G6: un sobre LARGO (por trozos: se confirma al descifrarlo) con la lista sin leer, y B reinicia antes de poder leerla
  nB.failLoads = /^nexo_groups/;
  B = await restart(B);
  const largo = 'largo mientras B no lee su lista ' + 'x'.repeat(3000);
  const wid = A.win.bleInterface.groups.sendText(g2, largo);
  const conf = await wait(() => { const e = A.win.bleInterface.groups.st[wid]; return !!(e && e.m && Object.keys(e.m).some((k) => /delivered|read/.test(e.m[k]))); }, 40);
  await sleep(1000);
  B = await restart(B); // aún sin poder leerla
  await sleep(3000);
  nB.failLoads = null;
  const has6 = async () => (await B.win.vaultLoadMessages(g2)).some((m) => /largo mientras B no lee/.test(m.content || ''));
  let llego6 = false; for (let i = 0; i < 90 && !llego6; i++) { await sleep(500); llego6 = await has6(); }
  await sleep(4000);
  const espera6 = Array.from(nB.files.keys()).filter((k) => /^nexo_grpw_/.test(k)).length;
  r.g6 = { confirmado_antes_de_reiniciar: conf, llego: llego6, a_la_espera_en_disco_al_final: espera6 };
  ok.G6 = conf && llego6 && espera6 === 0;
  if (!ok.G5 || !ok.G6) fs.writeFileSync(path.join(__dirname, 'last_logs_grupospisados.txt'), logs.join('\n'));
  [A, B].forEach((p) => { try { p.win.close(); } catch (e) {} });
}

(async () => {
  const r = { prueba: 'grupospisados' }, ok = {};
  await unidad(r, ok);
  await puntaApunta(r, ok);
  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  out('GRUPOSPISADOS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { out('GRUPOSPISADOS ' + JSON.stringify({ prueba: 'grupospisados', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
