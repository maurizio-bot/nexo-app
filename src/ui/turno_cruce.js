/**
 * turno_cruce.js (F-89, dueño 23-12: «se tiene que implementar parejo») — dos teléfonos que se ofrecen un archivo A LA VEZ por el mismo
 * camino (Wi-Fi Direct; Wi-Fi Aware, punto de acceso y Bluetooth clásico): la misma regla que ya tienen Bluetooth (LinkDial.kt) y Wi-Fi
 * local (LanHub.kt, adopt). Va primero la oferta del NEXO ID MENOR (los dos calculan lo mismo); el otro retira la suya sin contarla como
 * fallo, recibe y, en cuanto queda libre, manda la suya por el mismo camino. Quien ya cedió va antes que una oferta nueva (no se queda atrás).
 * Una build anterior al otro lado contesta «ocupado» como siempre: si nos toca ceder, se cede igual (ella no lo nota).
 *
 * El `camino` (WifiDirect o CaminoNuevo) pone: turno { dir, id, nx, tr, ofrecida, fija, bytes }, incoming, out, _nexoOf, _tomar, _onLibre.
 */
var CEDE_MAX = 5;               // veces que un mismo archivo cede o espera su turno antes de irse por otro camino
var OCUPADO_REINTENTOS = 3;     // al volver a ofrecer, el otro puede estar aún cerrando la suya: se le vuelve a preguntar
var OCUPADO_MS = 1500;
var LLEGA_MS = 6000;            // dijo «voy yo» y su oferta no llega: sale la nuestra
var ACABA_MS = 5000;
var MONTAR_MS = 45000;          // montar, unirse y confirmar lo del otro
var ESPERA_MAX_MS = 120000;     // un archivo mediano no espera más que esto (el otro manda uno enorme): sigue por el siguiente camino
var ESPERA_GRANDE_MS = 3600000; // uno grande no tiene otro camino mejor: espera a que acabe (el nativo corta lo parado a los 60 s)

function _n(x) { return (x || '').toString().toLowerCase().trim(); }
function _err(code) { var e = new Error('turno'); e.code = code; return e; } // i18n-ok: código interno, no se muestra
function _pausa(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }

// ¿Va primero MI oferta? trYo / trOtro: esa oferta ya cedió una vez. Los dos lados dan la respuesta contraria.
export function vaPrimero(yo, otro, trYo, trOtro) {
  if (!!trYo !== !!trOtro) return !!trYo;
  return _n(yo) < _n(otro);
}

// Llega la oferta de `from` mientras tenemos el turno. 'cedo' = la suya va primero (o la nuestra aún no salió); 'espera' = va la nuestra;
// 'acaba' = él ya recibió lo nuestro y vuelve a ofrecer la que cedió, pero aquí aún se está cerrando el envío: se le contesta al cerrarlo;
// null = ocupado de verdad (con otra persona, recibiendo, ya mandando, o un paquete del puente a internet): «no», como siempre.
export function cruce(camino, deviceId, from, yo, trOtro) {
  var t = camino.turno; from = _n(from);
  if (!t || t.dir !== 'out' || t.gw || camino.incoming.size) return null;
  if (!from || _n(t.nx) !== from || _n(camino._nexoOf(deviceId)) !== from) return null; // el del ENLACE, no el que dice la oferta
  if (t.fija) return trOtro ? 'acaba' : null;
  if (!t.ofrecida && !t.tr) return 'cedo';
  return vaPrimero(yo, from, t.tr, trOtro) ? 'espera' : 'cedo';
}

// 'acaba': vuelve a mirar la oferta al quedar libre, o a los ACABA_MS (menos de los 8 s que él espera el acuse) con lo que haya entonces
export function alAcabar(camino, p, deviceId) {
  camino._onLibre(ACABA_MS).then(function() { camino.handle(Object.assign({}, p, { tr: 0 }), deviceId); });
}

// Retira nuestra oferta (sin avisar a quien espera el turno: lo toma ahora mismo la del otro). sinOferta: dijo «voy yo» y la suya aún no llega
export function cede(camino, sinOferta) {
  var t = camino.turno; if (!t || t.dir !== 'out') return false;
  var st = camino.out.get(t.id);
  camino.turno = null;
  if (st && st.ceder) st.ceder(!!sinOferta);
  return true;
}

function _llega(camino, ms) {
  if (camino.turno && camino.turno.dir === 'in') return Promise.resolve();
  return new Promise(function(res) {
    var t = setTimeout(fin, ms);
    function fin() { clearTimeout(t); camino._alEntrar = null; res(); }
    camino._alEntrar = fin;
  });
}

// Envía con turno: `envia(tr, callado)` hace UN intento. callado(e) = true si aquí se va a volver a intentar (no es un fallo: ni castigo ni aviso).
// o: { cedido, ocupado, parOcupado: códigos de ese camino; bpms: letras por ms que se suponen; grande; deviceId }
export function conTurno(camino, id, o, envia) {
  var cedidas = 0, reintentos = 0;
  var reserva = function() { var r = { deviceId: o.deviceId, cedida: true }; camino.out.set(id, r); return function() { if (camino.out.get(id) === r) camino.out.delete(id); }; }; // sigue «en vuelo»: el reenvío de pendientes no lo manda por otro lado
  var va = function(tr) {
    var callado = function(e) { var c = e && e.code; return c === o.cedido || (!!tr && c === o.parOcupado && reintentos < OCUPADO_REINTENTOS); };
    return envia(tr, callado).catch(function(e) {
      var c = e && e.code, suelta;
      if (tr && c === o.parOcupado && reintentos < OCUPADO_REINTENTOS) {
        reintentos++; suelta = reserva();
        return _pausa(OCUPADO_MS).then(function() { suelta(); return va(tr); });
      }
      if (c !== o.cedido && !(tr && c === o.ocupado)) throw e;
      if (++cedidas > CEDE_MAX) throw _err(o.ocupado);
      suelta = reserva();
      return (e.sinOferta ? _llega(camino, LLEGA_MS) : Promise.resolve()).then(function() {
        var ms = o.grande ? ESPERA_GRANDE_MS : MONTAR_MS + Math.round(((camino.turno && camino.turno.bytes) || 0) / o.bpms);
        return ms > ESPERA_MAX_MS && !o.grande ? false : camino._onLibre(ms);
      }).then(function(libre) { suelta(); if (!libre) throw _err(o.ocupado); return va(1); });
    });
  };
  return va(0);
}
