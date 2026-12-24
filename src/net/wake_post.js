// 3248 (dueño 19-11, diagnóstico del S24 «toque a …: no salió (Failed to fetch)»): el toque (POST al enviador) lo bloqueaba el
// WebView: un POST con «application/json» manda antes una pregunta (OPTIONS) y el servicio la contestaba 405 sin permisos CORS.
// Ahora el POST es «simple» (text/plain: sin pregunta previa; el servicio lee el cuerpo igual). Si el servicio no manda CORS el
// navegador no deja leer la respuesta aunque el toque ya salió: se reintenta en modo opaco para saber si fue la red o solo eso.
// Devuelve { status, opaque }. fetchFn solo para probar.
export function wakePost(url, token, fetchFn) {
  var f = fetchFn || fetch;
  var body = JSON.stringify({ to: token });
  var headers = { 'Content-Type': 'text/plain;charset=UTF-8' };
  return f(url, { method: 'POST', headers: headers, body: body }).then(function(res) {
    return { status: res ? res.status : 0, opaque: false };
  }, function() {
    return f(url, { method: 'POST', mode: 'no-cors', headers: headers, body: body }).then(function() { return { status: 0, opaque: true }; });
  });
}

// F-100 (23-12): ¿el toque salió? El servicio puede estar caído, sin cupo o fuera de alcance: eso no es un toque dado y se repite pronto.
// 'bien' = llegó y contestó (también si lo rechaza a propósito: 403, 404) · 'mal' = 5xx o 429 · 'duda' = respuesta que no se deja leer
// (nuestro servicio siempre la deja leer: suele ser una página de error del proveedor, pero el toque quizá salió).
export function toqueSalio(res) {
  if (res && res.opaque) return 'duda';
  var st = (res && Number(res.status)) || 0;
  return (st >= 500 || st === 429 || st === 0) ? 'mal' : 'bien';
}
// Espera hasta repetir un toque que no salió (±20 % al azar, para que al volver el servicio no le caigan todos a la vez).
var TOQUE_REPITE_MS = [30000, 60000, 120000, 300000], TOQUE_DUDAS_MAX = 3;
export function toqueRepite(fallo, como, ahora, rnd) {
  if (como === 'bien') return null;
  var n = ((fallo && fallo.n) || 0) + 1, dudas = ((fallo && fallo.dudas) || 0) + (como === 'duda' ? 1 : 0);
  var espera = TOQUE_REPITE_MS[Math.min(n, TOQUE_REPITE_MS.length) - 1] * (0.8 + 0.4 * (typeof rnd === 'number' ? rnd : Math.random()));
  return { n: n, dudas: dudas, en: dudas > TOQUE_DUDAS_MAX ? Infinity : ahora + Math.round(espera) };
}
