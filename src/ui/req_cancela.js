/**
 * req_cancela.js — CANCELAR UNA SOLICITUD QUE MANDÉ (dueño 27-12: «si me doy cuenta que me equivoqué debo de tener opción para cancelar»).
 * Al cancelar se borra de mis enviadas (con eso ya no se repite de cerca ni sale lo que estuviera saliendo) y se le avisa al otro con un paquete
 * firmado ('off'): por su buzón de solicitudes (net_req.js) y por el enlace directo si está cerca (ble_near_req.js). Sin camino, sale cuando lo haya.
 * - Solo la retira quien la mandó: vale si lo firma la MISMA clave de la solicitud, y solo para las de antes del aviso.
 * - Si llega antes que la solicitud, queda apuntado y la solicitud ya no entra.
 * - Una versión anterior no conoce 'off' y lo ignora. Si acepta (o ya había aceptado), aquí no se agrega solo: va a la bandeja y se pregunta.
 * nexo_req_off (mías): { id, at (cuándo cancelé), sal (cuándo la mandé), k, net, near }; net/near = 1: ese aviso ya salió.
 * nexo_req_ret (de otros): { id, pk, ts }.
 */
import { _normId, _safeDispatchEvent } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { lee as _lee, pon as _pon, mias as _mias, cancelada } from '../core/solicitud_dias.js';
export { cancelada };

var DIAS_MS = 7 * 86400000, SUELTA_MAX = 3, _van = new Set(), _suelta = new Map();
/** Se le vuelve a mandar: lo cancelado antes ya no cuenta (la nueva es más reciente que el aviso, si alguno estaba saliendo). */
export function cancelaOlvida(id) { var nx = _normId(id), a = _mias(); if (a.some(function(x) { return x.id === nx; })) _pon('nexo_req_off', a.filter(function(x) { return x.id !== nx; })); }

export function cancelaSolicitud(ble, id) {
  var nx = _normId(id), l = ble._reqStore('nexo_req_out'), o = l.find(function(x) { return x.id === nx; });
  if (!o) return false;
  _pon('nexo_req_off', [{ id: nx, at: Math.max(Date.now(), (o.at || 0) + 1), sal: o.at || 0, k: o.k || o.pk || '', name: o.name || '' }].concat(_mias().filter(function(x) { return x.id !== nx; })));
  ble._reqSave('nexo_req_out', l.filter(function(x) { return x.id !== nx; }));
  saludoToca(nx); // ya no hay chat que abrir con el saludo
  if (ble._addTrace) delete ble._addTrace[nx];
  console.log('[REQ] Solicitud a ' + nx + ' cancelada'); // i18n-ok: registro
  _avisa(ble, nx);
  _safeDispatchEvent('nexo:ble:reqSent', { id: nx, cancelada: true });
  return true;
}
function _marca(nx, at, que) { _pon('nexo_req_off', _mias().map(function(x) { if (x.id === nx && x.at === at) x[que] = 1; return x; })); }
function _avisa(ble, nx) {
  var x = cancelada(nx); if (!x || isBlocked(nx) || _van.has(nx)) return;
  var net = ble.net && typeof ble.net.sendRequest === 'function' && !x.net && ble.net.online(), dev = !x.near && typeof ble._resolveDeviceIdForNexoId === 'function' && ble._resolveDeviceIdForNexoId(nx);
  if (!net && !dev) return;
  _van.add(nx);
  Promise.all([
    net ? ble.net.sendRequest(nx, 'off', '', { ts: x.at, sealTo: x.k }).then(function() { _marca(nx, x.at, 'net'); }, function() {}) : null,
    dev ? Promise.resolve(ble._sendNear(nx, 'off', dev, x.at)).then(function(si) { if (si) _marca(nx, x.at, 'near'); }, function() {}) : null
  ]).then(function() { _van.delete(nx); });
}
/** Los avisos que no pudieron salir: con el latido de internet y al quedar listo el enlace directo con ese teléfono. */
export function cancelaPendientes(ble, id) { if (ble) _mias().forEach(function(x) { if (id ? x.id === _normId(id) && !x.near : !x.net) _avisa(ble, x.id); }); }

// ---------- quien la recibió ----------
/** Llega un 'off' ya comprobado (firmado con pk). */
export function llegaCancela(ble, id, pk, ts) {
  var nx = _normId(id), l = _lee('nexo_req_ret'), a = l.find(function(x) { return x.id === nx && x.pk === pk; }); ts = Number(ts) || 0;
  if (!(ts > 0) || (a && a.ts >= ts)) return;
  _pon('nexo_req_ret', [{ id: nx, pk: pk, ts: ts }].concat(l.filter(function(x) { return x !== a && Date.now() - x.ts < 2 * DIAS_MS; })));
  var b = ble._reqStore('nexo_req_in'), q = b.find(function(x) { return x.id === nx; });
  if (!q || q.pk !== pk || q.acc || q.msg || (q.rt || 0) > ts) return; // «aceptó la mía» y «te escribió» no son la solicitud que retira
  ble._reqSave('nexo_req_in', b.filter(function(x) { return x.id !== nx; }));
  // si la vuelve a mandar enseguida, que no la pare el freno de 30 s por persona (unas pocas veces por hora; el tope de todos sigue)
  var s = (_suelta.get(nx) || []).filter(function(t) { return Date.now() - t < 3600000; });
  if (s.length < SUELTA_MAX && ble._reqSeen) { s.push(Date.now()); _suelta.set(nx, s); ble._reqSeen.delete(nx); }
  console.log('[REQ] ' + nx + ' retiró su solicitud'); // i18n-ok: registro
  _safeDispatchEvent('nexo:ble:reqIncoming', { count: ble._reqStore('nexo_req_in').length });
}
/** ¿Esa solicitud ya la había retirado quien la mandó? */
export function retirada(id, pk, ts) { var nx = _normId(id); return _lee('nexo_req_ret').some(function(x) { return x.id === nx && x.pk === pk && Number(ts) > 0 && Number(ts) <= x.ts; }); }

// ---------- el saludo sugerido del primer chat (F-94), solo su apunte ----------
// Aquí y no en enviadas.js: esto lo carga también el transporte (sin_mi.js), y enviadas.js trae la interfaz entera.
var K_SALUDO = 'nexbeat_saludo';
function _ids() { try { var a = JSON.parse(localStorage.getItem(K_SALUDO) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function _guarda(a) { try { if (a.length) localStorage.setItem(K_SALUDO, JSON.stringify(a.slice(0, 20))); else localStorage.removeItem(K_SALUDO); } catch (e) {} }
/** Salió la solicitud por la invitación de un amigo: su chat, la primera vez que se abra, lleva el saludo listo. */
export function saludoPendiente(id) { _guarda([id].concat(_ids().filter(function(x) { return x !== id; }))); }
/** ¿Le toca el saludo a este chat que se abre? Solo la primera vez. */
export function saludoToca(id) {
  var a = _ids(); if (a.indexOf(id) < 0) return false;
  _guarda(a.filter(function(x) { return x !== id; }));
  return true;
}
