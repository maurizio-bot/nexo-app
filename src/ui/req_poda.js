/** S23 (E-11 bandeja, 3464): el tope de la bandeja de solicitudes (60) poda primero las solicitudes simples más viejas; una invitación
 *  (inv) o una aceptación (acc) no se pierde porque lleguen muchas solicitudes de desconocidos. La lista va con lo más nuevo primero. */
export function podarBandeja(arr, max) {
  var a = Array.isArray(arr) ? arr : [];
  if (a.length <= max) return a;
  var exceso = a.length - max, fuera = {};
  for (var i = a.length - 1; i >= 0 && exceso > 0; i--) { var x = a[i]; if (!x || (!x.inv && !x.acc)) { fuera[i] = 1; exceso--; } }
  for (var j = a.length - 1; j >= 0 && exceso > 0; j--) { if (!fuera[j]) { fuera[j] = 1; exceso--; } } // solo inv/acc de sobra: caen las más viejas
  return a.filter(function(_, k) { return !fuera[k]; });
}
