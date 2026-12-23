// F-130 (ciudad/caminata-6, 23-12): con la gente en movimiento, lo escrito sin nadie al lado se quedaba esperando aunque después pasara cerca quien
// podía llevarlo: la búsqueda de camino vive 60 s y, sin éxito, la siguiente esperaba 3, 6 y hasta 10 min. Quien se cruzaba entre medias no la recibía.
// A escribe a C estando solo; ya con dos búsquedas fallidas y caducadas, aparece B (un desconocido) que sí alcanza a C. Solo Bluetooth.
//  N1  el mensaje llega en menos de 60 s desde que B aparece (antes: al tocar la búsqueda siguiente, ~2 min después; caminando, B ya se fue)
//  N2  sin nadie nuevo, las búsquedas se siguen espaciando: no hay más de las de siempre
// Uso: node nuevocerca.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const dir = buildDir;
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const r = { prueba: 'nuevocerca' }, mal = [];
  const ok = (k, v, info) => { r[k] = v === true ? true : (info === undefined ? v : info); if (v !== true) mal.push(k); };
  const radio = new Radio(), names = ['A', 'B', 'C', 'D'], nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, [n + n, n + n, n + n, n + n, n + n, '0' + (i + 1)].join(':'), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId;
  const solo = (pares) => names.forEach((x, i) => names.slice(i + 1).forEach((y) => { if (pares.includes(x + y)) radio.unblock(nat[x], nat[y]); else radio.block(nat[x], nat[y]); }));
  solo(['AC', 'BD']);   // cada pareja se agrega lejos de la otra
  const pareja = async (x, y) => {
    P[x].win.bleInterface.togglePanel(); await addFound(P[x], y); if (P[x].win.document.getElementById('ble-panel').classList.contains('active')) P[x].win.bleInterface.togglePanel(); await sleep(500);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y);
    const clave = (a, b2) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b2) || {}).publicKey;
    await waitFor(() => clave(x, y) && clave(y, x), 20000); await sleep(1500); await closeChat(P[x]);
    return clave(x, y) && clave(y, x);
  };
  ok('emparejan', (await Promise.all([pareja('A', 'C'), pareja('B', 'D')])).every(Boolean));
  await waitFor(() => names.every((n) => !P[n].win.bleInterface._isVisible()), 5000);
  solo(['BC']);   // A, sin nadie; B y C juntos, lejos de A
  const rel = P.A.win.bleInterface.relay, idC = id('C');
  await waitFor(() => !rel.neighbors.size, 20000);
  rel.nearby.clear(); rel.anon.clear(); // lo que vio de cerca al emparejar ya caducó (2 min)
  const busca = () => logs.filter((l) => /^\S+ \[A\] log: \[JUMP\] Buscando camino/.test(l)).length, b0 = busca();
  await openChatWith(P.A, 'C'); await sendText(P.A, 'andando');
  r.dos_busquedas_s = await waitFor(() => busca() - b0 >= 2, 200000); ok('dos_busquedas', r.dos_busquedas_s !== null);
  r.caducan_s = await waitFor(() => rel.discoveries.size === 0, 100000); ok('caducan', r.caducan_s !== null);
  ok('N2_espaciadas', busca() - b0 === 2, busca() - b0);
  r.espera_que_le_queda_s = Math.round(((rel._discoverAt.get(idC.toLowerCase()) || {}).ts + (rel._discoverAt.get(idC.toLowerCase()) || {}).wait - Date.now()) / 1000);
  ok('aun_le_toca_esperar', r.espera_que_le_queda_s > 75, r.espera_que_le_queda_s); // si no, la prueba no probaría nada
  solo(['AB', 'BC']);
  r.llega_s = await waitFor(async () => (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'andando'), 60000);
  ok('N1_llega', r.llega_s !== null);
  r.busquedas = busca() - b0;
  r.registro_A = logs.filter((l) => /\[A\]/.test(l) && /\[JUMP\]/.test(l)).slice(-10).map((l) => l.slice(0, 140));
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('NUEVOCERCA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_nuevocerca.txt'), logs.join('\n'));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
