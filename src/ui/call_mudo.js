/**
 * call_mudo.js — F-279 (S24 y S23 1-01, videollamada de 25 min por el mismo Wi-Fi: la imagen parada 3 s, dos veces): el Wi-Fi deja de pasar sin
 * cerrarse (el teléfono cambia de antena) y la llamada no lo notaba hasta los 3 s. Con una conexión directa ya abierta y la imagen llegando por el
 * Wi-Fi, 1,2 s sin nada bastan: la llamada sigue por la directa. Mientras, una señal chica por segundo al Wi-Fi; en cuanto llegan dos del otro
 * seguidas se vuelve a él. Cada teléfono mira lo que le llega POR EL WI-FI (no por el otro camino): así pasan los dos. Puro, sin DOM.
 */
var MUDO_MS = 1200, TANTEO_MS = 1000, SEGUIDAS_MS = 2500, IMAGEN_MS = 500;

/** Llegó algo del otro (k: 'v' = imagen) por via. */
export function mudoLlega(c, via, k, now) {
  if (!/^lan:/i.test(String(via || ''))) return;
  c.lanSeguidas = c.sinLan && c.rxLanAt > c.sinLan && now - c.rxLanAt < SEGUIDAS_MS ? (c.lanSeguidas || 1) + 1 : 1;
  c.rxLanAt = now; if (k === 'v') c.rxLanVidAt = now;
  if (c.sinLan && c.lanSeguidas >= 2) c.sinLan = 0;
}
/** La llamada pasa a ir por el Wi-Fi: se cuenta desde ahora. */
export function mudoEmpieza(c, now) { c.rxLanAt = now; c.rxLanVidAt = 0; }
/** ¿Lo que sale ahora se salta el Wi-Fi? directa: hay conexión directa lista. tantea: manda la señal chica por el Wi-Fi. */
export function mudoSale(c, directa, now, tantea) {
  if (!directa || c.held || c.peerHeld) { c.sinLan = 0; if (c.held || c.peerHeld) c.rxLanAt = now; return false; }
  if (!c.sinLan && c.camino === 'lan' && c.rxLanVidAt && c.rxLanAt - c.rxLanVidAt < IMAGEN_MS && now - c.rxLanAt > MUDO_MS) { c.sinLan = now; c.lanSeguidas = 0; }
  if (!c.sinLan) return false;
  if (now - (c.tanteoAt || 0) >= TANTEO_MS) { c.tanteoAt = now; tantea(); }
  return true;
}
