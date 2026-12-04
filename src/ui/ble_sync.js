// S1 — SINCRONÍA DE CHATS POR TRAMOS, 1 a 1, texto, en los DOS sentidos (dueño 27-11 y 01-12; docs/PLAN_CAPACIDAD_27-11.md §0).
// PORQUÉ: que nada se pierda y que los dos tengan la misma conversación. La de antes («ss»/«sr», ble_ack_incoming.js) solo comparaba
// el último número y reenviaba MIS textos sin ✓✓: no veía huecos, ni lo que el otro tenía con ✓✓ y después perdió (Katy y Austin,
// HONOR), ni lo que yo perdí. Ahora, encima del mismo «ss»/«sr» (firmado, solo del dueño del enlace):
//   1. cada lado resume su chat (huellas de 8 cifras de cada id; lo que borré a propósito cuenta como «lo tengo»): total + huella;
//      el «ss» y el «sr» llevan el total. Iguales = nada más (lo normal: unos bytes).
//   2. distintos → paquetes «sd», cada uno FIRMADO con el secreto de la pareja y atado al número al azar de ese «ss» (C-N10):
//      meses (m) → días de los meses distintos (d) → huellas de los días distintos (i, por partes si son muchos).
//   3. cada lado reenvía SUS mensajes que al otro le faltan (como siempre, cifrados para él); el que los recibe los coloca por la
//      hora de quien los escribió (la del id), no al final.
// Fuera de S1 (siguen en el plan): archivos (S2), grupos (S3), lo mío que perdí yo, el tope de 2000 (S4).
import { _normId, PROTOCOL_VERSION, _ctEq } from './ble_ack_shared.js';
import { e2eAckTag } from '../vault/e2e_crypto.js';
import { vaultSyncTombs } from '../vault/vault_manager.js';

export var SYNC_ID_RE = /^msg_?(\d{13})/;
var DAY = 86400000, SESSION_MS = 120000, IDS_PER_PKT = 150, MAX_FPS = 1500, MAX_RESEND = 100, CAP_NEAR = 1900;
// 02-12 (dueño: «¿6 h? Está mal»; la sincronía corre al volver la app y cada 15 s con el chat abierto): si el otro SIGUE sin un mensaje,
// se le vuelve a mandar en 1 min, luego 2, 4, 8… hasta 30 min (antes: una vez y nada en 6 h; diag. dueño 16:24–16:30, «me faltan 1
// suyo» siete veces y nadie se lo mandaba). La espera que crece evita la ráfaga del diag. S23↔S24 3204 (21:36: los mismos 12 textos en
// cada vuelta, que el otro recibía sin guardar; eso lo cierra de raíz guardar antes de pintar, render.js/chatpinta.js).
var SYNC_RESEND_FIRST_MS = 60000, SYNC_RESEND_CAP_MS = 30 * 60000, SYNC_RESEND_FORGET_MS = 6 * 3600000;
var LOST_RECENT_MS = 48 * 3600000; // pérdida «reciente» = alarma; más vieja = se recupera callada (diag_cuadre.js)
var OWN_OK = { sent: 1, delivered: 1, read: 1 };

function _fnv(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
export function syncFp(id) { return ('0000000' + _fnv(String(id)).toString(16)).slice(-8); }
function _idTs(id) { var m = SYNC_ID_RE.exec(String(id || '')); return m ? Number(m[1]) : 0; }
function _isAtt(m) {
  if (m.attachmentType || m.attachmentRef || m.attachmentPayload) return true;
  var c = m.content;
  if (typeof c === 'string' && c.charAt(0) === '{' && c.indexOf('"attachment"') >= 0) { try { var o = JSON.parse(c); return !!(o && o.type === 'attachment'); } catch (e) {} }
  return false;
}
// Lo que entra en la comparación (las mismas reglas en los dos teléfonos)
export function syncItems(msgs, tombs) {
  var out = [], seen = {};
  (msgs || []).forEach(function(m) {
    var id = m && (m.msgId || m.messageId), ts = _idTs(id);
    if (!ts || seen[id] || m.hidden || _isAtt(m)) return;
    if (m._own === true && !OWN_OK[m.status]) return; // lo mío aún sin salir: lo manda la vuelta de pendientes
    seen[id] = 1; out.push({ id: id, ts: ts, fp: syncFp(id), m: m });
  });
  (tombs || []).forEach(function(id) { var ts = _idTs(id); if (ts && !seen[id]) { seen[id] = 1; out.push({ id: id, ts: ts, fp: syncFp(id), m: null }); } });
  return out;
}
// 02-12: el tope de 2000 cuenta TODO lo guardado (archivos, ocultos…), no solo los textos que se comparan. Diag. S24 3204 23:01: 1566
// textos pero el archivo lleno → el suelo no se activaba, la sincronía le pedía al otro textos viejos que el tope ya había sacado, al
// guardarlos el tope sacaba otros igual de viejos, y así en cada vuelta (llegaban como «mensaje nuevo» y en el chat no se veían).
export function _floorOf(items, raw) {
  var n = Math.max(items.length, (raw || []).length);
  if (n < CAP_NEAR) return 0;
  var f = items.reduce(function(a, x) { return Math.min(a, x.ts); }, Infinity);
  (raw || []).forEach(function(m) { var t = _idTs(m && (m.msgId || m.messageId)); if (t && t < f) f = t; });
  return f === Infinity ? 0 : f;
}
function _day(ts) { return Math.floor(ts / DAY); }
function _month(ts) { var d = new Date(ts); return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; }
function _sum(list) { var fps = list.map(function(x) { return x.fp; }).sort(); return list.length + ':' + syncFp(fps.join('')); }
function _groupBy(items, key) { var g = {}; items.forEach(function(x) { var k = key(x.ts); (g[k] = g[k] || []).push(x); }); return g; }
function _sums(items, key, only) {
  var g = _groupBy(items, key), out = [];
  Object.keys(g).forEach(function(k) { if (!only || only.indexOf(Number(k)) >= 0) out.push([Number(k), _sum(g[k])]); });
  return out.sort(function(a, b) { return b[0] - a[0]; }); // lo más reciente primero
}
function _diffKeys(mine, theirs) {
  var a = {}, b = {}, keys = {};
  (mine || []).forEach(function(x) { a[x[0]] = x[1]; keys[x[0]] = 1; });
  (theirs || []).forEach(function(x) { b[x[0]] = x[1]; keys[x[0]] = 1; });
  return Object.keys(keys).map(Number).filter(function(k) { return a[k] !== b[k]; }).sort(function(x, y) { return y - x; });
}

export const ackSync = {
  // Resumen del chat con `peer` desde `floor` (0 = todo lo guardado)
  // oPeer (opcional): lo más viejo del otro si está cerca del tope → el suelo común se calcula aquí
  _syncSummary(peer, floor, oPeer) {
    var self = this, nx = _normId(peer);
    return Promise.all([window.vaultLoadMessages ? window.vaultLoadMessages(nx) : Promise.resolve([]), vaultSyncTombs(nx).catch(function() { return []; })])
      .then(function(r) {
        var all = syncItems(r[0], r[1]), own = _floorOf(all, r[0]);
        if (oPeer != null) floor = self._syncFloor(oPeer, own);
        var items = floor ? all.filter(function(x) { return x.ts >= floor; }) : all;
        return { items: items, own: own, floor: floor || 0, z: _sum(items) };
      });
  },
  // Suelo común: si alguno de los dos está cerca del tope, se compara desde lo más viejo que guardan LOS DOS (+1 día de margen)
  _syncFloor(o1, o2) { var f = Math.max(Number(o1) || 0, Number(o2) || 0); return f ? f + DAY : 0; },
  _syncCanSign(peer) { var c = this._contactOf(null, _normId(peer)); return !!(c && c.proto === 2 && c.publicKey) ? c : null; },
  _syncSess(peer) { this._syncS = this._syncS || new Map(); return this._syncS; },
  // «sd»: firmado sobre sd|número|de|para|etapa|respuesta|cuerpo
  _syncSend(deviceId, peer, sess, s, r, body) {
    var self = this, c = self._syncCanSign(peer);
    if (!c) return Promise.resolve(false);
    return self._whenMyNx().then(function(me) {
      var b = JSON.stringify(body);
      return e2eAckTag(c.publicKey, 'sd|' + sess.n + '|' + _normId(me) + '|' + _normId(peer) + '|' + s + '|' + r + '|' + b).then(function(a) {
        if (!a) return false;
        var pkt = { v: PROTOCOL_VERSION, t: 'sd', fr: me, s: s, r: r, b: body, a: a };
        if (self.ble && self.ble._sendMessageNative) self.ble._sendMessageNative(deviceId, JSON.stringify(pkt), null).catch(function() {});
        return true;
      });
    });
  },
  _syncVerify(peer, sess, msg) {
    var c = this._syncCanSign(peer);
    if (!c || !msg.a) return Promise.resolve(false);
    return this._whenMyNx().then(function(me) {
      return e2eAckTag(c.publicKey, 'sd|' + sess.n + '|' + _normId(peer) + '|' + _normId(me) + '|' + msg.s + '|' + msg.r + '|' + JSON.stringify(msg.b));
    }).then(function(exp) { return !!exp && _ctEq(String(msg.a), exp); }, function() { return false; });
  },
  // Lado que pidió (A): llegó un «sr» firmado con su total. Iguales → listo; distintos → empieza por los meses.
  _syncStart(deviceId, peer, n, srMsg) {
    var self = this, nx = _normId(peer);
    if (!srMsg || typeof srMsg.z !== 'string' || !self._syncCanSign(nx)) return;
    var floor = 0, map = self._syncSess(), busy = false;
    map.forEach(function(v, k) { if (k.indexOf(nx + '|') === 0 && v.role === 'A' && Date.now() - v.at < 20000) busy = true; });
    if (busy) return; // ya hay una comparación en marcha con él (se pide la sincronía varias veces al conectar)
    self._syncSummary(nx, 0, srMsg.o).then(function(S) {
      floor = S.floor;
      // 02-12: se recuerda si quedó igual (por internet, un chat ya igual no se vuelve a comparar cada 15 s: chat_nav._syncWith)
      self._syncEqAt = self._syncEqAt || {};
      if (S.z === srMsg.z) { self._syncEqAt[nx] = Date.now(); console.log('[SYNC] ' + nx + ': chat igual en los dos (' + S.items.length + ')'); self._syncHasIt(nx, S.items); return; }
      delete self._syncEqAt[nx];
      var sess = { n: n, role: 'A', dev: deviceId, floor: floor, at: Date.now(), months: null, inBuf: {} };
      self._syncSess().set(nx + '|' + n, sess);
      console.log('[SYNC] ' + nx + ': el chat difiere (yo ' + S.z + ', el otro ' + srMsg.z + '): comparo por meses');
      // 03-12 (diag. S23↔S24 3208 22:29, syncsuelo.mjs): mi suelo va en el primer «sd». B fijó el suyo con lo más viejo que dije en
      // el «ss»; si entre tanto guardé mensajes nuevos y el tope sacó mis más viejos, el mío es más alto y B contaría textos que yo
      // ya no comparo («me faltan 9» que ya tenía, «le reenvío 6» que ya tenía, en cada vuelta): B usa el mayor de los dos
      self._syncSend(deviceId, nx, sess, 'm', 0, { m: _sums(S.items, _month), f: floor || 0 });
    }).catch(function() {});
  },
  // Lado que contestó (B): guarda la sesión de ese «ss» para aceptar sus «sd»
  _syncAnswered(deviceId, peer, n, floor) {
    if (!n) return;
    this._syncSess().set(_normId(peer) + '|' + n, { n: n, role: 'B', dev: deviceId, floor: floor, at: Date.now(), inBuf: {} });
  },
  _handleSyncDiff(deviceId, msg) {
    var self = this, peer = msg && (msg.fr || msg.from);
    if (!peer || !msg.b || !self._syncFromLinkOwner(deviceId, peer)) return;
    var nx = _normId(peer), map = self._syncSess(), now = Date.now();
    map.forEach(function(v, k) { if (now - v.at > SESSION_MS) map.delete(k); });
    var cands = [];
    map.forEach(function(v, k) { if (k.indexOf(nx + '|') === 0 && v.role === (msg.r ? 'A' : 'B')) cands.push(v); });
    // la firma dice a qué sesión pertenece (cada una con su número al azar)
    var tryNext = function(i) {
      if (i >= cands.length) { console.warn('[SYNC] «sd» de ' + nx + ' sin firma válida o fuera de tiempo: se ignora'); return; } // i18n-ok: registro
      self._syncVerify(nx, cands[i], msg).then(function(ok) { if (ok) self._syncStep(deviceId, nx, cands[i], msg); else tryNext(i + 1); });
    };
    tryNext(0);
  },
  _syncStep(deviceId, nx, sess, msg) {
    var self = this, b = msg.b || {}, s = msg.s;
    sess.at = Date.now(); sess.dev = deviceId;
    if (s === 'm' && !msg.r && Number(b.f) > (sess.floor || 0)) sess.floor = Number(b.f); // 03-12: el suelo común = el mayor
    self._syncSummary(nx, sess.floor).then(function(S) {
      if (s === 'm' && !msg.r) return self._syncSend(deviceId, nx, sess, 'm', 1, { m: _sums(S.items, _month) });
      if (s === 'm' && msg.r) {
        var months = _diffKeys(_sums(S.items, _month), b.m).slice(0, 6);
        // 03-12: desde el suelo común los meses coinciden = el chat es igual (el total del «sr» se contó con el suelo de B)
        if (!months.length) { self._syncEqAt = self._syncEqAt || {}; self._syncEqAt[nx] = Date.now(); console.log('[SYNC] ' + nx + ': chat igual desde el suelo común (' + S.items.length + ')'); return; }
        return self._syncSend(deviceId, nx, sess, 'd', 0, { q: months, d: _sums(S.items, _day).filter(function(x) { return months.indexOf(_month(x[0] * DAY)) >= 0; }) });
      }
      if (s === 'd') {
        var q = (b.q || []).map(Number);
        var mine = _sums(S.items, _day).filter(function(x) { return q.indexOf(_month(x[0] * DAY)) >= 0; });
        if (!msg.r) return self._syncSend(deviceId, nx, sess, 'd', 1, { q: q, d: mine });
        var days = _diffKeys(mine, b.d);
        if (!days.length) return;
        sess.days = days;
        return self._syncSendIds(deviceId, nx, sess, S, 0);
      }
      if (s === 'i') {
        // por partes: se juntan hasta la última (e:1)
        (b.i || []).forEach(function(x) { var k = Number(x[0]); sess.inBuf[k] = (sess.inBuf[k] || []).concat(x[1] || []); });
        if (!b.e) return;
        var theirs = sess.inBuf; sess.inBuf = {};
        var dayList = Object.keys(theirs).map(Number);
        if (!msg.r) { sess.days = dayList; self._syncSendIds(deviceId, nx, sess, S, 1); }
        self._syncApply(deviceId, nx, S, dayList, theirs);
      }
    }).catch(function(e) { console.warn('[SYNC] ' + nx + ': ' + (e && e.message)); });
  },
  // Huellas de los días distintos (lo más reciente primero; como mucho MAX_FPS por sincronía; por partes de IDS_PER_PKT)
  _syncSendIds(deviceId, nx, sess, S, r) {
    var self = this, g = _groupBy(S.items, _day), parts = [], cur = [], n = 0, total = 0;
    (sess.days || []).forEach(function(d) {
      var fps = (g[d] || []).map(function(x) { return x.fp; });
      if (total + fps.length > MAX_FPS && total > 0) return;
      total += fps.length;
      if (!fps.length) { cur.push([d, []]); return; }
      for (var i = 0; i < fps.length; i += IDS_PER_PKT) {
        var slice = fps.slice(i, i + IDS_PER_PKT);
        if (n + slice.length > IDS_PER_PKT && cur.length) { parts.push(cur); cur = []; n = 0; }
        cur.push([d, slice]); n += slice.length;
      }
    });
    if (cur.length || !parts.length) parts.push(cur);
    var p = Promise.resolve();
    parts.forEach(function(part, k) { p = p.then(function() { return self._syncSend(deviceId, nx, sess, 'i', r, { i: part, e: k === parts.length - 1 ? 1 : 0 }); }); });
    return p;
  },
  // 04-12 (diag. S23 3213 21:42: «pendientes 8, el más viejo 47 h» y 6 «guardados sin ✓✓» con el chat IGUAL en los dos): el ✓✓ de esos
  // textos se perdió (versión vieja, relé que no lo entregó…) y nadie lo volvía a dar: quedaban con una sola ✓ para siempre, el cuadre
  // marcaba ⚠ y el calendario los seguía contando. La sincronía (respuesta FIRMADA por el otro) DEMUESTRA que él los tiene: eso es el ✓✓.
  // Solo sube «sent» → «delivered» (nunca toca «read» ni lo que aún no salió) con el mismo aviso que una confirmación (ackStatus: vault,
  // pantalla y calendario de internet). No por _applyAck: descarta un «ack» ya visto en esta sesión, y aquí justo se perdió su efecto.
  _syncHasIt(nx, items) {
    var self = this, n = 0;
    (items || []).forEach(function(x) {
      var m = x && x.m;
      if (!m || m._own !== true || m.status !== 'sent') return;
      if (self.pendingAcks && self.pendingAcks.has(x.id)) return; // en vuelo: su propia confirmación lo cierra
      try { self._dispatchStatus(x.id, 'delivered'); n++; } catch (e) {}
    });
    if (n) console.log('[SYNC] ' + nx + ': ' + n + ' mío(s) sin ✓✓ que el otro SÍ tiene (lo comprobó la sincronía): pasan a ✓✓');
    return n;
  },
  // Con las huellas del otro: (1) reenvío lo MÍO que le falta; (2) apunto lo SUYO que me falta para colocarlo por su hora al llegar
  _syncApply(deviceId, nx, S, dayList, theirs) {
    var self = this, mineByDay = _groupBy(S.items, _day), bi = self.ble, send = [], want = 0, now0 = Date.now();
    dayList.forEach(function(d) {
      var have = {}; (theirs[d] || []).forEach(function(fp) { have[fp] = 1; });
      var mineFps = {};
      (mineByDay[d] || []).forEach(function(x) {
        mineFps[x.fp] = 1;
        if (have[x.fp]) { if (x.m && x.m._own === true) self._syncHasIt(nx, [x]); return; }
        if (!x.m || x.m._own !== true) return;
        // 02-12 (diag. dueño 16:24, «Nada mas me levantas falsos»): «ya guardado en un relé, espero ✓✓» es una CREENCIA; el otro acaba de
        // demostrar que no le llegó. Se olvida esa marca (si tiene > 1 min) y el envío en curso lo vuelve a publicar en su siguiente vuelta;
        // si ya no está en curso, lo manda esta sincronía. Antes los dos se cedían el trabajo y nadie lo mandaba.
        if (now0 - (Number(x.ts) || 0) > 60000) { try { if (self._netStored && self._netStored.delete(x.id)) console.log('[SYNC] ' + nx + ': ' + x.id + ' no le llegó aunque un relé lo guardó: se vuelve a publicar'); } catch (eN) {} }
        if (bi && typeof bi._isMsgInFlight === 'function' && bi._isMsgInFlight(x.id)) return;
        send.push(x);
      });
      (theirs[d] || []).forEach(function(fp) { if (!mineFps[fp]) { if (!(self._syncWantFps && self._syncWantFps.has(fp))) want++; self._syncWantFp(fp, d); } });
    });
    // 02-12 (diag. S23↔S24 3204 21:36–21:40: las dos apps abren el chat y la sincronía corre 3 veces en 3 s; por internet lo reenviado
    // aún no había llegado y cada vuelta lo mandaba OTRA vez y el cuadre contaba la pérdida otra vez, 12+9+7 por 13 reales; ráfaga
    // que ayuda a que un relé nos castigue): lo que la sincronía ya reenvió a este contacto hace < 2 min no se reenvía ni se cuenta
    var now = Date.now(), recent = self._syncResent || (self._syncResent = new Map());
    recent.forEach(function(r, k) { if (now - r.at > SYNC_RESEND_FORGET_MS) recent.delete(k); });
    send = send.filter(function(x) { var r = recent.get(nx + '|' + x.id); return !r || now - r.at >= r.wait; });
    send.sort(function(a, b) { return a.ts - b.ts; });
    send = send.slice(0, MAX_RESEND);
    send.forEach(function(x) { var k = nx + '|' + x.id, r = recent.get(k); recent.set(k, { at: now, wait: r ? Math.min(r.wait * 2, SYNC_RESEND_CAP_MS) : SYNC_RESEND_FIRST_MS }); });
    if (recent.size > 3000) recent.delete(recent.keys().next().value);
    // 02-12 (diag. S23 05:22, 3205): el otro DEMOSTRÓ que no lo tiene: el calendario de internet no lo frena por su ✓✓ de antes (SINCRO, net_cal.js)
    try { var net = bi && bi.net; if (send.length && net && typeof net.calSincro === 'function') net.calSincro(nx, send.map(function(x) { return x.id; }), now); } catch (eS) {}
    // 02-12 (dueño: avisos de «mensaje nuevo» que al abrir el chat no estaban): lo reenviado por la sincronía es viejo y va CALLADO
    // (q=1: el otro teléfono no avisa ni se despierta por él, ni con la app cerrada); se guarda en su fecha
    if (bi && send.length) { bi._quietOut = bi._quietOut || new Set(); send.forEach(function(x) { bi._quietOut.add(x.id); }); }
    console.log('[SYNC] ' + nx + ': ' + dayList.length + ' día(s) distintos; le reenvío ' + send.length + ' mío(s) que le faltan; me faltan ' + want + ' suyo(s)');
    // Diagnóstico de transporte (01-12, diag_cuadre.js): lo mío que tenía ✓✓ y el otro ya no tiene es una PÉRDIDA comprobada
    try {
      // 02-12 (dueño, diag. vivo↔S24↔tablet 3205): una pérdida RECIENTE (< 48 h) es alarma (síntoma y diagnóstico); lo de hace días
      // viene de versiones anteriores: se recupera igual, callado, y solo se cuenta aparte (sin diagnóstico automático)
      var lostAll = send.filter(function(x) { return x.m && (x.m.status === 'delivered' || x.m.status === 'read'); });
      var lostIds = lostAll.filter(function(x) { return now - (Number(x.ts) || 0) < LOST_RECENT_MS; }).map(function(x) { return x.id; });
      var lostOld = lostAll.length - lostIds.length;
      var dv = String(deviceId || ''), via = /^net:/.test(dv) ? 'internet' : /^lan:/.test(dv) ? 'wifi' : /^wd:/.test(dv) ? 'wifi-direct' : dv ? 'bluetooth' : '?';
      if (typeof window !== 'undefined' && typeof window.NEXO_cuadreSync === 'function') window.NEXO_cuadreSync(nx, lostIds.length, want, via, lostIds, lostOld);
    } catch (eC) {}
    var i = 0;
    var next = function() {
      if (i >= send.length) return;
      var m = send[i++].m, txt = m.content || m.text || '';
      if (!txt) return next();
      var p = txt.length <= 150 ? self.sendWithRetry(deviceId, txt, m.msgId, m.seq, { to: nx }) : self.sendChunkedMessage(deviceId, txt, { to: nx }, m.msgId, m.seq);
      p.then(next, next);
    };
    next();
  },
  // Lo que me falta solo se conoce por su huella: al llegar un mensaje con esa huella, su hora es la de su id (la del autor)
  _syncWantFp(fp, day) { this._syncWantFps = this._syncWantFps || new Map(); this._syncWantFps.set(fp, day); if (this._syncWantFps.size > 3000) this._syncWantFps.delete(this._syncWantFps.keys().next().value); },
  // Lo que la sincronía pidió se deja pasar UNA vez aunque este teléfono recuerde haberlo recibido (en esta sesión): si lo pidió es
  // porque NO está guardado (se perdió con la app abierta). Sin esto el receptor lo confirmaba como repetido y no lo guardaba.
  syncBypassDedup(msgId) {
    if (!msgId || !this.syncPlaceIncoming(msgId)) return false;
    this._syncBypassed = this._syncBypassed || new Set();
    if (this._syncBypassed.has(msgId)) return false;
    this._syncBypassed.add(msgId); if (this._syncBypassed.size > 500) this._syncBypassed.delete(this._syncBypassed.values().next().value);
    this.completedMessages.delete(msgId);
    if (this.ble && this.ble._receivedMessageIds) this.ble._receivedMessageIds.delete(msgId);
    console.log('[SYNC] ' + msgId + ': lo pedí porque me faltaba; entra aunque ya lo hubiera recibido antes');
    return true;
  },
  syncPlaceIncoming(msgId) {
    var w = this._syncWantFps, ts = _idTs(msgId);
    if (!w || !ts) return 0;
    var fp = syncFp(msgId), d = w.get(fp);
    return (d != null && _day(ts) === d) ? ts : 0; // (no se borra: lo piden la pantalla y el almacén; el mapa tiene tope)
  },
};
