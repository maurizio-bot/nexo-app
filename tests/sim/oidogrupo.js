// F-27 (dueño): en una llamada de GRUPO de voz con el altavoz, acercar el teléfono al oído pasa el sonido al auricular, como en la de dos. El sensor
// es nativo (PluginCalls.kt proxAuto; lo mira proximidad.js) y lo enciende la app al pedir el modo de audio con «ear». La app real (dist) y su pantalla
// de llamada de grupo; el estado de la llamada (gcall.state) lo pone la prueba y llega por el evento de siempre, nexo:gcall:
//  G1  voz con altavoz: se pide con «ear»; el botón Auricular y volver a Altavoz lo siguen pidiendo bien.
//  G2  videollamada: sin «ear» (taparla con la mano no apaga la pantalla).
//  G3  de voz con mi cámara encendida a mitad: deja de pedirlo; al apagarla vuelve, sin tocar el altavoz que elegí.
//  G4  al colgar se quita.
// Uso: node oidogrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
(async () => {
  const r = { prueba: 'oidogrupo', build: path.basename(buildDir) }, pedidos = [];
  const radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, ioDelay: 0, noTor: true });
  radio.add(n); n.load();
  const pl = n.plugin(), oCA = pl.callAudio;
  pl.callAudio = function (o) { pedidos.push(Object.assign({}, o)); return oCA.apply(this, arguments); };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized && win.bleInterface && win.bleInterface.gcall); i++) await sleep(100);
  const g = win.bleInterface.gcall, me = win.bleInterface.localNexoId;
  let st = null; g.state = () => st;
  const pinta = async (x) => { st = x && Object.assign({ dir: 'out', state: 'active', video: false, cameraOn: false, muted: false, screen: false, held: false, host: me, members: [me, 'nx0amigo01', 'nx0amigo02'], startedAt: Date.now(),
    legs: [{ nx: 'nx0amigo01', state: 'active' }, { nx: 'nx0amigo02', state: 'active' }] }, x); win.dispatchEvent(new win.CustomEvent('nexo:gcall', { detail: st })); await sleep(120); };
  const ult = () => pedidos[pedidos.length - 1] || {};
  const altavoz = async () => { const b = win.document.querySelector('#nexo-gcall-screen .gc-k-spk'); if (b) b.click(); await sleep(120); return !!b; };
  await pinta({ gid: 'gcprueba01' });
  r.G1_voz = ult().on === true && ult().speaker === true && ult().ear === true && ult().group === true;
  r.G1_auricular = await altavoz() && ult().speaker === false; r.G1_altavoz = await altavoz() && ult().speaker === true && ult().ear === true;
  const antes = pedidos.length; await pinta({ gid: 'gcprueba01' }); r.G1_no_repite = pedidos.length === antes;
  await pinta({ gid: 'gcprueba01', cameraOn: true }); r.G3_camara = ult().ear === false && ult().speaker === true;
  await pinta({ gid: 'gcprueba01' }); r.G3_vuelve = ult().ear === true && ult().speaker === true;
  await altavoz(); await pinta({ gid: 'gcprueba01', cameraOn: true }); r.G3_respeta_auricular = ult().speaker === false;
  await pinta(null); r.G4_colgar = ult().on === false && !ult().ear;
  await pinta({ gid: 'gcprueba02', video: true, cameraOn: true }); r.G2_video = ult().on === true && ult().ear === false;
  const ok = Object.keys(r).filter((k) => /^G\d/.test(k)).every((k) => r[k] === true);
  r.pedidos = pedidos.length; r.resultado = ok ? 'OK' : 'FALLO';
  console.log('OIDOGRUPO ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('OIDOGRUPO ' + JSON.stringify({ prueba: 'oidogrupo', resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
