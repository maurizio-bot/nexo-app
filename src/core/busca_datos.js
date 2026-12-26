// F-165/F-166, pieza 1: lo que se calcula de un correo o de un número para buscar a alguien. Funciones PURAS: sin red, pantalla, almacén
// ni registro. `clase` = 'correo' | 'numero': los textos fijos cambian con ella, así un número nunca cae en la etiqueta de un correo.
// Prueba: tests/sim/buscadatos.js (los ejemplos fijos del correo, en correogoogle.js).
import * as _A2W from 'hash-wasm/dist/argon2.umd.min.js';
import { argon2idAsync as _a2js } from '@noble/hashes/argon2.js'; // respaldo sin WebAssembly: mismo resultado, más lento
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { NUMERO_TABLA } from './numero_tabla.js';

var N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'); // orden de secp256k1
var A2 = { m: 65536, t: 3, p: 1 };           // caro a propósito: frena probar listas de correos o de números
var CLASES = { correo: 'NEXBEAT-CORREO', numero: 'NEXBEAT-NUMERO' };

function _utf8(s) { return new TextEncoder().encode(s); }
function _nom(clase) { if (!Object.prototype.hasOwnProperty.call(CLASES, clase)) throw new Error('clase'); return CLASES[clase]; }

/** Base para el mes de `dia` ('AAAA-MM-DD', UTC). `norm` = el correo o el número en su forma única. o.sinWasm (pruebas): el respaldo. */
export async function buscaBase(clase, norm, dia, o) {
  var c = _nom(clase), pw = _utf8(c + '-v1|' + norm), sal = sha256(_utf8(c + '-SAL-v1|' + dia.substring(0, 7))).slice(0, 16);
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
export function buscaEtiqueta(clase, base, dia) {
  var x = BigInt('0x' + bytesToHex(sha256(_utf8(_nom(clase) + '-TAG-v1|' + bytesToHex(base) + '|' + dia)))) % (N - 1n) + 1n; // igual que _scalar (net_link_shared)
  var sk = hexToBytes(x.toString(16).padStart(64, '0'));
  return { sk: sk, pub: bytesToHex(schnorr.getPublicKey(sk)) };
}

/** Llave AES-256-GCM. Quien cifra pone un IV de 12 bytes al azar por mensaje. */
export function buscaLlave(clase, base) { return sha256(_utf8(_nom(clase) + '-ENC-v1|' + bytesToHex(base))); }

// ---------- números ----------
var _pais = null, _porPref = null;
function _tabla() {
  if (_pais) return;
  _pais = {}; _porPref = {};
  NUMERO_TABLA.split(';').forEach(function(f) {
    var x = f.split(' '), c = { pre: x[1], sal: new RegExp('^(?:' + x[2] + ')'), mar: x[3], lar: x[4].split(',').map(Number) };
    _pais[x[0]] = c; (_porPref[c.pre] = _porPref[c.pre] || []).push(c);
  });
}
function _cabe(l, n) { return l.some(function(c) { return c.lar.indexOf(n.length) >= 0; }); }
// Fuera el prefijo de marcar (0, 8, 06, 1), una vez y solo si lo que queda tiene un largo del país. Donde el 0 es del número, no hay prefijo
function _sinMarcar(l, n) {
  for (var i = 0; i < l.length; i++) {
    var m = l[i].mar;
    if (m && n.indexOf(m) === 0 && l[i].lar.indexOf(n.length - m.length) >= 0 && (m[0] === '0' || !_cabe(l, n))) return n.substring(m.length);
  }
  return n;
}
// Lo que se añade o sobra al marcar en México, Argentina y Bielorrusia
function _movil(pre, n) {
  if (pre === '52') return /^(?:01|044|045)\d{10}$/.test(n) || /^1\d{10}$/.test(n) ? n.slice(-10) : n;
  if (pre === '375') return n.replace(/^80?(?=\d{9}$)/, ''); // Bielorrusia: 8 0 y el número
  if (pre === '54') {
    n = n.replace(/^0(?=\d{10,12}$)/, '');
    if (/^\d{12}$/.test(n)) n = n.replace(/^(11|(?!11)\d{3}|(?!11)\d{4})15(?=\d+$)/, '$1');
    if (/^15\d{8}$/.test(n)) return ''; // un móvil marcado desde su propia zona: sin la zona no se sabe cuál es
    return n.replace(/^9(?=\d{10}$)/, '');
  }
  return n;
}
function _arma(l, n) {
  var pre = l[0].pre, q = _movil(pre, n);
  if (q === n) q = _movil(pre, _sinMarcar(l, n));
  return _cabe(l, q) && pre.length + q.length >= 7 && pre.length + q.length <= 15 ? '+' + pre + q : '';
}
// Con su prefijo delante: el país sale del número (ningún prefijo es el principio de otro)
function _internacional(n) {
  for (var i = 1; i <= 3; i++) { var l = _porPref[n.substring(0, i)]; if (l) return _arma(l, n.substring(i)); }
  return '';
}

/**
 * Número en su forma única, '+' y cifras; '' si no vale. `pais` = el de la SIM ('MX'), para lo escrito sin prefijo; sin él, solo con prefijo.
 * Dos personas que escriben el mismo número de maneras distintas tienen que dar lo mismo. Lo que sale se enseña antes de buscar.
 */
export function numeroNorm(texto, pais) {
  if (typeof texto !== 'string' || texto.length > 60) return '';
  _tabla();
  var t = texto.replace(/[\u0660-\u0669\u06f0-\u06f9\uff10-\uff19]/g, function(d) { return String(d.charCodeAt(0) & 15); }).replace(/\uff0b/g, '+')
    .replace(/[\s\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff().\/\-\u2010-\u2015\u2212]/g, '');
  if (!/^\+?\d{4,25}$/.test(t)) return '';
  if (t[0] === '+') return _internacional(t.substring(1));
  var p = typeof pais === 'string' ? pais.toUpperCase() : '', c = Object.prototype.hasOwnProperty.call(_pais, p) ? _pais[p] : null, r;
  if (!c) return /^00/.test(t) ? _internacional(t.substring(2)) : '';
  var sal = c.sal.exec(t);
  if (sal && (r = _internacional(t.substring(sal[0].length)))) return r;
  if (/^00/.test(t)) return _internacional(t.substring(2)); // ningún número de un país empieza por 00
  if ((r = _arma([c], t))) return r;
  return t.indexOf(c.pre) === 0 ? _arma([c], t.substring(c.pre.length)) : '';
}
