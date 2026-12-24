// F-156 (dueño 24-12: tras actualizar, la app se quedó en la pantalla negra con el pulpo; «que el aviso salga por acción, no por tiempo»). Antes el
// temporizador de seguridad quitaba #splash, que no existe (el pulpo es #splash-native): cualquier espera sin fin lo dejaba para siempre. La app
// real (dist). Al abrir hay unos pasos y al final se ve la lista de chats; si uno no cumple, se dice:
//  A  los contactos no contestan y el teléfono sí (pregunta corta): 5 s desde el último paso, se comprueba, y a los 5 s más, aviso; no se guarda, borra ni reinicia nada. Contestan después: el
//     aviso se va solo y la app abre con sus contactos.
//  B  el código (main.js) no carga: aviso en menos de 1 s, con el pulpo de ojos en cruz; sin la imagen, solo el texto.
//  C  arranque normal: nunca.  D  teléfono nuevo con la portada puesta 9 s: tampoco.
//  E  una excepción al montar la app: aviso en menos de 1 s.
//  F  arranque lento que acaba (pasos de 3, 7 y 3 s, con el teléfono contestando): nunca.
//  G  la app montada pero la lista no llega a pintarse: aviso (antes: pantalla vacía).
//  H  el teléfono no contesta ni a los permisos: aviso, y no «dame permisos»; si contesta a los 16 s, abre.
//  I  el teléfono no contesta a nada: 5 s y la pregunta corta sin respuesta (1 s), aviso.
//  J  leer los contactos da error 4 veces: tras la tercera, aviso; nada guardado encima; a la quinta lee, se quita y abre con los contactos.
//  K  da error 2 veces y luego lee: sin aviso y con sus contactos (antes: lista vacía).  L  clave del cifrado perdida: abre y lo pregunta ella.
//  M  con un chat ya elegido y su historial sin contestar (la app se quedaba debajo del pulpo): se quita y se ve la app, sin aviso.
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
const nunca = new Promise(() => {}), tras = (ms) => new Promise((r) => setTimeout(r, ms));
// error: nº de veces que falla leer los contactos; mudo: tampoco contesta la pregunta corta; perdida: clave del cifrado perdida
// o: { nuevo, no (archivos que no cargan), lee: { archivo: promesa a esperar }, permisos: promesa, rompe }
function abre(name, native, o) {
  const vc = new VirtualConsole(), p = { name, native, t0: Date.now(), escrito: [], pasos: [], aviso: 0, falla: 0 };
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => {
    const x = a.map(String).join(' '); logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + x.substring(0, 250));
    const m = /^\[ARRANQUE\] (.+): \+\d+ ms$/.exec(x); if (m) p.pasos.push([m[1], Date.now()]);
    if (!p.falla && /no cargó|Error en NexoApp/.test(x)) p.falla = Date.now();
  }));
  p.win = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist'), o.no), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_NET_RELAYS = [];
      if (!o.nuevo) win.localStorage.setItem('nexo_welcome_done', '1');
      const pl = native.plugin(), w = Object.create(pl);
      ['saveToFile', 'deleteFile'].forEach((m) => { w[m] = (a) => { p.escrito.push(m + ' ' + (a && a.filename)); return pl[m](a); }; });
      w.loadFromFile = (a) => { const e = o.lee && a && o.lee[a.filename]; return e ? e.then(() => pl.loadFromFile(a)) : pl.loadFromFile(a); };
      if (o.error) { const lee = w.loadFromFile; let k = 0; w.loadFromFile = (a) => (a && a.filename === LIB && ++k <= o.error ? Promise.reject(new Error('Keystore no disponible')) : lee(a)); }
      if (o.chat) {
        const lee = w.loadFromFile; w.loadFromFile = (a) => (a && /aaaa1111/.test(a.filename) ? nunca : lee(a));
        let bi; Object.defineProperty(win, 'bleInterface', { configurable: true, get: () => bi, set: (x) => { bi = x; Promise.resolve().then(() => { p.elegido = true; x.openChat('nxaaaa1111'); }); } });
      }
      if (o.mudo) w.isAdvertising = () => nunca;
      if (o.perdida) w.atRestStatus = () => Promise.resolve({ active: false, perdida: true });
      if (o.permisos) w.checkBLEStatus = (a) => o.permisos.then(() => pl.checkBLEStatus(a));
      win.Capacitor = { Plugins: { NexoBLE: w } };
      if (o.rompe) { let v; Object.defineProperty(win, 'NEXO', { configurable: true, get: () => v, set: (x) => { v = x; Object.defineProperty(x, 'app', { configurable: true, get: () => null, set: () => { throw new Error('prueba: no se pudo montar'); } }); } }); }
      new win.MutationObserver(() => { if (!p.aviso && win.document.getElementById('nexo-no-inicia')) p.aviso = Date.now(); }).observe(win.document, { subtree: true, childList: true });
    } }).window;
  return p;
}
const pulpo = (p) => { const s = p.win.document.getElementById('splash-native'); return !!s && s.style.opacity !== '0'; };
const aviso = (p) => { const a = p.win.document.getElementById('nexo-no-inicia'); return a ? a.textContent : ''; };
const filas = (p) => p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row').length;
const hasta = async (c, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (c()) return true; await sleep(50); } return !!c(); };
const PIDE = /no pudo abrir.*No la desinstales/, LIB = 'nexo_vault_contacts.json', FIJ = 'nexo_ble_pinned.json';
// cuánto pasó desde el último paso cumplido antes del aviso
const desdePaso = (p) => { const a = p.pasos.filter((x) => x[1] <= p.aviso); return p.aviso && a.length ? p.aviso - a[a.length - 1][1] : -1; };

(async () => {
  const r = { prueba: 'arranqueatascado' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const radio = new Radio(); let i = 0;
  const tel = (n, libreta) => { const x = new NativePhone(n, 'CC:CC:CC:CC:CC:0' + (++i), Object.assign({}, opts, libreta ? {} : { bleUngranted: true })); radio.add(x); x.load(); if (libreta) x.files.set(LIB, LIBRETA); return x; };
  let contesta; const espera = new Promise((s) => { contesta = s; });
  // de dos en dos o tres: que la carga de la propia prueba no cuente como arranque lento
  const A = abre('A', tel('A', true), { lee: { [LIB]: espera } }), B = abre('B', tel('B', true), { no: /[\\/]app\.[^\\/]*\.js$/ });
  await hasta(() => A.aviso && B.aviso, 20000);
  ok('A1_sin_pulpo_y_se_dice', !pulpo(A) && PIDE.test(aviso(A)), aviso(A));
  r.A_ms = desdePaso(A); ok('A2_tras_comprobar_y_esperar_otra_vez', r.A_ms >= 9500 && r.A_ms <= 13000, r.A_ms);
  ok('A3_libreta_intacta', A.native.files.get(LIB) === LIBRETA && !A.escrito.some((x) => /vault/.test(x)), A.escrito);
  ok('B1_sin_pulpo_y_se_dice', !pulpo(B) && PIDE.test(aviso(B)), aviso(B));
  r.B_ms = B.falla ? B.aviso - B.falla : -1; ok('B2_al_momento', B.falla > 0 && B.aviso > 0 && Math.abs(r.B_ms) < 1000, r.B_ms);
  ok('B3_nada_escrito', B.escrito.length === 0 && B.native.files.get(LIB) === LIBRETA, B.escrito);
  const caja = B.win.document.getElementById('nexo-no-inicia'), im = caja && caja.querySelector('svg image');
  ok('B4_con_el_pulpo', !!im && im.getAttribute('href') === 'assets/nexo_splash.jpg' && !/⚠/.test(aviso(B)));
  if (im) im.dispatchEvent(new B.win.Event('error'));
  ok('B5_sin_la_imagen_queda_el_texto', !!caja && !caja.querySelector('svg') && PIDE.test(aviso(B)), aviso(B));
  const n = A.escrito.length; await sleep(1500);
  ok('A4_ni_borra_ni_reinicia', !A.escrito.slice(n).some((x) => /deleteFile|vault/.test(x)) && A.win.NEXO && !A.win.NEXO.initialized, A.escrito.slice(n));
  contesta();
  ok('A5_abre_tarde', await hasta(() => A.win.NEXO.initialized && !aviso(A) && !pulpo(A) && filas(A) === 2, 30000), [aviso(A), filas(A)]);

  const C = abre('C', tel('C', true), {}), D = abre('D', tel('D', false), { nuevo: true }), E = abre('E', tel('E', true), { rompe: true });
  const M = abre('M', tel('M', true), { chat: true });
  await hasta(() => E.aviso, 15000);
  r.E_ms = E.falla ? E.aviso - E.falla : -1; ok('E1_excepcion_al_momento', E.falla > 0 && E.aviso > 0 && Math.abs(r.E_ms) < 1000 && !pulpo(E) && PIDE.test(aviso(E)), [r.E_ms, aviso(E)]);
  const F = abre('F', tel('F', true), { permisos: tras(3000), lee: { [LIB]: tras(10000), [FIJ]: tras(13000) } }), G = abre('G', tel('G', true), { lee: { [FIJ]: nunca } }), H = abre('H', tel('H', true), { permisos: tras(16000) });
  await hasta(() => G.aviso && H.aviso, 25000);
  r.G_ms = desdePaso(G); ok('G1_lista_sin_pintar_se_dice', r.G_ms >= 9500 && r.G_ms <= 13000 && PIDE.test(aviso(G)), r.G_ms);
  ok('H1_no_contesta_se_dice', H.aviso > 0 && PIDE.test(aviso(H)));
  ok('F1_lento_pero_abre', await hasta(() => filas(F) === 2 && !pulpo(F), 20000), F.pasos.map((x) => x[0]));
  r.F_ms = (F.pasos.length ? F.pasos[F.pasos.length - 1][1] : 0) - F.t0; ok('F2_lento_de_verdad_y_sin_aviso', r.F_ms >= 12500 && !F.aviso, r.F_ms);
  await sleep(Math.max(0, H.t0 + 13000 - Date.now())); ok('H2_no_pide_permisos', !H.win.document.getElementById('nexo-perm-overlay') && PIDE.test(aviso(H)));
  ok('H3_contesta_tarde_y_abre', await hasta(() => filas(H) === 2 && !aviso(H) && !pulpo(H), 20000), [aviso(H), filas(H)]);
  r.M_pasos = M.pasos.map((x) => x[0]).join(); ok('M1_chat_sin_contestar_no_deja_el_pulpo', M.elegido && !pulpo(M) && !M.aviso && filas(M) === 2, [r.M_pasos, pulpo(M), !!M.aviso, filas(M)]);
  ok('C1_normal', !pulpo(C) && !C.aviso && filas(C) === 2 && C.win.NEXO.initialized);
  const I = abre('I', tel('I', true), { lee: { [LIB]: nunca }, mudo: true }), J = abre('J', tel('J', true), { error: 4 }), K = abre('K', tel('K', true), { error: 2 }), L = abre('L', tel('L', true), { error: 1e9, perdida: true });
  await hasta(() => J.aviso, 12000);
  ok('J1_error_se_dice', J.aviso > 0 && PIDE.test(aviso(J)), aviso(J));
  ok('J2_libreta_intacta', J.native.files.get(LIB) === LIBRETA && !J.escrito.some((x) => /vault_contacts/.test(x)), J.escrito);
  ok('J3_lee_despues_y_abre', await hasta(() => filas(J) === 2 && !aviso(J) && !pulpo(J), 15000), [aviso(J), filas(J)]);
  ok('J4_libreta_con_los_suyos', JSON.parse(J.native.files.get(LIB)).contacts.length === 2);
  await hasta(() => I.aviso, 15000); r.I_ms = desdePaso(I); ok('I1_mudo_se_dice_antes', r.I_ms >= 5500 && r.I_ms <= 9000, r.I_ms);
  ok('I2_queda_para_el_diagnostico', /no avanza tras «permisos»; el teléfono no contesta/.test(I.win.localStorage.getItem('nexo_arranque') || ''), I.win.localStorage.getItem('nexo_arranque'));
  ok('K1_error_pasajero_no_se_dice', filas(K) === 2 && !K.aviso && !pulpo(K), [filas(K), K.aviso]);
  ok('L1_clave_perdida_no_se_atasca', !!(L.win.NEXO && L.win.NEXO.initialized) && !pulpo(L) && !L.aviso && !!L.win.document.getElementById('nexo-atrest-lost') && L.native.files.get(LIB) === LIBRETA, [L.aviso, pulpo(L)]);
  await sleep(Math.max(0, D.t0 + 9000 - Date.now())); ok('D1_portada_sin_aviso_encima', !!D.win.document.getElementById('nx-portada') && !D.aviso);
  r.pasos_C = C.pasos.map((x, k) => x[0] + ' +' + (x[1] - (k ? C.pasos[k - 1][1] : C.t0))).join(', ');
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('ARRANQUEATASCADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_arranqueatascado.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ARRANQUEATASCADO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 600) })); process.exit(1); });
