// M2 del paquete multimedia (TABLERO privado §3b; decisión del dueño 04-12: «fotos en AVIF codificadas en Kotlin en TODOS los teléfonos»).
// PORQUÉ: una foto en AVIF pesa ~⅓ menos que el JPEG con el mismo aspecto (medido 06-12 con 5 fotos a igual SSIM: 66 % del JPEG 75 %,
// 76 % del JPEG 82 %; WebP no ahorra nada: 103 %), y por Bluetooth o por los relés cada KB es tiempo.
// - Codificar: solo en Kotlin (PluginAvif.kt); el lienzo del WebView no sabe (toDataURL('image/avif') devuelve PNG).
// - Mostrar: el WebView (Chrome ≥ 85) pinta AVIF solo; al arrancar se PRUEBA de verdad (una foto AVIF chiquita) y solo si se pinta se
//   anuncia `md:1` en el saludo (kx por Bluetooth y saludo de internet).
// - Compatibilidad: AVIF solo a quien anuncia md:1; en un grupo, solo si TODOS los miembros lo anuncian. A los demás, el JPEG de siempre.
//   Un reenvío de una foto AVIF a quien no la entiende se convierte a JPEG antes de salir.
// - Si algo falla (sin el comando nativo, error, tarda, no ahorra), sale el JPEG: AVIF nunca frena una foto.
import { _normId } from './chat_format.js';

// AVIF de 2x2 px (libavif): si el WebView lo pinta, sabe mostrar AVIF
var PROBE = 'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAJQAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAALW1kYXQSAAoIGAA2iAhoNCAyFxlHh4Yhh5555oAAAJBAyRjbu50H5sO7';
var _view = null, _encFailAt = 0, ENC_RETRY_MS = 10 * 60 * 1000, ENC_TIMEOUT_MS = 8000;

/** Prueba (una vez) si este WebView pinta AVIF. Las pruebas pueden forzarla con window.NEXO_AVIF_VIEW (true/false). */
export function avifViewTest() {
  if (typeof window !== 'undefined' && typeof window.NEXO_AVIF_VIEW === 'boolean') { _view = window.NEXO_AVIF_VIEW; return Promise.resolve(_view); }
  if (_view !== null) return Promise.resolve(_view);
  return new Promise(function(res) {
    try {
      var im = new Image(), done = false, end = function(v) { if (done) return; done = true; _view = v; res(v); };
      im.onload = function() { end(im.naturalWidth === 2 && im.naturalHeight === 2); };
      im.onerror = function() { end(false); };
      setTimeout(function() { end(false); }, 3000);
      im.src = 'data:image/avif;base64,' + PROBE;
    } catch (e) { _view = false; res(false); }
  });
}
/** md para el saludo: 1 = esta app muestra AVIF (ya probado). */
export function avifMd() {
  if (typeof window !== 'undefined' && window.NEXO_SIN_MD) return 0; // contraprueba: una build que no lo anuncia
  // bit 1 = muestra AVIF (probado); bit 2 = muestra el GIF hecho vídeo en bucle (M3, gif_video.js: lo pinta esta build)
  var v = (typeof window !== 'undefined' && typeof window.NEXO_AVIF_VIEW === 'boolean') ? window.NEXO_AVIF_VIEW : _view === true;
  // bit 3 (M1b, 06-12) = entiende un archivo que SIGUE desde donde iba al cambiar de camino (trozos con ro/ra: ble_ack._restartStream)
  return (v ? 1 : 0) | 2 | 4;
}

function _contact(nx) {
  var bi = typeof window !== 'undefined' && window.bleInterface, cs = [];
  try { cs = (bi && typeof bi.getBLEContacts === 'function' && bi.getBLEContacts()) || []; } catch (e) {}
  nx = _normId(nx);
  for (var i = 0; i < cs.length; i++) if (_normId(cs[i].nexoId || cs[i].deviceUUID) === nx) return cs[i];
  return null;
}
/** ¿Todos los que recibirían en este chat (contacto o miembros del grupo) muestran AVIF? */
export function avifPeersOk(cid) { return mdPeersOk(cid, 1); }
/** ¿Todos los que recibirían en este chat anuncian ese bit de md? (1 = AVIF, 2 = GIF hecho vídeo) */
export function mdPeersOk(cid, bit) {
  var bi = typeof window !== 'undefined' && window.bleInterface, gs = bi && bi.groups, ids = [cid];
  if (gs && typeof gs.isGroup === 'function' && gs.isGroup(cid)) {
    var g = gs.get(cid), me = typeof gs._me === 'function' ? gs._me() : _normId(bi.localNexoId);
    ids = ((g && g.members) || []).filter(function(m) { return m && _normId(m) !== _normId(me); });
  }
  if (!ids.length) return false;
  return ids.every(function(m) { var c = _contact(m); return !!(c && (Number(c.md) & bit)); });
}
function _plugin() { var bi = typeof window !== 'undefined' && window.bleInterface; var p = bi && bi.nativePlugin; return p && typeof p.encodeAvif === 'function' ? p : null; }
/** ¿Se puede mandar AVIF a este chat ahora? */
export function avifCanSend(cid) { return !!_plugin() && Date.now() - _encFailAt > ENC_RETRY_MS && avifPeersOk(cid); }
/** Calidad AVIF que da el mismo aspecto que el JPEG de _photoTarget (medido: 0,82 → 69, 0,75 → 63, 0,65 → 55). */
export function avifQuality(jpegQ) { var q = typeof jpegQ === 'number' ? jpegQ : 0.75; return Math.max(40, Math.min(85, Math.round(63 + (q - 0.75) * 86))); }

/** La foto que sale a este chat: AVIF si todos lo entienden y ahorra; si no, el JPEG tal cual. Resuelve { b64, meta }. */
export function photoForSend(cid, b64, meta, jpegQ) {
  meta = Object.assign({}, meta || {});
  if (!b64 || meta.format === 'avif' || !avifCanSend(cid)) return Promise.resolve({ b64: b64, meta: meta });
  var pl = _plugin(), t0 = Date.now(), q = avifQuality(jpegQ);
  return new Promise(function(res) {
    var done = false, end = function(r) { if (!done) { done = true; res(r); } };
    var keep = function(why) { console.log('[AVIF] se manda JPEG (' + why + ')'); end({ b64: b64, meta: meta }); };
    setTimeout(function() { _encFailAt = Date.now(); keep('tarda más de ' + ENC_TIMEOUT_MS / 1000 + ' s'); }, ENC_TIMEOUT_MS);
    try {
      pl.encodeAvif({ data: b64, quality: q }).then(function(r) {
        var a = r && r.data;
        if (!a || typeof a !== 'string') { keep('sin resultado'); return; }
        if (a.length >= b64.length * 0.97) { keep('no ahorra: ' + Math.round(a.length * 3 / 4096) + ' KB contra ' + Math.round(b64.length * 3 / 4096) + ' KB'); return; }
        console.log('[AVIF] foto ' + Math.round(b64.length * 3 / 4096) + ' KB JPEG → ' + Math.round(a.length * 3 / 4096) + ' KB AVIF (calidad ' + q + ', ' + (r.ms != null ? r.ms : Date.now() - t0) + ' ms)');
        var m2 = Object.assign({}, meta, { format: 'avif', mime: 'image/avif', size: a.length });
        if (m2.type && String(m2.type).indexOf('/') > 0) m2.type = 'image/avif';
        end({ b64: a, meta: m2 });
      }, function(e) { _encFailAt = Date.now(); keep('el teléfono no pudo: ' + String((e && (e.code || e.message)) || e).substring(0, 60)); }); // i18n-ok: solo va al registro (console.log en keep)
    } catch (e) { _encFailAt = Date.now(); keep('error: ' + (e && e.message)); }
  });
}

/** Reenvío: una foto AVIF a un chat donde alguien no la entiende sale como JPEG (lienzo). Si no se puede convertir, sale como está. */
export function photoForForward(cid, b64, meta) {
  meta = Object.assign({}, meta || {});
  if (!b64 || meta.format !== 'avif' || avifPeersOk(cid)) return Promise.resolve({ b64: b64, meta: meta });
  return new Promise(function(res) {
    var done = false, end = function(r) { if (!done) { done = true; res(r); } };
    setTimeout(function() { console.log('[AVIF] reenvío: no se pudo pasar a JPEG a tiempo, va como está'); end({ b64: b64, meta: meta }); }, 8000);
    try {
      var im = new Image();
      im.onload = function() {
        try {
          var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
          c.getContext('2d').drawImage(im, 0, 0);
          var j = c.toDataURL('image/jpeg', 0.82).split(',')[1];
          if (!j) throw new Error('sin JPEG');
          var m2 = Object.assign({}, meta, { format: 'jpeg', mime: 'image/jpeg', size: j.length });
          if (m2.type && String(m2.type).indexOf('/') > 0) m2.type = 'image/jpeg';
          console.log('[AVIF] reenvío a quien no entiende AVIF: va como JPEG (' + Math.round(j.length * 3 / 4096) + ' KB)');
          end({ b64: j, meta: m2 });
        } catch (e) { console.log('[AVIF] reenvío: ' + (e && e.message) + ', va como está'); end({ b64: b64, meta: meta }); }
      };
      im.onerror = function() { console.log('[AVIF] reenvío: este teléfono no pinta AVIF, va como está'); end({ b64: b64, meta: meta }); };
      im.src = 'data:image/avif;base64,' + b64;
    } catch (e) { end({ b64: b64, meta: meta }); }
  });
}

// Al cargar: la prueba del WebView y el md para el saludo de internet (net_link no importa nada de la UI)
if (typeof window !== 'undefined') { window.NEXO_avifMd = avifMd; try { avifViewTest(); } catch (e) {} }
