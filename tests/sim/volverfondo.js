// D2 (diag. APK 3479: tras ~2,5 h en segundo plano los enlaces NET tardaron ~9 min en volver): al volver a primer plano los relés
// reabren YA, sin esperar a visibilitychange (el WebView congelado lo entrega tarde) ni al sondeo de 2 min ni a los 5–30 min de un
// relé apartado por flap; y la ventana de un texto sin enlace con el buzón disponible sale por el buzón (mismo msgId, sin gastar reintento).
//  V1  visibilitychange tras 9000 s oculta, con relés zombi (abiertos, sin recibir nada desde que se ocultó) y apartados: todos reabiertos
//      y enlace NET arriba en < 30 s; el relé sano no se toca; lo apartado queda limpio (_sidelined, sideN, fails, retryAt);
//  V2  lo mismo con SOLO el evento resume de Capacitor (sin visibilitychange), y con appStateChange isActive;
//  V3  si llegan los dos eventos, la limpieza corre UNA vez;
//  V4  fondo corto (< 2 min): no se tumban relés que pueden estar sanos (solo el sondeo de siempre);
//  V5  registro de la vuelta (causa, tiempos) y del primer relé abierto;
//  V6  ventana sin enlace con buzón OK: el texto sale por el buzón con el MISMO msgId, sin gastar reintento; sin buzón o archivo, como antes;
//      sin internet propio se pide reabrir relés;
//  V7  un duplicado por el buzón (mismo msgId, ya recibido) no crea mensaje doble ni reabre reensamblado.
// Uso: node volverfondo.js [dir_build]
'use strict';
const LOG0 = console.log;
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'volverfondo' };
  const logs = [];
  const log0 = console.log, warn0 = console.warn;
  console.log = (...a) => { logs.push(a.join(' ')); };
  console.warn = (...a) => { logs.push(a.join(' ')); };
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const vis = {}; const appL = {};
  const doc = { visibilityState: 'visible', addEventListener: (ev, fn) => { vis[ev] = fn; } };
  global.document = doc;
  global.window = global.window || global;
  global.addEventListener = global.addEventListener || (() => {}); global.removeEventListener = global.removeEventListener || (() => {}); global.dispatchEvent = global.dispatchEvent || (() => true);
  global.Capacitor = { Plugins: {
    NexoBLE: { lanStatus: async () => ({ wifi: false }), addListener: () => ({}), getFcmToken: async () => ({}), saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }) },
    App: { addListener: (ev, fn) => { appL[ev] = fn; return Promise.resolve({ remove() {} }); } },
  } };
  const { NetLink } = await importSrc('net/net_link.js');
  const { ChatStream } = await importSrc('ui/chat_stream.js');
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');

  const HIDE_S = 9000, VIEJO = Date.now() - HIDE_S * 1000;
  async function mk() {
    const net = new NetLink({ localNexoId: 'nxa0000001' });
    net.tick = async () => {}; net._refreshTags = async () => false; net._helloAll = () => {}; net._ownSync = () => {}; net._probeRelays = (w) => { net._probed = (net._probed || 0) + 1; };
    const urls = ['wss://zombi1.test', 'wss://zombi2.test', 'wss://apartado.test', 'wss://sano.test'];
    net.relayUrls = () => urls.slice();
    const mkR = (o) => Object.assign({ backoff: 2000, waits: new Map(), open: false, ws: null, rxAt: 0, openedAt: 0 }, o);
    const ws = () => ({ close() { this.closed = true; } });
    const sanoWs = ws();
    net.relays.set(urls[0], mkR({ open: true, ws: ws(), rxAt: VIEJO - 5000, openedAt: VIEJO - 99999 }));
    net.relays.set(urls[1], mkR({ open: true, ws: ws(), rxAt: VIEJO - 100, openedAt: VIEJO - 99999 }));
    net.relays.set(urls[2], mkR({ _sidelined: true, sideN: 3, fails: 5, retryAt: Date.now() + 1200000, backoff: 120000 }));
    net.relays.set(urls[3], mkR({ open: true, ws: sanoWs, rxAt: Date.now() - 1000, openedAt: VIEJO }));
    net._sano = sanoWs;
    net._drops = 0; const dd = net._dropDead; net._dropDead = function(u, rr, why) { net._drops++; return dd.call(this, u, rr, why); };
    // _connect simulado: abre a los 150 ms (igual que el onopen real: ver net_relays.js)
    net._connect = function(u) {
      const rr = this.relays.get(u) || mkR({}); this.relays.set(u, rr);
      rr.ws = ws(); rr.open = false;
      setTimeout(() => { rr.open = true; rr.backoff = 2000; rr.openedAt = Date.now(); rr.rxAt = rr.openedAt; rr.fails = 0; if (typeof this._fgFirstOpen === 'function') this._fgFirstOpen(); }, 150);
    };
    net.ble.localNexoId = 'nxa0000001';
    await net.init();
    net._hiddenAt = VIEJO; // «se ocultó hace 9000 s» (lo que dejó el evento hidden)
    return { net, urls };
  }
  const todosAbiertos = (net, urls) => urls.every((u) => { const x = net.relays.get(u); return x && x.open && x.ws; });
  const limpio = (net, u) => { const x = net.relays.get(u); return x && !x._sidelined && !x.sideN && !x.fails && x.retryAt <= Date.now() && x.backoff === 2000; };
  const hasta30 = async (fn) => { const t0 = Date.now(); while (Date.now() - t0 < 30000) { if (fn()) return Date.now() - t0; await sleep(50); } return -1; };
  const cuenta = (re) => logs.filter((l) => re.test(l)).length;

  // V1: visibilitychange
  {
    const { net, urls } = await mk(); logs.length = 0;
    doc.visibilityState = 'visible'; vis.visibilitychange && vis.visibilitychange();
    const t = await hasta30(() => todosAbiertos(net, urls) && net.online());
    r.V1_reabiertos_s = t < 0 ? null : t / 1000;
    r.V1_todos_abiertos = t >= 0;
    r.V1_zombis_cerrados = net.relays.get(urls[0]).ws && !net.relays.get(urls[0]).ws.closed && net._drops === 2;
    r.V1_sano_intacto = net.relays.get(urls[3]).ws === net._sano && !net._sano.closed;
    r.V1_apartado_limpio = limpio(net, urls[2]);
    r.V5_linea = cuenta(/\[NET\] Vuelta a primer plano \(visibilitychange\) tras 9000 s: zombis 2, apartados liberados 1, reabro 3/) === 1;
    r.V5_primer_rele = cuenta(/\[NET\] Primer relé abierto tras la vuelta en \d+ ms/) === 1;
  }
  // V2: solo resume / appStateChange (sin visibilitychange)
  {
    const { net, urls } = await mk(); logs.length = 0;
    r.V2_hay_escuchas = typeof appL.resume === 'function' && typeof appL.appStateChange === 'function';
    appL.resume && appL.resume();
    const t = await hasta30(() => todosAbiertos(net, urls) && net.online());
    r.V2_resume_s = t < 0 ? null : t / 1000;
    r.V2_resume_apartado_limpio = limpio(net, urls[2]) && net._drops === 2;
    const b = await mk(); logs.length = 0;
    appL.appStateChange && appL.appStateChange({ isActive: true });
    const t2 = await hasta30(() => todosAbiertos(b.net, b.urls) && b.net.online());
    r.V2_estado_activo_s = t2 < 0 ? null : t2 / 1000;
    // isActive:false NO es volver
    const c = await mk(); logs.length = 0;
    appL.appStateChange && appL.appStateChange({ isActive: false });
    await sleep(300);
    r.V2_inactivo_no_toca = c.net._drops === 0 && cuenta(/Vuelta a primer plano/) === 0;
  }
  // V3: ambos eventos → una sola limpieza
  {
    const { net, urls } = await mk(); logs.length = 0;
    appL.resume && appL.resume();
    doc.visibilityState = 'visible'; vis.visibilitychange && vis.visibilitychange();
    appL.appStateChange && appL.appStateChange({ isActive: true });
    await hasta30(() => todosAbiertos(net, urls));
    r.V3_una_limpieza = net._drops === 2 && cuenta(/Vuelta a primer plano/) === 1;
  }
  // V4: fondo corto (30 s): no se tumban zombis (solo sondeo)
  {
    const { net, urls } = await mk(); logs.length = 0; net._hiddenAt = Date.now() - 30000;
    net.relays.get(urls[0]).rxAt = net._hiddenAt - 1000;
    appL.resume && appL.resume(); await sleep(300);
    r.V4_corto_sin_tumbar = net._drops === 0 && net._probed >= 1;
  }

  // V8: con Tor (privacidad activa) la reapertura al volver pasa por _newSocket, nunca por WebSocket directo
  {
    const { net, urls } = await mk(); logs.length = 0;
    delete net._connect; // el _connect REAL (net_relays.js), no el simulado
    net.state = net.state || {}; net.state.tor = true;
    let directo = 0, porTor = 0;
    const WS0 = global.WebSocket; global.WebSocket = function() { directo++; return { close() {} }; };
    net._newSocket = function() { porTor++; return { close() {} }; };
    appL.resume && appL.resume(); await sleep(300);
    global.WebSocket = WS0;
    r.V8_tor_reabre_por_newsocket = net.torAlways() === true && porTor >= 3 && directo === 0;
  }
  // V6: ventana sin enlace con buzón
  {
    const timers = [];
    const mkS = (over, net) => {
      const st = Object.create(ChatStream.prototype); const sent = [];
      Object.assign(st, {
        aborted: false, type: 'chat', deviceId: 'net:nxb0000001', msgId: 'msgprueba01', meta: {}, total: 4, windowStart: 0, windowSize: 4,
        ackedMask: [true, false, false, false], sentMask: [true, true, true, true], _windowStartAtSend: 0, _windowEndAtSend: 4,
        windowTimeoutMs: 3800, startTime: Date.now() - 120000, windowRetryCount: 0, maxWindowRetries: 8, pacingDelayMs: 0, chunks: ['a', 'b', 'c', 'd'],
        ackSystem: { _resolveNexoId: () => 'nxb0000001', _dispatchStatus() {}, _otherProgressing: () => false, outgoingStreams: new Map(), _netStored: new Map() },
        ble: { net },
        _sendChunk(i) { sent.push(i); return Promise.resolve(); },
        _startWindowTimer(ms) { timers.push(ms || this.windowTimeoutMs); },
        _linkUp: () => false,
      }, over || {});
      return { st, sent };
    };
    const calls = { refresh: 0, tick: 0 };
    const netOk = { resync() {}, wakeKeepAlive() {}, canReach: () => false, online: () => true, mailboxOk: () => true, refresh() { calls.refresh++; }, tick() { calls.tick++; } };
    const a = mkS({}, netOk); a.st._onWindowTimeout(); await sleep(50);
    r.V6_sale_por_buzon_mismo_id = JSON.stringify(a.sent) === '[1,2,3]' && a.st.msgId === 'msgprueba01';
    r.V6_no_gasta_reintento = a.st.windowRetryCount === 0 && timers.length >= 1;
    const b = mkS({}, Object.assign({}, netOk, { mailboxOk: () => false })); b.st._onWindowTimeout(); await sleep(20);
    r.V6_sin_buzon_como_antes = b.sent.length === 0 && b.st.windowRetryCount === 0;
    const c = mkS({ type: 'file' }, netOk); c.st._onWindowTimeout(); await sleep(20);
    r.V6_archivo_como_antes = c.sent.length === 0;
    // V6b: _sendChunk que lanza: _buzonBusy se suelta y la siguiente ventana vuelve a intentar
    const e = mkS({ _sendChunk(i) { e.sent.push(i); throw new Error('boom'); } }, netOk); e.sent = []; e.st._onWindowTimeout(); await sleep(30);
    r.V6_lanza_suelta_busy = e.st._buzonBusy === false;
    const n1 = e.sent.length; e.st._onWindowTimeout(); await sleep(30);
    r.V6_lanza_reintenta = e.sent.length > n1;
    const d = mkS({}, Object.assign({}, netOk, { online: () => false, mailboxOk: () => false })); d.st._onWindowTimeout(); await sleep(20);
    r.V6_sin_internet_reabre = calls.refresh + calls.tick >= 1 && d.sent.length === 0;
  }
  // V7: un duplicado por el buzón (mismo msgId ya recibido) no crea mensaje doble
  {
    const ble = { _receivedMessageIds: new Set(['msgY']), _sendMessageNative: () => Promise.resolve(), _resolveNexoId: () => 'nxb0000002' };
    const ack = new BleAckSystem(ble); const finalAcks = [];
    ack._sendFinalAck = (d, m, n) => { finalAcks.push(m); }; ack._sendNack = () => {}; ack._sendBlockAck = () => {}; ack._scheduleBlockAck = () => {}; ack._reportIncomingProgress = () => {};
    if (ack._cleanupTimer) clearInterval(ack._cleanupTimer);
    ack._handleIncomingChunk('net:nxb0000002', { m: 'msgY', i: 1, n: 4, d: 'abc', fr: 'nxb0000002' }, 'c', Date.now());
    ack._handleIncomingChunk('net:nxb0000002', { m: 'msgY', i: 2, n: 4, d: 'abc', fr: 'nxb0000002' }, 'c', Date.now());
    r.V7_duplicado_no_reabre_buffer = !ack.incomingBuffers.has('msgY') && finalAcks.length === 2 && ble._receivedMessageIds.size === 1;
  }

  console.log = log0; console.warn = warn0;
  const claves = Object.keys(r).filter((k) => /^V/.test(k) && !/_s$/.test(k));
  const ok = claves.every((k) => r[k] === true) && r.V1_reabiertos_s !== null && r.V2_resume_s !== null && r.V2_estado_activo_s !== null;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VOLVERFONDO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log = LOG0; console.log('VOLVERFONDO ' + JSON.stringify({ prueba: 'volverfondo', error: String(e && e.stack || e), resultado: 'FALLO' })); process.exit(1); });
