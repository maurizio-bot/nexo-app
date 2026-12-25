/**
 * vault_gone.js — ids borrados a propósito (3173): copias ocultas que se borran al entregarse (foto de perfil, estados, perfil, marcas, copias de
 * grupo). El «enviado»/«entregado» que llega después ya no los busca en TODOS los chats (cada búsqueda cargaba el historial de cada contacto del
 * disco y, con más de 20, vaciaba la caché de historiales; ver _unsaved en vault_messages.js).
 * F-190: de lo mío oculto que se borra sin ✓✓ se guarda además de quién era: quien la borra al entregarse suele hacerlo ANTES de que el almacén
 * apunte el ✓✓, y esa entrega no contaba en el resumen del día («llegó el 42 %»). Prueba reofreceoculta.js (G5).
 */
var _gone = new Map(), LLEGO = { delivered: 1, read: 1 };
export function _noteGone(id, era) { _gone.set(id, era || null); if (_gone.size > 500) _gone.delete(_gone.keys().next().value); }
export function goneHay(id) { return _gone.has(id); }
export function goneVuelve(id) { _gone.delete(id); }
/** Se borró m del chat cid. nota(tipo, cid, mensaje, estadoAntes): la cuenta del día. */
export function goneBorrado(cid, id, m, nota) {
  var sin = m._own === true && m.hidden === true && !LLEGO[m.status];
  if (sin) nota('baja', cid, m);
  _noteGone(id, sin ? [cid, m] : null);
}
/** Llegó un estado de uno ya borrado: su primer ✓✓ cuenta, una sola vez. */
export function goneAcuse(id, status, nota) {
  var era = _gone.get(id);
  if (!era || !LLEGO[status]) return;
  _gone.set(id, null);
  nota('status', era[0], Object.assign({}, era[1], { status: status, baja: 1 }), era[1].status);
}
