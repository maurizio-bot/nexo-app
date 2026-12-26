/**
 * F-104 — EL VALE que va dentro de una solicitud. Solo quien recibió una solicitud mía puede señalarme, y una vez: lleva un secreto de esa
 * pareja (s, siempre el mismo: sale de mi identidad y de su ID) y mi firma (f) sobre la clave de la pareja (pareja.js), con la que solo quien
 * la recibe puede firmar. Al señalar salen mi clave, la de la pareja y las firmas: ni el secreto ni para quién era.
 * Sin saber la clave de quien recibe (por ID a secas) no hay vale: la solicitud sale sin él.
 * Va aparte (x4, un texto) y con su propia firma (sg4): las versiones que no lo conocen comprueban las de siempre y no lo miran.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { marcasOk } from './comun.js';
import { firmaVale, selloMio, selloOk } from './servicio.js';
import { parejaPublica } from './pareja.js';
import { e2eIdentityDH, e2eMyPublicKey, e2eOpenAnon, e2eSealAnon, e2eSign } from '../../vault/e2e_crypto.js';

var S_RE = /^[A-Za-z0-9+/]{22}==$/, F_RE = /^[A-Za-z0-9+/]{86}==$/, PK_RE = /^[A-Za-z0-9+/=]{80,100}$/, X4_MAX = 4000;
function _u(s) { return new TextEncoder().encode(s); }
function _b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function _nx(id) { return String(id || '').toLowerCase().trim(); }

function _texto(k, q) { return 'nexo-vale-2|' + k + '|' + q; }

// Mis vales de esta sesión (la firma no se repite en cada reintento): clave mía + destino y su clave → promesa
var _hechos = new Map(), _raiz = null;
function _miVale(para, clave) {
  var pk = e2eMyPublicKey(), id = pk + '|' + _nx(para) + '|' + clave;
  if (!_raiz || _raiz.pk !== pk) _raiz = { pk: pk, p: e2eIdentityDH(pk) };
  if (!_hechos.has(id)) {
    if (_hechos.size > 50) _hechos.clear();
    _hechos.set(id, _raiz.p.then(async function(dh) {
      var s = _b64(hmac(sha256, dh, _u('nexo-vale-s|' + _nx(para))).slice(0, 16)), q = parejaPublica(pk, clave, s), f = q && await e2eSign(_u(_texto(pk, q)));
      return f ? { s: s, f: _b64(f) } : null;
    }).catch(function() { _hechos.delete(id); _raiz = null; return null; }));
  }
  return _hechos.get(id);
}

/** El vale guardado de una solicitud { k, s, f } → lo que sale al señalar { k, q, f }. mia = mi clave pública. null si no tiene forma de vale. */
function _forma(va) { return !!va && PK_RE.test(va.k) && S_RE.test(va.s) && F_RE.test(va.f); }
export function valePublico(va, mia) {
  var q = _forma(va) && mia ? parejaPublica(va.k, mia, va.s) : '';
  return q ? { k: va.k, q: q, f: va.f } : null;
}

/** Lo que cubre la firma aparte: también la firma del nombre (sg3), para que no se le pueda quitar dejando esta. */
export function textoExtra(o, para) { return 'nexo-req-4|' + JSON.stringify([_nx(o.from), _nx(para), o.pk, Number(o.ts), o.x4, o.sg3 || '']); }

/** Le pone a una solicitud mía lo de F-104 y su firma aparte. Si algo falla sale sin ello, como la de una versión de antes.
 *  mas.clave = la clave de quien la recibe (sin ella, sin vale); mas.mc = las marcas de contactos en común; mas.sella = hay que cerrarlo aquí (de cerca el paquete va a la vista). */
export async function ponExtra(o, para, mas) {
  try {
    var clave = (mas && mas.clave) || '', sd = selloMio(o.pk) || undefined, v = clave ? await _miVale(para, clave) : {};
    if (!v || (!clave && !sd)) return;
    v = { s: v.s, f: v.f, sd: sd, mc: (mas && mas.mc) || undefined };
    var x4 = JSON.stringify(v); if (clave && mas.sella) x4 = await e2eSealAnon(clave, x4);
    var sg = await e2eSign(_u(textoExtra({ from: o.from, pk: o.pk, ts: o.ts, x4: x4, sg3: o.sg3 }, para)));
    if (sg) { o.x4 = x4; o.sg4 = _b64(sg); }
  } catch (e) { console.warn('[SENAL] La solicitud sale sin vale: ' + ((e && e.message) || e)); } // i18n-ok: registro
}

/** Lo de F-104 que trae una solicitud: null = no trae (versión de antes); false = alterada (firma mala, o cerrada con mi clave y sin un vale para mí);
 *  si no, { va, mc, sd } (pueden faltar). cerrada = la solicitud entera venía cerrada con mi clave; de cerca se cierra solo esta parte. */
export async function leeExtra(o, yo, cerrada) {
  if (o.x4 === undefined && o.sg4 === undefined) return null;
  if (typeof o.x4 !== 'string' || o.x4.length > X4_MAX || typeof o.sg4 !== 'string' || !F_RE.test(o.sg4) || !(await firmaVale(o.pk, o.sg4, textoExtra(o, yo)))) return false;
  var x = null, s1 = o.x4.indexOf('S1:') === 0; try { x = JSON.parse(s1 ? await e2eOpenAnon(o.x4) : o.x4); } catch (e) {}
  var va = x && (cerrada || s1) ? { k: o.pk, s: x.s, f: x.f } : null, p = valePublico(va, e2eMyPublicKey());
  // Quien sabía mi clave para cerrarla la sabía para el vale: si falta, o no es el mío, la cambiaron para que no se la pueda señalar
  if ((cerrada || s1) && (!p || !(await firmaVale(p.k, p.f, _texto(p.k, p.q))))) return false;
  // las marcas valen con la hora firmada de esta solicitud
  return { va: va, mc: x && marcasOk(x.mc) ? { d: x.mc, ts: Number(o.ts) } : null, sd: x && selloOk(x.sd) ? { d: x.sd.d, f: x.sd.f, n: x.sd.n } : null };
}

/** El vale de su solicitud se queda con el contacto (lista = la libreta): puede hacer falta semanas después. true = cambió. */
export function valeAlContacto(lista, nx, va) {
  var c = va && (lista || []).find(function(x) { return _nx(x.nexoId || x.deviceUUID) === _nx(nx); });
  if (!c || (c.publicKey && c.publicKey !== va.k) || (c.va && c.va.k === va.k)) return false;
  c.va = { k: va.k, s: va.s, f: va.f };
  return true;
}
/** El vale de una copia recuperada (undefined si no hay o no tiene su forma). */
export function valeDeCopia(va) { return _forma(va) ? { k: va.k, s: va.s, f: va.f } : undefined; }
