// F-24 (#46): la huella de lo que escribí YO en cada chat 1 a 1, guardada APARTE del chat (nexo_mios_<nx>.json, cifrado en reposo como el resto).
// PORQUÉ: si mi teléfono pierde un texto mío (el chat se guardó a medias, no se pudo leer…), el otro lo sigue teniendo, pero no se le puede
// creer sin más: podría devolverme como «mío» algo que nunca escribí. Con la huella (SHA-256 del id y el texto, 96 bits) solo vuelve lo que
// de verdad escribí, y también sé QUÉ perdí. Solo textos (los archivos no llevan huella). Lo que borro sale de aquí: no se pide ni vuelve.
import { _nativePlugin, _safeNativeCall, _normId } from './vault_shared.js';
import { syncFp } from '../core/sync_fp.js';

var MIOS_MAX = 2000, TOPE = 4000, SAVE_MS = 3000, REINTENTO_MS = 5000, NX_RE = /^nx[0-9a-z]{8}$/, REG_RE = /^[0-9a-f]{8}[A-Za-z0-9_-]{16}$/;
var _L = new Map();     // nx → { m: Map(fp → huella) | null (sin leer), p: promesa de lectura, fuera: fps borrados antes de poder leerlo, ed: Map(fp → editTs), t }
var _fila = new Map();  // nx → apuntes en fila

function _file(nx) { return 'nexo_mios_' + nx + '.json'; }
function _st(nx) { var e = _L.get(nx); if (!e) { e = { m: null, p: null, fuera: new Set(), ed: new Map(), t: null }; _L.set(nx, e); } return e; }
// Lectura que falla = null (no se pisa el archivo: se vuelve a intentar la próxima vez); un archivo que no es JSON se rehace
function _carga(nx) {
  var e = _st(nx), pl = _nativePlugin();
  if (e.m || !pl) return Promise.resolve(e.m);
  if (!e.p) {
    e.p = _safeNativeCall(pl, 'loadFromFile', { filename: _file(nx) }).then(function(r) {
      var m = new Map(), o = null;
      try { o = r && r.exists && r.content ? JSON.parse(r.content) : null; } catch (x) { o = null; }
      ((o && Array.isArray(o.h)) ? o.h : []).forEach(function(s) { if (typeof s === 'string' && REG_RE.test(s)) m.set(s.slice(0, 8), s.slice(8)); });
      e.p = null; e.m = m;
      if (e.fuera.size) { e.fuera.forEach(function(fp) { m.delete(fp); }); e.fuera.clear(); _guarda(nx); }
      return m;
    }, function(err) { e.p = null; console.warn('[VaultManager] huellas de lo mío con ' + nx + ' sin leer (' + ((err && err.message) || err) + '): no se pisan'); return null; }); // i18n-ok: registro
  }
  return e.p;
}
function _guarda(nx, ms) {
  var e = _st(nx);
  if (e.t) return;
  e.t = setTimeout(function() { _vuelca(nx); }, ms || SAVE_MS);
}
function _vuelca(nx) {
  var e = _st(nx), pl = _nativePlugin(), out = [];
  if (e.t) { clearTimeout(e.t); e.t = null; }
  if (!pl || !e.m) return;
  while (e.m.size > TOPE) e.m.delete(e.m.keys().next().value);
  e.m.forEach(function(h, fp) { out.push(fp + h); });
  _safeNativeCall(pl, 'saveToFile', { filename: _file(nx), content: JSON.stringify({ v: 1, h: out }) })
    .then(function(r) { if (r && r.frozen) _guarda(nx, REINTENTO_MS); }, function() { _guarda(nx, REINTENTO_MS); }); // sin guardar: otra vez
}
// Al ocultarse la app (Android puede cerrarla) lo que esperaba se guarda ya
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function() {
  if (document.visibilityState === 'hidden') _L.forEach(function(e, nx) { if (e.t) _vuelca(nx); });
});
function _huella(id, txt) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(id) + '\u0000' + txt)).then(function(b) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(b).subarray(0, 12))).replace(/\+/g, '-').replace(/\//g, '_');
  });
}
/** Apunta lo mío del chat (items de la sincronía: { fp, id, ts, m, txt }; m null = borrado por mí; txt = su texto, o null si no lleva huella). */
export function miosApunta(contactNexoId, items) {
  var nx = _normId(contactNexoId);
  if (!NX_RE.test(nx)) return Promise.resolve(false);
  var p = (_fila.get(nx) || Promise.resolve()).then(function() { return _carga(nx); }).then(function(m) {
    if (!m) return false;
    var e = _st(nx), nuevos = [], cambia = false;
    // Las huellas de los MIOS_MAX más nuevos (por la hora del id); la de uno más viejo que sigue en el chat no hace falta. Las de los que ya
    // no están (perdidos) se quedan: son justo las que sirven.
    var mios = items.filter(function(x) { return x.m && !x.m.deleted && x.m._own === true && x.txt; });
    if (mios.length > MIOS_MAX) {
      mios.sort(function(a, b) { return b.ts - a.ts; });
      mios.slice(MIOS_MAX).forEach(function(x) { if (m.delete(x.fp)) cambia = true; });
      mios.length = MIOS_MAX;
    }
    items.forEach(function(x) {
      if ((!x.m || x.m.deleted) && m.delete(x.fp)) cambia = true;
    });
    mios.forEach(function(x) {
      var ed = x.m.edited ? (Number(x.m.editTs) || 1) : 0; // lo editado se vuelve a apuntar (una vez por edición y sesión)
      if (!m.has(x.fp) || (ed && e.ed.get(x.fp) !== ed)) nuevos.push([x, ed]);
    });
    nuevos.sort(function(a, b) { return a[0].ts - b[0].ts; });
    return Promise.all(nuevos.map(function(y) {
      return _huella(y[0].id, y[0].txt).then(function(h) { return [y[0].fp, h, y[1]]; });
    })).then(function(l) {
      l.forEach(function(y) { if (e.quit && e.quit.has(y[0])) return; if (y[2]) e.ed.set(y[0], y[2]); if (m.get(y[0]) !== y[1]) { m.set(y[0], y[1]); cambia = true; } });
      if (cambia) _guarda(nx);
      return cambia;
    });
  }).catch(function() { return false; });
  _fila.set(nx, p);
  return p;
}
/** Lo borré yo: ni se pide ni vuelve (aunque la lista de marcas de borrado ya no lo recuerde). */
export function miosQuita(contactNexoId, msgId) {
  var nx = _normId(contactNexoId), fp = syncFp(msgId);
  if (!NX_RE.test(nx)) return;
  var e = _st(nx);
  (e.quit = e.quit || new Set()).add(fp); // un apunte en marcha no lo vuelve a poner
  if (e.m) { if (e.m.delete(fp)) _guarda(nx); return; }
  e.fuera.add(fp); _carga(nx);
}
/** De estas huellas (las que el otro tiene y yo no), cuáles son de textos que escribí yo. */
export function miosPerdidos(contactNexoId, fps) {
  return _carga(_normId(contactNexoId)).then(function(m) { return m ? fps.filter(function(fp) { return m.has(fp); }) : []; });
}
/** ¿Escribí yo exactamente esto? */
export function miosEsMio(contactNexoId, fp, id, txt) {
  return _carga(_normId(contactNexoId)).then(function(m) {
    var h = m && m.get(fp);
    return h ? _huella(id, txt).then(function(x) { return x === h; }) : false;
  });
}
/** F-90: contacto eliminado: fuera todas sus huellas. */
export function miosOlvida(contactNexoId) {
  var nx = _normId(contactNexoId), e = _L.get(nx), pl = _nativePlugin();
  if (e && e.t) clearTimeout(e.t);
  _L.delete(nx); _fila.delete(nx);
  if (pl && NX_RE.test(nx)) _safeNativeCall(pl, 'deleteFile', { filename: _file(nx) }).catch(function() {});
}
