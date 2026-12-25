// SEG-M2 (25-12; el porqué, en el repo privado): recuperar en persona cuando la pregunta no sirve, con 4 contactos (hacen falta los 4) y la app entera.
//  --vieja: el teléfono nuevo lleva una versión que no conoce la pregunta (NEXO_VIEJA=<dir_build> usa una de verdad; sin él, se le quita a la de ahora lo que la entiende)
//  --agotados: los guardianes ya gastaron los 10 intentos
//  V1 la pregunta protege; V2 por internet, con el código bien, no sale nada; V3 agotados: lo dice y dice cuántos hacen falta en persona; con la vieja no se enseña nada ni falla;
//  V4 los cuatro en persona, escribiendo el código: la cuenta vuelve sin contestar; V5 con sus cuatro contactos y sin nada a medias.
// Uso: node preguntapersona.js <dir_build> --vieja | --agotados
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
require('./solo_ci');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), VIEJA = process.argv.includes('--vieja'), DEVERDAD = process.env.NEXO_VIEJA ? path.resolve(process.env.NEXO_VIEJA) : '', MODO = VIEJA ? 'PREGUNTAVIEJA' : 'PREGUNTAAGOTADA';
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 600000, lostMs: 3600000, tickMs: 3000, rebuildMs: 3000, segMin: 3, segMaxMs: 20000 }; // la regla de verdad (sin n/t de prueba)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let RELAYS = [];
async function boot(name, native, dir) {
  dir = dir || buildDir;
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(dir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; win.NEXO_FENIX_TEST = FX; win.NEXO_FENIX_ENTORNO = false; /* S3 r4 (rojo #3500): esta prueba es la Fase 3 de ANTES del Entorno (recuperar con la MISMA llave, aviso «No fue él» de 24 h); con FE_ON_DEFAULT = true la cuenta se recupera con llave NUEVA (sucesión, por diseño) y ese flujo lo prueba fenixentorno.js */ win.confirm = () => true;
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
  const r = { prueba: MODO, build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), contacts = ['B', 'C', 'D', 'E'], names = ['A'].concat(contacts), nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n.repeat(2)).join(':') + ':0' + (i + 1), n === 'D' ? Object.assign({}, opts, { sinOprf: true }) : opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].bi.localNexoId.toLowerCase(), idA = id('A');
  for (const x of contacts) {
    const others = names.filter((n) => n !== 'A' && n !== x);
    others.forEach((o) => radio.block(nat.A, nat[o]));
    P.A.bi.togglePanel(); const ok = await addFound(P.A, x); P.A.bi.togglePanel();
    await sleep(800); await openChatWith(P.A, x); await sendText(P.A, 'hola ' + x); await sleep(2500); await closeChat(P.A);
    others.forEach((o) => radio.unblock(nat.A, nat[o]));
    if (!ok) { r.error = 'no empareja A' + x; break; }
  }
  const store = (x) => (json(nat[x], 'nexo_fenix_store.json') || { owners: {} }).owners[idA] || null;
  const alDia = () => { const s = json(nat.A, 'nexo_fenix.json'); return !!s && !s.redo && s.n === 4 && contacts.every((x) => { const g = store(x); return g && g.ep === s.ep && g.n === 4; }); };
  r.reparto_s = await waitFor(alDia, 150000);
  const fa = P.A.bi.fenix;
  // Como la persona: Ajustes → Fénix → «Crear mi pregunta personal», con la huella
  const creaEnAjustes = async (q, a) => {
    const w = P.A.win, d = w.document; w.dispatchEvent(new w.CustomEvent('nexo:ui:settings')); await sleep(600);
    if (!d.getElementById('nexo-fenix-preg')) return 'sin botón'; click(w, d.getElementById('nexo-fenix-preg')); await waitFor(() => d.getElementById('nexo-fenix-preg-crear'), 8000);
    const pon = (c, v) => { const i = d.querySelector('#nexo-fenix-preg-crear ' + c); if (i) { i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); } };
    pon('.preg-q', q); pon('.preg-a', a); click(w, d.querySelector('#nexo-fenix-preg-crear .preg-ok'));
    return (await waitFor(() => fa.state.pg && !d.getElementById('nexo-fenix-preg-crear'), 30000)) !== null ? '' : 'no se guardó';
  };
  r.V1_puesta = (await creaEnAjustes('¿Qué rompí en casa de Lola?', 'El jarrón azul')) === '';
  r.V1_protege_s = await waitFor(() => alDia() && contacts.every((x) => store(x).pg) && fa.preguntaEstado().activa, 150000);
  if (!VIEJA) for (const x of contacts) { const f = P[x].bi.fenix, c = await f._opCont(); c[idA + '_n'] = { n: 10, until: 0, seen: 0 }; await f._opGuardar(); }
  P.A.win.close(); nat.A.destroyActivity();
  names.forEach((n) => { if (n !== 'A') radio.block(nat.A, nat[n]); });
  const nN = new NativePhone('N', 'AB:0E:0E:0E:0E:09', opts); radio.add(nN); nN.load();
  contacts.forEach((x) => radio.block(nN, nat[x]));
  const N = await boot('N', nN, VIEJA && DEVERDAD), fx = N.bi.fenix; if (VIEJA && !DEVERDAD) { fx._onPregunta = () => {}; } r.vieja = VIEJA ? DEVERDAD || 'imitada' : '';
  await waitFor(() => N.bi.net && N.bi.net.online(), 20000);
  const cods = {}, ev = []; N.win.addEventListener('nexo:fenix:recovery', (e) => { const d = e.detail; ev.push(d); if (d.state === 'code') cods[d.g + (d.gnet ? ':n' : '')] = d.sas; });
  let vuelta = false; N.win.addEventListener('nexo:fenix:restored', () => { vuelta = true; });
  fx.startRecovery('Nuevo');
  const dieron = () => { const m = (fx.recovery && fx.recovery.pieces[idA]) || {}; return contacts.filter((x) => Object.values(m).some((p) => String(p.by).toLowerCase() === id(x))).join(''); };
  // De uno en uno, en persona; los demás, mientras, por internet con el código bien escrito
  const cerca = [], porNet = [], toca = () => { contacts.forEach((x) => {
    for (const c of P[x].win.document.querySelectorAll('#nexo-fenix-ask .fenix-req')) {
      const net = /:n(\.\d+)?$/.test(c.getAttribute('data-rid')), cod = cods[id(x) + (net ? ':n' : '')], i = c.querySelector('input.fenix-codigo'), b = c.querySelector('.fenix-yes'); if (!cod || !i || !b || (net ? porNet : cerca).includes(x)) continue;
      i.value = cod; i.dispatchEvent(new P[x].win.Event('input', { bubbles: true })); if (b.disabled) continue; (net ? porNet : cerca).push(x); click(P[x].win, b);
    }
  }); };
  radio.unblock(nN, nat.B); r.primero_s = await waitFor(() => { toca(); return dieron().includes('B'); }, 120000);
  r.net_s = await waitFor(() => { toca(); return porNet.filter((x) => x !== 'B').length === 3; }, 120000); await sleep(5000);
  const tarjeta = () => ['ask', 'sale'].map((k) => (N.win.document.getElementById('nexo-fenix-preg-' + k) || {}).textContent || '').join(' ');
  r.V2_por_internet_no_sale = dieron() === 'B' && !vuelta;
  if (VIEJA) r.V3_no_se_ensena_nada = !tarjeta().trim();
  else {
    // Contesta como la persona, y bien: ni así
    const d = N.win.document, campo = () => d.querySelector('#nexo-fenix-preg-ask .preg-a'); r.V3_pregunta_s = await waitFor(campo, 60000);
    if (campo()) { campo().value = 'El jarrón azul'; campo().dispatchEvent(new N.win.Event('input', { bubbles: true })); click(N.win, d.querySelector('#nexo-fenix-preg-ask .preg-ok')); }
    r.V3_dice_agotados_s = await waitFor(() => /podrás contestar otra vez dentro de 7 días, más o menos/.test(tarjeta()), 60000); r.dice = tarjeta().slice(0, 260); r.V3_dice_cuantos = /4 contactos tienen que confirmarte en persona/.test(tarjeta()); r.V3_no_sale = dieron() === 'B' && !vuelta;
  }
  ['C', 'D', 'E'].forEach((x) => radio.unblock(nN, nat[x]));
  r.V4_vuelve_s = await waitFor(() => { toca(); return vuelta; }, 240000); r.en_persona = cerca.slice().sort().join(''); r.V4_los_cuatro = r.en_persona === 'BCDE'; r.estados = [...new Set(ev.map((e) => e.state))].join(',');
  await sleep(2500); const cs = N.win.vaultLoadContacts() || []; r.V5_contactos = contacts.every((x) => cs.some((c) => String(c.nexoId).toLowerCase() === id(x)));
  const fails = Object.keys(r).filter((k) => (/^V\d/.test(k) && !/_s$/.test(k) && r[k] !== true) || (/_s$/.test(k) && r[k] === null)); if (r.error) fails.push('error');
  r.FALLOS = fails; console.log(MODO + ' ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_' + MODO.toLowerCase() + '.txt'), logs.join('\n'));
  await r1.stop(); await r2.stop(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(MODO + ' ' + JSON.stringify({ prueba: MODO, FALLOS: ['error'], error: String((e && e.stack) || e).slice(0, 600) })); fs.writeFileSync(path.join(__dirname, 'last_logs_' + MODO.toLowerCase() + '.txt'), logs.join('\n')); process.exit(1); });
