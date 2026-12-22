// F-73 (22-12): el PUNTERO de un archivo del buzón de relés, en disco (cifrado en reposo, como los sobres de grupo a la espera) hasta tener el
// archivo guardado. Antes estaba solo en memoria: si la app moría durante la bajada o la espera de un reintento, el archivo no llegaba nunca
// (su clave ya se gastó, y el otro no lo manda otra vez porque sigue en los relés).
import { _normId } from './ble_helpers.js';

var FILE = 'nexo_pend_ptr.json', MAX = 300;
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _de(bi) { return bi._ptrDisco || (bi._ptrDisco = { m: null, cola: Promise.resolve() }); }

/** Lo que había en disco: se lee una vez; mientras no se pueda leer, no se escribe encima. */
function _lee(d) {
  if (d.m) return Promise.resolve(d.m);
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function' || typeof pl.saveToFile !== 'function') return Promise.reject(new Error('sin disco'));
  return Promise.resolve(pl.loadFromFile({ filename: FILE })).then(function(r) {
    var o = null;
    if (r && r.exists && r.content) { try { o = JSON.parse(r.content); } catch (e) {} } // roto: se empieza de nuevo
    d.m = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    return d.m;
  });
}
function _cambia(bi, fn) {
  var d = _de(bi);
  var p = d.cola.then(function() { return _lee(d); }).then(function(m) {
    if (fn(m) === false) return false;
    return Promise.resolve(_pl().saveToFile({ filename: FILE, content: JSON.stringify(m) })).then(function() { return true; });
  }).catch(function(e) { console.warn('[BLOB] Punteros sin guardar: ' + ((e && e.message) || e)); return false; }); // i18n-ok: registro
  d.cola = p;
  return p;
}
/** → true cuando el puntero de j está en el disco. */
export function ptrGuarda(bi, j) {
  var data = Object.assign({}, j.data || {});
  delete data.content; delete data.data; delete data._hecho;
  var e = JSON.parse(JSON.stringify({ d: j.deviceId, s: j.senderUUID, a: j.att, x: data, r: j.ackTo || null, g: j.genv || null, t: j.t0 }));
  return _cambia(bi, function(m) {
    if (!m[j.messageId] && Object.keys(m).length >= MAX) return false;
    m[j.messageId] = e;
  });
}
export function ptrQuita(bi, id) { return _cambia(bi, function(m) { if (!m[id]) return false; delete m[id]; }); }

/** Tras reiniciar (una vez): los que quedaron por bajar vuelven a la cola; el que ya está en su chat se quita. */
export function ptrVuelve(bi) {
  var d = _de(bi);
  if (d.vuelto) return d.vuelto;
  d.vuelto = d.cola.then(function() { return _lee(d); }).then(function(m) {
    return Promise.all(Object.keys(m).map(function(id) {
      var e = m[id];
      if ((bi._blobIn && bi._blobIn.has(id)) || !e || !e.a || !e.a.ptr) return null;
      return window.vaultLoadMessages(_normId(e.g ? e.g.g : e.s)).then(function(l) {
        if ((l || []).some(function(x) { return (x.msgId || x.messageId || x.id) === id; })) return ptrQuita(bi, id);
        console.log('[BLOB] ' + id + ': quedó por bajar antes de cerrar la app: sigo'); // i18n-ok: registro
        bi._blobPointerReceived(e.d, e.s, id, e.a, e.x || {}, e.r || undefined, e.g || undefined);
      });
    }));
  }).catch(function() { d.vuelto = null; }); // no se pudo leer: en la próxima conexión
  return d.vuelto;
}
