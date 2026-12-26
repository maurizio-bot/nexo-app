// S24 3909 (26-12 06:53–07:01): con la app detrás, 11 llamadas de 10 s en 8 min a un NEXO sin identificar que no contesta (147). La app pide una
// conexión de paso por 10 s (UN intento) y la retira ella; con su JS parado no la retira y el nativo la repetía hasta 10 min sin espera de verdad.
// Va por el camino real: ble_relay (_connectAnon) → ble_link_view (deseos) → el reconector del nativo (gemelo link_core.js, el de los vectores),
// con el reloj a mano.
//  P1 app detrás y nada esperando: ni una llamada más   P2 con un mensaje esperando se le sigue llamando, con espera creciente (1, 2, 4… min)
//  P3 el mismo equipo (su código) con otra dirección sigue en su espera   P4 «Agregar» a la vista sale al instante aunque esté en espera
//  P5 el que servía y cae se vuelve a llamar en segundos   P6 lo mismo si de esa dirección ya se sabe su NEXO ID   P7 al volver a la app no se
//  llama por lo pedido antes: manda la lista nueva   P8 en una hora con la app detrás y despierta a ratos, pocas llamadas y nunca se deja de probar
//  P9 sin internet propio también hay algo que traer: se le llama
//  Lectura en frío (F119, 26-12): P10 conectar borra la cuenta: el fallo siguiente vuelve a esperar 1 min   P11 encender el Bluetooth con el JS
//  parado: se prueba ya y se sigue contando   P12 quien acaba de contestar por una dirección no hereda la espera de otra suya de antes
//  P13 dejó de oírse varias búsquedas y se le oye otra vez, con algo para él: se le llama ya; oído sin parar, su espera sigue
//  P14 abrir la app con algo esperando: se prueba ya, y abrirla y cerrarla sin parar no llama más de una vez por minuto
//  P15 un «Agregar» que falla no cuenta aunque antes hubiera ido de paso con él
// Uso: node pasoatras_unit.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { LinkCore } = require('./link_core.js');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
const log = console.log; console.log = () => {};
(async () => {
  const M = await importSrc('ui/ble_relay.js'), A = await importSrc('ui/ble_relay_anon.js'), G = (await importSrc('ui/ble_link_view.js')).BLE_LINK_VIEW_METHODS;
  const r = { prueba: 'pasoatras_unit', build: path.basename(buildDir) };
  let t = 1700000000000; Date.now = () => t;
  const D1 = 'AA:BB:CC:DD:EE:01', D2 = 'AA:BB:CC:DD:EE:02', m = (d) => d.toLowerCase().replace(/:/g, ''), COD = 'R5gcie5nl3';
  const mundo = (o) => {
    let i = 0; const azar = [0.6, 0.2, 0.9, 0.4, 0.05, 0.7];
    const w = { core: new LinkCore('nxaaaaaaaa', 0, () => azar[i++ % azar.length]), con: null, llamadas: [], contesta: false, dormida: false };
    const sale = (acts) => { for (const a of acts) { if (a.t === 'connect') { w.llamadas.push(t); w.con = { mac: a.mac, at: t, up: false }; } if (a.t === 'cut') w.con = null; } };
    const tablas = () => sale(w.core.sync(w.con ? [{ mac: w.con.mac, connected: w.con.up, subscribed: w.con.up, mtu: w.con.up ? 185 : 0, coded: false, nx: '' }] : [], [], t));
    const rel = Object.create(M.BleRelay.prototype); w.rel = rel;
    Object.assign(rel, { transient: new Map(), anon: new Map(), _passFail: new Map(), queue: [], nearby: new Map(), neighbors: new Map(), _connecting: new Map() });
    rel._isReady = () => !!(w.con && w.con.up); rel._closeIdleTransient = () => {}; rel._isContact = () => false;
    const bi = Object.assign({}, G, { relay: rel, _linkPass: new Map(), _linkPassAt: new Map(), _linkExtra: new Map(), _linkManualAt: new Map(), _linkAliveAt: new Map(), _macToNexoId: new Map(),
      _outboxNx: new Set(o && o.pendiente ? ['nxcccccccc'] : []), getBLEContacts: () => [], _visibleUntil: 0,
      net: { gw: { _realOpen: () => (o && o.sinRed ? 0 : 3) } },
      nativePlugin: { setLinkWants: (x) => { sale(w.core.setWants('app', x.wants, t, x.addOpenUntil)); return Promise.resolve({}); } } });
    bi._linkMacs = () => { const s = new Map(); if (w.con) s.set(w.con.mac, { mac: w.con.mac, state: w.con.up ? 'LISTO' : 'CONECTANDO' }); return s; };
    bi._linkWantsSoon = () => { if (!w.dormida) bi._linkWantsSend(false); };
    rel.ble = bi; w.bi = bi;
    w.ve = (d, tok) => { rel.anon.set(m(d), { deviceId: d, tok: tok || COD, ts: t, rssi: -50 }); };
    w.oye = (d, tok) => A.anonPut(rel, m(d), { deviceId: d, tok: tok || COD, ts: t, rssi: -50 }, t); // por donde pasa cada anuncio
    w.paso = (d) => rel._connectAnon(d, true); w.agrega = (d) => rel._connectAnon(d);
    // el tiempo pasa: la radio contesta (o falla a los 10 s, 147), el despertador del nativo suena y, si el JS está despierto, repasa sus deseos
    w.pasa = (ms) => { for (const fin = t + ms; t < fin;) {
      t += 250;
      if (w.con && !w.con.up) { bi._linkPassAt.set(w.con.mac, t); if (w.contesta && t - w.con.at >= 500) { w.con.up = true; tablas(); } else if (t - w.con.at >= 10000) { w.con = null; tablas(); } else if (t - w.con.at <= 250) tablas(); }
      const n = w.core.nextWake(); if (n > 0 && n <= t) sale(w.core.tick(t));
      if (!w.dormida) { bi._linkWantsSend(false); rel.transient.forEach((v, k) => { if (t - v.since > 15000) rel.transient.delete(k); }); }
    } };
    w.cae = () => { w.con = null; tablas(); };
    w.oculta = (js) => { if (w.core.visible) w.core.visible(false, t); w.dormida = !!js; };
    w.vuelve = () => { if (w.core.visible) w.core.visible(true, t); sale(w.core.tick(t)); };
    w.esperas = () => w.llamadas.slice(1).map((x, k) => Math.round((x - w.llamadas[k]) / 1000));
    return w;
  };
  const MIN = 60000;
  { const w = mundo(); w.ve(D1); w.paso(D1); w.pasa(1000); w.oculta(true); w.pasa(11 * MIN); r.P1_info = w.llamadas.length; r.P1 = w.llamadas.length === 1; }
  { const w = mundo({ pendiente: true }); w.ve(D1); w.paso(D1); w.pasa(1000); w.oculta(true); w.pasa(11 * MIN); const e = w.esperas(); r.P2_info = e;
    r.P2 = e.length >= 2 && e.length <= 4 && e[0] >= 60 && e[0] <= 75 && e.every((x, k) => !k || x > e[k - 1] * 1.6); }
  { const w = mundo({ pendiente: true }); w.ve(D1); w.paso(D1); w.pasa(12000); w.ve(D2); const antes = w.llamadas.length; w.paso(D2); w.pasa(12000); r.P3_info = [antes, w.llamadas.length];
    r.P3 = antes === 1 && w.llamadas.length === 1;
    const n = w.llamadas.length; w.rel.transient.clear(); w.agrega(D2); w.pasa(1000); r.P4 = w.llamadas.length === n + 1;
    const x = mundo({ pendiente: true }); x.ve(D1); x.paso(D1); x.pasa(12000); x.ve(D2, 'Rotro55555'); x.paso(D2); x.pasa(1000); r.P3b_otro_equipo_si = x.llamadas.length === 2; }
  { const w = mundo({ pendiente: true }); w.contesta = true; w.ve(D1); w.paso(D1); w.pasa(5000); w.rel.pasoLlega(D1, '', ''); w.pasa(20000); w.cae(); w.contesta = false; w.rel.transient.clear(); w.bi._linkPass.clear(); const a = t, n = w.llamadas.length; for (let k = 0; k < 40; k++) { w.paso(D1); w.pasa(1000); }
    r.P5_info = w.llamadas.slice(n).map((x) => Math.round((x - a) / 1000)); r.P5 = n === 1 && r.P5_info[0] <= 4; }
  // P5b (prestadopaso.js D9: 1 min de castigo a quien acababa de prestar internet) sirve, se corta, vuelve, se corta otra vez en el mismo minuto y la llamada de
  // vuelta cae: otra vez en segundos. Pero al que sube y cae sin parar, el nativo le acaba esperando
  { const w = mundo({ pendiente: true }), quiere = () => w.bi.nativePlugin.setLinkWants({ wants: [{ nx: 'a:' + m(D1), prio: 0, why: 'paso', carga: true, eq: COD }] }); w.contesta = true; w.dormida = true; quiere();
    w.pasa(5000); w.cae(); w.pasa(8000); w.cae(); w.contesta = false; const a = t; w.pasa(35000); r.P5b_info = w.llamadas.filter((x) => x >= a).map((x) => Math.round((x - a) / 1000));
    r.P5b_dos_cortes = w.llamadas.length === 4 && r.P5b_info[1] <= 20;
    const v = mundo({ pendiente: true }); v.contesta = true; v.dormida = true; v.bi.nativePlugin.setLinkWants({ wants: [{ nx: 'a:' + m(D1), prio: 0, why: 'paso', carga: true, eq: COD }] });
    for (let k = 0; k < 200; k++) { v.pasa(3000); if (v.con && v.con.up) v.cae(); } r.P5c_info = v.llamadas.length; r.P5c_sube_y_cae = v.llamadas.length <= 8; }
  { const w = mundo({ pendiente: true }); w.core.identified(m(D1), 'nxbbbbbbbb', t); w.ve(D1); w.paso(D1); w.pasa(1000); w.oculta(true); w.pasa(11 * MIN); r.P6_info = w.esperas(); r.P6 = w.llamadas.length <= 5 && r.P6_info[0] >= 60; }
  { const w = mundo(); w.ve(D1); w.paso(D1); w.pasa(1000); w.oculta(true); w.pasa(5 * MIN); const n = w.llamadas.length; w.vuelve(); r.P7 = w.llamadas.length === n; }
  { const w = mundo({ pendiente: true }); w.oculta(false); for (let k = 0; k < 120; k++) { w.dormida = false; if (k % 4 === 0) { w.ve(D1); w.paso(D1); } w.pasa(5000); w.dormida = true; w.pasa(25000); }
    r.P8_info = w.llamadas.length; const ult = (t - w.llamadas[w.llamadas.length - 1]) / MIN; r.P8 = w.llamadas.length >= 4 && w.llamadas.length <= 9 && ult < 20; }
  { const w = mundo({ sinRed: true }); w.oculta(false); w.ve(D1); w.paso(D1); w.pasa(1000); r.P9 = w.llamadas.length === 1; }
  // el nativo solo, con el JS parado: los deseos llegan tal cual los manda la app (y se renuevan para que no caduquen a los 10 min)
  const pide = (w, d, o) => w.bi.nativePlugin.setLinkWants({ wants: [Object.assign({ nx: 'a:' + m(d || D1), prio: 0, why: 'paso', carga: true, eq: COD }, o)] });
  const solo = () => { const w = mundo({ pendiente: true }); w.dormida = true; w.oculta(true); return w; };
  const suelta = (w, d) => { w.core.drop('a:' + m(d || D1), 'sin_uso', t); w.cae(); w.bi.nativePlugin.setLinkWants({ wants: [] }); }; // la app la suelta por no usarla y deja de pedirla
  const tras = (w, n, d) => { for (let k = 0; k < 400 && w.llamadas.length < n; k++) { pide(w, d); w.pasa(5000); } w.pasa(11000); }; // hasta la llamada n, ya fallida
  { const w = solo(); tras(w, 4); w.contesta = true; tras(w, 5); w.pasa(15000); const si = !!(w.con && w.con.up);
    suelta(w); w.contesta = false; w.pasa(11 * MIN); // el rato de «servía» ya pasó
    const n = w.llamadas.length; tras(w, n + 2); const e = w.llamadas.slice(-2); r.P10_info = [si, Math.round((e[1] - e[0]) / 1000)]; r.P10 = si && r.P10_info[1] <= 80; }
  { const w = solo(); tras(w, 3); const n = w.llamadas.length; w.core.dial.btOn(); pide(w); w.pasa(5000); const ya = w.llamadas.length === n + 1;
    const x = solo(); pide(x); x.pasa(1000); x.cae(); x.core.dial.btOn(); pide(x); x.pasa(9 * MIN); r.P11_info = [ya, x.esperas()]; r.P11 = ya && x.llamadas.length <= 5 && x.esperas().slice(1).every((s, k) => s >= 60 * Math.pow(2, k)); }
  { const w = solo(); const nx = 'nxbbbbbbbb'; for (let k = 0; k < 400 && w.llamadas.length < 5; k++) { pide(w, D1, { eq: nx }); w.pasa(5000); } w.pasa(11000);
    w.contesta = true; pide(w, D2, { eq: 'Rnuevo' }); w.pasa(4000); const si = !!(w.con && w.con.up); pide(w, D2, { eq: nx }); w.pasa(1000);
    suelta(w, D2); w.pasa(35000); const n = w.llamadas.length; pide(w, D2, { eq: nx }); w.pasa(35000); r.P12_info = [si, w.llamadas.length - n]; r.P12 = si && w.llamadas.length === n + 1; }
  { const S = (await importSrc('ui/ble_conn_scan.js')).BLE_CONN_SCAN;
    const vida = async (falta) => { // 20 min con búsquedas cada 30 s; `falta(min)` = en ese minuto no se le oye
      const w = mundo({ pendiente: true }); w.bi.nativePlugin.startScan = () => Promise.resolve({ started: true });
      Object.assign(w.bi, { _btIsOff: () => false, foundDevices: new Map(), _transferActive: () => false, _scanOn() {} }, { _autoScanForKnownContacts: S._autoScanForKnownContacts });
      const a = t; for (let k = 0; k < 40; k++) { await w.bi._autoScanForKnownContacts({ filtered: true, who: 'calendario' }); const min = (t - a) / MIN;
        if (!falta(min)) w.oye(D1); for (let j = 0; j < 6; j++) { if (!falta((t - a) / MIN)) w.paso(D1); w.pasa(5000); } }
      return w.llamadas.map((x) => Math.round((x - a) / 6000) / 10); };
    const siempre = await vida(() => false), vuelve = await vida((x) => x >= 9 && x < 13);
    r.P13_info = { siempre, vuelve }; r.P13 = vuelve.some((x) => x >= 13 && x <= 13.2); r.P13b_sin_parar = siempre.length <= 5; }
  { const w = mundo({ pendiente: true }); w.oculta(true); tras(w, 4); w.vuelve(); w.dormida = false; (await importSrc('ui/ble_relay_pass.js')).passAbre?.(w.rel); const n = w.llamadas.length; for (let k = 0; k < 30; k++) { w.oye(D1); w.paso(D1); w.pasa(5000); } r.P14_info = w.llamadas.length - n; r.P14 = r.P14_info >= 1 && r.P14_info <= 2;
    const v = solo(); tras(v, 4); const c = v.llamadas.length; for (let k = 0; k < 60; k++) { pide(v); v.vuelve(); v.pasa(2500); v.oculta(true); v.pasa(2500); } r.P14b_info = v.llamadas.length - c; r.P14b_abrir_y_cerrar = r.P14b_info >= 1 && r.P14b_info <= 5; }
  { const w = mundo({ pendiente: true }); w.dormida = true; w.contesta = true; pide(w); w.pasa(20000); suelta(w); w.contesta = false; w.pasa(11 * MIN);
    pide(w, D1, { why: 'agregar' }); w.pasa(1000); const n = w.llamadas.length; pide(w, D1, { why: 'agregar' }); w.pasa(11000); r.P15_info = Math.max(0, Math.round((w.core.dial.paso.hasta(m(D1), t) - t) / 1000)); r.P15 = n === 2 && r.P15_info === 0; }
  r.resultado = Object.keys(r).filter((k) => /^P\d+[a-z_]*$/.test(k) && !/info/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  log('PASOATRAS ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { log('PASOATRAS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
