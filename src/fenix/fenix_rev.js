/**
 * fenix_rev.js — Fénix fase 3, punto 5 (06-12): ¿este ENLACE de un contacto es el teléfono que recuperó su cuenta y alguien dijo
 * «No fue él»? Sin dependencias y síncrono (lo consultan ble_receive, ble_send y net_link en cada paquete, como bloqueo.js).
 *
 * Qué identifica a un teléfono: tras recuperar, el teléfono nuevo anuncia en su kx un id de dispositivo propio (rd, 16 bytes al azar
 * que NO van en la copia de Fénix). Un contacto con un «No fue él» válido para ese rd:
 *  - no acepta nada del enlace cuyo kx trajo ese rd, ni de un enlace del que no sabe qué teléfono es (sin kx: Jump, puente);
 *  - deja internet en pausa con ese contacto (los dos teléfonos comparten la misma identidad y el mismo canal de pareja: por internet
 *    no se pueden separar); por Bluetooth o Wi-Fi sigue con el teléfono de siempre (su kx no trae ese rd).
 * LÍMITE (dicho en docs/FENIX.md): quien recuperó tiene la clave de identidad; con una app modificada puede no mandar el rd y pasar
 * por el teléfono de siempre en un enlace de cerca. Separar del todo exige cambiar de llave (Fénix Entorno).
 */
var _rev = {};          // nexoId → { rd: [ids revocados], at, by }
var _link = new Map();  // enlace (minúsculas) → { nx, rd } del último kx por él

function _n(x) { return (x || '').toString().toLowerCase().trim(); }

export function fxRevLoad(map) { _rev = (map && typeof map === 'object') ? map : {}; }
// fin (SEG-M2): después del «no» entró otra recuperación buena, con llave nueva: el rechazado ya no comparte canal con el contacto, así que se
// quita la pausa (si no, un guardián malo la dejaba puesta para siempre); el enlace de ESE teléfono sigue rechazado
export function fxRevHas(nx) { var r = _rev[_n(nx)]; return !!(r && r.rd && r.rd.length && !r.fin); }
export function fxRevNoteLink(nx, dev, rd) {
  var d = _n(dev);
  if (!d) return;
  _link.set(d, { nx: _n(nx), rd: /^[0-9a-f]{32}$/.test(rd || '') ? rd : '' });
  if (_link.size > 500) _link.delete(_link.keys().next().value);
}
// opts.relayed: llegó por Jump o en un sobre sellado (no se sabe de qué teléfono sale)
export function fxRevoked(nx, dev, opts) {
  var r = _rev[_n(nx)];
  if (!r || !r.rd || !r.rd.length) return false;
  var d = _n(dev);
  if (r.fin) { var lf = d && _link.get(d); return !!(lf && lf.nx === _n(nx) && r.rd.indexOf(lf.rd) >= 0); }
  if (!d || /^net/.test(d) || (opts && opts.relayed)) return true;
  var l = _link.get(d);
  if (!l || l.nx !== _n(nx)) return true;
  return r.rd.indexOf(l.rd) >= 0;
}
