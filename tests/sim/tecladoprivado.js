// D-3 (dueño 22-12): «Teclado privado» en Ajustes → Privacidad. Un teléfono (jsdom) con el plugin de mentira; la pantalla de Ajustes de verdad.
//  1 viene apagado y al nativo no se le pide nada · 2 al encenderlo se le pide al momento y se recuerda · 3 al reabrir la app se le vuelve a
//  pedir antes de escribir · 4 al apagarlo se le dice · 5 el texto no promete más: dice que cada teclado decide
//  6 el campo de escribir de la app (NexoWebView.java) aplica TecladoPrivado.opciones (lo que hace, en TecladoPrivadoTest.kt)
// Contraprueba (NEXOCHAT): FALLO (no hay interruptor).
// Uso: node tecladoprivado.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(50); } return false; };
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe')); } }
const pedidos = [];
async function boot(native, seed) {
  const plugin = native.plugin();
  plugin.setPrivateKeyboard = (a) => { pedidos.push(a.on === true); return Promise.resolve({ on: a.on === true }); };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: plugin } }; win.HTMLElement.prototype.scrollTo = function () {}; Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k])); },
  });
  for (let i = 0; i < 100 && !(dom.window.NEXO && dom.window.NEXO.initialized); i++) await sleep(100);
  await sleep(500);
  return dom.window;
}
const casilla = async (w) => { w.dispatchEvent(new w.CustomEvent('nexo:ui:settings', {})); await hasta(() => w.document.getElementById('nexo-read-receipts'), 3000); return w.document.getElementById('nexo-private-kb'); };
const pon = (w, box, v) => { box.checked = v; box.dispatchEvent(new w.Event('change', { bubbles: true })); };

(async () => {
  const r = { prueba: 'tecladoprivado' };
  const base = { nexo_display_name: 'Ana', nexo_welcome_done: '1', nexo_lang: 'es' };
  const radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { ioDelay: 5 }); radio.add(n); n.load();
  let w = await boot(n, base), box = await casilla(w);
  r.hay_interruptor = !!box;
  if (box) {
    r.viene_apagado = box.checked === false && pedidos.length === 0;
    pon(w, box, true);
    r.al_encender = await hasta(() => pedidos.length === 1 && pedidos[0] === true, 2000);
    const nota = box.closest('.nx-card').textContent;
    r.no_promete = /cada teclado decide/i.test(nota) && !/incógnito|nadie|garantiza/i.test(nota);
    const guardado = w.localStorage.getItem('nexo_private_kb');
    pedidos.length = 0;
    w = await boot(n, Object.assign({ nexo_private_kb: guardado }, base));
    r.al_reabrir = pedidos.length === 1 && pedidos[0] === true;
    box = await casilla(w);
    r.sigue_puesto = !!box && box.checked === true;
    pon(w, box, false);
    r.al_apagar = await hasta(() => pedidos.length === 2 && pedidos[1] === false, 2000) && w.localStorage.getItem('nexo_private_kb') !== '1';
  }
  const java = fs.readFileSync(path.join(__dirname, '../../android/app/src/main/java/com/nexo/app/NexoWebView.java'), 'utf8');
  const met = java.slice(java.indexOf('onCreateInputConnection(EditorInfo'), java.indexOf('private boolean onKeyboardContent'));
  r.nativo_lo_aplica = /outAttrs\.imeOptions\s*=\s*TecladoPrivado\.opciones\(outAttrs\.imeOptions\)/.test(met) && met.indexOf('TecladoPrivado') > met.indexOf('super.onCreateInputConnection');
  const malos = Object.keys(r).filter((k) => r[k] === false);
  r.resultado = malos.length ? 'FALLO' : 'OK'; if (malos.length) r.malos = malos;
  console.log('TECLADOPRIV ' + JSON.stringify(r));
  process.exit(malos.length ? 1 : 0);
})().catch((e) => { console.log('TECLADOPRIV ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
