/**
 * call_cuadro.js — F-210 (dueño 26-12: la videollamada calienta y gasta de más): la imagen de mi cámara, directa al codificador.
 * Antes: cámara → <video> → drawImage a un lienzo → VideoFrame del lienzo → codificador, 15 veces por segundo. En un teléfono el lienzo vive en el
 * chip gráfico: cada imagen subía y volvía a bajar solo para cambiarla de tamaño. El codificador ya la reduce él al tamaño que se le pide.
 * Es la misma imagen: entera, sin espejo y con la misma forma. Ante cualquier duda, el lienzo de siempre: con el chip de vídeo, si la imagen trae
 * un giro aparte (el codificador no lo aplica), si su medida no es la que se ve en el <video>, o si el codificador falló una vez en esta llamada.
 */
export function crearCuadro() {
  var directo = true;
  return {
    /** VideoFrame con lo que enseña `video` ahora; ts en microsegundos. Quien la pide la cierra. */
    toma: function(video, lienzo, ctx, ts, chip) {
      if (directo && !chip) {
        var f = null;
        try { f = new window.VideoFrame(video, { timestamp: ts }); } catch (e) { directo = false; console.warn('[CALL] Imagen directa de la cámara: ' + (e && e.message) + ': por el lienzo'); } // i18n-ok: registro
        if (f && !f.rotation && !f.flip && f.displayWidth === video.videoWidth && f.displayHeight === video.videoHeight) return f;
        if (f) f.close();
      }
      ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
      return new window.VideoFrame(lienzo, { timestamp: ts });
    },
    /** El codificador falló: por el lienzo lo que queda de llamada. */
    falla: function() { directo = false; }
  };
}
