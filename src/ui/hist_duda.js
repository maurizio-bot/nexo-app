// SEG-F: qué mensajes de un grupo van «sin verificar» en la pantalla (los avisos de serie los pone chat_layout.js).
import { histDuda } from '../core/firma_forma.js';
/** '1' sin verificar, '?' no se sabe, '' normal. */
export function dudaDe(msg) {
  var alta = 0;
  try { var g = msg.groupId && window.bleInterface.groups.get(String(msg.groupId).toLowerCase()); alta = Number(g && g.joinedAt) || 0; } catch (e) {}
  return histDuda(msg, alta);
}
/** Estaba dibujado sin verificar y ahora llega la copia que vale (en vivo, comprobada, o ya corregida en lo guardado): fuera la burbuja vieja. */
export function dudaFuera(msg, id, guardado) {
  if (msg._own || !(msg.directo === 1 || msg.histOk === 1 || (guardado && !msg.hist))) return false;
  var el = document.querySelector('#messages-container > .message[data-msg-id="' + id + '"][data-nx-unv="1"]');
  if (el) el.remove();
  return !!el;
}
