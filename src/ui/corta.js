/**
 * NEXO — Recortar un texto para enseñarlo o mandarlo (F-167), siempre por carácter completo.
 * Un emoji son dos o más unidades: cortado a la mitad se ve «�», y uno compuesto (familia, tono de piel, bandera) pasa a ser otro.
 * `n` son unidades de JavaScript, como en substring: el resultado nunca es más largo, y lo que ya cabe sale igual.
 */
var _seg = null;
try { if (typeof Intl !== 'undefined' && Intl.Segmenter) _seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch (e) {}

export function corta(s, n) {
  s = String(s == null ? '' : s);
  if (s.length <= n) return s;
  if (_seg) {
    try { var c = _seg.segment(s.slice(0, n + 64)).containing(n); if (c && c.index > 0 && n - c.index < 64) return s.slice(0, c.index); } catch (e) {}
  }
  // sin Segmenter (WebView viejo), o un solo carácter más largo que el tope: al menos sin partir un par
  var u = s.charCodeAt(n - 1);
  return s.slice(0, u >= 0xD800 && u <= 0xDBFF ? n - 1 : n).replace(/\u200d$/, '');
}
