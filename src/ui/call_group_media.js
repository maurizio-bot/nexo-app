/**
 * call_group_media.js (#128 incremento 2, build 2847+): MEDIOS REALES de la llamada en grupo (malla).
 *
 * La malla (group_call.js) manda TU voz/imagen, ya codificada, a cada tramo, y recibe la de cada uno por su tramo. Aquí:
 *   - UNA captura de micrófono+cámara compartida (una instancia de call_media.js) → su `onPacket` (voz) y `onVideoPacket`
 *     (imagen) son lo que la malla difunde a TODOS los tramos (no se codifica una vez por tramo: se codifica una vez y se
 *     reparte).
 *   - UN decodificador por tramo (instancia `noCapture` de call_media.js, solo reproduce): la voz de cada participante va
 *     a su propio AudioContext y el sistema MEZCLA las salidas; su imagen se decodifica a su propio canvas (`remoteCanvas`).
 *
 * Reusa call_media.js tal cual (codec Opus/μ-law + VP8, filtros de voz, cancelación de eco): nada de audio/vídeo nuevo que
 * mantener. #138 (dueño 31-10): la llamada de grupo es CAPAZ de vídeo pero empieza con la cámara apagada (`cameraStart:false`
 * en la captura); `camera(on)` la enciende y entonces `onVideoPacket` difunde la imagen (solo por Wi-Fi, lo limita la malla).
 * El audio/vídeo real solo se puede probar en un navegador de verdad (el simulador no tiene micrófono/cámara ni WebAudio/
 * WebCodecs), así que la estructura se prueba con `tests/sim/gcallmedia.js` (medios simulados) y lo de verdad lo confirma
 * el dueño en los teléfonos.
 */
import { createCallMedia } from './call_media.js';

export function createGroupMedia(opts) {
  opts = opts || {};
  var onPacket = typeof opts.onPacket === 'function' ? opts.onPacket : function() {};
  var onVideoPacket = typeof opts.onVideoPacket === 'function' ? opts.onVideoPacket : function() {};
  var codecs = opts.codecs || 'opus,ulaw';
  var video = !!opts.video; // capaz de vídeo (la cámara empieza apagada: cameraStart:false)
  var mk = opts._mk || createCallMedia; // inyectable para pruebas (en producción, call_media.js real)
  var stopped = false;
  var needKey = function(nx) { if (typeof opts.onNeedKey === 'function') { try { opts.onNeedKey(nx); } catch (e) {} } };
  // #224 (dueño 16-11): «Agregar» en una videollamada 1-a-1: la captura y el decodificador del otro de esa llamada pasan TAL CUAL
  // a la de grupo (opts.adopt = { media, nx }): ni la cámara se cierra ni su imagen deja de verse. Solo cambia a dónde va lo que sale.
  var ad = opts.adopt && opts.adopt.media && typeof opts.adopt.media.retarget === 'function' ? opts.adopt.media : null;
  var adNx = ad ? String(opts.adopt.nx || '') : '';

  // Captura compartida: un micrófono + (si procede) una cámara, un codificador → cada paquete va a TODOS los tramos.
  // cameraStart: si es una VIDEOLLAMADA, la cámara se abre al arrancar (como la 1-a-1, camino probado); si no, apagada.
  var cap = ad || mk({
    codecs: codecs, video: video, cameraStart: !!opts.cameraStart, voiceFx: opts.voiceFx,
    onPacket: function(bytes) { try { onPacket(bytes); } catch (e) {} },
    onVideoPacket: function(bytes) { try { onVideoPacket(bytes); } catch (e) {} },
  });

  var decoders = new Map(); // nx (tramo) → instancia que SOLO reproduce (voz + imagen)
  if (ad) {
    ad.retarget({ onPacket: function(bytes) { try { onPacket(bytes); } catch (e) {} }, onVideoPacket: function(bytes) { try { onVideoPacket(bytes); } catch (e) {} }, onNeedKey: function() { needKey(adNx); } });
    // P1·F1a: la de dos adoptada pudo ir con RED (opus2); en grupo un solo paquete va a todos los tramos → el formato que entienden todos
    if (typeof ad.setPeerCodecs === 'function') try { ad.setPeerCodecs(codecs); } catch (e) {}
    if (adNx) decoders.set(adNx, ad); // su voz y su imagen siguen en el mismo sitio
  }
  function decoderFor(nx) {
    var d = decoders.get(nx);
    if (!d) {
      // 3301 (tanda 2, punto 25: eco en grupo): lo que suena de cada uno se le avisa al filtro del micrófono (antes solo en la de dos:
      // en grupo el filtro no sabía cuándo sonaban los demás y no bajaba su eco)
      d = mk({ codecs: codecs, video: false, noCapture: true, onPacket: function() {}, onNeedKey: function() { needKey(nx); },
        onFar: function(level, inSec, durSec) { try { if (cap && cap !== d && typeof cap.farExt === 'function') cap.farExt(level, inSec, durSec); } catch (e) {} } });
      decoders.set(nx, d);
      if (!stopped && d.start) { try { Promise.resolve(d.start()).catch(function() {}); } catch (e) {} }
    }
    return d;
  }

  return {
    adopted: !!ad,
    // Abre el micrófono una sola vez (la malla ya está activa cuando se llama). La cámara NO: empieza apagada. (#224: la heredada
    // de la 1-a-1 ya está abierta.)
    start: function() { if (ad) return Promise.resolve({ codec: 'heredada' }); return cap && cap.start ? cap.start() : Promise.resolve(false); },
    // #224: imagen completa ya (entra alguien, o un decodificador la pide); y qué cámara (la de delante se ve como un espejo)
    requestKey: function() { try { if (cap && cap.requestKey) cap.requestKey(); } catch (e) {} },
    achica: function(on) { try { if (cap && typeof cap.achica === 'function') cap.achica(on); } catch (e) {} }, // F-141: todos los que me ven me tienen en miniatura
    facing: function() { try { return cap && typeof cap.facing === 'function' ? cap.facing() : 'user'; } catch (e) { return 'user'; } },
    // Voz de un tramo recibida (ya descifrada por group_call): se reproduce en el decodificador de ese tramo. `bytes`
    // es el MISMO formato empaquetado que produce call_media (lo entiende d.play, que hace unpackCallPacket).
    play: function(nx, bytes) { if (stopped || !nx || !bytes) return; var d = decoderFor(nx); if (d && d.play) { try { d.play(bytes); } catch (e) {} } },
    // #138: imagen de un tramo recibida → se decodifica en el canvas de ese tramo (d.playVideo dibuja en su remoteCanvas).
    playVideo: function(nx, bytes) { if (stopped || !nx || !bytes) return; var d = decoderFor(nx); if (d && d.playVideo) { try { d.playVideo(bytes); } catch (e) {} } },
    // #138: encender/apagar MI cámara (la captura compartida). Al encenderla, onVideoPacket empieza a difundir mi imagen.
    camera: function(on) { try { if (cap && cap.camera) cap.camera(!!on); } catch (e) {} },
    // Dueño 13-11 (compartir pantalla, parte 2): la captura compartida manda la PANTALLA en lugar de la cámara; las imágenes
    // del nativo (onScreenFrame) entran por screenFrame. call_media.js es el mismo de la 1-a-1 (parte 1).
    screen: function(on) { try { if (cap && cap.screen) cap.screen(!!on); } catch (e) {} },
    screenFrame: function(b64, w, h) { try { if (cap && cap.screenFrame) cap.screenFrame(b64, w, h); } catch (e) {} },
    // #138: cámara de delante/detrás (devuelve promesa con la orientación final).
    flip: function() { try { return cap && cap.flip ? Promise.resolve(cap.flip()) : Promise.resolve(); } catch (e) { return Promise.resolve(); } },
    // #138: elementos para pintar la rejilla de vídeo (los coloca groupcall_ui). OJO: createCallMedia DEVUELVE el objeto
    // media directamente, así que la vista propia es cap.localVideo y la imagen de un tramo es decoder.remoteCanvas (NO
    // cap.media.*; ese «.media» de más devolvía siempre null y por eso el vídeo de grupo no se veía — build 2858).
    localVideo: function() { return cap ? cap.localVideo : null; },
    remoteCanvas: function(nx) { var d = decoders.get(nx); return d ? d.remoteCanvas : null; },
    remoteLive: function(nx) { var d = decoders.get(nx); return !!(d && d.remoteLive && d.remoteLive()); },
    // Silenciar/activar el micrófono propio (no afecta a lo que se oye de los demás).
    mute: function(on) { try { if (cap && cap.mute) cap.mute(on); } catch (e) {} },
    // La app vuelve al primer plano: reavivar el audio/vídeo.
    wake: function() { try { if (cap && cap.wake) cap.wake(); } catch (e) {} decoders.forEach(function(d) { try { if (d.wake) d.wake(); } catch (e) {} }); },
    // Un tramo se fue: se cierra su decodificador (los demás siguen).
    drop: function(nx) { var d = decoders.get(nx); if (d) { try { if (d !== cap && d.stop) d.stop(); } catch (e) {} decoders.delete(nx); } }, // (#224: la heredada es también mi captura)
    stop: function() { stopped = true; try { if (cap && cap.stop) cap.stop(); } catch (e) {} decoders.forEach(function(d) { try { if (d !== cap && d.stop) d.stop(); } catch (e) {} }); decoders.clear(); },
  };
}
