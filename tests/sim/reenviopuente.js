// F-122 (ciudad/caminata-4 y 5, 23-12): un mensaje sin ✓✓ salía por el puente cada pocos segundos, hasta 80 veces: en una multitud gasta la radio de otros.
// A y C son contactos y no se alcanzan; B, en medio, desconocido. Solo Bluetooth. B se queda con lo que va para C y no lo entrega.
//  R1  B ni siquiera dice que lo guarda: las veces que A lo manda se espacian;  R2  B dice que lo guarda (custodia) y lo tira: igual;
//  R3  en cuanto B entrega de verdad, los dos mensajes llegan.
//  --perdida (F-139, 24-12): el puente dice que lo guarda, se va sin entregarlo y vuelve; la búsqueda de camino que tocaba no salió (freno de 45 s):
//      R4 el mensaje llega igual en pocos minutos (antes no se volvía a buscar y esperaba al siguiente plazo, de 3 a 30 min).
//  --tarde (F-194, 25-12: 156 «no llegó la confirmación» en un día): C recibe el mensaje, pero su confirmación a B sale cuando B ya dejó de esperarla:
//      R5 la primera confirmación tardía basta: B lo quita de su cola y no lo manda más;  R6 la misma confirmación por otro teléfono no quita nada;
//      R7 con dos paquetes distintos del mismo id entregados a C no se sabe cuál confirma: no se quita ninguno, tampoco si la otra ya salió;
//      R8 un ack que cualquiera pudo escribir y llega por C no lo quita.
// Uso: node reenviopuente.js <dir_build> [--perdida | --tarde]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const viejo = process.argv.includes('--viejo'), oldDir = viejo && process.env.NEXO_OLD_DIR ? path.resolve(process.env.NEXO_OLD_DIR) : null;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
// Lo que recibe cada teléfono por radio, por quién se lo manda (también lo que no llega a la app)
const air = {};
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) {
  const t = Buffer.isBuffer(chunk) || chunk instanceof Uint8Array ? Buffer.from(chunk).toString('latin1') : String(chunk);
  (air[this.name] = air[this.name] || []).push({ from: String(from), t });
  return orig.call(this, from, chunk, source);
};
const logs = [];
async function boot(name, native) {
  const dir = name === 'B' && oldDir ? oldDir : buildDir;
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(dir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
// Pulsa el "+" de la fila del teléfono `name` en "dispositivos nuevos" (puede haber otros listados)
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const status = (p, text) => { const el = Array.from(p.win.document.querySelectorAll('#messages-container .message.own')).find((m) => m.textContent.indexOf(text) >= 0); const s = el && el.querySelector('.msg-status'); return s ? s.className.replace('msg-status status-', '') : null; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const r = { prueba: 'reenviopuente' }, mal = [];
  const ok = (k, v, info) => { r[k] = v === true ? true : (info === undefined ? v : info); if (v !== true) mal.push(k); };
  const radio = new Radio(), names = ['A', 'B', 'C', 'D'], nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':'), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId;
  const solo = (pares) => names.forEach((x, i) => names.slice(i + 1).forEach((y) => { if (pares.includes(x + y)) radio.unblock(nat[x], nat[y]); else radio.block(nat[x], nat[y]); }));
  solo(['AC', viejo ? 'BC' : 'BD']);   // cada pareja se agrega lejos de la otra
  const pareja = async (x, y) => {
    P[x].win.bleInterface.togglePanel(); await addFound(P[x], y); if (P[x].win.document.getElementById('ble-panel').classList.contains('active')) P[x].win.bleInterface.togglePanel(); await sleep(500);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y);
    const clave = (a, b2) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b2) || {}).publicKey;
    await waitFor(() => clave(x, y) && clave(y, x), 20000); await sleep(1500); await closeChat(P[x]);
    return clave(x, y) && clave(y, x);
  };
  if (viejo) { const a = await pareja('A', 'C'); solo(['BC']); ok('emparejan', a && await pareja('B', 'C')); }
  else ok('emparejan', (await Promise.all([pareja('A', 'C'), pareja('B', 'D')])).every(Boolean));
  if (viejo && !oldDir) { // la 3738 no conoce el enlace de paso: contesta con su NEXO ID y apunta el enlace al nombre que lee
    const bi = P.B.win.bleInterface, pre = bi._prePayload.bind(bi), man = bi._sendMessageNative.bind(bi), limpia = (x) => (typeof x === 'string' ? x.replace(/,"pa":1/, '').replace(/,"re":("[^"]*"|1)/, '') : x);
    bi._prePayload = (d) => pre(Object.assign({}, d, { content: limpia(d.content), data: limpia(d.data) }));
    bi._sendMessageNative = (d, c, ...x) => man(d, limpia(c), ...x);
    if (bi.relay.esPaso) { bi.relay.esPaso = () => null; bi.relay.pasoMarca = () => null; }
  }
  ok('de_verdad_anonimos', await waitFor(() => names.every((n) => (viejo && n === 'D') || !P[n].win.bleInterface._isVisible()), 5000) !== null);   // «Agregar» cerrado: nadie anuncia su NEXO ID
  const nm = (x) => String(x || '').replace(/[:-]/g, '').toLowerCase(), t0 = Date.now(), salidas = [];
  const deA = (d) => [nm(nat.A.address), nm(nat.A.initAddress)].includes(nm(d));
  // lo que llega a la app de B para C: 'tira' = sin decir nada; 'guarda' = dice que lo guarda y lo tira; 'bien' = como siempre
  let modo = 'tira';
  { const rel = P.B.win.bleInterface.relay, orig2 = rel.intercept.bind(rel);
    rel.intercept = (p, raw, dev) => { if (p && p.type === 'sx' && deA(dev) && String(p.to).toLowerCase() === id('C').toLowerCase()) { salidas.push({ id: p.msgId, s: (Date.now() - t0) / 1000, modo }); if (modo !== 'bien') { if (modo === 'guarda') rel._sendCustody(dev, p.msgId); return true; } } return orig2(p, raw, dev); }; }
  solo(['AB', 'BC']);
  await waitFor(() => P.A.win.bleInterface.relay.anon.size > 0, 40000);
  const veces = (m) => { const l = salidas.filter((x) => x.modo === m), por = {}; l.forEach((x) => { (por[x.id] = por[x.id] || []).push(Math.round(x.s)); }); return por; };
  const max = (por) => Math.max(0, ...Object.values(por).map((l) => l.length));
  if (process.argv.includes('--perdida')) {
    P.A.win.NEXO_BRIDGE_E2E_MS = 20000; modo = 'guarda';
    await openChatWith(P.A, 'C'); await sendText(P.A, 'uno');
    r.sale_1 = await waitFor(() => salidas.length > 0, 60000); await sleep(3000);
    solo(['BC']); await sleep(6000); solo(['AB', 'BC']); modo = 'bien';
    r.R4_s = await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'uno'), 150000);
    ok('R4_llega', r.sale_1 !== null && r.R4_s !== null, false);
    r.registro_A = logs.filter((l) => /\[A\]/.test(l) && /\[JUMP\]/.test(l)).slice(-20).map((l) => l.slice(0, 150));
    r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('REENVIOPUENTE ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_reenviopuente_perdida.txt'), logs.join('\n')); process.exit(mal.length ? 1 : 0);
  }
  if (process.argv.includes('--tarde')) {
    modo = 'bien';
    const rel = P.B.win.bleInterface.relay, ack = P.B.win.bleInterface.ackSystem, relC = P.C.win.bleInterface.relay, dadas = [], tardias = [], espera = new Set();
    const idC = id('C').toLowerCase(), enCola = (x) => rel.queue.filter((q) => q.id === x && q.reliable).length;
    const manda = ack.sendRawWithRetry.bind(ack); ack.sendRawWithRetry = (d, pk, x, o) => { dadas.push({ x, d }); return manda(d, pk, x, o); };
    // la confirmación de C se retiene hasta que B se cansa de esperarla (el hecho, no un reloj)
    const cust = relC._sendCustody.bind(relC);
    relC._sendCustody = (dev, x) => { if (espera.has(x)) return; espera.add(x); (async () => { await waitFor(() => dadas.some((v) => v.x === x) && !ack.pendingAcks.has(x) && !rel._sending.has('pkt:' + x + ':' + idC), 60000); espera.delete(x); cust(dev, x); })(); };
    const entra = rel.intercept.bind(rel); let ultima = null, antes = 0;
    rel.intercept = (p, raw, dev) => {
      if (!p || p.type !== 'rk' || deA(dev) || !dadas.some((v) => v.x === p.msgId)) return entra(p, raw, dev);
      if (ultima === null && enCola(p.msgId)) { // la primera, antes de la buena: por el teléfono de A, que no lo tiene
        const deOtro = salidas.length && Array.from(P.B.win.bleInterface._deviceStates.keys()).find((k) => deA(k));
        entra(Object.assign({}, p), raw, deOtro || nat.A.address); r.R6 = enCola(p.msgId) === 1;
        const q = rel.queue.find((v) => v.id === p.msgId), falso = Object.assign({}, q, { h: 'otra', prev: 'otro' }); // otra variante con el mismo id, dada al mismo teléfono
        rel.queue.push(falso); entra(Object.assign({}, p), raw, dev); r.R7 = rel.queue.includes(q) && rel.queue.includes(falso);
        rel.queue = rel.queue.filter((v) => v !== falso);
        const otra = 'sx:' + q.id + ':' + q.dst + ':otra'; rel.seen.set(otra, Date.now()); entra(Object.assign({}, p), raw, dev); r.R7 = r.R7 && rel.queue.includes(q); rel.seen.delete(otra); // la falsa ya salió de la cola
        entra({ v: 1, type: 'ack', msgId: q.id, from: 'nxfalso0001', to: id('A') }, '', dev); r.R8 = rel.queue.includes(q); // cualquiera puede escribir un ack; C lo reenvía sin poder comprobarlo if (!rel.queue.includes(q)) rel.queue.push(q);
        antes = dadas.filter((v) => v.x === p.msgId).length; ultima = p.msgId;
      }
      const v = entra(p, raw, dev); tardias.push({ x: p.msgId, quedan: enCola(p.msgId) }); return v;
    };
    await openChatWith(P.A, 'C'); await sendText(P.A, 'uno');
    r.llega_s = await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'uno'), 90000); ok('llega', r.llega_s !== null, false);
    ok('hubo_tardia', await waitFor(() => tardias.some((v) => v.x === ultima), 60000) !== null, false);
    // roja: seguía en la cola y volvía a salir; se espera a que vuelva a salir (primer plazo del puente: 15 s) y no debe
    r.vuelve_a_salir_s = await waitFor(() => dadas.filter((v) => v.x === ultima).length > antes, 25000);
    r.tardias = tardias.slice(0, 6); ok('R5_basta_una', !!ultima && enCola(ultima) === 0 && r.vuelve_a_salir_s === null, false);
    ok('R6_otro_enlace_no', r.R6 === true, false); ok('R7_dos_variantes_no', r.R7 === true, false); ok('R8_ack_ajeno_no', r.R8 === true, false);
    r.registro_B = logs.filter((l) => /\[B\]/.test(l) && /\[JUMP\]/.test(l)).slice(-14).map((l) => l.slice(0, 150));
    r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('REENVIOPUENTE ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_reenviopuente_tarde.txt'), logs.join('\n')); process.exit(mal.length ? 1 : 0);
  }
  await openChatWith(P.A, 'C'); await sendText(P.A, 'uno');
  r.sale_1 = await waitFor(() => salidas.length > 0, 60000); await sleep(70000);
  r.R1_veces = veces('tira'); ok('R1_se_espacian', max(r.R1_veces) >= 1 && max(r.R1_veces) <= 6, max(r.R1_veces));
  modo = 'guarda'; await sendText(P.A, 'dos'); await sleep(60000);
  r.R2_veces = veces('guarda'); ok('R2_se_espacian', max(r.R2_veces) <= 4, max(r.R2_veces));
  modo = 'bien'; const tiene = async (t) => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === t);
  r.R3_uno_s = await waitFor(() => tiene('uno'), 120000); r.R3_dos_s = await waitFor(() => tiene('dos'), 60000); ok('R3_llegan', r.R3_uno_s !== null && r.R3_dos_s !== null, false);
  r.registro_A = logs.filter((l) => /\[A\]/.test(l) && /\[JUMP\]|an[oó]nimo|se le pregunta|de paso|Buscando camino|sin uso/i.test(l)).slice(-30).map((l) => l.slice(0, 150));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR/.test(l)).slice(0, 5);
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('REENVIOPUENTE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_reenviopuente' + (viejo ? '_viejo' : '') + (process.env.NEXO_LOGS || '') + '.txt'), logs.join('\n'));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_reenviopuente' + (viejo ? '_viejo' : '') + (process.env.NEXO_LOGS || '') + '.txt'), logs.join('\n')); process.exit(1); });
