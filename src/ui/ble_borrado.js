/**
 * ble_borrado.js (F-78, diag. automáticos 3693/3695) — un contacto BORRADO que sigue cerca.
 * 1. Lo pendiente de su chat no sale mientras no se le vuelva a agregar (seguía sacándose cada 1–2 min, también por puentes). No se
 *    borra: queda guardado como pendiente y sale solo al volver a agregarlo.
 * 2. Memoria de las preguntas «quién eres» de «Agregar»: el freno iba por dirección o por código, y al cambiar de dirección el mismo
 *    teléfono contaba como nuevo (conectar, preguntar, soltar, otra vez, sin fin). Una dirección nueva que aparece cuando otra ya
 *    preguntada se dejó de ver, con señal parecida, HEREDA su espera (30 s, 1, 2, 4, 5 min), una por una. Tocar «+» o abrir «Agregar»
 *    otra vez la quita: se le pregunta al momento. Jump y Fénix no la usan (no se recorta ningún camino).
 */
import { _getBLEContacts, _hasNativeMethod, _normId, _normMac, _safeNativeCall, _vaultLoadMessages, _vaultUpdateMessageStatus } from './ble_helpers.js';
import { isBlocked, puedeSalir } from './bloqueo.js';

var PASO_MAX_MS = 300000, PASO_LIBRES = 2, PASO_VISTO_MS = 3000, PASO_OLVIDO_MS = 900000, PASO_DB = 12, PASO_TOPE = 200;

// ¿Es de un contacto que ya no está? (con la lista vacía —puede no haber cargado— solo si se borró en esta sesión)
export function contactoBorrado(ble, nexoId) {
  var nx = _normId(nexoId), cs = _getBLEContacts() || [];
  if (!/^nx[0-9a-z]{8}$/.test(nx)) return false;
  if (cs.some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; })) return false;
  if (ble && ble.groups && typeof ble.groups.isGroup === 'function' && ble.groups.isGroup(nx)) return false;
  return cs.length > 0 || !!(ble && ble._borrados && ble._borrados.has(nx));
}

// Corta un envío en curso (acuse pendiente, trozos, preparación); lo usan el borrado y la unión de un contacto reinstalado
export function cortaEnvio(ack, id, err) {
  if (!ack || !id) return false;
  var hubo = false;
  try {
    var e = ack.pendingAcks && ack.pendingAcks.get(id);
    if (e) { hubo = true; clearTimeout(e.timer); ack.pendingAcks.delete(id); try { e.reject(err); } catch (e2) {} }
    var st = ack.outgoingStreams && ack.outgoingStreams.get(id);
    if (st) { hubo = true; if (typeof st.abort === 'function') st.abort(); ack.outgoingStreams.delete(id); }
    if (typeof ack.sinMyNxCorta === 'function') ack.sinMyNxCorta(id); // F-ROTID3
    if (ack.preparing) ack.preparing.delete(id);
    if (ack._chatPrep) ack._chatPrep.delete(id);
  } catch (e3) {}
  return hubo;
}

// Se borró: fuera de las colas en memoria, de la del puente y de la bandeja nativa lo de SU chat (lo de grupos que pasa por él, no)
export function colaDeBorrado(ble, nexoId) {
  var nx = _normId(nexoId);
  (ble._borrados = ble._borrados || new Set()).add(nx);
  if (ble._outboxNx) ble._outboxNx.delete(nx);
  if (typeof ble._outboxSoon === 'function') ble._outboxSoon('contacto borrado');
  return Promise.resolve(_vaultLoadMessages(nx)).then(function(msgs) {
    if (!contactoBorrado(ble, nx)) return 0; // ya se volvió a agregar
    var ids = new Set((msgs || []).map(function(m) { return m.msgId || m.messageId || m.id; })), n = 0, rel = ble.relay;
    if (ble._pendingMessageQueue) ble._pendingMessageQueue.forEach(function(q, k) {
      var suyos = q.filter(function(it) { return ids.has(it.messageId); });
      if (!suyos.length) return;
      n += suyos.length;
      ble._pendingMessageQueue.set(k, q.filter(function(it) { return suyos.indexOf(it) < 0; }));
      suyos.forEach(function(it) { if (typeof it.reject === 'function') try { it.reject(Object.assign(new Error('Contacto borrado'), { code: 'PEER_ABSENT' })); } catch (e) {} }); // i18n-ok: registro
    });
    (msgs || []).forEach(function(m) {
      if (m._own && m.status !== 'delivered' && m.status !== 'read' && cortaEnvio(ble.ackSystem, m.msgId || m.messageId || m.id, Object.assign(new Error('Contacto borrado'), { code: 'PEER_ABSENT' }))) n++; // i18n-ok: registro
    });
    if (rel && Array.isArray(rel.queue)) rel.queue.filter(function(q) { return q.dst === nx && !q.prev && ids.has(q.id); }).forEach(function(q) { n++; rel._remove(q); });
    if (rel && rel.discoveries) rel.discoveries.forEach(function(d, id) { if (d.dst === nx) rel.discoveries.delete(id); });
    if (n) console.log('[ADD] ' + nx + ' borrado: ' + n + ' pendiente(s) suyos dejan de salir (siguen guardados)'); // i18n-ok: registro
    return n;
  }).catch(function(e) { console.warn('[ADD] Cola del contacto borrado: ' + ((e && e.message) || e)); return 0; }); // i18n-ok: registro
}

// F-90: se bloqueó: lo que ya estaba saliendo o en una cola (también la del teléfono) se para y queda pendiente; lo de un grupo sigue
export function colaDeBloqueado(ble, nexoId) {
  var nx = _normId(nexoId), pl = ble.nativePlugin, err = function() { return Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' }); }; // i18n-ok: error interno
  if (typeof ble._outboxSoon === 'function') ble._outboxSoon('contacto bloqueado');
  if (pl && _hasNativeMethod(pl, 'netOutboxList')) _safeNativeCall(pl, 'netOutboxList', {}).then(function(r) {
    ((r && r.items) || []).forEach(function(x) { if (x && _normId(x.nx) === nx && !puedeSalir(nx, x.id) && typeof ble._outboxDrop === 'function') ble._outboxDrop(x.id, true); });
  }).catch(function() {});
  return Promise.resolve(_vaultLoadMessages(nx)).then(function(msgs) {
    if (!isBlocked(nx)) return;
    var ids = new Set(), rel = ble.relay;
    (msgs || []).forEach(function(m) { var id = m.msgId || m.messageId || m.id; if (m._own && m.status !== 'delivered' && m.status !== 'read' && !puedeSalir(nx, id)) ids.add(id); });
    if (ble._pendingMessageQueue) ble._pendingMessageQueue.forEach(function(q, k) {
      var suyos = q.filter(function(it) { return ids.has(it.messageId); });
      if (!suyos.length) return;
      ble._pendingMessageQueue.set(k, q.filter(function(it) { return suyos.indexOf(it) < 0; }));
      suyos.forEach(function(it) { if (typeof it.reject === 'function') try { it.reject(err()); } catch (e) {} });
    });
    ids.forEach(function(id) { if (cortaEnvio(ble.ackSystem, id, err())) setTimeout(function() { _vaultUpdateMessageStatus(nx, id, 'pending', { bajar: true }); }, 500); });
    // el original de un vídeo sale detrás de su previa, con ella ya entregada (su aviso de corte lo deja pendiente: video_send)
    (msgs || []).forEach(function(m) { var id = (m.msgId || m.messageId || m.id) + '_hd'; if (m._own && m.hdRef && m.hdStatus !== 'sent' && !puedeSalir(nx, id)) { ids.add(id); cortaEnvio(ble.ackSystem, id, err()); } });
    if (rel && Array.isArray(rel.queue)) rel.queue.filter(function(q) { return q.dst === nx && !q.prev && ids.has(q.id); }).forEach(function(q) { rel._remove(q); });
  }).catch(function(e) { console.warn('[BLOQUEO] Cola: ' + ((e && e.message) || e)); }); // i18n-ok: registro
}
// Se desbloqueó: lo que esperaba sale ya, sin esperar otro enlace
export function colaDeDesbloqueado(ble, nexoId) {
  var nx = _normId(nexoId);
  if (ble._resendBackoff) ble._resendBackoff.delete(nx);
  if (typeof ble._outboxNote === 'function') ble._outboxNote(nx);
  if (typeof ble._avisar === 'function') ble._avisar(nx, 'desbloqueado', 500);
  try { window.dispatchEvent(new CustomEvent('nexo:hd:reanuda', { detail: { nexoId: nx } })); } catch (e) {} // los vídeos en alta calidad que esperaban
}

// ---------- memoria de las preguntas «quién eres» ----------
function _base() { return (typeof window !== 'undefined' && Number(window.NEXO_PASO_BASE_MS)) || 30000; }
function _mem(ble) { return ble._pasoMem || (ble._pasoMem = new Map()); } // dirección → { n, until, tries, seen, rssi, duda }

// Se ve un NEXO sin reconocer. Si su dirección es nueva y otra ya preguntada (señal parecida) dejó de verse, es casi seguro la misma y
// hereda su espera. Si la otra se vio hace nada, se espera PASO_VISTO_MS a ver si sigue ahí (entonces son dos) antes de conectar.
export function pasoVisto(ble, deviceId, rssi) {
  var mem = _mem(ble), m = _normMac(deviceId), now = Date.now(), r = mem.get(m), db = typeof rssi === 'number' && rssi > -100 ? rssi : null;
  if (!r) {
    var de = null, deK = '';
    mem.forEach(function(x, k) {
      if (now - x.seen > PASO_OLVIDO_MS) { mem.delete(k); return; }
      if (!x.n || (db !== null && x.rssi !== null && Math.abs(db - x.rssi) > PASO_DB)) return;
      if (!de || x.seen > de.seen) { de = x; deK = k; }
    });
    r = { n: 0, until: 0, tries: 0, seen: now, rssi: db, duda: de ? { k: deK, at: now } : null };
    mem.set(m, r);
    if (mem.size > PASO_TOPE) mem.delete(mem.keys().next().value);
  }
  r.seen = now; if (db !== null) r.rssi = db;
  if (!r.duda) return;
  var ok = r.duda.k, o = mem.get(ok);
  if (!o || o.seen > r.duda.at) r.duda = null; // la otra sigue ahí: son dos teléfonos (o ya la heredó otro)
  else if (now - o.seen >= PASO_VISTO_MS) { r.n = o.n; r.until = Math.max(o.until, o.hasta || 0); r.tries = PASO_LIBRES; r.duda = null; mem.delete(ok); _fila(ble, ok, m); }
}
// Una sola fila por teléfono: fuera la «identificando…» de la dirección que ya no usa; si se tocó su «+», a la nueva se le
// pregunta ya, pero el toque NO pasa a ella: que sea el mismo teléfono es una suposición y no decide a quién se agrega
function _fila(ble, viejo, nuevo) {
  var p = ble._addPending; if (!ble._anonSeen) return;
  ble._anonSeen.forEach(function(a, tok) {
    if (_normMac(a.deviceId) !== viejo) return;
    ble._anonSeen.delete(tok);
    if (p && p.tok === tok) pasoYa(ble, nuevo);
  });
}
export function pasoEspera(ble, deviceId) { var r = _mem(ble).get(_normMac(deviceId)); return !!r && (!!r.duda || r.until > Date.now()); }
// Se abre una conexión para preguntarle: dos intentos seguidos libres (el primero puede perderse); después, espera creciente
export function pasoIntento(ble, deviceId) {
  var r = _mem(ble).get(_normMac(deviceId)); if (!r) return;
  r.tries++;
  if (!r.n || r.tries > PASO_LIBRES) r.n++;
  var hasta = Date.now() + Math.min(PASO_MAX_MS, _base() * Math.pow(2, r.n - 1));
  r.libre = r.tries < PASO_LIBRES; r.hasta = hasta;
  if (!r.libre) r.until = hasta;
}
// Conectó y se le preguntó: ya no hay intento libre
export function pasoPreguntado(ble, deviceId) { var r = _mem(ble).get(_normMac(deviceId)); if (r && r.hasta) { r.until = r.hasta; r.tries = Math.max(r.tries, PASO_LIBRES); } }
// Dijo quién es: ya no hay nada que heredar, salvo que sea un contacto borrado (el que se volvía a preguntar con cada dirección nueva)
export function pasoDijo(ble, deviceId, nx) { if (!(ble._borrados && ble._borrados.has(_normId(nx)))) _mem(ble).delete(_normMac(deviceId)); }
// El usuario lo pide (tocó «+») o abrió «Agregar» otra vez: al momento
export function pasoYa(ble, deviceId) {
  _mem(ble).forEach(function(r, k) { if (!deviceId || k === _normMac(deviceId)) { r.duda = null; r.until = 0; r.hasta = 0; r.tries = Math.min(r.tries, 1); if (!deviceId) { r.n = Math.min(r.n, 1); } } });
}
