/**
 * ble_relay_freno.js — F-210 (dueño 27-12): lo que el puente (ble_relay.js) deja para después de una llamada y lo que no hace nunca.
 *  - En llamada (ble_freno.js): no busca camino para lo viejo ni para otros, no abre conexiones de paso y no repite un envío a quien tiene la
 *    app dormida o no contesta. A quien pregunta le contesta lo que ya sabe y pasa la pregunta a los vecinos ya conectados.
 *  - Siempre: un mensaje MÍO que otro puente me devuelve no se guarda ni se reenvía como ajeno, no se le devuelve a su dueño aunque haya
 *    cambiado de dirección Bluetooth, y al mismo desconocido visto por dos direcciones (mismo código) se le abre una sola conexión.
 */
import { passEnCurso } from './ble_relay_pass.js';

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }

export var URGE_MS = 25000; // menos que el reloj de 30 s de ble_relay._periodic: así la búsqueda sale en cada vuelta
export const FRENO = {
  _urge(nx) { var b = this.ble; return !!(b && typeof b._frenoUrge === 'function' && b._frenoUrge(nx)); },
  _frena(que, nx, extra, ajeno) { var b = this.ble; return !!(b && typeof b._frenoEspera === 'function' && b._frenoEspera(que, nx, extra, ajeno)); },
  _frenaPara(nx, ajeno) { var b = this.ble; return !!(b && typeof b._frenoPara === 'function' && b._frenoPara(nx, ajeno)); },

  // ¿Repetir este envío espera? Solo el que ya salió una vez y nadie confirmó: el primero de cada mensaje y las ✓✓ de paso salen siempre
  _frenaCola(item, hop, fw) {
    var b = this.ble, mio = item.origin === this.me();
    if (!item.tries || (item.kind === 'pkt' && !item.reliable) || typeof b._appDuerme !== 'function' || (mio && b._frenoEsNuevo(item.id))) return false;
    var calla = hop.direct && fw && fw.n >= 2 && !b._appOidaDesde(item.dst, fw.at);
    return (calla || b._appDuerme(item.dst)) && this._frena('puente', item.dst, null, !mio);
  },

  // ¿Eso que me dan para otro es mío? null = no. sigo: lo tengo apuntado hasta su ✓✓ (ble_jump_send), así que el otro puente ya puede soltarlo;
  // si no lo tengo (cuenta recuperada, borrado aquí), ni se guarda ni se confirma: que lo conserve él
  _mioDePaso(id, from, to, deviceId) {
    var b = this.ble, dentro = typeof b.sxInnerId === 'function' && b.sxInnerId(id), mid = dentro || id, ro = b._relayedOut && b._relayedOut.get(mid);
    if (ro && ro.nx !== to) ro = null;
    if (_nid(from) !== this.me() && !dentro && !ro) return null;
    var sigo = !!ro || !!(b.ackSystem && typeof b.ackSystem.isDone === 'function' && b.ackSystem.isDone(mid));
    console.log('[JUMP] ' + id + ' para ' + to + ' es mío y me lo devuelven: no se guarda ni se reenvía' + (sigo ? '' : ' (que lo conserve quien lo trae)')); // i18n-ok: registro
    // ese puente no llega: se mira ya por dónde sale
    if (ro && typeof b._bridgeCheck === 'function') { var via = this._dueno(deviceId); setTimeout(function() { b._bridgeCheck(mid, to, via, 1); }, 0); }
    return { sigo: sigo };
  },
  // Nunca a quien lo trajo ni a quien lo escribió (por su dirección o, si cambió, por quién es)
  _vuelveAtras(item, hop) {
    if (item.prev && _mac(hop.deviceId) === item.prev) return true;
    var nx = item.prev && this._dueno(hop.deviceId);
    return !!nx && (nx === item.origin || nx === item.prevNx);
  },

  // El mismo desconocido por otra de sus direcciones: el mismo código rotativo, ya enlazado o conectando
  _repetido(a) {
    var self = this, si = false;
    if (a && a.tok) this.transient.forEach(function(t) { if (t.tok === a.tok && _mac(t.deviceId) !== _mac(a.deviceId) && (self._isReady(t.deviceId) || passEnCurso(self, t))) si = true; });
    return si;
  },
  _unoPorCodigo(l) {
    var self = this, v = new Set();
    return l.filter(function(a) { if (self._repetido(a) || (a.tok && v.has(a.tok))) return false; v.add(a.tok); return true; });
  },
};
