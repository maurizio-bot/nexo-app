// a0 (diag. automático S24 3239 07-12 16:49): el S24 se quedó sin relés ~50 s (16:48:03–16:48:53); 10 s después de volver dio por caída
// a una contacta «por silencio» (más de UP_MS sin oírla) y la oyó 1 s después: abortó y reinició 3 envíos troceados. Lo que no se oyó fue
// porque YO no tenía relés: ese rato no cuenta como silencio del otro.
//  S1  sin relés 60 s con su último aviso de hace 85 s al cortarse: al volver (145 s) sigue «en línea» y 11 s después (156 s, 60 míos)
//      también (antes: caída por «silencio» y _netDown, como el S24)
//  S2  contraprueba: si de verdad calla, cae en cuanto su silencio ESCUCHANDO pasa de UP_MS (no se queda «en línea» para siempre)
//  S3  contraprueba: sin ningún rato sin relés, el silencio cuenta entero como siempre (cae a los UP_MS)
//  S4  (F-191, F-21 caso 2) el teléfono se queda SIN RED y los relés aún parecen abiertos (nadie mandó nada que lo descubriera): ese rato
//      tampoco es silencio del otro; al volver la red sigue «en línea» (antes: caído hasta su aviso siguiente, ~100 s)
//  S6  (F-191) si se pierde su aviso de cada ~100 s, se le pregunta una vez antes de darlo por ido;  S7  a su parte nativa no;  S8  qué cuenta como charla
//  S5  contraprueba: mientras dura «sin red», el silencio sí cuenta: a los UP_MS deja de verse en línea
//  S9  (F-191) su aviso de que está reactiva lo pendiente con él
// Uso: node sordoreles.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');

(async () => {
  const r = { prueba: 'sordoreles' };
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const store = new Map();
  global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const rel = new NostrRelay(); const U = await rel.start();
  global.window = { NEXO_NET_RELAYS: [U], NEXO_PEERS_DOWN_GRACE_MS: 300 };
  const olog = console.log, owarn = console.warn;
  console.log = () => {}; console.warn = () => {};
  const RD = Date.now; let off = 0; Date.now = () => RD() + off;   // reloj de la prueba: se adelanta sin esperar
  const { NetLink } = await importSrc('net/net_link.js');
  const P = 'nxb0000002';
  const downs = [];
  const mk = async () => {
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
    net.ble = { localNexoId: 'nxa0000001', _netDown: (nx) => downs.push(nx), _netUp: () => {} };
    net._helloAll = () => {};                    // nadie contesta: solo cuenta el reloj
    net._connect(U);
    for (let i = 0; i < 100 && net.openRelayUrls().length < 1; i++) await sleep(30);
    return net;
  };
  const close = (net) => { clearInterval(net._timer); net._noReconnect = true; net.relays.forEach((x) => { try { x.ws && x.ws.close(); } catch (e) {} }); };
  try {
    // S1
    const net = await mk();
    const p = net._peer(P); p.up = true; p.lastRx = Date.now() - 85000;
    await net.tick();
    r.S1_en_linea = p.up === true;
    const keep = net._connect.bind(net); net._connect = function () {};   // la red no da salida mientras dura el corte
    rel.dropAll();
    for (let i = 0; i < 50 && net.online(); i++) await sleep(20);
    r.S1_sin_reles = !net.online();
    off += 60000;                                // 60 s sin relés (su último aviso ya es de hace 145 s)
    await sleep(400);                            // pasa el margen: _peersDown (como en el S24)
    net._connect = keep; net.relays.forEach((x) => { x.retryAt = 0; });
    net._connect(U);
    for (let i = 0; i < 100 && !net.online(); i++) await sleep(30);
    r.S1_vuelven = net.online();
    await net.tick();
    r.S1_al_volver_en_linea = p.up === true;
    downs.length = 0;
    off += 11000;                                // 11 s después (como el S24: 10 s): 156 s desde su aviso, 60 s fueron míos
    await net.tick();
    r.S1_no_cae_por_mi_silencio = p.up === true && downs.length === 0;
    // S2: sigue sin decir nada: a los 196 s de su aviso (60 míos → 136 escuchando) sigue; a los 216 s (156 escuchando) cae
    off += 40000;
    await net.tick();
    r.S2_aun_dentro = p.up === true;
    off += 20000;
    await net.tick();
    r.S2_cae_si_calla_de_verdad = p.up === false && downs.indexOf(P) >= 0;
    close(net);
    // S3: sin corte: el silencio cuenta entero
    const net3 = await mk();
    const p3 = net3._peer(P); p3.up = true; p3.lastRx = Date.now() - 140000;
    await net3.tick();
    r.S3_antes_en_linea = p3.up === true;
    downs.length = 0; off += 11000;
    await net3.tick();
    r.S3_cae_a_los_UP_MS = p3.up === false && downs.indexOf(P) >= 0;
    close(net3);
    // S4: sin red con los relés «abiertos»
    const net4 = await mk(), p4 = net4._peer(P); p4.up = true; p4.lastRx = Date.now() - 30000;
    net4._applyNetChange('cell', ['none']); off += 200000;
    await net4.tick(); r.S5_sin_red_cae = p4.up === false;
    net4._applyNetChange('none', ['cell']);
    for (let i = 0; i < 100 && !(net4.online() && net4.openRelayUrls().length); i++) await sleep(30);
    await net4.tick(); r.S4_al_volver_en_linea = p4.up === true;
    off += 130000; await net4.tick(); r.S4_cae_si_calla = p4.up === false;
    close(net4);
    // S6: su aviso se perdió: se le pregunta una vez antes de darlo por ido; S7: si lo último fue de su parte nativa, no (contesta siempre)
    const net5 = await mk(), p5 = net5._peer(P); let preg = 0; net5._hello = () => { preg++; };
    p5.up = true; p5.lastRx = p5.appAt = Date.now(); off += 115000; await net5.tick(); await net5.tick(); r.S6_pregunta_una_vez = preg === 1 && p5.up === true;
    p5.lastRx = Date.now(); preg = 0; off += 115000; await net5.tick(); r.S7_al_nativo_no = preg === 0;
    // S8: charla = lo que se manda o llega, no lo que sale solo
    net5._charlaPon && ['{"v":1,"type":"rt","from":"x"}', '{"v":1,"type":"pv","from":"x"}', '{"v":2,"t":"ss","fr":"X","l":0}', '{"v":2,"t":"sr","fr":"X","l":0}', '{"v":1,"type":"cq","n":1}', '{"v":1,"type":"kx","k":"x"}'].forEach((x) => net5._charlaPon(P, x)); if (net5._charlaPon) net5._deliver(P, { t: Date.now(), pp: [{ p: '{"v":1,"type":"rt"}' }, { p: '{"v":2,"t":"ss"}' }] }); const solos = !!net5.charlaCon && !net5.charlaCon(P);
    net5._deliver(P, { t: Date.now(), p: '{"v":1,"type":"chat"}' }); r.S8_charla = solos && net5.charlaCon(P) === true; off += 6 * 60000; r.S8_se_acaba = r.S8_charla && !net5.charlaCon(P);
    // S9: su aviso «estoy» reactiva lo que esperaba para él (antes lo hacía su anuncio de rutas, que callados tarda 5 min); su «me voy», no
    const kick = []; net5.ble._kickPeer = (d, n) => kick.push(d + ' ' + n); net5._deliver(P, { t: Date.now(), h: 1, ps: 1, v: 0 }); const deIda = kick.length; off += 1000;
    net5._deliver(P, { t: Date.now(), h: 1, ps: 1, v: 1 }); r.S9_reactiva = deIda === 0 && kick.length === 1 && kick[0] === 'net:' + P + ' ' + P;
    close(net5);
  } catch (e) { r.error = String(e && e.stack || e); }
  Date.now = RD; console.log = olog; console.warn = owarn;
  try { await rel.stop(); } catch (e) {}
  const keys = Object.keys(r).filter((k) => /^S\d/.test(k));
  r.resultado = !r.error && keys.length === 17 && keys.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('SORDORELES ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('SORDORELES ' + JSON.stringify({ prueba: 'sordoreles', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
