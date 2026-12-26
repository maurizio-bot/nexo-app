/**
 * F-126: cuánto se atrasó la voz que llega. Con un teléfono cargado (o la red a tirones) la voz se para un momento y luego llega de
 * golpe. Al volver a sonar se añadía el colchón ENTERO encima de lo que ya venía atrasado: se pasaba del tope de espera (0,4 s) y se
 * tiraba voz buena, hasta 1 de cada 5 tramas. Lo ya atrasado ES colchón: detrás viene esa misma cantidad de voz.
 * Referencia: la trama que menos tardó en los últimos 5 a 10 s (así sigue la deriva entre los dos relojes y un cambio de camino).
 */
var TRAMA_MS = 20, TRAMO_MS = 5000;

export function creaRitmo() {
  var antes = Infinity, ahora = Infinity, desde = 0, salto = 0;
  return {
    /** Llega un paquete cuya primera trama nueva es la idx; decMs: la hora que llevará al salir del decodificador */
    llega: function(idx, t, decMs) {
      var m = idx * TRAMA_MS;
      if (t - desde >= TRAMO_MS) { antes = t - desde < 2 * TRAMO_MS ? ahora : Infinity; ahora = Infinity; desde = t; }
      ahora = Math.min(ahora, t - m); salto = m - decMs;
    },
    /** Segundos de atraso de lo que sale del decodificador con esa hora; 0 si no se sabe */
    atraso: function(decMs, t) {
      var b = Math.min(antes, ahora);
      return isFinite(b) && isFinite(decMs) ? Math.max(0, (t - b - decMs - salto) / 1000) : 0;
    },
    reinicia: function() { antes = ahora = Infinity; desde = 0; salto = 0; }
  };
}
