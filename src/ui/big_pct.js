// F13a (16-12, F3.2): UNA sola barra de lo que SALE: preparar (cifrar a disco) ocupa 0–40 % y enviar 40–100 %; el número nunca baja al pasar de una fase a
// otra (antes «Enviando» volvía a 0 y el usuario veía dos pasadas). Lo que entra no cambia. (La tubería nativa —enviar mientras se cifra— es F13a-2.)
export var BIG_PREP_PARTE = 40;
export function bigPctOut(s) {
  if (!s || !s.total) return 0;
  var f = Math.max(0, Math.min(1, (s.bytes || 0) / s.total));
  if (s.dir !== 'out') return Math.min(100, Math.floor(f * 100));
  if (s.state === 'preparing') return Math.min(BIG_PREP_PARTE, Math.floor(f * BIG_PREP_PARTE));
  if (s.state === 'sending' || s.state === 'waitwifi') return Math.min(100, BIG_PREP_PARTE + Math.floor(f * (100 - BIG_PREP_PARTE)));
  return Math.min(100, Math.floor(f * 100));
}
