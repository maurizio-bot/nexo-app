// F-165 paso 1: buscar a alguien por su correo, comprobado con Google. Funciones PURAS: sin red, pantalla, almacén ni registro.
// Quien pasa los datos (llaves de Google, hora, testigo) es quien llama; aquí solo se calcula y se comprueba. Prueba: tests/sim/correogoogle.js.
import * as _A2W from 'hash-wasm/dist/argon2.umd.min.js';
import { argon2idAsync as _a2js } from '@noble/hashes/argon2.js'; // respaldo sin WebAssembly: mismo resultado, más lento
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';

var N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'); // orden de secp256k1
var A2 = { m: 65536, t: 3, p: 1 };           // caro a propósito: frena probar listas de correos
var JWT_MAX = 4096, IAT_FUTURO_S = 600, IAT_VIEJO_S = 8 * 86400;

function _utf8(s) { return new TextEncoder().encode(s); }
function _b64url(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function _deB64url(t) { var s = atob(t.replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
function _objeto(t) { var o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(_deB64url(t))); if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('forma'); return o; }

/** Correo en su forma única; '' si no vale. En Gmail los puntos y lo que va tras «+» no cuentan; en otros dominios no se toca. */
export function correoNorm(texto) {
  if (typeof texto !== 'string') return '';
  var t = texto.trim();
  if (!t || t.length > 254 || !/^[\x21-\x7e]+$/.test(t) || /[<>"(),:;\\[\]]/.test(t)) return ''; // antes de pasar a minúsculas: solo ASCII
  var p = t.toLowerCase().split('@');
  if (p.length !== 2) return '';
  var u = p[0], d = p[1], e = d.split('.');
  if (e.length < 2 || !e.every(function(x) { return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(x); })) return '';
  if (!u || u.length > 64 || u[0] === '.' || u[u.length - 1] === '.' || u.indexOf('..') >= 0) return '';
  if (d === 'gmail.com' || d === 'googlemail.com') { d = 'gmail.com'; u = u.split('+')[0].replace(/\./g, ''); if (!u) return ''; }
  return u + '@' + d;
}

/** Lo que Google firma dentro del testigo: ata la prueba a la llave pública ENTERA de la cuenta (el NEXO ID es corto). */
export function correoNonce(pkB64) { return _b64url(sha256(_utf8('NEXBEAT-CORREO-NONCE-v1|' + pkB64))); }

/** Base del correo para el mes de `dia` ('AAAA-MM-DD', UTC). o.sinWasm (pruebas): el respaldo sin WebAssembly. */
export async function correoBase(norm, dia, o) {
  var pw = _utf8('NEXBEAT-CORREO-v1|' + norm), sal = sha256(_utf8('NEXBEAT-CORREO-SAL-v1|' + dia.substring(0, 7))).slice(0, 16);
  if (!(o && o.sinWasm)) {
    try {
      var hw = _A2W.argon2id ? _A2W : _A2W.default; // (en el paquete es un módulo CommonJS)
      var out = await hw.argon2id({ password: pw, salt: sal, parallelism: A2.p, iterations: A2.t, memorySize: A2.m, hashLength: 32, outputType: 'binary' });
      if (out && out.length === 32) return new Uint8Array(out);
    } catch (e) { /* sin WebAssembly: el respaldo de abajo da lo mismo */ }
  }
  return new Uint8Array(await _a2js(pw, sal, { t: A2.t, m: A2.m, p: A2.p, dkLen: 32, asyncTick: 25 }));
}

/** Etiqueta del día en los relés: { sk, pub } */
export function correoEtiqueta(base, dia) {
  var x = BigInt('0x' + bytesToHex(sha256(_utf8('NEXBEAT-CORREO-TAG-v1|' + bytesToHex(base) + '|' + dia)))) % (N - 1n) + 1n; // igual que _scalar (net_link_shared)
  var sk = hexToBytes(x.toString(16).padStart(64, '0'));
  return { sk: sk, pub: bytesToHex(schnorr.getPublicKey(sk)) };
}

/** Llave AES-256-GCM. Quien cifra pone un IV de 12 bytes al azar por mensaje. */
export function correoLlave(base) { return sha256(_utf8('NEXBEAT-CORREO-ENC-v1|' + bytesToHex(base))); }

/**
 * ¿Este testigo de Google demuestra que `correo` es de la cuenta con llave `pk`? Nunca lanza. El primer fallo da `motivo`.
 * 'kid' = falta la llave de Google (quien llama lo trata como pendiente, no como falso). `exp` no decide: el testigo se guarda unos días.
 */
export async function correoPrueba(jwt, op) {
  var no = function(motivo) { return { ok: false, motivo: motivo, correo: '', kid: '', iat: 0 }; };
  var o = op || {}, t, cab, c, firma;
  try {
    if (typeof jwt !== 'string' || jwt.length > JWT_MAX) return no('forma');
    t = jwt.split('.');
    if (t.length !== 3 || !t.every(function(x) { return /^[A-Za-z0-9_-]+$/.test(x); })) return no('forma');
    cab = _objeto(t[0]); c = _objeto(t[1]); firma = _deB64url(t[2]);
  } catch (e) { return no('forma'); }
  if (cab.alg !== 'RS256') return no('alg');
  var ks = o.jwks && Array.isArray(o.jwks.keys) ? o.jwks.keys : [];
  var k = typeof cab.kid === 'string' && cab.kid ? ks.find(function(x) { return x && x.kid === cab.kid && x.kty === 'RSA'; }) : null;
  if (!k) return no('kid');
  try {
    var alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }; // solo la llave de la lista de Google, nunca una que venga en el testigo
    var llave = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e }, alg, false, ['verify']);
    if (!(await crypto.subtle.verify(alg, llave, firma, _utf8(t[0] + '.' + t[1])))) return no('firma');
  } catch (e) { return no('firma'); }
  if (c.iss !== 'accounts.google.com' && c.iss !== 'https://accounts.google.com') return no('iss');
  if (typeof c.aud !== 'string' || !c.aud || c.aud !== o.aud) return no('aud');
  if (c.email_verified !== true) return no('verificado');
  // Google solo responde por gmail.com y por las cuentas de empresa (hd); en otros dominios el correo pudo cambiar de dueño
  var dom = String(c.email || '').toLowerCase().split('@').pop();
  if (dom !== 'gmail.com' && dom !== 'googlemail.com' && !(typeof c.hd === 'string' && c.hd && c.hd.toLowerCase() === dom)) return no('dominio');
  if (typeof o.pk !== 'string' || !o.pk || c.nonce !== correoNonce(o.pk)) return no('nonce');
  var norm = correoNorm(c.email);
  if (!norm || norm !== correoNorm(o.correo)) return no('correo');
  var s = Number(o.ahora) / 1000;
  if (typeof c.iat !== 'number' || !(c.iat <= s + IAT_FUTURO_S) || !(c.iat >= s - IAT_VIEJO_S)) return no('iat');
  return { ok: true, motivo: '', correo: norm, kid: cab.kid, iat: c.iat };
}
