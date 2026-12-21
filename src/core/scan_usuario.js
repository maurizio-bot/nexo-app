// s21-fx-dueños (21-12; cola del validador sobre s21-fx-busca). El nativo tiene UNA sola petición de escaneo «del usuario»
// (who:'usuario' → ScanPlan.Who.USUARIO): «Agregar» (ble_ui), «Buscar a…» (find_ui) y la recuperación de Fénix (fenix_rec) la piden
// los tres y ScanHub.cancel(USUARIO) la borra entera, así que el stopScan de uno le cortaba la búsqueda a los otros. Aquí se apunta
// quién la tiene pedida (dueño → hasta cuándo) y el stopScan nativo solo sale cuando se va el ÚLTIMO (un escáner, N clientes: como
// BluetoothLeScanner por callback o Nordic Scanner Compat). Las llamadas al nativo las hace quien llama (cada uno con su envoltura);
// este módulo solo decide si se hacen: nunca pide un escaneo de más ni más largo.
//  · d1 (validador): un dueño cuenta la duración que pidió (15 s si no dice, como el nativo; tope 10 min, el máximo de ScanPlan);
//    caducado no retiene a nadie. Un dueño que se fugó sin soltar solo deja de contar: el nativo para igual por su tiempo.
//  · d3: el registro vive en memoria; si el JS se recarga arranca vacío (sin stop huérfano ni retención).
// Prueba: tests/sim/scanusuario.js
var TOPE_MS = 600000, DEF_MS = 15000;
var _hasta = {};
function _dur(ms) { ms = Number(ms) || 0; return ms > 0 ? Math.min(ms, TOPE_MS) : DEF_MS; }

// ¿Hay OTRO dueño con el escaneo del usuario pedido y vigente? (de paso se olvidan los caducados)
export function scanOtros(dueno) {
  var now = Date.now(), hay = false;
  Object.keys(_hasta).forEach(function(k) { if (_hasta[k] <= now) delete _hasta[k]; else if (k !== dueno) hay = true; });
  return hay;
}

// `dueno` pide (o renueva) el escaneo del usuario durante `ms`; `pedir` hace la llamada nativa (startScan … who:'usuario').
export function scanPedir(dueno, ms, pedir) {
  var hasta = Date.now() + _dur(ms);
  _hasta[dueno] = hasta;
  var falla = function(e) { if (_hasta[dueno] === hasta) delete _hasta[dueno]; throw e; }; // no arrancó: no hay nada suyo que cuidar
  try { return Promise.resolve(pedir()).catch(falla); } catch (e) { try { falla(e); } catch (x) { return Promise.reject(x); } }
}

// `dueno` ya no lo quiere; `parar` (stopScan who:'usuario') solo se llama si no queda otro dueño vigente.
export function scanSoltar(dueno, parar) {
  delete _hasta[dueno];
  if (scanOtros(dueno)) return Promise.resolve({ compartido: true });
  try { return Promise.resolve(parar()); } catch (e) { return Promise.reject(e); }
}

// Relanzado de un escaneo largo (Android lo degrada al minuto): parar y volver a pedir; con otro dueño vigente no se para (solo se
// pide, que entra en el escaneo en marcha y lo alarga): un stop→start le cortaría la búsqueda al otro.
export function scanRelanzar(dueno, ms, parar, pedir) {
  var va = function() { return scanPedir(dueno, ms, pedir); };
  if (scanOtros(dueno)) return va();
  var p; try { p = Promise.resolve(parar()); } catch (e) { p = Promise.reject(e); }
  return p.then(va, va);
}

export function scanReinicia() { _hasta = {}; } // pruebas
