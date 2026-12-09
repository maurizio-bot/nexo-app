// Prueba destructiva 3247 (zona 4, cripto): los ids de mensaje salían de Math.random (predecibles: quien viera unos cuantos podía adivinar
// los siguientes y adelantar un acuse o pisar un id). Ahora de crypto.getRandomValues; mismo formato (n caracteres base36).
var B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
export function rndId(n) {
  n = n || 6;
  var s = '';
  var c = (typeof globalThis !== 'undefined' && globalThis.crypto) || (typeof window !== 'undefined' && window.crypto);
  // Prueba destructiva 3248 (F4-5): sin sesgo: solo bytes < 252 (7 × 36); con «% 36» de todo el byte, 0–3 salían un 14 % más
  while (s.length < n) {
    var u = new Uint8Array(n * 2);
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(u);
    else for (var i = 0; i < u.length; i++) u[i] = Math.floor(Math.random() * 256); // i18n-ok: sin WebCrypto (no pasa en Android)
    for (var k = 0; k < u.length && s.length < n; k++) if (u[k] < 252) s += B36.charAt(u[k] % 36);
  }
  return s;
}
