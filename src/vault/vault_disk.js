// S-29 (22-12, diag. del dueño: archivo con ✓✓ que el otro ya no tenía): ¿está de verdad en el DISCO? El mensaje cuenta también su adjunto, que va
// en su propio archivo: antes se daba el ✓✓ sin esperarlo y, si no se pudo escribir, solo quedaba en memoria.
import { _safeNativeCall } from './vault_shared.js';

var _escr = new Map(); // cid → Map(archivo → promesa de true/false), en curso o fallidas

// pend: lo que sigue en memoria (archivo → contenido) hasta que se escribe
export function attSave(plugin, cid, ref, payload, pend) {
  var p = _safeNativeCall(plugin, 'saveToFile', { filename: ref, content: payload }).then(function(r) {
    // Auditoría #6: durante «pasar la cuenta» saveToFile resuelve {frozen:true} SIN escribir → NO darlo por guardado (si no, se borraría la
    // copia en memoria y el adjunto se perdería si la migración falla). Se mantiene pendiente.
    if (r && r.frozen) return false;
    delete pend[ref]; return true;
  }, function(e) { console.warn('[VaultManager] No se pudo guardar adjunto', ref, e && e.message); return false; });
  return attNota(cid, ref, p);
}
// p: promesa de true/false de una escritura de ref que ya va en marcha
export function attNota(cid, ref, p) {
  var by = _escr.get(cid); if (!by) _escr.set(cid, by = new Map());
  by.set(ref, p);
  p.then(function(ok) { if (ok && by.get(ref) === p) by.delete(ref); });
  return p;
}
export function attOlvida(ref) { _escr.forEach(function(by) { by.delete(ref); }); } // su mensaje se borró
// ¿Falta en el disco? La app pudo morir con el mensaje ya guardado y su archivo no. (si no se puede mirar: no se sabe → no falta)
export function attFalta(plugin, ref, pend) {
  if (!plugin || typeof plugin.listFiles !== 'function' || ref in pend) return Promise.resolve(false);
  return _safeNativeCall(plugin, 'listFiles', {}).then(function(r) { return !!(r && Array.isArray(r.files)) && r.files.indexOf(ref) < 0; }, function() { return false; });
}
// El adjunto de UN mensaje (otro que no se pueda escribir no deja sin ✓✓ al resto del chat): espera si se está escribiendo; si falló, otra vez
// (si otro camino ya lo escribió, no está en pend)
export function attDurable(plugin, cid, ref, pend) {
  var by = _escr.get(cid), p = by && by.get(ref);
  if (!p) return ref in pend && plugin ? attSave(plugin, cid, ref, pend[ref], pend) : attFalta(plugin, ref, pend).then(function(f) { return !f; });
  return p.then(function(ok) {
    if (ok) return true;
    if (!(ref in pend)) { by.delete(ref); return true; }
    return plugin ? attSave(plugin, cid, ref, pend[ref], pend) : false;
  });
}

var _helado = false; // «pasar la cuenta» en marcha: saveToFile contesta {frozen:true} sin escribir
export function discoSave(plugin, filename, content) {
  return _safeNativeCall(plugin, 'saveToFile', { filename: filename, content: content }).then(function(r) { _helado = !!(r && r.frozen); return r; });
}
// El historial ya se escribió: ¿de verdad, y con el adjunto de msgId?
export function msgDurable(plugin, cid, msgs, msgId, archivo, pend) {
  if (_helado) return false;
  if (!msgId) return true;
  var m = (msgs || []).find(function(x) { return x.msgId === msgId; });
  if (m && !m.attachmentRef) return true; // sin archivo aparte
  return attDurable(plugin, cid, m ? m.attachmentRef : archivo(msgId), pend);
}
