// FÉNIX FASE 3 (dueño 05-12, APROBADO: «seguro, pero tan rápido e intuitivo como la primera instalación»; docs/FENIX.md §Fase 3 puntos
// 1, 2, 3 y 6): reinstalar en el MISMO teléfono (sin datos de la app; lo que sobrevive es el almacenamiento del teléfono: Documentos y
// Google Block Store) y volver con la cuenta.
//  Dueño 07-12: la copia ya NO se ofrece sola; interruptor «Copia en este teléfono» en Ajustes → Copia de seguridad (apagado por
//  defecto) y lugar AUTOMÁTICO (Documentos/Nexbeat, sin selector).
//  C1  A (sin servicios de Google) agrega a B: NO se le ofrece nada. En Ajustes, el interruptor está APAGADO; al encenderlo se pide la
//      contraseña (hoja AL FRENTE).
//  C2  contraseña corta / distinta no se acepta; con una buena, la copia se crea SOLA en Documents/Nexbeat/Nexbeat-cuenta.nexbeat (sin
//      abrir ningún selector) y el interruptor queda encendido; el archivo no lleva nada en claro (ni nombres ni claves) y se abre con la
//      contraseña (AES-256-GCM + PBKDF2-SHA256, 600 000 iter.).
//  C3  A agrega a C → la copia se REFRESCA sola (sin volver a pedir la contraseña) y ya trae a C.
//  C4  el usuario borra el archivo → al cambiar la cuenta se crea otro solo, sin aviso; sin dónde escribir (memoria llena) → aviso «ya no
//      se actualiza» (al frente) y «Crearla de nuevo» la vuelve a crear.
//  C5  apagar el interruptor → se borra el archivo y deja de actualizarse (un cambio de la cuenta no escribe nada) y el aviso no sale
//      aunque llegue el evento; encenderlo otra vez la crea de nuevo.
//  R1  A se reinstala (mismo almacenamiento, sin datos de la app): la portada trae «Crear cuenta» y «Ya tengo cuenta».
//  R2  «Ya tengo cuenta» sin Google → selector (un toque) → contraseña MALA: no abre y no escribe nada (ni NEXO ID, ni identidad, ni contactos).
//  R3  contraseña buena → la app arranca YA como A (mismo NEXO ID, misma identidad, B y C en contactos), sin la guía de la primera vez;
//      el interruptor sigue encendido. Si el archivo de la instalación anterior ya no se puede reescribir, se crea uno nuevo y se sigue.
//  R4  tras recuperar, A2 y B siguen hablando cifrado (kx con «rs»: sesiones nuevas del protocolo 2) en los dos sentidos.
//  T1  copia ALTERADA (un byte de la cuenta cifrada) con la contraseña buena: GCM la rechaza, «dañada», nada escrito.
//  G1  G (con Google) agrega a B: sin PIN de Fénix ni guardianes NADA va a Google (3247, decisión E) y Ajustes pide protegerla; con su PIN, Block Store guarda
//      la cuenta con candado (entradas ≤ 4 KB).
//  G2  G se reinstala → «Ya tengo cuenta» → su PIN de Fénix → vuelve con su cuenta SIN selector.
//  G3  (punto 6) G se reinstala otra vez y toca «Crear cuenta»: «Había una cuenta en este teléfono; ya no se podrá recuperar desde
//      aquí. ¿Seguir?» (al frente); «Volver» no toca nada; «Seguir» borra los restos y crea una cuenta NUEVA.
//  G4  teléfono sin restos: «Crear cuenta» no pregunta nada.
//  H1  cuenta grande (300 contactos) con Google, con el interruptor encendido, sin PIN ni guardianes: NADA va a Google (3247, E);
//      la copia del teléfono, sí.
//  H2  reinstalar → «Ya tengo cuenta» → selector → su contraseña (3247, decisión E: sin PIN ni guardianes la llave ya no va a Google)
//      → abre con los 300 contactos.
// Uso: node copiacuenta.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true, noTor: true, alerts: { battery: false }, vendor: 'google' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
function boot(name, native, seed) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; /* solo Bluetooth (sin relés de internet) */ win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.confirm = () => true;
      if (seed) Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k]));
    },
  });
  return { name, native, win: dom.window, get bi() { return dom.window.bleInterface; } };
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10 || 0.1; } catch (e) {} await sleep(250); } return null; }
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => (($(p, id) || {}).textContent || '');
const ready = (p) => waitFor(() => p.win.NEXO && p.win.NEXO.initialized && p.bi && p.bi.localNexoId, 60000);
const json = (nat, f) => { try { return JSON.parse(nat.files.get(f) || 'null'); } catch (e) { return null; } };
const nx = (p) => String((p.bi && p.bi.localNexoId) || '').toLowerCase();
const contactos = (p) => (typeof p.win.vaultLoadContacts === 'function' ? p.win.vaultLoadContacts() || [] : []).map((c) => String(c.nexoId || c.deviceUUID).toLowerCase());
function type(p, id, v) { const i = $(p, id); if (!i) return false; i.value = v; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); return true; }
// ¿Queda AL FRENTE? Hijo directo de <body> y por encima de toda otra capa fija visible (z-index mayor, o igual y después en el DOM);
// los avisos breves (toasts) no cuentan: pasan por encima de todo unos segundos
function alFrente(p, id) {
  const d = p.win.document, el = d.getElementById(id); if (!el || el.parentNode !== d.body) return false;
  const cs = (e) => p.win.getComputedStyle(e), z = (e) => parseInt(cs(e).zIndex, 10) || 0;
  const zi = z(el); if (cs(el).position !== 'fixed') return false;
  return [...d.body.children].filter((e) => e !== el && !/(^| )nx-aviso( |$)/.test(e.className || '') && !/^rem-(toasts|status)$/.test(e.id) && cs(e).position === 'fixed' && cs(e).display !== 'none' && cs(e).visibility !== 'hidden')
    .every((e) => z(e) < zi || (z(e) === zi && (e.compareDocumentPosition(el) & 4)));
}
async function addFound(p, name) {
  let add = null;
  if (p.bi.isScanning) { click(p, $(p, 'ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.bi.isScanning) click(p, $(p, 'ble-scan-btn')); }
  click(p, add); await sleep(2000);
  return !!add;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function openChatWith(p, name) {
  const fila = () => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  await waitFor(() => !!fila(), 20000);
  const row = fila(); click(p, row); await sleep(600); return !!row;
}
async function sendText(p, t) { const i = $(p, 'message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p, $(p, 'send-btn')); }
// Abre el archivo de la copia aquí, con WebCrypto de Node (el formato de copia_cripto.js), para comprobar lo que guarda
async function abrirDoc(texto, pass) {
  const s = webcrypto.subtle, o = JSON.parse(texto), b = (x) => Buffer.from(x, 'base64');
  const aad = (parte, kdf) => Buffer.from('nexbeat-copia|v1|' + parte + '|' + o.nx + (kdf ? '|' + kdf.it + '|' + kdf.sal : ''));
  const P = await s.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b(o.kdf.sal), iterations: o.kdf.it }, await s.importKey('raw', Buffer.from(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']), 256);
  const D = await s.decrypt({ name: 'AES-GCM', iv: b(o.wp.iv), additionalData: aad('wp', o.kdf) }, await s.importKey('raw', P, 'AES-GCM', false, ['decrypt']), b(o.wp.ct));
  const pt = await s.decrypt({ name: 'AES-GCM', iv: b(o.iv), additionalData: aad('cuenta', o.kdf) }, await s.importKey('raw', D, 'AES-GCM', false, ['decrypt']), b(o.ct));
  return { o, acc: JSON.parse(Buffer.from(pt).toString()) };
}
const PASS = 'mi-clave-larga-1';
// Ajustes → Copia de seguridad: el interruptor
async function abrirAjustes(p) { p.win.__nexoOpenSettings(); await waitFor(() => !!$(p, 'nexo-copia-on'), 10000); return $(p, 'nexo-copia-on'); }
function cerrarAjustes(p) { const s = $(p, 'nexo-settings-sheet'); if (s) s.remove(); }
function tocarInterruptor(p, on) { const b = $(p, 'nexo-copia-on'); if (!b) return false; b.checked = on; b.dispatchEvent(new p.win.Event('change', { bubbles: true })); return true; }
async function encender(p, pass) {
  await abrirAjustes(p); tocarInterruptor(p, true);
  await waitFor(() => !!$(p, 'nx-copia-p1'), 10000);
  type(p, 'nx-copia-p1', pass); type(p, 'nx-copia-p2', pass); click(p, $(p, 'nx-copia-ok'));
  const ok = await waitFor(() => !!$(p, 'nx-copia-fin'), 20000);
  click(p, $(p, 'nx-copia-fin')); await sleep(200);
  const on = !!($(p, 'nexo-copia-on') || {}).checked; cerrarAjustes(p);
  return !!ok && on;
}
const rutaDe = (tel, uri) => tel.rutas.get(uri) || '';
// Lo que la app crea sola al abrirse (identidad y protocolo 2 nuevos) se fotografía antes; «nada escrito» = sin NEXO ID ni contactos y
// la identidad y el protocolo 2 sin tocar
const foto = (nat) => ESCRITOS.map((f) => nat.files.get(f) || '').join('\n');
const sinEscribir = (nat, antes) => !nat.files.has('nexo_advertising_id.json') && !nat.files.has('nexo_vault_contacts.json') && foto(nat) === antes && !nat.bleAsked;
const lsDe = (p) => { const o = {}; for (let i = 0; i < p.win.localStorage.length; i++) { const k = p.win.localStorage.key(i); o[k] = p.win.localStorage.getItem(k); } return o; };
// En Android la app se reinicia (location.reload) tras escribir la cuenta; aquí se vuelve a arrancar con lo guardado
// Desinstalar: la app (y su parte nativa) deja de existir en ese teléfono; lo que queda es su almacenamiento (opts.telefono). Fuera de
// alcance de todos para siempre (también de los que lleguen después) y sin sus enlaces. PORQUÉ así: la parte nativa vieja seguía
// contestando como una app cerrada (en el teléfono real ya no existe); y Radio.block va por NOMBRE: las reinstalaciones se llaman distinto.
function desinstalar(radio, nat) {
  nat.destroyActivity();
  if (!radio.gone) { radio.gone = new Set(); const ir = radio.inRange.bind(radio); radio.inRange = (a, b) => !(radio.gone.has(a) || radio.gone.has(b)) && ir(a, b); }
  radio.gone.add(nat); radio.phones.forEach((x) => { if (x !== nat) radio.block(nat, x); });
}
async function reinicio(p, nat, name) {
  const ok = await waitFor(() => logs.some((l) => new RegExp('\\[' + name + '\\].*Portada vista \\(recuperada\\)').test(l)), 30000);
  const ls = lsDe(p); p.win.close(); nat.destroyActivity(); await sleep(1500); nat.load();
  return { ok, p: boot(name, nat, ls) };
}
const ESCRITOS = ['nexo_advertising_id.json', 'nexo_e2e_identity.json', 'nexo_vault_contacts.json', 'nexo_ratchet.json'];

(async () => {
  const r = { prueba: 'copiacuenta', build: path.basename(buildDir) };
  const radio = new Radio();
  const telA = { docs: new Map(), blockStore: null };            // A: teléfono SIN servicios de Google
  const telG = { docs: new Map(), blockStore: new Map() };       // G: teléfono CON Google
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { telefono: telA }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, base));
  const nG = new NativePhone('G', 'DD:DD:DD:DD:DD:04', Object.assign({}, base, { telefono: telG }));
  [nA, nB, nC, nG].forEach((n) => { radio.add(n); n.load(); });
  const seed = { nexo_welcome_done: '1', nexbeat_portada: '1' };
  let A = boot('A', nA, seed); const B = boot('B', nB, seed), C = boot('C', nC, seed); let G = boot('G', nG, seed);
  await Promise.all([ready(A), ready(B), ready(C), ready(G)]); await sleep(1500);
  const idA = nx(A), idB = nx(B), idC = nx(C), idG = nx(G);
  const pubA = (json(nA, 'nexo_e2e_identity.json') || {}).pub;

  // C1: A agrega a B → NO se ofrece nada; en Ajustes el interruptor está apagado; al encenderlo, la contraseña al frente
  r.C1_agrega_B = await addFound(A, 'B'); await closeChat(A);
  await sleep(14000);
  r.C1_sin_oferta = !$(A, 'nx-copia-oferta') && !$(A, 'nx-copia-crear') && telA.docs.size === 0;
  const boxA = await abrirAjustes(A);
  r.C1_interruptor_apagado = !!boxA && boxA.checked === false;
  tocarInterruptor(A, true); await waitFor(() => !!$(A, 'nx-copia-p1'), 20000);
  r.C1_no_se_enciende_sin_clave = $(A, 'nexo-copia-on').checked === false;
  r.C1_hoja_al_frente = alFrente(A, 'nx-copia-crear');
  r.C1_ok = !!(r.C1_agrega_B && r.C1_sin_oferta && r.C1_interruptor_apagado && r.C1_no_se_enciende_sin_clave && r.C1_hoja_al_frente);

  // C2: contraseñas que no valen; luego la buena → archivo en Documentos/Nexbeat SIN selector, cifrado; interruptor encendido
  type(A, 'nx-copia-p1', 'corta'); type(A, 'nx-copia-p2', 'corta'); click(A, $(A, 'nx-copia-ok'));
  r.C2_corta = !!(await waitFor(() => /8 caracteres/.test(txt(A, 'nx-copia-msg')), 5000));
  type(A, 'nx-copia-p1', PASS); type(A, 'nx-copia-p2', PASS + 'x'); click(A, $(A, 'nx-copia-ok'));
  r.C2_distinta = !!(await waitFor(() => /no coinciden/.test(txt(A, 'nx-copia-msg')), 5000)) && telA.docs.size === 0;
  type(A, 'nx-copia-p2', PASS); click(A, $(A, 'nx-copia-ok'));
  r.C2_guardada_s = await waitFor(() => telA.docs.size === 1 && /Copia guardada/.test(txt(A, 'nx-copia-crear')), 20000);
  let uriA = [...telA.docs.keys()][0] || '';
  r.C2_en_documentos_nexbeat = rutaDe(telA, uriA) === 'Documents/Nexbeat/Nexbeat-cuenta.nexbeat';
  r.C2_sin_selector = nA.copia.selectores === 0;
  const doc1 = telA.docs.get(uriA) || '';
  let d1 = null; try { d1 = await abrirDoc(doc1, PASS); } catch (e) { d1 = null; }
  r.C2_abre_con_clave = !!d1 && d1.acc.nexoId === idA && d1.acc.contacts.some((c) => c.nexoId === idB);
  r.C2_iteraciones = d1 && d1.o.kdf.it;
  r.C2_cuenta_bytes = d1 ? JSON.stringify(d1.acc).length : 0; // para el límite de Block Store (14 × 3 900 bytes)
  const privA = (json(nA, 'nexo_e2e_identity.json') || {}).priv || (json(nA, 'nexo_e2e_identity.json') || {}).d || 'NADA';
  r.C2_nada_en_claro = !!doc1 && !doc1.includes(idB) && !doc1.includes('"B"') && !doc1.includes(String(privA).slice(0, 20)) && !doc1.includes(pubA ? pubA.slice(0, 20) : 'NADA');
  let mala = false; try { await abrirDoc(doc1, 'otra-clave-123'); } catch (e) { mala = true; }
  r.C2_otra_clave_no_abre = mala;
  click(A, $(A, 'nx-copia-fin')); await sleep(200);
  r.C2_interruptor_encendido = !!($(A, 'nexo-copia-on') || {}).checked && /se actualiza sola/.test(txt(A, 'nexo-copia-status'));
  cerrarAjustes(A);
  r.C2_ok = !!(r.C2_corta && r.C2_distinta && r.C2_guardada_s && r.C2_en_documentos_nexbeat && r.C2_sin_selector && r.C2_abre_con_clave && r.C2_iteraciones >= 600000 && r.C2_nada_en_claro && mala && r.C2_interruptor_encendido);

  // C3: A agrega a C → la copia se refresca sola
  r.C3_agrega_C = await addFound(A, 'C'); await closeChat(A);
  r.C3_refresco_s = await waitFor(async () => { const d = await abrirDoc(telA.docs.get(uriA), PASS); return d.acc.contacts.some((c) => c.nexoId === idC); }, 30000);
  try { r.C3_cuenta_bytes = JSON.stringify((await abrirDoc(telA.docs.get(uriA), PASS)).acc).length; } catch (e) {}
  r.C3_ok = !!(r.C3_agrega_C && r.C3_refresco_s);

  // C4: el usuario borra el archivo → se crea otro solo (sin aviso); sin dónde escribir → aviso al frente; «Crearla de nuevo»
  const cambiaCuenta = (p, nombre) => { const cs = p.win.vaultLoadContacts().map((c) => Object.assign({}, c)); const cb = cs.find((c) => String(c.nexoId).toLowerCase() === idB); if (cb) cb.name = nombre; p.win.vaultSaveContacts(cs); p.win.dispatchEvent(new p.win.CustomEvent('nexo:copia:cambio')); };
  telA.docs.delete(uriA); telA.rutas.delete(uriA);
  cambiaCuenta(A, 'B2');
  r.C4_recreada_s = await waitFor(() => telA.docs.size === 1 && [...telA.rutas.values()][0] === 'Documents/Nexbeat/Nexbeat-cuenta.nexbeat', 20000);
  uriA = [...telA.docs.keys()][0] || '';
  await sleep(1000);
  r.C4_recreada_sin_aviso = !$(A, 'nx-copia-perdida');
  telA.sinAlmacen = true; telA.docs.delete(uriA); telA.rutas.delete(uriA);
  cambiaCuenta(A, 'B3');
  r.C4_aviso_s = await waitFor(() => !!$(A, 'nx-copia-perdida'), 20000);
  r.C4_al_frente = alFrente(A, 'nx-copia-perdida');
  telA.sinAlmacen = false;
  cambiaCuenta(A, 'B');
  click(A, $(A, 'nx-copia-perdida-ok')); await waitFor(() => !!$(A, 'nx-copia-p1'), 10000);
  type(A, 'nx-copia-p1', PASS); type(A, 'nx-copia-p2', PASS); click(A, $(A, 'nx-copia-ok'));
  r.C4_creada_de_nuevo_s = await waitFor(() => !!$(A, 'nx-copia-fin') && telA.docs.size === 1, 20000);
  click(A, $(A, 'nx-copia-fin'));
  uriA = [...telA.docs.keys()][0] || '';
  r.C4_ok = !!(r.C4_recreada_s && r.C4_recreada_sin_aviso && r.C4_aviso_s && r.C4_al_frente && r.C4_creada_de_nuevo_s);
  await sleep(500);

  // C5: apagar → se borra el archivo y deja de actualizarse; el aviso no sale; encender otra vez la crea
  await abrirAjustes(A);
  tocarInterruptor(A, false);
  r.C5_borrada_s = await waitFor(() => telA.docs.size === 0 && /apagada y borrada/.test(txt(A, 'nexo-copia-status')), 10000);
  r.C5_interruptor_apagado = $(A, 'nexo-copia-on').checked === false;
  cerrarAjustes(A);
  const escritasAntes = nA.copia.escritas + nA.copia.creadas;
  cambiaCuenta(A, 'B4'); await sleep(4000);
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:copia:perdida', { detail: {} })); await sleep(300);
  r.C5_no_actualiza = telA.docs.size === 0 && nA.copia.escritas + nA.copia.creadas === escritasAntes;
  r.C5_sin_aviso = !$(A, 'nx-copia-perdida');
  cambiaCuenta(A, 'B'); await sleep(500);
  r.C5_encender_otra_vez = await encender(A, PASS) && telA.docs.size === 1;
  uriA = [...telA.docs.keys()][0] || '';
  r.C5_ok = !!(r.C5_borrada_s && r.C5_interruptor_apagado && r.C5_no_actualiza && r.C5_sin_aviso && r.C5_encender_otra_vez);
  await sleep(3000);

  // T1: copia ALTERADA (otro teléfono con el archivo de A cambiado en un byte de la cuenta cifrada) con la contraseña buena
  const docBueno = telA.docs.get(uriA) || '';
  if (!docBueno) r.T1_ok = false; else {
  const oT = JSON.parse(docBueno), ct = Buffer.from(oT.ct, 'base64'); ct[Math.floor(ct.length / 2)] ^= 0x01; oT.ct = ct.toString('base64');
  const telT = { docs: new Map([[uriA, JSON.stringify(oT)]]), rutas: new Map([[uriA, 'Documents/Nexbeat/Nexbeat-cuenta.nexbeat']]), blockStore: null };
  const nT = new NativePhone('T', 'EE:EE:EE:EE:EE:05', Object.assign({}, base, { telefono: telT, bleUngranted: true })); radio.add(nT); nT.load();
  const T = boot('T', nT);
  r.T1_portada = await waitFor(() => !!$(T, 'nx-portada-tengo'), 20000);
  click(T, $(T, 'nx-portada-tengo'));
  await waitFor(() => !!$(T, 'nx-tengo-pass'), 20000); await sleep(500);
  const fotoT = foto(nT);
  type(T, 'nx-tengo-pass', PASS); click(T, $(T, 'nx-tengo-abrir'));
  r.T1_danada_s = await waitFor(() => /dañada/.test(txt(T, 'nx-tengo-msg')), 15000);
  await sleep(1500);
  r.T1_nada_escrito = sinEscribir(nT, fotoT);
  r.T1_ok = !!(r.T1_portada && r.T1_danada_s && r.T1_nada_escrito);
  T.win.close(); desinstalar(radio, nT);

  }

  // R1: A se REINSTALA en el mismo teléfono: sin datos de la app, mismo almacenamiento (telA)
  A.win.close(); desinstalar(radio, nA);
  const nA2 = new NativePhone('A2', 'AA:AA:AA:AA:AA:11', Object.assign({}, base, { telefono: telA, bleUngranted: true })); radio.add(nA2); nA2.load();
  A = boot('A2', nA2);
  r.R1_portada_s = await waitFor(() => !!$(A, 'nx-portada'), 20000);
  r.R1_botones = txt(A, 'nx-portada-ok') + ' | ' + txt(A, 'nx-portada-tengo');
  r.R1_ok = !!r.R1_portada_s && r.R1_botones === 'Crear cuenta | Ya tengo cuenta' && !nA2.bleAsked;

  // R2: «Ya tengo cuenta» → selector (un toque) → contraseña mala
  click(A, $(A, 'nx-portada-tengo'));
  r.R2_pide_clave_s = await waitFor(() => !!$(A, 'nx-tengo-pass'), 20000);
  r.R2_selector_abierto = nA2.copia.abiertas;
  r.R2_pantalla_al_frente = alFrente(A, 'nx-tengo');
  await sleep(500); const fotoA2 = foto(nA2);
  type(A, 'nx-tengo-pass', 'no-es-la-clave'); click(A, $(A, 'nx-tengo-abrir'));
  r.R2_mala_s = await waitFor(() => /incorrecta/.test(txt(A, 'nx-tengo-msg')), 15000);
  await sleep(1500);
  r.R2_nada_escrito = sinEscribir(nA2, fotoA2);
  r.R2_copia_intacta = telA.docs.get(uriA) === docBueno;
  r.R2_ok = !!(r.R2_pide_clave_s && r.R2_selector_abierto === 1 && r.R2_pantalla_al_frente && r.R2_mala_s && r.R2_nada_escrito && r.R2_copia_intacta);

  // R3: contraseña buena → arranca como A
  const t0 = Date.now();
  type(A, 'nx-tengo-pass', PASS); click(A, $(A, 'nx-tengo-abrir'));
  const rA = await reinicio(A, nA2, 'A2'); A = rA.p;
  r.R3_reinicia = rA.ok;
  r.R3_arranca_s = await ready(A);
  r.R3_hasta_arrancar_s = Math.round((Date.now() - t0) / 100) / 10;
  r.R3_mismo_id = nx(A) === idA;
  r.R3_misma_identidad = (json(nA2, 'nexo_e2e_identity.json') || {}).pub === pubA;
  r.R3_contactos = contactos(A).filter((x) => x === idB || x === idC).length;
  await sleep(5000);
  r.R3_sin_guia_primera_vez = A.win.localStorage.getItem('nexbeat_primera_vez') !== '1' && !$(A, 'nx-portada');
  if (r.R3_arranca_s) { await abrirAjustes(A); r.R3_interruptor_encendido = !!($(A, 'nexo-copia-on') || {}).checked; cerrarAjustes(A); }
  r.R3_ok = !!(r.R3_reinicia && r.R3_arranca_s && r.R3_mismo_id && r.R3_misma_identidad && r.R3_contactos === 2 && r.R3_sin_guia_primera_vez && r.R3_interruptor_encendido);

  if (r.R3_arranca_s) {
  // R4: sigue hablando cifrado con B (sesiones nuevas tras el «rs» firmado)
  const B_ve = await waitFor(() => logs.some((l) => /\[B\].*recuperó su cuenta: sesiones de cifrado nuevas/.test(l)), 120000);
  r.R4_B_reinicia_sesiones_s = B_ve;
  r.R4_chat_A = await openChatWith(A, 'B'); await sendText(A, 'SECRETO-volvi');
  r.R4_B_recibe_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'SECRETO-volvi'), 90000);
  await closeChat(A);
  r.R4_chat_B = await openChatWith(B, 'A'); await sendText(B, 'SECRETO-hola-de-nuevo');
  r.R4_A_recibe_s = await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'SECRETO-hola-de-nuevo'), 90000);
  if (!r.R4_A_recibe_s) {
    const mb = (await B.win.vaultLoadMessages(idA)).filter((m) => m.content === 'SECRETO-hola-de-nuevo').map((m) => m.status + '/' + (m.id || ''));
    const ma = (await A.win.vaultLoadMessages(idB)).map((m) => String(m.id || '').slice(0, 30) + ':' + m.status + ':' + String(m.content || '').slice(0, 6).replace('SECRET', 'S'));
    r.R4_diag = { B_estado: mb, A_tiene: ma.slice(-6), A_actual: (A.win.NEXO.app && A.win.NEXO.app.activeContact && A.win.NEXO.app.activeContact.nexoId) || null };
  }
  await closeChat(B);
  }
  r.R4_ok = !!(r.R4_B_recibe_s && r.R4_A_recibe_s);

  // R5: el archivo de la instalación anterior ya no se puede reescribir (p. ej. se quitó el permiso) → se crea uno nuevo y se sigue
  nA2.persisted.clear();
  const docsAntes = telA.docs.size;
  const csA = A.win.vaultLoadContacts().map((c) => Object.assign({}, c)); const cbA = csA.find((c) => String(c.nexoId).toLowerCase() === idB); if (cbA) cbA.name = 'B5';
  A.win.vaultSaveContacts(csA); A.win.dispatchEvent(new A.win.CustomEvent('nexo:copia:cambio'));
  r.R5_nueva_s = await waitFor(() => telA.docs.size === docsAntes + 1 && [...telA.rutas.values()].includes('Documents/Nexbeat/Nexbeat-cuenta (1).nexbeat'), 20000);
  const uriNueva = [...telA.rutas.entries()].find((e) => e[1] === 'Documents/Nexbeat/Nexbeat-cuenta (1).nexbeat');
  let dN = null; try { dN = uriNueva && await abrirDoc(telA.docs.get(uriNueva[0]), PASS); } catch (e) {}
  r.R5_abre_con_la_misma_clave = !!dN && dN.acc.nexoId === idA;
  r.R5_sin_aviso = !$(A, 'nx-copia-perdida');
  r.R5_ok = !!(r.R5_nueva_s && r.R5_abre_con_la_misma_clave && r.R5_sin_aviso);

  // G1: G (con Google) agrega a B → Block Store al día sin preguntar
  // 07-12 (CI 3240: ✗✗ en GitHub, verde aquí): B ya tiene contactos → anuncia solo su código rotativo (Ronda 2755) y solo se le
  // encuentra con «Agregar» abierto, como en la vida real. Antes la prueba dependía de que G lo hubiera visto ANTES de ese cambio (carrera).
  if (process.env.SIN_VISIBLE !== '1') B.bi.setVisible(true);
  if (process.env.CARRERA === '1') { G.bi.foundDevices.clear(); G.bi.renderNewDeviceBar(); await sleep(300); } // contraprueba: la carrera del CI
  r.G1_agrega_B = await addFound(G, 'B'); await closeChat(G);
  // 3247 (decisión E): sin PIN de Fénix ni guardianes nada va a Google; con el PIN, sí (con candado)
  await sleep(8000);
  r.G1_sin_pin_nada = !telG.blockStore.has('nexbeat_l');
  // 3247: Ajustes → Copia dice que primero la proteja (PIN o guardianes); con el PIN puesto ya no lo dice
  await abrirAjustes(G); r.G1_dice_proteger = /primero protégela/.test(txt(G, 'nexo-copia-status')); cerrarAjustes(G);
  r.G1_pin = (await G.bi.fenix.setPin('24681357')) === true;
  r.G1_bs_s = await waitFor(() => telG.blockStore.has('nexbeat_l') && telG.blockStore.has('nexbeat_c0'), 60000);
  r.G1_entradas = telG.blockStore.size;
  r.G1_max_bytes = Math.max(...[...telG.blockStore.values()].map((v) => Buffer.from(v, 'base64').length));
  await abrirAjustes(G); r.G1_ya_no_lo_dice = !/primero protégela/.test(txt(G, 'nexo-copia-status')); cerrarAjustes(G);
  r.G1_ok = !!(r.G1_agrega_B && r.G1_sin_pin_nada && r.G1_dice_proteger && r.G1_ya_no_lo_dice && r.G1_pin && r.G1_bs_s && r.G1_max_bytes <= 4096 && r.G1_entradas <= 16);
  await sleep(4000);

  // G2: G se reinstala → «Ya tengo cuenta» → vuelve sin selector ni contraseña
  G.win.close(); desinstalar(radio, nG);
  const nG2 = new NativePhone('G2', 'DD:DD:DD:DD:DD:14', Object.assign({}, base, { telefono: telG, bleUngranted: true })); radio.add(nG2); nG2.load();
  G = boot('G2', nG2);
  await waitFor(() => !!$(G, 'nx-portada-tengo'), 20000);
  click(G, $(G, 'nx-portada-tengo'));
  r.G2_pide_pin_s = await waitFor(() => !!$(G, 'nx-cand-pin'), 15000); // 3247 (E): lo de Google va con candado: su PIN de Fénix
  type(G, 'nx-cand-pin', '24681357'); click(G, $(G, 'nx-cand-abrir'));
  const rG = await reinicio(G, nG2, 'G2'); G = rG.p;
  r.G2_arranca_s = rG.ok && await ready(G);
  r.G2_mismo_id = nx(G) === idG;
  r.G2_sin_selector = nG2.copia.abiertas === 0 && !$(G, 'nx-tengo-pass');
  r.G2_contacto_B = contactos(G).includes(idB);
  r.G2_ok = !!(r.G2_pide_pin_s !== null && r.G2_arranca_s && r.G2_mismo_id && r.G2_sin_selector && r.G2_contacto_B);
  await sleep(3000);

  // G3 (punto 6): otra reinstalación; «Crear cuenta» con restos pregunta antes
  G.win.close(); desinstalar(radio, nG2);
  const nG3 = new NativePhone('G3', 'DD:DD:DD:DD:DD:24', Object.assign({}, base, { telefono: telG, bleUngranted: true })); radio.add(nG3); nG3.load();
  G = boot('G3', nG3);
  await waitFor(() => !!$(G, 'nx-portada-ok'), 20000); await sleep(300);
  click(G, $(G, 'nx-portada-ok'));
  r.G3_pregunta_s = await waitFor(() => !!$(G, 'nx-restos'), 15000);
  r.G3_texto = /Había una cuenta en este teléfono; ya no se podrá recuperar desde aquí\. ¿Seguir\?/.test(txt(G, 'nx-restos'));
  r.G3_al_frente = alFrente(G, 'nx-restos');
  click(G, $(G, 'nx-restos-no')); await sleep(500);
  r.G3_volver_no_toca = !$(G, 'nx-restos') && !!$(G, 'nx-portada') && telG.blockStore.has('nexbeat_l') && !nG3.bleAsked;
  click(G, $(G, 'nx-portada-ok')); await waitFor(() => !!$(G, 'nx-restos-ok'), 15000);
  click(G, $(G, 'nx-restos-ok'));
  r.G3_arranca_s = await ready(G);
  r.G3_cuenta_nueva = !!nx(G) && nx(G) !== idG;
  r.G3_restos_borrados = nG3.copia.bsBorradas === 1;
  r.G3_ok = !!(r.G3_pregunta_s && r.G3_texto && r.G3_al_frente && r.G3_volver_no_toca && r.G3_arranca_s && r.G3_cuenta_nueva && r.G3_restos_borrados);

  // G4: sin restos, «Crear cuenta» no pregunta
  const telF = { docs: new Map(), blockStore: new Map() };
  const nF = new NativePhone('F', 'FF:FF:FF:FF:FF:06', Object.assign({}, base, { telefono: telF, bleUngranted: true })); radio.add(nF); nF.load();
  const F = boot('F', nF);
  await waitFor(() => !!$(F, 'nx-portada-ok'), 20000); await sleep(300);
  click(F, $(F, 'nx-portada-ok'));
  r.G4_arranca_s = await ready(F);
  r.G4_ok = !!r.G4_arranca_s && !$(F, 'nx-restos');

  // H (cuenta grande, con Google): no cabe en Block Store (16 × 4 KB) → allí solo la llave L; la copia del teléfono se abre con L, sin contraseña
  const telH = { docs: new Map(), blockStore: new Map() };
  const nH = new NativePhone('H', '99:99:99:99:99:07', Object.assign({}, base, { telefono: telH })); radio.add(nH); nH.load();
  let H = boot('H', nH, seed); await ready(H); await sleep(1000);
  const idH = nx(H), muchos = [];
  for (let i = 0; i < 300; i++) muchos.push({ nexoId: 'nx' + (10000000 + i).toString(36).padStart(8, '0').slice(-8), deviceUUID: '', name: 'Contacto ' + i, publicKey: Buffer.from(webcrypto.getRandomValues(new Uint8Array(65))).toString('base64'), addedAt: Date.now() });
  muchos.forEach((c) => { c.deviceUUID = c.nexoId; });
  H.win.vaultSaveContacts(muchos); H.win.dispatchEvent(new H.win.CustomEvent('nexo:ble:contactAdded', { detail: { nexoId: muchos[0].nexoId } }));
  await sleep(3000); r.H1_encendida = await encender(H, PASS);
  // 3247 (decisión E): sin PIN de Fénix ni guardianes, ni la llave va a Google: la copia del teléfono se abre con su contraseña
  r.H1_solo_llave_s = await waitFor(() => telH.docs.size === 1 && logs.some((l) => /\[H\].*la cuenta no va a Google/.test(l)), 30000);
  r.H1_nada_en_google = !telH.blockStore.has('nexbeat_l') && !telH.blockStore.has('nexbeat_c0');
  r.H1_ok = !!(r.H1_encendida && r.H1_solo_llave_s && r.H1_nada_en_google);
  await sleep(1500);
  H.win.close(); desinstalar(radio, nH);
  const nH2 = new NativePhone('H2', '99:99:99:99:99:17', Object.assign({}, base, { telefono: telH, bleUngranted: true })); radio.add(nH2); nH2.load();
  H = boot('H2', nH2);
  await waitFor(() => !!$(H, 'nx-portada-tengo'), 20000); click(H, $(H, 'nx-portada-tengo'));
  r.H2_pide_clave_s = await waitFor(() => !!$(H, 'nx-tengo-pass'), 20000); await sleep(500); // 3247 (E): sin la llave en Google, su contraseña
  type(H, 'nx-tengo-pass', PASS); click(H, $(H, 'nx-tengo-abrir'));
  const rH = await reinicio(H, nH2, 'H2'); H = rH.p;
  r.H2_arranca_s = rH.ok && await ready(H);
  r.H2_sin_clave = r.H2_pide_clave_s !== null && nH2.copia.abiertas === 1; // (nombre de antes: ahora «con su contraseña»)
  r.H2_mismo_id = nx(H) === idH;
  r.H2_contactos = contactos(H).length;
  r.H2_ok = !!(r.H2_arranca_s && r.H2_sin_clave && r.H2_mismo_id && r.H2_contactos === 300);

  r.capas = (logs.filter((l) => /pantalla tapada/i.test(l)) || []).slice(0, 3);
  r.contenido_en_registros = logs.filter((l) => /SECRETO|mi-clave-larga/.test(l)).length;
  const okKeys = Object.keys(r).filter((k) => /_ok$/.test(k));
  r.fallan = okKeys.filter((k) => !r[k]);
  r.resultado = r.fallan.length === 0 && r.contenido_en_registros === 0 ? 'OK' : 'FALLO';
  console.log('COPIACUENTA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_copiacuenta' + (process.env.CC_TAG || '') + '.txt'), logs.join('\n'));
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_copiacuenta' + (process.env.CC_TAG || '') + '.txt'), logs.join('\n')); process.exit(1); });
