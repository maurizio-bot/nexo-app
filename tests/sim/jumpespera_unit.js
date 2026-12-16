// F22-1 (diag 3457, Jump «ACK timeout» ×67): la espera del salto fiable por BT era fija (3 s) aunque el enlace aprendido tardara más.
//  E1 enlace lento aprendido (8 s) → el salto espera 8 s; E2 sin aprendizaje o enlace rápido → 3 s; E3 sin ackSystem/lanza → 3 s
// Uso: node jumpespera_unit.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
(async () => {
  const M = await importSrc('ui/ble_relay.js');
  const mk = (ackSystem) => Object.create(M.BleRelay.prototype, { ble: { value: { ackSystem } } });
  const r = { prueba: 'jumpespera_unit', build: path.basename(buildDir) };
  r.E1 = mk({ _btAckWait: () => 8000 })._hopAckMs('AA:BB') === 8000;
  r.E2 = mk({ _btAckWait: () => 1300 })._hopAckMs('AA:BB') === 3000 && mk({ _btAckWait: () => 0 })._hopAckMs('x') === 3000;
  r.E3 = mk(null)._hopAckMs('x') === 3000 && mk({ _btAckWait: () => { throw new Error('x'); } })._hopAckMs('x') === 3000;
  r.ok = r.E1 && r.E2 && r.E3;
  r.resultado = r.ok ? 'OK' : 'FALLO';
  console.log('JUMPESPERA ' + JSON.stringify(r)); process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log('JUMPESPERA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(2); });
