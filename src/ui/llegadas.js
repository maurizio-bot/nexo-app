// PUERTA DE LLEGADAS — orden del dueño 09-12 (diag. nx126df3f4): «la prioridad son los mensajes de llegada; la sincronía arranca DESPUÉS
// de que hayan llegado». Al abrir la app (en frío o al volver) la sincronía salía antes de que entrara lo recibido: lo que la parte nativa
// guardó con la app cerrada (net_link._drainBg, dentro del tick), lo que la cola de recibidos (_payloadChain) aún metía y lo que los relés
// aún mandaban. Comparaba sin eso → «PÉRDIDA» falsa y reenvíos. Ahora sendSessionSync y la respuesta a un «ss» esperan aquí: drenado
// nativo hecho + primera respuesta (EOSE) de un relé desde ese momento (net_link.arrivalsSettled, tope ARRIVALS_MAX_MS) + la cola de
// recibidos asentada (tope CHAIN_MAX_MS). Sin internet o sin parte de red, no se espera nada de eso.
var POLL_MS = 150, CHAIN_MAX_MS = 3000, QUIET_MS = 500, QUIET_MAX_MS = 3000;
// Lo recibido se descifra y se guarda FUERA de la cola (_handlePayload no espera a eso): tras la cola se espera además a que no entre
// nada nuevo en QUIET_MS desde el último mensaje recibido o el drenado nativo (tope QUIET_MAX_MS)
var _lastRx = 0;
try { if (typeof window !== 'undefined') window.addEventListener('nexo:ble:messageReceived', function() { _lastRx = Date.now(); }); } catch (e) {}

export function afterArrivals(bi, why) {
  var net = bi && bi.net, t0 = Date.now();
  var settled = function() { try { return !net || typeof net.arrivalsSettled !== 'function' || net.arrivalsSettled(); } catch (e) { return true; } };
  var abierta = settled();   // fuera de la ventana de arranque / vuelta a la app: nada que esperar salvo la cola (como siempre)
  var wait = abierta ? Promise.resolve() : new Promise(function(res) {
    var iv = setInterval(function() { if (settled()) { clearInterval(iv); res(); } }, POLL_MS);
  });
  return wait.then(function() {
    var ch = bi && bi._payloadChain;   // lo recibido (Bluetooth, Wi-Fi, internet) que aún se está metiendo en el chat
    if (!ch || typeof ch.then !== 'function') return null;
    return Promise.race([ch.then(function() {}, function() {}), new Promise(function(r) { setTimeout(r, CHAIN_MAX_MS); })]);
  }).then(function() {
    if (abierta) return null;
    var q0 = Date.now();
    var quiet = function() { var last = Math.max(_lastRx, (net && net._arrDrainAt) || 0); return Date.now() - last >= QUIET_MS || Date.now() - q0 >= QUIET_MAX_MS; };
    if (quiet()) return null;
    return new Promise(function(res) { var iv = setInterval(function() { if (quiet()) { clearInterval(iv); res(); } }, 100); });
  }).then(function() {
    var ms = Date.now() - t0;
    if (ms >= 300) console.log('[SYNC] ' + (why || 'sincronía') + ': espero a que entre lo recibido (' + ms + ' ms)'); // i18n-ok: registro
  });
}
