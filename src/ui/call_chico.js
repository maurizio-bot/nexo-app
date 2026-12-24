/**
 * call_chico.js — F-141, punto 3: si quien me ve me tiene en miniatura (la del sistema, la mini flotante, el cuadro pequeño o la llamada
 * minimizada), no hace falta mandarle la imagen entera. Quien mira mide el tamaño REAL con que se pinta la imagen del otro y se lo dice en su
 * estado ('c', ch: true); quien manda baja el lado largo a CHICO_LADO y, en cuanto la amplía, vuelve entera con una imagen completa.
 * Una versión anterior no lo dice: se le manda como siempre. La pantalla compartida no se achica (hay que poder leerla).
 */
export var CHICO_LADO = 240;      // lado largo de la imagen que se manda a quien la ve en miniatura
var CHICO_PX = 300;               // pintada con el lado largo hasta aquí (px de la página), cuenta como miniatura
var CADA_MS = 500, ESPERA_MS = 1500, OCULTA_MS = 5000; // achicar espera a que siga así (abrir y cerrar no hace bailar la calidad); ampliar es al momento; sin pintarse nunca (nació minimizada), más margen

function lado(el) {
  if (!el || !el.isConnected) return null;
  var r = el.getBoundingClientRect();
  return Math.max(r.width, r.height);
}
export function esChica(el) {
  var l = lado(el);
  return l === null ? null : l <= CHICO_PX; // sin sitio en la pantalla (minimizada) también
}

/** el(): el elemento con la imagen del otro (null: aún no hay; undefined: se acabó, deja de mirar). alCambiar(bool). Devuelve { para }. */
export function miraTamano(el, alCambiar) {
  var chica = false, desde = 0, vista = false;
  var mira = function() {
    var e = el();
    if (e === undefined) { para(); return; }
    var c = esChica(e);
    if (c === null) { desde = 0; return; } // aún no hay imagen
    if (lado(e) > 0) vista = true;
    if (!c) { desde = 0; if (chica) { chica = false; alCambiar(false); } return; }
    if (chica) return;
    if (!desde) desde = Date.now();
    else if (Date.now() - desde >= (vista ? ESPERA_MS : OCULTA_MS)) { chica = true; alCambiar(true); }
  };
  var para = function() { clearInterval(t); if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', mira); };
  var t = setInterval(mira, CADA_MS);
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', mira);
  return { mira: mira, para: para };
}
