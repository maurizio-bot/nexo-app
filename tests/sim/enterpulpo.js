// Dueño 06-12:
//  E1  el Enter del teclado en el cuadro del mensaje NO envía: hace salto de línea (no se cancela el Enter; el texto queda); el teclado
//      muestra la tecla de salto de línea (enterkeyhint="enter"). Solo envía el botón azul.
//  P1  deslizar hacia abajo en la lista de chats: se abre el hueco con el pulpo (6 tentáculos dibujados) y al estirar más los tentáculos
//      se alargan (derechitos hacia abajo)
//  P2  al soltar: queda girando con «Actualizando…»; al terminar (≤ 1,5 s) el hueco se cierra y el pulpo desaparece
//  P3  (dueño 06-12) ojos huecos del color de la pantalla: oscuros en modo oscuro, claros en modo sol; el pulpo (degradado) con sus
//      colores originales en los dos (el modo sol no lo toca)
// Uso: node enterpulpo.js builds/wip
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }

(async () => {
  const r = { prueba: 'enterpulpo' };
  const radio = new Radio();
  const native = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, pace: [15, 15], ioDelay: 25 });
  radio.add(native); native.load();
  const vc = new VirtualConsole();
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window, doc = win.document;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);

  // E1
  const inp = doc.getElementById('message-input');
  let sent = 0; const orig = win.NEXO.app.sendMessage; win.NEXO.app.sendMessage = function() { sent++; return orig.apply(this, arguments); };
  inp.value = 'hola';
  const ke = new win.KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true });
  inp.dispatchEvent(ke);
  await sleep(300);
  r.E1_enter_no_se_cancela = ke.defaultPrevented === false;
  r.E1_enter_no_envia = sent === 0 && inp.value === 'hola';
  r.E1_tecla_salto_de_linea = inp.getAttribute('enterkeyhint') === 'enter';

  // P1
  const cv = doc.getElementById('contacts-view');
  const touch = (type, y) => { const ev = new win.Event(type, { bubbles: true }); Object.defineProperty(ev, 'touches', { value: y === null ? [] : [{ clientY: y }] }); cv.dispatchEvent(ev); };
  const len = (b) => { const ys = [...b.querySelectorAll('.nx-pp-t path')].flatMap((p) => ((p.getAttribute('d') || '').match(/-?\d+(\.\d+)?/g) || []).filter((_, k) => k % 2 === 1).map(Number)); return Math.max(...ys) - Math.min(...ys); };
  touch('touchstart', 100); touch('touchmove', 140);
  const box = cv.querySelector('.nx-pulpo-pull');
  r.P1_hueco_con_pulpo = !!box && box === cv.firstElementChild && parseFloat(box.style.height) > 0 && box.querySelectorAll('.nx-pp-t path').length === 6;
  const l1 = box ? len(box) : 0;
  touch('touchmove', 260);
  const l2 = box ? len(box) : 0;
  r.P1_se_estiran_hacia_abajo = l2 > l1 * 1.5 && parseFloat(box.style.height) > 60 && /Suelta/.test(box.textContent);
  // P2
  touch('touchend', null);
  r.P2_gira_cargando = /Actualizando/.test(box.textContent) && box.isConnected;
  await sleep(1600);
  r.P2_desaparece = !box.isConnected && !cv.querySelector('.nx-pulpo-pull');

  // P3
  const pullBox = () => { touch('touchstart', 100); touch('touchmove', 200); return cv.querySelector('.nx-pulpo-pull'); };
  const lum = (c) => { const m = String(c).match(/\d+(\.\d+)?/g) || []; if (/^#/.test(c)) { let h = c.slice(1); if (h.length === 3) h = h.split('').map((x) => x + x).join(''); return parseInt(h.slice(0, 2), 16) + parseInt(h.slice(2, 4), 16) + parseInt(h.slice(4, 6), 16); } return (+m[0]) + (+m[1]) + (+m[2]); };
  const stops = (b) => [...b.querySelectorAll('stop')].map((x) => x.getAttribute('stop-color')).join(',');
  const b1 = pullBox(); const ojoOsc = b1.querySelector('.nx-pp-ojo').getAttribute('fill'), st1 = stops(b1); touch('touchend', null); await sleep(400);
  win.__nexoSol.setModoSol('claro'); await sleep(400);
  cv._nxPullAt = 0;
  const b2 = pullBox(); await sleep(200); const ojoSol = b2.querySelector('.nx-pp-ojo').getAttribute('fill'), st2 = stops(b2); touch('touchend', null);
  r.P3_ojos_oscuros_en_oscuro = lum(ojoOsc) < 150;
  r.P3_ojos_claros_al_sol = lum(ojoSol) > 500;
  r.P3_pulpo_colores_originales = st1 === '#4cc6ff,#6a4cff' && st2 === st1;
  if (!(r.P3_ojos_oscuros_en_oscuro && r.P3_ojos_claros_al_sol)) r.ojos = ojoOsc + ' / ' + ojoSol + ' / ' + st2;
  win.__nexoSol.setModoSol('oscuro');

  const ok = Object.keys(r).filter((k) => k !== 'prueba' && k !== 'ojos').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ENTERPULPO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ENTERPULPO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
