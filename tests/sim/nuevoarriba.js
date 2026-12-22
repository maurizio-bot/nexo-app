// Encargo del dueño (22-12): TODO contacto que la persona agrega, por cualquier camino, sale arriba de la lista y parpadeando hasta el primer
// mensaje o hasta abrir su chat (solo pasaba con los de una tarjeta compartida). La app real (dist):
//  N1  agregado por Bluetooth (el «+» de uno, el otro acepta): en los dos teléfonos.
//  N2  solicitud por NEXO ID aceptada a mano. N3 aceptación de mi solicitud con el código de su invitación (entra sola).
//  N4  alguien que me escribió y acepto (sin mensaje guardado todavía).
//  N5  los miembros de un grupo que entran solos NO salen como nuevos. N6 lo recuperado por Fénix o la copia, tampoco.
//  N7  fijado: sigue primero. N8 abrir su chat lo quita. N9 el primer mensaje (mío o suyo) lo quita.
//  N10 el parpadeo se ve sin haber abierto antes la hoja de compartir (el estilo ya está cargado).
//  N11 el texto de debajo del nombre sale en el idioma del teléfono.
// Uso: node nuevoarriba.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, antes) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; if (antes) antes(win); } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const found = (p) => Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).map((d) => d.textContent.replace('+', '').trim());
const contacts = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).map((e) => e.textContent);
async function scanFor(p, s) { for (let i = 0; i < s * 10; i++) { await sleep(100); if (found(p).length) return true; if (!p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); } return false; }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
(async () => {
  const r = { prueba: 'nuevoarriba' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + (info || '')); };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const w = A.win, bi = w.bleInterface, idA = bi.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const de = (p, nx) => p.win.bleInterface.getContacts().find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
  const filas = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).map((x) => ({ n: (x.querySelector('.ble-contact-name') || {}).textContent, nuevo: x.classList.contains('ble-contact-new'), t: x.textContent }));
  const fila = (p, n) => filas(p).find((x) => x.n === n) || {};
  const primera = (n) => wait(() => { const f = filas(A)[0]; return !!f && f.n === n && f.nuevo === true; }, 6);
  const sin = (n) => wait(() => fila(A, n).nuevo === false, 6);
  const acepta = (id) => bi.acceptRequest(id).catch((e) => logs.push('acepta ' + id + ': ' + (e && e.message)));
  const close = (p) => { if (p.win.document.getElementById('ble-panel').classList.contains('active')) p.win.bleInterface.togglePanel(); };
  const pk = async () => { const k = await w.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); return Buffer.from(await w.crypto.subtle.exportKey('raw', k.publicKey)).toString('base64'); };
  // un contacto de antes, con un mensaje de ahora mismo: lo nuevo tiene que salir por encima de él
  bi.addSharedContacts([{ nexoId: 'NXVIEJ0001', name: 'Viejo', publicKey: await pk() }], null, { quiet: true });
  bi._noteContactAt('nxviej0001', 'hola', Date.now());

  // N1: Bluetooth
  bi.togglePanel(); await scanFor(A, 40); click(w, w.document.querySelector('#ble-new-device > div button')); await sleep(1000); close(A);
  B.win.bleInterface.togglePanel(); await scanFor(B, 40); click(B.win, B.win.document.querySelector('#ble-new-device > div button')); await sleep(1000); close(B);
  const los2 = (await wait(() => de(A, idB), 30)) && (await wait(() => de(B, idA), 30));
  const par = () => filas(A).filter((x) => x.n === 'B' || x.n === 'Viejo'); await wait(() => { const f = par(); return f.length === 2 && f[0].n === 'B'; }, 6); const f1 = par();
  ok('N1_bluetooth_A', los2 && f1.length === 2 && f1[0].n === 'B' && f1[0].nuevo === true && f1[1].nuevo === false, JSON.stringify(f1).slice(0, 300));
  ok('N1_bluetooth_B', los2 && await wait(() => fila(B, 'A').nuevo === true, 6), JSON.stringify(filas(B)).slice(0, 200));
  // N10: la animación está en los estilos cargados, sin abrir la hoja de compartir
  const css = Array.from(w.document.querySelectorAll('style')).map((s) => s.textContent).join('') + fs.readdirSync(path.join(buildDir, 'dist'), { recursive: true }).filter((f) => /\.css$/.test(f)).map((f) => fs.readFileSync(path.join(buildDir, 'dist', f), 'utf8')).join('');
  ok('N10_parpadeo_cargado', !w.document.getElementById('nexo-share-styles') && /\.ble-contact-new\s*\{[^}]*animation/.test(css) && /@keyframes nexoNewContact/.test(css));
  // N8: abrir su chat lo quita
  bi.openChat(idB); await sleep(600); w.dispatchEvent(new w.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300);
  ok('N8_abrir_el_chat_lo_quita', (await sin('B')) && !(de(A, idB) || {}).isNewShared);

  // N2: solicitud por NEXO ID que llega por internet y acepto a mano
  bi._onNetRequest({ id: 'nxpedid002', pk: await pk(), name: 'Pide', kind: 'req' });
  await acepta('nxpedid002');
  ok('N2_solicitud_aceptada', await primera('Pide'), JSON.stringify(filas(A)).slice(0, 300));
  // N3: mi solicitud con el código de su invitación: su «sí» lo agrega
  const pk3 = await pk(), dig3 = 'K7F3Q9WZ';
  w.localStorage.setItem('nexo_req_out', JSON.stringify([{ id: 'nxinvit003', at: Date.now(), ic: dig3 }]));
  bi._onNetRequest({ id: 'nxinvit003', pk: pk3, name: 'Invita', kind: 'acc', ic: dig3, sgOk: true });
  ok('N3_invitacion', await primera('Invita'), JSON.stringify(filas(A)).slice(0, 300));
  // N4: me escribió sin ser contacto; lo acepto
  bi._msgRequest('nxescri004', 'Escribe', await pk(), () => {}, 'm4'); await acepta('nxescri004');
  ok('N4_me_escribio', await primera('Escribe'), JSON.stringify(filas(A)).slice(0, 300));
  // N5: miembro de un grupo (entra solo, como lo hace groups.js al recibir el grupo)
  bi.addSharedContacts([{ nexoId: 'NXGRUP0005', name: 'Miembro', publicKey: await pk() }], 'nxviej0001', { quiet: true });
  ok('N5_miembro_de_grupo_no', await sin('Miembro'));
  // N9: el primer mensaje lo quita
  bi._noteContactAt('nxescri004', 'hola', Date.now());
  ok('N9_primer_mensaje_lo_quita', await sin('Escribe'));
  // N7: un fijado sigue por encima de los nuevos
  const filaDom = (n) => Array.from(w.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === n);
  const mas = filaDom('Viejo') && filaDom('Viejo').querySelector('.ble-contact-avatar'); if (mas) click(w, mas); await sleep(200);
  const fijar = Array.from(w.document.querySelectorAll('.ble-contact-menu *')).find((x) => /^(Fijar|Pin)$/.test((x.textContent || '').trim())); if (fijar) click(w, fijar);
  const pr = () => filas(A).slice(0, 2);
  ok('N7_fijado_sigue_primero', !!fijar && await wait(() => { const f = pr(); return f[0].n === 'Viejo' && f[1] && f[1].nuevo === true; }, 6), 'fijar=' + !!fijar + ' ' + JSON.stringify(pr()).slice(0, 200));
  // N11: idioma
  const debajo = fila(A, 'Pide').t || '';
  ok('N11_texto_en_su_idioma', /^en/i.test(w.navigator.language) ? /New contact/.test(debajo) && !/Nuevo contacto/.test(debajo) : /contacto/.test(debajo), w.navigator.language + ' ' + debajo.slice(0, 80));
  // N6: recuperado por Fénix / la copia
  global.window = global.window || global;
  const CD = await require('./srcmod').importSrc('fenix/cuenta_datos.js').catch((e) => ({ err: String(e) }));
  const rec = CD.cuentaContactosRecuperados ? CD.cuentaContactosRecuperados({ contacts: [{ nexoId: 'NXPEDID002', name: 'Pide', isNewShared: true }] }, Date.now()) : null;
  ok('N6_recuperado_no', !!rec && rec.length === 1 && !rec[0].isNewShared, JSON.stringify(rec || CD.err).slice(0, 200));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('NUEVOARRIBA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_nuevoarriba.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('NUEVOARRIBA ' + JSON.stringify({ prueba: 'nuevoarriba', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
