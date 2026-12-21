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
 *   · K_pin solo con 1 contacto: del PIN (sal aleatoria de 16 bytes) con Argon2id (dueño 07-12; antes PBKDF2-SHA256 FX_PIN_ITERS
 *     vueltas: desde el 08-12-2026 solo pasando por el Keystore del guardián, OPRF); si no, ceros.
 * Trozos de la regla vieja (v1, sin K_bt): desde la prueba destructiva 3247 (decisión D) YA NO abren nada: fxKeyCandidates exige K_bt
 * (la parte en persona); las copias de la regla vieja se rehacen solas con la nueva (fenix.js _ownerTick → _resplit).
 */
import * as _A2W from 'hash-wasm/dist/argon2.umd.min.js';   // Argon2id en WebAssembly (MIT, ~30 KB)
import { argon2idAsync as _a2js } from '@noble/hashes/argon2.js'; // el mismo cálculo sin WebAssembly (respaldo: igual resultado, más lento)

export var FX_RULE = 2;                 // versión de la regla (va en el estado del dueño y en cada entrega)
export var FX_PIN_ITERS = 600000;       // PBKDF2-SHA256 de las copias hechas antes del 07-12 (siguen abriéndose)
// PIN de Fénix con Argon2id (dueño 07-12, APROBADO): ~1 s por intento en un teléfono medio y 64 MiB de memoria: lo que frena probar PINs
// fuera de línea. El PERFIL va en pz.i, un número fuera del rango de PBKDF2: un guardián con una versión vieja de la app solo guarda y
// devuelve s e i (fenix.js _onPut), y con eso el teléfono nuevo sabe que es Argon2id y con qué medidas. pz.kdf/pz.v van además.
export var FX_A2_PERFILES = { 1000000001: { m: 65536, t: 3, p: 1 } }; // m en KiB (64 MiB); t pasadas; p hilos
export var FX_PIN_A2 = 1000000001;      // el perfil con el que se pone un PIN nuevo
export var FX_PIN_MIN = 8;              // dueño 07-12: con 1 solo contacto (la única regla con PIN), 8 cifras como mínimo
// Tiempos crecientes tras un PIN equivocado al recuperar (dueño 07-12): 15 min, 30, 1 h, 2 h… (se dobla; tope 2^12 × 15 min)
export var FX_PIN_ESPERA = 15 * 60000;
// Seguridad 07-12 (aprobado): desde esta fecha, al recuperar ya NO se aceptan el PIN de PBKDF2 ni el de menos de FX_PIN_MIN cifras,
// salvo que pase por el Keystore del guardián (OPRF, fenix_oprf.js: ahí ya no se puede probar fuera de línea). Hasta entonces, las
// copias de 1 guardián se re-cifran solas con el esquema nuevo cuando el dueño está con su guardián (y Ajustes pide cambiar un PIN viejo).
// Prueba destructiva 3247 (decisión D del dueño): el corte se adelanta a YA (08-12-2026): el PIN de PBKDF2 o de menos de 8 cifras solo
// vale pasando por el Keystore del guardián (OPRF); fuera de línea ya no. La migración (re-cifrar con Argon2id + regla nueva) sigue sola.
export var FX_PIN_CORTE = Date.UTC(2026, 11, 8); // 8 de diciembre de 2026 (antes: 1 de marzo de 2027)
export var FX_AVISO_LONG = 48 * 3600000, FX_AVISO_SHORT = 24 * 3600000;
// S7b · P-18 interino (diseño S7 APROBADO c25b8ea): el dueño guarda como mucho UNA llave de la época anterior y solo este plazo después de
// rotar; luego sale del estado, de la copia (acc.ks) y del archivo de llaves. Como Signal con la SPK anterior y MLS con los secretos de
// época: una época vieja comprometida deja de abrir lo nuevo y, pasado el plazo, tampoco lo de antes. 400 días: más que un año sin
// rotar no deja segmentos sin abrir (el re-cifrado, fenix._segRecifrar, ya los pasó a la llave vigente).
export var FX_OLDK_TTL = 400 * 24 * 3600000;

// Cuántos trozos (n), cuántas confirmaciones (t), si hace falta PIN y cuánto dura el aviso, según los contactos válidos
export function fxRule(el) {
  el = Math.max(0, Math.floor(Number(el) || 0));
  if (!el) return null;
  var n = el >= 10 ? 10 : el >= 6 ? 6 : el >= 4 ? 4 : el;
  return { n: n, t: Math.min(n, 4), pin: n === 1, avisoMs: n >= 3 ? FX_AVISO_SHORT : FX_AVISO_LONG, r: FX_RULE };
}
// S2 (16-12): mínimo de atestaciones según los guardianes REALES (n del registro y de la lista firmada por la llave vieja; nunca lo que diga un peer
// ni cfg): piso = t de fxRule(n), nunca 1 con n ≥ 2 (t=1 solo con PIN, n=1); manda r.t si es mayor. Para n≥1 el piso es ≤ n (alcanzable).
export function fxMinT(n, rt) {
  n = Math.max(0, Math.floor(Number(n) || 0)); rt = Math.max(1, Math.floor(Number(rt) || 1));
  if (!n) return rt;
  var ru = fxRule(n);
  return Math.max(n >= 2 ? Math.max(2, ru.t) : 1, rt);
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

// ¿pz.i es un perfil de Argon2id? (si no, son las vueltas de PBKDF2 de una copia anterior)
export function fxPinA2(i) { return FX_A2_PERFILES[Number(i)] || null; }

// K_pin → 32 bytes. Con i = perfil de Argon2id: Argon2id(PIN, sal); si no, PBKDF2-SHA256(PIN, sal, i vueltas) (copias anteriores).
// El PIN se normaliza (sin espacios). o.sinWasm (pruebas): el respaldo sin WebAssembly
export async function fxPinKey(pin, saltHex, iters, o) {
  var p = String(pin == null ? '' : pin).replace(/\s+/g, '');
  if (!p || !/^[0-9a-f]{32}$/.test(saltHex || '')) return null;
  if (fxPinViejoFuera(p, iters, o)) { console.warn('[FENIX] PIN del formato anterior (PBKDF2 o de menos de ' + FX_PIN_MIN + ' cifras): ya no se acepta sin el guardián'); return null; }
  var a2 = fxPinA2(iters);
  if (a2) return _argon2(p, _hexU8(saltHex), a2, o);
  if (Number(iters) >= 1000000000) { console.warn('[FENIX] PIN con un formato que esta versión no conoce: actualiza Nexbeat'); return null; }
  var it = Math.max(100000, Math.min(5000000, Number(iters) || FX_PIN_ITERS));
  var base = await _subtle().importKey('raw', new TextEncoder().encode('NEXO-FENIX-PIN|v1|' + p), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await _subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: _hexU8(saltHex), iterations: it }, base, 256));
}
async function _argon2(p, salt, a2, o) {
  var pw = new TextEncoder().encode('NEXO-FENIX-PIN|v2|' + p);
  if (!(o && o.sinWasm)) {
    try {
      var hw = _A2W.argon2id ? _A2W : _A2W.default; // (en el paquete es un módulo CommonJS)
      var out = await hw.argon2id({ password: pw, salt: salt, parallelism: a2.p, iterations: a2.t, memorySize: a2.m, hashLength: 32, outputType: 'binary' });
      if (out && out.length === 32) return new Uint8Array(out);
    } catch (e) { console.warn('[FENIX] Argon2id sin WebAssembly (' + ((e && e.message) || e) + '): lo calculo en JavaScript (mismo resultado, más lento)'); }
  }
  return new Uint8Array(await _a2js(pw, salt, { t: a2.t, m: a2.m, p: a2.p, dkLen: 32, asyncTick: 25 }));
}
// ¿Ese PIN ya no vale? (pasada la fecha de corte, sin OPRF: PBKDF2 o menos de FX_PIN_MIN cifras). o = { oprf, now }
export function fxPinViejoFuera(p, iters, o) {
  // Prueba destructiva 3248: el corte ya pasó y ya NO depende de la fecha (ningún cambio futuro de FX_PIN_CORTE ni un reloj atrasado lo
  // reabren). PBKDF2 sigue solo para el camino del guardián (OPRF): sin él, el que olvidó su PIN viejo perdería esa vía.
  if (o && o.oprf) return false;
  return !fxPinA2(iters) || String(p).length < FX_PIN_MIN;
}
// PIN NUEVO: de FX_PIN_MIN a 12 cifras (al recuperar se acepta el de antes, aunque tenga 6)
export function fxPinOk(pin) { return new RegExp('^[0-9]{' + FX_PIN_MIN + ',12}$').test(String(pin == null ? '' : pin).replace(/\s+/g, '')); }
// s21-fx-pincorto (resto de S-12/P-21; NIST SP 800-63B: la longitud antes que la complejidad): con UN solo guardián el PIN es el único
// factor frente a quien tenga el pedazo (el guardián o quien le robe el teléfono): 8 cifras = 1e8 pruebas de Argon2id fuera de línea;
// 10 cifras, 100 veces más. Solo se AVISA al ponerlo (FOCO 0: la persona decide); setPin y recuperar no miran esto.
export var FX_PIN_RECO = 10;
export function fxPinCorto(pin) { var d = String(pin == null ? '' : pin).replace(/\s+/g, ''); return fxPinOk(d) && d.length < FX_PIN_RECO; }
// S12 (P-21, 15-12; NIST SP 800-63B §5.1.1.2, Signal PIN): un PIN NUEVO no puede ser trivial. SOLO al crear (setPin): al recuperar se acepta
// el de antes aunque sea débil (fxPinOk). Débil = ≤ 2 cifras distintas, tramo creciente/decreciente (mod 10), bloque repetido o lista corta.
var FX_PIN_COMUN = ['01012000', '01011980', '01011990', '01012001', '01012010', '01012020', '02022020', '12122012', '10203040', '11112222', '14789630',
  '12369874', '74108520', '96325874', '78945612', '12457896', '15935700', '12344321', '12312312', '11223344', '44332211', '55667788', '20202020', '20212021', '20222022', '20232023', '20242024', '20252025', '1234567890', '0987654321'];
// P-21 (15-12, FOCO 0 aviso y el usuario decide): TRIVIAL (≤ 2 cifras distintas, tramo creciente/decreciente, bloque repetido, vacío) se
// NIEGA siempre; ADIVINABLE (lista corta, teclado/pad numérico y FECHAS ddmmaaaa/mmddaaaa/aaaammdd 1940–2030, ~95k de 1e8) se AVISA y la
// persona decide («usar de todos modos»): lo que adivina quien conoce tu fecha de nacimiento. fxPinDebil = cualquiera de los dos (compat).
export function fxPinTrivial(pin) {
  var d = String(pin == null ? '' : pin).replace(/\s+/g, ''), n = d.length, i, p;
  if (!n) return true;
  var set = {}; for (i = 0; i < n; i++) set[d[i]] = 1;
  if (Object.keys(set).length <= 2) return true;
  var up = true, down = true;
  for (i = 1; i < n; i++) { var df = (Number(d[i]) - Number(d[i - 1]) + 10) % 10; if (df !== 1) up = false; if (df !== 9) down = false; }
  if (up || down) return true;
  for (p = 1; p <= n / 2; p++) { var rep = true; for (i = p; i < n; i++) if (d[i] !== d[i - p]) { rep = false; break; } if (rep) return true; }
  return false;
}
function _fechaOk(y, m, dd) { y = Number(y); m = Number(m); dd = Number(dd); if (y < 1940 || y > 2030 || m < 1 || m > 12 || dd < 1) return false; return dd <= new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function fxPinAdivinable(pin) {
  var d = String(pin == null ? '' : pin).replace(/\s+/g, '');
  if (FX_PIN_COMUN.indexOf(d) >= 0) return true;
  if (d.length === 8) { // fecha: ddmmaaaa, mmddaaaa, aaaammdd
    if (_fechaOk(d.slice(4), d.slice(2, 4), d.slice(0, 2)) || _fechaOk(d.slice(4), d.slice(0, 2), d.slice(2, 4)) || _fechaOk(d.slice(0, 4), d.slice(4, 6), d.slice(6))) return true;
  }
  return false;
}
export function fxPinDebil(pin) { return fxPinTrivial(pin) || fxPinAdivinable(pin); }
// Espera tras n PIN equivocados seguidos, y cuánto falta con el candado { n, until, seen } (el reloj atrasado a mano no la acorta)
export function fxPinEspera(n) { n = Math.floor(Number(n) || 0); return n <= 0 ? 0 : FX_PIN_ESPERA * Math.pow(2, Math.min(n - 1, 12)); }
export function fxPinFalta(lk, now) { return (lk && lk.until > 0) ? Math.max(0, lk.until - Math.max(now, Number(lk.seen) || 0)) : 0; }

// ¿La petición llegó por un enlace Bluetooth DIRECTO? (no internet «net:», no Wi-Fi «lan:», no sobre de Jump —sealed—, no saltos —hp—)
export function fxDirect(deviceId, info) {
  var d = String(deviceId || '').toLowerCase();
  if (!d || /^(lan|net|gw|jump)/.test(d) || /^netnx/.test(d)) return false;
  if (info && (info.sealed || info.net || info.relayed || Number(info.hp) > 0)) return false;
  return /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(d) || /^[0-9a-f-]{8,}$/.test(d); // MAC (Android) o id del enlace del nativo
}

// Las llaves posibles con lo que llegó: interpolación ⊕ K_bt (cada K_bt distinta recibida) ⊕ K_pin.
// Prueba destructiva 3247 (decisión D): ya NO la regla vieja (sin K_bt): con ella t guardianes juntos abrían la cuenta sin la parte en
// persona. Las copias de la regla vieja se rehacen solas con la nueva (fenix.js _ownerTick: s.r !== FX_RULE → _resplit).
export function fxKeyCandidates(interp, kbs, kp) {
  var out = [], seen = {};
  (kbs || []).forEach(function(kb) { var k = fxXor(interp, kb, kp); var h = Array.prototype.join.call(k, ','); if (!seen[h]) { seen[h] = 1; out.push({ k: k, kb: kb }); } });
  return out;
}

// S7b · P-25: la parte en persona (K_bt) que recibe cada guardián es DISTINTA: kb ⊕ SHA-256(etiqueta | dueño | idx | su trozo). Solo
// sirve junto con el trozo de ESE guardián (el que la entrega en persona también da su trozo): una kb suelta (filtrada, o la de otro
// guardián) no completa la llave con otros trozos. XOR: la misma función la quita. Hex de 64 → hex de 64 (null si no es válido)
export async function fxKbGuardian(kbHex, o, idx, shareHex) {
  if (!/^[0-9a-f]{64}$/.test(kbHex || '') || !/^[0-9a-f]{64}$/.test(shareHex || '')) return null;
  var h = new Uint8Array(await _subtle().digest('SHA-256', new TextEncoder().encode('NEXO-FENIX-KB|v1|' + String(o || '').toLowerCase() + '|' + Number(idx) + '|' + shareHex)));
  var x = fxXor(_hexU8(kbHex), h), out = '';
  for (var i = 0; i < 32; i++) out += ('0' + x[i].toString(16)).slice(-2);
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
