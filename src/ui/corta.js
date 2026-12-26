/**
 * NEXO — Recortar un texto para enseñarlo o mandarlo (F-167), siempre por carácter completo.
 * Un emoji son dos o más unidades: cortado a la mitad se ve «�», y uno compuesto (familia, tono de piel, bandera) pasa a ser otro.
 * `n` son unidades de JavaScript, como en substring: el resultado nunca es más largo, y lo que ya cabe sale igual.
 */
var _seg; // el partidor del sistema tarda en crearse (~56 ms en un procesador lento): solo cuando un corte lo necesita, no al abrir la app
function _partidor() {
  if (_seg === undefined) { _seg = null; try { if (typeof Intl !== 'undefined' && Intl.Segmenter) _seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch (e) {} }
  return _seg;
}

export function corta(s, n) {
  s = String(s == null ? '' : s);
  if (s.length <= n) return s;
  // entre dos letras de las de siempre (antes de U+0300 no hay nada que se junte con lo de al lado, salvo el salto \r\n) el corte ya es bueno
  var a = s.charCodeAt(n - 1), b = s.charCodeAt(n);
  if (a < 0x300 && b < 0x300 && !(a === 13 && b === 10)) return s.slice(0, n);
  if (_partidor()) {
    try { var c = _seg.segment(s.slice(0, n + 64)).containing(n); if (c && c.index > 0 && n - c.index < 64) return s.slice(0, c.index); } catch (e) {}
  }
  // sin Segmenter (WebView viejo), o un solo carácter más largo que el tope: al menos sin partir un par
  var u = s.charCodeAt(n - 1);
  return s.slice(0, u >= 0xD800 && u <= 0xDBFF ? n - 1 : n).replace(/\u200d$/, '');
}
