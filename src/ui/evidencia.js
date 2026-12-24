/**
 * F-91 (dueño 23-12): «GUARDAR COMO EVIDENCIA» al bloquear. Apagada por defecto. Encendida, lo que mande ese bloqueado se guarda aparte: no
 * avisa, no sale en el chat y él no nota nada (ni ✓✓, ni trozos confirmados, ni nada pedido a un relé que haya elegido él).
 * - Entra por: ble_receive (mensaje ya descifrado de un bloqueado), ble_ack_incoming (texto largo en trozos: se junta sin contestar) y, con la
 *   app cerrada o dormida, la caja nativa (EvidCaja.kt), que se recoge al abrir y al volver.
 * - Solo con la clave de esa persona (_suya): nadie puede fabricar evidencia a su nombre.
 * - Solo se guarda lo que llega ENTERO sin contestar: textos, y los archivos que dejó en los relés (hasta 5 MB). Lo demás queda como «mandó
 *   un archivo que no se guardó».
 * - Cada entrada lleva la huella de la anterior y la firma de una clave de este teléfono (Keystore): si algo cambia después, se nota. NO prueba
 *   quién lo escribió: los mensajes 1 a 1 no llevan una firma suya (y no se añade: decisión del dueño, 23-12).
 * - En el teléfono, solo en archivos cifrados (nexo_evid*); nada en localStorage ni en el registro. Desbloquear la apaga, no la borra.
 * La pantalla está en evidencia_ui.js.
 */
import { isBlocked, isGroupWire } from './bloqueo.js';
import { _normId, _getContactByUUID, _chatKind } from './ble_helpers.js';
import { parseCallSignal } from './calls.js';
import { _plainText } from './chat_format.js';
import { e2eAnyEncrypted, e2eOpenText, e2eOuterAd } from '../vault/e2e_proto.js';
import { e2eAckTag } from '../vault/e2e_crypto.js';
import { ratchetInit } from '../vault/e2e_ratchet.js';
import { _chunkCheck } from './ble_ack_shared.js';
import { fetchBlob, validatePointer, _sha256Hex, _b64Bytes } from '../net/blob_mailbox.js';

var FLAGS = 'nexo_evid.json', NX_RE = /^nx[0-9a-z]{8}$/;
var MAX_N = 3000, MAX_TXT = 3000000, MAX_ATT = 25 * 1024 * 1024, MAX_ONE = 6 * 1024 * 1024; // por contacto
var MAX_TODO = 60 * 1024 * 1024; // archivos de todos: la evidencia no puede impedir pasar la cuenta (AccountMove.MAX_TEXT_TOTAL)
var MAX_PEND = 20, MAX_DIA = 60 * 1024 * 1024, MAX_VECES = 6; // bajar de los relés: pendientes, bytes al día e intentos por archivo
var CERO = '0'.repeat(64);
var _on = null, _ready = null, _mem = new Map(), _cola = new Map(), _trozos = new Map(), _caja = null, _bajando = false, _vivos = new Set(), _fallo = false, _gen = new Map();

function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _espera(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
function _file(nx) { return 'nexo_evid_' + nx + '.json'; }
// objeto | null (no hay). Lanza si no se pudo leer: nunca se escribe encima de algo que no se leyó
async function _lee(f) {
  var r = await _pl().loadFromFile({ filename: f });
  if (!(r && r.exists && r.content)) return null;
  try { return JSON.parse(r.content); } catch (e) {}
  await _pl().saveToFile({ filename: f.replace(/\.json$/, '') + '.roto.' + Date.now() + '.json', content: String(r.content) });
  return null;
}
async function _escribe(f, s) { var r = await _pl().saveToFile({ filename: f, content: s }); if (r && r.frozen) throw new Error('frozen'); }

function _nativo() { var p = _pl(); if (p && typeof p.setMutedChats === 'function' && _on) { try { Promise.resolve(p.setMutedChats({ evid: Object.keys(_on) })).catch(function() {}); } catch (e) {} } }
async function _guardaOn() { for (var i = 0; ; i++) { try { return await _escribe(FLAGS, JSON.stringify({ v: 1, on: _on })); } catch (e) { if (i > 5) throw e; await _espera(1000 * (i + 1)); } } }

export function evidLoad() {
  if (_ready) return _ready;
  if (!_pl()) return Promise.resolve();
  _ready = (async function() {
    for (var i = 0; ; i++) { try { var o = await _lee(FLAGS), on = {}; Object.keys((o && o.on) || {}).forEach(function(k) { var v = o.on[k]; if (NX_RE.test(k) && v) on[k] = { at: Number(v.at) || 1, pk: String(v.pk || '') }; }); _on = on; break; } catch (e) { await _espera(Math.min(60000, 1000 * Math.pow(2, i))); } }
    _nativo();
  })();
  return _ready;
}
export function evidOn(nx) { return !!(_on && _on[_normId(nx)]); }
export async function evidSet(nx, on) {
  var id = _normId(nx); if (!NX_RE.test(id)) return;
  await evidLoad();
  if (!!_on[id] === !!on) return;
  var c = _getContactByUUID(id);
  if (on) _on[id] = { at: Date.now(), pk: String((c && c.publicKey) || '') }; else delete _on[id];
  _nativo();
  await _guardaOn();
}

// ¿Es la clave de esa persona? La de la libreta o, si ya se eliminó, la que tenía al encenderla: sin esto cualquiera podría decir que es él
function _suya(nx, key) { var c = _getContactByUUID(nx), pk = (c && c.publicKey) || (_on && _on[nx] && _on[nx].pk); return !!pk && pk === key; }

// De uno en uno por contacto: la cadena no se puede cruzar
function _turno(nx, fn) { var p = (_cola.get(nx) || Promise.resolve()).then(fn, fn); _cola.set(nx, p.catch(function() {})); return p; }
async function _abre(nx) { var d = _mem.get(nx); if (!d) { d = (await _lee(_file(nx))) || { v: 1, list: [], pend: [] }; _mem.set(nx, d); } return d; }

// Lo que se firma: el orden y los campos son fijos (el comprobador del archivo exportado hace lo mismo, evidencia_html.js)
export function evidTexto(e) { var a = e.att || {}; return JSON.stringify(['nx-evid1', e.i, e.prev, e.from, e.name, e.id, e.ts, e.sel, e.sent, e.kind, e.text, a.t || '', a.name || '', a.mime || '', a.size || 0, a.h || '', a.no || '']); }

// Guarda una entrada sellada; reintenta y, si el almacén no deja escribir, lanza EVID (lo de la caja nativa se queda allí para otra vez)
async function _mete(nx, e, pend, blob, gen) {
  return _turno(nx, async function() {
    if (gen !== undefined && gen !== (_gen.get(nx) || 0)) return true; // se borró mientras se bajaba
    for (var i = 0; i < 6; i++) {
      try {
        var d = await _abre(nx);
        if (d.list.some(function(x) { return x.id === e.id && x.kind === e.kind; })) return true;
        var txt = 0, att = 0; d.list.forEach(function(x) { txt += String(x.text || '').length + 600; if (x.att && x.att.f) att += x.att.size || 0; });
        if (d.list.length >= MAX_N || txt + String(e.text || '').length > MAX_TXT) { if (!d.full) { d.full = Date.now(); await _escribe(_file(nx), JSON.stringify(d)); } return true; } // lleno: lo primero que mandó no se pierde por lo último
        var x = Object.assign({}, e), u = d.list[d.list.length - 1];
        if (blob) {
          if (att + (x.att.size || 0) > MAX_ATT || (await _todo(nx)) + att + (x.att.size || 0) > MAX_TODO) { x.att = Object.assign({}, x.att, { no: 'full' }); blob = null; }
          else { x.att.f = 'nexo_evida_' + nx + '_' + (await _sha256Hex(new TextEncoder().encode(x.kind + '|' + x.id))).slice(0, 16) + '.b64'; await _escribe(x.att.f, blob); }
        }
        x = JSON.parse(JSON.stringify(x)); x.i = d.list.length; x.prev = u ? u.h : CERO; x.sel = Date.now();
        x.h = await _sha256Hex(new TextEncoder().encode(evidTexto(x)));
        try { var s = await _pl().evidFirma({ h: x.h }); if (s && s.sig) { x.sig = s.sig; x.pub = s.pub; } } catch (er) {}
        var nd = Object.assign({}, d, { list: d.list.concat([x]), pend: (d.pend || []).concat(pend && (d.pend || []).length < MAX_PEND ? [pend] : []) });
        await _escribe(_file(nx), JSON.stringify(nd)); _mem.set(nx, nd);
        return true;
      } catch (er) { await _espera(500 * Math.pow(2, i)); }
    }
    console.warn('[EVID] No se pudo guardar'); // i18n-ok: registro
    throw Object.assign(new Error('sin guardar'), { code: 'EVID' });
  });
}

// lo que ocupan los archivos de los demás
async function _todo(nx) { var n = 0; for (var o of await evidDe()) if (o !== nx) (await _abre(o)).list.forEach(function(x) { if (x.att && x.att.f) n += x.att.size || 0; }); return n; }
async function _guarda(nx, e, p, b, g) { try { return await _mete(nx, e, p, b, g); } catch (x) { return false; } }

// La hora que dice su teléfono: va en el id («msg» + hora) o en el sobre
function _sent(id, ts) { var m = String(id || '').match(/^msg_?(1\d{12})/); return _hora(m ? m[1] : ts); }
function _hora(v) { v = Number(v); return Number.isInteger(v) && v > 1.4e12 && v < 4.1e12 ? v : 0; } // la pone él: fuera de rango no vale

// Un mensaje de un bloqueado, YA descifrado. content: lo de dentro del cifrado
export async function evidMensaje(nx, id, content, ts, sentTs, name, key) {
  await evidLoad();
  nx = _normId(nx);
  if (!evidOn(nx) || !isBlocked(nx) || typeof content !== 'string' || !content || isGroupWire(content) || !_suya(nx, key)) return false;
  var c = _getContactByUUID(nx), call = parseCallSignal(content), a = null, b64 = null, pend = null;
  var e = { from: nx, name: String((c && c.name) || name || '').slice(0, 80), id: String(id || ''), ts: _hora(ts) || Date.now(), sent: _sent(id, sentTs), kind: 'text', text: '' };
  if (call) { if (call.op !== 'offer') return false; e.kind = 'call'; e.id = String(call.id || id); if (call.v === 1) e.text = 'video'; }
  else {
    if (content.charAt(0) === '{') { try { a = JSON.parse(content); } catch (er) { a = null; } }
    var k = _chatKind(content);
    if (k && /^nexo_(act|diag|cita)$/.test(k.type)) return false; // editar, borrar, reaccionar, estados: no es un mensaje, y lo guardado no cambia
    if (a && a.type === 'attachment') {
      var m = a.meta || {}, p = typeof a.payload === 'string' ? a.payload : '';
      e.kind = 'att'; e.text = String(m.caption || '').slice(0, 2000);
      e.att = { t: String(a.attachmentType || 'file').slice(0, 20), name: String(m.name || '').slice(0, 200), mime: String(m.mime || m.mimeType || '').slice(0, 100), size: Number.isSafeInteger(m.size) && m.size > 0 ? m.size : 0 };
      if (/^(location|contact|poll)$/.test(e.att.t)) { e.text = p.slice(0, 20000); delete e.att; e.kind = 'text'; }
      else if (p === 'ptr' && a.ptr && !validatePointer(a.ptr)) { e.att.size = a.ptr.raw; e.att.no = 'red'; pend = { id: e.id, ptr: a.ptr, att: e.att, sent: e.sent, name: e.name, n: 0, next: 0 }; }
      else if (/^[A-Za-z0-9+/]{16,}={0,2}$/.test(p)) { b64 = p; e.att.size = _b64Bytes(p); e.att.h = await _sha256Hex(new TextEncoder().encode(p)); }
      else e.att.no = 'big';
    } else e.text = a && a.type === 'nexo_sticker' ? String(a.s || '🎟️') : String(_plainText(content) || '').slice(0, 60000);
    if (e.kind === 'text' && !e.text) return false;
  }
  if (!e.id) e.id = 'x' + (await _sha256Hex(new TextEncoder().encode(nx + content))).slice(0, 20);
  var ok = await _mete(nx, e, pend, b64);
  if (pend) _baja();
  return ok;
}

// Ya se había descifrado y no está guardado (la app murió justo entonces): el texto no vuelve; se dice que hubo un mensaje
export async function evidPerdido(nx, id, sentTs) {
  await evidLoad();
  nx = _normId(nx); id = String(id || '');
  var o = _on && _on[nx], t = _sent(id, sentTs);
  if (!o || !isBlocked(nx) || !id || t < o.at) return; // de antes de encenderla: se descartó a propósito
  await _espera(3000); // uno que se está guardando ahora
  if ((await evidList(nx)).some(function(x) { return x.id === id; })) return;
  var c = _getContactByUUID(nx);
  await _mete(nx, { from: nx, name: String((c && c.name) || '').slice(0, 80), id: id, ts: Date.now(), sent: t, kind: 'lost', text: '' }, null, null);
}

// Un trozo de un texto largo de un bloqueado: se junta aquí sin contestar nada (él lo reintenta igual que si no llegara). El primero lleva el
// sello de la pareja: sin él no se abre nada (otro que dice ser él). Devuelve una promesa
var _tz = Promise.resolve();
export function evidTrozo(ack, from, msg, deviceId, ts) {
  if (!_on || !Object.keys(_on).length || msg.t !== 'c') return Promise.resolve();
  return _tz = _tz.then(function() { return _trozo(ack, from, msg, deviceId, ts); }).catch(function(e) { if (e && e.code === 'EVID') _fallo = true; });
}
async function _trozo(ack, from, msg, deviceId, ts) {
  var id = String(msg.m || ''), n = msg.n, i = msg.i, d = msg.d, now = Date.now();
  if (!id || !Number.isInteger(n) || !Number.isInteger(i) || n < 1 || n > 60 || i < 0 || i >= n || typeof d !== 'string' || msg.ro !== undefined || (msg.k !== undefined && msg.k !== _chunkCheck(msg))) return;
  var k = deviceId + '|' + id + '|' + (msg.a || '') + '|' + n, b = _trozos.get(k), nx = _normId((b && b.nx) || from);
  if (!NX_RE.test(nx) || !evidOn(nx) || !isBlocked(nx)) return;
  _trozos.forEach(function(v, q) { if (now - v.at > 600000) _trozos.delete(q); });
  if (!b) {
    var c = _getContactByUUID(nx), pk = (c && c.publicKey) || _on[nx].pk, me = await ack._whenMyNx();
    if (i !== 0 || !pk || typeof msg.sl !== 'string' || msg.sl !== await e2eAckTag(pk, 'msg|' + id + '|' + nx + '|' + _normId(me))) return;
    if (_trozos.size >= 12) _trozos.delete(_trozos.keys().next().value);
    b = { nx: nx, p: new Array(n), hay: 0, len: 0, at: now, ts: _hora(ts) || now, sent: msg.ts }; _trozos.set(k, b);
  }
  if (b.fin || b.p[i] !== undefined) return;
  b.len += d.length; if (b.len > 200000) { _trozos.delete(k); return; }
  b.p[i] = d; b.hay++; b.at = now;
  if (b.hay < n) return;
  var todo = b.p.join(''); b.fin = true; b.p = [];
  if (!e2eAnyEncrypted(todo)) return;
  await _descifra(nx, id, todo, ack._inAd(nx, id), b.ts, b.sent, function() { _trozos.delete(k); });
}
// Descifra y guarda, sin nada más: ni acuses, ni «lo oí ahora», ni peticiones. mal(): no se pudo leer
async function _descifra(nx, id, packed, ad, ts, sent, mal) {
  var r;
  try { r = await e2eOpenText(nx, packed, ad); } catch (e) {
    if (e && e.code === 'DUP') return evidPerdido(nx, id, sent);
    if (mal) mal();
    if (e && e.code === 'PAUSA') _fallo = true; // el almacén de claves aún no se puede leer: la caja se queda para otra vez
    return;
  }
  if (r.dup) return evidPerdido(nx, id, sent);
  if (r.proto === 2) await evidMensaje(nx, id, r.text, ts, sent, '', r.senderKey);
}

// Lo que se guardó con la app cerrada o dormida. Se quita de la caja cuando ya está guardado (o no era para guardar)
export function evidRecoge(ble) {
  var p = _pl();
  if (_caja || !ble || !ble.ackSystem || !p || typeof p.evidCaja !== 'function') return _caja || Promise.resolve();
  _caja = (async function() {
    await evidLoad();
    var r = await p.evidCaja({}); if (!r || !(r.n > 0)) return;
    var me = await ble._whenLocalId(); if (!me) return;
    await ratchetInit(); await Promise.all(Array.from(_vivos));
    _fallo = false;
    for (var x of (r.l || [])) {
      var o = null; try { o = JSON.parse(x.c); } catch (e) {}
      if (!o) continue;
      if (o.t === 'c') { await evidTrozo(ble.ackSystem, o.fr, o, x.d, x.ts); continue; }
      var nx = _normId(o.from), q = o.payload && o.payload.text;
      if (!evidOn(nx) || !isBlocked(nx) || typeof q !== 'string') continue;
      await _descifra(nx, String(o.msgId || ''), q, e2eOuterAd(o.from, me, o.msgId), x.ts, o.ts);
    }
    if (!_fallo) await p.evidCaja({ guardado: r.n });
  })().catch(function() {}).then(function() { _caja = null; });
  return _caja;
}
// Desde ble_receive: no se espera; _vivos lo sabe evidRecoge
export function evidLlega(nx, id, content, ts, sentTs, name, key) {
  var q = evidMensaje(nx, id, content, ts, sentTs, name, key).catch(function() {}).then(function() { _vivos.delete(q); });
  _vivos.add(q);
}

// Los archivos que dejó en los relés. Solo se piden a relés MÍOS: uno que eligiera él sabría que se bajó
function _mios(net, ptr) {
  var idx = [], rs = ptr.relays.filter(function(u, i) { var si = net.isMyRelay(u); if (si) idx.push(i); return si; });
  if (!rs.length) return null;
  return Object.assign({}, ptr, { relays: rs, chunks: ptr.chunks.map(function(c) { return Object.assign({}, c, { r: (c.r || []).map(function(x) { return idx.indexOf(x); }).filter(function(x) { return x >= 0; }) }); }) });
}
async function _baja() {
  var net = typeof window !== 'undefined' && window.bleInterface && window.bleInterface.net;
  if (_bajando || !net || !net.online() || !_on) return;
  _bajando = true;
  try {
    for (var nx of Object.keys(_on)) await _bajaDe(net, nx);
  } finally { _bajando = false; }
}

async function _bajaDe(net, nx) {
  var gen = _gen.get(nx) || 0, d = await _turno(nx, function() { return _abre(nx); }).catch(function() { return null; }), hoy = Math.floor(Date.now() / 86400000);
  for (var q of ((d && d.pend) || []).slice()) {
    if (q.next > Date.now()) continue;
    var dia = (_mem.get(nx) || {}).dia; if (dia && dia.d === hoy && dia.b + q.ptr.size > MAX_DIA) return;
    var att = Object.assign({}, q.att), b64 = null, fin = true, mio = null; delete att.no;
    if (!validatePointer(q.ptr) && q.ptr.raw <= MAX_ONE) {
      mio = _mios(net, q.ptr);
      if (mio) try { b64 = (await fetchBlob(net, mio)).b64; att.size = _b64Bytes(b64); att.h = await _sha256Hex(new TextEncoder().encode(b64)); } catch (e) { fin = /BLOB_(HASH|GCM|PTR)/.test((e && e.code) || '') || (q.n || 0) + 1 >= MAX_VECES; }
    }
    if (b64 && !(await _guarda(nx, { from: nx, name: q.name, id: q.id, ts: Date.now(), sent: q.sent, kind: 'file', text: '', att: att }, null, b64, gen))) fin = false;
    // listo, o se deja para más tarde, cada vez más espaciado (5 min, 15, 45…)
    await _turno(nx, async function() {
      if (gen !== (_gen.get(nx) || 0)) return;
      var x = await _abre(nx), y = Object.assign({}, x, { dia: { d: hoy, b: (x.dia && x.dia.d === hoy ? x.dia.b : 0) + (mio ? q.ptr.size : 0) } });
      y.pend = (x.pend || []).filter(function(z) { return !fin || z.id !== q.id; }).map(function(z) { return z.id === q.id ? Object.assign({}, z, { n: (z.n || 0) + 1, next: Date.now() + 300000 * Math.pow(3, z.n || 0) }) : z; });
      await _escribe(_file(nx), JSON.stringify(y)); _mem.set(nx, y);
    }).catch(function() {});
  }
}

// ---------- para la pantalla ----------
export async function evidList(nx) { await evidLoad(); nx = _normId(nx); return _turno(nx, async function() { return (await _abre(nx)).list.slice(); }); }
export async function evidLlena(nx) { nx = _normId(nx); return !!(await _turno(nx, function() { return _abre(nx); })).full; }
export async function evidAdjunto(e) { var r = e.att && e.att.f ? await _pl().loadFromFile({ filename: e.att.f }) : null; return (r && r.exists && r.content) || ''; }
// de quién hay algo guardado (también si ya se desbloqueó o se eliminó)
export async function evidDe() {
  await evidLoad();
  var l = await _pl().listFiles({}), s = {};
  ((l && l.files) || []).forEach(function(f) { var m = /^nexo_evid_(nx[0-9a-z]{8})\.json$/.exec(String((f && f.name) || f)); if (m) s[m[1]] = 1; });
  return Object.keys(s).sort();
}
// La lista primero y después sus archivos: si se corta a medias, no queda una evidencia que parezca cambiada
export async function evidBorra(nx) {
  nx = _normId(nx);
  await evidRecoge(window.bleInterface);
  return _turno(nx, async function() {
    _gen.set(nx, (_gen.get(nx) || 0) + 1);
    var r = await _pl().deleteFile({ filename: _file(nx) }); if (r && r.frozen) throw new Error('frozen');
    _mem.delete(nx);
    var l = await _pl().listFiles({});
    for (var f of ((l && l.files) || [])) { f = String((f && f.name) || f); if (f.indexOf('nexo_evida_' + nx + '_') === 0 || f.indexOf('nexo_evid_' + nx + '.') === 0) await _pl().deleteFile({ filename: f }); }
  });
}
// El cierre de lo exportado: cuántas entradas, la última huella y cuándo, con la misma firma (así se nota si se quita algo del final)
export async function evidCierre(l) {
  var f = { n: l.length, u: l.length ? l[l.length - 1].h : CERO, at: Date.now() };
  try { var s = await _pl().evidFirma({ h: await _sha256Hex(new TextEncoder().encode(JSON.stringify(['nx-evid-fin1', f.n, f.u, f.at]))) }); if (s && s.sig) { f.sig = s.sig; f.pub = s.pub; } } catch (e) {}
  return f;
}
export async function evidClaves(l) { var o = {}; for (var e of l) if (e.pub) o[(await _sha256Hex(new TextEncoder().encode(e.pub))).slice(0, 16)] = 1; return Object.keys(o); }

// Al abrir la app, al volver a ella y cada 5 min con internet (lo pendiente de bajar)
export function evidArranca() {
  evidLoad().then(function() {
    var va = function() { evidRecoge(window.bleInterface); _baja(); };
    var n = 0, w = setInterval(function() { if ((window.bleInterface && window.bleInterface.localNexoId) || ++n > 240) { clearInterval(w); va(); } }, 500);
    document.addEventListener('visibilitychange', function() { if (document.visibilityState !== 'hidden') va(); });
    setInterval(va, 300000);
  });
  window.addEventListener('nexo:block', function(e) { var d = (e && e.detail) || {}; if (d.id && !d.blocked) evidSet(d.id, false).catch(function() {}); }); // desbloquear la apaga
}
