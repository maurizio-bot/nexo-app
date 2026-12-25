// F-150 (hoja aprobada por el dueño 25-12): «Cómo funciona el internet prestado». Los tres sitios desde donde se abre, tocando de verdad:
//  1 Ajustes → Seguridad y privacidad → «Más sobre Nexbeat»;  2 «Saber más» del aviso;  3 «Saber más» de la guía de bienvenida.
//  Se cierra con «Cerrar» y con atrás, sin cerrar lo de debajo. Los números que dice son los del código, no escritos a mano.
// Uso: node gwhoja.js <dir_build>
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
  const r = { prueba: 'gwhoja', build: path.basename(buildDir) };
  const leer = (f) => fs.readFileSync(path.join(__dirname, '../../src', f), 'utf8');
  const mb = (n) => { const m = leer('net/gw_topes.js').match(new RegExp(n + ' = (\\d+) \\* 1024 \\* 1024')); return m ? Number(m[1]) : NaN; };
  const bat = (n) => Number((leer('ui/ble_relay_conf.js').match(new RegExp('var ' + n + ' = (\\d+);')) || [])[1]);
  const hoja = () => $(A, 'nexo-gwhoja'), atras = () => A.win.__nexoHandleBack();
  // 1. Ajustes
  A.win.__nexoOpenSettings();
  await wait(() => !!qs(A, '.nx-set-row[data-sec="sec"]'), 10); click(A.win, qs(A, '.nx-set-row[data-sec="sec"]'));
  r.boton = await wait(() => /Cómo funciona el internet prestado/.test(txt(A, 'nexo-about-gw')), 5);
  click(A.win, $(A, 'nexo-about-gw')); r.abre = await wait(() => !!hoja(), 3);
  const T = txt(A, 'nexo-gwhoja').replace(/\s+/g, ' ');
  const mes = Number((leer('net/gw_cuenta.js').match(/DATOS_MES: (\d+) \* MB/) || [])[1]), veces = (n) => Number((leer('net/gw_topes.js').match(new RegExp(n + ' = (\\d+) \\* SRV')) || [])[1]);
  const dia = mb('SRV_BLOB_PER_DAY'), diaW = mb('SRV_WIFI_PER_DAY'), tot = veces('SRV_TOTAL_BLOB_PER_DAY') * dia, totW = veces('SRV_TOTAL_WIFI_PER_DAY') * diaW;
  r.gasta = T.includes('Un mensaje de texto gasta pocos kilobytes.') && T.includes('Para fotos, audios y archivos pequeños:') &&
    T.includes('Con tus datos: hasta ' + dia + ' MB al día por persona. En total, tu teléfono no presta más de ' + tot + ' MB al día ni de ' + mes + ' MB al mes.') &&
    T.includes('Con tu Wi-Fi: hasta ' + diaW + ' MB al día por persona, y ' + totW + ' MB al día en total.') && !/por hora|veces eso/.test(T);
  r.numeros = T.includes('con menos de ' + bat('LOW_BATTERY_PCT') + ' %, o de ' + bat('LOW_BATTERY_PCT_SAVER') + ' %') && T.includes('Tienes tus 25 MB del mes, y tus textos salen con un límite al día. Se quita en cuanto tu teléfono preste. Una cuenta nueva empieza así sus primeros 7 días.') && T.includes('Las fotos, audios y archivos pequeños, cuando tu teléfono preste.');
  r.apartados = ['Qué es', 'Cuánto gasta', 'Cuándo no presta', 'Si no has prestado'].every((x) => T.includes(x)) && T.includes('En roaming: no presta tus datos, para que no te cobren de más. Con Wi-Fi, sí.');
  r.cuenta_siempre = /^Tienes 25 MB para cuando los necesitesHas prestado 0 MB · Te han prestado 0 MB$/.test(txt(A, 'nexo-gwhoja-cta')); // sin que el nativo haya contestado
  r.sin_llaves = !!T && !/[{}]|<b>/.test(T);
  click(A.win, $(A, 'nexo-gwhoja-close')); r.cierra = !hoja();
  click(A.win, $(A, 'nexo-about-gw')); const abierta = !!hoja(); atras(); r.atras = abierta && !hoja() && !!$(A, 'nexo-about-card');
  for (let i = 0; i < 4 && $(A, 'nexo-settings-sheet'); i++) atras();
  // 2. el aviso
  // F-178: mi cuenta, arriba del todo, en los tres casos aprobados (nuevo, ha prestado, se le acabó); y el aviso, una vez
  const mbA = A.win.bleInterface.net.gw.mb, MB = 1048576, caso = (c) => { mbA.pide = (op) => Promise.resolve(op === 'archivoAviso' ? { ok: avisos++ === 0 } : null); mbA.oye({ cuenta: Object.assign({ mes: 2026 * 12 + 11 }, c) }); A.win.__nexoGwUi.hoja(); const x = txt(A, 'nexo-gwhoja-cta'), primero = !!hoja() && (qs(A, '#nexo-gwhoja .gc') || {}).id === 'nexo-gwhoja-cta'; atras(); return primero ? x : 'no va arriba: ' + x; };
  let avisos = 0;
  const c1 = caso({ tiene: 25 * MB, prestado: 0, usado: 0 }), c2 = caso({ tiene: 31.4 * MB, prestado: 14 * MB, usado: 8 * MB }), c3 = caso({ tiene: 9000, prestado: 3 * MB, usado: 28 * MB });
  r.cuenta_nuevo = c1 === 'Tienes 25 MB para cuando los necesitesHas prestado 0 MB · Te han prestado 0 MB'; r.cuenta_presto = c2 === 'Tienes 31 MB para cuando los necesitesHas prestado 14 MB · Te han prestado 8 MB';
  r.cuenta_fin = c3 === 'Ya usaste tu internet prestado de este mesEn cuanto tu teléfono preste, vuelves a tener. Si no, se renueva el 1 de enero. Tus mensajes de texto siguen saliendo.Has prestado 3 MB · Te han prestado 28 MB';
  if (!r.cuenta_nuevo || !r.cuenta_presto || !r.cuenta_fin) r.cuentas = [c1, c2, c3];
  A.win.__nexoGwUi.archivo(36000); r.fin_aviso = await wait(() => /^Ya usaste tu internet prestado de este mes/.test(txt(A, 'nx-gwaviso')), 3);
  click(A.win, $(A, 'nx-gwaviso-mas')); r.fin_mas = !!hoja() && !$(A, 'nx-gwaviso'); atras();
  A.win.__nexoGwUi.archivo(36000); await sleep(200); r.fin_una_vez = !$(A, 'nx-gwaviso');
  const rec = A.win.bleInterface.net.gw.rec; rec.recortado = true; let visto = 0; rec.visto = () => { visto++; };
  const avisa = () => A.win.dispatchEvent(new A.win.CustomEvent('nexo:gwlimite'));
  avisa(); const av = txt(A, 'nx-gwaviso');
  r.aviso = av.includes('Así funciona el internet prestado') && av.includes('basta con tener encendidos los datos o el Wi-Fi') && av.includes('con un límite al día') && av.includes('Cada mes tienes 25 MB para tus fotos, audios y archivos pequeños') && !/50 KB/.test(av);
  click(A.win, $(A, 'nx-gwaviso-mas')); r.aviso_mas = !!hoja() && !$(A, 'nx-gwaviso') && visto === 1; atras(); r.aviso_cierra = r.aviso_mas && !hoja();
  avisa(); atras(); r.aviso_atras = !$(A, 'nx-gwaviso') && visto === 2;
  // 3. la guía
  A.win.NEXO_welcome({ force: true }); await sleep(300);
  for (let i = 0; i < 15 && !qs(A, '#nexo-welcome-overlay .wel-mas'); i++) { const on = A.win.document.querySelectorAll('#nexo-welcome-overlay .wel-dot'); if (on[i]) click(A.win, on[i]); await sleep(60); }
  r.guia_boton = /Saber más/.test((qs(A, '#nexo-welcome-overlay .wel-mas') || {}).textContent || '');
  const antes = (qs(A, '#nexo-welcome-overlay .wel-title') || {}).textContent;
  qs(A, '#nexo-welcome-overlay .wel-mas').classList.add('nx-pressable', 'is-pressed'); // press.js se las pone al tocarlo: con ellas el botón no abría nada
  click(A.win, qs(A, '#nexo-welcome-overlay .wel-mas')); r.guia_abre = !!hoja(); atras();
  r.guia_sigue = r.guia_abre && !hoja() && !!$(A, 'nexo-welcome-overlay') && (qs(A, '#nexo-welcome-overlay .wel-title') || {}).textContent === antes;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const pide = ['boton', 'abre', 'gasta', 'numeros', 'apartados', 'sin_llaves', 'cierra', 'atras', 'cuenta_siempre', 'cuenta_nuevo', 'cuenta_presto', 'cuenta_fin', 'fin_aviso', 'fin_mas', 'fin_una_vez', 'aviso', 'aviso_mas', 'aviso_cierra', 'aviso_atras', 'guia_boton', 'guia_abre', 'guia_sigue'];
  r.resultado = pide.every((k) => r[k] === true) && !r.errores.length ? 'OK' : 'FALLO';
  if (r.resultado !== 'OK') r.vio = { hoja: T.slice(0, 900), aviso: av.slice(0, 500) };
  console.log('GWHOJA ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GWHOJA ' + JSON.stringify({ prueba: 'gwhoja', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
