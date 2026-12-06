// 06-12 (diag. automático S24 3218 14:02 y manual S24 3226 18:44: cambio Wi-Fi → sin red → datos con «Relés listos tras el cambio de
// red en 0,6–0,7 s»): las conexiones de la red vieja se cerraban ANTES del aviso del cambio → «Sin relés» → _peersDown: TODOS los
// contactos fuera de internet al instante (_netDown), la calidad marcaba «net b→m (caído)» a todos y avisaba «net=m» a cada uno (que por
// eso evitaba internet conmigo hasta 2 min), y volvían a «en línea» solo al oírles de nuevo (hasta ~50 s en el diagnóstico).
//  R1  relés que se cortan y vuelven en ~2 s (y el aviso de cambio de red después): el contacto sigue «en línea», sin _netDown
//  R2  contraprueba: relés que NO vuelven: pasado el margen (aquí 1,5 s) el contacto sí queda fuera (_netDown), como 3050
//  R3  calidad: mientras se espera a los relés no se marca «net caído» ni se avisa «net=m»
//  R4  calidad: tras un «caído» de verdad (aviso «m»), la primera lectura buena avisa «net=b» al otro (antes: nada → 2 min con mi «malo»)
// Uso: node relesmomento.js [dir_build]
'use strict';
const path = require('path');
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');

(async () => {
  const r = { prueba: 'relesmomento' };
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const store = new Map();
  global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const rel = new NostrRelay(); const U = await rel.start();
  global.window = { NEXO_NET_RELAYS: [U], NEXO_PEERS_DOWN_GRACE_MS: 1500 };
  const logs = []; const olog = console.log, owarn = console.warn;
  console.log = (...a) => { logs.push(a.join(' ')); }; console.warn = (...a) => { logs.push(a.join(' ')); };
  const { NetLink } = await importSrc('net/net_link.js');
  const P = 'nxb0000002';
  const downs = [];
  const mk = async () => {
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
    net.ble = { localNexoId: 'nxa0000001', _netDown: (nx) => downs.push(nx), _netUp: () => {} };
    net._connect(U);
    for (let i = 0; i < 100 && net.openRelayUrls().length < 1; i++) await sleep(30);
    const p = net._peer(P); p.up = true; p.lastRx = Date.now() - 30000;
    return net;
  };
  try {
    // R1
    const net = await mk();
    r.R1_abierto = net.openRelayUrls().length === 1;
    downs.length = 0;
    rel.dropAll();
    await sleep(150);
    r.R1_sin_reles_un_momento = !net.online();
    net._applyNetChange('wifi', ['cell']);   // el aviso llega DESPUÉS de los cierres (como en el S24 14:02:26)
    for (let i = 0; i < 100 && !net.online(); i++) await sleep(30);
    await net.tick();
    await sleep(1800);                        // más que el margen
    await net.tick();
    r.R1_sigue_en_linea = net.peers.get(P).up === true && downs.length === 0;
    clearInterval(net._timer);
    net.relays.forEach((x) => { try { x.ws && x.ws.close(); } catch (e) {} });
    // R2 contraprueba
    const net2 = await mk();
    downs.length = 0;
    net2._noReconnect = true;
    net2.relays.forEach((x) => { x.retryAt = Date.now() + 600000; });
    const origConnect = net2._connect.bind(net2); net2._connect = function () {}; // la red nueva no da salida
    rel.dropAll();
    await sleep(300);
    r.R2_espera_el_margen = net2.peers.get(P).up === true && downs.length === 0;
    await sleep(1600);
    r.R2_luego_fuera = net2.peers.get(P).up === false && downs.indexOf(P) >= 0;
    net2._connect = origConnect;
    // R3 / R4: calidad
    const { CalidadLive } = await importSrc('ui/calidad_live.js');
    const sent = [];
    let reach = true, recon = false;
    const fakeNet = { peers: new Map([[P, {}]]), canReach: () => reach, reconnecting: () => recon, peerReads: () => ['u'], relayUrls: () => ['u'], _puntos: { u: { ok: 5, tOk: 200 } }, online: () => reach };
    const ble = { localNexoId: 'nxa0000001', net: fakeNet, _linkView: new Map(), _bleReadyFor: () => 'aa:bb:cc:dd:ee:ff', _sendMessageNative: (d, o) => { sent.push(JSON.parse(o)); return Promise.resolve(); }, _resolveDeviceIdForNexoId: () => 'aa:bb:cc:dd:ee:ff', _macToNexoId: new Map() };
    const q = new CalidadLive(ble); q.stop();
    let t = Date.now();
    q.tick(t);
    r.R3_medido = q.c.rango(P, 'net') === 'b';
    reach = false; recon = true; sent.length = 0;
    q.tick(t += 5000);
    r.R3_sin_caido_ni_aviso = q.c.rango(P, 'net') === 'b' && !sent.some((m) => m.c === 'net' && m.r === 'm') && !logs.some((l) => /net b→m \(caído\)/.test(l));
    recon = false; sent.length = 0;      // ahora sí cayó (no vuelven): «caído» y aviso «m»
    q.tick(t += 5000);
    r.R4_caido_avisa_m = sent.some((m) => m.c === 'net' && m.r === 'm');
    reach = true; sent.length = 0;       // vuelve en 3 s: primera lectura buena → aviso «b» (aunque no pasaron 10 s del «m»)
    q.tick(t += 3000);
    r.R4_vuelve_avisa_b = sent.some((m) => m.c === 'net' && m.r === 'b');
    sent.length = 0; q.tick(t += 5000);
    r.R4_una_sola_vez = !sent.some((m) => m.c === 'net');
  } catch (e) { r.error = String(e && e.stack || e).slice(0, 400); }
  console.log = olog; console.warn = owarn;
  const keys = Object.keys(r).filter((k) => /^R\d/.test(k));
  r.resultado = !r.error && keys.length === 10 && keys.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('RELESMOMENTO ' + JSON.stringify(r));
  await rel.stop();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RELESMOMENTO ' + JSON.stringify({ prueba: 'relesmomento', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
