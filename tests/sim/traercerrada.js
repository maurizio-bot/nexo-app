// F-225 (27-12): en el teléfono donde la cuenta quedó cerrada (se abrió en otro) se puede traer de vuelta, sin reinstalar. App real en dos teléfonos.
//  T1 la pantalla cerrada ofrece «Traer mi cuenta»; el código se ve por encima y, al cancelarlo, sigue cerrada: no destapa nada.
//  T2 mientras no llega la cuenta, lo de este teléfono sigue como estaba.   T3 al llegar: es la cuenta del otro, abierta, también al volver a abrir.
// Uso: node traercerrada.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [];
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onMoveDone'], closeOnNoService: true, pace: [15, 15], ioDelay: 5, asymmetric: true, noTor: true, wifi: 'casa' };
class DL extends ResourceLoader { fetch(u) { const f = path.join(buildDir, 'dist', decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
async function boot(name, native, ls) {
  native.listeners = new Map(); const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').slice(0, 250))));
  const win = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.NEXO_NET_RELAYS = []; w.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; w.confirm = () => true; Object.keys(ls || {}).forEach((k) => w.localStorage.setItem(k, ls[k])); } }).window;
  for (let i = 0; i < 150 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(1000); return { name, native, win, $: (q) => win.document.querySelector(q), ls: () => Object.fromEntries(Object.keys(win.localStorage).map((k) => [k, win.localStorage.getItem(k)])) };
}
async function otraVez(p) { const ls = p.ls(); p.win.close(); p.native.moveFrozen = false; p.native.restartWanted = false; p.native.destroyActivity(); await sleep(500); p.native.load(); return boot(p.name, p.native, ls); }
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true })), wait = async (c, s) => { for (let i = 0; i < s * 10; i++) { const v = await c(); if (v) return v; await sleep(100); } return null; };
(async () => {
  const r = { prueba: 'traercerrada' }, mal = [], ok = (k, v, i) => { r[k] = !!v; if (!v) mal.push(k + ' ' + String(i === undefined ? '' : JSON.stringify(i)).slice(0, 300)); };
  const radio = new Radio(), nV = new NativePhone('V', 'AA:AA:AA:AA:AA:01', opts), nN = new NativePhone('N', 'EE:0E:0E:0E:0E:09', opts); [nV, nN].forEach((n) => { radio.add(n); n.load(); }); radio.block(nV, nN);
  let [V, N] = await Promise.all([boot('V', nV, { nexo_welcome_done: '1', nexo_display_name: 'Ana' }), boot('N', nN, { nexo_welcome_done: '1', nexo_display_name: 'Ana' })]);
  // la cuenta de V quedó cerrada (cómo se cierra: cuentacerrada.js)
  const eV = V.win.bleInterface.fenix.ent, idV = V.win.bleInterface.localNexoId, idN = N.win.bleInterface.localNexoId, h = 'a'.repeat(32), ik = eV._myIk();
  eV.claims[h] = { v: 1, k: 'fs', nx: idV.toLowerCase(), ep: 1, ts: Date.now(), n: h, old: { ik, sk: eV._mySk() }, nw: { ik: 'x', sk: 'x' }, cer: Date.now(), at: Date.now() }; await eV._save(); eV._cierreDi();
  const cerrada = (p) => !!p.$('#nexo-cerrada'), pub = (n) => { try { return JSON.parse(n.files.get('nexo_e2e_identity.json')).pub; } catch (e) { return null; } }, antes = pub(nV);
  ok('T1_cerrada', cerrada(V)); const b = V.$('.nx-cc-trae'); ok('T1_boton', b, (V.$('#nexo-cerrada') || {}).textContent); if (!b) throw new Error('la pantalla cerrada no deja traer la cuenta');
  click(V, b); let s = await wait(() => V.$('#nexo-move-screen .move-qr svg') && V.$('#nexo-move-screen'), 8); ok('T1_codigo_encima', s && (s.compareDocumentPosition(V.$('#nexo-cerrada')) & 2), s && 1);
  const x = V.win.document.createElement('div'); V.win.document.body.appendChild(x); await sleep(200); ok('T1_sigue_encima', V.$('#nexo-cerrada').compareDocumentPosition(V.$('#nexo-move-screen')) & 4); x.remove();
  click(V, V.$('.move-close')); await sleep(200); ok('T1_cancelar_sigue_cerrada', cerrada(V) && !V.$('#nexo-move-screen')); ok('T2_nada_cambia', pub(nV) === antes && !nV.restartWanted);
  click(V, V.$('.nx-cc-trae')); s = await wait(() => V.$('#nexo-move-screen .move-qr svg') && V.$('.move-qr'), 8); const qr = s && s.dataset.payload; await N.win.Capacitor.Plugins.NexoBLE.movePermiso({});
  const fin = await N.win.NEXO_moveSendTo(qr); ok('T3_llega', fin === true && await wait(() => nV.restartWanted, 20)); V = await otraVez(V);
  ok('T3_es_la_del_otro', V.win.bleInterface.localNexoId === idN && idN !== idV); ok('T3_abierta', await wait(() => !cerrada(V), 10)); V = await otraVez(V); ok('T3_sigue_abierta', !cerrada(V) && !V.win.localStorage.getItem('nexo_cuenta_cerrada'));
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('TRAERCERRADA ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})().catch((e) => { fs.writeFileSync(path.join(__dirname, 'last_logs_traercerrada.txt'), logs.join('\n')); console.log('TRAERCERRADA ' + JSON.stringify({ prueba: 'traercerrada', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
