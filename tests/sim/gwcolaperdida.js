// 13-12 (cola cruzada, condición 7 de la revisora; relebt R4): el nativo suelta lo encolado a una dirección que se quedó sin enlace
// (processWriteQueue, Kotlin 907fa14: «suelto N trozo(s) en cola») sin bajar el contacto (no es onWriteDropped). Si entre lo soltado iba
// un paquete del puente («ig»: trozo «e» del que presta, «f» del que pide, o el «o»/«k» de abrir), la sesión quedaba rota en silencio
// hasta el frame siguiente o la espera de 60 s: el nativo ya había contestado «en cola» y nadie sabía que se perdió.
// Ahora el nativo avisa `onLinkQueueLost {mac, n}` y gw_link hace con las sesiones de esa dirección lo mismo que con un trozo que no
// pudo salir (_txLost, auditoría 06-12 h. 9): quien presta la cierra y manda «x» con r:1 (por la conexión VIVA del contacto si la hay);
// quien pide avisa «c» y la vuelve a pedir (_cliReopen). Como Briar/TCP: lo que se pierde por un transporte caído se reofrece por otro.
//  M1 simulador (= Kotlin): trozos en la cola de una dirección cuyo enlace cae → onLinkQueueLost {mac, n>0} y no se entregan.
//  S1 quien presta: sesión abierta por la dirección que cae, con su trozo «e» soltado → se cierra y sale «x» r:1 por la viva en < 3 s.
//  C1 quien pide: sesión hacia el puente por la dirección que cae → «c» + reabrir en < 3 s.
//  M2 caso hermano: el vaciado por enlace atascado (2 mensajes seguidos sin salir) también avisa onLinkQueueLost.
//  N1 contraprueba: el aviso de OTRA dirección (otro contacto) no toca ninguna sesión.
//  E1 enganche: net_link escucha onLinkQueueLost y lo pasa a gw_link.
// Uso: node gwcolaperdida.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { Radio, NativePhone, norm } = require('./native_mock');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return Date.now() - t0; await sleep(50); } return null; }
(async () => {
  const r = { prueba: 'gwcolaperdida' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };

  // M1: simulador sin app (dos teléfonos, A cliente→B), mensajes encolados y el enlace cae antes de que salgan
  {
    const radio = new Radio();
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { pace: [200, 200] }), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', { pace: [200, 200] });
    [nA, nB].forEach((n) => { radio.add(n); n.load(); });
    nA._connectClient(nB);
    const listo = await waitFor(() => { const c = nA.clients.get(norm(nB.address)); return !!(c && c.state === 'connected' && c.rxReady); }, 15000);
    const perdidas = [];
    nA.plugin().addListener('onLinkQueueLost', (ev) => perdidas.push(ev));
    let caidas = 0; nA.plugin().addListener('onWriteDropped', () => { caidas++; });
    const pl = nA.plugin(), recibidos = [];
    nB.plugin().addListener('onMessageReceived', (ev) => recibidos.push(ev));
    if (listo !== null) {
      for (let i = 0; i < 6; i++) pl.sendMessage({ deviceId: nB.address, message: '{"v":1,"type":"ig","op":"e","s":"m1","d":"' + 'x'.repeat(60) + i + '"}' }).catch(() => {});
      await sleep(250);
      const d = norm(nB.address);
      nA.clients.delete(d); nA.buffers.delete(d); nB.serverConnected.delete(norm(nA.initAddress)); nB.serverNotif.delete(norm(nA.initAddress));
    }
    const t = await waitFor(() => perdidas.length > 0, 3000);
    ok('M1_avisa_cola_perdida', listo !== null && t !== null && perdidas[0].mac === norm(nB.address) && perdidas[0].n > 0, JSON.stringify({ listo, perdidas }));
    ok('M1_sin_onWriteDropped', caidas === 0, 'caidas=' + caidas);
    r.M1_recibidos = recibidos.length;
    try { nA.unload && nA.unload(); nB.unload && nB.unload(); } catch (e) {}
  }

  // M2 (caso hermano, revisora 13-12): enlace VIVO pero atascado (Kotlin #129: 2 mensajes seguidos descartados → shouldFlushStuckQueue
  // suelta el resto de la cola): lo soltado también se avisa con onLinkQueueLost {mac, n} (antes solo el onWriteDropped del que falló)
  {
    const radio = new Radio();
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:03', { pace: [40, 40] }), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:04', { pace: [40, 40] });
    [nA, nB].forEach((n) => { radio.add(n); n.load(); });
    nA._connectClient(nB);
    const listo = await waitFor(() => { const c = nA.clients.get(norm(nB.address)); return !!(c && c.state === 'connected' && c.rxReady); }, 15000);
    const perdidas = [];
    nA.plugin().addListener('onLinkQueueLost', (ev) => perdidas.push(ev));
    if (listo !== null) {
      nA.opts.busyFail = 1; // la radio no acepta ni una escritura (enlace atascado)
      for (let i = 0; i < 5; i++) nA.plugin().sendMessage({ deviceId: nB.address, message: '{"v":1,"type":"ig","op":"e","s":"m2","d":"' + 'y'.repeat(30) + i + '"}' }).catch(() => {});
    }
    const t = await waitFor(() => perdidas.length > 0, 9000);
    ok('M2_atascado_avisa_cola_perdida', listo !== null && t !== null && perdidas[0].mac === norm(nB.address) && perdidas[0].n > 0, JSON.stringify({ listo, t, perdidas }));
    nA.opts.busyFail = 0;
  }

  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }; global.dispatchEvent = () => true; global.addEventListener = () => {};
  const { GwLink } = await importSrc('net/gw_link.js');
  const R = 'wss://relay.snort.social';
  const MUERTA = 'AA:00:00:00:00:01', VIVA = 'AA:00:00:00:00:02', OTRO = 'CC:00:00:00:00:03';
  const mk = (me) => {
    const out = [], socks = [];
    // el nativo contesta «en cola» (como el Kotlin: lo encola y lo suelta después si la dirección ya no tiene enlace)
    const ble = { _macToNexoId: new Map([['aa0000000001', 'nxaaaaaaaa'], ['aa0000000002', 'nxaaaaaaaa'], ['cc0000000003', 'nxcccccccc'], ['bb0000000001', 'nxbbbbbbbb'], ['bb0000000002', 'nxbbbbbbbb']]),
      _sendMessageNative: (dev, str) => { out.push({ dev, o: JSON.parse(str) }); return Promise.resolve(); } };
    const net = { me: () => me, ble, relays: new Map([[R, { open: true }]]), relayUrls: () => [R], _newSocket: () => { const w = { closed: false, close() { this.closed = true; }, send() {} }; socks.push(w); return w; } };
    const g = new GwLink(net);
    g._neighbors = () => new Map([['nxaaaaaaaa', VIVA], ['nxcccccccc', OTRO], ['nxbbbbbbbb', 'BB:00:00:00:00:02']]);
    return { g, out, socks };
  };
  const aviso = (g, ev) => { if (typeof g.onLinkQueueLost === 'function') g.onLinkQueueLost(ev); };

  // S1 + N1 (quien presta)
  const a = mk('nxdddddddd');
  a.g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789ab', u: R }, MUERTA);
  a.g.handle({ type: 'ig', op: 'o', from: 'nxcccccccc', s: '0123456789ac', u: R }, OTRO);
  a.socks[0].onopen(); a.socks[1].onopen(); await sleep(50);
  a.socks[0].onmessage({ data: 'T1' }); await sleep(50);
  // N1: aviso de otra dirección sin sesiones
  aviso(a.g, { mac: 'ee0000000009', n: 3 }); await sleep(100);
  ok('N1_otra_direccion_no_toca', a.g.sess.has('nxaaaaaaaa|0123456789ab') && a.g.sess.has('nxcccccccc|0123456789ac'));
  const t0 = Date.now();
  aviso(a.g, { mac: 'aa0000000001', n: 2 }); // el nativo soltó el «e» de T1 (y lo que iba detrás)
  const ts = await waitFor(() => a.out.some((x) => x.o.op === 'x' && x.o.r === 1 && x.o.s === '0123456789ab'), 3000);
  const xo = a.out.find((x) => x.o.op === 'x' && x.o.r === 1 && x.o.s === '0123456789ab');
  ok('S1_reabre_en_3s', ts !== null && !a.g.sess.has('nxaaaaaaaa|0123456789ab') && a.socks[0].closed === true, 'ms=' + ts + ' ' + JSON.stringify(a.out.map((x) => x.o.op)));
  ok('S1_x_por_la_viva', !!xo && xo.dev === VIVA, xo && xo.dev);
  ok('N1_otro_contacto_sigue', a.g.sess.has('nxcccccccc|0123456789ac') && a.socks[1].closed === false);
  r.S1_ms = ts; r.S1_total_ms = Date.now() - t0;

  // C1 (quien pide)
  const c = mk('nxeeeeeeee');
  let reabre = 0; c.g._cliReopen = () => { reabre++; };
  const br = { nx: 'nxbbbbbbbb', dev: 'BB:00:00:00:00:01', key: 'gw:nxbbbbbbbb', url: R };
  let ended = 0;
  const vs = { br, s: '0123456789ae', _closed: false, _end() { this._closed = true; ended++; } };
  c.g.socks.set('0123456789ae', vs);
  c.g._tx(br.dev, { op: 'f', s: '0123456789ae', d: 'U1' }); await sleep(50);
  aviso(c.g, { mac: 'bb0000000001', n: 1 });
  const tc = await waitFor(() => reabre === 1 && ended === 1, 3000);
  const co = c.out.find((x) => x.o.op === 'c' && x.o.s === '0123456789ae');
  ok('C1_reabre_en_3s', tc !== null && !!co, 'ms=' + tc + ' ' + JSON.stringify(c.out.map((x) => x.o.op)) + ' end=' + ended + ' re=' + reabre);
  ok('C1_c_por_la_viva', !!co && co.dev === 'BB:00:00:00:00:02', co && co.dev);

  // E1 enganche: net_link pasa el aviso del nativo a gw_link
  const nl = fs.readFileSync(path.join(buildDir, 'src', 'net', 'net_link.js'), 'utf8');
  ok('E1_net_link_escucha', /addListener\('onLinkQueueLost'[^\n]*gw\.onLinkQueueLost/.test(nl));

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('GWCOLAPERDIDA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GWCOLAPERDIDA ' + JSON.stringify({ prueba: 'gwcolaperdida', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
