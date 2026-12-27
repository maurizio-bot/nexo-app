// F-210 (dueño 27-12): durante una videollamada la app seguía haciendo de fondo lo que puede esperar. Llamada viva 5 min de A con B por Wi-Fi, con
// C lejos y mensajes viejos para C (de A, y de D, que le pregunta a A por C), un desconocido X al lado y una copia Fénix por repartir:
//  E1  búsquedas Bluetooth, conexiones de paso, barridos de la red Wi-Fi y copias Fénix de A en la llamada: 0; registro entero: cada 2 min;
//  E2  en la llamada salen y llegan como siempre: texto nuevo por Bluetooth y por Wi-Fi en los dos sentidos, foto y audio, ✓✓, y otra llamada suena;
//  E3  al colgar sale todo lo que esperó en ≤ 15 s;
//  E4  en llamada, un mensaje NUEVO a quien solo está detrás de un puente busca camino ya (≤ 5 s) y llega sin colgar, aunque D no la haya visto antes.
// Uso: node llamadaespera.js <dir_build> [--s=300]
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
  const r = { prueba: 'llamadaespera', build: path.basename(buildDir) }, DUR = Number((process.argv.find((a) => /^--s=/.test(a)) || '--s=300').slice(4)) * 1000;
  const TAG = 'LLAMADAESPERA ', fin = () => { console.log(TAG + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_llamadaespera.txt'), logs.concat(TAG + JSON.stringify(r)).join('\n')); process.exit(r.resultado === 'OK' ? 0 : 1); };
  const radio = new Radio(), nat = {}, P = {}, N = ['A', 'B', 'C', 'D', 'X'];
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
  // C se queda lejos de todos; X (desconocido) y D, al lado de A
  abre('A', 'B'); abre('A', 'D');
  r.wifi_ab_s = await waitFor(() => !!(bi('A').lan && bi('A').lan.canReach(id('B'))), 40000);
  r.bt_ad_s = await waitFor(() => !!bi('A')._bleReadyFor(id('D')), 60000);
  await openChatWith(P.A, 'C'); for (const t of ['viejo uno', 'viejo dos']) { await sendText(P.A, t); await sleep(500); } await closeChat(P.A);
  await openChatWith(P.D, 'C'); await sendText(P.D, 'viejo de D'); await closeChat(P.D);
  await sleep(8000);
  const activo = (n, l) => { const c = bi(n)[l || 'calls'].call; return !!c && c.state === 'active'; };
  async function llama() {
    await openChatWith(P.A, 'B'); click(P.A.win, P.A.win.document.getElementById('nexo-call-btn'));
    await waitFor(() => { const c = bi('B').calls.call; return c && c.state === 'ringing'; }, 20000);
    click(P.B.win, P.B.win.document.querySelector('#nexo-call-screen .call-accept'));
    const s = await waitFor(() => activo('A') && activo('B'), 20000); await closeChat(P.A); return s;
  }
  // Lo que se cuenta: lo que la app de A le pide de verdad al teléfono
  let pasos = 0, fenix = 0; const lp = bi('A')._linkPassWant, sf = bi('A').ackSystem.sendFile;
  bi('A')._linkPassWant = function() { pasos++; return lp.apply(this, arguments); };
  bi('A').ackSystem.sendFile = function(d, i, b, m) { if (m && m.type === 'fenix') fenix++; return sf.apply(this, arguments); };
  const cuenta = (desde) => { const l = nat.A.calls.slice(desde), q = (n, f) => l.filter((c) => c.name === n && (!f || f(c.args || {}))).length;
    return { buscar_puente: q('scanRequest', (a) => a.who === 'puente'), buscar_calendario: q('scanRequest', (a) => a.who === 'calendario'), barridos_wifi: q('lanStart', (a) => a.espera !== true), registro_entero: q('saveToFile', (a) => a.filename === 'nexo_diag_log2.txt'), conexiones_de_paso: pasos, copias_fenix: fenix, buscando_camino: logs.slice(lg0).filter((x) => /\[A\].*Buscando camino hacia/.test(x)).length }; };
  let lg0 = logs.length;
  r.en_llamada_s = await llama(); r.camino = String(bi('A').calls._link(id('B')) || '').replace(/:.*/, '');
  await sleep(1000);
  const c0 = nat.A.calls.length, t0 = Date.now(); pasos = 0; fenix = 0; lg0 = logs.length;
  abre('A', 'X'); // el desconocido pasa al lado con la llamada ya en marcha
  // una copia nueva por repartir (como al rotar la época: a cada guardián le toca su pedazo otra vez)
  const f = bi('A').fenix, st = f && f.state; r.guardianes = st ? Object.keys(st.nodes || {}).length : 0; if (st) Object.keys(st.nodes).forEach((k) => { st.nodes[k].ep = -1; st.nodes[k].lost = false; });
  const textos = async (n, de) => (await P[n].win.vaultLoadMessages(id(de))).filter((m) => m._own !== true).map((m) => String(m.content || m.text || ''));
  const doble = async (de, a, t) => (await P[de].win.vaultLoadMessages(id(a))).some((m) => m._own === true && String(m.content || '') === t && /delivered|read/.test(m.status));
  // E2: durante la llamada
  await sleep(Math.min(20000, DUR / 8));
  for (const [x, y, t] of [['A', 'D', 'nuevo A a D'], ['D', 'A', 'nuevo D a A'], ['A', 'B', 'nuevo A a B'], ['B', 'A', 'nuevo B a A']]) {
    await openChatWith(P[x], y); await sendText(P[x], t);
    r['E2_' + x + y + '_s'] = await waitFor(async () => (await textos(y, x)).includes(t) && (await doble(x, y, t)), 20000); await closeChat(P[x]);
  }
  const b64 = Buffer.from(Array.from({ length: 9000 }, (_, i) => (i * 37) & 255)).toString('base64');
  for (const [tipo, mime] of [['image', 'image/jpeg'], ['audio', 'audio/webm']]) for (const y of ['D', 'B']) {
    const mid = 'msg_' + Date.now() + '_' + tipo + y.toLowerCase(), q0 = nat[y].calls.length; void q0;
    const p = bi('A').sendFile(id(y), mid, b64, { type: tipo, mimeType: mime, mime, name: 'x', size: 9000 });
    r['E2_' + tipo + '_' + y + '_s'] = await waitFor(async () => (await P[y].win.vaultLoadMessages(id('A'))).some((m) => (m.msgId || m.id) === mid), 30000); Promise.resolve(p).catch(nadaF);
  }
  await openChatWith(P.D, 'A'); click(P.D.win, P.D.win.document.getElementById('nexo-call-btn'));
  r.E2_otra_llamada_suena_s = await waitFor(() => { const c = bi('A').calls2 && bi('A').calls2.call; return c && c.state === 'ringing'; }, 15000);
  try { bi('D').calls.hangup(); } catch (e) { /* */ } await closeChat(P.D);
  await sleep(Math.max(0, DUR - (Date.now() - t0)));
  r.duracion_s = Math.round((Date.now() - t0) / 1000); r.sigue_en_llamada = activo('A') && activo('B');
  r.durante = cuenta(c0); r.espera_dicha = logs.slice(lg0).some((l) => /\[A\].*\[FRENO\]/.test(l));
  // E3: al colgar
  const c1 = nat.A.calls.length; pasos = 0; fenix = 0; lg0 = logs.length;
  bi('A').calls.hangup();
  const sale = () => { const n = cuenta(c1); return n.buscando_camino > 0 && n.buscar_puente > 0 && n.buscar_calendario > 0 && n.barridos_wifi > 0 && n.registro_entero > 0 && (!r.guardianes || n.copias_fenix > 0); };
  r.E3_sale_todo_s = await waitFor(sale, 15000); await sleep(4000); r.al_colgar = cuenta(c1);
  // E4: otra llamada; C aparece solo al lado de D
  await sleep(6000); await llama(); await sleep(2000);
  await openChatWith(P.A, 'C'); abre('D', 'C'); const e4 = logs.length; await sendText(P.A, 'nuevo por puente'); await closeChat(P.A); // D aún no ha visto a C: hay que buscarla
  // el teléfono en llamada busca YA; cuándo la ve D depende de D (escanea como mucho cada 30 s): por eso el tope es 200 s (las cuentas, en llamadapuente.js, que mide ese tramo)
  r.E4_busca_s = await waitFor(() => logs.slice(e4).some((l) => /\[A\].*Buscando camino hacia/.test(l)), 200000);
  r.E4_llega_por_puente_s = await waitFor(async () => (await textos('C', 'A')).includes('nuevo por puente'), 200000); r.E4_en_llamada = activo('A') && activo('B');
  r.errores = logs.filter((l) => /Error procesando|No se pudo descifrar|ilegible|TypeError|ReferenceError/.test(l)).slice(0, 3);
  const d = r.durante, num = (k) => typeof r[k] === 'number';
  r.E1_ok = d.buscar_puente === 0 && d.buscar_calendario === 0 && d.conexiones_de_paso === 0 && d.barridos_wifi === 0 && d.copias_fenix === 0 && d.registro_entero <= Math.floor(r.duracion_s / 120) + 1;
  r.E2_ok = Object.keys(r).filter((k) => /^E2_.*_s$/.test(k)).every(num) && r.sigue_en_llamada;
  r.E3_ok = num('E3_sale_todo_s') && r.guardianes > 0; r.E4_ok = num('E4_llega_por_puente_s') && num('E4_busca_s') && r.E4_busca_s <= 5 && r.E4_en_llamada;
  r.resultado = num('en_llamada_s') && r.camino === 'lan' && r.E1_ok && r.E2_ok && r.E3_ok && r.E4_ok && !r.errores.length ? 'OK' : 'FALLO';
  fin();
})().catch((e) => { console.log('LLAMADAESPERA ' + JSON.stringify({ prueba: 'llamadaespera', resultado: 'FALLO', error: String(e && e.message) })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_llamadaespera.txt'), logs.join('\n')); process.exit(1); });
