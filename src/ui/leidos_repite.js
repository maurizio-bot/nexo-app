// F-113 (Ciudad 23-12: 0 a 5 «leído» por corrida que no vuelven): un «leído» va sin confirmación y se daba por salido aunque se perdiera
// (en la cola de Jump, por un Wi-Fi que ya había caído) o la app se cerrara con él pendiente. Quien lee guarda aquí los de los últimos días y
// repite cada uno UNA sola vez cuando se abre un enlace directo con quien lo escribió. Repetido no hace daño: el otro deduplica por tipo+id.
// Archivo nexo_leidos.json (cifrado por el plugin): { nx: [[msgId, cuándo, por dónde ('' = no salió)]] }; lo repetido se quita.
import { storeGuard } from '../vault/carga_segura.js';
import { _normId, _isLanDevice, _isNetDevice } from './ble_ack_shared.js';
import { puedeSalir } from './bloqueo.js';
import { readReceiptsOn } from './chat_state.js';

var ARCHIVO = 'nexo_leidos.json';
var DIAS_MS = 3 * 86400000, POR_CONTACTO = 100, CONTACTOS = 200;
var ESPERA_MS = 3000;   // tras abrirse el enlace: primero los mensajes
var SUELTOS = 10;       // sin paquete «acks» van de uno en uno: pocos por enlace, el resto en el siguiente
var NX = /^nx[0-9a-z]{8}$/;

function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

export const ackLeidos = {
  _lrCarga() {
    var self = this;
    if (self._lrListo) return self._lrListo;
    self._lr = new Map(); self._lrRep = new Set(); self._lrT = new Map();
    self._lrGuarda = storeGuard(ARCHIVO, function() { self._lrSalva(); });
    self._lrListo = self._lrGuarda.load(_plugin(), function(o) {
      var corte = Date.now() - DIAS_MS;
      if (o && typeof o === 'object') Object.keys(o).forEach(function(nx) {
        if (!NX.test(nx) || !Array.isArray(o[nx])) return;
        var ahora = self._lr.get(nx), m = new Map();
        o[nx].forEach(function(e) {
          if (!Array.isArray(e) || typeof e[0] !== 'string' || !(e[1] > corte) || self._lrRep.has(e[0])) return;
          if (!e[2] && !readReceiptsOn()) return; // F-153: apagadas: lo que no llegó a salir ya no sale
          m.set(e[0], { at: e[1], via: String(e[2] || '') });
          // Se cerró la app con él sin salir: vuelve a los pendientes (ble_ack_rcpt), que lo mandan por el camino que haya
          if (!e[2] && !(ahora && ahora.has(e[0]))) self._rcptNote(nx, 'read_receipt', e[0], null, false);
        });
        if (ahora) ahora.forEach(function(e, id) { m.set(id, e); });
        if (m.size) self._lr.set(nx, m);
      });
    });
    return self._lrListo;
  },
  // Sale (o lo intenta) un «leído»: queda apuntado. via '' = aún no salió
  _lrNota(nexoId, msgId, via) {
    var nx = _normId(nexoId);
    if (!NX.test(nx) || !msgId) return;
    this._lrCarga();
    if (this._lrRep.has(msgId)) return; // es la repetición: no se apunta otra vez
    var m = this._lr.get(nx), e = m && m.get(msgId);
    if (e && (!via || e.via === via)) return;
    if (!m) m = new Map();
    m.set(msgId, { at: Date.now(), via: via || '' });
    while (m.size > POR_CONTACTO) m.delete(m.keys().next().value);
    this._lr.delete(nx); this._lr.set(nx, m); // el más reciente, al final
    while (this._lr.size > CONTACTOS) this._lr.delete(this._lr.keys().next().value);
    this._lrSalvaPronto();
  },
  _lrVia(deviceId, routeTo) { return routeTo ? 'jump' : _isLanDevice(deviceId) ? 'lan' : _isNetDevice(deviceId) ? 'net' : 'bt'; },
  _lrQuita(nx, msgId) { var m = this._lr && this._lr.get(nx); if (m && m.delete(msgId)) { if (!m.size) this._lr.delete(nx); this._lrSalvaPronto(); } },
  _lrSalvaPronto() {
    var self = this;
    if (!self._lrS) self._lrS = setTimeout(function() { self._lrS = null; self._lrSalva(); }, 400); // antes que notify.js quite el «no leído» del disco (1 s)
  },
  _lrSalva() {
    var p = _plugin(), corte = Date.now() - DIAS_MS, o = {};
    if (!p || typeof p.saveToFile !== 'function' || (this._lrGuarda && this._lrGuarda.hold())) return;
    this._lr.forEach(function(m, nx) {
      m.forEach(function(e, id) { if (e.at < corte) m.delete(id); });
      if (m.size) o[nx] = Array.from(m, function(x) { return [x[0], x[1].at, x[1].via]; });
    });
    try { Promise.resolve(p.saveToFile({ filename: ARCHIVO, content: JSON.stringify(o) })).catch(function() {}); } catch (e) {}
  },
  // Se abrió un enlace directo con ese contacto (Wi-Fi, internet en línea o Bluetooth)
  repiteLeidos(nexoId) {
    var self = this, nx = _normId(nexoId);
    if (!NX.test(nx)) return;
    var desde = Date.now();
    self._lrCarga().then(function() {
      if (self._lrT.has(nx) || !self._lr.has(nx)) return;
      self._lrT.set(nx, setTimeout(function() { self._lrT.delete(nx); self._lrRepite(nx, desde); }, ESPERA_MS));
    });
  },
  _lrRepite(nx, desde) {
    var self = this, m = self._lr.get(nx), camino = self._rcptPath(nx);
    if (!m || !camino || camino.route || !readReceiptsOn()) return 0;
    var via = self._lrVia(camino.dev), espera = self._rcpt && self._rcpt.get(nx), junta = self._ackBatchOk(camino.dev, nx), ids = [];
    if (via === 'net' && !(self.ble && self.ble.net && (typeof self.ble._netLlego === 'function' ? self.ble._netLlego(nx) : self.ble.net.canReach(nx)))) return 0; // solo su buzón, o internet prestado por Bluetooth: no es un enlace directo
    m.forEach(function(e, id) {
      // Lo que salió con este enlace ya abierto no se perdió por él; lo de internet ya quedó guardado en el relé; lo pendiente ya reintenta solo
      if (e.at >= desde || !e.via || (via === 'net' && e.via === 'net') || (espera && espera.has('read_receipt:' + id)) || !puedeSalir(nx, id)) return;
      if (junta || ids.length < SUELTOS) ids.push(id);
    });
    if (!ids.length) return 0;
    console.log('[ACUSE] ' + ids.length + ' «leído» para ' + nx + ' repetidos una vez por ' + camino.via); // i18n-ok: registro
    ids.forEach(function(id) {
      m.delete(id); self._lrRep.add(id);
      if (self._lrRep.size > 2000) self._lrRep.delete(self._lrRep.values().next().value);
      self.sendReadReceipt(camino.dev, id);
    });
    if (!m.size) self._lr.delete(nx);
    self._lrSalvaPronto();
    return ids.length;
  }
};
