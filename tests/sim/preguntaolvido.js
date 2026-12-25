// SEG-M2 (25-12; el porqué, en el repo privado): quien olvidó la respuesta de su pregunta personal recupera su cuenta en SU MISMO teléfono, con todos sus
// contactos delante. La app entera, por donde pasa la persona, sin tocar nada por dentro. A tiene 3 contactos (B, C y D: hacen falta los 3).
//  O1 la pregunta está puesta y protege, y una respuesta equivocada no abre; O2 «No la recuerdo» dice que hacen falta los 3 y «Recuperar mi cuenta» los busca desde el mismo teléfono;
//  O3 los tres confirman por Bluetooth, escribiendo el código, y la cuenta vuelve sin contestar la pregunta; O4 tras cerrar y abrir: mismo NEXO ID y los tres
//  contactos con su nombre; O5 los mensajes de antes, de los dos lados, y las notas para ti; O6 la pregunta olvidada ya no está; O7 se puede poner otra y protege;
//  O8 se escriben después de recuperar, en los dos sentidos. Por internet no se confirma nada: esas tarjetas se quedan sin tocar.
//  O4 también vuelve la lista de bloqueados.
// Uso: node preguntaolvido.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
require('./solo_ci');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 600000, lostMs: 3600000, tickMs: 3000, rebuildMs: 3000, segMin: 3, segMaxMs: 20000 }; // la regla de verdad (sin n/t de prueba)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let RELAYS = [];
const AJENO = 'nxajeno001'; let T0A = 0; // alguien que A tenía bloqueado
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      if (name === 'A' && !T0A) { T0A = 1; win.localStorage.setItem('nexo_blocked', JSON.stringify({ [AJENO]: 5 })); }
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; win.NEXO_FENIX_TEST = FX; win.confirm = () => true;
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

const tiene = async (p, con, t) => ((await p.win.vaultLoadMessages(con)) || []).some((m) => String(m.content).indexOf(t) >= 0);

(async () => {
  const r = { prueba: 'preguntaolvido', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), contacts = ['B', 'C', 'D'], names = ['A'].concat(contacts), nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n.repeat(2)).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].bi.localNexoId.toLowerCase(), idA = id('A'), ids = {}; names.forEach((n) => { ids[n] = id(n); });
  for (const x of contacts) {
    const others = names.filter((n) => n !== 'A' && n !== x);
    others.forEach((o) => radio.block(nat.A, nat[o]));
    P.A.bi.togglePanel(); const ok = await addFound(P.A, x); P.A.bi.togglePanel();
    await sleep(800); await openChatWith(P.A, x); await sendText(P.A, 'hola ' + x); await sleep(2500); await closeChat(P.A);
    others.forEach((o) => radio.unblock(nat.A, nat[o]));
    if (!ok) { r.error = 'no empareja A' + x; break; }
  }
  const store = (x) => (json(nat[x], 'nexo_fenix_store.json') || { owners: {} }).owners[idA] || null;
  const alDia = () => { const s = json(nat.A, 'nexo_fenix.json'); return !!s && !s.redo && s.n === 3 && contacts.every((x) => { const g = store(x); return g && g.ep === s.ep && g.n === 3; }); };
  r.reparto_s = await waitFor(alDia, 150000);
  let fa = P.A.bi.fenix;
  // Como la persona: Ajustes → Fénix → «Crear mi pregunta personal», con la huella
  const creaEnAjustes = async (q, a) => {
    const w = P.A.win, d = w.document; w.dispatchEvent(new w.CustomEvent('nexo:ui:settings')); await sleep(600);
    if (!d.getElementById('nexo-fenix-preg')) return 'sin botón'; click(w, d.getElementById('nexo-fenix-preg')); await waitFor(() => d.getElementById('nexo-fenix-preg-crear'), 8000);
    const pon = (c, v) => { const i = d.querySelector('#nexo-fenix-preg-crear ' + c); if (i) { i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); } };
    pon('.preg-q', q); pon('.preg-a', a); click(w, d.querySelector('#nexo-fenix-preg-crear .preg-ok'));
    return (await waitFor(() => fa.state.pg && !d.getElementById('nexo-fenix-preg-crear'), 30000)) !== null ? '' : 'no se guardó';
  };
  const Q = '¿Qué rompí en casa de Lola?', protege = () => alDia() && contacts.every((x) => store(x).pg) && fa.preguntaEstado().activa;
  // lo que había antes: mensajes de los dos lados y una nota
  for (const x of contacts) { await openChatWith(P[x], 'A'); await sendText(P[x], 'soy ' + x + ', de antes'); await closeChat(P[x]); }
  r.antes_s = await waitFor(async () => { for (const x of contacts) if (!(await tiene(P.A, id(x), 'de antes')) || !(await tiene(P[x], idA, 'hola ' + x))) return false; return true; }, 60000);
  click(P.A.win, P.A.win.document.getElementById('nexo-profile-btn')); await sleep(500); click(P.A.win, P.A.win.document.getElementById('nexo-open-notas')); await sleep(700);
  await sendText(P.A, 'mi nota de antes'); await sleep(1000); await closeChat(P.A);
  r.nota_antes = await tiene(P.A, idA, 'mi nota de antes');
  r.creada = await creaEnAjustes(Q, 'El jarrón azul');
  r.protege_s = await waitFor(protege, 150000);
  const mala = await fa.puertaPregunta('no me acuerdo');
  r.O1_puesta_y_no_abre = r.creada === '' && r.protege_s !== null && !!mala && mala.err === 'mal' && (await fa.puertaPasar()) === false;

  nat.A.files.delete('nexo_blocked.json'); // su lista de bloqueados, como en un teléfono sin ella: tiene que volver con la cuenta
  // Ajustes → «Recuperar mi cuenta», en el mismo teléfono
  const w = P.A.win, d = w.document, cods = {}, ev = [];
  w.addEventListener('nexo:fenix:recovery', (e) => { ev.push(e.detail); if (e.detail.state === 'code' && !e.detail.gnet) cods[e.detail.g] = e.detail.sas; });
  let vuelta = false; w.addEventListener('nexo:fenix:restored', () => { vuelta = true; });
  w.dispatchEvent(new w.CustomEvent('nexo:ui:settings')); await sleep(600);
  // «No la recuerdo», al ir a quitarla, dice cuántos hacen falta y lleva a recuperarla aquí mismo
  const PU = '#nexo-fenix-preg-puerta'; click(w, d.getElementById('nexo-fenix-preg-quita')); await waitFor(() => d.querySelector(PU + ' .preg-no'), 8000); click(w, d.querySelector(PU + ' .preg-no'));
  const dice = (d.querySelector(PU) || {}).textContent || ''; r.O2_dice_cuantos = /en este mismo teléfono con 3 contactos en persona/.test(dice) && !/puede confirmarte/.test(dice); click(w, d.querySelector(PU + ' .preg-rec')); await sleep(300);
  r.O2_empieza = !!fa.recovery && /Cancelar/.test((d.getElementById('nexo-fenix-recover') || {}).textContent || '') && !d.querySelector(PU);
  const dijo = new Set();
  const confirma = (x) => { // solo la tarjeta de cerca; la de internet no se toca
    for (const c of P[x].win.document.querySelectorAll('#nexo-fenix-ask .fenix-req')) {
      if (/:n(\.\d+)?$/.test(c.getAttribute('data-rid')) || !cods[id(x)]) continue;
      const i = c.querySelector('input.fenix-codigo'), b = c.querySelector('.fenix-yes'); if (!i || !b) continue;
      i.value = cods[id(x)]; i.dispatchEvent(new P[x].win.Event('input', { bubbles: true })); if (b.disabled) continue; dijo.add(x); click(P[x].win, b);
    }
  };
  r.O3_vuelve_s = await waitFor(() => { contacts.forEach((x) => { if (!dijo.has(x)) confirma(x); }); return vuelta; }, 240000);
  r.dijeron_si = [...dijo].sort().join(''); r.estados = [...new Set(ev.map((e) => e.state))].join(',');
  r.O3_sin_contestar = vuelta && r.dijeron_si === 'BCD' && !ev.some((e) => /^pregunta_/.test(e.state));
  await sleep(2500);

  // como cuando la app se reinicia sola
  P.A.win.close(); nat.A.destroyActivity(); await sleep(1500); nat.A.load(); P.A = await boot('A', nat.A); fa = P.A.bi.fenix;
  const cs = P.A.win.vaultLoadContacts() || [];
  r.O4_mismo_id = P.A.bi.localNexoId.toLowerCase() === idA; r.O4_contactos = cs.length === 3 && contacts.every((x) => cs.some((c) => String(c.nexoId).toLowerCase() === ids[x] && c.name === x));
  r.O4_bloqueados = Object.keys(JSON.parse(P.A.win.localStorage.getItem('nexo_blocked') || '{}')).join() === AJENO;
  const faltan = [];
  for (const x of contacts) { if (!(await tiene(P.A, ids[x], 'hola ' + x))) faltan.push('mio_' + x); if (!(await tiene(P.A, ids[x], 'soy ' + x + ', de antes'))) faltan.push('suyo_' + x); }
  r.faltan_mensajes = faltan; r.O5_mensajes = faltan.length === 0; r.O5_notas = await tiene(P.A, idA, 'mi nota de antes');
  const pe = await fa.puertaEstado(); r.O6_sin_la_olvidada = pe.pide === false && !((json(nat.A, 'nexo_fenix.json') || {}).pg);
  r.reparto2_s = await waitFor(alDia, 180000);
  r.O7_otra = await creaEnAjustes('¿Dónde aprendí a nadar?', 'En la presa vieja') === '';
  r.O7_protege_s = await waitFor(protege, 180000);
  for (const x of contacts) { await openChatWith(P.A, x); await sendText(P.A, 'he vuelto ' + x); await closeChat(P.A); }
  r.O8_me_leen_s = await waitFor(async () => { for (const x of contacts) if (!(await tiene(P[x], idA, 'he vuelto ' + x))) return false; return true; }, 90000);
  for (const x of contacts) { await openChatWith(P[x], 'A'); await sendText(P[x], 'bienvenido, ' + x); await closeChat(P[x]); }
  r.O8_les_leo_s = await waitFor(async () => { for (const x of contacts) if (!(await tiene(P.A, ids[x], 'bienvenido, ' + x))) return false; return true; }, 90000);

  const fails = Object.keys(r).filter((k) => (/^O\d/.test(k) && !/_s$/.test(k) && r[k] !== true) || (/_s$/.test(k) && r[k] === null)); if (r.nota_antes !== true) fails.push('nota_antes'); if (r.error) fails.push('error');
  r.FALLOS = fails;
  console.log('PREGUNTAOLVIDO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_preguntaolvido.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('PREGUNTAOLVIDO ' + JSON.stringify({ prueba: 'preguntaolvido', FALLOS: ['error'], error: String((e && e.stack) || e).slice(0, 600) })); fs.writeFileSync(path.join(__dirname, 'last_logs_preguntaolvido.txt'), logs.join('\n')); process.exit(1); });
