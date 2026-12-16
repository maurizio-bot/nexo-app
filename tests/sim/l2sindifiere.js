// F13 (L3, F3.3): foto mediana (~300 KB = 400000 letras) por Bluetooth con MTU 23: si el canal rápido L2CAP binario es elegible NO se aplaza 5 min
// (causa raíz medida: chat_stream._shouldDeferTinyMtu aplazaba por tamaño > 300000 SIN mirar L2CAP). Sin L2CAP elegible / L2CAP ya probado y caído /
// puente / lo demasiado grande: sigue el difiere de siempre (la cola GATT MTU-23 no se martilla).
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'l2sindifiere' }, fallos = [];
  const ok = (k, v) => { r[k] = v; if (v !== true) fallos.push(k); };
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const log0 = console.log; console.log = () => {};
  const { ChatStream } = await importSrc('ui/chat_stream.js');
  const L = 400000, DEV = 'AA:BB:CC:DD:EE:01';
  const mk = (o) => { o = o || {}; const st = Object.create(ChatStream.prototype);
    st.type = 'file'; st.deviceId = DEV; st.msgId = 'm1'; st.content = 'A'.repeat(o.len || L); st.meta = o.meta || { type: 'file' };
    st.ackSystem = { _mtuDeferSince: new Map(), _l2Tried: new Set(o.tried ? ['m1'] : []) };
    st.ble = { getMtu: () => (o.mtu === undefined ? 23 : o.mtu), l2Fast: o.l2 === null ? null : { eligible: () => o.l2 !== false } };
    return st; };
  ok('D1_L2CAP_elegible_no_aplaza', mk()._shouldDeferTinyMtu() === false);
  ok('D2_sin_L2CAP_elegible_sigue_aplazando', mk({ l2: false })._shouldDeferTinyMtu() === true);
  ok('D3_sin_modulo_L2CAP_aplaza', mk({ l2: null })._shouldDeferTinyMtu() === true);
  ok('D4_L2CAP_ya_probado_y_caido_aplaza', mk({ tried: true })._shouldDeferTinyMtu() === true);
  ok('D5_puente_no_se_salta_el_difiere', mk({ meta: { type: 'file', dst: 'nxb' } })._shouldDeferTinyMtu() === true);
  ok('D6_MTU_sano_igual_que_antes', mk({ mtu: 247, l2: false })._shouldDeferTinyMtu() === false);
  ok('D7_chico_igual_que_antes', mk({ len: 20000, l2: false })._shouldDeferTinyMtu() === false);
  ok('D8_demasiado_grande_para_BT_aplaza_aunque_L2CAP', mk({ len: 3200000 })._shouldDeferTinyMtu() === true);
  console.log = log0;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('L2SINDIFIERE ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('L2SINDIFIERE FALLO ' + (e && e.stack)); process.exit(1); });
