// P2 (diagnóstico real 01-11, pedido del dueño): al ABRIR el chat con un contacto DORMIDO por Android no se mandaba el
// «toque» FCM; el toque solo salía AL ENVIAR. Resultado: el 1er mensaje esperaba (o se perdía) y el subtítulo quedaba
// VACÍO (no se veía el tipo de conexión). Arreglo: openChat llama a `_wakeSleepingPeer`, que si NO hay enlace vivo pide
// `net.wakeFor(nx)` (toque FCM si tenemos su token y hay internet) y marca «despertando» para que el subtítulo muestre
// «Conectando…» hasta que llega la presencia del otro. Esta prueba comprueba el gate de forma determinista (sin red real).
// Uso: node wakeopen.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'wakeopen' };
  const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
  const { NetLink } = await importSrc('net/net_link.js');

  // --- 1) _wakeSleepingPeer: decide si despertar según el enlace actual ---
  function mkSelf(via, wakeOk) {
    var calls = [];
    return {
      _calls: calls,
      linkOf: function () { return via; },
      net: { wakeFor: function (nx) { calls.push(nx); return wakeOk; } },
    };
  }
  // Dormido (sin enlace) y con token → lanza el toque y queda «waking»
  var s1 = mkSelf('none', true);
  var v1 = BLE_LINK_METHODS._wakeSleepingPeer.call(s1, 'nxb0000002');
  r.dormido_toca = v1 === 'waking' && s1._calls.length === 1;
  r.dormido_marca_waking = BLE_LINK_METHODS.isWaking.call(s1, 'nxb0000002') === true;
  r.isWaking_otro_no = BLE_LINK_METHODS.isWaking.call(s1, 'nxc0000003') === false;
  // Ya hay enlace (Wi-Fi / Bluetooth / internet) → NO despierta
  var s2 = mkSelf('wifi', true);
  var v2 = BLE_LINK_METHODS._wakeSleepingPeer.call(s2, 'nxb0000002');
  r.con_wifi_no_toca = v2 === 'wifi' && s2._calls.length === 0;
  var s2b = mkSelf('internet', true);
  r.con_internet_no_toca = BLE_LINK_METHODS._wakeSleepingPeer.call(s2b, 'nxb0000002') === 'internet' && s2b._calls.length === 0;
  var s2c = mkSelf('bluetooth', true);
  r.con_bt_no_toca = BLE_LINK_METHODS._wakeSleepingPeer.call(s2c, 'nxb0000002') === 'bluetooth' && s2c._calls.length === 0;
  // Dormido pero sin a quién despertar (sin token) → intenta pero no queda «waking»
  var s3 = mkSelf('none', false);
  var v3 = BLE_LINK_METHODS._wakeSleepingPeer.call(s3, 'nxb0000002');
  r.sin_token_no_waking = v3 === 'none' && s3._calls.length === 1 && BLE_LINK_METHODS.isWaking.call(s3, 'nxb0000002') === false;
  // «waking» caduca (>30 s) → el subtítulo vuelve a vacío (no se queda «Conectando…» para siempre)
  var s4 = mkSelf('none', true);
  BLE_LINK_METHODS._wakeSleepingPeer.call(s4, 'nxb0000002');
  s4._wakingPeer.t -= 31000;
  r.waking_caduca = BLE_LINK_METHODS.isWaking.call(s4, 'nxb0000002') === false;

  // --- 1b) 3073 (dueño 14-11): con motivo (al abrir el chat / adjuntar / grabar audio) despierta AUNQUE haya Bluetooth o
  // internet (su app puede dormir aunque su nativo reciba textos); con Wi-Fi comprobado (app despierta) no
  var s5 = mkSelf('internet', true);
  r.chat_internet_toca = BLE_LINK_METHODS._wakeSleepingPeer.call(s5, 'nxb0000002', 'al abrir el chat') === 'waking' && s5._calls.length === 1;
  var s6 = mkSelf('bluetooth', true);
  r.chat_bt_toca = BLE_LINK_METHODS._wakeSleepingPeer.call(s6, 'nxb0000002', 'al grabar un audio') === 'waking' && s6._calls.length === 1;
  var s7 = mkSelf('wifi', true);
  r.chat_wifi_no_toca = BLE_LINK_METHODS._wakeSleepingPeer.call(s7, 'nxb0000002', 'al abrir el chat') === 'wifi' && s7._calls.length === 0;

  // F-161: ABRIR el chat (sin haber escrito nada) solo toca si no hay enlace vivo o si le queda algo sin confirmar: un toque sin mensaje
  // detrás hace que Google baje la prioridad de los que sí lo llevan. Adjuntar y grabar siguen tocando siempre (arriba).
  const alAbrir = async (via, pend) => { const s = mkSelf(via, true); s._wakeSleepingPeer = BLE_LINK_METHODS._wakeSleepingPeer; s._wakeStuckPending = () => Promise.resolve(pend);
    if (typeof BLE_LINK_METHODS._wakeAlAbrir === 'function') await BLE_LINK_METHODS._wakeAlAbrir.call(s, 'nxb0000002'); else s._wakeSleepingPeer('nxb0000002', 'al abrir el chat'); return s._calls.length; };
  r.abrir_con_enlace_no_toca = (await alAbrir('internet', false)) === 0 && (await alAbrir('bluetooth', false)) === 0;
  r.abrir_con_pendiente_toca = (await alAbrir('internet', true)) === 1 && (await alAbrir('bluetooth', true)) === 1;
  r.abrir_sin_enlace_toca = (await alAbrir('none', false)) === 1 && (await alAbrir('jump', false)) === 1;

  // --- 2) NetLink.wakeFor: solo con token + internet; reusa _wake (toque FCM) ---
  var fetches = 0;
  var realFetch = global.fetch;
  global.fetch = function () { fetches++; return Promise.resolve({ status: 200 }); };
  try {
    var net = new NetLink({ localNexoId: 'nxa0000001' });
    net.state.senderUrl = 'https://example.test/wake';
    // con token + online → true y manda el toque (una vez)
    net.peers.set('nxb0000002', { fcmToken: 'token-de-prueba-0123456789', up: false });
    net.online = function () { return true; };
    r.wakefor_con_token = net.wakeFor('nxb0000002') === true;
    r.wakefor_manda_toque = fetches === 1;
    // sin token → false y no manda nada
    fetches = 0;
    net.peers.set('nxd0000004', { up: false });
    r.wakefor_sin_token = net.wakeFor('nxd0000004') === false && fetches === 0;
    // con token pero SIN internet → false (no tiene sentido decir «Conectando…»)
    fetches = 0;
    net.online = function () { return false; };
    net.peers.set('nxe0000005', { fcmToken: 'otro-token-0123456789abcd', up: false });
    r.wakefor_offline_no = net.wakeFor('nxe0000005') === false && fetches === 0;
    // 3073: con motivo queda en el diagnóstico; el freno de 8 s sigue (dos aperturas seguidas = un toque)
    net.online = function () { return true; };
    net.peers.set('nxf0000006', { fcmToken: 'tercer-token-0123456789ab', up: true });
    var logged = [], realLog = console.log;
    console.log = function () { logged.push(Array.from(arguments).join(' ')); };
    fetches = 0;
    try { net.wakeFor('nxf0000006', 'al abrir el chat'); net.wakeFor('nxf0000006', 'al abrir adjuntar'); } finally { console.log = realLog; }
    r.motivo_en_diagnostico = logged.some(function (l) { return /\[WAKE\] toque a nxf0000006 \(al abrir el chat\)/.test(l); });
    r.freno_8s = fetches === 1;
  } finally {
    if (realFetch) global.fetch = realFetch; else { try { delete global.fetch; } catch (e) {} }
  }

  const ok = r.dormido_toca && r.dormido_marca_waking && r.isWaking_otro_no && r.con_wifi_no_toca &&
    r.con_internet_no_toca && r.con_bt_no_toca && r.sin_token_no_waking && r.waking_caduca &&
    r.wakefor_con_token && r.wakefor_manda_toque && r.wakefor_sin_token && r.wakefor_offline_no &&
    r.chat_internet_toca && r.chat_bt_toca && r.chat_wifi_no_toca && r.motivo_en_diagnostico && r.freno_8s &&
    r.abrir_con_enlace_no_toca && r.abrir_con_pendiente_toca && r.abrir_sin_enlace_toca;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('WAKEOPEN ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('WAKEOPEN FALLO:', e && e.stack); process.exit(1); });
