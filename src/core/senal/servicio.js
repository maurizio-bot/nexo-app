/**
 * F-104 — LO QUE ESTE TELÉFONO SABE DEL SERVICIO DE LA SEÑAL (push-sender/cloudflare/worker.js) y el SELLO DE FECHA. El servicio firma una
 * vez «resumen + día» y no guarda nada. El resumen es de la huella de mi cuenta y un número al azar: no sabe de quién es; el número va con el
 * sello y así lo comprueba solo quien recibe mi solicitud. El sello va dentro de mis solicitudes y quien las recibe ve desde cuándo tengo cuenta.
 * Pedir otro solo da un día más nuevo, por eso vuelve con la cuenta recuperada. Sin respuesta del servicio no se dice nada y todo sigue igual.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { storeGuard } from '../../vault/carga_segura.js';

var KEY = 'nexo_senal', FILE = 'nexo_senal.json', DIA = 86400000, NUEVA_DIAS = 30, TOPE_MS = 20000;
var ESPERA_NO_MS = DIA, ESPERA_RED_MS = 3600000; // contestó que no (sin publicar) / no contestó
var F_RE = /^[A-Za-z0-9+/]{86}==$/, P_RE = /^[A-Za-z0-9+/]{87}=$/, H_RE = /^[0-9a-f]{64}$/, N_RE = /^[A-Za-z0-9+/]{22}==$/, D_RE = /^(antes|\d{4}-\d\d-\d\d)$/;
var _st = null, _guard = null, _carga = null, _pide = null;

function _u(s) { return new TextEncoder().encode(s); }
function _unb64(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
export async function firmaVale(pk, sg, txt) {
  try {
    var k = await crypto.subtle.importKey('raw', _unb64(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(sg), _u(txt));
  } catch (e) { return false; }
}
var _huellas = new Map();
function _hex(s) { return Array.from(sha256(_u(s)), function(b) { return (b + 256).toString(16).slice(1); }).join(''); }
/** Huella de una cuenta (de su clave pública), en hexadecimal: la misma que calcula el servicio. */
export function huella(pk) {
  if (!_huellas.has(pk)) { if (_huellas.size > 200) _huellas.clear(); _huellas.set(pk, _hex('nexo-huella-1|' + pk)); }
  return _huellas.get(pk);
}

// Guardado: en la memoria de la vista web y en un archivo cifrado, por si se borra la primera (como bloqueo.js)
function _lee(o) { return o && typeof o === 'object' ? o : {}; }
function _s() {
  if (_st) return _st;
  var raw = null; try { raw = localStorage.getItem(KEY); _st = _lee(JSON.parse(raw || '{}')); } catch (e) { _st = {}; }
  _guard = _guard || storeGuard(FILE, _guarda); _carga = Promise.resolve();
  if (raw) _guard.done(); else { var pl = _plugin(); if (pl && typeof pl.loadFromFile === 'function') _carga = _guard.load(pl, function(o) { o = _lee(o); var q = Object.assign({}, o.q, _st.q), u = Object.assign({}, o.u, _st.u); _st = Object.assign(o, _st); _st.q = q; _st.u = u; }); }
  return _st;
}
function _guarda() {
  var s = JSON.stringify(_s()), p = _plugin();
  try { localStorage.setItem(KEY, s); } catch (e) {}
  if (p && typeof p.saveToFile === 'function' && !_guard.hold()) { try { Promise.resolve(p.saveToFile({ filename: FILE, content: s })).catch(function() {}); } catch (e) {} }
}
/** Cuando ya se leyó lo guardado. */
export function senalCargado() { _s(); return _carga; }
/** El estado guardado (lo comparte senalar.js) y guardarlo. */
export function senalEstado() { return _s(); }
export function senalGuarda() { _guarda(); }
/** La clave pública del servicio, que viene también con cada pregunta: así comprueba sellos quien aún no tiene el suyo. */
export function senalPublica(p) { if (P_RE.test(p)) _s().p = p; }
/** Pruebas: como al abrir la app de nuevo. */
export function reiniciaSenal() { _st = null; _guard = null; _pide = null; _s(); return _carga; }

/** Una petición, con f (fetch o el camino por Tor), y lo que saque `lee` de la respuesta. Con tope de tiempo (mayor por Tor, que tarda en estar listo): si se cuelga, falla y se sigue. */
export async function senalManda(f, url, cuerpo, lee, tope) {
  var corta = null;
  try {
    return await Promise.race([Promise.resolve(f(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(cuerpo) })).then(lee), new Promise(function(_, no) { corta = setTimeout(function() { no(new Error('tope')); }, tope || TOPE_MS); })]);
  } finally { clearTimeout(corta); }
}
/** Una pregunta al servicio → { status, d }. Con «Usar Tor siempre» no sale (por ahí no vuelve la respuesta, y directo no va nunca). */
export async function senalPregunta(net, cuerpo) {
  var url = net.senderUrl();
  if (!url || net.torAlways() || typeof fetch !== 'function') return null;
  try {
    return await senalManda(fetch, url, cuerpo, async function(res) { return { status: res.status, d: res.status === 200 ? await res.json() : {} }; });
  } catch (e) { return { status: 0, d: {} }; }
}

export function selloOk(x) { return !!x && typeof x.d === 'string' && D_RE.test(x.d) && typeof x.f === 'string' && F_RE.test(x.f) && typeof x.n === 'string' && N_RE.test(x.n); }
function _tapada(pk, n) { return _hex('nexo-sello-1|' + huella(pk) + '|' + n); }
function _firmado(p, pk, x) { return firmaVale(p, x.f, 'nexo-fecha-1|' + _tapada(pk, x.n) + '|' + x.d); }
/** Mi sello { d, f, n: el número al azar }, si es de esta identidad. null = no hay. */
export function selloMio(pk) { var x = _s().sd; return pk && selloOk(x) && x.h === huella(pk) ? { d: x.d, f: x.f, n: x.n } : null; }

/** Pide mi sello si falta. Una vez: con él ya no pregunta; sin publicar, una vez al día. desde: cuándo se creó mi identidad. Si el sello dice
 *  un día bastante posterior, diría que mi cuenta es nueva sin serlo: no se usa ni se vuelve a pedir, y quien reciba verá que no se sabe. */
export function pideFecha(net, pk, desde) {
  if (_pide || !pk || selloMio(pk)) return _pide || Promise.resolve();
  _pide = _pideYa(net, pk, desde).catch(function() {}).then(function() { _pide = null; });
  return _pide;
}
async function _pideYa(net, pk, desde) {
  _s(); await _carga;
  var st = _s(), ya = Date.now(); if (selloMio(pk) || st.tarde === huella(pk) || (st.no && ya < st.no && st.no - ya <= ESPERA_NO_MS)) return;
  var n = btoa(String.fromCharCode.apply(null, crypto.getRandomValues(new Uint8Array(16)))), r = await senalPregunta(net, { fecha: _tapada(pk, n) }); if (!r) return;
  var x = { d: r.d.d, f: r.d.f, n: n, h: huella(pk) }, p = r.d.p; st = _s();
  if (selloOk(x) && P_RE.test(p) && await _firmado(p, pk, x)) { if (x.d !== 'antes' && !(desde >= Date.parse(x.d) - 2 * DIA)) st.tarde = x.h; else st.sd = x; st.p = p; delete st.no; } else st.no = Date.now() + (r.status ? ESPERA_NO_MS : ESPERA_RED_MS);
  _guarda();
}

/** Para la copia de la cuenta (undefined si no hay) y de vuelta. */
export function selloCopia(pk) { var x = selloMio(pk); return x ? { d: x.d, f: x.f, n: x.n, h: _s().sd.h, p: _s().p } : undefined; }
export function selloDeCopia(o) { if (selloOk(o) && H_RE.test(o.h) && P_RE.test(o.p)) { _s().sd = { d: o.d, f: o.f, n: o.n, h: o.h }; _s().p = o.p; _guarda(); } }

// Sellos de otros ya comprobados: firma → vale o no (se pinta muchas veces y se comprueba una)
var _vistos = new Map(), _van = new Set();
/** Desde cuándo tiene cuenta quien mandó la solicitud `e`: días (menos de 30), 'nose' = no trae un sello que valga, null = nada que decir
 *  (cuenta de más tiempo, o este teléfono no puede comprobar sellos). La primera vez se comprueba aparte y avisa con alSaber. */
export function fechaDe(e, alSaber) {
  var p = _s().p; if (!e || e.acc || !p) return null;
  if (!selloOk(e.sd)) return 'nose';
  var id = [p, e.pk, e.sd.d, e.sd.n, e.sd.f].join('|');
  if (!_vistos.has(id)) {
    if (_vistos.size > 200) _vistos.clear();
    _vistos.set(id, null);
    var q = _firmado(p, e.pk, e.sd).then(function(si) { _vistos.set(id, si); _van.delete(q); if (alSaber) alSaber(); });
    _van.add(q);
  }
  var v = _vistos.get(id); if (v === null) return null;
  if (!v) return 'nose';
  var n = e.sd.d === 'antes' ? NUEVA_DIAS : Math.max(0, Math.floor((Date.now() - Date.parse(e.sd.d)) / DIA));
  return n < NUEVA_DIAS ? n : null;
}
/** Pruebas: cuando ya se comprobó lo que estaba en camino. */
export function fechaLista() { return Promise.all(Array.from(_van)); }
