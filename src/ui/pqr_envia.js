/**
 * pqr_envia.js — SEG-PQ1: lleva los paquetes de la renovación poscuántica (e2e_ratchet.js, evento nexo:e2e:pqr) como una acción oculta
 * del chat. El cifrado decide cuándo y por qué sesión; aquí solo se decide si conviene mandarlo AHORA: la oferta (~2,5 KB) sale por
 * Wi-Fi o internet, y por Bluetooth solo si lleva 7 días sin otra renovación. NO se guarda en el chat ni la reenvía la app: si no sale o se
 * pierde, el cifrado la vuelve a pedir (la oferta, cada hora; la respuesta, al repetirse la oferta; «lo entiendo», cada día).
 */
import { _getBLEContacts, _normId } from './ble_helpers.js';
import { rndId } from '../core/rnd_id.js';
import { ratchetPqrInfo } from '../vault/e2e_ratchet.js';

var SOLO_BT_MS = 7 * 86400000;
var _puesto = false;

function _esContacto(nx) {
  try { return _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }); } catch (e) { return false; }
}
function _caminoAncho(nx) {
  var bi = window.bleInterface;
  try { return !!(bi && ((bi.lan && bi.lan.canReach(nx)) || (bi.net && (typeof bi._netLlego === 'function' ? bi._netLlego(nx) : bi.net.canReach(nx)) && !bi._bleReadyFor(nx)))); } catch (e) { return false; }
}
function _alPedir(e) {
  var d = (e && e.detail) || {}, nx = _normId(d.nexoId), m = d.msg;
  if (!m || !/^nx[0-9a-z]{8}$/.test(nx) || !_esContacto(nx)) return;
  if (m.s === 1 && !_caminoAncho(nx) && Date.now() - (Number(d.desde) || 0) < SOLO_BT_MS) return;
  var bi = window.bleInterface; if (!bi || typeof bi.sendChatMessage !== 'function') return;
  var mid = 'msg' + Date.now() + rndId(9), que = 'Renovación poscuántica con ' + nx + ': ' + ['«lo entiendo»', 'oferta', 'respuesta', 'hecha'][m.s] + (m.e ? ' de la época ' + m.e : ''); // i18n-ok (diagnóstico)
  bi._quietOut = bi._quietOut || new Set(); bi._quietOut.add(mid);
  console.log('[E2E] ' + que);
  bi.sendChatMessage(nx, JSON.stringify(m), mid).catch(function(e) { console.log('[E2E] ' + que + ': no salió (' + ((e && (e.code || e.message)) || '?') + ')'); });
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
