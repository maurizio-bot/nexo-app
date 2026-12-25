// F-124: por el internet prestado de un desconocido nadie dice quién es, tampoco cuando algo cambia a mitad. GwLink y PASO de verdad, con un
// enlace de mentira; lo que entra es lo que entra de la radio (handle) y lo que se mira es lo que sale por ella.
//  P1 corte breve y vuelta con la misma dirección: ni quien pide ni quien presta manda nada con su NEXO ID, y los dos sueltan lo de antes;
//  P2 un desconocido del que ya se sabe el ID (no es contacto): se le pregunta y se le contesta con nombre al azar;
//  P4 con el puente en marcha, que el otro pregunte quién soy no abre el enlace; sin puente, como siempre;
//  P17 con el puente en marcha, tampoco por otro enlace a la vez;  P5 el otro cambia de nombre a media sesión: su sesión sigue;   P6 pregunta sin decir que va de paso: tampoco se le dice quién soy;
//  P7 por un desconocido no se monta Wi-Fi Direct aunque lo pida;  P8 a un contacto, su NEXO ID y su Wi-Fi Direct como siempre;
//  P9 el Bluetooth soltó su cola;  P10 lo pedido durante un corte de internet no se contesta si el enlace ya es otro.
//  P11 resultó ser un contacto a mitad: la sesión que le presto sigue y el puente que uso se rehace con él enseguida;
//  P12 un contacto (versión anterior) pregunta antes de que se sepa quién es: se le contesta al identificarlo, no antes;
//  P13 «Agregar» abierto o un enlace ya presentado: por el puente sigue siendo un desconocido;
//  P14 con un puente de un contacto y otro de paso, los trozos de archivo solo van por el del contacto;
//  P15 a quien dijo que no, no se le vuelve a llamar por su otro nombre;  P16 al caer el enlace, Jump no se queda con su hueco.
//  P18 por ese enlace dicen ser un contacto mío que aún no lo prueba (p. ej. me eliminó y ya no puede): buscar internet no lo vuelve de paso y lo
//      mío para él sigue saliendo;  P19 el aviso firmado de solicitud o de «ya no te tengo» (nq) a quien ya sé que está ahí sale tras preguntarle
//      por internet; con el internet prestado en marcha, o si es para otro, no.
//  P20 con internet prestado en marcha, mi presentación (kx) no sale por ningún enlace sin probar, marcado o no;  P21 a quien dice ser un contacto
//      y no lo prueba en 26 s también se le pide internet, con otro nombre;  P22 lo que dijo antes de quedar listo el enlace vale; tras un corte, no.
//  F-186, las cuentas de quien presta, iguales que en el puente sin la app (GwServe.kt):
//  P23 lo que se niega por el tope de mensajes o de textos no gasta nada de lo de archivos;  P24 paga quien abrió la sesión, diga el nombre que diga
//      cada paquete, y el aviso de que no le caben mira lo mismo;  P25 el enlace de un desconocido se apunta por su dirección aunque se sepa su ID;
//  P26 lo que dice un puente de si le caben archivos solo se le cree por su enlace.
// Uso: node gwpaso.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  global.window = global.window || {};
  const { GwLink } = await importSrc('net/gw_link.js');
  const { PASO } = await importSrc('ui/ble_relay_paso.js');
  const { netMakeEvent } = await importSrc('net/net_link.js');
  const r = {}, mal = [], ok = (k, v, i) => { r[k] = v ? true : (i === undefined ? false : i); if (!v) mal.push(k); };
  const YO = 'nxyoyoyoy0', AMIGO = 'nxamigoam0', OTRO = 'nxotrootr0', R = 'wss://relay.example', SID = '0123456789ab';
  const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
  const nuevo = (conNet) => {
    const t = { sale: [], socks: [], listo: new Set(), agrega: false };
    const mac = (d) => String(d).toLowerCase().replace(/[:-]/g, '');
    const ble = {
      _macToNexoId: new Map(), _deviceStates: new Map(), wifiDirect: { supported: () => true, status: { granted: true }, send: () => Promise.resolve() },
      _sendMessageNative(dev, s) { t.sale.push({ dev, s, p: JSON.parse(s) }); return Promise.resolve(); },
      _isVisible: () => t.agrega,
    };
    const rel = Object.assign({
      ble, me: () => YO, capable: new Set(), transient: new Map(), routes: new Map(), discoveries: new Map(), neighbors: new Map(), queue: [],
      _isReady: (d) => t.listo.has(mac(d)), _isContact: (n) => n === AMIGO, _nativeOwner: () => '', _touch() {}, canRelay: () => true,
      _computeNeighbors() { const m = new Map(); ble._deviceStates.forEach((s, d) => { if (!t.listo.has(mac(d))) return; const n = rel._pasoN(d) || ble._macToNexoId.get(mac(d)); if (n) m.set(n, d); }); return m; },
    }, PASO);
    ble.relay = rel;
    const net = {
      ble, me: () => YO, wifi: true, relays: new Map(conNet ? [[R, { open: true }]] : []), inTags: new Map([['x', 1]]), reqTags: new Map(), relayUrls: () => [R],
      _newSocket(url) { const ws = { url, up: [], cerrado: false, send(d) { this.up.push(d); }, close() { this.cerrado = true; if (this.onclose) this.onclose(); } }; t.socks.push(ws); setTimeout(() => ws.onopen && ws.onopen(), 0); return ws; },
      _connect(key) { const x = this.relays.get(key); if (!x || x.ws) return; x.ws = x.factory(); x.ws.onopen = () => { x.open = true; }; x.ws.onclose = () => { x.ws = null; x.open = false; }; },
    };
    const gw = net.gw = new GwLink(net); ble.net = net;
    Object.assign(t, {
      ble, rel, net, gw,
      sube(d, nx) { t.listo.add(mac(d)); ble._deviceStates.set(d, {}); if (nx) ble._macToNexoId.set(mac(d), nx); },
      cae(d) { t.listo.delete(mac(d)); rel._pasoLimpia(); }, // onLinkChange
      yo: () => t.sale.filter((x) => x.s.includes(YO)).map((x) => x.p.op + '→' + x.dev),
      ult: (op) => t.sale.filter((x) => x.p.op === op).pop(),
    });
    return t;
  };
  const ig = (o) => Object.assign({ v: 1, type: 'ig' }, o);
  const sk = new Uint8Array(require('crypto').randomBytes(32));
  const texto = () => JSON.stringify(['EVENT', netMakeEvent(sk, 1059, [['p', 'ab'.repeat(32)]], 'hola')]);
  const D = 'AA:AA:AA:AA:AA:01', E = 'AA:AA:AA:AA:AA:02';
  // Quien pide, con su puente de paso abierto
  const pide = async () => {
    const t = nuevo(false); t.sube(D); t.gw._realOffSince = Date.now() - 60000; t.gw.tick();
    const q = t.ult('q'); t.gw.handle(ig({ op: 'a', from: 'nxbbbbbbbb', pa: 1, u: [R] }), D); await sleep(5);
    const o = t.ult('o'); if (o) t.gw.handle(ig({ op: 'k', from: 'nxbbbbbbbb', pa: 1, s: o.p.s, ok: 1 }), D);
    return Object.assign(t, { listoPuente: !!(q && o) && t.gw.bridges.size === 1, vs: Array.from(t.gw.socks.values())[0] });
  };
  // Quien presta, con una sesión de paso abierta
  const presta = async () => {
    const t = nuevo(true); t.sube(D);
    t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa', pa: 1 }), D); t.gw.handle(ig({ op: 'o', from: 'nxaaaaaaaa', pa: 1, s: SID, u: R, wd: 1 }), D); await sleep(10);
    return Object.assign(t, { s: Array.from(t.gw.sess.values())[0] });
  };

  // P1 quien pide
  let t = await pide(); ok('P0_puente', t.listoPuente && !t.yo().length);
  t.cae(D); t.sube(D); try { t.vs.send(texto()); } catch (e) {} await sleep(5);
  ok('P1_pide_calla', !t.yo().length, t.yo()); ok('P1_pide_suelta', !t.gw.socks.has(t.vs.s) && t.vs._closed);
  t = await pide(); t.cae(D); t.sube(D); t.gw._drop(t.gw.bridges.values().next().value, 'prueba'); await sleep(5);
  ok('P1_soltar_calla', !t.yo().length, t.yo());
  // P1 quien presta
  t = await presta(); ok('P0_presta', !!t.s && t.s.open && !t.yo().length);
  t.cae(D); t.sube(D); t.socks[0].onmessage({ data: '["EOSE","s"]' }); await sleep(5);
  ok('P1_presta_calla', !t.yo().length, t.yo()); ok('P1_presta_suelta', t.gw.sess.size === 0 && t.socks[0].cerrado);
  t = await presta(); t.cae(D); t.sube(D); t.socks[0].onclose(); await sleep(5);
  ok('P1_rele_caido_calla', !t.yo().length, t.yo());
  // … y el enlace nuevo se atiende desde cero, con otro nombre
  t = await presta(); const n1 = t.ult('k').p.from; t.cae(D); t.sube(D);
  t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa', pa: 1 }), D); await sleep(5);
  ok('P1_vuelve_a_servir', t.ult('a').p.u.length === 1 && t.ult('a').p.from !== n1 && !t.yo().length, t.yo());

  // P2
  t = nuevo(false); t.sube(D, OTRO); t.gw._realOffSince = Date.now() - 60000; t.gw.tick();
  ok('P2_pregunta', !!t.ult('q') && t.ult('q').p.pa === 1 && !t.yo().length, t.yo());
  t.gw.handle(ig({ op: 'a', from: OTRO, u: [R] }), D); await sleep(5); ok('P2_abre', !!t.ult('o') && !t.yo().length, t.yo());
  t = nuevo(true); t.sube(D, OTRO); t.gw.handle(ig({ op: 'q', from: OTRO }), D); ok('P2_contesta', !!t.ult('a') && !t.yo().length, t.yo());

  // P4
  t = await presta(); t.rel.pasoAbre(D); ok('P4_presta_no_abre', !!t.rel.esPaso(D));
  t = await pide(); t.rel.pasoAbre(D); ok('P4_pide_no_abre', !!t.rel.esPaso(D));
  t.agrega = true; t.rel.pasoAbre(D); ok('P4_agregar_si', !t.rel.esPaso(D));
  t = nuevo(true); t.sube(D); t.rel.pasoMarca(D); t.rel.pasoAbre(D); ok('P4_sin_puente_si', !t.rel.esPaso(D));

  // P17 mientras me prestan internet, la pregunta que llega por OTRO enlace (los dos teléfonos se llaman a la vez y quedan dos) tampoco abre nada
  for (const marcado of [true, false]) {
    const k = marcado ? 'P17_otro_enlace' : 'P17_otro_sin_marcar';
    t = await pide(); t.sube(E); if (marcado) { t.rel.pasoMarca(E); t.rel.pasoAbre(E); ok(k + '_calla', !!t.rel.esPaso(E)); }
    ok(k, typeof t.rel.pasoCalla === 'function' && t.rel.pasoCalla(E));
    t.agrega = true; ok(k + '_agregar_si', !t.rel.pasoCalla || !t.rel.pasoCalla(E)); t.agrega = false;
  }
  t = await pide(); t.sube(E, AMIGO); ok('P17_contacto_si', !t.rel.pasoCalla || !t.rel.pasoCalla(E));
  t = nuevo(false); t.sube(E); ok('P17_sin_puente_si', !t.rel.pasoCalla || !t.rel.pasoCalla(E));

  // P5
  t = await presta(); t.gw.handle(ig({ op: 'f', from: OTRO, s: SID, d: texto() }), D);
  ok('P5_sigue', t.socks[0].up.length === 1);
  t.ble._macToNexoId.set('aaaaaaaaaa01', OTRO); t.gw.handle(ig({ op: 'f', from: OTRO, s: SID, d: texto() }), D);
  ok('P5_identificado_sigue', t.socks[0].up.length === 2 && !t.yo().length);
  t.sube(E); t.gw.handle(ig({ op: 'f', from: OTRO, s: SID, d: texto() }), E); ok('P5_otro_enlace_no', t.socks[0].up.length === 2);
  t.gw.handle(ig({ op: 'c', from: OTRO, s: SID }), D); ok('P5_cierra', t.gw.sess.size === 0);
  t = await pide(); t.ble._macToNexoId.set('aaaaaaaaaa01', OTRO); ok('P5_es_puente', t.gw.isBridge('anon:aaaaaaaaaa01') && t.gw.isBridge(OTRO));

  // P6
  t = nuevo(true); t.sube(D); t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa' }), D);
  ok('P6_sin_pa', !!t.ult('a') && !t.yo().length, t.yo());

  // P7
  t = await presta(); t.gw.handle(ig({ op: 'f', from: 'nxaaaaaaaa', pa: 1, s: SID, b: 1, d: JSON.stringify(['REQ', 'bf1', { ids: ['ab'.repeat(32)] }]) }), D);
  ok('P7_sin_wifi_directo', !t.s.wd && t.s.bulk.size === 0);

  // P8
  t = nuevo(true); t.sube(D, AMIGO); t.gw.handle(ig({ op: 'q', from: AMIGO }), D); t.gw.handle(ig({ op: 'o', from: AMIGO, s: SID, u: R, wd: 1 }), D); await sleep(10);
  t.gw.handle(ig({ op: 'f', from: AMIGO, s: SID, b: 1, d: JSON.stringify(['REQ', 'bf1', { ids: ['ab'.repeat(32)] }]) }), D);
  const s8 = Array.from(t.gw.sess.values())[0];
  ok('P8_contacto', t.ult('a').p.from === YO && !t.ult('a').p.pa && t.ult('k').p.from === YO && s8.wd && s8.bulk.size === 1); s8.bulk.forEach((e) => clearTimeout(e.timer));

  // P9
  t = await presta(); t.cae(D); t.sube(D); t.gw.onLinkQueueLost({ mac: D, n: 3 }); await sleep(5); ok('P9_presta', !t.yo().length && t.gw.sess.size === 0, t.yo());
  t = await pide(); t.cae(D); t.sube(D); t.gw.onLinkQueueLost({ mac: D, n: 3 }); await sleep(5); ok('P9_pide', !t.yo().length && t.vs._closed, t.yo());

  // P10
  t = nuevo(true); t.sube(D); t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa', pa: 1 }), D); const n = t.sale.length;
  t.net.relays.get(R).open = false; t.gw.handle(ig({ op: 'o', from: 'nxaaaaaaaa', pa: 1, s: SID, u: R }), D);
  t.cae(D); t.sube(D); t.net.relays.get(R).open = true; t.gw._srvReleaseHeld('prueba'); await sleep(10);
  ok('P10_no_contesta', t.sale.length === n && t.gw.sess.size === 0, t.yo());

  // P11
  t = await presta(); t.ble._macToNexoId.set('aaaaaaaaaa01', AMIGO); t.rel._pasoEs(D, AMIGO); t.gw.handle(ig({ op: 'f', from: AMIGO, s: SID, d: texto() }), D); await sleep(5);
  t.socks[0].onmessage({ data: '["EOSE","s"]' }); await sleep(5);
  ok('P11_presta_sigue', t.gw.sess.size === 1 && t.socks[0].up.length === 1 && !!t.ult('e') && t.ult('e').p.from === YO);
  t = await pide(); t.ble._macToNexoId.set('aaaaaaaaaa01', AMIGO); t.rel._pasoEs(D, AMIGO); await sleep(120);
  ok('P11_pide_rehace', !t.gw.bridges.size && !!t.ult('c') && t.ult('q').p.from === YO && !t.ult('q').p.pa);
  // P12
  t = nuevo(true); t.sube(D); t.gw.handle(ig({ op: 'q', from: AMIGO }), D); await sleep(5); ok('P12_espera', !t.sale.length, t.sale.map((x) => x.s));
  t.ble._macToNexoId.set('aaaaaaaaaa01', AMIGO); t.rel._pasoEs(D, AMIGO); await sleep(5); ok('P12_contesta', !!t.ult('a') && t.ult('a').p.from === YO && t.ult('a').p.u.length === 1);
  t = nuevo(true); t.sube(D); t.gw.handle(ig({ op: 'q', from: AMIGO }), D); t.ble._macToNexoId.set('aaaaaaaaaa01', OTRO); t.rel._pasoEs(D, OTRO); await sleep(5); ok('P12_impostor_calla', !t.yo().length, t.yo());
  // P13
  t = nuevo(true); t.agrega = true; t.sube(D, OTRO); t.gw.handle(ig({ op: 'q', from: OTRO }), D); t.gw.handle(ig({ op: 'o', from: OTRO, s: SID, u: R, wd: 1 }), D); await sleep(10); t.agrega = false;
  t.gw.handle(ig({ op: 'f', from: OTRO, s: SID, d: texto() }), D); ok('P13_agregar', !t.yo().length && t.socks[0].up.length === 1 && !Array.from(t.gw.sess.values())[0].wd, t.yo());
  t = nuevo(false); t.sube(D); t.rel.pasoMarca(D); t.rel.pasoAbre(D); t.ble._macToNexoId.set('aaaaaaaaaa01', OTRO); t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); await sleep(5);
  ok('P13_presentado', !!t.ult('q') && !t.yo().length, t.yo());
  // P14
  t = await pide(); t.gw.bridges.set(AMIGO, { nx: AMIGO, dev: E, key: 'gw:' + AMIGO, files: true });
  ok('P14_trozos', !t.gw.blobRelayOk({ gw: Array.from(t.gw.bridges.keys())[0] }) && t.gw.blobRelayOk({ gw: AMIGO }));
  // P15
  t = nuevo(false); t.sube(D, OTRO); t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); await sleep(5); t.gw.handle(ig({ op: 'a', from: OTRO, u: [] }), D); t.cae(D); t.ble._deviceStates.clear();
  let llama = 0; Object.assign(t.rel, { nearby: new Map([[OTRO, { deviceId: D, ts: Date.now(), rssi: -50 }]]), _connect: () => { llama++; return true; } });
  t.gw._seekStrangers(t.gw._neighbors(), Date.now(), true); ok('P15_no_insiste', llama === 0);
  // P16
  t = nuevo(true); t.sube(D, OTRO); t.rel.transient.set(OTRO, { deviceId: D }); t.gw.handle(ig({ op: 'q', from: OTRO }), D); t.gw.handle(ig({ op: 'o', from: OTRO, s: SID, u: R }), D); await sleep(5);
  const hueco = Array.from(t.rel.transient.keys()).join(); t.cae(D); ok('P16_hueco', hueco === 'anon:aaaaaaaaaa01' && !t.rel.transient.size, hueco);

  // P18
  t = nuevo(false); t.sube(D); if (t.rel.pasoDice) t.rel.pasoDice(D, AMIGO); t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); await sleep(5);
  const mio = JSON.stringify({ v: 1, type: 'gm', from: YO, to: AMIGO });
  ok('P18_contacto_sin_probar', !t.rel.esPaso(D) && !t.sale.length, t.sale.map((x) => x.s));
  t.cae(D); t.sube(D); t.gw.tick(); await sleep(5); ok('P18_enlace_nuevo', !!t.rel.esPaso(D) && t.rel.pasoSale(D, mio) === null); // lo dicho no pasa al enlace siguiente
  t = nuevo(false); t.sube(D); if (t.rel.pasoDice) t.rel.pasoDice(D, OTRO); t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); await sleep(5); ok('P18_desconocido_si', !!t.rel.esPaso(D) && !t.yo().length, t.yo());
  // P19
  const nq = (para) => JSON.stringify({ v: 1, type: 'nq', k: 'gone', from: YO, to: para });
  const dice = (x) => x.rel.pasoDice && x.rel.pasoDice(D, OTRO);
  t = nuevo(false); t.sube(D); t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); await sleep(5); const m19 = !!t.rel.esPaso(D);
  ok('P19_sin_saber_no', m19 && t.rel.pasoSale(D, nq(OTRO)) === null); dice(t);
  ok('P19_a_otro_no', t.rel.pasoSale(D, nq('nxajenoaj0')) === null && !!t.rel.esPaso(D)); ok('P19_sale', t.rel.pasoSale(D, nq(OTRO)) === nq(OTRO));
  ok('P19_lo_demas_no', t.rel.pasoSale(D, JSON.stringify({ v: 1, type: 'gm', from: YO, to: OTRO })) === null && !!t.rel.esPaso(D));
  // quien dice ser mi contacto me pregunta de paso: se le contesta con otro nombre y lo mío para él sigue saliendo
  t = nuevo(true); t.sube(D); if (t.rel.pasoDice) t.rel.pasoDice(D, AMIGO); t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa', pa: 1 }), D); await sleep(5);
  ok('P18_pregunta', !!t.ult('a') && !t.yo().length && !t.rel.esPaso(D), t.yo()); t.gw.handle(ig({ op: 'o', from: 'nxaaaaaaaa', pa: 1, s: SID, u: R }), D); await sleep(10);
  ok('P18_prestando_de_paso', !!t.rel.esPaso(D) && t.rel.pasoSale(D, mio) === null && !t.yo().length, t.yo());
  t = await pide(); dice(t); ok('P19_prestando_no', t.rel.pasoSale(D, nq(OTRO)) === null && !!t.rel.esPaso(D));
  t = await presta(); dice(t); ok('P19_presto_no', t.rel.pasoSale(D, nq(OTRO)) === null && !!t.rel.esPaso(D));

  // P20
  const kx = JSON.stringify({ v: 1, type: 'kx', from: YO, pk: 'x' });
  t = nuevo(true); t.sube(D); t.rel.pasoDice(D, AMIGO); t.agrega = true; t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa', pa: 1 }), D); t.gw.handle(ig({ op: 'o', from: 'nxaaaaaaaa', pa: 1, s: SID, u: R }), D); await sleep(10); t.agrega = false;
  ok('P20_agregar_cerrado', t.gw.sess.size === 1 && t.rel.pasoSale(D, kx) === null); t.gw._pasoRepasa(); ok('P20_se_marca', !!t.rel.esPaso(D));
  t = await pide(); t.sube(E); t.rel.pasoDice(E, AMIGO); ok('P20_otro_enlace', t.rel.pasoSale(E, kx) === null);
  t.ble._macToNexoId.set('aaaaaaaaaa02', AMIGO); ok('P20_probado_si', t.rel.pasoSale(E, kx) === kx);
  t = nuevo(false); t.sube(E); t.rel.pasoDice(E, AMIGO); ok('P20_sin_puente_si', t.rel.pasoSale(E, kx) === kx);
  // P21
  t = nuevo(false); t.sube(D); t.rel.pasoDice(D, AMIGO); t.rel._dice.get('aaaaaaaaaa01').at = Date.now() - 27000; t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); await sleep(5);
  ok('P21_se_le_pide', !!t.ult('q') && !t.yo().length && !t.rel.esPaso(D), t.yo());
  // P22
  t = nuevo(false); t.rel.pasoDice(D, AMIGO); t.rel._pasoLimpia(); t.sube(D); t.rel._pasoLimpia(); ok('P22_antes_de_listo', t.rel._diceSer(D) === AMIGO); t.cae(D); ok('P22_corte', !t.rel._diceSer(D));

  // P23 a P25: con el nativo apuntando lo que se gasta
  const pide2 = []; const capAntes = window.Capacitor;
  window.Capacitor = { Plugins: { NexoBLE: { gwRecip: (o) => { pide2.push(o); return Promise.resolve({}); } } } };
  const pesa = (n) => JSON.stringify(['EVENT', netMakeEvent(sk, 1059, [['p', 'ab'.repeat(32)]], 'x'.repeat(n))]);
  const gasto = () => pide2.filter((o) => ['tope', 'archivoBolsa', 'archivoDatos'].includes(o.op) && o.bytes > 0);
  const prestaA = async (quien) => {
    const x = nuevo(true); x.sube(D, quien); const de = quien === AMIGO ? { from: AMIGO } : { from: 'nxaaaaaaaa', pa: 1 };
    x.gw.handle(ig(Object.assign({ op: 'o', s: SID, u: R }, de)), D); await sleep(10); pide2.length = 0;
    return Object.assign(x, { s: Array.from(x.gw.sess.values())[0], f: (d, nx, dev) => x.gw.handle(ig(Object.assign({ op: 'f', s: SID, d }, de, nx ? { from: nx } : {})), dev || D) });
  };
  const noes = (x) => x.sale.filter((y) => y.p.op === 'e' && /"OK",.*false/.test(y.p.d)).length;
  t = await prestaA(AMIGO); t.gw.daily.set(AMIGO, { day: new Date().toISOString().substring(0, 10), n: 1500 }); t.f(pesa(30000));
  ok('P23_negado', noes(t) === 1 && !t.socks[0].up.length); ok('P23_no_gasta', !gasto().length && !t.gw.pre._cta.bolsa && !t.gw.totals.get('blob'), gasto());
  t.gw.daily.clear(); t.f(pesa(30000)); ok('P23_luego_pasa_y_gasta', t.socks[0].up.length === 1 && gasto().length === 2, gasto());
  t = await prestaA(AMIGO); t.gw.pre._de(AMIGO).n = 10 * 1024 * 1024; t.f(pesa(8000));
  ok('P23_texto_negado', noes(t) === 1 && !t.socks[0].up.length); ok('P23_texto_no_gasta', !gasto().length, gasto());
  t = await prestaA(AMIGO); t.gw.blobBytes.set(AMIGO, { h0: Date.now(), h: 0, day: new Date().toISOString().substring(0, 10), d: 1e9 }); t.f(pesa(8000));
  ok('P23_sin_sitio_no_gasta_textos', noes(t) === 1 && !t.gw.pre._de(AMIGO).n, t.gw.pre._de(AMIGO).n);
  // P24
  t = await prestaA(AMIGO); t.f(pesa(30000), OTRO);
  ok('P24_paga_quien_abrio', t.socks[0].up.length === 1 && gasto().some((o) => o.op === 'tope' && o.id === AMIGO) && !gasto().some((o) => o.id === OTRO), gasto());
  t = await prestaA(AMIGO); const antesA = t.sale.length; t.gw.blobBytes.set(OTRO, { h0: Date.now(), h: 0, day: new Date().toISOString().substring(0, 10), d: 1e9 }); t.f(pesa(30000), OTRO);
  ok('P24_si_se_niega_se_avisa', !noes(t) || t.sale.slice(antesA).some((y) => y.p.op === 'a' && y.p.f === 0));
  t = await prestaA(AMIGO); const antesB = t.sale.length; t.gw.blobBytes.set(AMIGO, { h0: Date.now(), h: 0, day: new Date().toISOString().substring(0, 10), d: 1e9 }); t.f(pesa(30000), OTRO);
  const avisado = () => t.sale.slice(antesB).some((y) => y.p.op === 'a' && y.p.f === 0); for (let i = 0; i < 400 && !avisado(); i++) await sleep(5); // va en la fila, detrás del «no»
  ok('P24_sin_sitio_se_niega_y_se_avisa', noes(t) === 1 && avisado());
  // la sesión la abrió de paso y a mitad resultó ser un contacto: lo que baja también lo paga él
  t = await prestaA(OTRO); t.rel._isContact = (n) => n === OTRO; t.f(pesa(30000)); pide2.length = 0; t.socks[0].onmessage({ data: pesa(30000) });
  ok('P24_lo_que_baja', gasto().some((o) => o.op === 'tope' && o.id === OTRO), gasto());
  // P25
  t = await prestaA(OTRO); t.f(pesa(30000)); ok('P25_se_apunta_a_su_id_si_se_sabe', gasto().some((o) => o.op === 'tope' && o.id === OTRO), gasto());
  t = nuevo(true); t.rel._nativeOwner = () => AMIGO; t.sube(D); ok('P25_dueno_segun_el_nativo', t.gw._linkKey(D) === AMIGO, t.gw._linkKey(D));
  t = await prestaA(OTRO); t.f(pesa(30000)); ok('P25_desconocido_por_direccion', gasto().some((o) => o.op === 'tope' && o.enlace === 'mac:aaaaaaaaaa01'), gasto());
  t = await prestaA(AMIGO); t.f(pesa(30000)); ok('P25_contacto_por_su_id', gasto().some((o) => o.op === 'tope' && o.enlace === AMIGO), gasto());
  window.Capacitor = capAntes;
  // P26
  t = nuevo(false); t.sube(D, AMIGO); t.sube(E, OTRO); t.gw._realOffSince = Date.now() - 60000; t.gw.tick(); t.gw.handle(ig({ op: 'a', from: AMIGO, u: [R], f: 1 }), D); await sleep(5);
  const pte = t.gw.bridges.get(AMIGO); ok('P26_puente', !!pte && pte.files === true);
  if (pte) {
    t.rel._isContact = (n) => n === AMIGO || n === OTRO; const R2 = 'wss://otro.example', of = () => t.gw.offers.get(AMIGO);
    t.gw.handle(ig({ op: 'a', from: AMIGO, u: [R2], f: 0 }), E); ok('P26_por_otro_enlace_no', pte.files === true); ok('P26_ni_sus_reles', of().urls[0] === R && of().dev === D, of());
    t.gw.handle(ig({ op: 'a', from: AMIGO, u: [R], f: 0 }), D); ok('P26_por_el_suyo_si', pte.files === false);
  }

  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('GWPASO ' + JSON.stringify(r));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
