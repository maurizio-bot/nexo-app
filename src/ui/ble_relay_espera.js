/**
 * ble_relay_espera.js — cuándo vuelve a salir lo que este puente guarda y nadie confirmó (S24, 26-12: 4 mensajes de otros, 30 salidas cada uno
 * en un día). La espera de ble_relay (_hopFail) es del CAMINO: tope de 10 min y vuelta a 15 s en cuanto ese camino entrega otra cosa. Aquí, además,
 * cada mensaje lleva la suya: 15 s, 30 s, 1, 2, 4… min, hasta 2 h; no la borra lo que se entregue de otros.
 *  - La primera vez sale al momento, sin esperar por lo viejo que ese camino no confirma.
 *  - En cuanto algo cambia sale sin esperar a su turno: enlace nuevo con quien toca, otro camino, o llega algo de la app del destino.
 *  - Con un enlace que va y viene, cada salida por cambio que no confirma aparta la siguiente (15 s, 30 s… hasta 30 min); tras 1 h, otra vez al momento.
 * En el elemento de la cola (se guardan con ella): fn = veces sin confirmar, ft = cuándo fue la última, fh = por qué camino, fc = seguidas por cambio.
 */
import { HOP_FAIL_BASE_MS } from './ble_relay_conf.js';

export var ESPERA_MAX_MS = 2 * 3600000, CAMBIO_MAX_MS = 30 * 60000, CAMBIO_OLVIDA_MS = 3600000;
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _cual(hop) { var m = /^(lan|net)/i.exec(String(hop.deviceId)); return (hop.direct ? '' : _nid(hop.via)) + '|' + (m ? m[1].toLowerCase() : 'bt'); }
export function esperaMs(n) { return Math.min(ESPERA_MAX_MS, HOP_FAIL_BASE_MS * Math.pow(2, Math.max(0, n - 1))); }

export const ESPERA = {
  // Enlace que queda listo con nx
  _enlazo(nx) { var m = this._enlaces || (this._enlaces = new Map()); m.delete(nx); m.set(nx, Date.now()); if (m.size > 300) m.delete(m.keys().next().value); },

  // '' = le toca (si el camino no espera) · 'ya' = sale sin mirar la espera del camino · 'no' = todavía no
  _turno(item, hop) {
    if (item.kind === 'pkt' && !item.reliable) return '';
    if (!item.fn) return item.tries ? '' : 'ya';
    var now = Date.now(), b = this.ble, pasa;
    if (item.ft > now) item.ft = now; // la hora del teléfono se atrasó
    pasa = now - item.ft;
    var cambio = item.fh !== _cual(hop) || ((this._enlaces && this._enlaces.get(_nid(hop.direct ? item.dst : hop.via))) || 0) > item.ft ||
      !!(b && typeof b._appOidaDesde === 'function' && b._appOidaDesde(item.dst, item.ft));
    if (cambio && (!item.fc || pasa >= Math.min(CAMBIO_MAX_MS, esperaMs(item.fc)))) { item._cambio = true; return 'ya'; }
    return pasa >= esperaMs(item.fn) ? '' : 'no';
  },
  // Salió y nadie confirmó
  _turnoFalla(item, hop) {
    var now = Date.now();
    item.fc = item._cambio ? (item.ft && now - item.ft >= CAMBIO_OLVIDA_MS ? 1 : (item.fc || 0) + 1) : (item.fc || 0);
    delete item._cambio;
    item.fn = (item.fn || 0) + 1; item.ft = now; item.fh = _cual(hop);
    this._saveQueue();
    return esperaMs(item.fn);
  },
};
