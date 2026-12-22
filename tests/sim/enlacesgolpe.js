// S-21b (origen: advrafaga 3203): cada desconexión programaba su propio repintado de la cabecera del chat (_refreshLinkSubtitle + _fitContactName,
// 30-40 ms cada uno): al caerse 24 enlaces de golpe (apagar el Bluetooth) la pantalla se trababa ~1 s. La app real (dist) con un chat abierto:
//  G1  24 avisos de desconexión en 4 golpes de 6 → pocos repintados (≤ 5: uno por golpe como mucho, vaya lenta o no la máquina), no 24.
//  G2  el último estado queda pintado: el camino que cambia con el último aviso es el que se ve.
//  G3  un aviso suelto sigue pintando enseguida (≤ 200 ms).
// Uso: node enlacesgolpe.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}

(async () => {
  const r = { prueba: 'enlacesgolpe' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + (info || '')); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)); radio.add(nA); nA.load();
  const A = await boot('A', nA), w = A.win, bi = w.bleInterface, nx = 'nxg0lpe001';
  w.vaultSaveContacts([{ nexoId: nx, deviceUUID: nx, name: 'Golpe' }]);
  w.NEXO.app.activeContact = { nexoId: nx, name: 'Golpe' };
  let via = 'bluetooth', n = 0; const real = bi.linkOf.bind(bi);
  bi.linkOf = (cid, vista) => { if (cid === nx && vista === true) { n++; return via; } return real(cid, vista); };
  bi.isWaking = () => false;
  const avisa = (ev, d) => w.dispatchEvent(new w.CustomEvent(ev, { detail: d }));
  const titulo = () => (w.document.getElementById('chat-contact-subtitle') || {}).title;
  avisa('nexo:ble:linkChange', { nexoId: nx }); await sleep(400); const antes = titulo();
  n = 0;
  for (let i = 0; i < 24; i++) { if (i === 23) via = 'internet'; avisa('nexo:ble:deviceDisconnected', { deviceId: 'AA:00:00:00:00:' + (10 + i) }); if (i % 6 === 5) await sleep(5); }
  await sleep(500);
  ok('G1_pocos_repintados', n >= 1 && n <= 5, 'repintados=' + n);
  ok('G2_ultimo_estado_pintado', !!antes && titulo() !== antes, antes + ' → ' + titulo());
  n = 0; via = 'bluetooth'; avisa('nexo:ble:linkChange', { nexoId: nx }); await sleep(200);
  ok('G3_uno_suelto_enseguida', n >= 1 && titulo() === antes, 'repintados=' + n + ' ' + titulo());
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('ENLACESGOLPE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_enlacesgolpe.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ENLACESGOLPE ' + JSON.stringify({ prueba: 'enlacesgolpe', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
