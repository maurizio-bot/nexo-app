/**
 * F-104 — SEÑALAR una cuenta al bloquearla y QUITAR la señal al desbloquearla, y saber si quien manda una solicitud está señalada.
 * Avisa, nunca bloquea. Al servicio van la clave de la señalada, la clave de la pareja y mi firma con ella (pareja.js: solo yo puedo);
 * para quitarla, otra firma, hecha a la vez para que valga aunque la identidad cambie. Sale tras una espera al azar de 1 a 24 h: así la hora no dice quién fue. Sin respuesta se guarda y se
 * manda luego. Va en la copia de la cuenta: quien la recupera puede quitar lo que señaló.
 * El número de la vez (n) va firmado y el servicio no admite otra vez una petición ya usada. Es la hora en que toca salir; quitarla se firma
 * de nuevo con la hora de ese momento, y si la identidad cambió y ya no se puede, vale la firma guardada: por eso el de ponerla no cambia.
 * Cada una en el estado: { k, q, s, f: del vale, n, g: mi firma, z: la de quitarla, e: 'va' | 'puesta' | 'quita', t: cuándo toca, i: 1 = ya se intentó mandar }.
 */
import { e2eFirmaPareja, e2eMyPublicKey } from '../../vault/e2e_crypto.js';
import { huella, senalCargado, senalEstado, senalGuarda, senalManda, senalPregunta, senalPublica } from './servicio.js';
import { valePublico } from './vale.js';
import { parejaNumero, parejaPublica } from './pareja.js';

var HORA = 3600000, DIA = 24 * HORA, NX_RE = /^nx[0-9a-z]{8}$/, ID_RE = /^nx[0-9a-z]{8}(\.[A-Za-z0-9+/]{8})?$/, Q_RE = /^[A-Za-z0-9+/]{87}=$/, F_RE = /^[A-Za-z0-9+/]{86}==$/, S_RE = /^[A-Za-z0-9+/]{22}==$/, TOR_MS = 180000;
function _b64(u) { return btoa(String.fromCharCode.apply(null, u)); }
function _azar(ms) { return Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 * ms); }
function _espera() { return HORA + _azar(DIA - HORA); }
function _hora(t) { return Math.floor(t / HORA); }
// El último número con que quité cada una, dos días (o hasta alcanzarlo, si el reloj iba adelantado): el siguiente de esa pareja tiene que pasarlo
function _bajo(id) { var u = senalEstado().u || {}, h = _hora(Date.now()); Object.keys(u).forEach(function(k) { if (u[k] < h - 48) delete u[k]; }); return u[id] || 0; }
function _apunta(id, n) { var st = senalEstado(), u = st.u || (st.u = {}); u[id] = Math.max(u[id] || 0, n); }
/** Las dos firmas de esa vez, o null si la clave de la pareja ya no es la mía. */
async function _firmas(k, q, s, n) {
  var mia = e2eMyPublicKey(), fin = '|' + k + '|' + q + '|' + n; if (!s || !mia || parejaPublica(k, mia, s) !== q) return null;
  var g = await e2eFirmaPareja(parejaNumero(k, mia, s), ['nexo-senal-pon' + fin, 'nexo-senal-quita' + fin]);
  return g && { n: n, g: _b64(g[0]), z: _b64(g[1]) };
}
function _nOk(n) { return Number.isInteger(n) && n > 0 && n < 1e8; }
function _nx(id) { return String(id || '').toLowerCase().trim(); }
function _q() { var st = senalEstado(); return st.q || (st.q = {}); }

/** ¿Se puede ofrecer? Trae su vale y el servicio ya contestó alguna vez: si no, no se promete nada. */
export function puedeSenalar(va) { return !!(senalEstado().p && valePublico(va, e2eMyPublicKey())); }
export function senalado(nx) { var x = _q()[_nx(nx)]; return !!x && x.e !== 'quita'; }
export function senalCuando(nx) { var x = _q()[_nx(nx)]; return x ? x.t : 0; }

var _vez = new Map(); // desbloquear mientras se firma la anula
export async function senala(nx, va) {
  var id = _nx(nx), v = valePublico(va, e2eMyPublicKey()); if (!v || !NX_RE.test(id)) return;
  var vez = (_vez.get(id) || 0) + 1; _vez.set(id, vez);
  await senalCargado();
  var t = Date.now() + _espera(), x = await _firmas(v.k, v.q, va.s, Math.max(_hora(t), _bajo(id) + 1)); if (!x) throw new Error('sin mi clave para firmar');
  if (_vez.get(id) !== vez) return;
  var a = _q()[id];
  if (a && a.q !== v.q) { // la de antes es de otra pareja (cambió mi identidad): se quita aparte, si no contaría dos veces
    if (a.e !== 'va' || a.i) _q()[id + '.' + a.q.slice(-9, -1)] = { k: a.k, q: a.q, s: a.s, n: a.n, z: a.z, e: 'quita', t: Date.now(), i: 1 };
    a = null;
  }
  var e = { k: v.k, q: v.q, s: va.s, f: v.f, n: a ? Math.max(x.n, a.n) : x.n, g: x.g, z: x.z, e: 'va', t: t };
  if (a && a.n > x.n) { x = await _firmas(v.k, v.q, va.s, a.n); if (!x || _vez.get(id) !== vez) return; e.g = x.g; e.z = x.z; }
  if (a && (a.e !== 'va' || a.i)) e.i = 1; // la de antes puede seguir en el servicio: al desbloquear hay que mandar quitarla
  _q()[id] = e; senalGuarda();
}
export function quitaSenal(nx) {
  var id = _nx(nx), q = _q(), x = q[id]; if (_vez.has(id)) _vez.set(id, _vez.get(id) + 1);
  if (!x || x.e === 'quita') return;
  if (x.e === 'va' && !x.i) delete q[id]; else { x.e = 'quita'; x.t = Date.now(); delete x.f; delete x.g; }
  senalGuarda();
}

var _va = false;
/** Lo que toque mandar, de una en una (lo llama el repaso de internet; casi siempre no hay nada). */
export async function senalRepasa(net) {
  await senalCargado(); if (_va) return;
  var q = _q(), ya = Date.now(), id = Object.keys(q).find(function(k) { return q[k].e !== 'puesta' && ya >= q[k].t; }), url = id && net.senderUrl(); if (!url) return;
  var x = q[id], e = x.e, tor = typeof net.wakeFetch === 'function' && net.wakeFetch(), f = tor || (typeof fetch === 'function' ? fetch : null), st = 0; if (!f) return;
  _va = true;
  try {
    x.t = ya + HORA; // apuntado antes de salir: si la app se cierra a medias, no se repite enseguida
    // Las demás que ya tocaban (teléfono apagado, servicio caído) vuelven a esperar al azar: juntas, el servicio vería que son de la misma persona
    Object.keys(q).forEach(function(k) { if (q[k] !== x && q[k].e !== 'puesta' && ya >= q[k].t) q[k].t = ya + _espera(); });
    var w = e === 'quita' ? await _firmas(x.k, x.q, x.s, Math.max(_hora(ya), x.n, _bajo(id))).catch(function() { return null; }) : null;
    if (_q()[id] !== x || x.e !== e) return; // cambió mientras se firmaba
    if (w) { x.n = w.n; x.z = w.z; }
    if (e === 'va') x.i = 1; else _apunta(id, x.n);
    senalGuarda();
    st = await senalManda(f, url, e === 'va' ? { senal: { k: x.k, q: x.q, f: x.f, n: x.n }, g: x.g } : { quita: { k: x.k, q: x.q, n: x.n }, g: x.z }, function(res) { return (res && res.status) || 0; }, tor ? TOR_MS : 0);
  } catch (err) {} finally { _va = false; }
  if (_q()[id] !== x || x.e !== e) return; // cambió mientras salía: lo que toque ahora ya está apuntado
  if (st === 200) { if (e === 'va') { x.e = 'puesta'; delete x.f; delete x.g; } else delete _q()[id]; } else if (st) x.t = ya + DIA + _azar(DIA);
  senalGuarda();
}

/** Para la copia de la cuenta (undefined si no hay) y de vuelta. */
export function senalCopia() { var q = _q(), l = Object.keys(q).sort().slice(0, 500).map(function(id) { var x = q[id]; var a = [id, x.k, x.q, x.z, x.n, x.s]; if (x.e === 'va') a.push(x.f, x.g); if (x.e === 'quita') a.push(1); return a; }); return l.length ? l : undefined; }
export function senalDeCopia(l) {
  if (!Array.isArray(l)) return;
  var q = _q();
  l.slice(0, 500).forEach(function(a) {
    if (!Array.isArray(a) || !ID_RE.test(a[0]) || q[a[0]] || !Q_RE.test(a[1]) || !Q_RE.test(a[2]) || !F_RE.test(a[3]) || !_nOk(a[4]) || !S_RE.test(a[5])) return;
    var va = F_RE.test(a[6]) && F_RE.test(a[7]);
    q[a[0]] = { k: a[1], q: a[2], z: a[3], n: a[4], s: a[5], e: a[6] === 1 ? 'quita' : va ? 'va' : 'puesta', t: Date.now() + _espera(), i: 1 }; if (va) { q[a[0]].f = a[6]; q[a[0]].g = a[7]; }
  });
  senalGuarda();
}

var _van = new Map();
/** ¿La señalaron tres personas o más? Se pregunta una vez al día como mucho por solicitud (2 letras de su huella) y avisa con alSaber si es que sí. */
export function senalada(net, e, alSaber) {
  if (!e || e.acc || !e.pk || !net) return false;
  var st = senalEstado(), h = huella(e.pk), m = st.mi || (st.mi = {}), v = m[h], ya = Date.now();
  if (!(v && ya - v.t < DIA && ya >= v.t) && !(st.nm && ya < st.nm && st.nm - ya <= DIA) && !_van.has(h) && !net.torAlways()) {
    _van.set(h, senalPregunta(net, { mira: h.slice(0, 2) }).then(function(r) {
      var s = senalEstado(), l = r && r.d.l;
      if (Array.isArray(l)) {
        senalPublica(r.d.p); delete s.nm;
        var mi = s.mi || (s.mi = {}), si = l.indexOf(h.slice(2, 26)) >= 0; mi[h] = { t: Date.now(), si: si ? 1 : 0 };
        Object.keys(mi).sort(function(a, b) { return mi[b].t - mi[a].t; }).slice(50).forEach(function(k) { delete mi[k]; });
      } else s.nm = Date.now() + (r && r.status ? DIA : HORA);
      senalGuarda();
      if (Array.isArray(l) && alSaber) alSaber();
    }).catch(function() {}).then(function() { _van.delete(h); }));
  }
  return !!(v && v.si);
}
/** Pruebas: cuando ya contestó lo que estaba en camino. */
export function senalLista() { return Promise.all(Array.from(_van.values())); }

// Desbloquear, desde donde sea, quita la señal
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:block', function(e) { var d = (e && e.detail) || {}; if (d.id && d.blocked === false) quitaSenal(d.id); });
