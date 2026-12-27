/**
 * call_cuadro.js — F-210 (dueño 26-12: la videollamada calienta y gasta de más): la imagen de mi cámara, directa al codificador.
 * Antes: cámara → <video> → drawImage a un lienzo → VideoFrame del lienzo → codificador, 15 veces por segundo. En un teléfono el lienzo vive en el
 * chip gráfico: cada imagen subía y volvía a bajar solo para cambiarla de tamaño. El codificador ya la reduce él al tamaño que se le pide.
 * EL COLOR: VP8 no dice con qué tabla de color va la imagen; quien la abre supone la de la tele HD, que es como sale del lienzo. La cámara usa otra, y
 * sin decirlo el otro la ve oscura (un verde de 139 se veía de 77). Por eso va en el primer byte de cada imagen (los bits de encima de «completa»):
 * 0 = VP8 de siempre · 1 = H.264 (call_chip.js) · 2 = VP8, color de cámara · 3 = VP8, color de cámara de rango entero (el de las fotos JPEG).
 * Solo a quien anuncia 'vcol' en sus códecs. Ante cualquier duda, el lienzo de siempre: el otro no lo anuncia, en grupo, con el chip de vídeo, un color que
 * no es de estos, un giro aparte (el codificador no lo aplica), una medida que no es la que se ve, o si el codificador falló una vez en esta llamada.
 */
var COLOR = {
  2: { primaries: 'smpte170m', transfer: 'smpte170m', matrix: 'smpte170m', fullRange: false },
  3: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'smpte170m', fullRange: true }
};
var CAMBIOS_MAX = 6, CAMBIOS_MS = 10000; // tantas idas y vueltas entre directo y lienzo en ese rato es que algo no cuadra, y cada una obliga a una completa

/** Con qué se abre lo que llega: 0 y 2-3, VP8. undefined: formato que esta versión no conoce. */
export function abreVp8(cab) { return cab === 0 ? { codec: 'vp8' } : COLOR[cab] ? { codec: 'vp8', colorSpace: COLOR[cab] } : undefined; }

function _cab(f) { // qué número le toca al color de esta imagen; -1: ninguno, por el lienzo
  var c = f.colorSpace; if (!c) return -1;
  if (c.matrix === 'bt709' && c.primaries === 'bt709' && c.fullRange === false) return 0;
  if (c.matrix !== 'smpte170m' && c.matrix !== 'bt470bg') return -1;
  if (c.fullRange === false && (c.primaries === 'smpte170m' || c.primaries === 'bt470bg')) return 2;
  return c.fullRange === true && c.primaries === 'bt709' ? 3 : -1;
}

export function crearCuadro(codecs) {
  var sabe = false, falla = false, cab = 0, hecho = 0, cambios = 0, desde = 0;
  var me = {
    /** Los códecs del otro: ¿entiende el color? */
    par: function(co) { sabe = /(^|,)vcol(,|$)/.test(String(co || '')); },
    /** Un codificador nuevo: el número que llevan sus imágenes. */
    empieza: function(chip) { hecho = chip ? 1 : cab === 1 ? 0 : cab; return hecho; },
    /** VideoFrame con lo que enseña `video` ahora; ts en microsegundos. Quien la pide la cierra. Después, mirar cambia(). */
    toma: function(video, lienzo, ctx, ts, chip) {
      var f = null, n = -1;
      if (sabe && !falla && !chip) {
        try { f = new window.VideoFrame(video, { timestamp: ts }); } catch (e) { falla = true; console.warn('[CALL] Imagen directa de la cámara: ' + (e && e.message) + ': por el lienzo'); } // i18n-ok: registro
        if (f && !f.rotation && !f.flip && f.displayWidth === video.videoWidth && f.displayHeight === video.videoHeight) n = _cab(f);
        if (f && n < 0) { f.close(); f = null; }
      }
      if (!f) { n = chip ? 1 : 0; ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height); f = new window.VideoFrame(lienzo, { timestamp: ts }); }
      if (n !== cab) { if (Date.now() - desde > CAMBIOS_MS) { desde = Date.now(); cambios = 0; } if (++cambios >= CAMBIOS_MAX) falla = true; }
      cab = n; return f;
    },
    /** La pantalla compartida va por el lienzo. */
    lienzo: function() { cab = 0; return me.cambia(); },
    /** ¿Hace falta otro codificador? (el color de ahora no es el que llevan sus imágenes) */
    cambia: function() { return cab !== hecho; },
    /** El codificador falló: por el lienzo lo que queda de llamada. */
    falla: function() { falla = true; },
    texto: function() { return hecho > 1 ? ' directa ' + hecho : ''; } // i18n-ok: diagnóstico
  };
  me.par(codecs);
  return me;
}
