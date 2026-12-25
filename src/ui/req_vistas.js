/**
 * F-176 (dueño 25-12): «aceptó tu solicitud» y «te escribió» se quitan solas a los 3 días de que la persona las VIO; sin verlas no se quitan. Aquí
 * se apunta cuándo se vio cada una (campo v de la bandeja): su fila a la vista de verdad (la app delante, dentro de la pantalla y sin nada encima),
 * no solo dibujada: la lista se dibuja también con un chat abierto o con la app detrás. Mientras quede alguna sin ver se mira cada segundo y medio;
 * con la app detrás, o sin ninguna, no hay reloj.
 */
var CADA_MS = 1500;
var _filas = [], _timer = null, _oye = false;

function _aLaVista(el) {
  var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (!r.width || !r.height || typeof document.elementFromPoint !== 'function') return false;
  var e = document.elementFromPoint(x, y);
  return !!e && el.contains(e);
}
function _mira() {
  _timer = null;
  if (document.visibilityState !== 'visible') return; // al volver, visibilitychange
  _filas = _filas.filter(function(f) {
    if (!f.el.isConnected) return false; // la lista se redibujó: la fila nueva se apunta sola
    if (!_aLaVista(f.el)) return true;
    var all = f.self._reqStore('nexo_req_in'), q = all.find(function(x) { return x && x.id === f.id && (x.acc || x.msg); });
    if (q && !(q.v && q.v <= Date.now())) { q.v = Date.now(); f.self._reqSave('nexo_req_in', all); }
    return false;
  });
  _pon();
}
function _pon() { if (!_timer && _filas.length) _timer = setTimeout(_mira, CADA_MS); }

/** La fila `el` de la solicitud `req` se acaba de dibujar. */
export function miraVista(self, req, el) {
  if (!req || !(req.acc || req.msg) || (req.v && req.v <= Date.now()) || typeof document === 'undefined') return;
  if (!_oye) { _oye = true; document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') _pon(); }); }
  // las que ya no están se sueltan aquí también: con la app detrás la lista se redibuja y nadie las quitaba
  _filas = _filas.filter(function(f) { return f.el.isConnected || f.at > Date.now() - CADA_MS; });
  _filas.push({ self: self, id: req.id, el: el, at: Date.now() }); _pon();
}
