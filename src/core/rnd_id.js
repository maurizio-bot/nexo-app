// Prueba destructiva 3247 (zona 4, cripto): los ids de mensaje salían de Math.random (predecibles: quien viera unos cuantos podía adivinar
// los siguientes y adelantar un acuse o pisar un id). Ahora de crypto.getRandomValues; mismo formato (n caracteres base36).
var B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
export function rndId(n) {
  n = n || 6;
  var u = new Uint8Array(n), s = '';
  var c = (typeof globalThis !== 'undefined' && globalThis.crypto) || (typeof window !== 'undefined' && window.crypto);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(u);
  else for (var i = 0; i < n; i++) u[i] = Math.floor(Math.random() * 256); // i18n-ok: sin WebCrypto (no pasa en Android)
  for (var k = 0; k < n; k++) s += B36.charAt(u[k] % 36);
  return s;
}
