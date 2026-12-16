// Fase 1 internet (contrato B.5.6, CALIDAD_CAMINOS §6 M12): «mis toques FCM llegan degradados» (td). Sin prueba hasta el 04-12.
// Android baja a prioridad normal los toques de una app que despierta de más; cada toque extra empeora los siguientes (también
// las llamadas). Si el otro avisa td=1, a él se le toca como mucho 1 vez por minuto (F11, 16-12: nunca callar 30 min).
//  D1  el nativo dice deg=true → lo apunto (fcmDeg) y deg=false lo quita;
//  D2  contacto con toques degradados: 1.er toque sale; otro dentro del minuto NO; pasado el minuto SÍ aunque no dé señales;
//  D3  contacto normal: el 2.º toque sale en cuanto pasa la espera normal entre toques;
//  D4  una llamada SIEMPRE toca, aunque sus toques lleguen degradados.
// Uso: node tocadeg.js
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'tocadeg' };
  global.window = global.window || {};
  const { netWake } = await importSrc('net/net_wake.js');
  const S = await importSrc('net/net_link_shared.js');
  let sent = 0;
  const net = Object.assign({
    peers: new Map(), state: {}, fcmToken: '', _saveState() {}, gwOnly() { return false; },
    senderUrl() { return 'https://enviador.prueba/toque'; },
    wakeFetch() { return function () { sent++; return Promise.resolve({ status: 200 }); }; },
  }, netWake);
  const NX = 'nx1prueba';
  const ok = {};
  // D1
  net._wakeSeal({ deg: true }); const d1a = net.fcmDeg === true;
  net._wakeSeal({ deg: false }); ok.D1 = d1a && net.fcmDeg === false;
  // D2
  const p = { fcmToken: 'tok', fcmDeg: true, lastRx: 0 }; net.peers.set(S._nid(NX), p);
  const wait = () => new Promise((res) => setTimeout(res, 20));
  const back = (ms) => { p._wakeAt -= ms; };
  net._wake(NX, false); await wait(); const a = sent;
  back(S.WAKE_MIN_MS + 1000); net._wake(NX, false); await wait(); const b = sent;          // 9 s: dentro del minuto → no
  back(S.WAKE_DEG_MIN_MS + 1000); net._wake(NX, false); await wait(); const c = sent;      // F11: pasado el minuto SÍ, aunque él no dé señales (nunca callar 30 min)
  p.lastRx = Date.now() + 1; back(S.WAKE_DEG_MIN_MS + 1000); net._wake(NX, false); await wait(); const d = sent;
  ok.D2 = a === 1 && b === 1 && c === 2 && d === 3;
  r.D2 = { primero: a, dentroDelMinuto: b, pasadoElMinutoSinSenal: c, conSenal: d };
  // D3
  p.fcmDeg = false; p.lastRx = 0; back(S.WAKE_MIN_MS + 1000); net._wake(NX, false); await wait();
  ok.D3 = sent === 4;
  // D4
  p.fcmDeg = true; p._callWakeAt = 0; net._wake(NX, true); await wait();
  ok.D4 = sent === 5;
  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  console.log('TOCADEG ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('TOCADEG ' + JSON.stringify({ prueba: 'tocadeg', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
