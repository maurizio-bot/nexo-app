// SEG-M2 parte 2 (dueño 23-12; diseño en el repo privado): la pregunta personal al recuperar la cuenta, con la app entera.
//  A (3 contactos: B y C con Keystore, D sin él) pone su pregunta; N recupera con B en persona y C y D por internet, con el código bien escrito.
//  P1 la respuesta no está en claro en ningún guardián, y a cada uno le falta SU pimienta; P2 la llave del chip: B y C sí, D no
//  P3 en persona no se pregunta: B entrega; P4 con el código bien y sin contestar, C y D NO entregan, y N ve la pregunta
//  P5 respuesta mala: no sale nada, dice a qué hora y gasta el intento de UN guardián, guardado en su disco
//  P6 la buena (sin acentos, en mayúsculas): D entrega; el que está esperando, no; P7 pasada su espera, C entrega y la cuenta vuelve
//  P8 la pregunta sigue puesta en el teléfono nuevo.
// Uso: node pregunta.js <dir_build>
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
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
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
  const r = { prueba: 'pregunta', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio(), contacts = ['B', 'C', 'D'], names = ['A'].concat(contacts), nat = {}, P = {};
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
  const alDia = () => { const s = json(nat.A, 'nexo_fenix.json'); return !!s && !s.redo && s.n === 3 && contacts.every((x) => { const g = store(x); return g && g.ep === s.ep && g.n === 3; }); };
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
  if (fa.setPregunta) {
    r.P0_no_vale = [await fa.setPregunta('¿Mi perro Toby?', 'toby'), await fa.setPregunta('¿Mi gato?', 'a.'), await creaEnAjustes('¿Qué rompí en casa de Lola?', 'El jarrón azul')].join('|') === 'dentro|corta|';
    r.pregunta_s = await waitFor(() => alDia() && contacts.every((x) => store(x).pg) && fa.preguntaEstado().activa, 150000);
    const pg = (x) => (store(x) || {}).pg || {};
    r.P1_nada_en_claro = contacts.every((x) => ![...nat[x].files.values()].some((f) => /jarr[oó]n/i.test(String(f)))) && contacts.every((x) => pg(x).p && !pg(x).p[id(x)] && Object.keys(pg(x).p).length === 2);
    r.P2_llave_del_chip = !!pg('B').op && !!pg('C').op && pg('D').op === '';
  }
  P.A.win.close(); nat.A.destroyActivity();
  names.forEach((n) => { if (n !== 'A') radio.block(nat.A, nat[n]); });
  const nN = new NativePhone('N', 'EE:0E:0E:0E:0E:09', opts); radio.add(nN); nN.load();
  ['C', 'D'].forEach((x) => radio.block(nN, nat[x]));
  const N = await boot('N', nN), fx = N.bi.fenix;
  await waitFor(() => N.bi.net && N.bi.net.online(), 20000);
  const cods = {}, ev = []; N.win.addEventListener('nexo:fenix:recovery', (e) => { const d = e.detail; ev.push(d); if (d.state === 'code') cods[d.g + (d.gnet ? ':n' : '')] = d.sas; });
  const yesBtn = (x) => {
    for (const c of P[x].win.document.querySelectorAll('#nexo-fenix-ask .fenix-req')) {
      const cod = cods[id(x) + (/:n(\.\d+)?$/.test(c.getAttribute('data-rid')) ? ':n' : '')], i = c.querySelector('input.fenix-codigo'), b = c.querySelector('.fenix-yes');
      if (cod && i && b) { i.value = cod; i.dispatchEvent(new P[x].win.Event('input', { bubbles: true })); return b.disabled ? null : b; }
    }
    return null;
  };
  fx.startRecovery('Nuevo');
  const si = [];
  r.codigos_s = await waitFor(() => { contacts.forEach((x) => { if (si.includes(x)) return; const b = yesBtn(x); if (b) { si.push(x); click(P[x].win, b); } }); return si.length === 3; }, 180000);
  const dieron = () => { const m = (fx.recovery && fx.recovery.pieces[idA]) || {}; return contacts.filter((x) => Object.values(m).some((p) => String(p.by).toLowerCase() === id(x))).join(''); };
  const hecha = () => !!nN.files.get('nexo_fenix.json');
  r.P3_en_persona_entrega = (await waitFor(() => dieron().includes('B') || hecha(), 60000)) !== null;
  const pedida = () => ev.some((d) => d.state === 'need_pregunta' && d.q === '¿Qué rompí en casa de Lola?');
  await waitFor(() => hecha() || (pedida() && fx.recovery && Object.keys(fx.recovery.pgQ || {}).length === 2), 60000); await sleep(4000);
  r.P4_sin_contestar_no_entregan = !hecha() && dieron() === 'B' && pedida();
  // El teléfono nuevo contesta en la tarjeta que le sale
  const contesta = async (a) => {
    const w = N.win, d = w.document, i = d.querySelector('#nexo-fenix-preg-ask .preg-a'); if (!i) return 'sin tarjeta';
    const n = ev.length; i.value = a; i.dispatchEvent(new w.Event('input', { bubbles: true })); click(w, d.querySelector('#nexo-fenix-preg-ask .preg-ok'));
    await waitFor(() => !i.isConnected, 60000); const m = ev.slice(n).filter((x) => /^pregunta_/.test(x.state))[0]; return m ? m.state.slice(9) : 'ok';
  };
  const cuenta = (x) => ((json(nat[x], 'nexo_fenix_oprf.json') || {})[idA + '_n'] || {}).n || 0;
  if (fx.recoveryPregunta && !hecha()) {
    r.mala = await contesta('la lámpara');
    const m = ev.filter((d) => d.state === 'pregunta_mal')[0]; await sleep(1500);
    r.P5_mala = r.mala === 'mal' && !!m && m.until > Date.now() + 13 * 60000 && dieron() === 'B' && cuenta('C') + cuenta('D') === 1;
    const malo = cuenta('C') ? 'C' : 'D', otro = malo === 'C' ? 'D' : 'C'; r.gastado = malo;
    r.buena = await contesta(' EL JARRON,  AZUL ');
    await waitFor(() => dieron().length === 2, 20000);
    r.P6_buena = r.buena === 'ok' && dieron().split('').sort().join('') === ['B', otro].sort().join('') && !hecha() && cuenta(otro) === 0;
    const c = await P[malo].bi.fenix._opCont(); c[idA + '_n'].until = 0; c[idA + '_n'].seen = 0; fx.recovery.pgQ[id(malo)].hasta = 0; // pasaron sus 15 minutos
    fx._pgMira(fx.recovery); // (lo hace sola a su hora)
  }
  r.P7_recuperada_s = await waitFor(hecha, 60000);
  r.P7_recuperada = r.P7_recuperada_s !== null && !!fx.recovery && fx.recovery.done === true;
  await sleep(1500);
  const sN = json(nN, 'nexo_fenix.json') || {}; r.P8_sigue_puesta = !!sN.pg && sN.pg.q === '¿Qué rompí en casa de Lola?';
  const fails = Object.keys(r).filter((k) => (/^P\d/.test(k) && !/_s$/.test(k) && r[k] !== true) || (/_s$/.test(k) && r[k] === null)); if (r.error) fails.push('error');
  r.FALLOS = fails;
  console.log('PREGUNTA ' + JSON.stringify(r));
  if (fails.length || process.env.DETALLE) console.error(logs.filter((l) => /FENIX|error/.test(l)).slice(-60).join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('FALLO', e && e.stack); process.exit(1); });
