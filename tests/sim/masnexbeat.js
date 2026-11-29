// dueño 28-11: «Más sobre Nexbeat» en Ajustes → Seguridad y privacidad (versión, web, política) y la hoja de AGRADECIMIENTOS con los
// nombres de quienes probaron la app, en orden alfabético. Uso: node masnexbeat.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, seed) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
      if (seed) { try { Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k])); } catch (e) {} }
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => { const el = $(p, id); return el ? (el.textContent || '').trim() : ''; };
const qs = (p, sel) => p.win.document.querySelector(sel);
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts, { alerts: { battery: true }, vendor: 'google' }));
  radio.add(nA); nA.load();
  const A = await boot('A', nA, { nexo_welcome_done: '1', nexo_display_name: 'Tester' });
  const r = { build: path.basename(buildDir) };
  try { A.win.__nexoOpenSettings(); } catch (e) { r.err_open = String(e); }
  r.ajustes = await wait(() => !!qs(A, '.nx-set-row[data-sec="sec"]'), 10);
  click(A.win, qs(A, '.nx-set-row[data-sec="sec"]'));
  r.tarjeta = await wait(() => !!$(A, 'nexo-about-card'), 5) && /Más sobre Nexbeat/.test(txt(A, 'nexo-about-card'));
  r.en_seguridad = !!qs(A, '.nx-set-pane[data-sec="sec"] #nexo-about-card');
  r.botones = !!$(A, 'nexo-about-web') && !!$(A, 'nexo-about-privacy') && !!$(A, 'nexo-about-thanks');
  click(A.win, $(A, 'nexo-about-thanks'));
  r.hoja = await wait(() => !!$(A, 'nexo-thanks'), 5);
  // 3178 (dueño 29-11: «pulso Agradecimientos y no abre»): la hoja se abría DETRÁS de Ajustes (z-index 2147483640 < 2147483646).
  // Debe quedar encima de todo lo fijo que esté a la vista (z-index máximo y la última en el DOM: con z igual gana la última).
  const zOf = (el) => parseInt((el && el.style && el.style.zIndex) || '0', 10) || 0;
  const th = $(A, 'nexo-thanks');
  const otrosZ = Array.from(A.win.document.body.children).filter((el) => el !== th && el.style && el.style.position === 'fixed').map(zOf);
  r.z_hoja = zOf(th); r.z_max_otros = Math.max(0, ...otrosZ);
  const fijos = Array.from(A.win.document.body.children).filter((el) => el.style && el.style.position === 'fixed');
  r.encima = r.z_hoja >= r.z_max_otros && fijos[fijos.length - 1] === th;
  const names = Array.from(A.win.document.querySelectorAll('#nexo-thanks-list span')).map((x) => x.textContent);
  r.nombres = names.join(',');
  const want = ['Arzel', 'Austin', 'Brad', 'Cari', 'Cesar', 'Consuelo', 'Emmanuel', 'George', 'Giacomo', 'Ivan', 'Jennifer', 'Jonathan', 'Katy', 'Mario', 'Martin', 'Roberto', 'Serena', 'Victor', 'Viri', 'Yaelito', 'Yasser'];
  r.alfabetico_21 = names.length === 21 && names.join() === want.join();
  click(A.win, $(A, 'nexo-thanks-close'));
  r.cierra = await wait(() => !$(A, 'nexo-thanks'), 5);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  r.resultado = r.ajustes && r.tarjeta && r.en_seguridad && r.botones && r.hoja && r.encima && r.alfabetico_21 && r.cierra && !r.errores.length ? 'OK' : 'FALLO';
  console.log('MASNEXBEAT ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
