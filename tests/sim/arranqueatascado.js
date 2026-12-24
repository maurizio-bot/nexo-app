// F-154 (dueño 24-12: tras actualizar, la app se quedó en la pantalla negra con el pulpo). El temporizador de seguridad quitaba #splash, que no
// existe (el pulpo es #splash-native), así que cualquier espera sin fin al arrancar lo dejaba puesto para siempre. La app real (dist):
//  A  el teléfono no contesta al leer los contactos: a los 15 s se quita el pulpo y se dice que no pudo iniciar; no se guarda, borra ni reinicia nada.
//     Contesta después: el aviso se va solo y la app abre con sus contactos.
//  B  el código de la app no carga (main.js): también se quita y se dice.
//  C  arranque normal: el pulpo se va y el aviso no sale nunca. D  teléfono nuevo con la portada puesta 17 s: el aviso no sale encima.
// Uso: node arranqueatascado.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logs = [];
process.on('unhandledRejection', (e) => logs.push('sin atender: ' + (e && e.message))); // en la página, un fallo sin atender no la cierra
class DL extends ResourceLoader {
  constructor(d, no) { super(); this.d = d; this.no = no; }
  fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) && !(this.no && this.no.test(f)) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no carga')); }
}
const LIBRETA = JSON.stringify({ contacts: [{ nexoId: 'nxaaaa1111', deviceUUID: 'nxaaaa1111', name: 'Ana' }, { nexoId: 'nxbbbb2222', deviceUUID: 'nxbbbb2222', name: 'Beto' }], removed: [] });
function abre(name, native, o) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const p = { name, native, t0: Date.now(), escrito: [] };
  p.win = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist'), o.no), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.HTMLElement.prototype.scrollTo = function () {};
      if (!o.nuevo) win.localStorage.setItem('nexo_welcome_done', '1');
      const pl = native.plugin(), w = Object.create(pl);
      ['saveToFile', 'deleteFile'].forEach((m) => { w[m] = (a) => { p.escrito.push(m + ' ' + (a && a.filename)); return pl[m](a); }; });
      if (o.contactos) w.loadFromFile = (a) => (a && a.filename === 'nexo_vault_contacts.json' ? o.contactos.then(() => pl.loadFromFile(a)) : pl.loadFromFile(a));
      win.Capacitor = { Plugins: { NexoBLE: w } };
    } }).window;
  return p;
}
const pulpo = (p) => { const s = p.win.document.getElementById('splash-native'); return !!s && s.style.opacity !== '0'; };
const aviso = (p) => { const a = p.win.document.getElementById('nexo-no-inicia'); return a ? a.textContent : ''; };
const hasta = async (c, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (c()) return true; await sleep(50); } return !!c(); };

(async () => {
  const r = { prueba: 'arranqueatascado' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const radio = new Radio();
  const tel = (n, i, libreta) => { const x = new NativePhone(n, 'CC:CC:CC:CC:CC:0' + i, Object.assign({}, opts, libreta ? {} : { bleUngranted: true })); radio.add(x); x.load(); if (libreta) x.files.set('nexo_vault_contacts.json', LIBRETA); return x; };
  let contesta; const espera = new Promise((s) => { contesta = s; });
  const A = abre('A', tel('A', 1, true), { contactos: espera }), B = abre('B', tel('B', 2, true), { no: /[\\/]app\.[^\\/]*\.js$/ }), C = abre('C', tel('C', 3, true), {}), D = abre('D', tel('D', 4, false), { nuevo: true });
  let avisoC = false; const mira = setInterval(() => { if (aviso(C)) avisoC = true; }, 50);
  await sleep(10000);
  ok('A0_antes_sigue_el_pulpo', pulpo(A) && !aviso(A)); ok('B0_antes_sigue_el_pulpo', pulpo(B) && !aviso(B));
  const n14 = A.escrito.length;
  await hasta(() => !pulpo(A) && !pulpo(B), 9000);
  ok('A1_se_quita_el_pulpo', !pulpo(A)); ok('A2_se_dice', /no pudo abrir.*No la desinstales/.test(aviso(A)), aviso(A));
  ok('B1_se_quita_el_pulpo', !pulpo(B)); ok('B2_se_dice', /no pudo abrir.*No la desinstales/.test(aviso(B)), aviso(B));
  ok('A3_libreta_intacta', A.native.files.get('nexo_vault_contacts.json') === LIBRETA && !A.escrito.some((x) => /vault/.test(x)) && !A.escrito.slice(n14).some((x) => /deleteFile/.test(x)), A.escrito);
  ok('B3_nada_escrito', B.escrito.length === 0 && B.native.files.get('nexo_vault_contacts.json') === LIBRETA, B.escrito);
  const caja = B.win.document.getElementById('nexo-no-inicia'), im = caja && caja.querySelector('svg image');
  ok('B4_con_el_pulpo', !!im && im.getAttribute('href') === 'assets/nexo_splash.jpg' && !/⚠/.test(aviso(B)));
  if (im) im.dispatchEvent(new B.win.Event('error'));
  ok('B5_sin_la_imagen_queda_el_texto', !!caja && !caja.querySelector('svg') && /no pudo abrir.*No la desinstales/.test(aviso(B)), aviso(B));
  contesta();
  ok('A4_abre_tarde', await hasta(() => A.win.NEXO && A.win.NEXO.initialized && !aviso(A) && !pulpo(A), 30000), aviso(A));
  ok('A5_con_sus_contactos', await hasta(() => A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row').length === 2, 10000), A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row').length);
  await sleep(Math.max(0, C.t0 + 18000 - Date.now())); clearInterval(mira);
  ok('C1_normal', !pulpo(C) && !avisoC && !!(C.win.NEXO && C.win.NEXO.initialized));
  ok('D1_portada_sin_aviso_encima', !!D.win.document.getElementById('nx-portada') && !aviso(D), aviso(D));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('ARRANQUEATASCADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_arranqueatascado.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ARRANQUEATASCADO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 600) })); process.exit(1); });
