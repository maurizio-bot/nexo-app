/**
 * F-104 — SEÑALAR una cuenta al bloquearla y QUITAR la señal al desbloquearla, y saber si quien manda una solicitud está señalada.
 * Avisa, nunca bloquea. Al servicio van la clave de la señalada, la clave de la pareja y mi firma con ella (pareja.js: solo yo puedo);
 * para quitarla, otra firma, hecha a la vez para que valga aunque la identidad cambie. Sale tras una espera al azar de 1 a 24 h: así la hora no dice quién fue. Sin respuesta se guarda y se
 * manda luego. Va en la copia de la cuenta: quien la recupera puede quitar lo que señaló.
 * Cada una en el estado: { k, q, f: del vale, n: número de la vez (va firmado; el servicio no admite otra vez una ya quitada), g: mi firma, z: la de quitarla, e: 'va' | 'puesta' | 'quita', t: cuándo toca, i: 1 = ya se intentó mandar }.
 */
import { e2eFirmaPareja, e2eMyPublicKey } from '../../vault/e2e_crypto.js';
import { huella, senalEstado, senalGuarda, senalManda, senalPregunta, senalPublica } from './servicio.js';
import { parejaNumero } from './pareja.js';
import { valePublico } from './vale.js';

var HORA = 3600000, DIA = 24 * HORA, NX_RE = /^nx[0-9a-z]{8}$/, Q_RE = /^[A-Za-z0-9+/]{87}=$/, F_RE = /^[A-Za-z0-9+/]{86}==$/;
function _b64(u) { return btoa(String.fromCharCode.apply(null, u)); }
function _azar(ms) { return Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 * ms); }
function _espera() { return HORA + _azar(DIA - HORA); }
function _nOk(n) { return Number.isInteger(n) && n > 0 && n < 1e8; }
function _nx(id) { return String(id || '').toLowerCase().trim(); }
function _q() { var st = senalEstado(); return st.q || (st.q = {}); }

/** ¿Se puede ofrecer? Trae su vale y el servicio ya contestó alguna vez: si no, no se promete nada. */
export function puedeSenalar(va) { return !!(senalEstado().p && valePublico(va, e2eMyPublicKey())); }
export function senalado(nx) { var x = _q()[_nx(nx)]; return !!x && x.e !== 'quita'; }
export function senalCuando(nx) { var x = _q()[_nx(nx)]; return x ? x.t : 0; }

export async function senala(nx, va) {
  var id = _nx(nx), mia = e2eMyPublicKey(), v = valePublico(va, mia); if (!v || !NX_RE.test(id)) return;
  // El número es la hora en que toca salir: siempre mayor que el de la vez anterior, y el servicio no aprende nada que no vea al llegarle
  var t = Date.now() + _espera(), n = Math.floor(t / HORA), fin = '|' + v.k + '|' + v.q + '|' + n;
  var g = await e2eFirmaPareja(parejaNumero(v.k, mia, va.s), ['nexo-senal-pon' + fin, 'nexo-senal-quita' + fin]); if (!g) throw new Error('sin mi clave para firmar');
  _q()[id] = { k: v.k, q: v.q, f: v.f, n: n, g: _b64(g[0]), z: _b64(g[1]), e: 'va', t: t };
  senalGuarda();
}
export function quitaSenal(nx) {
  var id = _nx(nx), q = _q(), x = q[id]; if (!x || x.e === 'quita') return;
  if (x.e === 'va' && !x.i) delete q[id]; else { x.e = 'quita'; x.t = Date.now(); delete x.f; delete x.g; }
  senalGuarda();
}

var _va = false;
/** Lo que toque mandar, de una en una (lo llama el repaso de internet; casi siempre no hay nada). */
export async function senalRepasa(net) {
  if (_va) return;
  var q = _q(), ya = Date.now(), id = Object.keys(q).find(function(k) { return q[k].e !== 'puesta' && ya >= q[k].t; }), url = id && net.senderUrl(); if (!url) return;
  var x = q[id], e = x.e, f = (typeof net.wakeFetch === 'function' && net.wakeFetch()) || (typeof fetch === 'function' ? fetch : null), st = 0; if (!f) return;
  _va = true;
  try {
    if (e === 'va') x.i = 1;
    x.t = ya + HORA; // apuntado antes de salir: si la app se cierra a medias, no se repite enseguida
    // Las demás que ya tocaban (teléfono apagado, servicio caído) vuelven a esperar al azar: juntas, el servicio vería que son de la misma persona
    Object.keys(q).forEach(function(k) { if (q[k] !== x && q[k].e !== 'puesta' && ya >= q[k].t) q[k].t = ya + _espera(); });
    senalGuarda();
    st = await senalManda(f, url, e === 'va' ? { senal: { k: x.k, q: x.q, f: x.f, n: x.n }, g: x.g } : { quita: { k: x.k, q: x.q, n: x.n }, g: x.z }, function(res) { return (res && res.status) || 0; });
  } catch (err) {} finally { _va = false; }
  if (_q()[id] !== x || x.e !== e) return; // cambió mientras salía: lo que toque ahora ya está apuntado
  if (st === 200) { if (e === 'va') { x.e = 'puesta'; delete x.f; delete x.g; } else delete _q()[id]; } else if (st) x.t = ya + DIA + _azar(DIA);
  senalGuarda();
}

/** Para la copia de la cuenta (undefined si no hay) y de vuelta. */
export function senalCopia() { var q = _q(), l = Object.keys(q).sort().slice(0, 500).map(function(id) { var x = q[id]; var a = [id, x.k, x.q, x.z, x.n]; if (x.e === 'va') a.push(x.f, x.g); if (x.e === 'quita') a.push(1); return a; }); return l.length ? l : undefined; }
export function senalDeCopia(l) {
  if (!Array.isArray(l)) return;
  var q = _q();
  l.slice(0, 500).forEach(function(a) {
    if (!Array.isArray(a) || !NX_RE.test(a[0]) || q[a[0]] || !Q_RE.test(a[1]) || !Q_RE.test(a[2]) || !F_RE.test(a[3]) || !_nOk(a[4])) return;
    var va = F_RE.test(a[5]) && F_RE.test(a[6]);
    q[a[0]] = { k: a[1], q: a[2], z: a[3], n: a[4], e: a[5] === 1 ? 'quita' : va ? 'va' : 'puesta', t: Date.now() + _espera(), i: 1 }; if (va) { q[a[0]].f = a[5]; q[a[0]].g = a[6]; }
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
