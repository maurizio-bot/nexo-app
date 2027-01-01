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
// S2 y S3 (dueño 02-12: «sincronía igual para todo», 07-12): el MISMO comparador para los ARCHIVOS 1 a 1 y para los chats de GRUPO.
//   · Versión: el «ss» dice x:2 («sé comparar archivos y grupos») y quien contesta, si también sabe, lo repite FIRMADO en el «sr». Solo
//     con x:2 en los dos los adjuntos entran en el resumen 1 a 1 (con una build anterior se compara como antes: si no, los resúmenes
//     nunca coincidirían y cada vuelta pediría todo).
//   · S2: lo mío que al otro le falta y es un adjunto se reenvía por el envío normal de archivos (bleInterface.sendFile: Bluetooth,
//     Wi-Fi, Wi-Fi Direct, internet, buzón de archivos o puente, el que haya), con el mismo id y callado; un «archivo grande», una
//     ubicación o lo que viaja como texto va como texto. Lo de «ver una vez» no se vuelve a mandar.
//   · S3: con x:2, quien pidió manda en un «sd» de etapa g la lista de grupos que tienen en común (desde cuándo está él); el otro
//     contesta con su resumen de cada uno desde el MAYOR de los dos «desde» (lo de antes de que entrara el último no se compara: el
//     grupo puede tener cerrado el historial para los nuevos). Los grupos distintos siguen meses → días → huellas como el 1 a 1, con
//     c = el grupo en cada «sd» (firmado). Solo se compara lo que escribió cada uno de los dos y cada lado manda lo SUYO que el otro
//     no tiene (seguridad: sin firma por mensaje, nadie puede pasar mensajes con el nombre de otro) en una acción oculta «gsy» por el
//     chat 1 a 1 (group_sync.js); se guarda con el id que tendría, su autor y la hora del id. Lo de un tercero, al sincronizar con él.
//     Grupos iguales → no se vuelven a comparar con él en GRP_EQ_MS; distintos o no, no más de una vez por GRP_GAP_MS.
// Lo mío que perdí yo en 1 a 1 (el otro lo tiene como recibido): sync_mios.js (F-24). Fuera (siguen en el plan): adjuntos de grupo de más de GSY_ATT_MAX.
import { hayAvisos, esAvisoGrupo, avisoDecide, avisoManda, avisoApunta, avisoServido } from './ble_aviso_otra.js'; // F-208
import { apuntaTexto } from '../net/gw_texto.js';
import { rxClave } from '../core/id_autor.js';
import { _normId, PROTOCOL_VERSION, _ctEq } from './ble_ack_shared.js';
import { e2eAckTag } from '../vault/e2e_crypto.js';
import { vaultSyncTombs } from '../vault/vault_manager.js';
import { _netId } from './ble_helpers.js'; import { puedeSalir } from './bloqueo.js'; import { sinBajar } from './leidos_repite.js';
import { groupSyncSend, groupSyncMio, groupSyncSince, groupSyncShared, groupItems } from './group_sync.js';
import { explicaDif, textoDif } from './sync_dif.js'; // F-80: qué difiere y por qué, en el diagnóstico
import { syncFp } from '../core/sync_fp.js';
import { miosAnota, miosPide, miosDa } from './sync_mios.js'; // F-24: lo mío que perdí yo
import { syncApertura, CUPO, archivoAMedias, eligeCupo } from './sync_apertura.js'; // F-80b
import { vencido, sinAcuseVencido, VENCE_MS } from '../core/late_ts.js'; // F-21, F-80b (regla 6): lo que ya pasó su plazo no se reofrece solo

export var SYNC_ID_RE = /^msg_?(\d{13})/;
var DAY = 86400000, SESSION_MS = 120000, SYNC_BUSY_MS = 20000, IDS_PER_PKT = 150, MAX_FPS = 1500, MAX_RESEND = 100, CAP_NEAR = 1900;
// 02-12 (dueño: «¿6 h? Está mal»; la sincronía corre al volver la app y cada 15 s con el chat abierto): si el otro SIGUE sin un mensaje,
// se le vuelve a mandar en 1 min, luego 2, 4, 8… hasta 30 min (antes: una vez y nada en 6 h; diag. dueño 16:24–16:30, «me faltan 1
// suyo» siete veces y nadie se lo mandaba). La espera que crece evita la ráfaga del diag. S23↔S24 3204 (21:36: los mismos 12 textos en
// cada vuelta, que el otro recibía sin guardar; eso lo cierra de raíz guardar antes de pintar, render.js/chatpinta.js).
var SYNC_RESEND_FIRST_MS = 60000, SYNC_RESEND_CAP_MS = 30 * 60000, SYNC_RESEND_FORGET_MS = 6 * 3600000;
// S-11 (dueño 21-12, «al entrar a un chat me llegan de golpe todos los mensajes»): esa espera vivía solo en memoria; al reiniciar la app
// (o al matarla el sistema) todo lo reenviado volvía a salir en la primera vuelta. Se guarda en el teléfono (solo «contacto|id», cuándo y
// la espera; nada del contenido), con el mismo tope de 3000 y de edad SYNC_RESEND_FORGET_MS.
var SYNC_RESENT_KEY = 'nexo_sync_resent', SYNC_RESENT_MAX = 3000;
// Deslizar = «hasta igual» (dueño 11-12, docs/parches/deslizar_sincronia_11-12.md P1+P6): quien desliza, o recibe un «ss» con p:1 de quien
// deslizó, durante SYNC_PULL_MS (H2) no espera la espera creciente de más de 2 min (lo de hace < 2 min sigue sin reenviarse: sin ráfaga
// a los relés) y (H3) si su vuelta se cortó en MAX_RESEND, encadena otra comparación, hasta SYNC_PULL_ROUNDS vueltas.
var SYNC_PULL_MS = 3 * 60000, SYNC_PULL_MIN_MS = 2 * 60000;
var REOF_MIN_MS = 2 * 60000, REOF_ENLACE_MS = 20000, REOF_MAX_MS = VENCE_MS, REOF_OCULTO_MS = 7 * DAY; // _syncReofrecer (13-12, relé → enlace directo)
// F-21 (dueño 22-12): al ✓✓ de uno más nuevo. Lo de hace menos de REOF_ACUSE_MIN_MS puede tener su ✓✓ en camino (sin ráfaga); los ✓✓ de
// una tanda se juntan REOF_ACUSE_WAIT_MS en UN disparo y entre disparo y disparo al mismo contacto pasan al menos REOF_ACUSE_GAP_MS.
var REOF_ACUSE_MIN_MS = 10000, REOF_ACUSE_WAIT_MS = 1500, REOF_ACUSE_GAP_MS = 5000, REOF_ACUSE_PASO_MS = 250, REOF_ACUSE_ATT = 5, GM_RE = /^gm(\d{13})[0-9a-z]*_[0-9a-z]{8}$/; // PASO: entre uno y otro por los relés
var LOST_RECENT_MS = 48 * 3600000; // pérdida «reciente» = alarma; más vieja = se recupera callada (diag_cuadre.js)
var OWN_OK = { sent: 1, delivered: 1, read: 1 };
export var SYNC_PTR_FRESH_MS = 10 * 60000; // diag. nx1e50c95d: un puntero en su buzón más viejo que esto no frena el reenvío directo
export var SYNC_X = 2; // S2/S3 (07-12): versión de lo que se compara (ver cabecera)
var ATT_RESEND_MAX = 10, GRP_MAX = 20, GRP_GAP_MS = 60000, GRP_EQ_MS = 5 * 60000, GID_RE = /^gr[0-9a-z]{8}$/;
var FILE_TYPES = { image: 1, video: 1, file: 1, audio: 1 };

export { syncFp };
function _idTs(id) { var m = SYNC_ID_RE.exec(String(id || '')); return m ? Number(m[1]) : 0; }
function _isAtt(m) {
  if (m.attachmentType || m.attachmentRef || m.attachmentPayload) return true;
  var c = m.content;
  if (typeof c === 'string' && c.charAt(0) === '{' && c.indexOf('"attachment"') >= 0) { try { var o = JSON.parse(c); return !!(o && o.type === 'attachment'); } catch (e) {} }
  return false;
}
// Adjunto que ya no se puede volver a mandar (_syncSendAtt lo rechaza siempre)
function _attNoSale(m) { return !!(m.attachmentMeta && m.attachmentMeta.once) || m.attMissing === true || !!m.onceSeen || !!m.attQuitado; }
// Lo que pesa (F-21): un adjunto, o la copia de un mensaje de grupo que lo lleva dentro
// F-190 (diagnóstico 25-12): una acción oculta (reaccionar, eliminar para todos, editar…) en ✓ sin ✓✓. Un relé la aceptó y no la entregó: no es
// «pendiente», la comparación del chat no mira lo oculto y F-21 la saltaba, así que no salía nunca más y el otro seguía viendo lo borrado.
// No entran las copias de grupo (gm…, tienen su regla) ni las copias viejas de estados. Prueba reofreceoculta.js
function _esAccion(m, cid) {
  if (!m || m.hidden !== true || GM_RE.test(String(m.msgId || m.messageId || '')) || String(m.content || '').indexOf('"type":"nexo_act"') < 0) return false;
  return !(typeof window !== 'undefined' && typeof window.NEXO_staleStatusCopy === 'function' && window.NEXO_staleStatusCopy(m, cid || ''));
}
function _pesa(m) { return _isAtt(m) || (m.hidden === true && String(m.content || '').length > 16384); }
// Lo que entra en la comparación (las mismas reglas en los dos teléfonos)
// x (S2, 07-12): con x ≥ 2 los adjuntos también entran
export function syncItems(msgs, tombs, x) {
  var out = [], seen = {};
  (msgs || []).forEach(function(m) {
    var id = m && (m.msgId || m.messageId), ts = _idTs(id);
    if (!ts || seen[id] || m.hidden || (!(x >= 2) && _isAtt(m))) return;
    if (m._own === true && (!OWN_OK[m.status] || sinAcuseVencido(m))) return; // lo mío aún sin salir: lo manda la vuelta de pendientes; con ✓ y sin ✓✓ en 3 días, nadie (F-80b, regla 6)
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

function _resentLoad() {
  var m = new Map(), now = Date.now();
  try {
    var a = JSON.parse(window.localStorage.getItem(SYNC_RESENT_KEY) || '[]');
    (Array.isArray(a) ? a : []).slice(-SYNC_RESENT_MAX).forEach(function(x) {
      if (Array.isArray(x) && typeof x[0] === 'string' && x[1] > 0 && x[1] <= now + 60000 && now - x[1] <= SYNC_RESEND_FORGET_MS) m.set(x[0], { at: Number(x[1]), wait: Math.min(Math.max(Number(x[2]) || SYNC_RESEND_FIRST_MS, SYNC_RESEND_FIRST_MS), SYNC_RESEND_CAP_MS) });
    });
  } catch (e) {}
  return m;
}
// S-11: cada lote de huellas «i» dice su número de parte (k) y cuántas son (t). Por internet los relés entregan en cualquier orden: la
// última parte (e:1) llegaba antes que las otras y se comparaba con la lista a medias (diag. dueño: «el chat difiere» y 100 reenviados
// que el otro ya tenía, «guardo un texto viejo …: ya estaba», en cada apertura y cada 15 s). Con una build sin k/t, como antes (e:1).
function _partsDone(st, b) {
  var t = Number(b.t) || 0, k = Number(b.k);
  if (!(t > 0) || !(k >= 0) || k >= t) return { ok: !!b.e, dup: false };
  st.inK = st.inK || {};
  if (st.inK[k]) return { ok: false, dup: true };
  st.inK[k] = 1;
  return { ok: Object.keys(st.inK).length >= t, dup: false };
}
// S-11: un día solo se compara si llegaron TODAS sus huellas (las cuenta el resumen por días del paso «d», firmado); si no, ese día
// espera a la próxima vuelta en vez de reenviar lo que el otro sí tiene (una parte perdida por el camino)
function _daysWhole(dayList, theirs, dsum) {
  if (!dsum) return dayList;
  return dayList.filter(function(d) { var n = dsum[d]; return n == null || (theirs[d] || []).length === n; });
}
// F-80b (regla 3): ¿lo tengo y lo puedo mandar? Mío, con contenido; un archivo, solo a medias y de las últimas 24 h
function _puede(x, ack, nx) {
  var m = x && x.m;
  if (!m || m._own !== true || m.deleted) return false;
  if (_isAtt(m)) return !_attNoSale(m) && archivoAMedias(m, x.ts, Date.now(), sinBajar(ack, x.id, nx));
  return !!(m.content || m.text);
}
export const ackSync = Object.assign({
  _syncResentMap() { if (!this._syncResent) this._syncResent = _resentLoad(); return this._syncResent; },
  _syncResentSave() {
    var m = this._syncResent, out = [];
    if (!m) return;
    m.forEach(function(r, k) { out.push([k, r.at, r.wait]); });
    try { window.localStorage.setItem(SYNC_RESENT_KEY, JSON.stringify(out.slice(-SYNC_RESENT_MAX))); } catch (e) {}
  },
  // Resumen del chat con `peer` desde `floor` (0 = todo lo guardado)
  // oPeer (opcional): lo más viejo del otro si está cerca del tope → el suelo común se calcula aquí
  // x: versión (S2: con x ≥ 2 entran los adjuntos)
  // ex (F-80b): huellas que nadie puede cubrir, acordadas por los dos: fuera de la comparación
  _syncSummary(peer, floor, oPeer, x, ex) {
    var self = this, nx = _normId(peer);
    return Promise.all([window.vaultLoadMessages ? window.vaultLoadMessages(nx) : Promise.resolve([]), vaultSyncTombs(nx).catch(function() { return []; })])
      .then(function(r) {
        self.apViejos(nx, r[0]);
        var all = syncItems(r[0], r[1], x), own = _floorOf(all, r[0]);
        if (!(r[0] && r[0]._nxPend)) miosAnota(nx, all, _isAtt); // F-24: la huella de lo que escribí, aparte
        if (oPeer != null) floor = self._syncFloor(oPeer, own);
        var items = floor ? all.filter(function(x) { return x.ts >= floor; }) : all;
        var sc = self.sinCubrir(nx, all, function(x) { return _puede(x, self, nx); });
        if (ex) items = items.filter(function(x) { return !ex[x.fp]; });
        return { items: items, own: own, floor: floor || 0, z: _sum(items), raw: r[0], sc: sc };
      });
  },
  // Suelo común: si alguno de los dos está cerca del tope, se compara desde lo más viejo que guardan LOS DOS (+1 día de margen)
  _syncFloor(o1, o2) { var f = Math.max(Number(o1) || 0, Number(o2) || 0); return f ? f + DAY : 0; },
  _syncCanSign(peer) { var c = this._contactOf(null, _normId(peer)); return !!(c && !c.miembro && c.proto === 2 && c.publicKey) ? c : null; },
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
    // 07-12 (CI 3244, sincro S1 con la radio lenta): una comparación que ya terminó IGUAL (sin días distintos, sin nada que reenviar)
    // seguía «en marcha» 20 s y tiraba la siguiente; si en ese rato el chat cambió (se perdió un texto), nadie volvía a comparar hasta
    // la vuelta del calendario. Terminada sin reenvíos no estorba; y la pedida que choca con una de verdad en marcha se repite al acabar.
    var left = 0;
    map.forEach(function(v, k) { if (k.indexOf(nx + '|') === 0 && v.role === 'A' && !v.done && Date.now() - v.at < SYNC_BUSY_MS) { busy = true; left = Math.max(left, SYNC_BUSY_MS - (Date.now() - v.at)); } });
    if (busy) { if (self._syncPulling(nx)) self._syncLater(deviceId, nx, left); return; } // F-80b: solo se repite la pedida a mano; // ya hay una comparación en marcha con él (se pide la sincronía varias veces al conectar)
    var x = Number(srMsg.x) >= SYNC_X ? SYNC_X : 0; // S2/S3: los dos saben (va firmado en el «sr»)
    var sc0 = srMsg.u ? self.sinCubrir(nx, null, function(x) { return _puede(x, self, nx); }) : null, ex = sc0 && sc0.h === srMsg.u ? sc0.set : null;
    if (srMsg.u && !ex) { self._syncLater(deviceId, nx, 0); return; } // la lista cambió entre el pedido y la respuesta: el total no se puede comparar
    self._syncSummary(nx, 0, srMsg.o, x, ex).then(function(S) {
      floor = S.floor;
      var sess = { n: n, role: 'A', dev: deviceId, floor: floor, at: Date.now(), months: null, inBuf: {}, x: x, sc: {}, ex: ex, sc0: ex ? sc0 : null };
      // S3: los grupos en común se comparan aparte (aunque el 1 a 1 esté igual)
      if (x >= SYNC_X) self._syncGroupsStart(deviceId, nx, sess);
      if (S.z === srMsg.z) { self._apFin(nx); console.log('[SYNC] ' + nx + ': chat igual en los dos (' + S.items.length + (ex ? ', sin contar ' + sc0.l.length + ' que ninguno puede mandar' : '') + ')'); // i18n-ok: registro
        self._syncHasIt(nx, S.items, deviceId); if (!ex) self._syncDifNota(nx, null); self._syncPullDone(nx, true); return; }
      self._syncSess().set(nx + '|' + n, sess);
      console.log('[SYNC] ' + nx + ': el chat difiere (yo ' + S.z + ', el otro ' + srMsg.z + '): comparo por meses'); self._apMedias(nx);
      // 03-12 (diag. S23↔S24 3208 22:29, syncsuelo.mjs): mi suelo va en el primer «sd». B fijó el suyo con lo más viejo que dije en
      // el «ss»; si entre tanto guardé mensajes nuevos y el tope sacó mis más viejos, el mío es más alto y B contaría textos que yo
      // ya no comparo («me faltan 9» que ya tenía, «le reenvío 6» que ya tenía, en cada vuelta): B usa el mayor de los dos
      self._syncSend(deviceId, nx, sess, 'm', 0, { m: _sums(S.items, _month), f: floor || 0 });
    }).catch(function() {});
  },
  // Deslizar (o un «ss» con p:1 del otro): abre la ventana «hasta igual» con este contacto
  syncPull(nx, from) {
    nx = _normId(nx);
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    var p = this._syncPullSt || (this._syncPullSt = {});
    p[nx] = { at: Date.now(), rounds: 0, sent: 0 };
    console.log('[SYNC] ' + nx + ': deslizar' + (from ? ' (lo pidió el otro)' : '') + ': hasta igual'); // i18n-ok: registro
  },
  _syncPulling(nx) { var p = this._syncPullSt && this._syncPullSt[_normId(nx)]; return p && Date.now() - p.at < SYNC_PULL_MS ? p : null; },
  // P6: resultado del deslizar en el diagnóstico (vueltas, reenviados, igual)
  _syncPullDone(nx, eq) {
    var p = this._syncPulling(nx);
    if (!p) return;
    console.log('[SYNC] ' + _normId(nx) + ': deslizar terminado: ' + (eq ? 'chat igual' : 'sigue distinto') + ' tras ' + (p.rounds + 1) + ' vuelta(s); le reenvié ' + p.sent); // i18n-ok: registro
    delete this._syncPullSt[_normId(nx)];
  },
  // Una sola repetición por contacto, cuando acaba la comparación en marcha (si para entonces está igual, el «sr» lo dice y no hay más)
  _syncLater(deviceId, nx, left) {
    var self = this, t = self._syncLaterT || (self._syncLaterT = {});
    if (t[nx] || typeof self.sendSessionSync !== 'function') return;
    t[nx] = setTimeout(function() { delete t[nx]; try { self.sendSessionSync(deviceId, nx); } catch (e) {} }, Math.max(0, left) + 500);
  },
  // Lado que contestó (B): guarda la sesión de ese «ss» para aceptar sus «sd»
  _syncAnswered(deviceId, peer, n, floor, x, sc0) {
    if (!n) return;
    this._syncSess().set(_normId(peer) + '|' + n, { n: n, role: 'B', dev: deviceId, floor: floor, at: Date.now(), inBuf: {}, x: Number(x) >= SYNC_X ? SYNC_X : 0, sc: {}, ex: sc0 ? sc0.set : null, sc0: sc0 || null });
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
      if (i >= cands.length) {
        // S-16b (diag. 3588/3592): sin sesión viva (su «sr» llegó tarde al otro o me reinicié) esa vuelta se perdía: se ignora (sin
        // sesión no se puede comprobar) y se vuelve a pedir la sincronía desde aquí, como mucho una vez por minuto y contacto
        var t0 = Date.now(); self._ssRetryAt = self._ssRetryAt || new Map();
        var again = t0 - (self._ssRetryAt.get(nx) || 0) > 60000 && typeof self.sendSessionSync === 'function'; // (F-80b: también si ya se comparó en esta apertura: es terminar la que se cortó, prueba sdtarde.js)
        console.warn('[SYNC] «sd» de ' + nx + ' sin firma válida o fuera de tiempo: se ignora' + (again ? ' y se vuelve a pedir' : '')); // i18n-ok: registro
        if (again) { self._ssRetryAt.set(nx, t0); self.sendSessionSync(deviceId, nx); }
        return;
      }
      self._syncVerify(nx, cands[i], msg).then(function(ok) { if (ok) self._syncStep(deviceId, nx, cands[i], msg); else tryNext(i + 1); });
    };
    tryNext(0);
  },
  _syncStep(deviceId, nx, sess, msg) {
    var self = this, b = msg.b || {}, s = msg.s;
    sess.at = Date.now(); sess.dev = deviceId;
    if (s === 'q') return miosDa(nx, b, _isAtt).catch(function() {}); // F-24: me pide textos suyos que perdió
    if (s === 'g') return self._syncGroupsStep(deviceId, nx, sess, msg);
    // F-80b (regla 3): los dos llegaron a la MISMA lista de lo que nadie puede cubrir → se guarda (primero quien contestó, luego quien pidió)
    if (s === 'u') {
      if (!sess.prop || b.h !== sess.prop.h) return;
      self._scGuarda(nx, sess.prop.l);
      console.log('[SYNC] ' + nx + ': ' + sess.prop.l.length + ' mensaje(s) que ninguno de los dos puede mandar: ya no cuentan como diferencia'); // i18n-ok: registro
      if (!msg.r) return self._syncSend(deviceId, nx, sess, 'u', 1, { h: sess.prop.h });
      return;
    }
    // S3: c = el grupo de este «sd» (solo uno que ya pasó por la etapa g de esta sesión); sin c, el chat 1 a 1
    var c = b.c ? String(b.c) : '', st = sess;
    if (c) { st = sess.sc && sess.sc[c]; if (!GID_RE.test(c) || !st) return; st.inBuf = st.inBuf || {}; }
    var wrap = function(o) { if (c) o.c = c; return o; };
    if (!c && s === 'm' && !msg.r && Number(b.f) > (sess.floor || 0)) sess.floor = Number(b.f); // 03-12: el suelo común = el mayor
    (c ? self._syncGroupSummary(nx, c, st.since) : self._syncSummary(nx, sess.floor, undefined, sess.x, sess.ex)).then(function(S) {
      if (s === 'm' && !msg.r) return self._syncSend(deviceId, nx, sess, 'm', 1, wrap({ m: _sums(S.items, _month) }));
      if (s === 'm' && msg.r) {
        var months = _diffKeys(_sums(S.items, _month), b.m).slice(0, 6);
        // 03-12: desde el suelo común los meses coinciden = el chat es igual (el total del «sr» se contó con el suelo de B)
        if (!months.length) { if (!c) { sess.done = true; self._apFin(nx); if (!sess.ex) self._syncDifNota(nx, null); self._syncPullDone(nx, true); } console.log('[SYNC] ' + nx + ': ' + (c ? 'grupo ' + c : 'chat') + ' igual desde el suelo común (' + S.items.length + ')'); return; }
        return self._syncSend(deviceId, nx, sess, 'd', 0, wrap({ q: months, d: _sums(S.items, _day).filter(function(x) { return months.indexOf(_month(x[0] * DAY)) >= 0; }) }));
      }
      if (s === 'd') {
        var q = (b.q || []).map(Number);
        // S-11: cuántas huellas tiene el otro en cada día (para no comparar un día a medias en el paso «i»)
        st.dsum = {}; (Array.isArray(b.d) ? b.d : []).forEach(function(x) { var n = Array.isArray(x) ? parseInt(String(x[1]), 10) : NaN; if (n >= 0) st.dsum[Number(x[0])] = n; });
        var mine = _sums(S.items, _day).filter(function(x) { return q.indexOf(_month(x[0] * DAY)) >= 0; });
        if (!msg.r) return self._syncSend(deviceId, nx, sess, 'd', 1, wrap({ q: q, d: mine }));
        var days = _diffKeys(mine, b.d);
        if (!days.length) { if (!c) { sess.done = true; self._apFin(nx); } return; }
        st.days = days;
        // F-80b (regla 4): cuánto texto puedo recuperar todavía en esta apertura; el otro no me manda más que eso
        return self._cupoToma(st, nx).then(function(q) { return self._syncSendIds(deviceId, nx, sess, S, 0, st, c, { mx: q }); });
      }
      if (s === 'i') {
        // por partes: se juntan hasta tenerlas todas (k/t; sin ellos, hasta la última e:1)
        var pd = _partsDone(st, b);
        if (pd.dup) return;
        (b.i || []).forEach(function(x) { var k = Number(x[0]); st.inBuf[k] = (st.inBuf[k] || []).concat(x[1] || []); });
        if (typeof b.mx === 'number' && b.mx >= 0) st.mx = Math.min(CUPO, b.mx);
        if (typeof b.nb === 'number' && b.nb >= 0) { st.nb = Math.min(CUPO, b.nb); st.ns = Number(b.ns) || 0; }
        if (!pd.ok) return;
        var theirs = st.inBuf; st.inBuf = {}; st.inK = {};
        var dayList = Object.keys(theirs).map(Number), whole = _daysWhole(dayList, theirs, st.dsum);
        if (whole.length < dayList.length) console.log('[SYNC] ' + nx + ': ' + (dayList.length - whole.length) + ' día(s) con sus huellas a medias: se comparan en la próxima vuelta'); // i18n-ok: registro
        if (!msg.r) st.days = dayList;
        // F-80b: quien contesta dice cuánto manda (nb) y cuánto PODRÍA mandar (ns, 0 = nada suyo cubre la diferencia); quien pidió descuenta y usa lo que quede
        if (msg.r) self._cupoGasta(st, st.nb || 0);
        var cupo = msg.r ? (st.toma ? st.cupo : CUPO) : (st.mx == null ? CUPO : st.mx);
        var alSaber = function(nb, ns) {
          st.mio = ns;
          if (!msg.r) return self._syncSendIds(deviceId, nx, sess, S, 1, st, c, { nb: nb, ns: ns });
          self._cupoGasta(st, nb); if (st.suelta) st.suelta();
        };
        if (c) return self._syncApplyGroup(nx, c, S, whole, theirs, cupo, alSaber);
        self._syncApply(deviceId, nx, S, whole, theirs, cupo, alSaber);
        if (msg.r && whole.length === dayList.length) self._apFin(nx);
        return miosPide(self, deviceId, nx, sess, S, whole, theirs).then(function() {
          if (st.mio || sess.mios || whole.length < dayList.length) return;
          self._scPropon(sess, whole, theirs, S);
          if (msg.r && st.ns === 0) return self._syncSend(deviceId, nx, sess, 'u', 0, { h: sess.prop.h });
        });
      }
    }).catch(function(e) { console.warn('[SYNC] ' + nx + ': ' + (e && e.message)); });
  },
  // S3 — quien pidió: la lista de grupos en común (con desde cuándo estoy yo). Como mucho una vez por GRP_GAP_MS con cada contacto, y
  // si la última vez estaban todos iguales, una por GRP_EQ_MS.
  _syncGroupsStart(deviceId, nx, sess) {
    var self = this, now = Date.now(), at = self._syncGrpAt || (self._syncGrpAt = {}), last = at[nx];
    if (last && now - last.t < (last.eq ? GRP_EQ_MS : GRP_GAP_MS)) return;
    var shared = groupSyncShared(self.ble && self.ble.groups, nx).slice(0, GRP_MAX);
    if (!shared.length) return;
    at[nx] = { t: now, eq: false };
    self._syncSess().set(nx + '|' + sess.n, sess);
    self._syncSend(deviceId, nx, sess, 'g', 0, { g: shared.map(function(g) { return [g.id, groupSyncSince(g)]; }) });
  },
  // S3 — etapa g. B: contesta con su resumen de cada grupo desde el mayor «desde»; A: los que difieren siguen por meses (c = grupo)
  _syncGroupsStep(deviceId, nx, sess, msg) {
    var self = this, gs = self.ble && self.ble.groups, list = Array.isArray(msg.b.g) ? msg.b.g.slice(0, GRP_MAX) : [];
    var mine = {}; groupSyncShared(gs, nx).forEach(function(g) { mine[g.id] = g; });
    sess.sc = sess.sc || {};
    var p = Promise.resolve(), out = [], diff = [];
    list.forEach(function(e) {
      var gid = String((e && e[0]) || ''), g = mine[gid];
      if (!GID_RE.test(gid) || !g) return;
      if (g.wi && typeof gs._acepto === 'function') gs._acepto(g, nx); // F-228: solo nombra los grupos en los que ya entró: vale también con una versión anterior que no escribe
      var since = Math.max(Number(e[1]) || 0, groupSyncSince(g));
      p = p.then(function() { return self._syncGroupSummary(nx, gid, since); }).then(function(S) {
        sess.sc[gid] = { since: since, inBuf: {} };
        if (!msg.r) out.push([gid, since, S.z]);
        else if (S.z !== String(e[2] || '')) { diff.push(gid); self._syncSend(deviceId, nx, sess, 'm', 0, { m: _sums(S.items, _month), f: 0, c: gid }); }
      });
    });
    return p.then(function() {
      if (!msg.r) return self._syncSend(deviceId, nx, sess, 'g', 1, { g: out });
      var at = self._syncGrpAt || (self._syncGrpAt = {});
      at[nx] = { t: Date.now(), eq: !diff.length };
      console.log('[SYNC] ' + nx + ': ' + list.length + ' grupo(s) en común; ' + (diff.length ? 'distintos: ' + diff.join(', ') : 'todos iguales'));
    }).catch(function(e) { console.warn('[SYNC] ' + nx + ' (grupos): ' + (e && e.message)); });
  },
  // S3 — resumen de un grupo (desde `since`): las mismas huellas que el 1 a 1 sobre el id base del mensaje de grupo
  _syncGroupSummary(nx, gid, since) {
    return Promise.all([window.vaultLoadMessages ? window.vaultLoadMessages(gid) : Promise.resolve([]), vaultSyncTombs(gid).catch(function() { return []; })])
      .then(function(r) {
        var items = groupItems(r[0], r[1], since, nx).map(function(x) { x.fp = syncFp(x.id); return x; });
        return { items: items, z: _sum(items) };
      });
  },
  // Huellas de los días distintos (lo más reciente primero; como mucho MAX_FPS por sincronía; por partes de IDS_PER_PKT)
  _syncSendIds(deviceId, nx, sess, S, r, st, c, mas) {
    var self = this, g = _groupBy(S.items, _day), parts = [], cur = [], n = 0, total = 0;
    ((st || sess).days || []).forEach(function(d) {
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
    parts.forEach(function(part, k) { p = p.then(function() { var o = { i: part, e: k === parts.length - 1 ? 1 : 0, k: k, t: parts.length }; if (c) o.c = c; if (mas) Object.assign(o, mas); return self._syncSend(deviceId, nx, sess, 'i', r, o); }); });
    return p;
  },
  // 04-12 (diag. S23 3213 21:42: «pendientes 8, el más viejo 47 h» y 6 «guardados sin ✓✓» con el chat IGUAL en los dos): el ✓✓ de esos
  // textos se perdió (versión vieja, relé que no lo entregó…) y nadie lo volvía a dar: quedaban con una sola ✓ para siempre, el cuadre
  // marcaba ⚠ y el calendario los seguía contando. La sincronía (respuesta FIRMADA por el otro) DEMUESTRA que él los tiene: eso es el ✓✓.
  // Solo sube «sent» → «delivered» (nunca toca «read» ni lo que aún no salió) con el mismo aviso que una confirmación (ackStatus: vault,
  // pantalla y calendario de internet). No por _applyAck: descarta un «ack» ya visto en esta sesión, y aquí justo se perdió su efecto.
  // Un adjunto NO: su huella prueba el mensaje, no el archivo (S-29: el otro guardó el mensaje y murió antes de escribir la foto; con un ✓✓ falso ya
  // no se le mandaba nunca). Se le ofrece otra vez (_syncReofrecer «tiene», espera creciente): si lo tenía contesta su ✓✓, si no, lo recibe.
  _syncHasIt(nx, items, deviceId) {
    var self = this, n = 0, adj = {}, luego = {}, na = 0, falta = 0, k = _normId(nx), now = Date.now();
    (items || []).forEach(function(x) {
      var m = x && x.m;
      if (!m || m._own !== true || m.status !== 'sent') return;
      if (self.pendingAcks && self.pendingAcks.has(x.id)) return; // en vuelo: su propia confirmación lo cierra
      // (ya confirmado en esta sesión, o que no se puede volver a mandar —«ver una vez», su archivo ya no está aquí—: como un texto)
      if (_isAtt(m) && !_attNoSale(m) && !(self.isDone && self.isDone(x.id))) {
        // recién salido (o su aviso recién dejado en el buzón): su ✓✓ puede venir en camino; se vuelve a comparar en un momento
        var rec = typeof self._blobRecord === 'function' ? self._blobRecord(x.id) : null;
        var edad = Math.abs(now - Math.max(Number(x.ts) || 0, Number(rec && rec.at && rec.at[k]) || 0));
        if (edad < REOF_ACUSE_MIN_MS) { falta = Math.max(falta, REOF_ACUSE_MIN_MS - edad); luego[x.id] = 1; } else { adj[x.id] = 1; na++; }
        return;
      }
      try { self._dispatchStatus(x.id, 'delivered'); n++; } catch (e) {}
    });
    if (n) console.log('[SYNC] ' + nx + ': ' + n + ' mío(s) sin ✓✓ que el otro SÍ tiene (lo comprobó la sincronía): pasan a ✓✓');
    if (na && deviceId) self._syncReofrecer(deviceId, nx, 'tiene', 0, 0, adj);
    if (falta && deviceId) setTimeout(function() { self._syncReofrecer(deviceId, nx, 'tiene', 0, 0, luego); }, falta + 500); // F-80b: sin comparar otra vez
    return n;
  },
  // F-80: la última explicación de lo que difiere (null = iguales) va al cuadre del diagnóstico, que la guarda (sobrevive al reinicio)
  _syncDifNota(nx, lineas) { try { if (typeof window !== 'undefined' && typeof window.NEXO_cuadreDif === 'function') window.NEXO_cuadreDif(nx, lineas); } catch (e) {} },
  // F-80: lo MÍO que aquí quedó «fallido» o pendiente (sin envío en marcha) y el otro DEMUESTRA tener (sus huellas, firmadas): es ✓✓. Antes no
  // entraba en mi resumen (OWN_OK) y el chat difería para siempre, con el mensaje en rojo aunque había llegado.
  // Solo textos: de una foto o un archivo su huella no prueba que tenga el contenido (guardó el mensaje y murió antes de escribir el archivo:
  // acusedisco.js «sinadjunto», rojo de rev/dd2c449); esos siguen su envío.
  _syncYaLoTiene(nx, S, dayList, theirs) {
    var self = this, suyas = {}, n = 0;
    dayList.forEach(function(d) { (theirs[d] || []).forEach(function(fp) { suyas[fp] = 1; }); });
    (S.raw || []).forEach(function(m) {
      var id = m && (m.msgId || m.messageId);
      if (!id || m._own !== true || m.hidden || _isAtt(m) || (OWN_OK[m.status] && !sinAcuseVencido(m)) || !suyas[syncFp(id)] || (self.pendingAcks && self.pendingAcks.has(id))) return;
      try { self._dispatchStatus(id, 'delivered'); n++; } catch (e) {}
    });
    if (n) console.log('[SYNC] ' + nx + ': ' + n + ' mío(s) sin salir que el otro SÍ tiene (lo comprobó la sincronía): pasan a ✓✓'); // i18n-ok: registro
  },
  // Con las huellas del otro: (1) reenvío lo MÍO que le falta; (2) apunto lo SUYO que me falta para colocarlo por su hora al llegar
  // cupo (F-80b): bytes de texto que se pueden recuperar; alSaber(nb, ns): lo que sale y lo que se podría mandar, antes de mandarlo
  _syncApply(deviceId, nx, S, dayList, theirs, cupo, alSaber) {
    var self = this, mineByDay = _groupBy(S.items, _day), bi = self.ble, send = [], tiene = [], want = 0, puedo = 0, now0 = Date.now();
    // S-19: lo MÍO aún sin ✓✓ (en vuelo) que el otro ya tiene no es «suyo que me falta» (el ✓✓ ahora espera a su disco)
    var flyFps = {}, faltan = 0, faltanFps = []; try { if (self.pendingAcks) self.pendingAcks.forEach(function(v, id) { flyFps[syncFp(id)] = 1; }); } catch (eF) {}
    // F-80: ni lo mío guardado aquí que no entra en la comparación (fallido, pendiente) ni lo oculto: no es «suyo que me falta»
    if (dayList.length) (S.raw || []).forEach(function(m) { var id = m && (m.msgId || m.messageId); if (id && ((m._own === true && (!OWN_OK[m.status] || sinAcuseVencido(m))) || m.hidden)) flyFps[syncFp(id)] = 1; });
    dayList.forEach(function(d) {
      var have = {}; (theirs[d] || []).forEach(function(fp) { have[fp] = 1; });
      var mineFps = {};
      (mineByDay[d] || []).forEach(function(x) {
        mineFps[x.fp] = 1;
        if (have[x.fp]) { if (x.m && x.m._own === true) tiene.push(x); return; }
        if (!_puede(x, self, nx) || !puedeSalir(nx, x.id)) return; // F-80b (reglas 3 y 5); F-90
        puedo++;
        // 02-12 (diag. dueño 16:24, «Nada mas me levantas falsos»): «ya guardado en un relé, espero ✓✓» es una CREENCIA; el otro acaba de
        // demostrar que no le llegó. Se olvida esa marca (si tiene > 1 min) y el envío en curso lo vuelve a publicar en su siguiente vuelta;
        // si ya no está en curso, lo manda esta sincronía. Antes los dos se cedían el trabajo y nadie lo mandaba.
        if (now0 - (Number(x.ts) || 0) > 60000) { try { if (self._netStored && self._netStored.delete(x.id)) console.log('[SYNC] ' + nx + ': ' + x.id + ' no le llegó aunque un relé lo guardó: se vuelve a publicar'); } catch (eN) {} }
        if (bi && typeof bi._isMsgInFlight === 'function' && bi._isMsgInFlight(x.id)) return;
        send.push(x);
      });
      (theirs[d] || []).forEach(function(fp) { if (!mineFps[fp] && !flyFps[fp]) { faltan++; faltanFps.push(fp); if (!(self._syncWantFps && self._syncWantFps.has(fp))) want++; self._syncWantFp(fp, d); } });
    });
    self._syncHasIt(nx, tiene, deviceId);
    // S-13 (3058): en llamada, el reenvío por Bluetooth espera a colgar (la radio es de la llamada); al colgar, _afterCallRadio avisa y la sincronía vuelve
    if (send.length && !/^(lan|net)/i.test(String(deviceId)) && bi && typeof bi._callRadioHold === 'function' && bi._callRadioHold(nx, 'el reenvío de la sincronía')) {
      send = []; bi._callHeldSync = bi._callHeldSync || new Map(); bi._callHeldSync.set(nx, function(dev) { self._syncLater(dev || deviceId, nx, 0); }); // al colgar: otra comparación
    }
    // 02-12 (diag. S23↔S24 3204 21:36–21:40: las dos apps abren el chat y la sincronía corre 3 veces en 3 s; por internet lo reenviado
    // aún no había llegado y cada vuelta lo mandaba OTRA vez y el cuadre contaba la pérdida otra vez, 12+9+7 por 13 reales; ráfaga
    // que ayuda a que un relé nos castigue): lo que la sincronía ya reenvió a este contacto hace < 2 min no se reenvía ni se cuenta
    var now = Date.now(), recent = self._syncResentMap();
    recent.forEach(function(r, k) { if (now - r.at > SYNC_RESEND_FORGET_MS) recent.delete(k); });
    var pull = self._syncPulling(nx), enEspera = {}; send.forEach(function(x) { if (recent.has(nx + '|' + x.id)) enEspera[x.id] = 1; });
    send = send.filter(function(x) { var r = recent.get(nx + '|' + x.id); return !r || now - r.at >= (pull ? Math.min(r.wait, SYNC_PULL_MIN_MS) : r.wait); });
    // F-80b (regla 4): lo más reciente primero, hasta el cupo de texto (antes, hasta 100 mensajes por vuelta, lo más viejo primero)
    var el = eligeCupo(send, cupo == null ? CUPO : cupo, _isAtt);
    if (el.send.length < send.length) console.log('[SYNC] ' + nx + ': ' + (send.length - el.send.length) + ' texto(s) pasan del cupo de esta apertura: con «actualizar» o al volver a abrir'); // i18n-ok: registro
    send = el.send;
    if (alSaber) alSaber(el.nb, puedo);
    send.forEach(function(x) { var k = nx + '|' + x.id, r = recent.get(k); x.antes = r || null; recent.set(k, { at: now, wait: r ? Math.min(r.wait * 2, SYNC_RESEND_CAP_MS) : SYNC_RESEND_FIRST_MS }); });
    if (pull) pull.sent += send.length;
    while (recent.size > SYNC_RESENT_MAX) recent.delete(recent.keys().next().value);
    if (send.length) self._syncResentSave();
    // 02-12 (diag. S23 05:22, 3205): el otro DEMOSTRÓ que no lo tiene: el calendario de internet no lo frena por su ✓✓ de antes (SINCRO, net_cal.js)
    try { var net = bi && bi.net; if (send.length && net && typeof net.calSincro === 'function') net.calSincro(nx, send.map(function(x) { return x.id; }), now); } catch (eS) {}
    // 02-12 (dueño: avisos de «mensaje nuevo» que al abrir el chat no estaban): lo reenviado por la sincronía es viejo y va CALLADO
    // (q=1: el otro teléfono no avisa ni se despierta por él, ni con la app cerrada); se guarda en su fecha
    if (bi && send.length) { bi._quietOut = bi._quietOut || new Set(); bi._syncOut = bi._syncOut || new Set(); send.forEach(function(x) { bi._quietOut.add(x.id); bi._syncOut.add(x.id); if (x.m && x.m.hidden !== true) apuntaTexto(bi, x.id); }); }
    console.log('[SYNC] ' + nx + ': ' + dayList.length + ' día(s) distintos; le reenvío ' + send.length + ' mío(s) que le faltan; me faltan ' + faltan + ' suyo(s)' + (faltan > want ? ' (' + want + ' nuevos)' : '')); // F-80: antes solo decía los nuevos («me faltan 0» con 34 sin tener)
    self._syncDifApunta(nx, S, dayList, mineByDay, theirs, send, enEspera);
    self._syncYaLoTiene(nx, S, dayList, theirs);
    // Diagnóstico de transporte (01-12, diag_cuadre.js): lo mío que tenía ✓✓ y el otro ya no tiene es una PÉRDIDA comprobada
    try {
      // 02-12 (dueño, diag. vivo↔S24↔tablet 3205): una pérdida RECIENTE (< 48 h) es alarma (síntoma y diagnóstico); lo de hace días
      // viene de versiones anteriores: se recupera igual, callado, y solo se cuenta aparte (sin diagnóstico automático)
      var lostAll = send.filter(function(x) { return x.m && (x.m.status === 'delivered' || x.m.status === 'read') && !sinBajar(self, x.id, nx); }); // F-282: sin bajar no es una pérdida
      var lostIds = lostAll.filter(function(x) { return now - (Number(x.ts) || 0) < LOST_RECENT_MS; }).map(function(x) { return x.id; });
      var lostOld = lostAll.length - lostIds.length;
      var dv = String(deviceId || ''), via = /^net:/.test(dv) ? 'internet' : /^lan:/.test(dv) ? 'wifi' : /^wd:/.test(dv) ? 'wifi-direct' : dv ? 'bluetooth' : '?';
      if (typeof window !== 'undefined' && typeof window.NEXO_cuadreSync === 'function') window.NEXO_cuadreSync(nx, lostIds.length, want, via, lostIds, lostOld, faltanFps);
    } catch (eC) {}
    var i = 0, nAtt = 0;
    var next = function() {
      if (i >= send.length) return;
      var x = send[i++], m = x.m, txt = m.content || m.text || '';
      var noSalio = function(e) { self._syncNoSalio(nx, x, e); next(); }; // F-1
      // S2: un adjunto va por el envío de archivos (cualquier camino); como mucho ATT_RESEND_MAX por vuelta (el resto, en la siguiente)
      if (_isAtt(m)) { if (++nAtt > ATT_RESEND_MAX) return noSalio(); return self._syncSendAtt(deviceId, nx, m).then(function(ok) { if (ok) next(); else noSalio(); }, noSalio); }
      if (!txt) return next();
      var p = txt.length <= 150 ? self.sendWithRetry(deviceId, txt, m.msgId, m.seq, { to: nx }) : self.sendChunkedMessage(deviceId, txt, { to: nx }, m.msgId, m.seq);
      p.then(next, noSalio);
    };
    next();
  },
  // F-1: la espera entre reenvíos (1 min, 2, 4… hasta 30) es para lo que SÍ salió. Lo que no salió (enlace cortado, sin acuse, sin clave) queda como
  // antes de esta tanda y sale en cuanto se pueda; antes cada intento fallido la doblaba. «Ya en su buzón de internet» sí salió
  _syncNoSalio(nx, x, e) {
    if (e && e.code === 'IN_MAILBOX') return;
    var m = this._syncResentMap(), k = nx + '|' + x.id;
    if (x.antes) m.set(k, x.antes); else m.delete(k);
    this._syncResentSave();
  },
  _syncDifApunta(nx, S, dayList, mineByDay, theirs, send, enEspera) {
    var self = this, bi = self.ble, salen = {}, rec = [];
    if (!dayList.length) return; // ningún día llegó entero: vale la explicación de antes
    try {
      send.forEach(function(x) { salen[x.id] = 1; });
      if (self.completedMessages) self.completedMessages.forEach(function(v, id) { rec.push(id); });
      if (bi && bi._receivedMessageIds) bi._receivedMessageIds.forEach(function(k) { if (String(k).indexOf(nx + '|') === 0) rec.push(String(k).slice(nx.length + 1)); });
      var lin = textoDif(explicaDif(dayList, mineByDay, theirs, S.raw, { salen: salen, recibidos: rec, reenviado: function(id) { return !!enEspera[id]; }, enVuelo: function(id) { return !!(bi && typeof bi._isMsgInFlight === 'function' && bi._isMsgInFlight(id)); } }));
      // en el registro solo si cambió (con el chat abierto se compara cada 15 s): lo último está siempre en el cuadre
      var ult = self._syncDifUlt || (self._syncDifUlt = {}), junto = lin.join('\n');
      if (ult[nx] !== junto) { ult[nx] = junto; lin.forEach(function(l) { console.log('[SYNC] ' + nx + ': ' + l); }); }
      if (lin.length) self._syncDifNota(nx, lin); // (solo «iguales» la borra)
    } catch (e) { console.warn('[SYNC] ' + nx + ': sin explicar lo que difiere: ' + (e && e.message)); } // i18n-ok: registro
  },
  // 13-12 RELÉ → ENLACE DIRECTO (diag. 13:46 nx1e50c95d: un texto con solo el ✓ del relé 46 h sin ✓✓ con Bluetooth listo; diseño APROBADO
  // 15:33 + CONFIRMADO 15:40; prueba relebt.js). PORQUÉ: lo mío en 'sent' (✓ de un relé o buzón) sin ✓✓ no entra en la vuelta de
  // pendientes y ChatStream ya no lo republica; pasarlo al camino directo dependía SOLO de la sincronía del otro («sr» por seq salta
  // huecos si el otro ya tiene un seq mayor; S1 pide su app despierta, versión y firma). Como Briar/Bramble (reofrece lo no confirmado
  // en cada conexión nueva, con retroceso), con UN solo dueño del reenvío: este método, con el mismo mapa _syncResent (nx|id, 1 → 30
  // min), el mismo tope MAX_RESEND (lo más viejo primero), callado (q=1, _quietOut) y respetando _isMsgInFlight / isDone. Lo usan:
  //   · why 'enlace': al quedar listo un enlace DIRECTO 1 a 1 (Bluetooth, Wi-Fi local, Wi-Fi Direct; nunca internet ni puente, ni a
  //     relés), lo de más de REOF_ENLACE_MS (lo más nuevo aún puede estar llegando por el relé: sin ráfaga) y menos de REOF_MAX_MS;
  //   · why 'sr': la respuesta «sr» (versión sin S1): lo de seq mayor que el último suyo, como siempre (ble_ack_incoming.js).
  //   · why 'acuse' (F-21, dueño 22-12; prueba reofrece.js): llegó el ✓✓ de uno mío MÁS NUEVO por CUALQUIER camino (internet incluido):
  //     el otro está recibiendo, así que lo anterior a ese (antesDe = su hora de escritura) que sigue en ✓ sale otra vez por el camino
  //     que haya, lo más viejo primero. Por los relés abre la compuerta del calendario con la causa ACUSE (net_cal.calAcuseNuevo): hasta
  //     hoy un ✓ de un relé que no lo entregó solo se reintentaba UNA vez al ver su app abierta (causa APP) y luego nunca. No sale lo de
  //     fuera de su plazo (late_ts.vencido: eso lo decide el usuario con «Intentar ya»), lo borrado ni lo temporal vencido; el otro no duplica (mismo id).
  // REOF_MAX_MS = 3 días (F-80b, regla 6): lo mío sin ✓✓ ya no se reintenta más; un adjunto, 24 h (regla 5). Lo oculto
  // (acciones y copias de grupo) sigue en 7 días: no tiene burbuja donde decir que no llegó.
  // Lo que ya no vale no sale (5.ª condición, coordinador 15:40): borrado para todos, o temporal vencido (chat_disappear); lo editado
  // sale como está HOY en el almacén.
  _syncReofrecer(deviceId, nx, why, peerLastSeq, antesDe, solo) { // con 'acuse', solo = 'avisos': además, los avisos de archivo que toquen (F-208)
    var self = this, bi = self.ble, k = _normId(nx), now = Date.now();
    if (!deviceId || !k || typeof window.vaultLoadMessages !== 'function') return Promise.resolve(0);
    return window.vaultLoadMessages(k).then(function(msgs) {
      var dsp = null; try { dsp = typeof window.NEXO_disappearOf === 'function' ? window.NEXO_disappearOf(k) : null; } catch (e) {}
      var recent = self._syncResentMap(), joven = 0;
      var send = (msgs || []).filter(function(m) {
        var id = m && (m.msgId || m.messageId), ts = Number(m && m.timestamp) || _idTs(id), age = now - ts;
        if (!puedeSalir(k, id)) return false; // F-90
        if (!id || m._own !== true || m.status !== 'sent' || m.deleted || age > (m.hidden ? REOF_OCULTO_MS : REOF_MAX_MS) || (why === 'tiene' && !archivoAMedias(m, ts, now))) return false;
        // F-21 (resto, 23-12): al ✓✓ de uno más nuevo también salen las fotos, audios y archivos, y la copia de este miembro de un mensaje de GRUPO
        var gm = why === 'acuse' && m.hidden === true && GM_RE.test(id);
        var oc = (why === 'acuse' || why === 'enlace') && _esAccion(m, k); // F-190
        if (oc && vencido(m, now)) return false;
        if (!gm && (_isAtt(m) && why !== 'acuse' && why !== 'tiene')) return false;
        if (dsp && ts >= dsp.ts && age >= dsp.ttl) return false; // temporal vencido: lo borra el barrido, no se manda
        var av = why === 'acuse' && (gm ? esAvisoGrupo(m) : _isAtt(m)) ? avisoDecide(self, id, k) : ''; // F-208
        if (gm && av === 'espera') return false;
        if (why === 'acuse') { if (age < REOF_ACUSE_MIN_MS || (m.hidden && !gm && !oc) || !(ts < antesDe || (solo === 'avisos' && av === 'aviso')) || vencido(m, now)) return false; }
        else if (why === 'tiene') { if (!solo || !solo[id] || m.hidden) return false; } // F-80: adjuntos cuyo mensaje tiene (_syncHasIt)
        // F-230: por internet, con un sobre ya guardado en un relé, la compuerta no deja salir otro: no gasta la espera (la comparación, que sabe si le falta, sí lo saca)
        else if (why === 'sr' && /^net/i.test(String(deviceId)) && bi && bi.net && typeof bi.net.calDe === 'function' && (bi.net.calDe(k, id) || {}).estado === 'GUARDADO') return false;
        else if (why === 'sr' ? !((m.seq || 0) > (peerLastSeq || 0)) : (age < REOF_ENLACE_MS || (m.hidden && !oc))) {
          // F-80b: al volver un enlace ya no se compara el chat otra vez, y lo recién salido (✓ de un relé o de un puente que ya no le llega) solo lo
          // cubría eso: lo de más de 20 s sin ✓✓ sale ya, y lo que aún no los cumple, en cuanto los cumpla
          if (why === 'enlace' && !m.hidden && age >= 0) joven = Math.max(joven, REOF_ENLACE_MS - age);
          return false;
        }
        if (self.isDone && self.isDone(id)) return false;
        if (bi && typeof bi._isMsgInFlight === 'function' && bi._isMsgInFlight(id)) return false;
        // lo que el «sr» sacó por los relés pudo quedarse en la compuerta («ya está guardado»): no gasta la espera del ✓✓ de uno más nuevo
        var r = recent.get(k + '|' + id);
        return !r || (why === 'acuse' && (r.sr === 1 || av === 'aviso')) || now - r.at >= r.wait;
      }).map(function(m) { return { id: m.msgId || m.messageId, ts: Number(m.timestamp) || _idTs(m.msgId || m.messageId), m: m }; });
      if (joven) { var tj = self._reofJoven || (self._reofJoven = {}); if (!tj[k]) tj[k] = setTimeout(function() { delete tj[k]; if (bi && typeof bi._bleReadyFor === 'function' && (/^lan/i.test(String(deviceId)) || bi._bleReadyFor(k))) self._syncReofrecer(deviceId, k, 'enlace'); }, joven + 500); }
      send.sort(function(a, b) { return a.ts - b.ts; });
      // los adjuntos, detrás de los textos (cada uno entra en su lugar por su hora) y pocos por tanda: los demás, con el próximo ✓✓
      var adj = send.filter(function(x) { return _pesa(x.m); }).slice(0, REOF_ACUSE_ATT);
      send = send.filter(function(x) { return !_pesa(x.m); }).slice(0, MAX_RESEND).concat(adj);
      if (!send.length) return 0;
      // S-13 (3058): en llamada, lo que sale por Bluetooth espera a colgar (sin apuntarlo como reenviado: al colgar vuelve a salir)
      if (!/^(lan|net)/i.test(String(deviceId)) && bi && typeof bi._callRadioHold === 'function' && bi._callRadioHold(k, 'el reenvío de la sincronía')) {
        bi._callHeldSync = bi._callHeldSync || new Map();
        // «tiene»: al colgar, otra comparación (que los vuelve a encontrar), sin pisar lo que ya esperaba
        if (why === 'tiene') { if (!bi._callHeldSync.has(k)) bi._callHeldSync.set(k, function(dev) { self._syncLater(dev || deviceId, k, 0); }); return 0; }
        bi._callHeldSync.set(k, function(dev) { return self._syncReofrecer(dev || deviceId, k, why, peerLastSeq, antesDe, solo); }); // al colgar (_afterCallRadio)
        return 0;
      }
      send.forEach(function(x) { var kk = k + '|' + x.id, r = recent.get(kk); x.antes = r || null; recent.set(kk, { at: now, wait: r ? Math.min(r.wait * 2, SYNC_RESEND_CAP_MS) : SYNC_RESEND_FIRST_MS, sr: why === 'sr' && /^net/i.test(String(deviceId)) ? 1 : 0 }); });
      while (recent.size > SYNC_RESENT_MAX) recent.delete(recent.keys().next().value);
      self._syncResentSave();
      // callado si es viejo (el otro no avisa «mensaje nuevo» por algo de hace rato); lo recién escrito que el «sr» reenvía, como siempre
      if (bi) { bi._quietOut = bi._quietOut || new Set(); send.forEach(function(x) { if (_esAccion(x.m)) bi._quietOut.add(x.id); if (now - x.ts >= REOF_MIN_MS) { bi._quietOut.add(x.id); (bi._syncOut = bi._syncOut || new Set()).add(x.id); if (x.m && x.m.hidden !== true) apuntaTexto(bi, x.id); } }); }
      console.log('[SYNC] ' + k + ': ' + send.length + ' mío(s) con ✓ sin ✓✓ salen otra vez por ' + (why === 'sr' ? 'la sincronía «sr»' : solo === 'avisos' ? 'verlo en línea (y el ✓✓ de uno más nuevo, si lo hubo)' : why === 'acuse' ? 'el ✓✓ de uno más nuevo' : why === 'tiene' ? 'la comparación (tiene el mensaje; su archivo, sin comprobar)' : 'el enlace directo') + ' (' + String(deviceId).slice(0, 4) + '…)'); // i18n-ok: registro
      var i = 0, porNet = /^net/i.test(String(deviceId));
      // no salió: su espera queda como estaba antes de esta tanda
      var devuelve = function(x) { var kk = k + '|' + x.id; if (x.antes) recent.set(kk, x.antes); else recent.delete(kk); };
      // F-21 (lectura en frío): entre uno y otro pasa tiempo; lo que se borró o ya se confirmó no sale. La copia de un mensaje de grupo sale solo si
      // el mensaje sigue en el chat del grupo (borrarlo no quita la copia que ya estaba en ✓)
      var vale = function(x) {
        if (why !== 'acuse' && why !== 'tiene') return Promise.resolve(true);
        return window.vaultLoadMessages(k).then(function(l) {
          var m = (l || []).find(function(y) { return y && (y.msgId || y.messageId) === x.id; });
          if (!m || m.deleted || m.status !== 'sent') return false;
          if (!m.hidden || _esAccion(m)) return true;
          var g = /"g":"(gr[0-9a-z]{8})"/.exec(m.content || ''), base = x.id.split('_')[0];
          if (!g) return false;
          if (bi && bi._groupOut) bi._groupOut.set(x.id, g[1]); // de qué grupo es (aviso con la app cerrada)
          return window.vaultLoadMessages(g[1]).then(function(lg) { return (lg || []).some(function(y) { return y && (y.msgId || y.messageId) === base && y._own === true && !y.deleted; }); });
        }).catch(function() { return false; });
      };
      var next = function() {
        if (i >= send.length) return;
        var x = send[i++];
        return vale(x).then(function(si) { if (si) return manda(x); devuelve(x); return next(); });
      };
      var manda = function(x) {
        var m = x.m, txt = m.content || m.text || '';
        var esAdj = _isAtt(m);
        if (!txt && !esAdj) return next();
        // F-21: por los relés, la compuerta del calendario deja pasar UN sobre más de este (causa ACUSE), justo al salir: los que aún no
        // salen conservan su registro (la red de seguridad) si la tanda se corta. Por un enlace directo el registro no se toca.
        var abre = function() { if ((why === 'acuse' || why === 'tiene') && porNet) { try { if (bi && bi.net && typeof bi.net.calAcuseNuevo === 'function') bi.net.calAcuseNuevo(k, [m.msgId || m.messageId], Date.now()); } catch (eA) {} } };
        // un adjunto que no salió ahora (su aviso sigue reciente en su buzón, sin camino…) no gasta su espera; con «tiene» sí: no hay prisa y uno que
        // no cabe se leería y cifraría en cada comparación, tapando a los demás
        if (esAdj) return self._syncSendAtt(deviceId, k, m, abre, why === 'tiene', solo === 'avisos' && !(x.ts < antesDe) ? 'aviso' : '').then(function(ok) { if (!ok && why !== 'tiene') { devuelve(x); self._syncResentSave(); } seguir(); }, seguir);
        if (why === 'acuse' && esAvisoGrupo(m)) { var dec = avisoDecide(self, x.id, k); if (dec === 'espera') { devuelve(x); return next(); } var pon = dec === 'aviso' ? avisoApunta(self, x.id, k) : null; } // F-208
        abre();
        var p = txt.length <= 150 ? self.sendWithRetry(deviceId, txt, m.msgId, m.seq, { to: k }) : self.sendChunkedMessage(deviceId, txt, { to: k }, m.msgId, m.seq);
        Promise.resolve(p).then(function() { if (pon) avisoServido(self, x.id, k); seguir(); }, function(e) {
          if (pon && !(e && e.code === 'IN_MAILBOX')) pon();
          // F-21 (frío 22-12): si no sale (límite de los relés, sin red…), la tanda para; los que faltan no gastan su espera y vuelven con
          // el próximo ✓✓. «Ya en el buzón» sí salió.
          if (why !== 'acuse') self._syncNoSalio(k, x, e); // F-1 (con «acuse» el que falló sí la gasta: si no, taparía a los demás en cada ✓✓)
          if (why !== 'acuse' || (e && e.code === 'IN_MAILBOX')) return seguir();
          for (; i < send.length; i++) devuelve(send[i]);
          self._syncResentSave();
        });
      };
      var seguir = function() { if ((why === 'acuse' || why === 'tiene') && porNet) setTimeout(next, REOF_ACUSE_PASO_MS); else next(); };
      next();
      return send.length;
    }).catch(function() { return 0; });
  },
  // F-21 (dueño 22-12: «cuando un mensaje nuevo llega, los anteriores que no llegaron se mandan solos»): el ✓✓ de un texto mío 1 a 1
  // (ackId, con su hora de escritura) dispara, una vez por tanda de ✓✓ y contacto, el reofrecimiento de lo anterior (why 'acuse').
  _reofPorAcuse(nx, ackId) {
    var self = this, k = _normId(nx), ts = _idTs(ackId) || Number((GM_RE.exec(String(ackId || '')) || [])[1]) || 0; // gm…: su copia de un mensaje de grupo
    if (!k || (!ts && ackId)) return;
    var mp = self._reofAcuse || (self._reofAcuse = new Map()), e = mp.get(k);
    if (!e) { e = { ts: 0, at: 0, timer: null }; mp.set(k, e); if (mp.size > 200) mp.delete(mp.keys().next().value); }
    if (ts > e.ts) e.ts = ts;
    if (!ackId) e.av = true;
    if (e.timer) return;
    e.timer = setTimeout(function() {
      e.timer = null; e.at = Date.now();
      var bi = self.ble, dev = null, hasta = e.ts; e.ts = 0;
      // Solo un camino LISTO (_rutaElegir) o, sin ninguno, su buzón de internet: el ✓✓ pudo quedarse guardado en un relé y B ya no estar.
      // Nunca la dirección Bluetooth guardada (_resolveFallback): no contesta y el mensaje se quedaba en ✓ (frío 22-12, reofrecebuzon.js)
      try { dev = (bi && typeof bi._rutaElegir === 'function' && bi._rutaElegir(k, 'text').id) || (bi && bi.net && bi.net.mailboxOk(k) ? _netId(k) : null); } catch (eD) {}
      var av = e.av; e.av = false;
      av = av && /^net/i.test(String(dev)); // F-208: el ✓✓ y verlo en línea, en UNA tanda
      if (dev && (hasta || av)) self._syncReofrecer(dev, k, 'acuse', 0, hasta, av ? 'avisos' : undefined);
    }, Math.max(REOF_ACUSE_WAIT_MS, e.at + REOF_ACUSE_GAP_MS - Date.now()));
  },
  // F-208: se le ve en línea por internet y hay avisos de archivo suyos sin contestar: salen otra vez, solo ellos (ble_aviso_otra.js)
  _reofAvisos(nx) { if (hayAvisos(this, nx)) this._reofPorAcuse(nx, ''); },
  // S2 — reenvía un adjunto mío que el otro no tiene, con el mismo id: lo de foto/vídeo/audio/archivo por bleInterface.sendFile (elige el
  // camino: Bluetooth, Wi-Fi, Wi-Fi Direct, internet, buzón de archivos o puente; si no hay ninguno queda para la próxima sincronía);
  // un «archivo grande» (su aviso con la clave), una ubicación o lo pequeño, como texto (lo mismo que hace la vuelta de pendientes)
  // modo (F-208): 'aviso' = solo se le vio en línea: sale el aviso o nada (subir el archivo espera al ✓✓ de uno más nuevo, la prueba de que los relés
  // vuelven a guardar: antes se subía a relés que se lo tragaban y con eso se gastaba la subida del día); 'falta' = ya se sabe que los relés no lo tienen
  _syncSendAtt(deviceId, nx, m, alSalir, tiene, modo) { // tiene (F-80): ya guardó el mensaje, así que el aviso de su buzón ya lo gastó: no frena
    var self = this, bi = self.ble, id = m.msgId || m.messageId;
    if (_attNoSale(m)) return Promise.resolve(false);
    // Ya va en camino por otro lado (prueba blobdup, 3030: la misma foto NO sale por dos caminos): subiendo al buzón de archivos, con
    // su puntero en el buzón del otro sin ✓✓ todavía (al volver lo baja de ahí), o un envío en curso. Si el otro lo confirmó (✓✓) y
    // después lo perdió, sí se reenvía.
    var kA = String(nx || '').toLowerCase();
    var dec = tiene || modo === 'falta' ? '' : avisoDecide(self, id, kA);
    if (dec === 'aviso' || dec === 'mira') return avisoManda(self, id, kA, m, dec === 'mira').then(function(r) { return r !== null ? r : modo === 'aviso' ? false : self._syncSendAtt(deviceId, nx, m, alSalir, tiene, 'falta'); }); // F-208
    if (modo === 'aviso') return Promise.resolve(false);
    try {
      var rec = typeof self._blobRecord === 'function' ? self._blobRecord(id) : null, k = String(nx || '').toLowerCase();
      var why = (self._blobOutRunning && self._blobOutRunning.has(id)) ? 'subiendo al buzón de archivos' // i18n-ok: registro
        // diag. nx1e50c95d (08-12, S24→S23: 71 h esperando con Wi-Fi local entre los dos): solo si su puntero es RECIENTE (< 10 min); uno
        // más viejo o sin hora (build anterior) ya no lo va a bajar de ahí → se le manda por el camino que haya
        : (dec === 'espera' || (!tiene && rec && rec.to && rec.to[k] && rec.to[k] !== 'delivered' && rec.at && Date.now() - (rec.at[k] || 0) < SYNC_PTR_FRESH_MS)) ? 'ya está en su buzón de archivos' // i18n-ok: registro
        : (bi && typeof bi._isMsgInFlight === 'function' && bi._isMsgInFlight(id)) ? 'se está enviando' : '';
      if (why) { console.log('[SYNC] ' + nx + ': ' + id + ' le falta pero ' + why + ': no se manda por otro camino'); return Promise.resolve(false); }
    } catch (eB) {}
    var hyd = typeof window.vaultHydrateAttachments === 'function' ? window.vaultHydrateAttachments([m]) : Promise.resolve([m]);
    return Promise.resolve(hyd).then(function(l) {
      var h = (l && l[0]) || m, type = h.attachmentType, payload = h.attachmentPayload, meta = h.attachmentMeta || {};
      if ((!type || !payload) && typeof h.content === 'string' && h.content.charAt(0) === '{') { try { var o = JSON.parse(h.content); if (o && o.type === 'attachment') { type = type || o.attachmentType; payload = payload || o.payload; meta = h.attachmentMeta || o.meta || {}; } } catch (e) {} }
      if (!type || typeof payload !== 'string' || !payload) { console.log('[SYNC] ' + nx + ': ' + id + ' le falta pero su adjunto ya no está en este teléfono'); return false; }
      console.log('[SYNC] ' + nx + ': le reenvío el adjunto ' + id + ' (' + type + ')');
      if (FILE_TYPES[type] && payload !== 'big' && payload !== 'ptr' && bi && typeof bi.sendFile === 'function') {
        var fm = Object.assign({}, meta, { type: type }); delete fm.blobPtr; delete fm.thumbOnly; delete fm.fullRef; delete fm.lazyRef;
        var antes = typeof self._blobOtraVez === 'function' ? self._blobOtraVez(id, nx, m, modo === 'falta') : Promise.resolve(); // F-21: que no se quede en «ya está en su buzón»
        return antes.then(function() { if (alSalir) alSalir(); return bi.sendFile(nx, id, payload, fm); }).then(function() { return true; }, function(e) { console.log('[SYNC] ' + nx + ': ' + id + ' no salió ahora (' + (e && e.message) + '): vuelve en la próxima sincronía'); return false; });
      }
      var txt = JSON.stringify({ type: 'attachment', attachmentType: type, payload: payload, meta: meta });
      if (alSalir) alSalir();
      return (txt.length <= 150 ? self.sendWithRetry(deviceId, txt, id, m.seq, { to: nx }) : self.sendChunkedMessage(deviceId, txt, { to: nx }, id, m.seq)).then(function() { return true; }, function() { return false; });
    }).catch(function() { return false; });
  },
  // S3 — con las huellas del otro en un grupo (solo lo que escribimos él o yo): le mando lo MÍO que le falta; lo suyo me lo manda él
  _syncApplyGroup(nx, gid, S, dayList, theirs, cupo, alSaber) {
    var self = this, mineByDay = _groupBy(S.items, _day), send = [], want = 0, dias = [], now = Date.now();
    var recent = self._syncResentMap();
    dayList.forEach(function(d) {
      var have = {}, antes = want; (theirs[d] || []).forEach(function(fp) { have[fp] = 1; });
      var mineFps = {};
      (mineByDay[d] || []).forEach(function(x) { mineFps[x.fp] = 1; if (!have[x.fp] && x.m && groupSyncMio(x.m) && !(_isAtt(x.m) && now - x.ts >= DAY)) send.push(x); });
      (theirs[d] || []).forEach(function(fp) { if (!mineFps[fp]) want++; });
      if (want > antes) dias.push(new Date(d * DAY).toISOString().substring(5, 10)); // F-289: de qué día es lo que nunca llegó (UTC)
    });
    send = send.filter(function(x) { var r = recent.get(nx + '|' + x.id); return !r || now - r.at >= r.wait; });
    var ns = send.length, el = eligeCupo(send, cupo == null ? CUPO : cupo, _isAtt); send = el.send;
    if (alSaber) alSaber(el.nb, ns);
    send.forEach(function(x) { var k = nx + '|' + x.id, r = recent.get(k); recent.set(k, { at: now, wait: r ? Math.min(r.wait * 2, SYNC_RESEND_CAP_MS) : SYNC_RESEND_FIRST_MS }); });
    while (recent.size > SYNC_RESENT_MAX) recent.delete(recent.keys().next().value);
    if (send.length) self._syncResentSave();
    console.log('[SYNC] ' + nx + ': grupo ' + gid + ', ' + dayList.length + ' día(s) distintos; le mando ' + send.length + ' que le faltan; me faltan ' + want + (dias.length ? ' (del ' + dias.slice(-4).join(', ') + ')' : ''));
    return send.length ? groupSyncSend(nx, gid, send) : Promise.resolve(0);
  },
  // Lo que me falta solo se conoce por su huella: al llegar un mensaje con esa huella, su hora es la de su id (la del autor)
  _syncWantFp(fp, day) { this._syncWantFps = this._syncWantFps || new Map(); this._syncWantFps.set(fp, day); if (this._syncWantFps.size > 3000) this._syncWantFps.delete(this._syncWantFps.keys().next().value); },
  // Lo que la sincronía pidió se deja pasar UNA vez aunque este teléfono recuerde haberlo recibido (en esta sesión): si lo pidió es
  // porque NO está guardado (se perdió con la app abierta). Sin esto el receptor lo confirmaba como repetido y no lo guardaba.
  syncBypassDedup(msgId, de) {
    if (!msgId || !this.syncPlaceIncoming(msgId)) return false;
    this._syncBypassed = this._syncBypassed || new Set();
    if (this._syncBypassed.has(rxClave(de, msgId))) return false;
    this._syncBypassed.add(rxClave(de, msgId)); if (this._syncBypassed.size > 500) this._syncBypassed.delete(this._syncBypassed.values().next().value);
    this.completedMessages.delete(msgId);
    if (this.ble && this.ble._receivedMessageIds) this.ble._receivedMessageIds.delete(rxClave(de, msgId));
    console.log('[SYNC] ' + msgId + ': lo pedí porque me faltaba; entra aunque ya lo hubiera recibido antes');
    return true;
  },
  syncPlaceIncoming(msgId) {
    var w = this._syncWantFps, ts = _idTs(msgId);
    if (!w || !ts) return 0;
    var fp = syncFp(msgId), d = w.get(fp);
    return (d != null && _day(ts) === d) ? ts : 0; // (no se borra: lo piden la pantalla y el almacén; el mapa tiene tope)
  },
}, syncApertura);
