/**
 * fenix_regla.js — Fénix fase 3, puntos 4 y 5 (docs/FENIX.md, APROBADO por el dueño 06-12): la regla que se ajusta a los contactos y
 * la llave en tres partes. Funciones sin estado (las usan fenix.js, fenix_rec.js y las pruebas tests/sim/fenix3.js).
 *
 * Regla (n = contactos válidos): 4 o más → 4 confirmaciones; 3 → 3; 2 → 2; 1 → 1 + PIN de Fénix; 0 → nada. Siempre UNA de ellas en
 * persona (Bluetooth directo), y eso es CRIPTOGRÁFICO, no solo de pantalla:
 *   K (la llave de la copia y de los segmentos) = K_bt ⊕ K_sh ⊕ K_pin
 *   · K_sh se parte con Shamir t de n (un trozo por guardián, como antes);
 *   · K_bt la tienen TODOS los guardianes, pero solo la entregan cuando la petición llega por un enlace Bluetooth directo (ni Jump,
 *     ni puente, ni Wi-Fi, ni internet): sin una confirmación en persona falta K_bt y la copia no se abre (AES-GCM lo comprueba);
 *   · K_pin solo con 1 contacto: PBKDF2-SHA256 del PIN (sal aleatoria de 16 bytes, FX_PIN_ITERS vueltas); si no, ceros.
 * Trozos de la regla vieja (v1, sin K_bt): K = interpolación tal cual; el teléfono nuevo prueba las dos (fxKeyCandidates).
 */
export var FX_RULE = 2;                 // versión de la regla (va en el estado del dueño y en cada entrega)
export var FX_PIN_ITERS = 600000;       // PBKDF2-SHA256 (recomendación OWASP 2023 para SHA-256)
export var FX_AVISO_LONG = 48 * 3600000, FX_AVISO_SHORT = 24 * 3600000;

// Cuántos trozos (n), cuántas confirmaciones (t), si hace falta PIN y cuánto dura el aviso, según los contactos válidos
export function fxRule(el) {
  el = Math.max(0, Math.floor(Number(el) || 0));
  if (!el) return null;
  var n = el >= 10 ? 10 : el >= 6 ? 6 : el >= 4 ? 4 : el;
  return { n: n, t: Math.min(n, 4), pin: n === 1, avisoMs: n >= 3 ? FX_AVISO_SHORT : FX_AVISO_LONG, r: FX_RULE };
}
// El aviso tras recuperar, según los trozos de la cuenta recuperada (24 h con 3 o más; 48 h con 1 o 2)
export function fxAvisoMs(n) { return (Number(n) || 0) >= 3 ? FX_AVISO_SHORT : FX_AVISO_LONG; }

export function fxXor() {
  var out = new Uint8Array(32);
  for (var a = 0; a < arguments.length; a++) { var b = arguments[a]; if (!b) continue; for (var i = 0; i < 32; i++) out[i] ^= b[i]; }
  return out;
}

function _subtle() { return (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) || (globalThis.crypto && globalThis.crypto.subtle); }
function _hexU8(h) { var o = new Uint8Array(h.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }

// K_pin = PBKDF2-SHA256(PIN, sal, vueltas) → 32 bytes. El PIN se normaliza (sin espacios)
export async function fxPinKey(pin, saltHex, iters) {
  var p = String(pin == null ? '' : pin).replace(/\s+/g, '');
  if (!p || !/^[0-9a-f]{32}$/.test(saltHex || '')) return null;
  var it = Math.max(100000, Math.min(5000000, Number(iters) || FX_PIN_ITERS));
  var base = await _subtle().importKey('raw', new TextEncoder().encode('NEXO-FENIX-PIN|v1|' + p), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await _subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: _hexU8(saltHex), iterations: it }, base, 256));
}
export function fxPinOk(pin) { return /^[0-9]{6,12}$/.test(String(pin == null ? '' : pin).replace(/\s+/g, '')); }

// ¿La petición llegó por un enlace Bluetooth DIRECTO? (no internet «net:», no Wi-Fi «lan:», no sobre de Jump —sealed—, no saltos —hp—)
export function fxDirect(deviceId, info) {
  var d = String(deviceId || '').toLowerCase();
  if (!d || /^(lan|net|gw|jump)/.test(d) || /^netnx/.test(d)) return false;
  if (info && (info.sealed || info.net || info.relayed || Number(info.hp) > 0)) return false;
  return /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(d) || /^[0-9a-f-]{8,}$/.test(d); // MAC (Android) o id del enlace del nativo
}

// Las llaves posibles con lo que llegó: interpolación ⊕ K_bt (cada K_bt distinta recibida) ⊕ K_pin; y la regla vieja (sin K_bt)
export function fxKeyCandidates(interp, kbs, kp) {
  var out = [], seen = {};
  (kbs || []).forEach(function(kb) { var k = fxXor(interp, kb, kp); var h = Array.prototype.join.call(k, ','); if (!seen[h]) { seen[h] = 1; out.push({ k: k, kb: kb }); } });
  if (!kp) out.push({ k: fxXor(interp), kb: null, v1: true });
  return out;
}

// Lista de guardianes firmada por el dueño al respaldar (con sus claves y la lista de sus contactos): con ella un contacto que no
// conoce a un guardián puede comprobar su «No fue él», y el guardián sabe a quién avisar. Texto firmado con etiqueta propia.
export function fxRosBody(r) {
  return ['NEXO-FX-ROS', 1, r.nx, r.ts, (r.g || []).map(function(x) { return x[0] + ':' + x[1]; }).join(','), (r.cs || []).join(',')].join('|');
}
// Aviso «recuperé mi cuenta en otro teléfono» (lo firma la identidad de la cuenta) y «No fue él» (lo firma quien lo toca)
export function fxAvisoBody(a) { return ['NEXO-FX-AVISO', 1, a.nx, a.rs, a.rd, a.ms].join('|'); }
export function fxVetoBody(v) { return ['NEXO-FX-NOFUE', 1, v.o, v.rs, v.rd, v.by, v.ts].join('|'); }
