// F15 (dueño 16-12): ✕ «failed» solo al vencer (24 h, envio_estado.js); un fallo TRANSITORIO de envío (nativo agotado, ACK sin llegar,
// sin puente) queda ⏳ «pending» y el reenvío lo retoma. Antes: pasaba a ✕ en segundos aunque seguía reintentando (ble_ack.js, ble_send.js,
// chat_stream.js). Unidad sobre BleAckSystem real:
//  T1  el envío nativo agota reintentos con un error cualquiera (GATT) → ⏳ pending, no failed;
//  T2  el acuse no llega y se agotan reintentos, sin puente (dst) ni buzón → ⏳ pending, no failed;
//  T3  ya en el buzón de internet (IN_MAILBOX) → sent (✓), como siempre;
//  T4  _esperaStatus: imposible (err.imposible) → failed; transitorio → pending; IN_MAILBOX → sent.
// Uso: node fallatransit.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
(async () => {
  const M = await importSrc('ui/ble_ack.js');
  const H = await importSrc('ui/ble_helpers.js');
  const r = { prueba: 'fallatransit', build: path.basename(buildDir) };
  const mk = (ble) => {
    const sys = new M.BleAckSystem(ble); const st = [];
    sys._dispatchStatus = (id, s) => st.push(s); sys._resolveNexoId = () => 'nxbbbbbbb2'; sys._contactOf = () => ({ id: 'nxbbbbbbb2', proto: 1, publicKey: 'k1' });
    return { sys, st };
  };
  const ent = (o) => Object.assign({ msgId: 'm1', deviceId: 'BB:BB:BB:BB:BB:02', content: '{"v":1,"type":"chat","msgId":"m1"}', retries: 0, maxRetries: 0, quiet: false, resolve() {}, reject() {}, timer: null, sentAt: 0, t0: 0 }, o || {});
  // T1
  { const { sys, st } = mk({ _sendMessageNative() { return Promise.reject(Object.assign(new Error('gatt 133'), { code: 'GATT_FAIL' })); } });
    const e = ent(); sys.pendingAcks.set('m1', e); sys._doSend(e); for (let i = 0; i < 10; i++) await new Promise((x) => setTimeout(x, 5));
    r.T1_nativo_agotado = st[st.length - 1]; r.T1 = st.length > 0 && st[st.length - 1] === 'pending'; }
  // T2 / T3
  { const { sys, st } = mk({ _netSafeOut: new Set() });
    const e = ent({ retries: 5 }); sys.pendingAcks.set('m1', e); sys._onAckTimeout('m1'); r.T2_sin_acuse = st[st.length - 1]; r.T2 = st[st.length - 1] === 'pending'; }
  { const { sys, st } = mk({ _netSafeOut: new Set(['m1']) });
    const e = ent({ retries: 5 }); sys.pendingAcks.set('m1', e); sys._onAckTimeout('m1'); r.T3_en_buzon = st[st.length - 1]; r.T3 = st[st.length - 1] === 'sent'; }
  r.T4 = H._esperaStatus({ imposible: true }) === 'failed' && H._esperaStatus(new Error('x')) === 'pending' && H._esperaStatus({ code: 'IN_MAILBOX' }) === 'sent';
  r.resultado = ['T1', 'T2', 'T3', 'T4'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('FALLATRANSIT ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('FALLATRANSIT ' + JSON.stringify({ prueba: 'fallatransit', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
