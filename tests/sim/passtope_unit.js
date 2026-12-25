// F22-2 (diag 3457, «Conexión de paso sin éxito» ×14): _connectAnon apuntaba el intento ANTES de los topes de enlaces: con el tope lleno
// no se llamaba al nativo, pero a la vuelta siguiente (<2 min) contaba como fallo y castigaba 1, 2, 4… min a un teléfono nunca intentado.
//  P1 con el tope lleno, repetir 5 veces no castiga (passOk sigue true)   P2 con hueco, se pide la conexión y un 2.º intento seguido sí cuenta
// F-31 (S24 build 3647, 21-12: 21 «sin éxito»): cada intento se cuenta una sola vez y por persona.
//  P3 pasada la espera se INTENTA otra vez (antes: otro fallo sin haber llamado)   P4 los fallos contados nunca pasan de los intentos hechos
//  P7 lo que el nativo no llegó a marcar (sin hueco, otro con más prisa) no es un fallo suyo
//  P5 a quien se conoce por su NEXO ID se le sigue contando aunque su dirección Bluetooth cambie   P6 si llegó a conectar, la cuenta se borra
// Uso: node passtope_unit.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
(async () => {
  const M = await importSrc('ui/ble_relay.js');
  const r = { prueba: 'passtope_unit', build: path.basename(buildDir) };
  let pedidos = 0;
  const mk = (lleno) => {
    const rel = Object.create(M.BleRelay.prototype);
    rel.transient = new Map(); rel.anon = new Map(); rel._passFail = new Map();
    if (lleno) for (let i = 0; i < 3; i++) rel.transient.set('x' + i, { since: 0, lastUse: Date.now() });
    rel.ble = { nativePlugin: {}, _linkPassWant() { pedidos++; } };
    rel._isReady = () => false; rel._transientCap = () => 3; rel._closeIdleTransient = () => {};
    return rel;
  };
  const dev = 'AA:BB:CC:DD:EE:01';
  const a = mk(true); for (let i = 0; i < 5; i++) a._connectAnon(dev, true);
  r.P1 = pedidos === 0 && a._passOk(dev, -60) === true && !(a._passFail.get('aabbccddee01') || { n: 0 }).n;
  const b = mk(false); const x1 = b._connectAnon(dev, true); b.transient.clear(); const x2 = b._connectAnon(dev, true);
  r.P2 = x1 === true && pedidos === 1 && x2 === false && b._passOk(dev, -60) === false;
  // reloj a mano: los tiempos de espera son minutos
  const real = Date.now; let t = real(); Date.now = () => t;
  const c = mk(false), n0 = pedidos, nDe = (rel) => Math.max(0, ...Array.from(rel._passFail.values()).map((f) => f.n));
  let peor = 0;
  const vuelta = (rel, fn) => { rel.transient.clear(); if (rel._connecting) rel._connecting.clear(); return fn(); };
  vuelta(c, () => c._connectAnon(dev, true));                                        // 1.er intento
  t += 30000; vuelta(c, () => c._connectAnon(dev, true));                            // no conectó: 1.er fallo, espera 1 min
  t += 61000; r.P3 = vuelta(c, () => c._connectAnon(dev, true)) === true && pedidos - n0 === 2; // pasada la espera: 2.º intento de verdad
  for (let i = 0; i < 60; i++) { t += 20000; vuelta(c, () => c._connectAnon(dev, true)); peor = Math.max(peor, nDe(c) - (pedidos - n0)); }
  r.P4 = peor <= 0 && nDe(c) >= 3; r.P4_info = { intentos: pedidos - n0, fallos: nDe(c) };
  // con NEXO ID, por _connect (el camino de un vecino visto que no es contacto)
  const NX = 'nxaaaaaaaa', dev2 = 'AA:BB:CC:DD:EE:02', dev3 = 'AA:BB:CC:DD:EE:03';
  const d = mk(false); d.nearby = new Map(); d.neighbors = new Map(); d._connecting = new Map(); d._isContact = () => false; d.ble._macToNexoId = new Map();
  const n1 = pedidos;
  vuelta(d, () => d._connect(NX, dev)); t += 30000; vuelta(d, () => d._connect(NX, dev)); // intento y fallo por la 1.ª dirección
  t += 5000; const otra = vuelta(d, () => d._connect(NX, dev2));                       // misma persona, otra dirección, dentro de la espera
  t += 60000; const luego = vuelta(d, () => d._connect(NX, dev2)); t += 30000; vuelta(d, () => d._connect(NX, dev2)); // 2.º fallo: espera 2 min
  t += 70000; const aun = vuelta(d, () => d._connect(NX, dev3));
  r.P5 = otra === false && luego === true && aun === false && pedidos - n1 === 2;
  // conectó y dijo quién es (kx): deja de contar, también por su NEXO ID
  d.anonKnown = d.anonKnown || new Map(); d.noteSeen = () => {};
  const m = await importSrc('ui/ble_relay_anon.js'); m.anonIdentified(d, dev3, NX, false);
  r.P6 = vuelta(d, () => d._connect(NX, dev3)) === true;
  const e = mk(false); let marco = false; e.ble.linkPassMarcado = () => marco;
  vuelta(e, () => e._connectAnon(dev, true)); t += 30000;
  const pide = vuelta(e, () => e._connectAnon(dev, true)); marco = true; t += 31000;
  // (sin fallo, pero deja el hueco 30 s a otros candidatos) y luego se vuelve a pedir; marcado y sin conectar, entonces sí cuenta
  const pide2 = vuelta(e, () => e._connectAnon(dev, true)); t += 30000;
  r.P7 = pide === false && pide2 === true && vuelta(e, () => e._connectAnon(dev, true)) === false && nDe(e) === 1;
  // P8 pasados los 15 s el nativo sigue con ese intento (tarda hasta 24 s): ni se cuenta ni se pierde de vista
  const g = mk(false); g.ble.linkPassMarcado = () => true; g.ble.linkPassVivo = () => true;
  g._connectAnon(dev, true); t += 18000; g._connectAnon(dev, true);
  r.P8 = g.transient.size === 1 && nDe(g) === 0;
  // P9 (F-124) conectó y sirvió sin decir quién es: un corte breve no es un fallo, se le llama al momento   P10 conectó y no contestó nada: sí cuenta
  const corte = (sirve) => {
    const h = mk(false); let listo = false; h._isReady = () => listo; h.ble._macToNexoId = new Map(); h._nativeOwner = () => '';
    h._connectAnon(dev, true); t += 5000; listo = true; if (sirve) h.pasoLlega(dev, '', ''); t += 40000; listo = false;
    return vuelta(h, () => h._connectAnon(dev, true)) === true && nDe(h) === 0;
  };
  r.P9 = corte(true); r.P10 = corte(false) === false;
  // P11 (F-31b) con las búsquedas cada 5 min cada intento fallido cuenta y la espera crece hasta 15 min (antes, pasados 2 min no contaba: cada 5 min otra vez)
  const q = mk(false), n2 = pedidos; q.ble.linkPassMarcado = () => true; for (let i = 0; i < 24; i++) { vuelta(q, () => q._connectAnon(dev, true)); t += 5 * 60000; }
  r.P11_info = { intentos: pedidos - n2, fallos: nDe(q) }; r.P11 = pedidos - n2 <= 12 && nDe(q) >= 5 && nDe(q) <= pedidos - n2;
  // P12 (F-160) sirvió hace un momento y la primera llamada de vuelta cae: otra vez en segundos; si esa también cae, cuenta como siempre (1 min)
  { const u = mk(false); let listo = false; u._isReady = () => listo; u.ble._macToNexoId = new Map(); u._nativeOwner = () => ''; u.ble.linkPassMarcado = () => true;
    const va = () => vuelta(u, () => u._connectAnon(dev, true)); va(); t += 5000; listo = true; u.pasoLlega(dev, '', ''); t += 40000; listo = false;
    const v1 = va(); t += 16000; const v2 = va(); t += 4000; const v3 = va(); t += 16000; const v4 = va(), n = nDe(u); t += 10000; const v5 = va(); t += 52000; const v6 = va();
    r.P12_info = [v1, v2, v3, v4, n, v5, v6]; r.P12 = r.P12_info.join() === 'true,false,true,false,1,false,true'; }
  // F-164: un enlace de paso que SÍ quedó listo y se corta a los 5 s se vuelve a pedir al momento (antes, «en curso» hasta los 15 s de pedirlo).
  //  P13 sirvió y se cortó: se pide ya   P14 si se corta una y otra vez, solo una vuelta inmediata por minuto   P15 el que nunca quedó listo sigue con su espera
  //  (P13-P17: el enlace queda listo por _linkGain, como en el teléfono)
  //  P16 el que quedó listo y no dijo ni sirvió nada cuenta como fallo, como siempre   P17 lo mismo por _connect (vecino con su NEXO ID)
  { const arma = () => { const v = mk(false); v.on = false; v._isReady = () => v.on; v.ble._macToNexoId = new Map(); v._nativeOwner = () => ''; v.ble.linkPassMarcado = () => true;
      v.neighbors = new Map(); v.routes = new Map(); v.discoveries = new Map(); v.capable = new Set(); v.nearby = new Map(); v._connecting = new Map(); v._isContact = () => false; v.queue = []; v._flushQueue = v._scheduleAdvertise = v._onReachChanged = () => {}; return v; };
    const LV = (await importSrc('ui/ble_link_view.js')); const G = LV.BLE_LINK_VIEW_METHODS;
    // el enlace queda listo por la entrada de verdad (_linkGain, la foto del nativo): a quien no se sabe quién es NO se avisa con onLinkChange
    const sube = (v) => { const mac = 'aabbccddee01'; v.on = true;
      const bi = { relay: v, _linkEpoch: new Map(), _deviceStates: new Map(), _macToNexoId: new Map(), _linkIdFail: new Map(), connectedDevices: new Map(), _linkCutAt: new Map(), _linkOwner: new Map(), _linkRawId: () => dev, _contactKey: () => '', _linkMtuSet() {}, _setDeviceState() {}, _resolveReadyToChat() {}, _processPendingMessages() {}, _linkReadyUnknown() { r.P_gana = true; } };
      G._linkGain.call(bi, { mac, link: 'c:' + mac, role: 'client', since: t, state: 'LISTO', mtu: 185 }, 'a:' + mac, false); }, cae = (v) => { v.on = false; v.onLinkChange(); };
    const v = arma(); let n = pedidos; v._connectAnon(dev, true); t += 1000; sube(v); v.pasoLlega(dev, '', ''); t += 5000; cae(v);
    r.P13 = v._connectAnon(dev, true) === true && pedidos - n === 2;
    n = pedidos; let veces = 0; for (let i = 0; i < 10; i++) { t += 1000; sube(v); v.pasoLlega(dev, '', ''); t += 2000; cae(v); v._connectAnon(dev, true); } veces = pedidos - n;
    r.P14_info = veces; r.P14 = veces <= 2;
    const w = arma(); n = pedidos; w._connectAnon(dev, true); t += 6000; w.onLinkChange(); w._connectAnon(dev, true); r.P15 = pedidos - n === 1;
    const x = arma(); n = pedidos; x._connectAnon(dev, true); t += 1000; sube(x); t += 5000; cae(x); x._connectAnon(dev, true); r.P16 = pedidos - n === 1 && x._passOk(dev, -60) === false;
    const y = arma(); n = pedidos; y._connect(NX, dev); t += 1000; sube(y); y.anonKnown = new Map(); y.noteSeen = () => {}; m.anonIdentified(y, dev, NX, false); t += 9000; cae(y); y._connect(NX, dev); r.P17 = pedidos - n === 2; }
  Date.now = real;
  r.resultado = r.P1 && r.P2 && r.P3 && r.P4 && r.P5 && r.P6 && r.P7 && r.P8 && r.P9 && r.P10 && r.P11 && r.P12 && r.P13 && r.P14 && r.P15 && r.P16 && r.P17 && r.P_gana ? 'OK' : 'FALLO';
  console.log('PASSTOPE ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PASSTOPE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
