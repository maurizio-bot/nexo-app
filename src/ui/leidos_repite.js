// F-113 (Ciudad 23-12: 0 a 5 «leído» por corrida que no vuelven): un «leído» va sin confirmación y se daba por salido aunque se perdiera
// (en la cola de Jump, por un Wi-Fi que ya había caído) o la app se cerrara con él pendiente. Quien lee guarda aquí los de los últimos días y
// repite cada uno UNA sola vez cuando se abre un enlace directo con quien lo escribió. Repetido no hace daño: el otro deduplica por tipo+id.
// Archivo nexo_leidos.json (cifrado por el plugin): { nx: [[msgId, cuándo, por dónde ('' = no salió)]] }; lo repetido se quita.
import { storeGuard } from '../vault/carga_segura.js';
import { _normId, _isLanDevice, _isNetDevice } from './ble_ack_shared.js';
import { puedeSalir } from './bloqueo.js';
import { readReceiptsOn } from './chat_state.js';
import { vaultLoadMessages } from '../vault/vault_manager.js';
import { vaultMarcaLeidos, conMeta } from '../vault/vault_quita.js';

var ARCHIVO = 'nexo_leidos.json';
var DIAS_MS = 3 * 86400000, POR_CONTACTO = 100, CONTACTOS = 200;
var ESPERA_MS = 3000;   // tras abrirse el enlace: primero los mensajes
var SUELTOS = 10;       // sin paquete «acks» van de uno en uno: pocos por enlace, el resto en el siguiente
var NX = /^nx[0-9a-z]{8}$/;

function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

// F-223 (dueño 27-12: «si vio el último, también vio los anteriores»): el «leído» de un mensaje mío vale para todos los míos de ANTES en ese chat que ya
// estén entregados, por el orden de MI chat. Uno que no llegó no se toca. Los de un grupo, por miembro (groups.js).
/** La hora que lleva dentro un id de mensaje: la del teléfono que lo escribió. */
export function horaDeId(id) { var m = /^[a-z_]+(\d{13})/.exec(String(id || '')); return m ? Number(m[1]) : 0; }
// Leído con las confirmaciones apagadas: hasta esa hora (del que escribió) mi «leído» no cuenta de los anteriores, tampoco al volver a encenderlas.
// Por persona; lo de los grupos, aparte.
var SUELO = 'nexo_leido_suelo';
function isGroupWire(id) { return /^gm[0-9a-z]+_[0-9a-z]{8}$/.test(String(id || '')); } // = group_media.js, que aquí haría un ciclo al cargar
function _suelos() { try { var o = JSON.parse(localStorage.getItem(SUELO) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
function _kSuelo(nx, id) { return _normId(nx) + (isGroupWire(id) ? '|g' : ''); }
export function calladoHasta(nx, id) { return Number(_suelos()[_kSuelo(nx, id)]) || 0; }
export function notaCallado(nx, id) {
  var o = _suelos(), k = _kSuelo(nx, id), h = horaDeId(id);
  if (!h || !(h > (o[k] || 0))) return;
  o[k] = h; try { localStorage.setItem(SUELO, JSON.stringify(o)); } catch (e) {}
}
/** F-282: ¿le dejé este archivo mío en el buzón y no ha dicho que ya lo bajó? (en grupo, ese miembro) */
export function sinBajar(ack, id, nx) {
  var m = ack && ack._blobOut, r = m && (m.get(id) || m.get(String(id).split('_')[0]));
  if (!r || !(r.expires > Date.now())) return false;
  var st = (r.to && r.to[nx]) || (r.nat === nx ? 'sent' : '');
  return !!st && st !== 'delivered';
}
/** ¿Falta que llegue el archivo de este mensaje mío (solo llegó su aviso)? */
export function faltaArchivo(id, nx, m) {
  var b = typeof window !== 'undefined' && window.bleInterface, a = b && b.ackSystem, r = a && a._blobOut && (a._blobOut.get(id) || a._blobOut.get(String(id).split('_')[0]));
  if (r && !(r.to && r.to[nx] === 'delivered')) return true;
  var g = m && conMeta(m).attachmentMeta; g = g && g.big && g.big.id;
  if (!g) return false;
  var s = b && b.bigFiles && b.bigFiles.state && b.bigFiles.state(g);
  return !(s && s.state === 'done');
}
function _id(m) { return m.msgId || m.messageId || m.id; }
// Los que quedaron mal antes de esta versión: una vez por chat, al abrirlo, y solo lo escrito antes de estrenarla
var REPARA = 'nexo_vistos_rep';
export async function reparaLeidos(cid, lista) {
  var o = {}, nx = _normId(cid), gs = window.bleInterface && window.bleInterface.groups, grupo = !!(gs && gs.isGroup && gs.isGroup(nx));
  try { o = JSON.parse(localStorage.getItem(REPARA) || '{}') || {}; } catch (e) {}
  if (!o.t) o.t = Date.now();
  if ((o.c = o.c || []).indexOf(nx) >= 0 || !lista || lista._nxPend || !lista.length) return lista;
  try {
    var mal = grupo ? gs.reparaVistos(nx) : [];
    var ids = await vaultMarcaLeidos(nx, function(l) {
      var x = l.length - 1;
      while (x >= 0 && !(l[x]._own === true && l[x].status === 'read' && !/^cl\d/.test(_id(l[x])) && (l[x].timestamp || 0) < o.t)) x--; // cl… = la línea de una llamada
      return l.filter(function(m, i) { return mal.indexOf(_id(m)) >= 0 || (i < x && !(grupo && gs.st[_id(m)]) && !faltaArchivo(_id(m), nx, m)); });
    });
    o.c.push(nx); localStorage.setItem(REPARA, JSON.stringify(o));
    return ids.length ? await vaultLoadMessages(nx) : lista;
  } catch (e) { console.warn('[ACUSE] vistos de antes sin arreglar: ' + (e && e.message)); return lista; } // i18n-ok: registro
}
try { if (!localStorage.getItem(REPARA)) localStorage.setItem(REPARA, JSON.stringify({ t: Date.now(), c: [] })); } catch (e) {}

export const ackLeidos = {
  // Llegó su «leído» de id: se marcan él y los de antes en el mismo momento (un solo pintado), y se guardan de una vez
  _leidoHasta(id, ack) {
    var self = this, nx = _normId(ack.from), desde = Number(ack.p) || 0;
    if (!NX.test(nx) || isGroupWire(id)) { self._dispatchStatus(id, 'read', desde); return Promise.resolve(); }
    return vaultMarcaLeidos(nx, function(l) {
      var x = l.findIndex(function(m) { return m._own === true && _id(m) === id; });
      return l.slice(0, Math.max(0, x)).filter(function(m) { return !(desde && (horaDeId(_id(m)) || m.timestamp || 0) <= desde) && !faltaArchivo(_id(m), nx, m); });
    }).catch(function() { return []; }).then(function(ids) {
      self._dispatchStatus(id, 'read');
      ids.forEach(function(x) { self._done.set(x, Date.now()); if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(x, 'read'); });
      if (ids.length) console.log('[ACUSE] «leído» de ' + id + ': ' + ids.length + ' de antes también'); // i18n-ok: registro
    });
  },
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
          if (!e[2] && !readReceiptsOn()) { notaCallado(nx, e[0]); return; } // F-153: apagadas: lo que no llegó a salir ya no sale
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
