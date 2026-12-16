// F22-2 (diag 3457, «Conexión de paso sin éxito» ×14): _connectAnon apuntaba el intento ANTES de los topes de enlaces: con el tope lleno
// no se llamaba al nativo, pero a la vuelta siguiente (<2 min) contaba como fallo y castigaba 1, 2, 4… min a un teléfono nunca intentado.
//  P1 con el tope lleno, repetir 5 veces no castiga (passOk sigue true)   P2 con hueco, se pide la conexión y un 2.º intento seguido sí cuenta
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
  r.resultado = r.P1 && r.P2 ? 'OK' : 'FALLO';
  console.log('PASSTOPE ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PASSTOPE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
