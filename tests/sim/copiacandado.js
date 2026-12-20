// Seguridad 07-12 (B, APROBADO por el dueño): lo de Google Block Store ya NO abre la cuenta «sin preguntar nada» si la cuenta tiene PIN
// de Fénix o guardianes (src/fenix/copia_cripto.js formato v2, copia_cuenta.js, ui/cuenta_inicio.js).
//  U1 (sin radio) con candado: Google guarda la cuenta cifrada con M y M envuelta con L + a2 (PIN) y con L + K_bt (guardián). Con L
//     sola NO se abre (antes sí); con el PIN bueno o la K_bt de un guardián, sí; con otro PIN, no. El archivo del teléfono va con «wm»
//     (L sola ya no lo abre; M sí).
//  U2 sin PIN ni guardianes: ya NO se arma la copia abierta (3247, decisión E; antes v1: Google la abría).
//  U3 la copia abierta (v1) que quede en Google ya NO abre la cuenta, ni el «wl» de un archivo viejo con L sola; ya no se escribe «wl»
//     (3248, decisión B del dueño; la contraseña del archivo y Fénix siguen).
//  G1 G (con Google) agrega a B y pone su PIN de Fénix → lo de Google pasa a v2 (con candado: PIN y K_bt).
//  G2 G se reinstala → «Ya tengo cuenta» → pide el PIN de Fénix (o un contacto) y NO escribe nada; PIN malo → no abre ni escribe;
//     PIN bueno → la app arranca como G (mismo NEXO ID, B en contactos).
//  H1 H con Google y 1 contacto SIN PIN (sin guardianes): NADA va a Google y la copia abierta de una versión anterior se BORRA (3247,
//     decisión E; antes seguía abriéndose sin preguntar y Ajustes lo decía).
// Uso: node copiacandado.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true, noTor: true, alerts: { battery: false }, vendor: 'google' };
const FX = { pingMs: 600000, lostMs: 3600000, tickMs: 2000, rebuildMs: 3000, segMin: 50, segMaxMs: 3600000 };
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
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.confirm = () => true; win.NEXO_FENIX_TEST = FX;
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
const nx = (p) => String((p.bi && p.bi.localNexoId) || '').toLowerCase();
const contactos = (p) => (typeof p.win.vaultLoadContacts === 'function' ? p.win.vaultLoadContacts() || [] : []).map((c) => String(c.nexoId || c.deviceUUID).toLowerCase());
function type(p, id, v) { const i = $(p, id); if (!i) return false; i.value = v; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); return true; }
async function addFound(p, name) {
  let add = null;
  if (p.bi.isScanning) { click(p, $(p, 'ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.bi.isScanning) click(p, $(p, 'ble-scan-btn')); }
  click(p, add); await sleep(2000);
  return !!add;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
const lsDe = (p) => { const o = {}; for (let i = 0; i < p.win.localStorage.length; i++) { const k = p.win.localStorage.key(i); o[k] = p.win.localStorage.getItem(k); } return o; };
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
const bsCabecera = (tel) => { try { return JSON.parse(Buffer.from(tel.blockStore.get('nexbeat_l'), 'base64').toString()); } catch (e) { return null; } };
const PIN = '24681357';

(async () => {
  const r = { prueba: 'copiacandado', build: path.basename(buildDir) };
  // ---------- U: cifrado, sin radio ----------
  global.window = global; if (!global.crypto) global.crypto = webcrypto;
  const CC = await importSrc('fenix/copia_cripto.js'), R = await importSrc('fenix/fenix_regla.js');
  const acc = { nexoId: 'NXABCDEFGH', identity: { x: 1 }, contacts: [{ nexoId: 'nx12345678', name: 'B' }] };
  const L = CC.llaveNueva(), M = CC.llaveNueva(), sal = Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('hex');
  const hx = (u) => Buffer.from(u).toString('hex');
  const a2 = hx(await R.fxPinKey(PIN, sal, R.FX_PIN_A2)), a2mal = hx(await R.fxPinKey('24681358', sal, R.FX_PIN_A2)), kb = hx(webcrypto.getRandomValues(new Uint8Array(32)));
  const e2 = await CC.entradasBS(acc, L, { pin: { s: sal, i: R.FX_PIN_A2, a2 }, kb }, M);
  const info2 = await CC.leerBS(e2.entradas);
  const abre = async (cred) => { try { return !!(await CC.bsAbrirCandado(info2, cred)).acc; } catch (e) { return false; } };
  r.U1_L_sola_no_abre = !!info2 && info2.acc === null && !!info2.candado && !!info2.candado.pin && info2.candado.kb === true && typeof CC.bsAbrirCandado === 'function';
  r.U1_pin_bueno = await abre({ a2 }); r.U1_pin_malo_no = !(await abre({ a2: a2mal }));
  r.U1_guardian = await abre({ kbs: ['00'.repeat(32), kb] });
  const est = await CC.envolverConClave('clave-larga-9', acc.nexoId, CC.llaveNueva());
  const o = CC.leerArchivo(await CC.archivoCopia(acc, est, L, M));
  const abreArch = async (cred) => { try { return !!(await CC.abrirArchivo(o, cred)).acc; } catch (e) { return false; } };
  r.U1_archivo_wm = !!o && !!o.wm && !o.wl && !(await abreArch({ L })) && (await abreArch({ M })) && (await abreArch({ pass: 'clave-larga-9' }));
  // 3247 (decisión E): sin candado ya NO se arma la copia abierta (antes v1: Google la abría sin preguntar)
  let e1err = null; try { await CC.entradasBS(acc, L, null, null); } catch (e) { e1err = String(e && e.message); }
  r.U2_sin_candado_no_sube = !!e1err;
  // 3248 (decisión B del dueño): la copia ABIERTA (v1) que siga en Google ya NO abre la cuenta (L va en claro al lado: quien tenga la cuenta
  // de Google la abría sin preguntar), ni el archivo del teléfono con su «wl»; y ya no se escribe «wl» (L sola nunca abre nada).
  {
    const nxv = 'nxviejo001', accV = { nexoId: nxv, identity: { x: 1 }, contacts: [] };
    const u8 = (s) => new TextEncoder().encode(s), aadV = (p, kdf) => u8('nexbeat-copia|v1|' + p + '|' + nxv + (kdf ? '|' + kdf.it + '|' + kdf.sal : ''));
    const kL = await webcrypto.subtle.importKey('raw', Buffer.from(L, 'base64'), 'AES-GCM', false, ['encrypt']), iv = webcrypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aadV('bs') }, kL, u8(JSON.stringify(accV))));
    const raw = new Uint8Array(12 + ct.length); raw.set(iv); raw.set(ct, 12);
    const entV = { nexbeat_c0: Buffer.from(raw).toString('base64'), nexbeat_l: Buffer.from(JSON.stringify({ v: 1, nx: nxv, l: L, n: 1, grande: 0 })).toString('base64') };
    const infoV = await CC.leerBS(entV);
    r.U3_v1_no_abre = !!infoV && !infoV.acc && !infoV.L && infoV.viejo === true;
    const estV = await CC.envolverConClave('clave-larga-9', nxv, CC.llaveNueva());
    const oV = CC.leerArchivo(await CC.archivoCopia(accV, estV, L, null));
    r.U3_archivo_sin_wl = !!oV && !oV.wl;
    // archivo de una versión anterior con «wl»: L sola ya no lo abre (la contraseña sí)
    const kL2 = await webcrypto.subtle.importKey('raw', Buffer.from(L, 'base64'), 'AES-GCM', false, ['encrypt']), iv2 = webcrypto.getRandomValues(new Uint8Array(12));
    const wl = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2, additionalData: aadV('wl') }, kL2, Buffer.from(estV.D, 'base64')));
    const oViejo = Object.assign({}, oV, { wl: { iv: Buffer.from(iv2).toString('base64'), ct: Buffer.from(wl).toString('base64') } });
    const abreV = async (cred) => { try { return !!(await CC.abrirArchivo(oViejo, cred)).acc; } catch (e) { return false; } };
    r.U3_wl_viejo_no_abre = !(await abreV({ L })) && (await abreV({ pass: 'clave-larga-9' }));
  }

  // ---------- G: con PIN de Fénix ----------
  const radio = new Radio();
  const telG = { docs: new Map(), blockStore: new Map() }, telH = { docs: new Map(), blockStore: new Map() };
  telH.blockStore.set('nexbeat_l', Buffer.from(JSON.stringify({ v: 1, nx: 'nxviejo001', l: 'AAAA', n: 0, grande: 1 })).toString('base64')); // 3247: la copia abierta que dejó una versión anterior
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  const nG = new NativePhone('G', 'DD:DD:DD:DD:DD:04', Object.assign({}, base, { telefono: telG }));
  const nH = new NativePhone('H', 'EE:EE:EE:EE:EE:05', Object.assign({}, base, { telefono: telH }));
  [nB, nG, nH].forEach((n) => { radio.add(n); n.load(); });
  const seed = { nexo_welcome_done: '1', nexbeat_portada: '1' };
  const B = boot('B', nB, seed); let G = boot('G', nG, seed); const H = boot('H', nH, seed);
  await Promise.all([ready(B), ready(G), ready(H)]); await sleep(1500);
  const idG = nx(G), idB = nx(B);
  r.G1_agrega_B = await addFound(G, 'B'); await closeChat(G);
  r.G1_pin = (await G.bi.fenix.setPin(PIN)) === true;
  r.G1_v2_s = await waitFor(() => { const h = bsCabecera(telG); return !!(h && h.v === 4 && h.l == null && h.g && h.g.pin && h.g.kw && !h.g.kb && telG.blockStore.has('nexbeat_c0')); }, 60000);
  await sleep(3000);
  // S #6 o1′ (CONF validador): la app de antes dejó v3 (bsV 3, sin mTag) → al PRIMER arranque tras actualizar, M NUEVA y v4 sin g.kb
  const stDe = () => { try { return JSON.parse(nG.files.get('nexo_copia.json') || 'null') || {}; } catch (e) { return {}; } };
  const M0 = stDe().M, lsG = lsDe(G); G.win.close(); nG.destroyActivity(); await sleep(1500);
  const st0 = stDe(); st0.bsV = 3; delete st0.mTag; nG.files.set('nexo_copia.json', JSON.stringify(st0)); nG.load(); G = boot('G', nG, lsG); await ready(G);
  r.G1_migra_s = await waitFor(() => { const st = stDe(), h = bsCabecera(telG); return !!(M0 && st.M && st.M !== M0 && st.bsV === 4 && h && h.v === 4 && !h.g.kb); }, 30000);
  await sleep(2000);
  // G2: reinstalar
  G.win.close(); desinstalar(radio, nG);
  const nG2 = new NativePhone('G2', 'DD:DD:DD:DD:DD:14', Object.assign({}, base, { telefono: telG, bleUngranted: true })); radio.add(nG2); nG2.load();
  G = boot('G2', nG2);
  await waitFor(() => !!$(G, 'nx-portada-tengo'), 20000);
  click(G, $(G, 'nx-portada-tengo'));
  r.G2_pide_pin_s = await waitFor(() => !!$(G, 'nx-cand-pin') && !!$(G, 'nx-cand-guardian'), 15000);
  await sleep(1500);
  r.G2_nada_escrito = !nG2.files.has('nexo_advertising_id.json') && !nG2.files.has('nexo_vault_contacts.json') && !logs.some((l) => /\[G2\].*Portada vista \(recuperada\)/.test(l));
  type(G, 'nx-cand-pin', '24681358'); click(G, $(G, 'nx-cand-abrir'));
  r.G2_pin_malo_s = await waitFor(() => /PIN/.test(txt(G, 'nx-cand-msg')), 30000);
  r.G2_pin_malo_nada = !nG2.files.has('nexo_vault_contacts.json');
  type(G, 'nx-cand-pin', PIN); click(G, $(G, 'nx-cand-abrir'));
  const rG = await reinicio(G, nG2, 'G2'); G = rG.p;
  r.G2_arranca_s = rG.ok && await ready(G);
  r.G2_mismo_id = nx(G) === idG && contactos(G).includes(idB);

  // ---------- H: sin PIN ni guardianes → como antes, y Ajustes lo dice ----------
  // 07-12 (CI 3240: ✗✗ en GitHub, verde aquí): B ya tiene contactos → anuncia solo su código rotativo (Ronda 2755) y solo se le
  // encuentra con «Agregar» abierto, como en la vida real. Antes la prueba dependía de que H lo hubiera visto ANTES de ese cambio (carrera).
  if (process.env.SIN_VISIBLE !== '1') B.bi.setVisible(true);
  if (process.env.CARRERA === '1') { H.bi.foundDevices.clear(); H.bi.renderNewDeviceBar(); await sleep(300); } // contraprueba: la carrera del CI
  r.H1_agrega_B = await addFound(H, 'B'); await closeChat(H);
  // 3247 (decisión E): sin PIN ni guardianes NADA va a Google, y la copia abierta que hubiera de antes se borra
  r.H1_nada_en_google_s = await waitFor(() => logs.some((l) => /\[H\].*Sin PIN de Fénix ni guardianes: la cuenta no va a Google \(borrada/.test(l)), 60000);
  await sleep(1000);
  r.H1_sin_copia_abierta = !telH.blockStore.has('nexbeat_l') && !telH.blockStore.has('nexbeat_c0');
  H.win.__nexoOpenSettings(); await waitFor(() => !!$(H, 'nexo-copia-status'), 10000); await sleep(500);
  r.H1_ajustes_no_dice_abierta = !/sin preguntar/.test(txt(H, 'nexo-copia-status'));

  const keys = Object.keys(r).filter((k) => /^(U\d|G\d|H\d)/.test(k) && !/_s$/.test(k));
  const timed = Object.keys(r).filter((k) => /_s$/.test(k));
  r.fallan = keys.filter((k) => r[k] !== true).concat(timed.filter((k) => r[k] === null));
  r.contenido_en_registros = logs.filter((l) => new RegExp(PIN).test(l)).length;
  r.resultado = r.fallan.length === 0 && r.contenido_en_registros === 0 ? 'OK' : 'FALLO';
  console.log('COPIACANDADO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_copiacandado.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_copiacandado.txt'), logs.join('\n')); process.exit(1); });
