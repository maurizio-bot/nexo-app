/**
 * Nexbeat — cifrado de la COPIA DE LA CUENTA (Fénix fase 3, 06-12; docs/FENIX.md §Fase 3 puntos 2 y 3). Sin estado; WebCrypto.
 *
 * Archivo del teléfono (JSON, «Nexbeat-cuenta.nexbeat»): la cuenta va cifrada con una llave aleatoria D (AES-256-GCM). D va
 * envuelta dos veces:
 *   wp = D cifrada con la CONTRASEÑA: clave AES-256-GCM de PBKDF2-SHA256 (ITER iteraciones, sal aleatoria de 16 bytes).
 *   wl = D cifrada con L (llave aleatoria guardada en Google Block Store), si el teléfono tiene Google: así, tras reinstalar, el
 *        archivo se abre sin contraseña si la cuenta no cabía entera en Block Store.
 * Datos adicionales (AAD) de cada pieza: formato, versión, para qué es, NEXO ID y (las de la contraseña) iteraciones y sal: cambiar
 * cualquiera de ellos hace fallar GCM. Con D guardada en el teléfono (almacenamiento de la app, cifrado en reposo) la copia se refresca
 * sola sin volver a pedir la contraseña.
 *
 * Block Store (límite real de Google: 16 entradas de 4 KB como mucho cada una): nexbeat_l = { v, nx, l } y, si cabe, la cuenta cifrada
 * con L (AES-256-GCM, AAD con el NEXO ID) troceada en nexbeat_c0…c13 (≤ BS_TROZO bytes cada uno, ≤ BS_MAX en total). Si no cabe, solo
 * va L (la cuenta se abre entonces con el archivo del teléfono, sin contraseña).
 *
 * Seguridad 07-12 (B, APROBADO por el dueño): antes, con la cuenta de Google y el bloqueo de pantalla, la cuenta volvía SIN preguntar
 * nada. Ahora, si la cuenta tiene PIN de Fénix o guardianes, lo de Google va con CANDADO (formato v2): la cuenta (y el wl del archivo,
 * ahora «wm») van cifrados con una llave M; M solo sale envuelta con HKDF(L ‖ a2) (a2 = Argon2id del PIN de Fénix) y/o con
 * HKDF(L ‖ K_bt) (K_bt = la parte «en persona» que un guardián entrega solo tras confirmar por Bluetooth directo). L sola ya no abre.
 * Sin PIN ni guardianes, como antes (v1), y Ajustes lo dice. Límite: con L (Google + bloqueo de pantalla) el PIN se puede probar fuera
 * de línea (Argon2id lo frena, no lo impide); un guardián malicioso + Google abre (como ya abre «en persona» con 1 contacto).
 *
 * S7b · P-21 (prueba destructiva 3341; decisiones D y E del dueño): (1) L ya NO va en claro en `nexbeat_l`. Iba en el MISMO almacén que
 * la cuenta cifrada, así que no añadía nada contra quien lee Block Store y daba la falsa idea de un segundo factor: el formato v3 envuelve
 * M solo con HKDF(a2 | K_bt) atado al NEXO ID, sin L. (2) Con el perfil viejo PBKDF2 (600 000 vueltas, PIN de 6: ~5 h con 8 núcleos) la
 * envoltura del PIN NO se arma (entradasBS) y lo ya subido con ese perfil se borra (copia_cuenta.copiaSync); al poner el PIN Argon2id se
 * reescribe todo. Como Signal SVR / WhatsApp E2EE backup: nada que salga del teléfono deja probar PINs baratos. El v2 (con L) aún se LEE
 * para no dejar sin cuenta a quien recupera con una copia de antes; cada sincronización lo reescribe en v3.
 */
import { fxPinA2 } from './fenix_regla.js';
import { ShardCrypto } from './shard_crypto.js';
export var FORMATO = 'nexbeat-copia';
export var ITER = 600000;                 // PBKDF2-SHA256: lo recomendado hoy (OWASP 2023) para SHA-256
export var BS_TROZO = 3900, BS_TROZOS = 14, BS_MAX = BS_TROZO * BS_TROZOS;

function _s() { return window.crypto.subtle; }
function _rand(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
function _utf8(s) { return new TextEncoder().encode(s); }
export function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
export function unb64(b) { var s = atob(b), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
function _nid(x) { return String(x || '').trim().toLowerCase(); }
function _aad(parte, nx, kdf) { return _utf8(FORMATO + '|v1|' + parte + '|' + _nid(nx) + (kdf ? '|' + kdf.it + '|' + kdf.sal : '')); }
function _key(raw, uso) { return _s().importKey('raw', raw, 'AES-GCM', false, uso); }
async function _enc(raw, data, aad) {
  var iv = _rand(12), ct = new Uint8Array(await _s().encrypt({ name: 'AES-GCM', iv: iv, additionalData: aad }, await _key(raw, ['encrypt']), data));
  return { iv: b64(iv), ct: b64(ct) };
}
async function _dec(raw, box, aad) {
  return new Uint8Array(await _s().decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: aad }, await _key(raw, ['decrypt']), unb64(box.ct)));
}
async function _claveDe(pass, kdf) {
  var base = await _s().importKey('raw', _utf8(String(pass).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await _s().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(kdf.sal), iterations: kdf.it }, base, 256));
}

// Candado (v2): llave que envuelve M con L y el factor (a2 del PIN o K_bt de un guardián)
async function _candadoLlave(L, factor, uso) {
  var base = await _s().importKey('raw', _cat(unb64(L), factor), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await _s().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: _utf8(FORMATO + '|candado|v2'), info: _utf8(uso) }, base, 256));
}
// v3 (P-21): sin L; el factor (a2 o K_bt) y el NEXO ID
async function _candadoLlave3(factor, uso, nx) {
  var base = await _s().importKey('raw', factor, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await _s().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: _utf8(FORMATO + '|candado|v3'), info: _utf8(uso + '|' + _nid(nx)) }, base, 256));
}
function _cat(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
function _hexU8(h) { var o = new Uint8Array(h.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }

/** S #6/S-2 (v4): umbral de W entre los guardianes = max(2, t) (nunca 1 guardián solo), sin pasar de n. n < 2: sin umbral (hace falta el PIN). */
export function kwUmbral(n, t) { n = Number(n) || 0; return n < 2 ? 1 : Math.min(n, Math.max(2, Number(t) || 2)); }
/** Reparte W (hex, 32 B) en n partes con umbral kwUmbral (Shamir, GF(2^8), como SLIP-39): [{ i: 1..n, v: hex }]. n = 1: la parte es W misma. */
export async function kwReparto(Whex, n, t) {
  if (!/^[0-9a-f]{64}$/.test(Whex || '') || !(n >= 1 && n <= 255)) throw new Error('kw');
  if (n < 2) return [{ i: 1, v: Whex }];
  var sc = new ShardCrypto(); sc.n = n; sc.k = kwUmbral(n, t);
  return sc.splitSecret(_hexU8(Whex)).map(function(x) { return { i: x.index, v: String(x.value).toLowerCase() }; });
}
// W con exactamente tw partes de índices distintos 1..255 de la época vigente (o3′: las de otra ep se descartan ANTES de contar; i = 0 es el secreto: fuera)
function _kwCombos(partes, ep, tw) {
  var seen = {}, ok = [];
  (partes || []).forEach(function(p) {
    if (!p || p.ep !== ep || !(p.i >= 1 && p.i <= 255) || Math.floor(p.i) !== p.i || !/^[0-9a-f]{64}$/.test(p.v || '') || seen[p.i]) return;
    seen[p.i] = 1; ok.push(p);
  });
  if (ok.length < tw) return [];
  var out = [], idx = [];
  (function rec(from) {
    if (out.length >= 64) return;
    if (idx.length === tw) { out.push(idx.map(function(k) { return ok[k]; })); return; }
    for (var k = from; k < ok.length; k++) { idx.push(k); rec(k + 1); idx.pop(); }
  })(0);
  return out;
}
function _kwW(combo) {
  if (combo.length === 1) return _hexU8(combo[0].v);
  var sc = new ShardCrypto();
  return sc.interpAt(combo.map(function(p) { return { x: p.i, y: _hexU8(p.v) }; }), 0);
}
function _kwAad(g, nx) { return _aad('gkw|v4|' + g.n + '|' + g.t + '|' + g.ep, nx); }

/** Llave nueva para la copia (D) o para Block Store (L): 32 bytes aleatorios en base64. */
export function llaveNueva() { return b64(_rand(32)); }

/** Prepara las envolturas con la contraseña (lo que tarda: PBKDF2). Devuelve { D, kdf, wp } para guardar en el teléfono. */
export async function envolverConClave(pass, nx, D) {
  var kdf = { n: 'PBKDF2-SHA256', it: ITER, sal: b64(_rand(16)) };
  var P = await _claveDe(pass, kdf);
  return { D: D, kdf: kdf, wp: await _enc(P, unb64(D), _aad('wp', nx, kdf)) };
}

/** El archivo de la copia (texto JSON) con la cuenta de ahora. est = { D, kdf, wp } (+ L para wl). */
export async function archivoCopia(acc, est, L, M) {
  var nx = _nid(acc.nexoId);
  var o = { f: FORMATO, v: 1, nx: nx, ts: Date.now(), kdf: est.kdf, wp: est.wp };
  // con candado: lo de Google (L) ya no abre el archivo. Prueba destructiva 3248 (decisión B del dueño): ya no se escribe «wl» (D con L
  // sola): sin candado el archivo se abre solo con su contraseña (L iba en claro en Google: quien tuviera la cuenta de Google lo abría)
  if (M) o.wm = await _enc(unb64(M), unb64(est.D), _aad('wm', nx));
  var body = await _enc(unb64(est.D), _utf8(JSON.stringify(acc)), _aad('cuenta', nx, est.kdf));
  o.iv = body.iv; o.ct = body.ct;
  return JSON.stringify(o);
}

/** Lee el texto de un archivo: el objeto si tiene el formato, si no null (no es una copia de Nexbeat). */
export function leerArchivo(txt) {
  try { var o = JSON.parse(String(txt || '')); return (o && o.f === FORMATO && o.v === 1 && o.kdf && o.wp && o.ct && /^nx[0-9a-z]{8}$/.test(o.nx || '')) ? o : null; } catch (e) { return null; }
}

/** Abre la copia. Con { pass } o con { L }. Devuelve { acc, D } o lanza Error('clave') (contraseña mala / L de otra cuenta) o
 *  Error('danada') (la llave abre pero la cuenta no pasa la comprobación de GCM: archivo alterado o dañado). */
export async function abrirArchivo(o, cred) {
  var D = null;
  try {
    if (cred && cred.pass != null) D = await _dec(await _claveDe(cred.pass, o.kdf), o.wp, _aad('wp', o.nx, o.kdf));
    else if (cred && cred.M && o.wm) D = await _dec(unb64(cred.M), o.wm, _aad('wm', o.nx));
    // (3248, decisión B: el «wl» de un archivo de antes ya no se abre con L sola; con su contraseña, sí)
  } catch (e) { D = null; }
  if (!D) throw new Error('clave');
  var acc;
  try { acc = JSON.parse(new TextDecoder().decode(await _dec(D, { iv: o.iv, ct: o.ct }, _aad('cuenta', o.nx, o.kdf)))); } catch (e) { throw new Error('danada'); }
  if (!acc || _nid(acc.nexoId) !== o.nx) throw new Error('danada');
  return { acc: acc, D: b64(D) };
}

/** Entradas de Block Store (nombre → base64). Sin la cuenta si no cabe (grande: true). L ya no se usa (P-21, v3): se acepta por
 *  compatibilidad de la llamada. El PIN con perfil PBKDF2 no se envuelve (P-21 decisión D). */
export async function entradasBS(acc, L, candado, M) {
  var nx = _nid(acc.nexoId), g = null;
  if (candado && candado.pin && !fxPinA2(candado.pin.i)) { candado = Object.assign({}, candado); delete candado.pin; }
  // Prueba destructiva 3247 (E): ya no se arma la copia ABIERTA (v1: la cuenta con L, y L en claro al lado). Sin candado, nada a Google.
  var kw = candado && candado.kw; if (kw && kw.n < 2 && !candado.pin) kw = null;
  if (!(candado && M && (candado.pin || candado.kb || kw))) throw new Error('sin candado: la cuenta no va a Google');
  // Seguridad 07-12 (B): con PIN de Fénix o guardianes, la cuenta va con M y M envuelta con L + (a2 del PIN | K_bt)
  if (candado && M && (candado.pin || candado.kb || kw)) {
    g = {};
    if (candado.pin) g.pin = { s: candado.pin.s, i: candado.pin.i, w: await _enc(await _candadoLlave3(_hexU8(candado.pin.a2), 'pin', nx), unb64(M), _aad('gpin', nx)) };
    if (kw) { // v4: la vía guardianes pide t partes (Shamir) y NO se envuelve la kb de uno solo; n = 1: W ‖ a2 (PIN Argon2id)
      var gk = { n: kw.n, t: kwUmbral(kw.n, kw.t), ep: kw.ep | 0 };
      var kf = kw.n < 2 ? _cat(_hexU8(kw.W), _hexU8(candado.pin.a2)) : _hexU8(kw.W);
      gk.w = await _enc(await _candadoLlave3(kf, 'kw', nx), unb64(M), _kwAad(gk, nx)); g.kw = gk;
    } else if (candado.kb) g.kb = { w: await _enc(await _candadoLlave3(_hexU8(candado.kb), 'kb', nx), unb64(M), _aad('gkb', nx)) };
  }
  var box = await _enc(unb64(M), _utf8(JSON.stringify(acc)), _aad('bs2', nx));
  var raw = new Uint8Array(12 + unb64(box.ct).length); raw.set(unb64(box.iv)); raw.set(unb64(box.ct), 12);
  var out = {}, n = 0, grande = raw.length > BS_MAX;
  if (!grande) for (var i = 0; i < raw.length; i += BS_TROZO) out['nexbeat_c' + (n++)] = b64(raw.subarray(i, i + BS_TROZO));
  out.nexbeat_l = b64(_utf8(JSON.stringify({ v: g && g.kw ? 4 : 3, nx: nx, n: n, grande: grande ? 1 : 0, g: g })));
  return { entradas: out, trozos: n, grande: grande, candado: true };
}

/** Lo que hay en Block Store: { nx, L, acc|null } o null si no hay nada nuestro. La cuenta solo si GCM la da por buena. */
export async function leerBS(entradas) {
  if (!entradas || !entradas.nexbeat_l) return null;
  var h;
  try { h = JSON.parse(new TextDecoder().decode(unb64(entradas.nexbeat_l))); } catch (e) { return null; }
  if (!h || (h.v !== 1 && h.v !== 2 && h.v !== 3 && h.v !== 4) || !/^nx[0-9a-z]{8}$/.test(h.nx || '') || (h.v < 3 && !h.l)) return null;
  var acc = null;
  // Prueba destructiva 3248 (decisión B del dueño): la copia ABIERTA de una versión anterior (v1: la cuenta con L y L en claro al lado) ya
  // NO se abre: quien tuviera la cuenta de Google se llevaba la cuenta de Nexbeat sin preguntar nada. Se recupera con la contraseña de la
  // copia del teléfono o con Fénix (guardianes). Al sincronizar, la app la borra (copia_cuenta.copiaSync).
  if (h.v === 1) return { nx: h.nx, L: null, acc: null, viejo: true };
  if (h.v >= 2) {
    // Con candado: nada se abre aquí; hace falta el PIN de Fénix o la confirmación de un guardián (bsAbrirCandado). v3 (P-21): sin L
    var g = h.g || {};
    return { nx: h.nx, L: h.v === 2 ? h.l : null, acc: null, candado: { pin: g.pin ? { s: g.pin.s, i: g.pin.i } : null, kb: !!g.kb, kw: g.kw ? { n: g.kw.n, t: g.kw.t, ep: g.kw.ep } : null }, _g: g, _n: h.n, _e: entradas, _v: h.v };
  }
  if (h.n > 0) {
    try {
      var parts = []; for (var i = 0; i < h.n; i++) { if (!entradas['nexbeat_c' + i]) throw new Error('falta'); parts.push(unb64(entradas['nexbeat_c' + i])); }
      var len = parts.reduce(function(a, p) { return a + p.length; }, 0), raw = new Uint8Array(len), off = 0;
      parts.forEach(function(p) { raw.set(p, off); off += p.length; });
      var pt = await _s().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: _aad('bs', h.nx) }, await _key(unb64(h.l), ['decrypt']), raw.subarray(12));
      acc = JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
      if (_nid(acc.nexoId) !== h.nx) acc = null;
    } catch (e) { acc = null; }
  }
  return { nx: h.nx, L: h.l, acc: acc };
}

/** Con candado (v2): abre con { a2 } (Argon2id del PIN de Fénix, sal e i de info.candado.pin) o con { kbs: [hex…] } (K_bt que dio un
 *  guardián en persona). Devuelve { acc|null, M } o lanza Error('clave'). La cuenta puede no estar en Google (grande): entonces solo M
 *  (abre el archivo del teléfono, wm). */
export async function bsAbrirCandado(info, cred) {
  var g = (info && info._g) || {}, nx = info && info.nx, M = null, tries = [];
  if (cred && cred.a2 && g.pin) tries.push([_hexU8(cred.a2), 'pin', g.pin.w, 'gpin']);
  ((cred && cred.kbs) || []).forEach(function(kb) { if (g.kb && /^[0-9a-f]{64}$/.test(kb)) tries.push([_hexU8(kb), 'kb', g.kb.w, 'gkb']); });
  // v3 de UN kb con ≥ 2 guardianes en la lista firmada: higiene, no protección (la migración rota M, o1′): no se intenta
  if (info && info._v === 3 && cred && cred.guardianes >= 2) tries = tries.filter(function(t) { return t[1] !== 'kb'; });
  if (info && info._v === 4 && g.kw && cred) {
    var gk = g.kw, tw = kwUmbral(gk.n, gk.t), aad = _kwAad(gk, nx);
    if (!(gk.n >= 1 && gk.n <= 255) || gk.t !== tw) throw new Error('clave');
    var combos = _kwCombos(cred.kws, gk.ep, tw);
    for (var c = 0; c < combos.length && !M; c++) {
      if (gk.n < 2 && !cred.a2) break;
      try {
        var W = _kwW(combos[c]);
        M = await _dec(await _candadoLlave3(gk.n < 2 ? _cat(W, _hexU8(cred.a2)) : W, 'kw', nx), gk.w, aad);
      } catch (e) { M = null; }
    }
  }
  for (var i = 0; i < tries.length && !M; i++) {
    try { M = await _dec(info._v >= 3 ? await _candadoLlave3(tries[i][0], tries[i][1], nx) : await _candadoLlave(info.L, tries[i][0], tries[i][1]), tries[i][2], _aad(tries[i][3], nx)); } catch (e) { M = null; }
  }
  if (!M) throw new Error('clave');
  var acc = null;
  if (info._n > 0) {
    var parts = []; for (var j = 0; j < info._n; j++) { if (!info._e['nexbeat_c' + j]) throw new Error('danada'); parts.push(unb64(info._e['nexbeat_c' + j])); }
    var len = parts.reduce(function(a, p) { return a + p.length; }, 0), raw = new Uint8Array(len), off = 0;
    parts.forEach(function(p) { raw.set(p, off); off += p.length; });
    try {
      acc = JSON.parse(new TextDecoder().decode(new Uint8Array(await _s().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: _aad('bs2', nx) }, await _key(M, ['decrypt']), raw.subarray(12)))));
    } catch (e) { throw new Error('danada'); }
    if (!acc || _nid(acc.nexoId) !== nx) throw new Error('danada');
  }
  return { acc: acc, M: b64(M) };
}
