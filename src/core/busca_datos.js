// F-165/F-166, pieza 1: lo que se calcula de un correo o de un número (ya en su forma única: correo_google.js y
// numero.js) para buscar a alguien. Funciones PURAS: sin red, pantalla, almacén ni registro.
// `clase` = 'correo' | 'numero': los textos fijos cambian con ella, así un número nunca cae en la etiqueta de un correo.
// Prueba: tests/sim/buscadatos.js (los ejemplos fijos del correo, en correogoogle.js).
import * as _A2W from 'hash-wasm/dist/argon2.umd.min.js';
import { argon2idAsync as _a2js } from '@noble/hashes/argon2.js'; // respaldo sin WebAssembly: mismo resultado, más lento
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';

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
