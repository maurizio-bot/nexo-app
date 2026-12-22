// S-29 (22-12, diag. del dueño: archivo con ✓✓ que el otro ya no tenía): ¿está de verdad en el DISCO? El mensaje cuenta también su adjunto, que va
// en su propio archivo: antes se daba el ✓✓ sin esperarlo y, si no se pudo escribir, solo quedaba en memoria.
import { _safeNativeCall } from './vault_shared.js';

var _escr = new Map(); // cid → Map(archivo → promesa de true/false), en curso o fallidas

// pend: lo que sigue en memoria (archivo → contenido) hasta que se escribe
export function attSave(plugin, cid, ref, payload, pend) {
  var by = _escr.get(cid); if (!by) _escr.set(cid, by = new Map());
  var p = _safeNativeCall(plugin, 'saveToFile', { filename: ref, content: payload }).then(function(r) {
    // Auditoría #6: durante «pasar la cuenta» saveToFile resuelve {frozen:true} SIN escribir → NO darlo por guardado (si no, se borraría la
    // copia en memoria y el adjunto se perdería si la migración falla). Se mantiene pendiente.
    if (r && r.frozen) return false;
    delete pend[ref]; return true;
  }, function(e) { console.warn('[VaultManager] No se pudo guardar adjunto', ref, e && e.message); return false; });
  by.set(ref, p);
  p.then(function(ok) { if (ok && by.get(ref) === p) by.delete(ref); });
  return p;
}
// Los adjuntos de este chat: espera los que se están escribiendo; los que fallaron, otra vez (si otro camino ya lo escribió, no está en pend)
export function attDurable(plugin, cid, pend) {
  var by = _escr.get(cid);
  if (!by || !by.size) return Promise.resolve(true);
  return Promise.all(Array.from(by.entries()).map(function(e) {
    return e[1].then(function(ok) {
      if (ok) return true;
      if (!(e[0] in pend)) { by.delete(e[0]); return true; }
      return plugin ? attSave(plugin, cid, e[0], pend[e[0]], pend) : false;
    });
  })).then(function(l) { return l.every(function(x) { return x === true; }); });
}
