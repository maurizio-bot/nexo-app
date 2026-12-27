// Dueño 27-12 («la segunda copia»: SÍ; no se puede perder al cerrar): la segunda copia de una foto vivía solo en memoria (copiadetras.js): si
// NEXO se cerraba justo después del aviso, la foto quedaba en UN relé. Ahora lo pendiente se apunta en disco y sale al volver internet.
// Por el camino real: ackFiles._stageBlobGo (subir) y _blobRetryNow (volvió internet), con el disco del teléfono en una carpeta y cada
// «apertura de la app» en su propio proceso. Mentira: los relés y el plugin.
//  C1  se cierra a media segunda copia: en disco queda lo que falta, sin la clave de la foto
//  C2  al volver a abrir sale SOLO lo que falta, los mismos trozos (mismo id), al segundo relé que ya nombra el aviso; y el disco queda limpio
//  C3  si mientras tanto llegó el ✓✓, no se manda nada y se borra
//  C4  si ningún otro relé la guarda ahora, se queda en disco y sale a la siguiente
//  C5  un archivo roto o de un trozo cambiado: no se manda, no se cuelga y se borra; los demás salen
//  C6  sin segunda copia pendiente (terminó, o con Wi-Fi) no queda nada en disco; el ✓✓ la para aunque aún espere su turno
//  C7  caducada: se borra sin mandar nada
// Uso: node copiadisco.js [dir_build]
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const { importSrc } = require('./srcmod');
const FASE = process.env.CD_FASE, DIR = process.env.CD_DIR;
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(10); } return false; };
const U = ['wss://r1.test', 'wss://r2.test', 'wss://r3.test'], ID = 'm1_abc';
const lee = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const disco = (dir) => fs.readdirSync(dir).filter((f) => /^nexo_segunda/.test(f)), indice = (dir) => lee(path.join(dir, 'nexo_segunda.json'), {});

async function app(dir) { // una apertura de la app
  const LS = path.join(dir, 'ls.json'), ls = lee(LS, {}), REL = path.join(dir, 'reles.json');
  global.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); fs.writeFileSync(LS, JSON.stringify(ls)); }, removeItem: (k) => { delete ls[k]; } };
  const pl = { saveToFile: async (a) => { await sleep(2); fs.writeFileSync(path.join(dir, a.filename), a.content); return {}; }, loadFromFile: async (a) => { const f = path.join(dir, a.filename); return fs.existsSync(f) ? { exists: true, content: fs.readFileSync(f, 'utf8') } : { exists: false }; }, deleteFile: async (a) => { fs.rmSync(path.join(dir, a.filename), { force: true }); return {}; } };
  global.window = { Capacitor: { Plugins: { NexoBLE: pl } }, addEventListener() {}, dispatchEvent() {} };
  const B = await importSrc('net/blob_mailbox.js'); B.blobCryptoUse(globalThis.crypto);
  const { ackFiles } = await importSrc('ui/ble_ack_files.js'), { BLE_BLOB_METHODS } = await importSrc('ui/ble_blobs.js');
  const n = { copias: 2, malo: () => false, envios: [], alEnviar: null, randomKey: () => crypto.randomBytes(32),
    blobEvent: (sk, content, exp, ca) => { const ev = { pubkey: 'a'.repeat(64), created_at: ca, kind: 1064, tags: [['expiration', String(exp)]], content }; ev.id = B._eventId(ev); return ev; },
    blobCopies: () => n.copias, blobCellUrls: (k, skip) => U.filter((u) => !skip || skip.indexOf(u) < 0).slice(0, k),
    publishEach: async (ev, ms, o) => { const a = (o && o.only) || U; await sleep(5); const ok = a.filter((u) => !n.malo(u, ev)); a.forEach((u) => n.envios.push({ id: ev.id, u, ok: ok.includes(u), bien: B._eventId(ev) === ev.id })); fs.writeFileSync(REL, JSON.stringify(lee(REL, []).concat(ok.map((u) => [ev.id, u])))); if (n.alEnviar) n.alEnviar(); return ok; } };
  const ack = Object.assign({ _dispatchFileProgress() {} }, { _blobRecord: ackFiles._blobRecord, _stageBlobGo: ackFiles._stageBlobGo, _blobCleanup: ackFiles._blobCleanup });
  const bi = { net: n, nativePlugin: pl, ackSystem: ack, _blobIn: new Map(), _blobRetryNow: BLE_BLOB_METHODS._blobRetryNow }; ack.ble = bi; ack._blobRecord('');
  return { B, n, ack, bi, pl };
}
const foto = (kb, x) => { const a = Buffer.alloc(kb * 1024); for (let i = 0; i < a.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[i] = x & 255; } return a.toString('base64'); };

const FASES = {
  // sube, el aviso sale y NEXO se cierra tras 2 trozos de la segunda copia
  async corta(a, dir) {
    const rec = await a.ack._stageBlobGo(ID, foto(230, 7), { type: 'image' }), n0 = a.n.envios.length; rec.to.nx1bbbbbbb = 'sent'; a.B.saveBlobOut(a.ack._blobOut);
    fs.writeFileSync(path.join(dir, 'ptr.json'), JSON.stringify(rec.ptr));
    const env = a.n.publishEach; a.n.publishEach = (...x) => (a.n.envios.length >= n0 + 2 ? new Promise(() => {}) : env(...x)); // el tercero ya no sale: se cierra
    await hasta(() => a.n.envios.length >= n0 + 2, 5000); await sleep(100); return { uno: n0 };
  },
  async abre(a) { a.bi._blobRetryNow(); a.bi._blobRetryNow(); await hasta(() => a.n.envios.length >= 4, 3500); await sleep(300); return { envios: a.n.envios }; },
  async malos(a) { a.n.malo = () => true; const d = await importSrc('ui/segunda_disco.js'); await d.segundaVuelve(a.bi, { stallMs: 300, retryMs: 30, detrasMs: 20 }); return { envios: a.n.envios.length }; },
};
if (FASE) (async () => { const log = console.log; console.log = () => {}; console.warn = () => {}; const a = await app(DIR), r = await FASES[FASE](a, DIR); console.log = log; console.log('FASE ' + JSON.stringify(r)); process.exit(0); })().catch((e) => { process.stdout.write('FASE ' + JSON.stringify({ error: String(e && e.stack || e).slice(0, 300) }) + '\n'); process.exit(0); });
else (async () => {
  const r = { prueba: 'copiadisco' }, base = fs.mkdtempSync(path.join(os.tmpdir(), 'copiad-')); process.on('exit', () => fs.rmSync(base, { recursive: true, force: true }));
  const corre = (fase, dir) => { const x = spawnSync(process.execPath, process.argv.slice(1), { env: Object.assign({}, process.env, { CD_FASE: fase, CD_DIR: dir }), encoding: 'utf8', timeout: 20000 }); const m = /FASE (.*)/.exec(x.stdout || ''); const o = m ? JSON.parse(m[1]) : { error: (x.stderr || '').slice(-300) }; if (o.error) r.error = fase + ': ' + o.error; return o; };
  const otro = (n) => { const d = path.join(base, n); fs.cpSync(path.join(base, 'a'), d, { recursive: true }); return d; };
  const A = path.join(base, 'a'); fs.mkdirSync(A); corre('corta', A);
  const ptr = lee(path.join(A, 'ptr.json'), { chunks: [], k: 'x' }), e1 = indice(A)[ID] || {}, todo = disco(A).map((f) => fs.readFileSync(path.join(A, f), 'utf8')).join();
  r._c1 = [ptr.chunks.length, (e1.p || []).length, disco(A)].join(); r.C1_en_disco = ptr.chunks.length === 6 && (e1.p || []).length === 4 && disco(A).length === 2; r.C1_sin_clave = todo.length > 1000 && !todo.includes(ptr.k);
  if (r.C1_en_disco) {
    const b = otro('b'), v = corre('abre', b), faltan = ptr.chunks.slice(2).map((c) => c.id);
    r.C2_solo_lo_que_falta = v.envios.map((e) => e.id).join() === faltan.join() && v.envios.every((e) => e.ok && e.bien && e.u === ptr.relays[1]);
    r.C2_dos_copias = ptr.chunks.every((c) => new Set(lee(path.join(b, 'reles.json'), []).filter((x) => x[0] === c.id).map((x) => x[1])).size === 2);
    r.C2_limpio = disco(b).join() === 'nexo_segunda.json' && Object.keys(indice(b)).length === 0;
    const c = otro('c'), l = lee(path.join(c, 'ls.json'), {}); Object.keys(l).forEach((k) => { if (l[k].includes(ID)) l[k] = '{}'; }); fs.writeFileSync(path.join(c, 'ls.json'), JSON.stringify(l));
    const vc = corre('abre', c); r.C3_ya_llego = vc.envios.length === 0 && disco(c).length === 1 && Object.keys(indice(c)).length === 0;
    const d = otro('d'), vd = corre('malos', d); r.C4_se_queda = vd.envios > 0 && ((indice(d)[ID] || {}).p || []).length === 4 && disco(d).length === 2;
    r.C4_sale_despues = corre('abre', d).envios.length === 4 && Object.keys(indice(d)).length === 0;
    const e = otro('e'), fe = path.join(e, disco(e).filter((f) => f !== 'nexo_segunda.json')[0]), je = lee(fe, []); je.find((x) => x[0] === 3)[1].content = 'AAAA'; fs.writeFileSync(fe, JSON.stringify(je));
    r.C5_trozo_cambiado = corre('abre', e).envios.map((x) => x.id).join() === faltan.filter((x) => x !== ptr.chunks[3].id).join() && disco(e).length === 1;
    const g = otro('g'); fs.writeFileSync(path.join(g, disco(g).filter((f) => f !== 'nexo_segunda.json')[0]), '{rot'); r.C5_roto = corre('abre', g).envios.length === 0 && disco(g).length === 1 && Object.keys(indice(g)).length === 0;
    const h = otro('h'), ih = indice(h); ih[ID].e = Math.floor(Date.now() / 1000) - 5; fs.writeFileSync(path.join(h, 'nexo_segunda.json'), JSON.stringify(ih)); r.C7_caducada = corre('abre', h).envios.length === 0 && disco(h).length === 1;
  }
  // C6: en esta misma apertura
  const z = path.join(base, 'z'); fs.mkdirSync(z); const olog = console.log; console.log = () => {}; const a = await app(z);
  try {
    a.n.copias = 0; await a.ack._stageBlobGo('w1', foto(60, 3), { type: 'image' }); await sleep(100); r.C6_wifi_nada = disco(z).length === 0; a.n.copias = 2;
    const n0 = a.n.envios.length; await a.ack._stageBlobGo('t1', foto(60, 4), { type: 'image' }); const p2 = a.ack._stageBlobGo('t2', foto(60, 5), { type: 'image' }), rec = await p2; rec.to.nx1bbbbbbb = 'sent';
    a.n.blobDeleteEvent = null; await sleep(60); const antes = Object.keys(indice(z)).sort().join(); a.ack._blobCleanup('t2', 'nx1bbbbbbb'); // ✓✓ de la que espera su turno detrás de t1
    await hasta(() => a.n.envios.length >= n0 + 6, 5000); await sleep(1800);
    const de = (k) => new Set(a.ack._blobOut.get(k) ? a.ack._blobOut.get(k).ptr.chunks.map((c) => c.id) : []);
    r.C6_acaba = antes === 't1,t2' && a.n.envios.length - n0 === 6 && a.n.envios.filter((x) => de('t1').has(x.id)).length === 4 && disco(z).length === 1 && Object.keys(indice(z)).length === 0;
  } catch (e) { r.error = String(e && e.stack || e).slice(0, 300); }
  console.log = olog;
  delete r._c1; const pru = Object.keys(r).filter((k) => /^C\d/.test(k)); r.mal = pru.filter((k) => r[k] !== true); r.resultado = !r.error && pru.length === 13 && !r.mal.length ? 'OK' : 'FALLO';
  console.log('COPIADISCO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})();
