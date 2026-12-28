/**
 * satelite.js — F-39 (dueño 28-12): internet por satélite, donde la compañía lo dé. Es una red muy angosta y lenta: por ella salen textos y
 * adjuntos muy chicos (una nota de voz corta). Lo demás espera ⏳ y sale solo con Wi-Fi o datos normales; por Bluetooth y Wi-Fi, todo como siempre.
 * Lo dice el teléfono (NetChange.esSat): lanStatus.sat y el cambio de red de tipo «sat». Sin la parte nativa, nunca.
 */
export var SAT_MAX_B64 = 40000; // ~30 KB: unos 10 s de voz

/** Apunta si voy por satélite (y el roaming: en ninguno de los dos presto internet). Al volver la red normal sale y se baja lo que esperaba. */
export function ponSat(net, si, roaming) {
  si = si === true; var antes = net._sat === true; net._sat = si;
  if (net.gw && typeof net.gw.ponRoaming === 'function') net.gw.ponRoaming(roaming === true || si);
  if (si === antes) return;
  console.log('[NET] ' + (si ? 'Voy por satélite: solo textos y adjuntos chicos' : 'Ya no voy por satélite: sale lo que esperaba')); // i18n-ok: registro
  if (si) return;
  setTimeout(function() { var b = net.ble; try { if (net._sat) return; if (b && typeof b._blobRetryNow === 'function') b._blobRetryNow(); if (b && typeof b._netOnline === 'function' && net.online()) b._netOnline(); } catch (e) { console.warn('[NET] satélite: ' + (e && e.message)); } }, 0); // tras el cambio de red: si se cerraron las conexiones, al abrir otra ya sale todo
}
/** ¿Voy por satélite? net: el de la app si no se da. */
export function porSat(net) { var n = net || (typeof window !== 'undefined' && window.bleInterface && window.bleInterface.net); return !!(n && n._sat === true && !(typeof n.gwOnly === 'function' && n.gwOnly())); }
/** ¿Cabe por satélite algo de n letras en base64? Sin saber cuánto pesa, no. Fuera del satélite, siempre. */
export function cabeSat(net, n) { return !porSat(net) || (typeof n === 'number' && n > 0 && n <= SAT_MAX_B64); }
