/**
 * F-104 — SEÑALAR una cuenta al bloquearla y QUITAR la señal al desbloquearla, y saber si quien manda una solicitud está señalada.
 * Avisa, nunca bloquea. Al servicio van la clave de la señalada, la marca de su vale y un candado (el resumen de un secreto que solo sale de mi
 * identidad); para quitarla, el secreto. Sale tras una espera al azar de 1 a 24 h: así la hora no dice quién fue. Sin respuesta se guarda y se
 * manda luego. Va en la copia de la cuenta: quien la recupera puede quitar lo que señaló.
 * Cada una en el estado: { k, m, f, x: secreto, e: 'va' | 'puesta' | 'quita', t: cuándo toca, i: 1 = ya se intentó mandar }.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { e2eIdentityDH, e2eMyPublicKey } from '../../vault/e2e_crypto.js';
import { huella, senalEstado, senalGuarda, senalPregunta, senalPublica } from './servicio.js';
import { valePublico } from './vale.js';

var HORA = 3600000, DIA = 24 * HORA, NX_RE = /^nx[0-9a-z]{8}$/, B32_RE = /^[A-Za-z0-9+/]{43}=$/;
function _u(s) { return new TextEncoder().encode(s); }
function _b64(u) { return btoa(String.fromCharCode.apply(null, u)); }
function _nx(id) { return String(id || '').toLowerCase().trim(); }
function _q() { var st = senalEstado(); return st.q || (st.q = {}); }

/** ¿Se puede ofrecer? Trae su vale y el servicio ya contestó alguna vez: si no, no se promete nada. */
export function puedeSenalar(va, yo) { return !!(senalEstado().p && valePublico(va, yo)); }
export function senalado(nx) { var x = _q()[_nx(nx)]; return !!x && x.e !== 'quita'; }
export function senalCuando(nx) { var x = _q()[_nx(nx)]; return x ? x.t : 0; }

export async function senala(nx, va, yo) {
  var id = _nx(nx), v = valePublico(va, yo); if (!v || !NX_RE.test(id)) return;
  var x = _b64(hmac(sha256, await e2eIdentityDH(e2eMyPublicKey()), _u('nexo-senal-q|' + v.k + '|' + v.m))), az = crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  _q()[id] = { k: v.k, m: v.m, f: v.f, x: x, e: 'va', t: Date.now() + HORA + Math.floor(az * (DIA - HORA)) };
  senalGuarda();
}
export function quitaSenal(nx) {
  var id = _nx(nx), q = _q(), x = q[id]; if (!x || x.e === 'quita') return;
  if (x.e === 'va' && !x.i) delete q[id]; else { x.e = 'quita'; x.t = Date.now(); delete x.f; }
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
    x.t = ya + HORA; senalGuarda(); // apuntado antes de salir: si la app se cierra a medias, no se repite enseguida
    var c = _b64(sha256(_u('nexo-senal-c|' + x.x)));
    var res = await f(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(e === 'va' ? { senal: { k: x.k, m: x.m, f: x.f }, c: c } : { quita: { k: x.k, m: x.m }, s: x.x }) });
    st = (res && res.status) || 0;
  } catch (err) {} finally { _va = false; }
  if (_q()[id] !== x || x.e !== e) return; // cambió mientras salía: lo que toque ahora ya está apuntado
  if (st === 200) { if (e === 'va') { x.e = 'puesta'; delete x.f; } else delete _q()[id]; } else if (st) x.t = ya + DIA;
  senalGuarda();
}

/** Para la copia de la cuenta (undefined si no hay) y de vuelta. */
export function senalCopia() { var q = _q(), l = Object.keys(q).sort().slice(0, 500).map(function(id) { var x = q[id]; var a = [id, x.k, x.m, x.x, x.e === 'va' ? x.f : '']; if (x.e === 'quita') a.push(1); return a; }); return l.length ? l : undefined; }
export function senalDeCopia(l) {
  if (!Array.isArray(l)) return;
  var q = _q();
  l.slice(0, 500).forEach(function(a) {
    if (!Array.isArray(a) || !NX_RE.test(a[0]) || q[a[0]] || typeof a[1] !== 'string' || !B32_RE.test(a[2]) || !B32_RE.test(a[3])) return;
    q[a[0]] = { k: a[1], m: a[2], x: a[3], e: a[5] === 1 ? 'quita' : a[4] ? 'va' : 'puesta', t: Date.now() + HORA, i: 1 }; if (a[4]) q[a[0]].f = String(a[4]);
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
