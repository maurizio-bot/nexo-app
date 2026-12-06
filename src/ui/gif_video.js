// M3 del paquete multimedia (TABLERO privado §3b; decisión del dueño 04-12): el GIF del TECLADO sale como VÍDEO corto mudo en bucle.
// PORQUÉ: un GIF de teclado pesa 1–10 MB (cada cuadro es una foto de 256 colores); el mismo movimiento en WebM pesa ~10 veces menos,
// y por Bluetooth (~15 KB/s) eso es la diferencia entre segundos y minutos. Se ve igual que un GIF: en bucle, sin sonido ni controles.
// - Leer los cuadros: ImageDecoder (WebCodecs, Chrome ≥ 94) con la duración de cada uno. Grabar: MediaRecorder sobre un lienzo (lo mismo
//   que el sticker de vídeo, sticker_video.js), una pasada a la velocidad del GIF (máximo MAX_S).
// - Solo a quien anuncia md bit 2 (esta build: lo pinta como vídeo en bucle, render.js); a los demás, y si algo falla, el GIF tal cual.
import { mdPeersOk } from './avif.js';

var MAX_SIDE = 480, MAX_S = 15, TARGET_BYTES = 450 * 1024, MIN_DELAY_MS = 20, ZERO_DELAY_MS = 100;

function _mime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  var c = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (var i = 0; i < c.length; i++) { try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) {} }
  return '';
}
/** ¿Este teléfono sabe convertir un GIF en vídeo? */
export function gifvCanMake() {
  try { return typeof ImageDecoder !== 'undefined' && !!_mime() && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function'; } catch (e) { return false; }
}
/** ¿Se manda vídeo en vez de GIF a este chat? */
export function gifvCanSend(cid) { return gifvCanMake() && mdPeersOk(cid, 2); }

function _b64ToBytes(b64) { var s = atob(b64), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function _blobToB64(blob) { return new Promise(function(res, rej) { var fr = new FileReader(); fr.onload = function() { res(String(fr.result).split(',')[1] || ''); }; fr.onerror = function() { rej(new Error('lectura')); }; fr.readAsDataURL(blob); }); }

/** GIF (base64) → { b64, mime, format, w, h, dur (s), frames, ms }. Rechaza si no se puede (quien llama manda el GIF). */
export async function gifToVideo(b64) {
  var t0 = Date.now(), mime = _mime();
  if (!gifvCanMake()) throw new Error('sin ImageDecoder/MediaRecorder');
  var dec = new ImageDecoder({ data: _b64ToBytes(b64), type: 'image/gif' });
  var frames = [];
  try {
    await dec.tracks.ready;
    var n = dec.tracks.selectedTrack ? dec.tracks.selectedTrack.frameCount : 1, total = 0;
    for (var i = 0; i < n && total < MAX_S * 1000; i++) {
      var r = await dec.decode({ frameIndex: i });
      var d = r.image.duration ? r.image.duration / 1000 : 0; // µs → ms
      d = d < MIN_DELAY_MS ? ZERO_DELAY_MS : d; // como los navegadores: un retraso 0 o casi 0 se muestra a 100 ms
      frames.push({ img: r.image, ms: d }); total += d;
    }
    if (frames.length < 2) throw new Error('no es animado');
    var w0 = frames[0].img.displayWidth, h0 = frames[0].img.displayHeight, k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    var W = Math.max(2, Math.round(w0 * k / 2) * 2), H = Math.max(2, Math.round(h0 * k / 2) * 2);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var bps = Math.max(150000, Math.min(1200000, Math.floor(TARGET_BYTES * 8 * 0.85 / (total / 1000))));
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.drawImage(frames[0].img, 0, 0, W, H);
    var stream = cv.captureStream(30), rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps }), parts = [];
    rec.ondataavailable = function(e) { if (e.data && e.data.size) parts.push(e.data); };
    var stopped = new Promise(function(res) { rec.onstop = res; });
    rec.start(250);
    for (var j = 0; j < frames.length; j++) {
      ctx.drawImage(frames[j].img, 0, 0, W, H);
      await new Promise(function(res) { setTimeout(res, frames[j].ms); });
    }
    rec.stop(); await stopped;
    stream.getTracks().forEach(function(tk) { try { tk.stop(); } catch (e) {} });
    var blob = new Blob(parts, { type: mime.split(';')[0] });
    var out = await _blobToB64(blob);
    if (!out) throw new Error('vídeo vacío');
    return { b64: out, mime: mime.split(';')[0], format: 'webm', w: W, h: H, dur: Math.round(total / 100) / 10, frames: frames.length, ms: Date.now() - t0 };
  } finally {
    frames.forEach(function(f) { try { f.img.close(); } catch (e) {} });
    try { dec.close(); } catch (e) {}
  }
}
