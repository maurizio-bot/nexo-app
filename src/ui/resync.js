/**
 * resync.js — 3069: desatasco automático del cifrado entre dos teléfonos (pedido del dueño 13-11, tras el atasco S24↔Nubia).
 *
 * Un «atasco» es que el estado de cifrado de los dos ya no casa (un teléfono arrancó con una copia anterior: lo suyo reutiliza
 * números de mensaje y lo nuevo del otro no se puede leer). Pasos, por el camino que haya (Bluetooth, Wi-Fi, internet, Jump):
 *  1. DETECTAR, en cualquiera de los dos lados: al recibir (e2e_ratchet: DESYNC, o «no se pudo leer» de un contacto), o al
 *     arrancar (el estado se cargó atrasado: e2e_ratchet._selfRollback).
 *  2. GUARDAR: cada mensaje suyo que no se pudo leer queda apuntado (su id) y desde cuándo hay que pedir (la última vez que algo
 *     suyo se leyó bien). Lo propio ya está guardado en el teléfono (vault) con su texto/adjunto.
 *  3. AVISAR al otro con un mensaje oculto { act:'e2e', st:'rst', need:[ids], since } que ya va por una sesión NUEVA (las
 *     viejas quedaron retiradas: e2e_ratchet._retire). Al leerlo, su teléfono pasa a esa sesión.
 *  4. PURGAR y «LISTO»: el otro deja de usar lo viejo (corta envíos en curso con cifrado viejo y sus reanudaciones guardadas) y
 *     contesta { st:'ok', n, need } (también pide lo que él no pudo leer).
 *  5. REENVIAR: el otro vuelve a mandar lo pedido (mismo id: si algo ya había llegado, el receptor lo reconoce y no lo duplica).
 * Todo oculto: sin burbujas ni avisos para el usuario; en el diagnóstico queda la traza «[E2E] Desatasco …».
 */
import { _sendTextTo } from './send.js';
import { _getBLEContacts, _normId } from './ble_helpers.js';
import { ratchetResync } from '../vault/e2e_ratchet.js';
import { rxNoVuelve } from './rx_disco.js';

var NEED_MAX = 100;           // ids pedidos por contacto como mucho
var WINDOW_MAX = 60;          // mensajes propios reenviados por la ventana de tiempo como mucho
var WINDOW_MAX_MS = 6 * 3600000;
var SINCE_MARGIN_MS = 2 * 60000;
var FLUSH_MS = 1500;          // se juntan los ids de una ráfaga en un solo aviso
var PEDIDO_MS = 10 * 60000;   // un pedido que aún no llegó no se repite en este rato si no falta nada más (F-230)
var RST_EVERY_MS = 15000;     // como mucho un aviso por contacto cada 15 s (lo que llegue entre medias va en el siguiente)
var BAD_RESYNC_MS = 2500;     // tras «no se pudo leer», se espera un poco por si llega un aviso del otro (él ya lo detectó)

var _need = {};      // nx → Set(ids que no se pudieron leer)
var _esperan = {};   // nx → quién espera a que el pedido esté en el disco (F-230)
var _ultimo = {};    // nx → el último pedido { id, need, since, at } (F-230)
var _since = {};     // nx → desde cuándo pedir
var _timer = {};     // nx → temporizador del aviso
var _rstAt = {};     // nx → hora del último aviso mandado
var _badT = {};      // nx → temporizador del «abrir sesión nueva» por no poder leer
var _gotRst = {};    // nx → hora del último aviso recibido de él
var _cortado = {};   // nx → cuándo se cortó lo sellado con la sesión de antes (F-82)
// 3126 (atascos, PLAN etapa 1; dueño 15-11: «sigue con los atascos»): un desatasco que se REPITE con el mismo contacto (avisos
// mandados o recibidos) LOOP_N veces en LOOP_MS no se está arreglando solo: queda en el diagnóstico y manda un diagnóstico
// automático («desatasco_bucle») para verlo con datos. No cambia nada del cifrado ni del desatasco.
var LOOP_N = 3, LOOP_MS = 30 * 60000;
var _loopLog = {};   // nx → horas de los avisos (mandados y recibidos) en la ventana
function _now() { return (typeof window !== 'undefined' && typeof window.NEXO_RESYNC_NOW === 'function') ? window.NEXO_RESYNC_NOW() : Date.now(); }
function _noteLoop(nx, dir) {
  var now = _now();
  var arr = _loopLog[nx] = (_loopLog[nx] || []).filter(function(t) { return now - t < LOOP_MS; });
  arr.push(now);
  if (arr.length !== LOOP_N) return;
  console.warn('[E2E] Desatasco con ' + nx + ' repetido ' + arr.length + ' veces en ' + Math.max(1, Math.round((now - arr[0]) / 60000)) + ' min: no se está arreglando solo');
  try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'desatasco_bucle', info: nx + ' ×' + arr.length + ' (' + dir + ')' } })); } catch (e) {}
}
var _inited = false;

function _isContact(nx) {
  try { return _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }); } catch (e) { return false; }
}

// Paso 2: apuntar un mensaje suyo que no se pudo leer (code 'BAD' o 'DESYNC'). Desde ble_messages / ble_ack / lan.
// Con 'DUP' (F-230): promesa de true cuando el pedido ya está en el disco (desde ahí sale aunque NEXO se cierre)
export function resyncNote(fromNx, msgId, code) {
  var nx = _normId(fromNx);
  if (!/^nx[0-9a-z]{8}$/.test(nx) || !_isContact(nx)) return;
  if (msgId) {
    var set = _need[nx] || (_need[nx] = new Set());
    set.add(String(msgId).substring(0, 80));
    while (set.size > NEED_MAX) set.delete(set.values().next().value);
  }
  if (code === 'BAD') {
    // Paso 1 desde el lado que no puede leer: si en unos segundos no llega su aviso (él no lo detectó), se abre sesión nueva aquí
    if (!_badT[nx]) {
      _badT[nx] = setTimeout(function() {
        _badT[nx] = null;
        if (Date.now() - (_gotRst[nx] || 0) < 60000) { _schedule(nx, 0); return; }
        ratchetResync(nx, 'no se pudo leer lo suyo').then(function(retired) { if (!retired) _schedule(nx, 0); }).catch(function() { _schedule(nx, 0); }); // i18n-ok (razón para el diagnóstico)
      }, BAD_RESYNC_MS);
    }
    return;
  }
  _schedule(nx, FLUSH_MS);
  if (code === 'DUP' && msgId) return new Promise(function(r) { (_esperan[nx] || (_esperan[nx] = [])).push(r); });
}

function _schedule(nx, ms) {
  if (_timer[nx]) return;
  var wait = Math.max(ms, RST_EVERY_MS - (Date.now() - (_rstAt[nx] || 0)));
  _timer[nx] = setTimeout(function() { _timer[nx] = null; _flush(nx); }, Math.max(0, wait));
}

// F-230: lo que pedí de nx va en el mensaje id: se avisa a quien espera cuando esté en el disco
function _pedidoEn(nx, id) {
  var esp = _esperan[nx] || []; delete _esperan[nx];
  if (esp.length) Promise.resolve(id && typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(nx, id) : false).then(function(ok) { return ok === true; }, function() { return false; }).then(function(ok) { esp.forEach(function(r) { r(ok); }); });
}

// Paso 3: el aviso al otro (oculto; por la sesión nueva si se acaba de retirar la vieja)
function _flush(nx) {
  var need = _need[nx] ? Array.from(_need[nx]) : [];
  var since = _since[nx] || 0;
  if (!need.length && !since) return;
  _need[nx] = new Set();
  _since[nx] = 0;
  // F-230: si el pedido anterior aún no le llegó y ya pide todo esto, con ese basta (a quien no estaba le salían tres en un minuto)
  var u = _ultimo[nx];
  if (u && Math.abs(Date.now() - u.at) < PEDIDO_MS && need.every(function(id) { return u.need.indexOf(id) >= 0; }) && (!since || (u.since && u.since <= since)) && typeof window.vaultLoadMessages === 'function') {
    window.vaultLoadMessages(nx).then(function(l) { return (l || []).some(function(m) { return m && m._own === true && (m.msgId || m.messageId) === u.id && !/^(delivered|read)$/.test(m.status); }); }, function() { return false; })
      .then(function(espera) { if (espera) _pedidoEn(nx, u.id); else _pide(nx, need, since); });
    return;
  }
  _pide(nx, need, since);
}
function _pide(nx, need, since) {
  _rstAt[nx] = Date.now();
  var act = { type: 'nexo_act', act: 'e2e', st: 'rst', need: need, since: since };
  var id = _sendTextTo(nx, JSON.stringify(act), '', true);
  if (id) _ultimo[nx] = { id: id, need: need, since: since, at: Date.now() };
  _noteLoop(nx, 'le pido');
  _pedidoEn(nx, id);
  console.log('[E2E] Desatasco con ' + nx + ': le pido que reenvíe ' + need.length + ' mensaje(s) que no pude leer' + (since ? ' y lo suyo desde ' + new Date(since).toISOString().substring(11, 19) : '') + (id ? '' : ' (no salió)'));
}

// Lo que avisa el cifrado (e2e_ratchet): sesión nueva por desfase, por arrancar atrasado o recordatorio
function _onResync(e) {
  var d = (e && e.detail) || {}, nx = _normId(d.nexoId);
  if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
  var s = Number(d.since) || 0;
  if (s) _since[nx] = _since[nx] ? Math.min(_since[nx], s) : s;
  if (!_since[nx] && !(_need[nx] && _need[nx].size)) _since[nx] = Date.now() - 10 * 60000; // sin pista: los últimos 10 min
  // un recordatorio (ya había sesión nueva) no espera los 15 s: la sesión vieja sigue llegando y hay que decírselo ya
  _schedule(nx, d.why === 'recordatorio' ? 0 : 300);
  // El Wi-Fi con él se comprueba otra vez ya (con la sesión nueva); mientras, lo nuevo sale por Bluetooth/internet (lan.recheck)
  try { var bi = window.bleInterface; if (bi && bi.lan && typeof bi.lan.recheck === 'function') bi.lan.recheck(nx); } catch (e) {}
  // Sin esperar a que lo pida: lo mío desde la última vez que leí algo suyo puede no haberle llegado legible (su nativo lo confirma
  // con ✓✓ antes de poder leerlo). Va ya por la sesión nueva; si ya lo tenía, lo reconoce por el id y no lo duplica. Sirve
  // también si su build es anterior y no sabe pedirlo.
  if (d.why !== 'recordatorio') _resend(nx, [], _since[nx] || (Date.now() - 10 * 60000), false, true);
}

// Pasos 4 y 5, del lado que recibe el aviso
export function resyncOnAct(senderId, act) {
  var nx = _normId(senderId);
  if (!act || !/^nx[0-9a-z]{8}$/.test(nx)) return;
  if (act.st === 'ok') {
    console.log('[E2E] Desatasco con ' + nx + ' completo: reenvió ' + (Number(act.n) || 0) + ' mensaje(s)');
    if (Array.isArray(act.no)) rxNoVuelve(nx, act.no); // F-180
    if (Array.isArray(act.need) && act.need.length) _resend(nx, act.need, 0, false);
    return;
  }
  if (act.st !== 'rst') return; // 3067: el aviso sin más (solo e2e) servía para pasar a la sesión nueva
  _gotRst[nx] = Date.now();
  _noteLoop(nx, 'me pide');
  if (_badT[nx]) { clearTimeout(_badT[nx]); _badT[nx] = null; }
  var need = Array.isArray(act.need) ? act.need.slice(0, NEED_MAX).map(String) : [];
  _resend(nx, need, Number(act.since) || 0, true, true);
}

// F-244: de lo pedido, las copias de un MENSAJE de grupo (son ocultas, como una acción, pero si el otro no lo guardó lo pierde) → { id: 1 }.
// Lo interno del grupo (sin texto), las acciones y lo que ya borré para todos, no
function _msjsGrupo(msgs, byNeed) {
  var out = {}, por = {};
  (msgs || []).forEach(function(m) {
    var id = m && (m.msgId || m.messageId || m.id); if (!id || !byNeed[id] || m._own !== true || m.hidden !== true || !/^gm[0-9a-z]+_[0-9a-z]{8}$/.test(id)) return;
    var o = null, w = null; try { o = JSON.parse(m.content); } catch (e) {} if (!o || o.type !== 'nexo_grp' || o.q || typeof o.c !== 'string') return;
    try { w = JSON.parse(o.c); } catch (e) {} // (texto a secas: es un mensaje)
    if (w && (w.type === 'nexo_act' || w.type === 'nexo_diag' || (w.gs === 1 && !w.t))) return;
    (por[_normId(o.g)] = por[_normId(o.g)] || []).push(id); out[id] = 1;
  });
  return Promise.all(Object.keys(por).map(function(g) {
    return window.vaultLoadMessages(g).then(function(l) { (l || []).forEach(function(m) { if (m && m._own === true && m.deleted) delete out[(m.msgId || m.messageId) + '_' + por[g][0].slice(-8)]; }); }).catch(function() {});
  })).then(function() { return out; });
}

// F-230 (28-12: «reenvío 0 (13 pedidos)», sin decir de qué eran): lo pedido que no sale, por clase de id y si lo tengo → « · no salen: cs ×2 (no lo tengo)»
function _clases(need, pick, avisos, hay) {
  var n = {}; need.forEach(function(id) { if (pick.indexOf(id) >= 0) return; var k = (/^[a-z]{1,4}/.exec(id) || ['?'])[0] + (avisos[id] ? ' ya atendido' : hay[id] ? ' lo tengo' : ' no lo tengo'); n[k] = (n[k] || 0) + 1; });
  var l = Object.keys(n).map(function(k) { return k + ' ×' + n[k]; }); return l.length ? ' · no salen: ' + l.join(', ') : ''; // i18n-ok: registro
}

// nueva: acaba de cambiar la sesión (en la contestación «ok» ya no: lo que va en curso está sellado con la nueva)
function _resend(nx, need, since, reply, nueva) {
  var bi = window.bleInterface;
  if (typeof window.vaultLoadMessages !== 'function') return;
  var byNeed = {}, msgs = []; need.forEach(function(id) { byNeed[id] = 1; });
  window.vaultLoadMessages(nx).then(function(l) { msgs = l; return _msjsGrupo(l, byNeed); }).then(function(deGrupo) {
    var now = Date.now(), floor = since ? Math.max(since - SINCE_MARGIN_MS, now - WINDOW_MAX_MS) : 0;
    var pick = [], seen = {}, nWin = 0, avisos = {}, hay = {};
    (msgs || []).forEach(function(m) {
      if (m && m._own === true) hay[m.msgId || m.messageId || m.id] = 1;
      if (!m || m._own !== true || m.attQuitado) return; // D-13: su archivo ya no está aquí; volver a mandarlo acabaría en ✗
      var id = m.msgId || m.messageId || m.id;
      if (!id || seen[id]) return;
      if (typeof m.content === 'string' && m.content.indexOf('"act":"e2e"') >= 0) { avisos[id] = 1; return; } // los propios avisos, nunca
      var want = !!byNeed[id];
      if (!want && floor && (m.timestamp || 0) >= floor && m.status !== 'read' && nWin < WINDOW_MAX) { want = true; nWin++; }
      if (!want) return;
      seen[id] = 1;
      pick.push(id);
    });
    // F-230: una acción oculta con su ✓✓ ya se atendió allá (B perdió la cuenta al reiniciarse): no se manda otra vez, se le dice que no vuelve
    (msgs || []).forEach(function(m) { var id = m && (m.msgId || m.messageId || m.id); if (id && byNeed[id] && !deGrupo[id] && m._own === true && m.hidden === true && /^(delivered|read)$/.test(m.status)) avisos[id] = 1; });
    pick = pick.filter(function(id) { return !(byNeed[id] && avisos[id]); });
    // Paso 4: purga de lo viejo — envíos en curso y reanudaciones guardadas con cifrado de la sesión retirada
    var ack = bi && bi.ackSystem;
    var jobs = pick.map(function(id) {
      try { var st = ack && ack.outgoingStreams && ack.outgoingStreams.get(id); if (st) { var rej = st.reject; st.resolve = null; st.reject = null; st.abort(); ack.outgoingStreams.delete(id); if (rej) rej(Object.assign(new Error('Lo pidió otra vez: sale recién sellado'), { code: 'PEER_ABSENT' })); } } catch (e) {} // i18n-ok: registro. F-230: sin contestar, una reanudación cortada se quedaba con su sitio (hay 3) hasta reiniciar
      try { if (ack && ack._resumeQueue) ack._resumeQueue = ack._resumeQueue.filter(function(j) { return !(j.tx.transferId === id && _normId(j.cid) === nx); }); } catch (e) {} // F-230: los trozos viejos que esperaban turno volvían a salir después, y a guardarse
      try { if (ack && ack._resumeSeen) ack._resumeSeen.delete(id); if (ack && ack._resumeFail) ack._resumeFail.delete(id); } catch (e) {}
      // el ✓✓ que dio su nativo sin poder leerlo dejó el id como «ya entregado»: sin olvidarlo, el reenvío se lo salta
      try { if (ack && ack._done) ack._done.delete(id); } catch (e) {}
      try { if (bi && bi._chatPrep) bi._chatPrep.delete(id); if (ack && ack._chatPrep) ack._chatPrep.delete(id); } catch (e) {}
      var p1 = (typeof window.vaultRemoveOutgoingTransfer === 'function') ? window.vaultRemoveOutgoingTransfer(nx, id).catch(function() {}) : Promise.resolve();
      // Solo en el almacén (la burbuja sigue con su ✓✓: el usuario no ve nada); el reenvío la deja otra vez en entregado
      return p1.then(function() {
        // S-29: tampoco sigue un archivo desde lo ya cifrado (su clave está gastada allí: lo daría siempre por repetido y nunca llegaría)
        if (ack && ack._resumeOut) ack._resumeOut.delete(id);
        return typeof window.vaultBigxOutDrop === 'function' ? window.vaultBigxOutDrop(id) : null;
      }).catch(function() {}).then(function() { return typeof window.vaultPatchMessage === 'function' ? window.vaultPatchMessage(nx, id, { status: 'pending' }) : null; }).catch(function() {});
    });
    // F-82: y lo demás que quedó a medias para él (el HD de un vídeo, el respaldo): sellado con la sesión retirada, no lo abriría
    if (nueva && Date.now() - (_cortado[nx] || 0) < 30000) nueva = false; // los dos lados avisan a la vez: una sola vez
    if (nueva) _cortado[nx] = Date.now();
    if (nueva && typeof window.vaultBigxOutDropDe === 'function') jobs.push((ack && typeof ack.bigxSesionNueva === 'function' ? ack.bigxSesionNueva(nx) : Promise.resolve()).then(function() { return window.vaultBigxOutDropDe(nx); }).catch(function() {}));
    return Promise.all(jobs).then(function() {
      try { if (pick.length && bi && bi.net && typeof bi.net.calPedido === 'function') bi.net.calPedido(nx, pick, now); } catch (e) {} // F-230: la compuerta de los relés no frena lo recién sellado
      if (bi && bi._resendBackoff) bi._resendBackoff.delete(nx);
      // Paso 5: reenviar (cifra otra vez desde lo guardado: ya con la sesión nueva)
      if (pick.length && bi && typeof bi._resendPendingMessages === 'function') { try { (typeof bi._avisar === 'function' ? bi._avisar(nx, 'resync') : bi._resendPendingMessages(nx)); } catch (e) {} }
      if (nueva) window.dispatchEvent(new CustomEvent('nexo:hd:reanuda', { detail: { nexoId: nx } })); // F-82: el HD que se cortó sale otra vez, sellado de nuevo
      console.log('[E2E] Desatasco con ' + nx + ': reenvío ' + pick.length + ' mensaje(s) (' + need.length + ' pedidos' + (since ? ', y lo mío desde ' + new Date(since).toISOString().substring(11, 19) : '') + ')' + _clases(need, pick, avisos, hay));
      if (reply) {
        // «Listo»: también le pido lo que yo no pude leer de él (si había algo apuntado)
        var mine = _need[nx] ? Array.from(_need[nx]) : [];
        _need[nx] = new Set();
        // F-180: y qué de lo pedido no va a volver: un aviso mío, o algo que ya no tengo. Sin decírselo, lo pedía cada vez que le llegaba
        var no = need.filter(function(id) { return avisos[id] || (/^(msg\d|g?cs[0-9a-f]{12}$)/.test(id) && !/_hd$/.test(id) && (msgs || []).length && !hay[id]); }); // lo de un grupo no está en este chat: no se sabe
        var lista = { type: 'nexo_act', act: 'e2e', st: 'ok', n: pick.length, need: mine };
        if (no.length) lista.no = no;
        _pedidoEn(nx, _sendTextTo(nx, JSON.stringify(lista), '', true));
      }
    });
  }).catch(function(e) { console.warn('[E2E] Desatasco con ' + nx + ': no se pudo preparar el reenvío: ' + (e && e.message)); });
}

export function resyncInit() {
  if (_inited) return;
  _inited = true;
  window.addEventListener('nexo:e2e:resync', _onResync);
  window.NEXO_resyncNote = resyncNote;
  window.NEXO_resyncOnAct = resyncOnAct;
}
