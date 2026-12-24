/**
 * pqr_envia.js — SEG-PQ1: lleva los paquetes de la renovación poscuántica (e2e_ratchet.js, evento nexo:e2e:pqr) como una acción oculta
 * del chat. El cifrado decide cuándo y por qué sesión; aquí solo se decide si conviene mandarlo AHORA: la oferta (~2,3 KB) sale por
 * Wi-Fi o internet, y por Bluetooth solo si lleva 7 días sin otra renovación. Si no sale, el cifrado la vuelve a pedir en una hora.
 */
import { _getBLEContacts, _normId } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { ratchetPqrInfo } from '../vault/e2e_ratchet.js';

var SOLO_BT_MS = 7 * 86400000;
var _puesto = false;

function _esContacto(nx) {
  try { return _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }); } catch (e) { return false; }
}
function _caminoAncho(nx) {
  var bi = window.bleInterface;
  try { return !!(bi && ((bi.lan && bi.lan.canReach(nx)) || (bi.net && bi.net.canReach(nx)))); } catch (e) { return false; }
}
function _alPedir(e) {
  var d = (e && e.detail) || {}, nx = _normId(d.nexoId), m = d.msg;
  if (!m || !/^nx[0-9a-z]{8}$/.test(nx) || !_esContacto(nx)) return;
  if (m.s === 1 && !_caminoAncho(nx) && Date.now() - (Number(d.desde) || 0) < SOLO_BT_MS) return;
  var id = _sendTextTo(nx, JSON.stringify(m), '', true);
  if (m.s) console.log('[E2E] Renovación poscuántica con ' + nx + ': ' + ['', 'oferta', 'respuesta', 'hecha'][m.s] + (m.e ? ' de la época ' + m.e : '') + (id ? '' : ' (no salió)')); // i18n-ok (diagnóstico)
}
// Para el diagnóstico: época y hace cuánto (sin claves)
export function pqrLinea(nx) {
  var i = ratchetPqrInfo(nx);
  if (!i) return '';
  if (!i.di && i.abrio) return 'no renueva: versión anterior'; // i18n-ok (diagnóstico)
  return 'renovación poscuántica: época ' + i.e + (i.at ? ', hace ' + Math.max(0, Math.round((Date.now() - i.at) / 3600000)) + ' h' : '') + (i.curso ? ', otra en curso' : ''); // i18n-ok (diagnóstico)
}
export function pqrInit() {
  if (_puesto) return;
  _puesto = true;
  window.addEventListener('nexo:e2e:pqr', _alPedir);
}
