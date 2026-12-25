// SEG-M2 (25-12; el porqué, en el repo privado): con pregunta personal puesta, borrar (o --bloquear) a quien guarda una parte del respaldo es
// inmediato, pero el respaldo cambia a los 7 días de teléfono encendido. La app entera, por la pantalla. A tiene 3 contactos: B, C y D.
//  G1 la pregunta protege; G2 D sale en el acto y el respaldo sigue igual (3 de 3, la misma copia en B y C, y D conserva su parte); G3 ni cerrar la app,
//  ni reiniciar el teléfono, ni 6 días lo cambian; G4 a los 7 días, copia nueva con B y C (2 de 2); G5 al bloqueado no se le pide que borre nada;
//  G6 el aviso al borrado (pierde la caja de escribir, y podría borrar a su vez a A: su app tiraría la parte) espera a que su parte ya no haga falta; G7 y entonces le llega; G8 la tarjeta dice que cambia en 7 días; G9 y Ajustes, cuánto falta.
// El tiempo es el que cuenta el teléfono (nat.A.reloj), no la fecha. Uso: node guardianborrado.js <dir_build> [--bloquear]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
require('./solo_ci');

const buildDir = path.resolve(process.argv.slice(2).filter((a) => !a.startsWith('-'))[0] || path.join(__dirname, 'builds/wip'));
const BLOQ = process.argv.includes('--bloquear'), TAG = BLOQ ? 'GUARDIANBLOQUEADO' : 'GUARDIANBORRADO', LOGF = 'last_logs_' + TAG.toLowerCase() + '.txt';
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 600000, lostMs: 3600000, tickMs: 1200, rebuildMs: 1200, segMin: 3, segMaxMs: 20000 }; // la regla de verdad (sin n/t de prueba)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let RELAYS = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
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
  const r = { prueba: TAG.toLowerCase(), build: path.basename(buildDir) };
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
  r.creada = await creaEnAjustes(Q, 'El jarrón azul');
  for (let i = 0; i < 4 && P.A.win.document.getElementById('nexo-settings-sheet'); i++) { click(P.A.win, P.A.win.document.getElementById('nexo-settings-close')); await sleep(400); } // la persona cierra Ajustes antes de ir a su lista
  r.G1_protege_s = await waitFor(protege, 150000);
  const est = () => json(nat.A, 'nexo_fenix.json') || {}, foto = () => { const s = est(); return [s.ep, s.n, s.t, s.redo || '', s.k].join('|'); };
  // vueltas del respaldo ya hechas (no un tiempo): lo que no cambia en 4 vueltas no iba a cambiar por sí solo
  const vueltas = async (n) => { const f = P.A.bi.fenix, o = f._ownerTick; let c = 0; f._ownerTick = async function () { const x = await o.apply(this, arguments); c++; return x; }; const s = await waitFor(() => c >= n, 90000); f._ownerTick = o; return s; };
  await vueltas(2); const F0 = foto(), E0 = est().ep, DIA = 24 * 3600000, menuDe = async (x) => {
    const w = P.A.win, row = Array.from(w.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((q) => (q.querySelector('.ble-contact-name') || {}).textContent === x); if (!row) return null;
    click(w, row.querySelector('.ble-contact-avatar')); await sleep(300); return w.document.querySelector('.ble-contact-menu');
  };
  const igual = () => foto() === F0 && ['B', 'C'].every((x) => (store(x) || {}).ep === E0) && (store('D') || {}).ep === E0;
  const m = await menuDe('D'); click(P.A.win, m && m.querySelector('[data-action="' + (BLOQ ? 'block' : 'delete') + '"]')); await sleep(400);
  if (BLOQ) { click(P.A.win, P.A.win.document.querySelector('#nexo-block-menu .chat-block')); await waitFor(() => !P.A.win.document.getElementById('nexo-block-menu'), 5000); }
  r.G2_en_el_acto = BLOQ ? Object.keys(JSON.parse(P.A.win.localStorage.getItem('nexo_blocked') || '{}')).join() === ids.D : !(P.A.win.vaultLoadContacts() || []).some((c) => String(c.nexoId).toLowerCase() === ids.D);
  const sinCaja = () => !!((P.D.win.vaultLoadContacts() || []).find((c) => String(c.nexoId).toLowerCase() === idA) || {}).sinMi;
  r.G2_vueltas_s = await vueltas(4); r.G2_sigue_igual = igual(); r.G2_foto = [F0.slice(0, 12), foto().slice(0, 12)];
  // Lo que se ve: la tarjeta, y la línea en Ajustes; «Ahora no» no cambia nada
  const dA = () => P.A.win.document, tarj = () => dA().getElementById('nexo-fenix-guarda');
  r.G8_tarjeta_s = await waitFor(tarj, 8000); const dice = (tarj() || {}).textContent || ''; r.G8_dice = /Tu respaldo cambia en 7 días/.test(dice) && /^.*D guardaba una parte/.test(dice) && !/✕/.test(dice);
  click(P.A.win, tarj() && tarj().querySelector('.guarda-no')); await sleep(200);
  P.A.win.dispatchEvent(new P.A.win.CustomEvent('nexo:ui:settings')); await waitFor(() => dA().querySelector('.guarda-linea'), 8000);
  r.G9_ajustes = !tarj() && /Cambio pendiente: 7 días/.test((dA().getElementById('nexo-fenix-preg-box') || {}).textContent || '') && !!dA().getElementById('nexo-fenix-guarda-si');
  for (let i = 0; i < 4 && dA().getElementById('nexo-settings-sheet'); i++) { click(P.A.win, dA().getElementById('nexo-settings-close')); await sleep(400); }
  const luego = async (ms) => { nat.A.reloj = nat.A.reloj || { ms: 1000, arranque: 1 }; await vueltas(2); nat.A.reloj.ms += ms; return vueltas(3); };
  r.G3_tres_dias_s = await luego(3 * DIA);
  P.A.win.close(); nat.A.destroyActivity(); await sleep(1500); nat.A.reloj = { ms: 1000, arranque: 2 }; nat.A.load(); P.A = await boot('A', nat.A); fa = P.A.bi.fenix;
  r.G3_reinicio_s = await luego(3 * DIA + 20 * 3600000); r.G3_sigue_igual = igual(); r.G6_aviso_espera = !sinCaja();
  r.G4_siete_dias_s = await luego(6 * 3600000);
  r.G4_cambia_s = await waitFor(() => { const s = est(); return s.t === 2 && s.n === 2 && !s.redo && s.ep > E0 && ['B', 'C'].every((x) => { const g = store(x); return g && g.ep === s.ep && g.n === 2; }); }, 120000);
  r.G4_con_pregunta = ['B', 'C'].every((x) => !!(store(x) || {}).pg);
  if (!BLOQ) r.G7_aviso_llega_s = await waitFor(sinCaja, 120000);
  if (BLOQ) { r.G5_vueltas_s = await vueltas(4); r.G5_nada_al_bloqueado = (store('D') || {}).ep === E0; }

  const fails = Object.keys(r).filter((k) => (/^G\d/.test(k) && !/_s$|_foto$/.test(k) && r[k] !== true) || (/_s$/.test(k) && r[k] === null)); if (r.creada !== '') fails.push('creada'); if (r.error) fails.push('error');
  r.FALLOS = fails;
  console.log(TAG + ' ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, LOGF), logs.join('\n'));
  await r1.stop(); await r2.stop();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ prueba: TAG.toLowerCase(), FALLOS: ['error'], error: String((e && e.stack) || e).slice(0, 600) })); fs.writeFileSync(path.join(__dirname, LOGF), logs.join('\n')); process.exit(1); });
