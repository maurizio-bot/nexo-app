// Seguridad 07-12 (rqvisto.js; plan de ataque, DoS «seen de rq»): el freno y el registro de «ya visto» de las búsquedas de camino ('rq')
// del puente Jump, aparte de ble_relay.js (métodos de BleRelay).
import { RQ_PER_LINK_MIN, RQ_TOTAL_MIN, RQ_SEEN_MAX } from './ble_relay_conf.js';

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
