// F-24, lectura en frío (23-12): lo mío que perdí yo y el otro tiene (src/vault/vault_mios.js, src/ui/sync_mios.js; el camino entero, sincromios.js).
//  H1 con más de 2000 textos míos en el chat, las huellas son las de los 2000 MÁS NUEVOS, y comparar otra vez no recalcula ni reescribe nada;
//  H2 si el chat no se pudo leer del disco, nada parece «perdido»: no se pide;
//  H3 lo que el otro devolvió y no coincide no se vuelve a pedir, tampoco al reiniciar la app; lo que no contesta, con espera creciente;
//  H4 lo que eliminé para todos pierde su huella en el momento;
//  H5 si el disco falla al guardar las huellas, se reintenta; al ocultarse la app se guardan ya;
//  H6 lo recuperado no cuenta como enviado otra vez ni arranca un reintento;
//  H7 si uno falla al guardarse, los demás entran y se dice.
// Uso: node miosfrio.js [dir_build]   (en local, sin argumento, carga src/ del repositorio)
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM } = require('jsdom');
const base = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..', '..');
let gen = 0;
const importSrc = (rel) => import(pathToFileURL(path.join(base, 'src', rel)).href);
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
global.CustomEvent = dom.window.CustomEvent; // (el de Node no vale en jsdom)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, ms) => { for (let t = 0; t < ms; t += 20) { if (await f()) return true; await sleep(20); } return false; };
const ol = console.log; console.log = () => {}; console.warn = () => {};
// disco de prueba
const disco = {}, escritos = []; let falla = null;
const NexoBLE = {
  saveToFile: async (o) => { if (falla && falla(o.filename)) throw new Error('disco'); disco[o.filename] = o.content; escritos.push(o.filename); return { ok: true }; },
  loadFromFile: async (o) => ({ exists: o.filename in disco, content: disco[o.filename] || '' }),
  deleteFile: async (o) => { delete disco[o.filename]; return {}; },
};
dom.window.Capacitor = { Plugins: { NexoBLE }, isNativePlatform: () => true }; global.Capacitor = dom.window.Capacitor;

(async () => {
  const r = { prueba: 'miosfrio' };
  const M = await importSrc('vault/vault_mios.js'), S = await importSrc('ui/sync_mios.js'), V = await importSrc('vault/vault_manager.js');
  const { syncFp } = await importSrc('core/sync_fp.js');
  const EA = await importSrc('ui/envio_estado.js');
  const T = 1766000000000, nx = (k) => 'nx' + String(k).padStart(8, 'a'), idDe = (i) => 'msg' + (T + i * 1000) + 'x';
  const item = (i, txt) => ({ fp: syncFp(idDe(i)), id: idDe(i), ts: T + i * 1000, m: { _own: true, msgId: idDe(i) }, txt: txt || 'texto ' + i });
  const nMios = (c) => { const o = JSON.parse(disco['nexo_mios_' + c + '.json'] || '{"h":[]}'); return new Set(o.h.map((s) => s.slice(0, 8))); };
  const guardado = (c, f) => hasta(() => ('nexo_mios_' + c + '.json') in disco && (!f || f(nMios(c))), 6000);

  { // H1
    const c = nx('h1'), l = []; for (let i = 0; i < 3000; i++) l.push(item(i));
    await M.miosApunta(c, l); await guardado(c);
    let digs = 0; const d0 = crypto.subtle.digest.bind(crypto.subtle); crypto.subtle.digest = (...a) => { digs++; return d0(...a); };
    const e0 = escritos.length; await M.miosApunta(c, l); await M.miosApunta(c, l); await sleep(3300);
    delete crypto.subtle.digest;
    const s = nMios(c); r.H1_datos = [digs, escritos.length - e0, s.size];
    r.H1 = digs === 0 && escritos.length === e0 && s.size === 2000 && l.slice(1000).every((x) => s.has(x.fp));
  }
  const pedidos = [];
  const ack = { _syncSend: async (d, n, s, et, rr, b) => { pedidos.push([n, b.q.slice()]); return true; } };
  const pide = (c, raw, fps) => S.miosPide(ack, 'DEV', c, { role: 'A' }, { items: [], raw }, [1], { 1: fps });
  { // H2
    const c = nx('h2'); await M.miosApunta(c, [item(1), item(2)]);
    const raw = []; Object.defineProperty(raw, '_nxPend', { value: true });
    await pide(c, raw, [item(1).fp, item(2).fp]); const n1 = pedidos.length;
    await pide(c, [], [item(1).fp, item(2).fp]);
    r.H2 = n1 === 0 && pedidos.length === 1 && pedidos[0][1].length === 2;
  }
  window.vaultLoadMessages = V.vaultLoadMessages; window.vaultAppendMessage = V.vaultAppendMessage;
  const avisos = []; S.miosUse(() => 'id', (n) => avisos.push(n));
  const rn = Date.now;
  { // H3: 'no' lo devolvió cambiado; 'mudo' nunca contesta
    const c = nx('h3'), no = item(1), mudo = item(2); await M.miosApunta(c, [no, mudo]); pedidos.length = 0;
    await pide(c, [], [no.fp, mudo.fp]);
    await S.miosLlega(c, { it: [{ i: no.id, c: 'cambiado' }] });
    const veces = (fp) => pedidos.filter((p) => p[1].includes(fp)).length;
    for (let k = 1; k <= 6 * 24; k++) { Date.now = () => rn() + k * 10 * 60000 + 1000; await pide(c, [], [no.fp, mudo.fp]); }
    const d1 = [veces(no.fp), veces(mudo.fp)];
    // «reinicio»: otra copia del módulo, mismo teléfono
    const S2 = await import(pathToFileURL(path.join(base, 'src', 'ui/sync_mios.js')).href + '?reinicio=' + (++gen));
    await S2.miosPide(ack, 'DEV', c, { role: 'A' }, { items: [], raw: [] }, [1], { 1: [no.fp, mudo.fp] });
    Date.now = rn; r.H3_datos = d1.concat(veces(no.fp), veces(mudo.fp));
    r.H3 = d1[0] === 1 && d1[1] >= 4 && d1[1] <= 9 && veces(no.fp) === 1 && veces(mudo.fp) === d1[1];
  }
  { // H4
    const c = nx('h4'), a = item(1);
    await V.vaultAppendMessage(c, { msgId: a.id, content: a.txt, _own: true, status: 'delivered', timestamp: a.ts });
    await M.miosApunta(c, [a]); const antes = (await M.miosPerdidos(c, [a.fp])).length;
    await V.vaultBlankMessage(c, a.id);
    r.H4 = antes === 1 && (await M.miosPerdidos(c, [a.fp])).length === 0;
  }
  { // H5
    const c = nx('h5'); let n = 0; falla = (f) => f === 'nexo_mios_' + c + '.json' && ++n === 1;
    await M.miosApunta(c, [item(1)]);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new window.Event('visibilitychange')); await sleep(200); const alOcultar = n;
    const re = await guardado(c); falla = null;
    r.H5_datos = [alOcultar, re]; r.H5 = alOcultar === 1 && re;
  }
  { // H6 y H7
    const c = nx('h6'), l = [item(1), item(2), item(3)].map((x) => { const i = 'msg' + (Date.now() - x.ts % 100000 - 5000) + 'r'; return { fp: syncFp(i), id: i, ts: Number(i.slice(3, 16)), m: { _own: true, msgId: i }, txt: x.txt + 'r' }; });
    await M.miosApunta(c, l);
    const uso = []; V.vaultSetUsageHook((...a) => uso.push(a[0])); const nace = []; const n0 = window.NEXO_envioNace; window.NEXO_envioNace = (...a) => nace.push(a);
    const ap = window.vaultAppendMessage; window.vaultAppendMessage = (cid, m) => (m.msgId === l[1].id ? Promise.reject(new Error('disco')) : ap(cid, m));
    let refresco = 0; window.addEventListener('nexo:vault:messagesLoaded', () => refresco++);
    await S.miosLlega(c, { it: l.map((x) => ({ i: x.id, c: x.txt })) });
    window.NEXO_envioNace = n0; window.vaultAppendMessage = ap;
    const g = (await V.vaultLoadMessages(c)).filter((m) => m._own && m.status === 'delivered').length;
    r.H6_datos = [uso, nace.length, g]; r.H6 = g >= 1 && !uso.includes('msg') && !nace.length;
    r.H7_datos = [g, refresco, avisos]; r.H7 = g === 2 && refresco === 1 && avisos.join() === '2';
  }
  const ks = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7'];
  r.resultado = ks.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  ol('MIOSFRIO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { ol('MIOSFRIO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
