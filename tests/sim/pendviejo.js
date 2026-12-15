// (a) 15-12 (diag 3434 17:05: 4 pendientes de 51 h con el Bluetooth listo). Raíz: filtros propios y mudos en `_resendPendingMessages`
// (espera del paquete del protocolo 2 sin tope, «falló» para siempre del freno de archivos grandes, filtros sin línea). Ahora:
//  E1 con el contacto esperando su paquete del 2 desde hace > 2 min y su enlace LISTO, la vuelta se lo vuelve a pedir (1 kx) y lo dice
//  E2 con retroceso: otra vuelta al momento no repite el pedido (2 → 5 → 30 min, un solo despertador)
//  E3 sin enlace listo: no pide, deja UNA línea «omitido por …» (no la repite en cada vuelta)
//  E4 al llegar su paquete (_markProto2) se borra el retroceso y sale una vez
//  E5 nada sale sin su clave (t1/t2): el pedido no manda mensajes, solo el kx
// Uso: node pendviejo.js [dir_build]   (roja antes: node pendviejo.js builds/<anterior>)
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'pendviejo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const NX = 'nx1k1431cb';
  global.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const contactos = [{ nexoId: NX, name: 'Ivan', publicKey: 'pk-ivan', proto: 1 }];
  window.vaultLoadContacts = () => contactos;
  window.vaultGetPendingMessages = () => Promise.resolve([]);
  const lineas = []; const log0 = console.log;
  console.log = (...a) => { lineas.push(a.join(' ')); };
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const kx = [], enviados = [], reenvios = [];
  let listo = true;
  const b = Object.assign({}, BLE_KEY_METHODS, BLE_MESSAGE_METHODS, {
    localNexoId: 'nxa0000001', getBLEContacts: () => contactos,
    _e1Wait: new Set([NX]), _e1WaitAt: new Map([[NX, Date.now() - 3 * 60000]]),
    ackSystem: { _target: () => null }, _callRadioHold: () => false, _isMsgInFlight: () => false, _noteWakePending: () => {},
    _resolveDeviceIdForNexoId: () => 'AA:BB:CC:DD:EE:FF', _getDeviceState: () => ({ state: listo ? 'READY_TO_CHAT' : 'DISCONNECTED' }),
    _sendKx: () => { kx.push(Date.now()); }, _sendMessageNative: () => { enviados.push(1); return Promise.resolve({}); },
  });
  // estados reales del módulo
  const { BLE_STATES } = await importSrc('ui/ble_helpers.js');
  b._getDeviceState = () => ({ state: listo ? BLE_STATES.READY_TO_CHAT : BLE_STATES.DISCONNECTED });
  try { b._resendPendingMessages(NX); } catch (e) { fallos.push('E1_error ' + e.message); }
  ok('E1_lo_vuelve_a_pedir', kx.length === 1, 'kx=' + kx.length);
  ok('E1_lo_dice', lineas.some((l) => /se lo vuelvo a pedir/.test(l)), lineas.slice(-3).join(' | '));
  try { b._resendPendingMessages(NX); b._resendPendingMessages(NX); } catch (e) {}
  ok('E2_retroceso_no_repite', kx.length === 1, 'kx=' + kx.length);
  const a = b._e1Ask && b._e1Ask.get(NX);
  // 14 E7b: del calendario común (esperaE1, azar solo hacia abajo: 0,9×–1× de 5 min)
  ok('E2_proxima_en_5_min', !!a && a.next - Date.now() > 270000 - 5000 && a.next - Date.now() <= 300000, a && (a.next - Date.now()));
  // E3: otro contacto sin enlace listo
  const NX2 = 'nx2k1431cb';
  contactos.push({ nexoId: NX2, name: 'Eva', publicKey: 'pk-eva', proto: 1 });
  b._e1Wait.add(NX2); b._e1WaitAt.set(NX2, Date.now() - 3 * 60000);
  listo = false;
  b._resendPendingMessages(NX2);
  b._e1Ask.get(NX2).next = 0; b._resendPendingMessages(NX2);
  const om = lineas.filter((l) => new RegExp(NX2 + ': e1: omitido por espera del paquete').test(l)).length;
  ok('E3_una_linea_con_motivo', om === 1, 'lineas=' + om);
  ok('E3_sin_pedido', kx.length === 1, 'kx=' + kx.length);
  // E4: llega su paquete
  b._avisar = (nx) => { reenvios.push(nx); };
  b._markProto2(NX, 'pk-ivan');
  await sleep(20);
  ok('E4_borra_retroceso', !(b._e1Ask && b._e1Ask.has(NX)) && !b._e1Wait.has(NX));
  ok('E4_sale_una_vez', reenvios.filter((x) => x === NX).length === 1, 'reenvios=' + reenvios.length);
  ok('E5_nada_sale_sin_clave', enviados.length === 0, 'enviados=' + enviados.length);
  // E6 (a)(iii) revisora 01:30: kx vencido sin Bluetooth pero con Wi-Fi local listo → se pide por ahí, con el camino en el registro
  const NX3 = 'nx3k1431cb', kxDev = [];
  contactos.push({ nexoId: NX3, name: 'Leo', publicKey: 'pk-leo', proto: 1 });
  b._e1Wait.add(NX3); b._e1WaitAt.set(NX3, Date.now() - 3 * 60000);
  const res0 = b._resolveDeviceIdForNexoId, kx0 = b._sendKx;
  b._resolveDeviceIdForNexoId = () => 'lan:' + NX3; b.lan = { canReach: (n) => n === NX3 }; b._sendKx = (d) => { kxDev.push(d); };
  b._resendPendingMessages(NX3);
  ok('E6_kx_por_lan', kxDev.length === 1 && kxDev[0] === 'lan:' + NX3, JSON.stringify(kxDev));
  ok('E6_lo_dice_con_camino', lineas.some((l) => new RegExp(NX3 + '.*se lo vuelvo a pedir.*por lan').test(l)), lineas.slice(-2).join(' | '));
  // E7 (revisora CAMBIOS 5720eba, e6b): por internet el kx se re-pide solo si _netLlego (la política internetCuenta), no con canReach a pelo
  const kxNet = [];
  b._e1WaitAt.set(NX3, Date.now() - 3 * 60000); if (b._e1Ask) b._e1Ask.delete(NX3);
  b._resolveDeviceIdForNexoId = () => 'net:' + NX3; b.lan = { canReach: () => false }; b.net = { canReach: () => true };
  const nl0 = b._netLlego; b._netLlego = () => false; b._sendKx = (d) => { kxNet.push(d); };
  b._resendPendingMessages(NX3);
  ok('E7_kx_net_no_sin_netLlego', kxNet.length === 0, JSON.stringify(kxNet));
  b._netLlego = nl0; delete b.net;
  b._resolveDeviceIdForNexoId = res0; b._sendKx = kx0; delete b.lan;
  // W (a)(1), CAMBIOS revisora 01:30 + validador 01:40: un pendiente que no cabe por Bluetooth con BT LISTO y solo Wi-Fi Direct
  // medido sale por ahí (el carril de archivo de elegir(), no solo NET/LAN); sin otro camino que Bluetooth, espera con motivo.
  const { _carrilArchivo, _carrilNoBt } = await importSrc('ui/ble_messages.js');
  const hw = { _rutaHechos: () => ({ ble: true, wd: true }) }, hb = { _rutaHechos: () => ({ ble: true }) };
  ok('W1_solo_wd_medido_es_mejor', _carrilArchivo(hw, NX) === 'wd' && _carrilNoBt(_carrilArchivo(hw, NX)), _carrilArchivo(hw, NX));
  ok('W2_solo_bt_espera', _carrilArchivo(hb, NX) === 'ble' && !_carrilNoBt(_carrilArchivo(hb, NX)), _carrilArchivo(hb, NX));
  ok('W3_puente_bt_no_cuenta', !_carrilNoBt('jump') && !_carrilNoBt('buzon') && !_carrilNoBt(''));
  // V1 (validador 02:35, hueco de u0): grande con elegir 'wd' que sale por la dirección BT y llega a _sendFileBest con wd.eligible
  // falso → NINGÚN trozo por Bluetooth (2976/3050/3004) y vuelve como pendiente (_failStatus 'pending'), no fallido.
  const { ackFiles } = await importSrc('ui/ble_ack_files.js');
  const { _failStatus } = await importSrc('ui/ble_helpers.js');
  const { BLE_FILE_MAX_CHARS } = await importSrc('ui/ble_ack_shared.js');
  const trozos = [];
  const av = Object.assign({}, ackFiles, { ble: { net: null, wifiDirect: { eligible: () => false, noteChoice() {} }, _resolveDeviceIdForNexoId: () => 'AA:BB' },
    _resolveNexoId: () => NX, _sendFileNuevo: () => null, _sendFileJS: () => { trozos.push(2); return Promise.resolve(); } });
  let stV1 = null;
  await av._sendFileBest('AA:BB', 'fv1', 'x'.repeat(BLE_FILE_MAX_CHARS + 10), { to: NX }).then(() => { stV1 = 'ok'; }, (e) => { stV1 = _failStatus(e); });
  ok('V1_grande_sin_wd_no_va_a_trozos', trozos.length === 0, 'trozos=' + trozos.length);
  ok('V1_queda_pendiente', stV1 === 'pending', stV1);
  // y lo chico sigue por Bluetooth como siempre
  await av._sendFileBest('AA:BB', 'fv2', 'x'.repeat(1000), { to: NX }).catch(() => {});
  ok('V1_chico_sigue_por_bt', trozos.length === 1, 'trozos=' + trozos.length);
  // V1b (revisora CAMBIOS 5720eba): la guarda va justo antes de los trozos: si elegir() pone el punto de acceso (hs, hasta 30 MB) para
  // este archivo grande, sale por ahí (no queda pendiente)
  const porNuevo = [];
  const avh = Object.assign({}, av, { _sendFileNuevo: (d, f, data, m, kinds) => { if (kinds.indexOf('hs') >= 0) { porNuevo.push(kinds.join()); return Promise.resolve('hs'); } return null; } });
  trozos.length = 0;
  let stV1b = null;
  await avh._sendFileBest('AA:BB', 'fv3', 'x'.repeat(BLE_FILE_MAX_CHARS + 10), { to: NX }).then((v) => { stV1b = v; }, (e) => { stV1b = 'err:' + _failStatus(e); });
  ok('V1b_grande_sale_por_hs', stV1b === 'hs' && porNuevo.length === 1 && trozos.length === 0, JSON.stringify({ stV1b, porNuevo, t: trozos.length }));
  [NX, NX2, NX3].forEach((n) => { const e = b._e1Ask && b._e1Ask.get(n); if (e && e.timer) clearTimeout(e.timer); });
  console.log = log0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('PENDVIEJO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('PENDVIEJO ' + JSON.stringify({ prueba: 'pendviejo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
