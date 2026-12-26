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
//  F-192, quien presta reconoce al mismo teléfono por su marca (gemelo: GwServeTest):
//  P27 diez reconexiones del mismo desconocido son una sola cuenta de 50 KB, y otro teléfono tiene la suya;  P28 los que no dan marca (versión
//      anterior) comparten una;  P29 un contacto, como siempre: ni se le dice ni se le mira;  P30 los topes de archivos van por la marca;
//  P31 un salto (Jump) suyo paga de la misma cuenta;  P32 la marca que recibió el puente sin la app vale aquí;  P33 lo de ayer no vale hoy;
//  P34 a quien preguntó cuando aquí no había internet, al volver se le ofrece también con lo de la marca.
//  F-192, quien pide:
//  P35 da su marca antes de abrir la sesión, y a un contacto no le manda nada nuevo;  P36 si no hay marca (versión anterior del otro, teléfono sin
//      ella, o falla), todo como antes;  P37 entre las ofertas que esperan, primero la de quien menos ha dado hoy;  P38 quien ya dio sus 50 KB, solo
//      si no hay otro, también al reabrir la app, y con algo que mandar se busca a otro;  P39 a medianoche, con el puente en uso, la marca se renueva
//      antes de que salga el siguiente texto, y si el otro no contesta sale igual;  P40 con un contacto o una versión anterior no se renueva nada.
//  P41 a P43, los dos lados de verdad, uno contra otro, y uno de los dos con una versión anterior (NEXO_VIEJA=<dir_build> usa una de verdad; sin él,
//      a la de ahora se le quita lo nuevo): P41 los dos nuevos, reconectar no da otros 50 KB;  P42 con una versión anterior en cualquiera de los lados
//      se presta como antes;  P43 entre contactos, con cualquier mezcla, por la radio va lo mismo que entre dos versiones anteriores.
//  Lectura en frío del 26-12: P44 si el saludo de hoy lo atendió el puente sin la app con la sesión abierta aquí, vale aquí también;  P45 en un enlace,
//      una sola marca al día;  P46 con todos los sitios ocupados por quien ya dio lo suyo, se suelta a uno para preguntar a otro;  P47 un contacto va
//      siempre antes que un desconocido;  P48 lejos de la medianoche no se contesta a la marca de otro día.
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
  const nuevo = (conNet, Link) => {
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
    const gw = net.gw = new (Link || GwLink)(net); ble.net = net;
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

  // P27 a P33
  const G = require('./gwmarca_gemelo'), V = require('../vectores/gw_marca.json'); const { SALTO_GW } = await importSrc('ui/ble_relay_gw.js');
  const vk = G.semilla(V.pide), vt = G.marcaT(G.semilla(V.presta), V.dia); ok('P27_vector', vt.toString('hex') === V.t && G.marca(vk, vt, V.dia).toString('hex') === V.marca);
  const espera = async (f) => { for (let i = 0; i < 400 && !f(); i++) await sleep(5); return f(); };
  // El nativo de quien presta: su marca y la cuenta de cada quien, que duran más que un enlace
  const nativo = () => { const n = { androidId: V.presta, dia: V.dia, gente: {}, ops: [] }; n.gwRecip = (o) => { n.ops.push(o); if (/^marca/.test(o.op)) return Promise.resolve(G.marcaOp(n, o)); if (o.op === 'sube') return Promise.resolve({ sube: n.gente[o.id] = (n.gente[o.id] || 0) + (o.bytes || 0) }); return Promise.resolve({}); }; window.Capacitor = { Plugins: { NexoBLE: n } }; return n; };
  // Un desconocido por un enlace nuevo: 'q' con su llave, 'm' con la marca, 'o' y k sobres de unos 10 KB. id null = versión anterior. Cuántos salen
  const conecta = async (x, dev, id, n) => {
    const s = new G.Saludos(), de = { from: 'nxaaaaaaaa', pa: 1 }, desde = x.sale.length, a = () => x.sale.slice(desde).find((y) => y.p.op === 'a' && y.dev === dev);
    x.sube(dev); x.gw.handle(ig(Object.assign({ op: 'q' }, de, id ? { e: s.pregunta('x') } : {})), dev); await espera(a); const of = a().p;
    const y = of.t && s.responde(G.semilla(id), 'x', of.e, of.t, n.dia); if (y) x.gw.handle(ig(Object.assign({ op: 'm', d: y.d }, de)), dev);
    x.gw.handle(ig(Object.assign({ op: 'o', s: SID, u: R }, de)), dev); await espera(() => Array.from(x.gw.sess.values()).some((z) => z.dev === dev && z.open)); await sleep(5);
    return { of, sk: x.socks[x.socks.length - 1], f: async (k, d) => { for (let i = 0; i < k; i++) { x.gw.handle(ig(Object.assign({ op: 'f', s: SID, d: d || pesa(10000) }, de)), dev); await sleep(0); } } };
  };
  const corta = (x, dev, n) => { x.cae(dev); x.ble._deviceStates.delete(dev); x.gw._pasoRepasa(); if (n.saludos) n.saludos.olvida(dev); };
  const dir = (i) => 'AA:BB:CC:00:00:' + String(i).padStart(2, '0'), UNO = V.pide, DOS = '1111222233334444';
  let nat = nativo(), salen = 0, c; t = nuevo(true);
  for (let i = 0; i < 10; i++) { c = await conecta(t, dir(i), UNO, nat); await c.f(2); salen += c.sk.up.length; corta(t, dir(i), nat); }
  ok('P27_diez_una_cuenta', salen >= 5 && salen <= 6, salen); c = await conecta(t, dir(11), DOS, nat); await c.f(9); ok('P27_otro_la_suya', c.sk.up.length >= 5 && c.sk.up.length <= 6, c.sk.up.length);
  t = nuevo(true); c = await conecta(t, dir(12), UNO, nat); await c.f(1); ok('P27_app_reabierta', !c.sk.up.length, c.sk.up.length);
  nat = nativo(); t = nuevo(true); c = await conecta(t, dir(1), null, nat); await c.f(3); salen = c.sk.up.length; ok('P28_sin_e_ni_t', !('e' in c.of) && !('t' in c.of), c.of); corta(t, dir(1), nat);
  c = await conecta(t, dir(2), null, nat); await c.f(9); ok('P28_una_entre_todos', salen === 3 && salen + c.sk.up.length <= 6 && c.sk.up.length >= 2, [salen, c.sk.up.length]);
  corta(t, dir(2), nat); c = await conecta(t, dir(3), UNO, nat); await c.f(9); ok('P28_con_marca_no_paga', c.sk.up.length >= 5, c.sk.up.length);
  // P29: los de antes ya la gastaron toda, y el contacto de versión anterior sigue con la suya
  t.sube(E, AMIGO); t.gw.handle(ig({ op: 'q', from: AMIGO, e: new G.Saludos().pregunta('x') }), E); await sleep(5); ok('P29_no_se_le_dice', !!t.ult('a') && !t.ult('a').p.t && !t.ult('a').p.e);
  t.gw.handle(ig({ op: 'o', from: AMIGO, s: SID, u: R }), E); await espera(() => Array.from(t.gw.sess.values()).some((z) => z.from === AMIGO && z.open)); const skA = t.socks[t.socks.length - 1];
  for (let i = 0; i < 9; i++) t.gw.handle(ig({ op: 'f', from: AMIGO, s: SID, d: pesa(10000) }), E); await sleep(5); ok('P29_como_siempre', skA.up.length >= 5 && skA.up.length <= 6 && nat.gente[AMIGO] > 50000, [skA.up.length, nat.gente[AMIGO]]);
  // P30
  nat = nativo(); t = nuevo(true); for (const i of [1, 2]) { c = await conecta(t, dir(i), UNO, nat); await c.f(1, pesa(30000)); corta(t, dir(i), nat); }
  const enl = new Set(nat.ops.filter((o) => o.op === 'tope' && o.bytes > 0).map((o) => o.enlace)); ok('P30_una_casilla', enl.size === 1 && /^m\|[0-9a-f]{32}$/.test(Array.from(enl)[0]), Array.from(enl));
  // P31
  t = nuevo(true); nat = nativo(); c = await conecta(t, dir(1), UNO, nat); const rl = Object.assign({}, SALTO_GW, { ble: t.ble }), salta = () => rl._saltoPaga({ id: 'x', kind: 'msg', prev: dir(1), size: 10000 }, { deviceId: 'net:1' });
  await c.f(3); let sal = 0; for (let i = 0; i < 9; i++) if (salta()) sal++; ok('P31_salto', sal >= 2 && sal <= 3, sal);
  // P32: el saludo lo llevó el puente sin la app y la sesión se abre aquí
  t = nuevo(true); nat = nativo(); const sp = new G.Saludos(), kq = G.semilla(V.presta); nat.saludos = new G.Saludos(); const o32 = nat.saludos.ofrece(kq, dir(5), sp.pregunta('x'), V.dia); nat.saludos.recibe(dir(5), sp.responde(vk, 'x', o32.e, o32.t, V.dia).d, V.dia);
  c = await conecta(t, dir(5), null, nat); await c.f(2); ok('P32_la_del_nativo', Object.keys(nat.gente).some((k) => k === 'm|' + V.marca && nat.gente[k] > 20000), nat.gente);
  // P33
  const hoyDe = Date.prototype.toDateString; Date.prototype.toDateString = () => 'otro día'; nat.dia++; await c.f(1); Date.prototype.toDateString = hoyDe; ok('P33_ayer_no_vale', nat.gente.sin > 10000, nat.gente);
  // P34
  nat = nativo(); t = nuevo(false); t.sube(D); t.gw.handle(ig({ op: 'q', from: 'nxaaaaaaaa', pa: 1, e: new G.Saludos().pregunta('x') }), D); await espera(() => t.ult('a')); ok('P34_sin_internet_nada', !t.ult('a').p.u.length && !t.ult('a').p.t);
  t.net.relays.set(R, { open: true }); t.gw._offerAskers(Date.now()); await espera(() => t.ult('a').p.u.length); ok('P34_ofrece_luego_con_marca', !!t.ult('a').p.u.length && !!t.ult('a').p.t, t.ult('a').p);
  // P35 a P40, quien pide. prest = el teléfono del otro lado de ese enlace, que contesta como GwServe; viejo = versión anterior
  const memo = new Map(), lsAntes = global.localStorage; global.localStorage = { getItem: (k) => (memo.has(k) ? memo.get(k) : null), setItem: (k, v) => { memo.set(k, String(v)); }, removeItem: (k) => { memo.delete(k); } };
  const pidePor = (id) => { const n = { androidId: id, dia: V.dia }; n.gwRecip = (o) => Promise.resolve(/^marca/.test(o.op) ? G.marcaOp(n, o) : {}); window.Capacitor = { Plugins: { NexoBLE: n } }; return n; };
  const ops = (x, dev, op) => x.sale.filter((y) => y.dev === dev && y.p.op === op).map((y) => y.p);
  const prest = (x, dev, id, viejo) => {
    const p = { S: new G.Saludos(), dia: V.dia, ofrece(mas) { const q = ops(x, dev, 'q').pop() || {}; x.gw.handle(ig(Object.assign({ op: 'a', from: 'nxbbbbbbbb', pa: 1, u: [R], h: Math.floor(Date.now() / 60000) }, viejo || !q.e ? {} : p.S.ofrece(G.semilla(id), 'x', q.e, p.dia), mas)), dev); },
      async abre() { await espera(() => ops(x, dev, 'o').length); const o = ops(x, dev, 'o').pop(); if (o) x.gw.handle(ig({ op: 'k', from: 'nxbbbbbbbb', pa: 1, s: o.s, ok: 1 }), dev); return p.vs = o && x.gw.socks.get(o.s); },
      marca() { const m = ops(x, dev, 'm').pop(); return !!m && p.S.recibe('x', m.d, p.dia) && p.S.de('x', p.dia); }, toca: (yo) => G.marca(G.semilla(yo), G.marcaT(G.semilla(id), p.dia), p.dia).toString('hex') };
    x.sube(dev); return p;
  };
  const busca = async (x, devs) => { x.gw._realOffSince = Date.now() - 60000; x.gw.tick(); await espera(() => devs.every((d) => ops(x, d, 'q').length)); };
  const usa = (x, dev) => Array.from(x.gw.bridges.values()).some((b) => b.dev === dev), enOrden = (x, dev) => x.sale.filter((y) => y.dev === dev).map((y) => y.p.op).join('');
  // P35
  pidePor(UNO); t = nuevo(false); t.sube(E, AMIGO); let p1 = prest(t, D, DOS); await busca(t, [D, E]); ok('P35_e', !!ops(t, D, 'q')[0].e && !ops(t, E, 'q')[0].e, t.sale.map((y) => y.p));
  p1.ofrece(); await p1.abre(); ok('P35_m_antes', /mo/.test(enOrden(t, D)), enOrden(t, D)); ok('P35_su_marca', p1.marca() === p1.toca(UNO)); ok('P35_calla', !t.sale.some((y) => y.dev === D && y.s.includes(YO)));
  t.gw.handle(ig({ op: 'a', from: AMIGO, u: [R], e: ops(t, D, 'q')[0].e, t: 'x' }), E); await espera(() => ops(t, E, 'o').length); ok('P35_contacto_sin_m', !!ops(t, E, 'o').length && !ops(t, E, 'm').length, enOrden(t, E));
  // P36
  t = nuevo(false); p1 = prest(t, D, DOS, true); await busca(t, [D]); p1.ofrece(); await p1.abre(); ok('P36_otro_viejo', enOrden(t, D) === 'qo', enOrden(t, D));
  pidePor(''); t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece(); await p1.abre(); ok('P36_sin_marca', enOrden(t, D) === 'qo' && !('e' in ops(t, D, 'q')[0]), enOrden(t, D));
  pidePor(UNO); t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece({ t: 'AAAA' }); await p1.abre(); ok('P36_t_mala', enOrden(t, D) === 'qo', enOrden(t, D));
  window.Capacitor = { Plugins: { NexoBLE: { gwRecip: () => Promise.reject(new Error('no')) } } }; t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece(); await p1.abre(); ok('P36_nativo_falla', enOrden(t, D) === 'qo', enOrden(t, D));
  // P37: el cuarto ya dio algo hoy y ofreció antes que el quinto
  const quien = (i) => 'abcd00000000000' + i; let ps, vs;
  memo.clear(); pidePor(UNO); t = nuevo(false); p1 = prest(t, dir(4), quien(4)); await busca(t, [dir(4)]); p1.ofrece(); vs = await p1.abre(); vs.send(pesa(9000)); await sleep(5);
  t = nuevo(false); ps = [1, 2, 3, 4, 5].map((i) => prest(t, dir(i), quien(i))); await busca(t, [1, 2, 3, 4, 5].map(dir)); for (const p of ps) { p.ofrece(); await sleep(10); }
  ok('P37_tres', t.gw.bridges.size === 3 && !usa(t, dir(4)) && !usa(t, dir(5)), t.gw.bridges.size); t.cae(dir(1)); t.ble._deviceStates.delete(dir(1)); t.gw._pasoRepasa(); await espera(() => t.gw.bridges.size === 3);
  ok('P37_el_que_menos', usa(t, dir(5)) && !usa(t, dir(4)), Array.from(t.gw.bridges.values()).map((b) => b.dev));
  // P38
  memo.clear(); t = nuevo(false); p1 = prest(t, D, quien(1)); await busca(t, [D]); p1.ofrece(); vs = await p1.abre(); for (let i = 0; i < 6; i++) vs.send(pesa(9000));
  t = nuevo(false); p1 = prest(t, D, quien(1)); await busca(t, [D]); p1.ofrece(); await p1.abre(); ok('P38_solo_el', usa(t, D));
  const busco = []; Object.assign(t.rel, { needAt: Date.now(), anon: new Map([['z', { deviceId: 'zz', ts: Date.now(), rssi: -50 }]]), _passOk: () => true, _connect: () => false, _connectAnon: (d) => { busco.push(d); return true; } });
  t.gw._seekAt = 0; t.gw.tick(); ok('P38_busca_a_otro', busco.length === 1, busco);
  const p2 = prest(t, E, quien(2)); t.gw.tick(); await espera(() => ops(t, E, 'q').length); p2.ofrece(); await p2.abre(); t.gw.tick(); ok('P38_deja_al_que_ya_dio', usa(t, E) && !usa(t, D), Array.from(t.gw.bridges.values()).map((b) => b.dev));
  ok('P38_sin_nombres', !Array.from(memo.values()).join().includes(YO));
  // P39
  const dNow = Date.now; let corre = 0; const manana = () => { Date.prototype.toDateString = () => 'otro día'; }, vuelve = () => { Date.prototype.toDateString = hoyDe; Date.now = dNow; corre = 0; };
  let nc = pidePor(UNO); t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece(); vs = await p1.abre(); ok('P39_ayer', p1.marca() === p1.toca(UNO));
  manana(); nc.dia++; p1.dia++; t.sale.length = 0; vs.send(texto()); await espera(() => ops(t, D, 'q').length); await sleep(20); ok('P39_pregunta_y_espera', enOrden(t, D) === 'q', enOrden(t, D));
  p1.ofrece(); await espera(() => ops(t, D, 'f').length); ok('P39_m_y_luego_el_texto', enOrden(t, D) === 'qmf', enOrden(t, D)); ok('P39_la_de_hoy', p1.marca() === p1.toca(UNO)); ok('P39_misma_sesion', !vs._closed && t.gw.bridges.size === 1);
  t.sale.length = 0; vs.send(texto()); t.gw.tick(); await sleep(20); ok('P39_ya_no_mas', enOrden(t, D) === 'f', enOrden(t, D)); vuelve();
  // … con el reloj de quien presta atrasado: su marca de ayer aún vale allí; y se le vuelve a preguntar
  Date.now = () => dNow() + corre; nc = pidePor(UNO); t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece(); vs = await p1.abre(); manana(); nc.otro = nc.dia++; t.sale.length = 0;
  t.gw.tick(); await espera(() => ops(t, D, 'q').length); vs.send(texto()); p1.ofrece(); await espera(() => ops(t, D, 'f').length); ok('P39_atrasado', /^qm?f$/.test(enOrden(t, D)), enOrden(t, D));
  corre = 15000; p1.dia++; t.gw.tick(); await espera(() => ops(t, D, 'q').length === 2); p1.ofrece(); await espera(() => p1.marca()); ok('P39_atrasado_luego', p1.marca() === p1.toca(UNO)); vuelve();
  // … y si no contesta, el texto sale igual
  nc = pidePor(UNO); t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece(); vs = await p1.abre(); manana(); nc.dia++; t.sale.length = 0; vs.send(texto()); for (let i = 0; i < 6 && !ops(t, D, 'f').length; i++) await espera(() => ops(t, D, 'f').length);
  ok('P39_no_contesta_sale', enOrden(t, D) === 'qf', enOrden(t, D)); vuelve();
  // P40
  t = nuevo(false); p1 = prest(t, D, DOS, true); await busca(t, [D]); p1.ofrece(); vs = await p1.abre(); manana(); t.sale.length = 0; t.gw.tick(); vs.send(texto()); await sleep(20); ok('P40_version_anterior', enOrden(t, D) === 'f', enOrden(t, D)); vuelve();
  t = nuevo(false); t.sube(E, AMIGO); await busca(t, [E]); t.gw.handle(ig({ op: 'a', from: AMIGO, u: [R] }), E); await espera(() => ops(t, E, 'o').length); t.gw.handle(ig({ op: 'k', from: AMIGO, s: ops(t, E, 'o')[0].s, ok: 1 }), E); vs = Array.from(t.gw.socks.values())[0];
  manana(); t.sale.length = 0; t.gw.tick(); vs.send(texto()); await sleep(20); ok('P40_contacto', enOrden(t, E) === 'f', enOrden(t, E)); vuelve();

  // P41 a P43
  const VIEJA = process.env.NEXO_VIEJA, GwVieja = VIEJA ? (await import(require('url').pathToFileURL(require('path').join(require('path').resolve(VIEJA), 'src/net/gw_link.js')).href)).GwLink : null;
  // pide por D y presta por E; vP y vQ = quien pide y quien presta llevan una versión anterior. Una vieja ni manda ni entiende e, t y m
  const par = (vP, vQ, amigos) => {
    const A = nuevo(false, vP ? GwVieja : null), B = nuevo(true, vQ ? GwVieja : null), aire = [], ops2 = { pide: { androidId: UNO, dia: V.dia }, presta: nativo() };
    B.rel.me = B.net.me = () => OTRO; if (amigos) { A.rel._isContact = (n) => n === OTRO; B.rel._isContact = (n) => n === YO; }
    window.Capacitor = { Plugins: { NexoBLE: { gwRecip: (o) => (o.enlace === D ? Promise.resolve(G.marcaOp(ops2.pide, o)) : ops2.presta.gwRecip(o)) } } };
    const pasa = (de, a, dev, viejo) => (x, str) => { let q = JSON.parse(str); if (viejo) { if (q.op === 'm') return Promise.resolve(); if (q.op === 'q' || q.op === 'a') { delete q.e; delete q.t; } } aire.push(q); setTimeout(() => a.gw.handle(q, dev), 0); return Promise.resolve(); };
    A.ble._sendMessageNative = pasa(A, B, E, vP || vQ); B.ble._sendMessageNative = pasa(B, A, D, vP || vQ);
    return { A, B, aire, gente: ops2.presta.gente,
      async une() { A.sube(D, amigos ? OTRO : ''); B.sube(E, amigos ? YO : ''); A.gw._realOffSince = Date.now() - 60000; A.gw.asked.clear(); A.gw.unanswered.clear(); A.gw.tick(); await espera(() => Array.from(A.gw.socks.values()).some((v) => v._opened)); return Array.from(A.gw.socks.values()).find((v) => v._opened); },
      corta() { for (const [x, d] of [[A, D], [B, E]]) { x.cae(d); x.ble._deviceStates.delete(d); x.gw._pasoRepasa(); } for (const o of [ops2.pide, ops2.presta]) if (o.saludos) o.saludos.olvida(o === ops2.pide ? D : E); },
      subio: () => B.socks.reduce((n, w) => n + w.up.length, 0) };
  };
  const manda = async (w, v, n) => { const antes = w.aire.filter((q) => q.op === 'f').length; for (let i = 0; i < n; i++) v.send(pesa(10000)); await espera(() => w.aire.filter((q) => q.op === 'f').length >= antes + n); await sleep(10); };
  let w = par(false, false), vv; for (let i = 0; i < 4; i++) { vv = await w.une(); if (vv) await manda(w, vv, 2); w.corta(); }
  ok('P41_una_cuenta', w.subio() >= 5 && w.subio() <= 6 && Object.keys(w.gente).filter((k) => w.gente[k] > 0).every((k) => /^m\|/.test(k)), [w.subio(), w.gente]);
  for (const [k, a, b] of [['pide', true, false], ['presta', false, true]]) {
    w = par(a, b); vv = await w.une(); ok('P42_abre_' + k, !!vv); if (!vv) continue; await manda(w, vv, 3);
    ok('P42_presta_' + k, w.subio() === 3, w.subio()); ok('P42_sin_nada_nuevo_' + k, !w.aire.some((q) => q.op === 'm' || q.t || (q.op === 'a' && q.e)), w.aire.map((q) => q.op).join('')); ok('P42_nadie_se_dice_' + k, !w.aire.some((q) => JSON.stringify(q).includes(YO) || JSON.stringify(q).includes(OTRO)));
  }
  const forma = async (a, b) => { const x = par(a, b, true), v = await x.une(); if (v) await manda(x, v, 7); return JSON.stringify([x.aire.map((q) => [q.op, q.from, Object.keys(q).sort().join()]), x.subio(), Object.keys(x.gente).sort()]); };
  const base = await forma(true, true); ok('P43_base', /"f"/.test(base), base.slice(0, 300)); for (const [k, a, b] of [['nuevas', false, false], ['pide_vieja', true, false], ['presta_vieja', false, true]]) { const f = await forma(a, b); ok('P43_' + k, f === base, [f, base].map((z) => z.slice(0, 400))); }

  // P44
  nat = nativo(); window.Capacitor = { Plugins: { NexoBLE: nat } }; t = nuevo(true); c = await conecta(t, dir(1), UNO, nat); await c.f(1); manana(); nat.dia++; nat.gente = {};
  const s44 = new G.Saludos(), o44 = nat.saludos.ofrece(G.semilla(V.presta), dir(1), s44.pregunta('x'), nat.dia); nat.saludos.recibe(dir(1), s44.responde(vk, 'x', o44.e, o44.t, nat.dia).d, nat.dia);
  t.gw._srvTick(Date.now()); await sleep(20); await c.f(3); ok('P44_la_del_nativo', !nat.gente.sin && Object.keys(nat.gente).some((k) => /^m\|/.test(k) && nat.gente[k] > 30000), nat.gente); vuelve();
  // P45: la segunda marca llega bien sellada, con otra semilla
  nat = nativo(); window.Capacitor = { Plugins: { NexoBLE: nat } }; t = nuevo(true); t.sube(D); const s45 = new G.Saludos(), de45 = { from: 'nxaaaaaaaa', pa: 1 }; t.gw.handle(ig(Object.assign({ op: 'q', e: s45.pregunta('x') }, de45)), D); await espera(() => t.ult('a')); const a45 = t.ult('a').p, vistas = [];
  for (const id of [UNO, DOS]) { t.gw.handle(ig(Object.assign({ op: 'm', d: s45.responde(G.semilla(id), 'x', a45.e, a45.t, V.dia).d }, de45)), D); await sleep(10); vistas.push(t.gw.pre.marca(t.gw, D)); } ok('P45_una_por_enlace', !!vistas[0] && vistas[0] === vistas[1], vistas);
  // P46
  memo.clear(); pidePor(UNO); t = nuevo(false); ps = [1, 2, 3].map((i) => prest(t, dir(i), quien(i))); await busca(t, [1, 2, 3].map(dir)); for (const p of ps) { p.ofrece(); vs = await p.abre(); for (let i = 0; i < 6; i++) vs.send(pesa(9000)); }
  ok('P46_llenos', t.gw.bridges.size === 3 && t.gw.ped.sinNadie(t.gw)); prest(t, dir(4), quien(4)); t.gw.tick(); await sleep(20); ok('P46_pregunta_al_cuarto', ops(t, dir(4), 'q').length === 1 && t.gw.bridges.size === 2, t.gw.bridges.size);
  // P47
  memo.clear(); t = nuevo(false); t.sube(E, AMIGO); p1 = prest(t, D, DOS); t.net.relays.set(R, { open: true }); t.gw.ped._anota(AMIGO, 60000); for (const [d, de] of [[D, 'nxbbbbbbbb'], [E, AMIGO]]) t.gw.handle(ig({ op: 'a', from: de, u: [R] }), d);
  const ord = t.gw.ped.orden(t.gw, () => true).map((x) => x.nx); ok('P47_contacto_primero', ord.length === 2 && ord[0] === AMIGO, ord);
  // P48
  nc = pidePor(UNO); nc.dia++; t = nuevo(false); p1 = prest(t, D, DOS); await busca(t, [D]); p1.ofrece(); await p1.abre(); ok('P48_otro_dia_sin_m', enOrden(t, D) === 'qo', enOrden(t, D));
  global.localStorage = lsAntes;
  window.Capacitor = capAntes;

  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('GWPASO ' + JSON.stringify(r));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
