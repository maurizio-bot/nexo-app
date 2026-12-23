// SEG-0 (dueño 22-12, prioridad 1): la recuperación de la cuenta DE PUNTA A PUNTA, con la app real y sin apagar nada: el teléfono nuevo
// estrena llave y sus contactos la aceptan. Todo por donde pasa de verdad (pantallas, Bluetooth simulado, relés).
//  a: 4 contactos. B en persona; C, D y E por internet y siempre lejos. A1 la cuenta vuelve con llave NUEVA; A2 la acepta el de cerca;
//     A3 la aceptan los de lejos; A4 un mensaje de N llega a B y a C, y uno de C llega a N; A5 los cuatro ven «recuperó su cuenta» con
//     «No fue él»; A6 C lo toca: los cuatro dejan de confiar en ese teléfono y N se entera.
//  b: un solo contacto (B) + PIN: B1 vuelve con llave nueva; B2 B la acepta (la fe «con PIN» llegó); B3 mensajes; B4 aviso y botón.
// Uso: node fenixentero.js <dir_build> [a|b]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 600000, lostMs: 3600000, tickMs: 3000, rebuildMs: 3000, segMin: 3, segMaxMs: 20000 }; // la regla de verdad (sin n/t de prueba)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let RELAYS = [];
const PIN = '24681357';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; win.NEXO_FENIX_TEST = FX;  win.confirm = () => true;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  // 08-12: el NEXO ID llega aparte (tras la identidad); con 5 teléfonos a la vez a veces pasaba de los 800 ms y la prueba leía null
  for (let i = 0; i < 300 && !(win.bleInterface && win.bleInterface.localNexoId); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
// 08-12 (revisión de la integración: F4_historial = null siempre): «nexo:ble:closeChat» es el AVISO de que el chat se cerró, no la orden:
// el chat de B seguía abierto y «hola C», «hola D» y «hola E» iban todos a B (el historial que se esperaba de C, D y E no existía).
// Se cierra como el usuario, con la flecha de volver.
async function closeChat(p) { const b = p.win.document.getElementById('chat-back-btn'); if (b) click(p.win, b); else p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(600); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(400); } return null; }
const json = (nat, f) => { try { return JSON.parse(nat.files.get(f) || 'null'); } catch (e) { return null; } };

(async () => {
  const caso = process.argv[3] === 'b' ? 'b' : 'a';
  const r = { prueba: 'fenixentero', caso }, ok = {};
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), contacts = caso === 'a' ? ['B', 'C', 'D', 'E'] : ['B'], names = ['A'].concat(contacts);
  const nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].bi.localNexoId.toLowerCase(), idA = id('A');
  for (const x of contacts) {
    const otros = names.filter((n) => n !== 'A' && n !== x);
    otros.forEach((o) => radio.block(nat.A, nat[o]));
    P.A.bi.togglePanel(); const par = await addFound(P.A, x); P.A.bi.togglePanel();
    await sleep(800); await openChatWith(P.A, x); await sendText(P.A, 'hola ' + x); await sleep(2500); await closeChat(P.A);
    otros.forEach((o) => radio.unblock(nat.A, nat[o]));
    if (!par) r.error = 'no empareja A' + x;
  }
  if (caso === 'b') ok.pin_puesto = (await P.A.bi.fenix.setPin(PIN)) === true;
  const store = (x) => (json(nat[x], 'nexo_fenix_store.json') || { owners: {} }).owners[idA] || null;
  const repartido = (x) => { const s = store(x); return !!(s && s.r === 2 && s.kb && (s.gs || []).length === contacts.length && s.ros && (caso === 'a' || (s.pz && s.op))); };
  r.reparto_s = await waitFor(() => contacts.every(repartido), 170000);
  // la última copia de la cuenta ya lleva la lista de guardianes completa (se rehace al cambiar): que deje de cambiar de versión
  let ep = 0, desde = Date.now();
  await waitFor(() => { const e = (json(nat.A, 'nexo_fenix.json') || {}).ep; if (e !== ep || !contacts.every((x) => (store(x) || {}).ep === e)) { ep = e; desde = Date.now(); } return Date.now() - desde > 8000; }, 90000);
  const pubA = (json(nat.A, 'nexo_e2e_identity.json') || {}).pub;
  // el teléfono de siempre se pierde
  P.A.win.close(); nat.A.destroyActivity(); names.forEach((n) => { if (n !== 'A') radio.block(nat.A, nat[n]); });

  const nN = new NativePhone('N', 'EE:0E:0E:0E:0E:09', opts); radio.add(nN); nN.load();
  contacts.slice(1).forEach((x) => radio.block(nN, nat[x])); // solo B está cerca, en toda la prueba
  let N = await boot('N', nN);
  await waitFor(() => N.bi.net && N.bi.net.online(), 20000);
  // SEG-M2: el código solo lo enseña N; el guardián lo escribe en su tarjeta y confirma
  const cods = {}; N.win.addEventListener('nexo:fenix:recovery', (e) => { const d = e.detail; if (d.state === 'code') cods[d.g + (d.gnet ? ':n' : '')] = d.sas; });
  const si = (x) => {
    for (const c of P[x].win.document.querySelectorAll('#nexo-fenix-ask .fenix-req')) {
      const cod = cods[id(x) + (/:n(\.\d+)?$/.test(c.getAttribute('data-rid')) ? ':n' : '')], i = c.querySelector('input.fenix-codigo'), b = c.querySelector('.fenix-yes');
      if (cod && i && b) { i.value = cod; i.dispatchEvent(new P[x].win.Event('input', { bubbles: true })); return b.disabled ? null : b; }
    }
    return null;
  };
  let pide = false; N.win.addEventListener('nexo:fenix:recovery', (e) => { if (e.detail.state === 'need_pin') pide = true; });
  N.bi.fenix.startRecovery('Nuevo');
  const dijo = new Set();
  r.recuperada_s = await waitFor(async () => {
    contacts.forEach((x) => { const b = !dijo.has(x) && si(x); if (b) { dijo.add(x); click(P[x].win, b); } });
    if (pide) { pide = false; await N.bi.fenix.recoveryPin(PIN); }
    return !!nN.files.get('nexo_fenix.json');
  }, 240000);
  r.dijeron_si = [...dijo].sort().join('');
  await waitFor(() => (json(nN, 'nexo_fenix_aviso.json') || {}).mine, 15000);
  await sleep(1500);
  N.win.close(); nN.destroyActivity(); await sleep(1500); nN.load(); N = await boot('N', nN);
  const pubN = (json(nN, 'nexo_e2e_identity.json') || {}).pub, mine = (json(nN, 'nexo_fenix_entorno.json') || {}).mine || {};
  r.registro = { ep: mine.ep, fe: (mine.att || []).length, con_pin: (mine.att || []).some((a) => (a.ev || []).includes('pin')) };
  ok.cuenta_con_llave_nueva = N.bi.localNexoId.toLowerCase() === idA && !!pubN && pubN !== pubA && N.win.vaultLoadContacts().length === contacts.length;
  const llave = (x) => { const c = P[x].win.vaultLoadContacts().find((k) => String(k.nexoId).toLowerCase() === idA) || {}; return c.publicKey === pubN; };
  r.acepta_cerca_s = await waitFor(() => llave('B'), 60000); ok.acepta_el_de_cerca = llave('B');
  if (caso === 'a') { r.aceptan_lejos_s = await waitFor(() => ['C', 'D', 'E'].every(llave), 60000); ok.aceptan_los_de_lejos = ['C', 'D', 'E'].every(llave); r.lejos = ['C', 'D', 'E'].filter(llave).join(''); }
  const ficha = (x) => P[x].win.vaultLoadContacts().find((k) => String(k.nexoId).toLowerCase() === idA) || {};
  // el mismo registro llega varias veces a la vez (suelto y dentro del aviso): la llave de antes que queda apuntada es la de antes de verdad
  ok.guardan_la_llave_de_antes = contacts.every((x) => (ficha(x).fe || {}).prevIk === pubA);
  const tiene = async (p, con, t) => (await p.win.vaultLoadMessages(con)).some((m) => m.content === t);
  const manda = async (p, a, t) => { await openChatWith(p, a); await sendText(p, t); await closeChat(p); };
  await manda(N, 'B', 'soy yo B');
  ok.mensaje_a_B = (await waitFor(() => tiene(P.B, idA, 'soy yo B'), 60000)) !== null;
  if (caso === 'a') {
    await manda(N, 'C', 'soy yo C');
    ok.mensaje_lejos = (await waitFor(() => tiene(P.C, idA, 'soy yo C'), 60000)) !== null;
    await manda(P.C, 'A', 'de C a N');
    ok.mensaje_de_lejos = (await waitFor(() => tiene(N, id('C'), 'de C a N'), 60000)) !== null;
  }
  const aviso = (x) => { const a = P[x].win.document.querySelector('#nexo-fenix-aviso'); return !!(a && /recuperó su cuenta en otro teléfono/.test(a.textContent) && a.querySelector('.fenix-nofue')); };
  r.aviso_s = await waitFor(() => contacts.every(aviso), 60000); r.avisados = contacts.filter(aviso).join(''); ok.aviso_con_no_fue_el = contacts.every(aviso);
  const quien = caso === 'a' ? 'C' : 'B', rd = ((json(nN, 'nexo_fenix_aviso.json') || {}).mine || {}).rd;
  click(P[quien].win, P[quien].win.document.querySelector('#nexo-fenix-aviso .fenix-nofue'));
  const fuera = (x) => { const d = json(nat[x], 'nexo_fenix_aviso.json') || {}; return !!(rd && d.rev && d.rev[idA] && d.rev[idA].rd.includes(rd)); };
  r.no_fue_el_s = await waitFor(() => contacts.every(fuera), 60000); r.fuera_en = contacts.filter(fuera).join(''); ok.no_fue_el_llega_a_todos = contacts.every(fuera);
  // y vuelven a la llave de antes: el rechazo no deja puesta la del teléfono rechazado, y su registro ya no entra otra vez
  ok.vuelve_la_llave_de_antes = (await waitFor(() => contacts.every((x) => ficha(x).publicKey === pubA), 20000)) !== null;
  ok.N_se_entera = (await waitFor(() => !!((json(nN, 'nexo_fenix_aviso.json') || {}).mine || {}).vetoed, 45000)) !== null;
  await manda(N, 'B', 'tras el no');
  await sleep(6000);
  ok.y_sigue_la_de_antes = contacts.every((x) => ficha(x).publicKey === pubA);
  ok.B_ya_no_le_acepta = !(await tiene(P.B, idA, 'tras el no'));

  r.ok = ok; r.fallan = Object.keys(ok).filter((k) => ok[k] !== true);
  r.resultado = !r.error && !r.fallan.length ? 'OK' : 'FALLO';
  console.log('FENIXENTERO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fenixentero_' + caso + '.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('FENIXENTERO ' + JSON.stringify({ prueba: 'fenixentero', resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 600) })); fs.writeFileSync(path.join(__dirname, 'last_logs_fenixentero.txt'), logs.join('\n')); process.exit(1); });
