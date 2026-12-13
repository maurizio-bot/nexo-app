// Archivos grandes por relés (diag. 3323, privado diagnosticos.json, Nubia x48te5xl → Jenny 707a): la sincronía reenvió 2 archivos de
// 25,5 MB por internet A TROZOS POR LOS RELÉS (2230 trozos de 16 KB) con los relés limitando (nostr.mom 600 s, «todos en pausa»): 0 % y
// «sin_avance 88 s», y otro quedó en 20 % «camino_no». ble_ack_files._sendFileBest marca «prefiere Tor» (> NET_TOR_PREFER_BYTES, ~12 MB)
// pero manda IGUAL por los relés en ese momento (_sendFileJS por net:), sin Tor directo ni cupo de relés para 2230 sobres.
//  G1 25,5 MB por internet SIN Tor directo: no arranca el flujo por los relés (queda ⏳ / espera Tor o un camino rápido); pide Tor
//  G2 con Tor directo arriba (torUp): sale por internet (Tor directo) como siempre
//  G4 25,5 MB sin Tor y con Wi-Fi local con él: sale por el Wi-Fi local en el acto (no por los relés ni esperando)
//  G5 mientras espera, nunca «!» (el error que devuelve es de espera: _failStatus = 'pending')
//  G3 control: 3 MB por internet sigue saliendo por los relés al momento (nada de lo mediano cambia)
// Uso: node grandesreles.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'grandesreles' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const NX = 'nx0v74707a';
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const log0 = console.log, warn0 = console.warn; if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  const { ackFiles } = await importSrc('ui/ble_ack_files.js');
  const { _failStatus } = await importSrc('ui/ble_helpers.js');
  function caso(bytesB64, torUp, lanUp) {
    const js = [], tor = [];
    const lan = { canReach: () => !!lanUp, ready: () => !!lanUp };
    const net = { canReach: () => true, filesOk: () => true, bothWifi: () => true, gwOnly: () => false, mailboxFilesOk: () => false, mailboxOk: () => true,
      preferTorFor: (nx) => tor.push(nx), torUp: () => torUp, torReady: () => torUp, _peer: () => ({ torUp, torOk: torUp }), peers: new Map([[NX, { torUp, torOk: torUp }]]) };
    const self = Object.assign({}, ackFiles, { ble: { net, lan, localNexoId: 'nxa0000001', _resolveDeviceIdForNexoId: () => (lanUp ? 'lan:' : 'net:') + NX }, _resolveNexoId: () => NX,
      _sendFileJS: (dev, id) => { js.push(dev); return Promise.resolve({ ok: true }); } });
    let res = null, err = null;
    const p = (() => { try { return Promise.resolve(self._sendFileBest('net:' + NX, 'f_' + bytesB64, 'A'.repeat(bytesB64), { type: 'file', to: NX })); } catch (e) { return Promise.reject(e); } })();
    return p.then((v) => { res = 'ok'; }, (e) => { err = e; res = (e && e.code) || 'error'; }).then(() => ({ js, tor, res, err }));
  }
  const g1 = await caso(34000000, false); // 25,5 MB en base64
  ok('G1_grande_sin_tor_no_va_por_reles', g1.js.length === 0, 'flujos por net=' + g1.js.length + ' res=' + g1.res);
  ok('G1_queda_pendiente_no_falla', g1.res !== 'ok' && g1.res !== 'error', 'res=' + g1.res);
  ok('G1_pide_tor', g1.tor.length >= 1, 'tor=' + g1.tor.length);
  ok('G5_nunca_falla_mientras_espera', !!g1.err && _failStatus(g1.err) === 'pending', 'estado=' + (g1.err ? _failStatus(g1.err) : 'sin error'));
  const g4 = await caso(34000000, false, true);
  ok('G4_con_wifi_local_sale_por_ahi_ya', g4.js.length === 1 && /^lan/.test(g4.js[0]) && g4.res === 'ok', 'js=' + JSON.stringify(g4.js) + ' res=' + g4.res);
  const g2 = await caso(34000000, true);
  ok('G2_con_tor_sale', g2.js.length === 1 && g2.res === 'ok', 'js=' + g2.js.length + ' res=' + g2.res);
  const g3 = await caso(4000000, false); // ~3 MB
  ok('G3_mediano_sigue_por_reles', g3.js.length === 1 && g3.res === 'ok', 'js=' + g3.js.length + ' res=' + g3.res);
  console.log = log0; console.warn = warn0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('GRANDESRELES ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GRANDESRELES ' + JSON.stringify({ prueba: 'grandesreles', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
