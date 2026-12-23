/**
 * group_tarjetas.js — LAS TARJETAS DE MIEMBROS (NEXO ID, nombre y clave) que llegan por otra persona. Se mezcla en Groups.prototype.
 *  - Una clave que da el NEXO ID (cuentas desde el 07-12) es la de ese miembro. Un NEXO ID de los de antes salió al azar: su clave no lo da, así
 *    que NO se tira: sirve para escribirle, y queda apuntado quién la mandó (pkDuda = esa clave, pkPor = quiénes).
 *  - Para un cambio firmado del grupo, una clave apuntada así cuenta cuando la respalda el grupo: ya firmó otro cambio que tengo, o la mandó
 *    quien hace de creador o quien me trajo al grupo (g.via), o la mandaron dos miembros. Mientras no, se pide a los demás (group_claves.js).
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { gsVerify, gsOpen } from './group_state.js';
import { _b36x8, _getBLEContacts } from './ble_helpers.js';

var POR_MAX = 4; // quiénes mandaron una misma clave: con dos basta
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }

// ¿El NEXO ID sale de esta clave? Lo mismo que nexoIdMatchesPk, sin espera
export function daSuId(nexoId, pk) {
  return typeof pk === 'string' && !!pk && ('NX' + _b36x8(sha256(new TextEncoder().encode('NEXO-ID-v1|' + pk)))).toLowerCase() === _nid(nexoId);
}
// La clave de `c` se acaba de poner por una tarjeta de `por`
export function apuntaTarjeta(c, nx, por) {
  delete c.pkDuda; delete c.pkPor;
  if (!daSuId(nx, c.publicKey)) { c.pkDuda = c.publicKey; c.pkPor = [_nid(por)]; }
}
// Otra persona manda la MISMA clave → true si se apuntó
export function sumaTarjeta(c, por) {
  por = _nid(por);
  if (!por || !c.pkHearsay || !c.publicKey || c.pkDuda !== c.publicKey) return false;
  c.pkPor = Array.isArray(c.pkPor) ? c.pkPor : [];
  if (c.pkPor.indexOf(por) >= 0 || c.pkPor.length >= POR_MAX) return false;
  c.pkPor.push(por);
  return true;
}
// ¿Se queda la clave que llega, que da el NEXO ID, en el sitio de una que no lo da? Solo si con él aún no hay conversación ni nada decidido
export function mejorTarjeta(c, nx, pk) {
  return !!c.pkHearsay && !c.verified && !c.pendingKey && !c.keyAcceptedAt && !c.lastMessageAt && c.rejectedKey !== pk && daSuId(nx, pk) && !daSuId(nx, c.publicKey);
}

export var groupTarjetasMethods = {
  // ¿La clave de `nx` cuenta para los cambios de este grupo?
  _respaldada(g, nx, k) {
    nx = _nid(nx);
    var c = (_getBLEContacts() || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; }) || this.miembroDe(nx);
    if (!c || !c.pkHearsay || c.publicKey !== k || c.pkDuda !== k) return true;
    if (!g) return false;
    if ((g.sl || []).some(function(s) { return s.by === nx && gsVerify(s, k); })) return true;
    var self = this, por = Array.isArray(c.pkPor) ? c.pkPor : [], jefe = g.s ? (gsOpen(g.s) ? null : (g.s.cr || g.s.ad[0])) : _nid(g.createdBy);
    if ((jefe && por.indexOf(jefe) >= 0) || (g.via && por.indexOf(g.via) >= 0)) return true;
    return por.filter(function(x) { return x !== nx && self._isMember(g, x); }).length >= 2;
  },
  // Miembros de los que solo tengo una clave sin respaldo del grupo
  _sinRespaldo(g) {
    var self = this;
    return (_getBLEContacts() || []).filter(function(c) { var nx = _nid(c.nexoId || c.deviceUUID); return c.pkDuda && c.pkDuda === c.publicKey && self._isMember(g, nx) && !self._respaldada(g, nx, c.publicKey); })
      .map(function(c) { return _nid(c.nexoId || c.deviceUUID); });
  }
};
