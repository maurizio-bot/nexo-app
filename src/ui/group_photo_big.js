/**
 * group_photo_big.js — 30-11 (dueño 29-11: «foto de GRUPO en grande: SÍ, igual que la de perfil»).
 * La foto del grupo viaja chica (en el estado firmado del grupo, ≤ 60 KB). Quien la pone guarda también la GRANDE del mismo recorte
 * (hasta 1080 px). Al tocar la foto del grupo, el visor enseña la chica al momento y pide la grande («gavg», con la huella de la chica
 * que tengo) a los miembros que tengo cerca; quien la tenga la manda como archivo oculto («gavbig») por el enlace directo de ahora.
 * Quien la recibe también la guarda (y puede dársela a otro miembro). Nunca va al chat ni cuenta como «no leído».
 * Seguridad: solo se pide y se da entre MIEMBROS del grupo, y solo vale la grande de la foto vigente (la huella firmada en el estado).
 */
import { _sendTextTo } from './send.js';
import { takeCropBig } from './avatar_crop.js';
import { isBlocked } from './bloqueo.js';
import { vaultDeleteMessage } from '../vault/vault_manager.js';

var IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
var GID_RE = /^gr[0-9a-z]{8}$/, NX_RE = /^nx[0-9a-z]{8}$/, PH_RE = /^p[0-9a-f]{32}$/;
var BIG_MAX = 1200000, WAIT_MS = 45000, ASK_GAP_MS = 20000, SEND_GAP_MS = 20000, ASK_MAX = 3;
var _mem = new Map();        // grupo → { h, d }
var _wait = new Map();       // grupo → [resolve]
var _asked = new Map(), _sentAt = new Map();
var _outIds = new Map();     // id de la petición oculta → NEXO ID (se borra del chat al entregarse, como en avatar.js)
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:ble:ackStatus', function(e) {
  var d = e && e.detail, nx = d && _outIds.get(d.msgId);
  if (nx && (d.status === 'delivered' || d.status === 'read')) { _outIds.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function() {}); }
});

function _nid(x) { return String(x || '').toLowerCase().replace(/^net/, '').trim(); }
function _gs() { var bi = window.bleInterface; return (bi && bi.groups) || null; }
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _file(gid) { return 'nexo_gavb_' + gid + '.json'; }
function _load(gid) {
  var pl = _pl();
  if (!GID_RE.test(String(gid))) return Promise.resolve(null); // I3 E1: id inválido → no se toca el almacenamiento
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve(null);
  return pl.loadFromFile({ filename: _file(gid) }).then(function(r) { return r && r.exists && r.content ? JSON.parse(r.content) : null; }).catch(function() { return null; });
}
function _save(gid, o) { var pl = _pl(); if (!GID_RE.test(String(gid))) return; /* I3 E1: id inválido → no se toca el almacenamiento */ if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: _file(gid), content: JSON.stringify(o || {}) }).catch(function() {}); }
// La huella de la foto VIGENTE del grupo (la del estado firmado) o '' si no hay
function _ph(gid) { var gs = _gs(), s = gs && typeof gs.state === 'function' ? gs.state(gid) : null; return (s && PH_RE.test(s.ph || '')) ? s.ph : ''; }
function _member(gid, nx) { var gs = _gs(), g = gs && gs.get ? gs.get(gid) : null; return !!(g && typeof gs._isMember === 'function' && gs._isMember(g, nx)); }
function _me() { var bi = window.bleInterface; return _nid(bi && bi.localNexoId); }
function _keep(gid, h, d) {
  _mem.set(gid, { h: h, d: d }); _save(gid, { h: h, d: d });
  var l = _wait.get(gid) || []; _wait.delete(gid); l.forEach(function(fn) { try { fn(d); } catch (e) {} });
  try { window.dispatchEvent(new CustomEvent('nexo:groupPhotoBig', { detail: { gid: gid } })); } catch (e) {}
}

// Acabo de poner la foto del grupo (`small`) con huella `ph`: guardo la grande del mismo recorte (simulador: window.NEXO_makeAvatarBig)
export function groupPhotoBigSet(gid, small, ph) {
  gid = _nid(gid);
  if (!GID_RE.test(gid)) return false;
  if (!small || !PH_RE.test(ph || '')) { _mem.delete(gid); _save(gid, {}); return false; }
  var big = takeCropBig(small) || (typeof window.NEXO_makeAvatarBig === 'function' ? window.NEXO_makeAvatarBig(small) : '');
  if (!IMG_RE.test(big || '') || big.length > BIG_MAX) return false;
  _keep(gid, ph, big);
  console.log('[GRUPOS] Foto del grupo ' + gid + ' en grande guardada (' + Math.round(big.length * 3 / 4 / 1024) + ' KB)'); // i18n-ok: registro
  return true;
}

// La grande de la foto vigente: memoria → guardada → pedírsela a los miembros cercanos. Resuelve con el data URL o null.
export function groupPhotoBig(gid) {
  gid = _nid(gid);
  var h = _ph(gid);
  if (!GID_RE.test(gid) || !h) return Promise.resolve(null);
  var m = _mem.get(gid);
  if (m && m.h === h) return Promise.resolve(m.d);
  return _load(gid).then(function(o) {
    if (o && o.h === h && IMG_RE.test(o.d || '') && o.d.length <= BIG_MAX) { _mem.set(gid, { h: h, d: o.d }); return o.d; }
    return new Promise(function(resolve) {
      var l = _wait.get(gid) || []; l.push(resolve); _wait.set(gid, l);
      setTimeout(function() { var w = _wait.get(gid); if (w && w.indexOf(resolve) >= 0) { w.splice(w.indexOf(resolve), 1); resolve(null); } }, WAIT_MS);
      var now = Date.now(), a = _asked.get(gid);
      if (a && a.h === h && now - a.at < ASK_GAP_MS) return;
      _asked.set(gid, { h: h, at: now });
      // a los miembros con enlace directo ahora (la grande no va por el buzón: allí se vería como un adjunto del chat), como mucho 3
      var gs = _gs(), s = gs && gs.state(gid), bi = window.bleInterface, me = _me();
      var near = ((s && s.m) || []).map(_nid).filter(function(nx) {
        return NX_RE.test(nx) && nx !== me && !isBlocked(nx) && bi && typeof bi._resolveDeviceIdForNexoId === 'function' && !!bi._resolveDeviceIdForNexoId(nx);
      }).slice(0, ASK_MAX);
      if (!near.length) return;
      console.log('[GRUPOS] Pido la foto del grupo ' + gid + ' en grande a ' + near.join(', ')); // i18n-ok: registro
      near.forEach(function(nx) {
        var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'gavg', g: gid, h: h }), '', true);
        if (id) { _outIds.set(id, nx); if (_outIds.size > 200) _outIds.delete(_outIds.keys().next().value); }
      });
    });
  });
}

// Un miembro me pide la grande de la foto de un grupo: se la mando si la tengo y es la vigente
export function groupPhotoBigRequested(senderNx, act) {
  var nx = _nid(senderNx), gid = _nid(act && act.g), h = String((act && act.h) || '');
  if (!NX_RE.test(nx) || !GID_RE.test(gid) || !PH_RE.test(h) || h !== _ph(gid) || !_member(gid, nx) || !_member(gid, _me()) || isBlocked(nx)) return false;
  var k = gid + ':' + nx, now = Date.now();
  if (now - (_sentAt.get(k) || 0) < SEND_GAP_MS) return false;
  var send = function(d) {
    if (!d) return false;
    var bi = window.bleInterface, ack = bi && bi.ackSystem;
    var dev = bi && typeof bi._resolveDeviceIdForNexoId === 'function' ? bi._resolveDeviceIdForNexoId(nx) : null;
    if (!ack || typeof ack.sendFile !== 'function' || !dev) return false;
    _sentAt.set(k, now);
    var b64 = d.substring(d.indexOf(',') + 1), mime = (/^data:(image\/[a-z]+);/.exec(d) || [])[1] || 'image/jpeg';
    console.log('[GRUPOS] Mando a ' + nx + ' la foto del grupo ' + gid + ' en grande (' + Math.round(b64.length * 3 / 4 / 1024) + ' KB)'); // i18n-ok: registro
    ack.sendFile(dev, 'gvb' + h.substring(1, 9) + now.toString(36), b64, { type: 'gavbig', name: 'gav:' + gid + ':' + h, mime: mime, to: nx })
      .catch(function() { _sentAt.delete(k); });
    return true;
  };
  var m = _mem.get(gid);
  if (m && m.h === h) return send(m.d);
  _load(gid).then(function(o) { if (o && o.h === h && IMG_RE.test(o.d || '')) { _mem.set(gid, { h: h, d: o.d }); send(o.d); } });
  return true;
}

// Llegó la grande de la foto de un grupo (archivo oculto «gavbig»): solo de un miembro y solo la de la foto vigente
export function groupPhotoBigIn(senderNx, meta, b64) {
  var nx = _nid(senderNx), nm = meta && /^gav:(gr[0-9a-z]{8}):(p[0-9a-f]{32})$/.exec(String(meta.name || ''));
  var gid = nm ? nm[1] : '', h = nm ? nm[2] : '';
  var mime = meta && /^image\/(jpeg|png|webp)$/.test(String(meta.mime || '')) ? meta.mime : 'image/jpeg';
  if (!NX_RE.test(nx) || !gid || typeof b64 !== 'string' || h !== _ph(gid) || !_member(gid, nx)) return false;
  var d = 'data:' + mime + ';base64,' + b64;
  if (!IMG_RE.test(d) || d.length > BIG_MAX) { console.warn('[GRUPOS] Foto del grupo en grande no válida: descartada'); return false; }
  _keep(gid, h, d);
  console.log('[GRUPOS] Foto del grupo ' + gid + ' en grande recibida de ' + nx + ' (' + Math.round(b64.length * 3 / 4 / 1024) + ' KB)'); // i18n-ok: registro
  return true;
}

if (typeof window !== 'undefined') { window.NEXO_groupPhotoBigIn = groupPhotoBigIn; window.NEXO_groupPhotoBig = groupPhotoBig; }
