// AUDITORÍA DE CAMINOS F0–F5 (encargo del dueño 01-12; docs/CAMINOS.md §6), 07-12. Cada bloque es un hallazgo con su «roja antes»
// (node auditcaminos.js builds/antes) y, cuando aplica, su contraprueba (lo que ya iba bien sigue igual).
//  F5a  Wi-Fi Direct contra el Bluetooth en ESTE archivo (wifi_direct.eligible/_slowSetup) lo decide elegir() (wdContraBt): el mismo
//       resultado que la regla vieja en todas las combinaciones, y el diagnóstico (_whyNot) dice lo MISMO que el envío (antes, con el
//       Bluetooth en MTU mínima y el montaje medido lento, el envío iba por Wi-Fi Direct y el contador del día decía «no»).
//  F5b  El camino de un archivo grande (big_file.route) lo decide elegir(): igual que la regla vieja en las 16 combinaciones.
//  A1   _netDown (el contacto sale de internet) con el Wi-Fi local LISTO: lo que iba por internet pasa al Wi-Fi local (antes quedaba
//       pendiente —relink a ninguno— y se le buscaba por Bluetooth como «perdido» con el Wi-Fi funcionando).
//  A2   Un TEXTO que al salir encuentra el Wi-Fi caído (LAN_DOWN) sigue con el orden de los TEXTOS sin el Wi-Fi (Bluetooth antes que
//       internet, como _lanSoftDown y como un texto nuevo; antes, con el de los archivos: internet).
//  A3   La pausa entre vueltas de reenvío sin confirmar (15 s → 2 min, 3016) es del CAMINO que no confirmó: si queda listo OTRO camino
//       directo (Wi-Fi local comprobado, enlace Bluetooth), lo pendiente sale ya (empezando por una prueba); antes esperaba hasta 2 min.
//  A4   (CAMINOS §6 apuntado 2) Un TEXTO largo (por trozos, ChatStream) que falla a medias por el Wi-Fi sigue con el orden de los TEXTOS
//       (Bluetooth antes que internet); antes _sendFailed repreguntaba con el orden de los archivos e iba a internet. Si el orden de
//       los textos da el MISMO enlace que falla, se pregunta sin ese camino (no se repite el que falla). Archivos: como siempre.
// Uso: node auditcaminos.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

(async () => {
  const r = { prueba: 'auditcaminos' };
  const fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const src = (f) => fs.readFileSync(path.join(buildDir, 'src', f), 'utf8');
  const cuerpo = (s, desde, n) => { const i = s.indexOf(desde); return i < 0 ? '' : s.slice(i, i + (n || 2500)); };
  const noop = () => {};
  global.window = global.window || global; global.window.addEventListener = global.window.addEventListener || noop; global.window.dispatchEvent = global.window.dispatchEvent || (() => true);
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
  const olog = console.log, owarn = console.warn; const logs = [];
  const callar = () => { console.log = (...a) => logs.push(a.join(' ')); console.warn = console.log; };
  const hablar = () => { console.log = olog; console.warn = owarn; };
  const bloque = async (k, fn) => { callar(); try { await fn(); } catch (e) { ok(k + '_error', false, e && e.stack); } finally { hablar(); } };
  const E = await importSrc('core/ruta/elegir.js');
  const NX = 'nxbbbbbbbb', MAC = 'AA:BB:CC:DD:EE:01', NMAC = 'aabbccddee01';

  // ---- F5a: Wi-Fi Direct contra el Bluetooth (antes wifi_direct.eligible/_slowSetup; _whyNot con otra cuenta) ----
  await bloque('F5a', async () => {
    const W = await importSrc('ui/wifi_direct.js');
    // copia LITERAL de la regla vieja de eligible (después de «se puede»): mínimo según grupo preparado / MTU mínima, su Wi-Fi apagado, montaje lento
    const viejo = (f) => {
      const min = (f.listo || f.lento) ? 20000 : 100000;
      if (f.bytes >= min && f.off) return false;
      if (!(f.bytes >= min)) return false;
      if (min === 100000 && E.wdSlowSetup(f.bytes, f.setupS, f.btKbps)) return false;
      return true;
    };
    const mtuOf = { v: 517 };
    const bl = { localNexoId: 'nxaaaaaaaa', _macToNexoId: new Map([[NMAC, NX]]), _bleReadyFor: () => MAC, _getDeviceState: () => ({ state: 'ready_to_chat' }), getMtu: () => mtuOf.v };
    const difs = [], desac = [];
    for (const bytes of [10000, 30000, 99999, 100000, 150000, 400000, 2000000]) for (const listo of [false, true]) for (const lento of [false, true])
      for (const setupS of [null, 4, 20, 60]) for (const btKbps of [null, 1, 17, 50]) for (const off of [false, true]) {
        const f = { bytes, listo, lento, setupS, btKbps, off };
        window.NEXO_recentConnect = () => (setupS ? setupS * 1000 : null); window.NEXO_recentSpeed = (k) => (k === 'bluetooth' ? btKbps : null);
        mtuOf.v = lento ? 23 : 517;
        const w = new W.WifiDirect(bl); w.status = { supported: true, wifiOn: true, granted: true }; w._statusAt = Date.now(); w.peers.add(NX); w._wifiOffNote = noop;
        if (listo) w._setWdReady(NX);
        if (off) w.peerWifiOff.set(NX, Date.now() + 60000);
        const el = w.eligible(MAC, bytes), wn = w._whyNot(MAC, bytes);
        if (el !== viejo(f)) difs.push(JSON.stringify(f) + ' app=' + el + ' viejo=' + viejo(f));
        if (!!(wn && wn.use) !== el) desac.push(JSON.stringify(f) + ' envío=' + el + ' diagnóstico=' + JSON.stringify(wn));
      }
    ok('F5a_envio_igual_que_antes', !difs.length, difs.length + ': ' + difs.slice(0, 2).join(' | '));
    ok('F5a_diagnostico_dice_lo_mismo_que_el_envio', !desac.length, desac.length + ': ' + desac.slice(0, 2).join(' | '));
    // el mando: con los hechos de este archivo, elegir() decide Wi-Fi Direct o Bluetooth y lo dice
    const T = (t) => E.elegir({ ble: true, wd: true, wdBt: t }, 'file');
    const a = T({ bytes: 30000 }), b = T({ bytes: 400000 }), c = T({ bytes: 150000, setupS: 30 }), d = T({ bytes: 150000, setupS: 30, btLento: true });
    ok('F5a_elegir_decide', typeof E.wdContraBt === 'function' && a.orden.join() === 'ble,wd' && /chico/.test(a.motivo) && b.orden.join() === 'wd,ble' &&
      c.orden.join() === 'ble,wd' && /montarlo/.test(c.motivo) && d.orden.join() === 'wd,ble' && E.WD_MIN_BYTES === W.WD_MIN_BYTES && E.WD_MIN_BYTES_READY === W.WD_MIN_BYTES_READY,
      JSON.stringify([a, b, c, d].map((x) => x.orden.join() + ' ' + x.motivo)));
    const wdj = src('ui/wifi_direct.js');
    ok('F5a_eligible_pregunta_a_elegir', /_contraBt\(/.test(cuerpo(wdj, '  eligible(deviceId, bytes, modo) {', 1500)) && /elegir\(/.test(cuerpo(wdj, '  _contraBt(deviceId, bytes, nx) {', 900)) &&
      !/_slowSetup\(/.test(wdj) && !/var min = \(this\._isWdReady/.test(wdj));
  });

  // ---- F5b: big_file.route (antes su propio orden lan > wd > l2) ----
  await bloque('F5b', async () => {
    const { BigFiles } = await importSrc('ui/big_file.js');
    const viejo = (f) => { if (f.lan) return 'lan'; if (f.wd) return 'wd'; if (f.l2 && f.l2p && f.bt) return 'l2'; return null; };
    const difs = [];
    for (let m = 0; m < 32; m++) {
      const f = { lan: !!(m & 1), wd: !!(m & 2), l2: !!(m & 4), l2p: !!(m & 8), bt: !!(m & 16) };
      const ble = { _bleReadyFor: () => (f.bt ? MAC : null), lan: { canReach: () => f.lan }, wifiDirect: { canReach: (nx, ign) => f.wd && ign === true } };
      const bf = new BigFiles(ble); bf.peers.add(NX); bf.l2Ok = f.l2; if (f.l2p) bf.l2Peers.add(NX);
      const v = bf.route(NX);
      if (v !== viejo(f)) difs.push(JSON.stringify(f) + ' app=' + v + ' viejo=' + viejo(f));
    }
    const bf0 = new BigFiles({ _bleReadyFor: () => MAC, lan: { canReach: () => true }, wifiDirect: { canReach: () => true } });
    ok('F5b_route_igual_que_antes', !difs.length && bf0.route(NX) === null, difs.slice(0, 3).join(' | ')); // quien no entiende archivos grandes: ninguno
    ok('F5b_route_pregunta_a_elegir', /elegir\(/.test(cuerpo(src('ui/big_file.js'), '  route(nexoId) {', 1000)));
  });

  // los métodos reales del resolvedor y de los enlaces, con un doble de lo demás (como tests/sim/mando.js)
  const { bleStartup } = await importSrc('ui/ble_startup.js');
  const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
  const mk = (f) => {
    const b = Object.assign({}, BLE_LINK_METHODS);
    ['_resolveDeviceIdForNexoId', '_resolveFallback', '_rutaHechos', '_internetCuenta', '_netLlego', '_rutaElegir', '_rutaCamb'].forEach((k) => { b[k] = bleStartup[k]; });
    b._deviceStates = new Map(); b._macToNexoId = new Map(); b._nexoIdToMac = new Map(); b._mtuByDevice = new Map(); b._bleDeadUntil = new Map(); b._lostPeers = new Set();
    b.connectedDevices = new Map(); b.foundDevices = new Map(); b._macOfOther = () => false;
    if (f.ble) { b._deviceStates.set(MAC, { state: 'ready_to_chat', since: Date.now() - 5000 }); b._macToNexoId.set(MAC, NX); b._mtuByDevice.set(MAC, 517); }
    if (f.lan) b._deviceStates.set('lan' + NX, { state: 'ready_to_chat', since: Date.now() - 5000, lan: true }); // como _lanUp / _netUp
    if (f.net) b._deviceStates.set('net' + NX, { state: 'ready_to_chat', since: Date.now() - 5000, net: true });
    b._getDeviceState = (d) => b._deviceStates.get(d) || b._deviceStates.get(String(d).toLowerCase().replace(/[:-]/g, '')) || {};
    b.lan = { canReach: () => !!f.lan }; b.net = { canReach: () => !!f.net, online: () => true, gwOnly: () => false, mailboxOk: () => false };
    b.calidad = { malo: (nx, c) => !!(f.malo && f.malo[c]) };
    b.relay = null; b.linkOf = () => 'none';
    b.perdidos = []; b._markPeerLost = (nx) => b.perdidos.push(nx);
    b.relinks = []; b.ackSystem = { relink: (a, c, o) => b.relinks.push(a + '>' + c + (o && o.textsOnly ? ' textos' : '')) };
    return b;
  };

  // ---- A1: _netDown con el Wi-Fi local listo ----
  await bloque('A1', async () => {
    const b = mk({ lan: true }); b._netDown(NX);
    ok('A1_internet_cae_con_wifi_local_listo', b.relinks.join() === 'net:' + NX + '>lan:' + NX && !b.perdidos.length, 'relink ' + b.relinks.join() + ' · perdido ' + b.perdidos.join());
    // contraprueba: con Bluetooth listo, a él (como siempre); sin nada, queda donde va y se le busca (como siempre)
    const c = mk({ ble: true }); c._netDown(NX);
    const d = mk({}); d._netDown(NX);
    ok('A1_contraprueba', c.relinks.join() === 'net:' + NX + '>' + MAC && !c.perdidos.length && d.relinks.join() === 'net:' + NX + '>null' && d.perdidos.join() === NX,
      c.relinks.join() + ' / ' + c.perdidos.join() + ' · ' + d.relinks.join() + ' / ' + d.perdidos.join());
  });

  // ---- A2: texto que encuentra el Wi-Fi caído al salir (ble_ack._doSend, LAN_DOWN) ----
  await bloque('A2', async () => {
    const { BleAckSystem } = await importSrc('ui/ble_ack.js');
    const corre = async (f) => {
      const b = mk(f), salidas = [];
      b._sendMessageNative = (dev) => { salidas.push(String(dev)); return /^lan:/.test(String(dev)) ? Promise.reject(Object.assign(new Error('Sin Wi-Fi con ' + NX), { code: 'LAN_DOWN' })) : Promise.resolve({}); };
      const ack = Object.create(BleAckSystem.prototype);
      Object.assign(ack, { ble: b, pendingAcks: new Map(), maxRetries: 5, _dispatchStatus: noop, _btAckWait: () => 0, _onAckTimeout: noop });
      const entry = { msgId: 'msg_a2', deviceId: 'lan:' + NX, content: '{"v":1,"t":"hola"}', retries: 0, resolve: noop, reject: noop, sentAt: Date.now(), t0: Date.now() };
      ack.pendingAcks.set(entry.msgId, entry);
      ack._doSend(entry);
      for (let i = 0; i < 20; i++) await new Promise((res) => setImmediate(res));
      clearTimeout(entry.timer);
      return salidas.join(',');
    };
    const s1 = await corre({ ble: true, net: true });
    ok('A2_texto_sin_wifi_va_por_bluetooth', s1 === 'lan:' + NX + ',' + MAC, s1);
    // contraprueba: sin Bluetooth, por internet (como siempre)
    const s2 = await corre({ net: true });
    ok('A2_contraprueba', s2 === 'lan:' + NX + ',net:' + NX, s2);
  });

  // ---- A3: la pausa de reenvío (15 s → 2 min, 3016) es del CAMINO que no confirmó: un camino directo NUEVO no la espera ----
  await bloque('A3', async () => {
    const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
    window.vaultGetPendingMessages = () => Promise.resolve([]);
    const corre = (f, cam) => {
      const b = Object.assign(mk(f), BLE_MESSAGE_METHODS, { _callRadioHold: () => false, _isMsgInFlight: () => false, _noteWakePending: noop, _outboxNote: noop });
      b._resendBackoff = new Map([[NX, { n: 3, until: Date.now() + 120000, timer: null, cam }]]);
      b._resendPendingMessages(NX);
      const bo = b._resendBackoff.get(NX); if (bo && bo.timer) clearTimeout(bo.timer);
      return !!(b._resendRun && b._resendRun.has(NX)); // ¿salió la vuelta ya?
    };
    // estaba por internet sin confirmar (pausa de 2 min) y ahora el Wi-Fi local está comprobado → sale ya
    ok('A3_camino_nuevo_no_espera', corre({ lan: true }, 'net') === true && corre({ ble: true }, 'net') === true);
    // contraprueba: el MISMO camino que no confirmó, o ninguno directo → la pausa de siempre
    ok('A3_contraprueba', corre({ lan: true }, 'lan') === false && corre({}, 'net') === false && corre({ net: true }, 'net') === false);
    // sin comentarios «//»: antes la asignación quedó tragada por un comentario y la regex la daba por buena (14 E7b)
    const ms = src('ui/ble_messages.js').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
    ok('A3_la_vuelta_anota_su_camino', /run\.cam = self\._resendCamino\(nexoId, deviceId\)/.test(ms) && /b\.cam = run\.cam/.test(ms));
    // CONDUCTA (14 E7b): una vuelta REAL que no confirma deja en _resendBackoff su camino (cam), n = 1 y la espera del calendario común
    {
      const { esperaReenvio } = await importSrc('core/ruta/calendario.js');
      const b = Object.assign(mk({ net: true }), BLE_MESSAGE_METHODS, { _callRadioHold: () => false, _isMsgInFlight: () => false, _noteWakePending: noop, _outboxNote: noop });
      const msg = { msgId: 'm-e7b', id: 'm-e7b', content: 'hola', text: 'hola', sender: 'me', status: 'pending', timestamp: Date.now() };
      window.vaultGetPendingMessages = () => Promise.resolve([msg]);
      b.ackSystem = Object.assign(b.ackSystem, { isDone: () => false, sendWithRetry: () => Promise.reject(Object.assign(new Error('ACK timeout 5/5'), { code: 'ACK_TIMEOUT' })) });
      const rnd = Math.random; Math.random = () => 0;
      let fin = 0, bo = null;
      try {
        b._resendPendingMessages(NX);
        for (let i = 0; i < 200 && !(b._resendRun && b._resendBackoff && b._resendBackoff.get(NX)); i++) await new Promise((r) => setTimeout(r, 5));
        fin = Date.now(); bo = b._resendBackoff && b._resendBackoff.get(NX);
      } finally { Math.random = rnd; if (bo && bo.timer) clearTimeout(bo.timer); }
      const cam = b._resendCamino(NX);
      const espera = bo ? bo.until - fin : null;
      ok('A3_bo_anota_camino_y_espera', !!bo && bo.n === 1 && bo.cam === cam && cam !== 'sin' && espera !== null && Math.abs(espera - esperaReenvio(1, 0)) < 200,
        bo ? 'n=' + bo.n + ' cam=' + bo.cam + ' (vuelta ' + cam + ') espera=' + espera + ' vs ' + esperaReenvio(1, 0) : 'sin bo; logs ' + logs.slice(-3).join(' | '));
    }
  });

  // ---- A4: texto por trozos que falla a medias (chat_stream._sendFailed) ----
  await bloque('A4', async () => {
    const { ChatStream } = await importSrc('ui/chat_stream.js');
    const corre = (f, type, dev) => {
      const b = mk(f); b.getMtu = () => 517;
      const s = Object.create(ChatStream.prototype);
      Object.assign(s, { ble: b, type: type, deviceId: dev, _dn: NX, content: 'x'.repeat(4000), meta: {}, msgId: 'msg_a4', chunkSize: 400, windowSize: 6, windowTimeoutMs: 8000,
        ackSystem: { _resolveNexoId: () => NX, _restartStream: noop }, _etapa: noop, _giveUpPending: noop });
      for (let i = 0; i < 3; i++) s._sendFailed(1, Object.assign(new Error('Write fallo'), { code: 'X' }));
      return String(s.deviceId);
    };
    const t1 = corre({ ble: true, net: true }, 'chat', 'lan:' + NX);
    ok('A4_texto_falla_por_wifi_sigue_por_bluetooth', t1 === MAC, t1);
    // el orden de los textos da el mismo Bluetooth que falla → sin él (internet), no se queda en el que falla
    const t2 = corre({ ble: true, net: true }, 'chat', MAC);
    ok('A4_texto_falla_por_bluetooth_va_a_internet', t2 === 'net:' + NX, t2);
    // contraprueba: un archivo sigue con el orden de los archivos (como siempre)
    const t3 = corre({ ble: true, net: true }, 'file', 'lan:' + NX);
    ok('A4_contraprueba_archivo', t3 === 'net:' + NX, t3);
  });

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('AUDITCAMINOS ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('AUDITCAMINOS {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 600) + '"}'); process.exit(1); });
