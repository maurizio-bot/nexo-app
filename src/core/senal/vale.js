/**
 * F-104 — EL VALE que va dentro de una solicitud. Solo quien recibió una solicitud mía puede señalarme, y una vez: lleva un secreto de esa
 * pareja (s, siempre el mismo: sale de mi identidad y de su ID) y mi firma (f) sobre su resumen (la marca). Quien la recibe comprueba que
 * la marca es la suya. Al señalar salen mi clave, la marca y la firma: ni el secreto ni para quién era.
 * Va aparte (x4, un texto) y con su propia firma (sg4): las versiones que no lo conocen comprueban las de siempre y no lo miran.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { marcasOk } from './comun.js';
import { e2eIdentityDH, e2eMyPublicKey, e2eOpenAnon, e2eSealAnon, e2eSign } from '../../vault/e2e_crypto.js';

var S_RE = /^[A-Za-z0-9+/]{22}==$/, F_RE = /^[A-Za-z0-9+/]{86}==$/, PK_RE = /^[A-Za-z0-9+/=]{80,100}$/, X4_MAX = 4000;
function _u(s) { return new TextEncoder().encode(s); }
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function _unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function _nx(id) { return String(id || '').toLowerCase().trim(); }

export async function firmaVale(pk, sg, txt) {
  try {
    var k = await crypto.subtle.importKey('raw', _unb64(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(sg), _u(txt));
  } catch (e) { return false; }
}
function _marca(s, para) { return _b64(sha256(_u('nexo-vale-m|' + _nx(para) + '|' + s))); }
function _texto(k, m) { return 'nexo-vale-1|' + k + '|' + m; }

// Mis vales de esta sesión (la firma no se repite en cada reintento): clave mía + destino → promesa
var _hechos = new Map(), _raiz = null;
function _miVale(para) {
  var pk = e2eMyPublicKey(), id = pk + '|' + _nx(para);
  if (!_raiz || _raiz.pk !== pk) _raiz = { pk: pk, p: e2eIdentityDH(pk) };
  if (!_hechos.has(id)) {
    if (_hechos.size > 50) _hechos.clear();
    _hechos.set(id, _raiz.p.then(async function(dh) {
      var s = _b64(hmac(sha256, dh, _u('nexo-vale-s|' + _nx(para))).slice(0, 16)), f = await e2eSign(_u(_texto(pk, _marca(s, para))));
      return f ? { s: s, f: _b64(f) } : null;
    }).catch(function() { _hechos.delete(id); _raiz = null; return null; }));
  }
  return _hechos.get(id);
}

/** El vale guardado de una solicitud { k, s, f } → lo que sale al señalar { k, m, f }. yo = mi ID. null si no tiene forma de vale. */
export function valePublico(va, yo) {
  if (!va || !PK_RE.test(va.k) || !S_RE.test(va.s) || !F_RE.test(va.f)) return null;
  return { k: va.k, m: _marca(va.s, yo), f: va.f };
}

/** Lo que cubre la firma aparte: también la firma del nombre (sg3), para que no se le pueda quitar dejando esta. */
export function textoExtra(o, para) { return 'nexo-req-4|' + JSON.stringify([_nx(o.from), _nx(para), o.pk, Number(o.ts), o.x4, o.sg3 || '']); }

/** Le pone a una solicitud mía lo de F-104 y su firma aparte. Si algo falla sale sin ello, como la de una versión de antes.
 *  mas.mc = las marcas de contactos en común; mas.sella = la clave con la que se cierra (de cerca el paquete va a la vista). */
export async function ponExtra(o, para, mas) {
  try {
    var v = await _miVale(para);
    if (!v) return;
    if (mas && mas.mc) v = { s: v.s, f: v.f, mc: mas.mc };
    var x4 = JSON.stringify(v); if (mas && mas.sella) x4 = await e2eSealAnon(mas.sella, x4);
    var sg = await e2eSign(_u(textoExtra({ from: o.from, pk: o.pk, ts: o.ts, x4: x4, sg3: o.sg3 }, para)));
    if (sg) { o.x4 = x4; o.sg4 = _b64(sg); }
  } catch (e) { console.warn('[SENAL] La solicitud sale sin vale: ' + ((e && e.message) || e)); } // i18n-ok: registro
}

/** Lo de F-104 que trae una solicitud: null = no trae (versión de antes); false = lo tocaron por el camino; si no, { va, mc } (los dos pueden faltar). */
export async function leeExtra(o, yo) {
  if (o.x4 === undefined && o.sg4 === undefined) return null;
  if (typeof o.x4 !== 'string' || o.x4.length > X4_MAX || typeof o.sg4 !== 'string' || !F_RE.test(o.sg4) || !(await firmaVale(o.pk, o.sg4, textoExtra(o, yo)))) return false;
  var x = null; try { x = JSON.parse(o.x4.indexOf('S1:') === 0 ? await e2eOpenAnon(o.x4) : o.x4); } catch (e) {}
  var va = x && { k: o.pk, s: x.s, f: x.f }, p = valePublico(va, yo);
  // las marcas valen con la hora firmada de esta solicitud
  return { va: p && (await firmaVale(p.k, p.f, _texto(p.k, p.m))) ? va : null, mc: x && marcasOk(x.mc) ? { d: x.mc, ts: Number(o.ts) } : null };
}

/** El vale de su solicitud se queda con el contacto (lista = la libreta): puede hacer falta semanas después. true = cambió. */
export function valeAlContacto(lista, nx, va) {
  var c = va && (lista || []).find(function(x) { return _nx(x.nexoId || x.deviceUUID) === _nx(nx); });
  if (!c || (c.publicKey && c.publicKey !== va.k) || (c.va && c.va.k === va.k)) return false;
  c.va = { k: va.k, s: va.s, f: va.f };
  return true;
}
/** El vale de una copia recuperada (undefined si no hay o no tiene su forma). */
export function valeDeCopia(va) { return valePublico(va, '') ? { k: va.k, s: va.s, f: va.f } : undefined; }
