// F-10 (dueño): en la videollamada de GRUPO, la baldosa de quien no se oye dice POR QUÉ. Antes decía «Llamando…» aunque ya hubiera contestado y
// no hubiera camino hasta él (su red y la mía no se dejan conectar y nadie puede hacer de puente), se hubiera ido o se le oyera por un puente; la
// lista de la llamada de voz sí lo decía. La app real (dist) y su pantalla; el estado (gcall.state) lo pone la prueba y llega por nexo:gcall:
//  B1  sin camino: «Sin conexión con X», y si se arregla se quita;  B2  por un puente: «A través de Y» (y «sin verificar» si toca);
//  B3  sin señal, no contestó, salió, y el puente que tiene que actualizar;  B4  el que todavía suena sigue en «Llamando…» y con «Cancelar»;
//  B5  la lista de la llamada de voz dice lo mismo que antes.
// Uso: node baldosamotivo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
(async () => {
  const r = { prueba: 'baldosamotivo', build: path.basename(buildDir) };
  const radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, ioDelay: 0, noTor: true });
  radio.add(n); n.load();
  const pl = n.plugin();
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized && win.bleInterface && win.bleInterface.gcall); i++) await sleep(100);
  const g = win.bleInterface.gcall, me = win.bleInterface.localNexoId;
  let st = null; g.state = () => st;
  const pinta = async (x) => { st = x && Object.assign({ dir: 'out', state: 'active', video: false, cameraOn: false, muted: false, screen: false, held: false, host: me, members: [me, 'nx0amigo01', 'nx0amigo02'], startedAt: Date.now(),
    legs: [{ nx: 'nx0amigo01', state: 'active' }, { nx: 'nx0amigo02', state: 'active' }] }, x); win.dispatchEvent(new win.CustomEvent('nexo:gcall', { detail: st })); await sleep(120); };
  const X = 'nx0amigo01', Y = 'nx0amigo02';
  const con = (l, video) => pinta({ gid: 'gcprueba01', video: video !== false, cameraOn: video !== false, legs: [Object.assign({ nx: X }, l), { nx: Y, state: 'active', peerCam: false }] });
  const dice = (nx) => ((win.document.querySelector('#nexo-gcall-screen .gcs-tile[data-nx="' + nx + '"] .gcs-pst') || {}).textContent || '').trim();
  const nombre = (nx) => ((win.document.querySelector('#nexo-gcall-screen .gcs-tile[data-nx="' + nx + '"] .gcs-pname') || {}).textContent || '').trim();
  const v = {};
  await con({ state: 'noroute' }); const nX = nombre(X), nY = nombre(Y); v.sinruta = dice(X); v.otra = dice(Y);
  r.B1_sin_ruta = !!nX && v.sinruta === 'Sin conexión con ' + nX && v.otra === 'Cámara apagada';
  await con({ state: 'active', peerCam: false }); r.B1_se_quita = dice(X) === 'Cámara apagada';
  await con({ state: 'relay', via: Y }); v.puente = dice(X); await con({ state: 'relay', via: Y, unv: true }); v.puente_sv = dice(X);
  r.B2_puente = v.puente === 'A través de ' + nY && v.puente_sv === 'A través de ' + nY + ' · sin verificar';
  v.otros = []; for (const s of ['lost', 'noanswer', 'gone']) { await con({ state: s }); v.otros.push(dice(X)); }
  await con({ state: 'waiting', oldvia: Y }); v.otros.push(dice(X));
  r.B3_otros = v.otros.join('|') === 'Sin señal|No contestó|Salió|Sin conexión segura: que actualice Nexbeat ' + nY;
  await con({ state: 'inviting' }); r.B4_suena = dice(X) === 'Llamando…' && !!win.document.querySelector('.gcs-tile[data-nx="' + X + '"] .gcs-cancel');
  await con({ state: 'noroute' }, false); v.lista = (win.document.getElementById('nexo-gcall-screen') || {}).textContent || '';
  r.B5_lista = v.lista.indexOf('Sin conexión con ' + nX) >= 0; v.lista = v.lista.slice(0, 160); r.vio = v;
  const ok = Object.keys(r).filter((k) => /^B\d/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BALDOSAMOTIVO ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BALDOSAMOTIVO ' + JSON.stringify({ prueba: 'baldosamotivo', resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
