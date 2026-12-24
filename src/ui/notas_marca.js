// D-2: ¿hay «Notas para ti»? { nx, hay }. Se guarda en nexo_listview.json (contacts_listview.js), que ya se lee en cada arranque: así notas.js
// no toca su historial si no hay nada (EDC: cada lectura cuenta). Archivo aparte y sin dependencias: notas.js no arrastra la lista de contactos.
var _notas = null, _leida = false, _alLeer = [], _guardar = null;

export function notasMarca() { return _notas; }
export function ponNotasMarca(nx, hay) {
  if (_notas && _notas.nx === nx && _notas.hay === hay) return;
  _notas = { nx: nx, hay: hay };
  if (_guardar) _guardar();
}
/** contacts_listview.js: cómo se guarda. */
export function marcaSeGuarda(fn) { _guardar = fn; }
/** contacts_listview.js: lo leído del archivo; lo puesto desde el arranque manda. */
export function marcaLeida(d) {
  if (!_notas && d && typeof d.nx === 'string') _notas = { nx: d.nx.toLowerCase().trim(), hay: d.hay === 0 ? 0 : 1 };
}
/** fn cuando ese archivo ya se leyó (o no hay de dónde). */
export function alLeerLista(fn) { if (_leida) fn(); else _alLeer.push(fn); }
export function listaLeida() { _leida = true; _alLeer.splice(0).forEach(function(f) { try { f(); } catch (e) {} }); }
