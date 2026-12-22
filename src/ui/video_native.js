/**
 * NEXO — Puente a la recodificación NATIVA de vídeo (P3·F3, plugin Kotlin PluginVideo.kt, Media3 Transformer).
 * PORQUÉ: la previa 240p y el HD 720p se hacían reproduciendo el vídeo en tiempo real en un canvas (MediaRecorder): «Preparando
 * vídeo…» duraba lo que el vídeo. El códec de hardware lo hace en una fracción. Aquí solo va el puente; video_tools.js lo usa y, si
 * no hay nativo o falla, cae al canvas de siempre DICIÉNDOLO (report.nativo/why + contador consultable en window.__nexoVideoNative;
 * c4: nunca silencioso). Mismo contrato de salida que el canvas. Lo que sale del nativo pasa por el limpiador (c1): Media3 conserva
 * la ubicación del original; si no se puede limpiar, se descarta y cae al canvas (que no copia metadatos).
 */
import { cleanVideoBlob } from './video_clean.js';

var CHUNK = 768 * 1024;      // la entrada va al plugin en trozos (un mensaje de 100 MB reventaría el puente)
var stats = { ok: 0, fallo: 0, sinNativo: 0, porCodigo: {}, ultimo: null };
try { if (typeof window !== 'undefined') window.__nexoVideoNative = stats; } catch (e) {}

/** Contadores consultables (también en window.__nexoVideoNative): ok, fallo, sinNativo, porCodigo{código:n}, ultimo. */
export function videoNativeStats() { return stats; }

function plugin() {
  var bi = typeof window !== 'undefined' && window.bleInterface, p = bi && bi.nativePlugin;
  return p && typeof p.transcodeVideo === 'function' && typeof p.transcodePut === 'function' ? p : null;
}
export function nativeTranscodeAvailable() { return !!plugin(); }

var _cur = null; // { id, cancelled }
/** r2 (8): tope de espera de la página = duración×4 + 180 s. Misma regla que VideoPlan.pageWatchdogMs (Kotlin: cada pasada espera
 *  duración×2 + 60 s, dos pasadas = ×4 + 120 s, y la página suma 60 s de margen para subir la entrada): la página nunca se rinde antes
 *  que el teléfono. Si cambias una, cambia la otra (VideoPlanTest.topesDeEspera y videonativo.js r2_8 lo vigilan). */
export function watchdogMs(durSec) { return Math.round(durSec * 1000) * 4 + 180000; }

/** Cancela de verdad UNA recodificación (r2 7: por id; la del teléfono se corta y borra sus archivos de caché; la de otro vídeo no se
 *  toca). Sin id cancela la que esta página tiene en curso, si la hay. */
export function cancelNativeTranscode(id) {
  var p = typeof window !== 'undefined' && window.bleInterface && window.bleInterface.nativePlugin;
  var tid = id || (_cur && _cur.id) || '';
  if (_cur && (!id || _cur.id === id)) _cur.cancelled = true;
  if (tid && p && typeof p.cancelTranscode === 'function') { try { return Promise.resolve(p.cancelTranscode({ id: tid })).catch(function() {}); } catch (e) {} }
  return Promise.resolve();
}

function b64Of(blob) {
  return new Promise(function(resolve, reject) {
    var r = new FileReader();
    r.onload = function() { resolve(String(r.result).split(',')[1] || ''); };
    r.onerror = function() { reject(new Error('lectura')); };
    r.readAsDataURL(blob);
  });
}
function blobOfB64(b64, mime) {
  var bin = atob(b64), n = bin.length, a = new Uint8Array(n);
  for (var i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: mime });
}
function codeOf(e) { return String((e && (e.code || e.errorCode)) || (e && e.message) || 'DESCONOCIDO').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 24) || 'DESCONOCIDO'; }

/**
 * Intenta la previa nativa. Resuelve:
 *  - { res }: resultado con el contrato de _makeVideoPreview (Blob con .thumb y .hd, o {tooLong, duration}),
 *  - { fail: 'sin_nativo' | 'nativo_fallo:<código>' }: hay que usar el canvas (ya contado y anotado en rep).
 * lim: { maxSeconds, previewSide, hdSide, hdDirectBytes, hdReencodeBps, hdTargetBytes }.
 */
export function nativePreview(blob, knownDuration, lim, rep) {
  var pl = plugin();
  if (!pl) { stats.sinNativo++; stats.ultimo = 'sin_nativo'; rep.nativo = 'sin_nativo'; rep.why = 'sin_nativo'; return Promise.resolve({ fail: 'sin_nativo' }); }
  var job = { id: 'v' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), cancelled: false }, t0 = Date.now();
  _cur = job; rep.nativoId = job.id; // quien llama puede cancelar ESTE trabajo con cancelNativeTranscode(rep.nativoId)
  var fail = function(e) {
    var c = codeOf(e);
    job.cancelled = true; // r2 (6): ningún trozo más a la entrada de un trabajo que ya falló
    stats.fallo++; stats.porCodigo[c] = (stats.porCodigo[c] || 0) + 1; stats.ultimo = c;
    rep.nativo = 'nativo_fallo:' + c; rep.why = rep.nativo;
    console.warn('[VIDEO] Previa nativa falló (' + c + ', ' + (e && e.message || '') + '): se usa el canvas');
    try { pl.cancelTranscode && pl.cancelTranscode({ id: job.id }); } catch (x) {} // borra lo que haya quedado en la caché
    if (_cur === job) _cur = null;
    return { fail: rep.nativo };
  };
  var watchdog = null;
  var guard = new Promise(function(_, rej) { watchdog = setTimeout(function() { rej({ code: 'TIMEOUT' }); }, lim.watchdogMs || watchdogMs(knownDuration || lim.maxSeconds)); });
  var work = (function put(off) {
    if (job.cancelled) return Promise.reject({ code: 'CANCELADO' });
    if (off >= blob.size && off > 0) return Promise.resolve();
    return b64Of(blob.slice(off, off + CHUNK)).then(function(d) { return pl.transcodePut({ id: job.id, data: d, first: off === 0 }); }).then(function() { return put(off + CHUNK); });
  })(0).then(function() {
    return pl.transcodeVideo({ id: job.id, knownDurationMs: Math.round((knownDuration || 0) * 1000), maxSeconds: lim.maxSeconds, previewSide: lim.previewSide,
      hdSide: lim.hdSide, hdDirectBytes: lim.hdDirectBytes, hdReencodeBps: lim.hdReencodeBps, hdTargetBytes: lim.hdTargetBytes || 0, inBytes: blob.size });
  }).then(function(r) {
    if (r && r.tooLong) return { res: { tooLong: true, duration: Number(r.duration) || 0 } };
    var o = r && r.outputs, prev = o && o.prev && o.prev.data;
    if (!prev) throw { code: 'SIN_SALIDA' };
    rep.dur = Number(r.duration) || knownDuration || 0; rep.w = r.w; rep.h = r.h;
    return Promise.all([cleanVideoBlob(blobOfB64(prev, 'video/mp4')), o.hd && o.hd.data ? cleanVideoBlob(blobOfB64(o.hd.data, 'video/mp4')) : Promise.resolve(undefined)]).then(function(c) {
      if (!c[0] || c[1] === null) throw { code: 'META_NO_LIMPIA' };
      var out = c[0];
      if (!(out.size > 0 && (lim.anySize || out.size < blob.size * 0.8))) throw { code: 'NO_MAS_CHICA' }; // P3·S3: anySize = chico sin limpiar
      out.thumb = r.thumb || null;
      if (c[1] && c[1].size > 0 && c[1].size < blob.size * 0.9) out.hd = c[1];
      return { res: out };
    });
  });
  return Promise.race([work, guard]).then(function(x) {
    clearTimeout(watchdog); if (_cur === job) _cur = null;
    stats.ok++; stats.ultimo = 'ok';
    console.log('[VIDEO] Previa nativa lista en ' + Math.round((Date.now() - t0) / 100) / 10 + ' s');
    return x;
  }, function(e) { clearTimeout(watchdog); return fail(e); });
}
