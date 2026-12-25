// F-109: los dos teléfonos de updcerca.js y updcerca2.js (A lleva la 4000 y B la 3900): arranque por el camino real y lo que se repite.
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const updNativo = require('./updcerca_nativo');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, s) => { for (let i = 0; i < s * 10; i++) { if (f()) return true; await sleep(100); } return !!f(); };
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const click = (w, el) => { if (!el) return false; el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); return true; };

async function boot(name, address, radio, version, mas) {
  const native = new NativePhone(name, address, { readsContentFallback: true, mtu: 512, pace: [15, 15], retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown', 'onBigDone'], asymmetric: true, wifi: 'casa', noTor: true, ...mas });
  radio.add(native); native.load();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(new Date().toISOString().slice(14, 23) + ` [${name}] ${l}: ` + a.map(String).join(' ').slice(0, 250))));
  const html = fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8').replace(/__NEXO_BUILD__/g, String(version));
  const pl = native.plugin(), upd = updNativo(native, pl, version);
  const dom = new JSDOM(html, { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.NEXO_UPDATER = false; win.NEXO_NET_RELAYS = []; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; await hasta(() => win.NEXO && win.NEXO.initialized, 20); await sleep(800);
  return { name, native, win, upd, id: () => win.bleInterface.localNexoId.toLowerCase() };
}

async function prepara(mas) {
  const r = {}, radio = new Radio();
  const [A, B] = await Promise.all([boot('A', 'AA:AA:AA:AA:AA:01', radio, 4000, mas), boot('B', 'BB:BB:BB:BB:BB:02', radio, 3900, mas)]);
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  const bfA = A.win.bleInterface.bigFiles, bfB = B.win.bleInterface.bigFiles;
  const cerca = () => bfA.route(B.id()) === 'lan' && bfB.route(A.id()) === 'lan';
  r.preparado = await hasta(cerca, 60);
  const fiarse = (p, o) => { const c = p.win.vaultLoadContacts().find((x) => (x.nexoId || '').toLowerCase() === o.id()); return !!(c && c.publicKey && !c.pkHearsay && !c.pkNoSig); };
  r.claves = await hasta(() => fiarse(A, B) && fiarse(B, A), 30);

  const ajustes = async (p) => { const v = p.win.document.getElementById('nexo-settings-sheet'); if (v) v.remove(); p.win.dispatchEvent(new p.win.CustomEvent('nexo:ui:settings')); await sleep(200); };
  const lista = () => (B.win.document.getElementById('nexo-updcerca-lista') || {}).textContent || '';
  const boton = (txt) => Array.from(B.win.document.querySelectorAll('#nexo-updcerca-lista button')).find((b) => b.textContent === txt);
  const hoja = () => A.win.document.getElementById('nexo-updcerca-dar');
  const toast = (p, re) => vistos[p.name].some((x) => re.test(x));
  const vistos = { A: [], B: [] };
  [A, B].forEach((p) => new p.win.MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => vistos[p.name].push(n.textContent || '')))).observe(p.win.document.body, { childList: true, subtree: true }));
  const limpia = () => { vistos.A.length = 0; vistos.B.length = 0; };
  const envios = () => A.native.calls.filter((c) => c.name === 'bigSendLan' || c.name === 'bigSendL2').length;
  const busca = async () => { await sleep((B.win.NEXO_UPDC_MS || {}).version || 7700); await ajustes(B); click(B.win, B.win.document.getElementById('nexo-updcerca-busca')); return hasta(() => !!boton('Pedírsela'), 15); }; // 7,5 s: a la misma persona no se le pregunta más seguido
  const pide = async () => { if (!(await busca())) return false; const l = lista(); click(B.win, boton('Pedírsela')); r.lista = r.lista || l; return hasta(() => !!hoja(), 20); };

  return { r, radio, A, B, bfA, bfB, cerca, fiarse, ajustes, lista, boton, hoja, toast, limpia, envios, busca, pide };
}

// Escribe el resultado; con fallo, deja los registros
function fin(tag, r, mal) {
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log(tag + ' ' + JSON.stringify(r));
  if (mal.length) fs.writeFileSync(path.join(__dirname, 'last_logs_' + tag.toLowerCase() + '.txt'), logs.join('\n'));
  process.exit(0);
}
function muere(tag) { return (e) => { console.log(tag + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_' + tag.toLowerCase() + '.txt'), logs.join('\n')); process.exit(1); }; }
module.exports = { prepara, fin, muere, logs, sleep, hasta, click, updNativo };
