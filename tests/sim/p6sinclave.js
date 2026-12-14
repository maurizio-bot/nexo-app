// P6 (diag. 3266 y 3283, S24: «Sin clave pública de nx1k1431cb» 7 veces en 40 s; docs/parches/diag3266_P6_sin_clave.md). Un contacto que
// sigue en el protocolo 1 (el 1 ya no cifra: decisión A del dueño 08-12) entraba en los reintentos con reloj: cada uno, un kx a los relés
// y 5 s de espera, y luego la vuelta de reenvío lo volvía a tomar. Ahora espera el HECHO (su paquete del 2):
//  C1 un texto → 1 solo «Sin clave» y 1 solo kx en 12 s; queda ⏳ (nunca «!»)       (antes: ≥ 2 «Sin clave», un kx en cada intento)
//  C2 se apunta en la espera del protocolo 2 y se le toca UNA vez (toque por pendientes, Fase A); otro texto: 0 kx y 0 toques nuevos
//  C3 la vuelta de reenvío no lo toma mientras espera; al llegar su paquete (_markProto2) sale UNA vez
//  C4 el diagnóstico automático no lo cuenta como «pendiente viejo» (no es un fallo de camino)
// Uso: node p6sinclave.js [dir_build]   (roja antes: node p6sinclave.js builds/<anterior>)
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'p6sinclave' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const NX = 'nx1k1431cb';
  global.window = { NEXO_E1_SEND_CUTOFF: 1, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const contactos = [{ nexoId: NX, name: 'Ivan', publicKey: 'pk-ivan', proto: 1 }];
  window.vaultLoadContacts = () => contactos;
  const sinClave = []; const warn0 = console.warn;
  console.warn = (...a) => { if (/Sin clave pública de/.test(a.join(' '))) sinClave.push(Date.now()); };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const kx = [], toques = [], reenvios = [], estados = [];
  const b = Object.assign({}, BLE_KEY_METHODS, {
    localNexoId: 'nxa0000001', getBLEContacts: () => contactos,
    _sendKx: () => { kx.push(Date.now()); }, _sendKxRouted: () => { kx.push(Date.now()); },
    _noteWakePending: (nx) => { toques.push(nx); }, _resendPendingMessages: (nx) => { reenvios.push(nx); }, _avisar(nx, m, ms) { var s = this; return ms == null ? s._resendPendingMessages(nx) : setTimeout(function() { try { s._resendPendingMessages(nx); } catch (e) {} }, ms); }, // 14 E4 L1
  });
  const ack = Object.create(BleAckSystem.prototype);
  Object.assign(ack, { ble: b, pendingAcks: new Map(), maxRetries: 5, _dispatchStatus: (id, st) => estados.push(st), _btAckWait: () => 0, _onAckTimeout: () => {},
    _resolveNexoId: (d) => String(d).replace(/^net:/, '') });
  b.ackSystem = ack;
  b._sendMessageNative = (dev, c, mid, u, dst) => ack._ensurePeerKey(dev, dst, NX).then(() => ({}));
  const manda = (id) => { const e = { msgId: id, deviceId: 'net:' + NX, content: '{"v":1,"t":"hola"}', retries: 0, resolve: () => {}, reject: () => {}, sentAt: Date.now(), t0: Date.now() };
    ack.pendingAcks.set(id, e); ack._doSend(e); return e; };
  const e1 = manda('msg_p6a');
  await sleep(12000);
  ok('C1_un_solo_sin_clave', sinClave.length === 1, 'sinClave=' + sinClave.length);
  ok('C1_un_solo_kx', kx.length === 1, 'kx=' + kx.length);
  ok('C1_queda_pendiente_nunca_falla', !estados.includes('failed') && estados.includes('pending'), estados.join(','));
  const espera = !!(b._e1Wait && b._e1Wait.has(NX));
  ok('C2_espera_su_paquete', espera);
  ok('C2_un_toque', toques.length === 1, 'toques=' + toques.length);
  manda('msg_p6b'); await sleep(300);
  ok('C2_otro_texto_sin_kx_ni_toque', kx.length === 1 && toques.length === 1 && sinClave.length === 1, 'kx=' + kx.length + ' toques=' + toques.length);
  [e1].forEach((e) => clearTimeout(e.timer)); ack.pendingAcks.forEach((e) => clearTimeout(e.timer));
  // C3: la vuelta de reenvío real (ble_messages) no lo toma mientras espera; al llegar su paquete sale una vez
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const vuelta = Object.assign({}, BLE_MESSAGE_METHODS, { _e1Wait: b._e1Wait, ackSystem: ack, _callRadioHold: () => false, _isMsgInFlight: () => false, _noteWakePending: () => {}, _outboxNote: () => {} });
  window.vaultGetPendingMessages = () => Promise.resolve([]);
  try { vuelta._resendPendingMessages(NX); } catch (e) {}
  ok('C3_la_vuelta_no_lo_toma', !(vuelta._resendRun && vuelta._resendRun.has(NX)));
  b._markProto2(NX, 'pk-ivan'); b._markProto2(NX, 'pk-ivan');
  await sleep(50);
  ok('C3_sale_al_llegar_su_paquete_una_vez', reenvios.filter((x) => x === NX).length === 1 && !(b._e1Wait && b._e1Wait.has(NX)), 'reenvios=' + reenvios.length);
  // C4: el diagnóstico automático salta a quien espera su paquete
  const ad = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'autodiag.js'), 'utf8');
  ok('C4_autodiag_no_lo_cuenta', /bi\._e1Wait && bi\._e1Wait\.has\(nx\)/.test(ad));
  console.warn = warn0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('P6SINCLAVE ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('P6SINCLAVE ' + JSON.stringify({ prueba: 'p6sinclave', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
