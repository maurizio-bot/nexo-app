// F-210: un mensaje NUEVO, escrito durante una llamada de A con B, a C, que solo está detrás de un puente (D): ¿cuánto tarda en llegar?
// Se repite --n veces con todo lo que lo hacía depender del azar puesto igual, y en el peor caso:
//  - A buscó camino hacia C (por un mensaje viejo) justo antes de llamar: la espera entre búsquedas de A está recién empezada;
//  - D acaba de escanear cuando C llega: hasta dentro de 30 s (SCAN_FRESH_MS) no vuelve a mirar, así que la primera pregunta de A no la encuentra.
//  - D no recuerda haber visto a C.
// Tope de la espera de la prueba: 200 s. Con la espera de 90 s que deja una búsqueda, el reloj de 30 s de ble_relay._periodic y los 30 s del
// escaneo de D, un intento perdido cuesta ~2 min; con menos, una vuelta lenta saldría «no llegó» en vez de su tiempo.
// Uso: node llamadapuente.js <dir_build> [--n=2]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, supervisionMs: 3000, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (m) => String(m || '').replace(/[:\-.]/g, '').toLowerCase();
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const media = { sent: 0, played: [] };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.addEventListener('nexo:copia:kwpend', (e) => e.stopImmediatePropagation()); // el aviso de la copia sale solo y no es de esta prueba (lo cubre avisocalmo.js)
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.NEXO_CALL_RING_MS = 30000;
      // aquí no hay relés: sin esto A buscaría sin parar quien le preste internet. Esa búsqueda no espera a colgar (sin internet es por donde
      // llegan los mensajes) y taparía la cuenta; los teléfonos del informe tenían internet
      win.NEXO_GW = false;
      // micrófono falso (como calls2.js): un paquete de voz numerado cada 100 ms
      win.NEXO_callMediaFactory = (o) => {
        let t = null, n = 0;
        return {
          opts: o,
          start() { t = setInterval(() => { const f = new Uint8Array(42); f[0] = name.charCodeAt(0); f[1] = (n >> 8) & 255; f[2] = n & 255; f.fill(0x5a, 3); n++; media.sent++; const p = new Uint8Array(4 + f.length); p[0] = 1; p[1] = 1; p[2] = 0; p[3] = f.length; p.set(f, 4); o.onPacket(p); }, 100); return Promise.resolve({ codec: 'opus', video: false }); },
          play(bytes) { if (bytes.length > 6) media.played.push({ from: String.fromCharCode(bytes[4]), at: Date.now() }); },
          playVideo() {}, mute() {}, requestKey() {}, remoteLive() { return true; },
          stop() { clearInterval(t); t = null; }
        };
      };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, media };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
const nadaF = () => {};

(async () => {
  const r = { prueba: 'llamadapuente', build: path.basename(buildDir), llega_s: [], busca_s: [] }, VUELTAS = Number((process.argv.find((a) => /^--n=/.test(a)) || '--n=2').slice(4));
  const fin = () => { console.log('LLAMADAPUENTE ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_llamadapuente.txt'), logs.concat('LLAMADAPUENTE ' + JSON.stringify(r)).join('\n')); process.exit(r.resultado === 'OK' ? 0 : 1); };
  const radio = new Radio(), nat = {}, P = {}, N = ['A', 'B', 'C', 'D'];
  N.forEach((n, i) => { const h = n === 'X' ? 'E5' : n.repeat(2); nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), Object.assign({}, opts, n === 'A' || n === 'B' ? { wifi: 'casa' } : {})); radio.add(nat[n]); nat[n].load(); });
  for (const n of N) P[n] = await boot(n, nat[n]);
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase(), bi = (n) => P[n].win.bleInterface;
  const corta = (x, y) => radio.block(nat[x], nat[y]), abre = (x, y) => radio.unblock(nat[x], nat[y]);
  N.forEach((x, i) => N.slice(i + 1).forEach((y) => corta(x, y)));
  async function pair(x, y) {
    abre(x, y);
    bi(x).togglePanel(); const ok = await addFound(P[x], y); bi(x).togglePanel(); await sleep(800);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y); await sleep(2500);
    const keyOf = (a, b) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b) || {}).publicKey;
    await waitFor(() => keyOf(x, y) && keyOf(y, x), 40000); await closeChat(P[x]); corta(x, y); return ok;
  }
  for (const [x, y] of [['A', 'B'], ['A', 'C'], ['D', 'C'], ['A', 'D']]) if (!(await pair(x, y))) { r.resultado = 'FALLO'; r.error = 'no empareja ' + x + y; fin(); }
  abre('A', 'B'); abre('A', 'D');
  r.wifi_ab_s = await waitFor(() => !!(bi('A').lan && bi('A').lan.canReach(id('B'))), 40000);
  r.bt_ad_s = await waitFor(() => !!bi('A')._bleReadyFor(id('D')), 60000);
  const activo = (n) => { const c = bi(n).calls.call; return !!c && c.state === 'active'; };
  const textos = async (n, de) => (await P[n].win.vaultLoadMessages(id(de))).map((m) => String(m.content || m.text || ''));
  await openChatWith(P.A, 'C'); await sendText(P.A, 'viejo'); await closeChat(P.A); await sleep(3000);
  for (let v = 1; v <= VUELTAS; v++) {
    corta('D', 'C');
    // sin C de verdad: ni enlace con D ni ruta en A durante 25 s seguidos (si no, el mensaje se le daba a D al momento y se medía otra cosa)
    let q = 0; for (let i = 0; i < 180 && q < 25; i++) { await sleep(1000); q = !bi('D')._bleReadyFor(id('C')) && !bi('A').relay.relayHop(id('C')) ? q + 1 : 0; }
    const v0 = 'viejo ' + v; await openChatWith(P.A, 'C'); await sendText(P.A, v0); await closeChat(P.A); await sleep(2000);
    bi('A').relay._discoverAt.clear(); bi('D').relay._discoverAt.clear(); bi('A').relay.discover(id('C')); await sleep(1000);
    await openChatWith(P.A, 'B'); click(P.A.win, P.A.win.document.getElementById('nexo-call-btn'));
    await waitFor(() => { const c = bi('B').calls.call; return c && c.state === 'ringing'; }, 20000);
    click(P.B.win, P.B.win.document.querySelector('#nexo-call-screen .call-accept'));
    if (await waitFor(() => activo('A') && activo('B'), 20000) === null) { r.resultado = 'FALLO'; r.error = 'no hay llamada'; fin(); }
    await closeChat(P.A); await sleep(5000);
    const t = 'nuevo por puente ' + v, l0 = logs.length;
    await openChatWith(P.A, 'C'); bi('D').relay.nearby.delete(id('C')); const ruta = !!bi('A').relay.relayHop(id('C')); if (ruta) r.con_ruta = (r.con_ruta || 0) + 1; bi('D').relay._lastScanAt = P.D.win.Date.now(); abre('D', 'C'); await sendText(P.A, t); await closeChat(P.A);
    const t0 = Date.now(); let bus = null;
    const lle = await waitFor(async () => { if (bus === null && logs.slice(l0).some((l) => /\[A\].*Buscando camino hacia/.test(l))) bus = Math.round((Date.now() - t0) / 100) / 10; return (await textos('C', 'A')).includes(t); }, 200000);
    r.busca_s.push(bus); r.llega_s.push(lle); if (!(activo('A') && activo('B'))) r.colgada = true;
    bi('A').calls.hangup(); await sleep(4000);
  }
  r.errores = logs.filter((l) => /Error procesando|No se pudo descifrar|ilegible|TypeError|ReferenceError/.test(l)).slice(0, 3);
  r.resultado = r.llega_s.length === VUELTAS && r.llega_s.every((x) => typeof x === 'number') && !r.con_ruta && !r.colgada && !r.errores.length ? 'OK' : 'FALLO';
  fin();
})().catch((e) => { console.log('LLAMADAPUENTE ' + JSON.stringify({ prueba: 'llamadapuente', resultado: 'FALLO', error: String(e && e.message) })); console.error(e && e.stack); process.exit(1); });
