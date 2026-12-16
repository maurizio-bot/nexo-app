// Seguridad 07-12 (rqvisto.js; plan de ataque, DoS «seen de rq»): el freno y el registro de «ya visto» de las búsquedas de camino ('rq')
// del puente Jump, aparte de ble_relay.js (métodos de BleRelay).
import { RQ_PER_LINK_MIN, RQ_TOTAL_MIN, RQ_SEEN_MAX, CONNECT_DEDUP_MS } from './ble_relay_conf.js';

function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); } // como ble_relay.js

export const RQ_FRENO = {
  // Seguridad 07-12 (rqvisto.js): las búsquedas van en SU registro de «ya visto» (antes en `seen`: miles de `rq` sacaban de ahí los
  // mensajes y flujos de paso ya vistos y una copia repetida volvía a pasar por el puente)
  _rqSeenHas(id) { return !!(this._rqSeen && this._rqSeen.has(id)); },
  _rqSeenAdd(id) {
    var m = this._rqSeen || (this._rqSeen = new Map());
    m.delete(id); m.set(id, Date.now());
    while (m.size > RQ_SEEN_MAX) m.delete(m.keys().next().value);
  },
  _rqRateOk(deviceId) {
    var now = Date.now(), k = _mac(deviceId) || String(deviceId || ''), m = this._rqRate || (this._rqRate = new Map());
    // Seguridad 07-12 (rqvisto.js): además del freno por enlace, uno de TODOS juntos: el Bluetooth de un atacante cambia de dirección y
    // pasadas 200 se olvidaba el freno de las primeras (antes: 6000 búsquedas en un minuto desde 300 direcciones, todas atendidas)
    var g = this._rqTot || (this._rqTot = { t: now, n: 0 });
    if (now - g.t >= 60000) { g.t = now; g.n = 0; }
    if (g.n >= RQ_TOTAL_MIN) return false;
    var l = (m.get(k) || []).filter(function(t) { return now - t < 60000; });
    if (l.length >= RQ_PER_LINK_MIN) { m.set(k, l); return false; }
    l.push(now); m.set(k, l);
    if (m.size > 200) m.delete(m.keys().next().value);
    g.n++; this._rqAtendidas = (this._rqAtendidas || 0) + 1;
    return true;
  }
};

// S13 (P-11, 3464): tope GLOBAL de los mapas que un atacante puede llenar inventando NXID/ids (antes solo TTL). Al llegar al tope cae la entrada
// MÁS VIEJA que no sea de un contacto (protege(k, v, ctx)); si todas lo son, cae la más vieja. Las altas de siempre no cambian (clave que ya está = se reemplaza).
export var NEARBY_MAX = 300, DISC_MAX = 300, RQFROM_MAX = 300;
export function esContacto(k, v, relay) { var b = relay && relay.ble; return !!(b && typeof b._isKnownSender === 'function' && b._isKnownSender(k)); }
export function setTope(map, key, val, max, protege, ctx) {
  if (!map.has(key) && map.size >= max) {
    var vic = null, vts = Infinity, pro = null, pts = Infinity;
    map.forEach(function(v, k) { var ts = typeof v === 'number' ? v : ((v && v.ts) || 0); if (protege && protege(k, v, ctx)) { if (ts < pts) { pts = ts; pro = k; } } else if (ts < vts) { vts = ts; vic = k; } });
    map.delete(vic !== null ? vic : pro);
  }
  map.set(key, val);
  return map;
}
// S26-mapas (16-12): topes de los demás mapas de ble_relay (los llenaban vecinos/destinos inventados; antes solo TTL o nada). Expulsar solo olvida: se redescubre.
export var MAPAS_MAX = { disc: 200, conn: 100, direct: 200, routes: 300, want: 300, capable: 500 };
export function setAddTope(set, x, max, protege, ctx) { // Set (orden de alta): al tope cae el más viejo que no sea contacto
  if (!set.has(x) && set.size >= max) { var vic = null; set.forEach(function(k) { if (vic === null && !(protege && protege(k, null, ctx))) vic = k; }); if (vic === null) vic = set.values().next().value; set.delete(vic); }
  set.add(x);
}
export function llenoProtegido(map, key, max, protege) { // ¿está lleno y TODO es protegido (nada que se pueda echar sin dañar)? Entonces no se inserta
  if (map.has(key) || map.size < max) return false; var todo = true; map.forEach(function(v, k) { if (!protege(k, v)) todo = false; }); return todo;
}
export function connFresco(k, v) { return Date.now() - v < CONNECT_DEDUP_MS; } // un connect dentro de su ventana de dedup
