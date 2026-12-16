// F5 e5 (diseño F5_pista.md §6): la parte PURA de la cabecera del chat por calidad. El camino de la cabecera se colorea con MI medida +
// la pista del par (rangoVisible: b azul · i amarillo · m rojo) y, si el camino cambia estando el anterior lento (i/m), un aviso informativo
// «Conexión lenta por X: cambiando a Y». No decide caminos: solo muestra.
var CARRIL = { bluetooth: 'ble', wifi: 'lan', internet: 'net', gw: 'net' };
// Rango visible ('b'|'i'|'m'|'') del camino `via` con el contacto `cid`; vacío si no hay medida o el camino no se mide (jump, none…)
export function viaRango(via, cid, calidad) {
  var c = CARRIL[via];
  try { return c && calidad && typeof calidad.rangoVisible === 'function' ? (calidad.rangoVisible(cid, c) || '') : ''; } catch (e) { return ''; }
}
// {a, b}: de qué camino se pasa a cuál, solo si el anterior iba lento (i/m) y el contacto es el mismo; null si no hay aviso
export function viaCambioLento(prev, cid, via, words) {
  if (!prev || prev.cid !== cid || prev.via === via || prev.via === 'none' || via === 'none') return null;
  if (prev.q !== 'i' && prev.q !== 'm') return null;
  if (!words || !words[prev.via] || !words[via]) return null;
  return { a: words[prev.via], b: words[via] };
}
