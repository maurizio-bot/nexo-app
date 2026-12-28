/**
 * NEXO — Mensajes por Bluetooth, Wi-Fi e internet (métodos de BLEInterface sacados de ble_interface.js en la ronda
 * 2752, sin cambios): lo que llega (descifrar, comprobar remitente, guardar, avisar) y lo que sale (texto, archivos,
 * pendientes, reenvío al reconectar).
 */
import { sinMi } from './sin_mi.js'; import { isBlocked, puedeSalir } from './bloqueo.js'; // F-90
import { contactoBorrado } from './ble_borrado.js';
import { rxClave } from '../core/id_autor.js';
import { ocultoIntento } from '../core/late_ts.js'; // F-22
import { _netHeld, BLE_STATES, _resendWaitErr, _failStatus, _getBLEContacts, _hasNativeMethod, _hydrateAttachments, _isQuietHidden, _isResendable, _attMissDecision, _attMissCooling, _normId, _safeDispatchEvent, _safeNativeCall, _saveSeqCounter, _seqFloor, _vaultLoadMessages, _vaultUpdateMessageStatus, _tooBigForBt, _netNx, _pendMaybe } from './ble_helpers.js';
import { MAILBOX_MAX_BYTES as BLOB_MAILBOX_MAX_BYTES } from '../net/blob_mailbox.js';
import { BLE_RECEIVE_METHODS } from './ble_receive.js';
import { BLE_SEND_METHODS } from './ble_send.js';
import { BLE_BLOB_METHODS } from './ble_blobs.js';
import { BLE_CALLROUTE_METHODS } from './ble_callroute.js';
import { esperaE1, esperaReenvio } from '../core/ruta/calendario.js';
import { elegir } from '../core/ruta/elegir.js'; // (a)(1) revisora/validador 15-12: el mejor camino de un pendiente lo dice el decisor único
// (a)(1): el carril de ARCHIVO de ahora con ese contacto según el decisor único ('' si no se puede preguntar) y si no es Bluetooth
export function _carrilArchivo(ble, nexoId) {
  try { return ble && typeof ble._rutaHechos === 'function' ? String(elegir(ble._rutaHechos(nexoId), 'archivo').carril || '') : ''; } catch (e) { return ''; }
}
export function _carrilNoBt(c) { return !!c && !/^(ble|jump|buzon|PAUSADO)$/.test(c); }
// (a) 15-12: tope de la espera del paquete del protocolo 2 y su retroceso (2 → 5 → 30 min): 14 E7b, calendario común esperaE1
var UNA_MS = 5000, ESPERA_APP_MS = 30 * 60000; // F-217
var REOF_GAP_MS = 20000; // 13-12: relé → enlace directo (ver _resendPendingMessages)



const _BLE_MESSAGE_METHODS_BASE = {
  _flushAllPendingMessages() {
    var self = this;
    console.log('[BLEInterface] Flush global pending...');
    var contacts = _getBLEContacts();
    if (self.groups && typeof self.groups.miembros === 'function') self.groups.miembros().forEach(function(m) { self.groups.reenvia(m.nexoId); }); // F-84
    if (!contacts || contacts.length === 0) { console.log('[BLEInterface] No contactos'); return; }
    contacts.forEach(function(contact) {
      var nx = _normId(contact.nexoId || contact.deviceUUID);
      if (!nx) return;
      // EDC_LIMITES cambio 3 (07-12): solo se lee el historial de quien PUEDE tener algo mío pendiente (índice de pendientes,
      // vault_pend_idx.js); antes, el de todos en cada vuelta (cientos de contactos tras un EDC = leerlo todo cada vez)
      _pendMaybe(nx).then(function(tiene) {
      if (!tiene) return null;
      var getPending = (window.vaultGetPendingMessages && typeof window.vaultGetPendingMessages === 'function')
        ? window.vaultGetPendingMessages(nx)
        : _vaultLoadMessages(nx).then(function(msgs) { return msgs.filter(function(m) { return _isResendable(m, nx); }); });
      return getPending;
      }).then(function(pending) {
        if (!pending || pending.length === 0) return;
        console.log('[BLEInterface]', nx, 'tiene', pending.length, 'pending');
        // F10: al arrancar/volver, lo pendiente retoma su reintento visible (con la hora del mensaje) aunque el chat no se abra; la copia
        // oculta de un miembro (gm…_nx) retoma el del GRUPO
        try {
          if (typeof window.NEXO_envioNace === 'function') pending.forEach(function(m) {
            var id = m && (m.msgId || m.messageId); if (!id) return;
            if (m.hidden) { var gm = /^(gm[0-9a-z]+)_[0-9a-z]{8}$/.exec(String(id)), gst = gm && self.groups && self.groups.st && self.groups.st[gm[1]]; if (gst && gst.g) window.NEXO_envioNace(gst.g, gm[1], gst.t); }
            else window.NEXO_envioNace(nx, id, m.timestamp);
          });
        } catch (eN) { /* */ }
        self._noteWakePending(nx); // Build 2967 (Fase A): tocar (wake FCM) al contacto con pendientes; el tick lo quita si ya es alcanzable
        var deviceId = contact.deviceId || self._resolveDeviceIdForNexoId(nx);
        if (deviceId) {
          var state = self._getDeviceState(deviceId);
          var isReady = state.state === BLE_STATES.READY_TO_CHAT || state.state === BLE_STATES.NOTIFICATIONS_READY;
          if (isReady) { self._avisar(nx, 'vaciar_todo'); }
          else { self._markPeerLost(nx); self._wantLink(nx, { why: 'pendientes' }); }
        } else { self._markPeerLost(nx); } // escalón 3: busca su calendario si sigue en falla
      }).catch(function(e) { console.warn('[BLEInterface] Error flush', nx, e.message); });
    });
  },

  // 3008 (dueño 11-11: «me llegan notificaciones y luego entro y no hay mensajes nuevos»): avisar al nativo de los mensajes YA
  // recibidos con la app abierta, para que si el otro teléfono reenvía alguno (un envío que en su lado seguía pendiente) con esta app
  // cerrada, no salga «Mensaje nuevo» (SeenMsgs.kt). Por tandas, cada 3 s como mucho.
  _noteSeen(id, de) { // SEG-M5b: con su autor («nx…|id»)
    var self = this;
    if (!id || !_hasNativeMethod(self.nativePlugin, 'markMsgsSeen')) return;
    (self._seenQ = self._seenQ || []).push(rxClave(de, id));
    if (self._seenT) return;
    self._seenT = setTimeout(function() {
      self._seenT = null;
      var ids = self._seenQ.splice(0, self._seenQ.length);
      if (ids.length) _safeNativeCall(self.nativePlugin, 'markMsgsSeen', { ids: ids }).catch(function() {});
    }, 3000);
  },

  // 06-12 (diag. dueño 05-12 19:05: avisos de grupo sin mensaje): un sobre que, ya descifrado, resulta de control/oculto (p. ej. el
  // «mándame el estado» del grupo de builds ≤ 3224, que iba con la marca de mensaje nuevo) no es un mensaje: si el nativo ya avisó
  // «mensaje nuevo» por él (app cerrada o dormida), se quita ese aviso y no cuenta como no leído; si aún no avisó (los 4 s de
  // respaldo con la app en segundo plano), ya no avisará. Al momento, no por tandas como _noteSeen: el aviso de respaldo sale a los 4 s.
  _dropNotif(id, de, abierto) { // abierto: sobre de un puente ya abierto; avisa la app con el id del mensaje (F-254)
    if (!id || !_hasNativeMethod(this.nativePlugin, 'dropMsgNotification')) return;
    _safeNativeCall(this.nativePlugin, 'dropMsgNotification', { msgId: String(id), from: _normId(de || '') }).then(function(r) {
      if (r && r.dropped) console.log('[NOTIF] Aviso quitado: el sobre ' + id + (abierto ? ' ya lo abrió la app' : ' era de control, no un mensaje')); // i18n-ok: registro
    }).catch(function() {});
  },

  _isMsgInFlight(msgId) {
    if (!msgId) return false;
    var found = false;
    this._pendingMessageQueue.forEach(function(q) { q.forEach(function(it) { if (it.messageId === msgId) found = true; }); });
    if (found) return true;
    var ack = this.ackSystem;
    if (ack && ack.pendingAcks && ack.pendingAcks.has(msgId)) return true;
    if (ack && ack.outgoingStreams && ack.outgoingStreams.has(msgId)) return true;
    if (ack && ack.preparing && ack.preparing.has(msgId)) return true;
    if (ack && ack._chatPrep && ack._chatPrep.has(msgId)) return true;
    if (ack && ack._l2Pending && ack._l2Pending.has(msgId)) return true; // F-6: en el canal rápido del Bluetooth, o esperando su turno
    if (this.wifiDirect && this.wifiDirect.out.has(msgId)) return true;
    if (this.caminos && this.caminos.enVuelo(msgId)) return true; // B.2.10: ofrecido por un camino nuevo (Aware, punto de acceso, RFCOMM)
    // 3050 (medición de caminos): subiéndose al buzón de archivos (por un puente son decenas de segundos). Antes el reenvío de
    // pendientes lo volvía a mandar a la vez, trozo a trozo por el puente, y chocaba con su tope de eventos
    if (ack && ack._blobOutRunning && ack._blobOutRunning.has(msgId)) return true;
    // 3197 (hallazgo del ayudante de la 3193, 17-11): ya está saliendo pero aún no llegó al sistema de envío (ver _holdOut)
    if (this._outHold && this._outHold.has(String(msgId))) return true;
    return false;
  },

  // 3197 (hallazgo del ayudante de la 3193, 17-11): un archivo elegido esperaba medio segundo («margen para estabilizar radio»; más con
  // la cámara abierta o un enlace que se está conectando) antes de entrar al sistema de envío y en ese rato no contaba como en vuelo.
  // Si llegaba algo del contacto (su anuncio de rutas 'rt' → _kickPeer → reenvío de pendientes), el reenvío lo mandaba por trozos por
  // los relés y el envío original lo subía además al buzón de archivos: salía DOS veces (con datos móviles, el doble de gasto). Lo
  // mismo un texto que espera a que se cierre la cámara. Desde que empieza a salir hasta que lo toma el sistema de envío (cuyas marcas
  // siguen: flujo, cifrando, subiendo al buzón, cola) o falla, cuenta como en vuelo; si falla, el reenvío lo retoma. Devuelve el «soltar».
  _holdOut(msgId) {
    var self = this, k = String(msgId || '');
    if (!k) return function() {};
    self._outHold = self._outHold || new Map();
    self._outHold.set(k, (self._outHold.get(k) || 0) + 1);
    var held = true;
    return function() {
      if (!held) return;
      held = false;
      var n = (self._outHold.get(k) || 1) - 1;
      if (n > 0) self._outHold.set(k, n); else self._outHold.delete(k);
    };
  },

  getNextSeq() {
    // 07-12: antes de leer el contador guardado, se cuenta desde la hora (no desde 0: números repetidos)
    if (this._seqCounterLoaded === false) { var f = _seqFloor(); if (this._localSeqCounter < f) this._localSeqCounter = f; }
    this._localSeqCounter = (this._localSeqCounter + 1) >>> 0;
    _saveSeqCounter(this._localSeqCounter);
    return this._localSeqCounter;
  },

  // A3 (auditoría de caminos, 07-12): el camino DIRECTO listo de ahora con ese contacto ('lan', 'net', 'ble:<dirección>') o 'sin'
  // (sin camino directo: Jump, buzón o cola). d = el enlace ya resuelto (si no, se pregunta al resolvedor, que pregunta a elegir()).
  _resendCamino(nexoId, d) {
    if (d === undefined) { try { d = this._resolveDeviceIdForNexoId(nexoId); } catch (e) { d = null; } }
    var st = d ? this._getDeviceState(d) : null;
    if (!st || !(st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY)) return 'sin';
    var k = String(d).toLowerCase();
    return /^lan/.test(k) ? 'lan' : /^net/.test(k) ? 'net' : 'ble:' + k.replace(/[:-]/g, '');
  },

  // Grande 14 E4 L1 (14_un_decisor.md §E4, APROBADO ae0c1b6): UNA entrada para despertar al reintentador con la CAUSA anotada
  // ([AVIS], medible en el diagnóstico). Conserva el retraso de cada sitio; no junta avisos ni salta las esperas (entra por
  // `_resendPendingMessages`, que respeta _e1Wait/_kxWaitOf/backoff). Pasa al calendario en el lote final de E4.
  // (a) 15-12, punto (4): cada filtro que deja un pendiente sin salir lo dice UNA vez por id+motivo (hasta que el motivo cambie):
  // «[BLEInterface] <nx>: <id>: omitido por <motivo>». clave = parte estable del motivo (el texto puede llevar segundos).
  _omitido(nx, id, motivo, clave) {
    var m = this._omitidoVisto = this._omitidoVisto || {};
    var k = clave || motivo;
    if (m[id] === k) return;
    m[id] = k;
    var ks = Object.keys(m); if (ks.length > 500) delete m[ks[0]];
    console.log('[BLEInterface] ' + nx + ': ' + id + ': omitido por ' + motivo);
  },

  // (a) 15-12, punto (3) (diag 3434: 4 pendientes 51 h con BT listo detrás de _e1Wait «sin reintentos»): la espera del paquete del
  // protocolo 2 tiene tope. Pasados 2 min desde que se apuntó, se le vuelve a pedir (kx completo con rq) por el camino listo, con
  // retroceso 2 → 5 → 30 min (tope 30; como Signal JobManager), y un solo despertador por contacto. Nada sale sin su clave (t1/t2).
  _e1Repide(nexoId, nxKey) {
    var self = this, now = Date.now(), at = (self._e1WaitAt && self._e1WaitAt.get(nxKey)) || now;
    var a = (self._e1Ask = self._e1Ask || new Map()).get(nxKey) || { n: 0, r: Math.random() }; // r: azar estable de este contacto
    if (a.next == null) a.next = at + esperaE1(0, a.r);
    self._e1Ask.set(nxKey, a);
    if (now >= a.next) {
      var dev = null; try { dev = self._resolveDeviceIdForNexoId(nexoId); } catch (e) {}
      var st = dev ? self._getDeviceState(dev) : null;
      var listo = !!(st && (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY));
      // (a)(iii) revisora 01:30: el kx vencido se vuelve a pedir también por Wi-Fi local o internet LISTOS con él (no solo Bluetooth)
      var dk = String(dev || '');
      if (!listo && /^lan/i.test(dk)) { try { listo = !!(self.lan && self.lan.canReach(nexoId)); } catch (e) {} }
      if (!listo && /^net/i.test(dk)) { try { listo = !!(self.net && (typeof self._netLlego === 'function' ? self._netLlego(nexoId) : self.net.canReach(nexoId))); } catch (e) {} }
      if (listo && typeof self._sendKx === 'function') {
        a.n++;
        console.log('[E2E] ' + nxKey + ': sin su paquete del protocolo 2 tras ' + Math.round((now - at) / 1000) + ' s: se lo vuelvo a pedir (intento ' + a.n + ', por ' + (/^(lan|net)/i.test(dk) ? dk.slice(0, 3) : 'Bluetooth') + ')'); // i18n-ok: registro
        try { self._sendKx(dev, true, true); } catch (e) {}
      } else self._omitido(nxKey, 'e1', 'espera del paquete del protocolo 2 sin camino listo para pedirlo', 'e1_sin_camino'); // i18n-ok: registro
      a.next = now + esperaE1(a.n, a.r);
    }
    if (!a.timer) a.timer = setTimeout(function() { a.timer = null; if (self._e1Wait && self._e1Wait.has(nxKey)) self._resendPendingMessages(nexoId); else self._e1Ask.delete(nxKey); }, Math.max(1000, a.next - now + 50));
  },

  _avisar(nx, motivo, retrasoMs) {
    var self = this;
    if (!nx) return;
    try { console.log('[AVIS] nx=' + String(nx).slice(0, 12) + ' motivo=' + (motivo || '?') + (retrasoMs ? ' en=' + retrasoMs : '')); } catch (e) {}
    if (/^reintento_manual|^tirar/.test(motivo || '') && self.miembroDe(nx)) return self.groups.reenvia(nx, true); // F-84
    if (retrasoMs == null) return self._resendPendingMessages(nx); // los sitios que llamaban en el acto siguen igual (mismo turno)
    setTimeout(function() { try { self._resendPendingMessages(nx); } catch (e) { console.warn('[AVIS] ' + (motivo || '?') + ': ' + ((e && e.message) || e)); } }, retrasoMs);
  },

  // F-22: ¿señal real de vida del contacto? Enlace directo listo (el mismo hecho que usa la vuelta), oído hace poco por internet por reloj real
  // (net.oidoAhora) o con ruta viva por un vecino (relay.relayHop, anuncios de < 95 s). Salta la espera de lo oculto (late_ts.ocultoEspera).
  _contactoVivo(nx) {
    if (this._resendCamino(nx) !== 'sin') return true;
    if (this.net && typeof this.net.oidoAhora === 'function' && this.net.oidoAhora(nx)) return true;
    return !!(this.relay && typeof this.relay.relayHop === 'function' && this.relay.relayHop(nx));
  },
  // F-22: lo oculto de 24 h a 30 días que esta vuelta no sacó: siguiente intento en 10 min → 1 h → 6 h → 24 h (guardado en el mensaje)
  _ocultoSinSalir(nx, list) {
    var n = 0, now = Date.now();
    (list || []).forEach(function(m) {
      var p = ocultoIntento(m, now);
      if (!p || typeof window.vaultPatchMessage !== 'function') return;
      n++; window.vaultPatchMessage(nx, m.msgId || m.messageId || m.id, p).catch(function() {});
    });
    if (n) console.log('[BLEInterface] ' + nx + ': ' + n + ' acción(es) oculta(s) de más de 24 h sin salir: esperan más entre intentos (o a que dé señal)'); // i18n-ok: registro
  },

  // F-212: hay algo pendiente y escucha solo el teléfono. Lo que él ya tiene en su bandeja lo sube él (se mira cada 5 min como mucho); si falta algo
  // que solo puede mandar la app (un archivo que no cabe en la bandeja o que aún no se le dio), se reabre en el acto, como antes de soltar
  _pendReabre(nexoId, ids) {
    if (!ids.length) return;
    var suyos = ',' + (this._outboxSig || '') + ',', solo = ids.some(function(id) { return suyos.indexOf(',' + id + ',') < 0; });
    this.net._oidaManda('algo pendiente', !(solo && this.net.mailboxOk(nexoId))); // i18n-ok: registro
  },

  _resendPendingMessages(nexoId) {
    var self = this;
    if (!nexoId) return;
    // 3178 (ciudad 17-11): los acuses (entregado/leído) que no salieron van ya por el camino que haya con este contacto
    try { if (self.ackSystem && typeof self.ackSystem.flushReceipts === 'function') self.ackSystem.flushReceipts(nexoId, 'camino con el contacto'); } catch (e) {}
    // Ronda 2767 (revisión): una sola vuelta a la vez por contacto. Al reconectar se pedía 4–6 veces seguidas (enlace
    // listo, clave, chat abierto…) y cada vuelta mandaba su lista sin mirar las demás: un texto largo salía varias veces
    // a la vez. Si ya hay una en marcha (con avances en los últimos 30 s), se repite al acabar
    var nxKey = _normId(nexoId);
    // S-7: su clave llegó por internet y espera «Aceptar y enviar»: sin vueltas hasta ese hecho (acceptNetKey / setContactVerified)
    if (_netHeld(_getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nxKey; }))) return;
    if (self.groups && typeof self.groups.miembroDe === 'function' && self.groups.miembroDe(nxKey)) return self.groups.reenvia(nxKey); // F-84: no es contacto: solo lo del grupo
    if (contactoBorrado(self, nxKey)) return; // F-78: borrado: lo suyo espera a que se vuelva a agregar
    if ((sinMi(nxKey) || isBlocked(nxKey)) && !(self.groups && typeof self.groups._comparte === 'function' && self.groups._comparte(nxKey))) return; // F-90: espera a que me agregue (con un grupo común, la vuelta sigue: lleva lo del grupo)
    // P6: espera su paquete del protocolo 2: sin vuelta ni calendario hasta el hecho (_markProto2); el toque ya está apuntado
    if (self._e1Wait && self._e1Wait.has(nxKey) && !(self.ackSystem && typeof self.ackSystem._target === 'function' && self.ackSystem._target(null, nxKey))) {
      console.log('[BLEInterface] ' + nxKey + ': lo pendiente espera su paquete del protocolo 2'); // i18n-ok: registro
      self._e1Repide(nexoId, nxKey);
      return;
    }
    // P6c: pedí su clave y espero (5 s → 5 min con azar, _ensurePeerKey): sin vuelta hasta que pase la espera o llegue la clave (_kxGot).
    // Los avisos de camino de mientras no repiten el pedido; una sola cita al final de la espera.
    var kw = typeof self._kxWaitOf === 'function' ? self._kxWaitOf(nxKey) : null;
    if (kw && !(self.ackSystem && typeof self.ackSystem._target === 'function' && self.ackSystem._target(null, nxKey))) {
      if (!kw.timer) kw.timer = setTimeout(function() { kw.timer = null; self._resendPendingMessages(nexoId); }, kw.until - Date.now() + 50);
      return;
    }
    self._resendRun = self._resendRun || new Map();
    // 3016 (diagnóstico S23 del dueño 12-11): un camino que acepta el envío pero nunca confirma (el otro con la app dormida,
    // un enlace a medias) hacía una vuelta tras otra sin pausa: «ACK timeout 1..5/5» → «Pending fallo» → 0,3 s → «Reenviando»
    // (>16 min, una vuelta cada ~22 s). Tras una vuelta en la que TODO falló por falta de confirmación se espera 15 s, luego
    // 30, 60 y como mucho 2 min; cualquier confirmación de ese contacto (o un envío que sale bien) quita la espera.
    self._resendBackoff = self._resendBackoff || new Map();
    var bo = self._resendBackoff.get(nxKey);
    // Auditoría de caminos (07-12, hallazgo A3; tests/sim/auditcaminos.js): la espera es del CAMINO que no confirmó (bo.cam). Si ahora hay
    // otro camino directo LISTO (Wi-Fi local comprobado, otro enlace Bluetooth, internet), no se espera hasta 2 min: la vuelta sale ya y
    // empieza por UNA prueba (bo.n ≥ 1, 3058), así que no hay ráfaga. Sin camino nuevo, la espera de siempre.
    var camNuevo = bo && Date.now() < bo.until && bo.cam ? self._resendCamino(nexoId) : 'sin';
    // Z dormido (CAMBIOS 8a43f10 1–2): la pausa «dormido» es del BLUETOOTH a nx, de cualquier enlace (cam 'ble:<mac>' por prefijo: un
    // enlace aún listo no es «camino nuevo»); sin enlace directo (relé, buzón) la vuelta sale (no se recorta camino); si esa falla, su
    // propia espera (cam 'sin') la frena como siempre
    var famCam = function(c) { return /^ble/.test(String(c)) ? 'ble' : c; };
    var pasa = bo && bo.espera && self.net && self.net.mailboxOk(nxKey) ? true : bo && bo.dormido ? (famCam(camNuevo) !== 'ble' && famCam(bo.cam) === 'ble') : (camNuevo !== 'sin' && camNuevo !== bo.cam);
    if (bo && Date.now() < bo.until && !pasa) {
      if (!bo.timer) {
        console.log('[BLEInterface] ' + nxKey + ': no confirma lo reenviado; próxima vuelta en ' + Math.round((bo.until - Date.now()) / 1000) + ' s');
        bo.timer = setTimeout(function() { bo.timer = null; self._resendPendingMessages(nexoId); }, bo.until - Date.now() + 50);
      }
      return;
    }
    if (bo && Date.now() < bo.until) console.log('[BLEInterface] ' + nxKey + ': camino nuevo (' + camNuevo + ', antes ' + bo.cam + '): lo pendiente sale ya, sin esperar la pausa de ' + bo.cam); // i18n-ok: registro
    var cur = self._resendRun.get(nxKey);
    if (cur && Date.now() - cur.at < 30000) { cur.again = true; return; }
    if (self._callRadioHold(nxKey)) return; // 3058: en llamada, lo pendiente por Bluetooth espera a colgar
    // 3058 (la tablet del diagnóstico 07:28: conectada, con la app dormida y lejos): si la vuelta anterior no confirmó NADA, esta
    // empieza por UNA prueba (lo más corto, sin reanudar lo grande): si se confirma sigue todo al momento; si no, no se manda el
    // resto (antes: los 6 pendientes, uno de 55 trozos, ~1,5 min de radio por vuelta, y otra vez a los 15–120 s)
    var probe = !!(bo && bo.n >= 1), duerme = typeof self._duermeSuApp === 'function' && self._duermeSuApp(nxKey);
    var una = duerme ? { maxRetries: 0, ackMinMs: UNA_MS } : {}; // F-217: a quien duerme, lo que no confirmó sale UNA vez por vuelta (su teléfono, si puede, confirma en menos de 2 s)
    var run = { at: Date.now(), again: false, ok: 0, noAck: 0, other: 0 };
    var probe0 = probe;
    self._resendRun.set(nxKey, run);
    var finish = function() {
      if (self._resendRun.get(nxKey) !== run) return;
      self._resendRun.delete(nxKey);
      self._ocultoSinSalir(nxKey, run.ocultos); // F-22
      if (run.relay && run.ok > 0) { /* Z dormido d3: el ✓ del puente (relé) no borra la espera del camino directo */ }
      // Z dormido: solo un ✓ de su app (ok) quita la pausa; una vuelta sin nada que confirmar (buzón, nada salió) no la borra
      else if (run.ok > 0 || ((run.noAck === 0 || run.other > 0) && !((self._resendBackoff.get(nxKey) || {}).dormido))) self._resendBackoff.delete(nxKey);
      else if (run.nada) { /* F-18: dormido y sin nada pendiente: la marca sigue (lo próximo empieza por UNA prueba), sin otra vuelta ni contar fallo */ }
      else {
        var b = self._resendBackoff.get(nxKey) || { n: 0, until: 0, timer: null };
        // RADIOLLAMADA Z z1: si solo lo frenó la pausa «dormido» (DORMIDO), no cuenta como intento: n igual, la espera sigue armada
        b.n = run.dorm && !run.noAck && !run.other ? Math.max(1, b.n) : Math.min(b.n + 1, 8); b.until = Date.now() + esperaReenvio(b.n, Math.random()); b.cam = run.cam || 'sin'; // 14 E7b: espera del calendario común (deb6ecb b: n con tope)
        self._resendBackoff.set(nxKey, b);
        // Z dormido (CAMBIOS 2): la prueba no confirmó → la siguiente se arma sola (sin red ni avisos nadie más despierta la vuelta)
        if (b.dormido && !b.timer) b.timer = setTimeout(function() { b.timer = null; self._resendPendingMessages(nexoId); }, b.until - Date.now() + 50);
        // F-217: su app duerme, por ahí nadie confirma y no hay otro camino: tras dos vueltas de un envío, se espera a que despierte (_suAppVuelve). El reloj
        // largo es solo por si se pierde esa señal
        if (b.n >= 2 && run.noAck && !b.dormido && self._duermeSuApp(nxKey) && !(self.net && self.net.mailboxOk(nxKey))) {
          b.espera = true; b.until = Date.now() + ESPERA_APP_MS; if (b.timer) clearTimeout(b.timer);
          b.timer = setTimeout(function() { b.timer = null; self._resendPendingMessages(nexoId); }, ESPERA_APP_MS + 50);
          console.log('[BLEInterface] ' + nxKey + ': su app duerme y no hay otro camino: lo pendiente espera a que despierte'); // i18n-ok: registro
        }
        // 3020: síntoma para el diagnóstico automático (una vez por racha: desde la 3.ª vuelta, si algo salió y no se confirmó)
        if (b.n >= 3 && run.noAck > 0 && !b.dicho) { b.dicho = true; _safeDispatchEvent('nexo:diag:symptom', { kind: 'reenvio_sin_fin', info: nxKey + ' ' + run.noAck + ' sin confirmar, ' + b.n + ' vueltas' }); }
      }
      if (run.again) setTimeout(function() { self._resendPendingMessages(nexoId); }, 300);
    };
    var idOf = function(m) { return m.msgId || m.messageId || m.id; };
    // Fase B (2969): ¿adjunto que puede ir al buzón de archivos? (foto/vídeo/archivo con sus datos; no el «archivo grande» de Wi-Fi)
    // Vale ANTES de cargar el adjunto del disco (2970, diagnóstico del dueño: un APK de 25 MB pendiente se leía del disco en cada
    // vuelta —«leyendo lento» ×decenas— para después descartarse por tamaño): foto/vídeo/archivo, con datos (en línea o en
    // disco: attachmentRef), no «archivo grande» de Wi-Fi, y tamaño declarado dentro del tope del buzón (si no se conoce, se mira al cargar).
    var blobCandidate = function(m) {
      var t = m.attachmentType, p = m.attachmentPayload, mm = m.attachmentMeta, ref = m.attachmentRef;
      if ((!t || !p) && !ref && m.content && typeof m.content === 'string' && m.content.charAt(0) === '{') {
        try { var pr = JSON.parse(m.content); if (pr && pr.type === 'attachment') { t = pr.attachmentType; p = pr.payload; mm = pr.meta; } } catch (e) {}
      }
      // 3224: también la nota de voz (desde la 3015 se manda como archivo y al enviarla ya va al buzón de archivos; en el reenvío no)
      if (!(t && (p || ref) && !(mm && mm.big) && (t === 'image' || t === 'video' || t === 'file' || t === 'audio'))) return false;
      var size = (p && typeof p === 'string') ? p.length : (mm && Number(mm.size)) || 0;
      return !size || size <= BLOB_MAILBOX_MAX_BYTES * 4 / 3 + 8;
    };
    // Parte 3 del puente: tamaño del adjunto (para mailboxFilesOk: por un puente solo lo pequeño; 0 = no se sabe → no)
    var blobLen = function(m) {
      var p = m.attachmentPayload, mm = m.attachmentMeta;
      if (!p && m.content && typeof m.content === 'string' && m.content.charAt(0) === '{') { try { var pr = JSON.parse(m.content); if (pr && pr.type === 'attachment') { p = pr.payload; mm = pr.meta; } } catch (e) {} }
      return (p && typeof p === 'string') ? p.length : (mm && Number(mm.size)) || 0;
    };
    var getPending = (window.vaultGetPendingMessages && typeof window.vaultGetPendingMessages === 'function')
      ? window.vaultGetPendingMessages(nexoId)
      : _vaultLoadMessages(nexoId).then(function(msgs) {
          return msgs.filter(function(m) { return _isResendable(m, nexoId); });
        });
    if (self.net && self.net._oida) getPending.then(function(l) { self._pendReabre(nexoId, (l || []).map(idOf)); }, function() {}); // F-212: escucha solo el teléfono
    // No reenviar lo que sigue en vuelo en esta sesión (cola JS, ACK pendiente o stream activo); se mira antes de cargar
    // los adjuntos de disco (antes se cargaban todos en cada vuelta)
    // El camino se decide ANTES de cargar los adjuntos del disco (2970): si no hay enlace ni ruta, solo se cargan los que
    // pueden ir al buzón de archivos; lo demás queda en espera sin leer megas del disco en cada vuelta.
    var deviceId = self._resolveDeviceIdForNexoId(nexoId);
    var st = deviceId ? self._getDeviceState(deviceId) : {};
    var direct = st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY;
    run.cam = self._resendCamino(nexoId, deviceId); // A3: por qué camino sale esta vuelta (su espera, si no confirma, es de ese camino)
    // 13-12 (relé → enlace directo, diag. 13:46): con un enlace DIRECTO listo (Bluetooth, Wi-Fi local o Wi-Fi Direct; nunca internet ni
    // puente) lo mío con solo el ✓ de un relé y sin ✓✓ sale otra vez por él: lo hace el único dueño de ese reenvío (ackSystem._syncReofrecer,
    // ble_sync.js), como mucho una lectura del chat cada REOF_GAP_MS por contacto
    if (direct && deviceId && !/^(net|gw)/i.test(String(deviceId)) && self.ackSystem && typeof self.ackSystem._syncReofrecer === 'function') {
      self._reofAt = self._reofAt || new Map();
      if (Date.now() - (self._reofAt.get(nxKey) || 0) >= REOF_GAP_MS) { self._reofAt.set(nxKey, Date.now()); try { self.ackSystem._syncReofrecer(deviceId, nxKey, 'enlace'); } catch (eR) {} }
    }
    var rh = direct ? null : (self.relay && self.relay.relayHop(nexoId));
    var blobOnly = false, bridgedNet = false;
    // #dueño 09-11 (diagnóstico S24 12:15, APK de 35 MB a la tablet conectada por Bluetooth): con enlace Bluetooth DIRECTO y
    // sin Wi-Fi/internet con el contacto, un archivo que NO cabe por Bluetooth (> tope BLE en base64) NO se carga del disco.
    // Antes cada «Reenviando pending» (evento de enlace, vuelta al frente, flush) leía los 35 MB («leyendo lento (adjunto)»),
    // los sellaba y ChatStream los aplazaba igual: el teléfono arrastrándose. Queda ⏳ y lo re-rutea el evento de enlace
    // (Wi-Fi/internet), como hasta ahora. Tamaño declarado (meta.size) o el adjunto ya en memoria; si no se conoce, se carga.
    var btDirect = !!(direct && deviceId && !/^(lan|net)/i.test(String(deviceId)));
    // 2974 (diagnóstico del dueño 13:21): también por un PUENTE Jump por Bluetooth («Reenviando 1 pending para la tablet por el vivo»
    // leía los 35 MB igual): un archivo que no cabe por Bluetooth tampoco cabe por un puente Bluetooth.
    var btHop = !!(rh && rh.deviceId && !/^(lan|net)/i.test(String(rh.deviceId)));
    var betterPath = !!((self.net && typeof self.net.canReach === 'function' && (typeof self._netLlego === 'function' ? self._netLlego(nexoId) : self.net.canReach(nexoId))) || (self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(nexoId)));
    // (a)(1) (CAMBIOS revisora 01:30 + validador 01:40): «mejor camino» para un archivo que no cabe por Bluetooth lo dice `elegir(h,
    // 'archivo').carril`, no solo NET/LAN: un Wi-Fi Direct, Aware, hotspot o el internet de un puente (gw) medidos LISTOS también lo llevan.
    // Con el carril 'wd' el pendiente sale por la dirección Bluetooth y `_sendFileBest` (ble_ack_files) lo pasa a Wi-Fi Direct
    // (wd.eligible): no hace falta otro reenvío. Antes tooBigForBt lo sacaba de la lista y esperaba Wi-Fi/internet para siempre.
    var carrilArch = _carrilArchivo(self, nexoId);
    if (!betterPath && _carrilNoBt(carrilArch)) betterPath = true;
    var tooBigForBt = _tooBigForBt;
    // 3004: freno de bucle de arranque — los ids que ya murieron BIGSEND_MAX_TRIES veces enviándose no se reintentan solos
    var blockedP = (typeof window.vaultBigSendBlockedIds === 'function') ? window.vaultBigSendBlockedIds(run.cam).catch(function() { return new Set(); }) : Promise.resolve(new Set());
    getPending = Promise.all([getPending, blockedP]).then(function(pr) {
      var list = pr[0], blocked = pr[1];
      list = (list || []).filter(function(m) { return puedeSalir(nxKey, idOf(m)); }); // F-90
      list = list.filter(function(m) { if (!self._isMsgInFlight(idOf(m))) return true; self._omitido(nxKey, idOf(m), 'ya en vuelo (su envío sigue en marcha)', 'vuelo'); return false; }); // i18n-ok: registro
      // 3173 (dueño 17-11, diagnóstico S24 19:53–19:57: «Reenviando 1 pending para nx09acdb61» cada ~18 s durante 4 min sin mandar
      // nada): lo que YA se confirmó (✓✓) en esta sesión pero el almacén aún tiene pendiente se saltaba más abajo (isDone) sin
      // arreglarlo, vuelta tras vuelta, y tras reiniciar la app se mandaba otra vez. Ahora se le pone «entregado» y no cuenta.
      var ackD = self.ackSystem;
      var yaHecho = (ackD && typeof ackD.isDone === 'function') ? list.filter(function(m) { return ackD.isDone(idOf(m)); }) : [];
      if (yaHecho.length) {
        console.log('[BLEInterface] ' + nxKey + ': ' + yaHecho.length + ' pendiente(s) ya entregado(s) en esta sesión: se corrige su estado (no se reenvían)');
        yaHecho.forEach(function(m) {
          var id = idOf(m);
          _vaultUpdateMessageStatus(nexoId, id, 'delivered');
          try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(id, 'delivered'); } catch (e) {}
        });
        list = list.filter(function(m) { return yaHecho.indexOf(m) < 0; });
      }
      run.nada = (pr[0] || []).length === yaHecho.length; // F-18
      // 3033 (dueño 12-11: «me aparecieron nueve mensajes nuevos y no vi ninguno»): una acción OCULTA (estado, foto de perfil,
      // me gusta, reacción, borrar…) va «callada» (sin aviso ni toque en el otro teléfono) solo si su id está en _quietOut,
      // que vive en memoria. Al reenviarla desde la cola tras reiniciar la app ya no estaba → salía como MENSAJE NUEVO y el
      // otro teléfono avisaba «N mensajes nuevos» que al abrir no existían. Lo guardado como oculto se reenvía callado.
      self._markHiddenQuiet(list);
      run.ocultos = list.filter(function(m) { return m.hidden === true; }); // F-22: lo que esta vuelta intenta; lo que sale se quita
      if (blocked && blocked.size) {
        // (a) 15-12 (diag 3434): antes, 2 intentos muertos = «falló» para siempre (4 pendientes de 51 h con BT listo). Ahora
        // retroceso 1 → 5 → 30 min (queda ⏳ y se despierta solo al acabar la espera; un cambio de camino la salta) y el final
        // es el tope de 7 días (TTL del buzón) → «no entregado» visible (cond. t4).
        var venc = blocked.vencidos || new Set(), esp = blocked.espera || {};
        list = list.filter(function(m) {
          var id = idOf(m);
          if (!blocked.has(id)) return true;
          if (venc.has(id)) {
            self._bigBlockedNoted = self._bigBlockedNoted || new Set();
            if (!self._bigBlockedNoted.has(id)) {
              self._bigBlockedNoted.add(id);
              console.warn('[BLEInterface] ' + id + ': archivo grande sin poder enviarse en 7 días: no entregado (queda «reintentar»)');
              _vaultUpdateMessageStatus(nexoId, id, 'failed');
              try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(id, 'failed'); } catch (e) {}
            }
            return false;
          }
          var ms = esp[id] || 60000;
          self._bigPendMarc = self._bigPendMarc || new Set();
          if (!self._bigPendMarc.has(id)) { self._bigPendMarc.add(id); _vaultUpdateMessageStatus(nexoId, id, 'pending', { bajar: true }); try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(id, 'pending'); } catch (e) {} }
          self._omitido(nxKey, id, 'retroceso de archivo grande (intentos sin terminar; espera ' + Math.round(ms / 1000) + ' s o cambio de camino, por ' + (run.cam || 'sin') + ')', 'retroceso'); // i18n-ok: registro
          self._bigRetTimer = self._bigRetTimer || {};
          if (!self._bigRetTimer[id]) { // un solo despertador por id (cond. t3)
            self._bigRetTimer[id] = setTimeout(function() { delete self._bigRetTimer[id]; self._avisar(nexoId, 'retroceso_bigsend'); }, ms + 500);
          }
          return false;
        });
      }
      // 3003: un adjunto que acaba de fallar al leerse del disco se enfría (no se relee 25 MB en cada vuelta); sigue ⏳ pendiente
      var nowCool = Date.now();
      list = list.filter(function(m) { if (!(m && (m.attachmentRef || m.attachmentType) && _attMissCooling(self._attMiss, idOf(m), nowCool))) return true; self._omitido(nxKey, idOf(m), 'adjunto enfriado (falló al leerse del disco)', 'enfriado'); return false; }); // i18n-ok: registro
      // 3050: con un puente de por medio (yo sin internet propio, o él por un puente) y solo internet con él, los archivos van al
      // buzón de archivos (en paquetes por Wi-Fi Direct al puente), no trozo a trozo como mensajes por el puente
      bridgedNet = !!(direct && deviceId && /^net/i.test(String(deviceId)) && self.net && typeof self.net.viaBridge === 'function' && self.net.viaBridge(nexoId));
      if (typeof self._sinDuplicarBandeja === 'function') list = self._sinDuplicarBandeja(list, direct || !!rh || bridgedNet || !!(self.net && typeof self.net.viaBridge === 'function' && self.net.viaBridge(nexoId))); // CI 3504 (JUMPDEAD): solo cede en internet PURO; un salto por vecino (rh) o un puente Jump son del JS (sueltan puente y buzón) // F6 r2(a): lo de la bandeja nativa no se repite por relé/internet; con enlace directo nada se quita
      if (!direct && !rh) {
        // Fase B (build 2969): sin enlace ni ruta pero CON internet propio y el contacto AUSENTE → los ARCHIVOS pendientes
        // (foto/vídeo/archivo ≤ 5 MB) van al BUZÓN DE ARCHIVOS (cifrados en los relés + puntero en su buzón); el resto sigue
        // en espera (toque FCM, Fase A). Antes TODO quedaba ⏳ hasta coincidir en línea.
        var blobFits = function(m) { return blobCandidate(m) && self.net.mailboxFilesOk(nexoId, blobLen(m)); }; // parte 3: por un puente, solo lo pequeño
        blobOnly = !!(self.net && typeof self.net.mailboxFilesOk === 'function' && self.net.mailboxOk(nexoId) && !(typeof self._netLlego === 'function' ? self._netLlego(nexoId) : self.net.canReach(nexoId)) && list.some(blobFits));
        if (blobOnly) list = list.filter(blobFits);
        else if (list.length) { console.log('[BLEInterface] ' + list.length + ' pending para ' + nexoId + ': sin enlace ni ruta, quedan en espera'); self._noteWakePending(nexoId); try { self._outboxNote(nexoId); } catch (eO) {} if (self.relay) self.relay.discover(nexoId); list.forEach(function(m) { try { self._fileCitaFromMsg(nexoId, m); } catch (e) {} }); return []; }
      }
      // Parte 3 del puente (13-11): sin internet propio (solo por un puente) y sin Bluetooth/Wi-Fi con el contacto, un archivo que NO
      // pasa por el puente (más de GW_FILE_MAX_B64: vídeo, archivo grande) no se lee del disco en cada vuelta ni se intenta: queda ⏳
      // hasta tener internet propio (antes: 1 MB leído del disco cada ~20 s y la burbuja de vuelta a «enviando»). Tamaño desconocido: se intenta.
      var gwNow = !!(self.net && typeof self.net.gwOnly === 'function' && self.net.gwOnly());
      if (!gwNow && self._gwWaitSaid) self._gwWaitSaid = null; // con internet propio otra vez: la próxima vez que falte se vuelve a avisar
      if (gwNow && !btDirect && !btHop && !(self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(nexoId))) {
        var noGw = list.filter(function(m) { if (!(m && (m.attachmentRef || m.attachmentType))) return false; var n = blobLen(m); return n > 0 && !self.net.mailboxFilesOk(nexoId, n); });
        if (noGw.length) {
          self._gwWaitSaid = self._gwWaitSaid || new Set();
          var nuevos = noGw.filter(function(m) { return !self._gwWaitSaid.has(idOf(m)); });
          if (nuevos.length) console.log('[BLEInterface] ' + noGw.length + ' archivo(s) para ' + nexoId + ' no pasan por el puente (sin internet propio): esperan internet (sin leer del disco)');
          nuevos.forEach(function(m) {
            var id = idOf(m); self._gwWaitSaid.add(id);
            _vaultUpdateMessageStatus(nexoId, id, 'pending');
            try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(id, 'pending'); } catch (e) {}
          });
          list = list.filter(function(m) { return noGw.indexOf(m) < 0; });
        }
      }
      // 3053: por CUALQUIER puente Jump (también si el primer tramo es Wi-Fi: el vivo leía 75 MB del disco en cada vuelta para
      // mandarlos por el S24 y fallar después)
      if ((btDirect || btHop || !!rh) && !betterPath) {
        var grandes = list.filter(tooBigForBt);
        grandes.forEach(function(m) { self._omitido(nxKey, idOf(m), 'no cabe por Bluetooth y no hay Wi-Fi/internet/Wi-Fi Direct medido con él (camino ' + (run.cam || 'sin') + ', elegir: ' + (carrilArch || '?') + ')', 'grande_bt'); }); // i18n-ok: registro
        if (grandes.length) { console.log('[BLEInterface] ' + grandes.length + ' archivo(s) grande(s) para ' + nexoId + ' no caben por Bluetooth: esperan Wi-Fi/internet (sin leer del disco)'); list = list.filter(function(m) { return !tooBigForBt(m); }); }
      }
      // 2976: qué adjuntos se leen del disco en esta vuelta (el primer diagnóstico automático mostró 4 lecturas de ~450 ms justo
      // después de «no caben por Bluetooth» sin saber de qué archivo eran): tipo y tamaño declarado; sin nombres ni contenido.
      // 3007 (dueño 11-11, «(a)»): un archivo grande cuyo envío por internet quedó GUARDADO a medias (cifrado, en el teléfono) y que
      // ahora sale por internet NO se vuelve a leer del disco ni a cifrar: sigue con lo guardado (ble_ack.js sendFile → vaultBigxOutGet).
      // Por Wi-Fi local (más rápido) se manda como siempre. Antes cada reanudación leía los 35 MB del adjunto por el puente.
      var netOnlyX = !!(self.net && typeof self.net.canReach === 'function' && (typeof self._netLlego === 'function' ? self._netLlego(nexoId) : self.net.canReach(nexoId))) && !(self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(nexoId));
      if (netOnlyX && typeof window.vaultBigxOutHas === 'function') {
        var nX = 0;
        list = list.map(function(m) { if (m && window.vaultBigxOutHas(idOf(m))) { nX++; return Object.assign({}, m, { _bigx: true, attachmentRef: null, attachmentPayload: null }); } return m; });
        if (nX) console.log('[BLEInterface] ' + nexoId + ': ' + nX + ' archivo(s) grande(s) siguen donde iban (guardados en el teléfono, sin leer el adjunto)');
      }
      var conAdj = list.filter(function(m) { return m && !m._bigx && (m.attachmentRef || m.attachmentType); });
      if (conAdj.length) console.log('[BLEInterface] ' + nexoId + ': se cargan ' + conAdj.length + ' adjunto(s) del disco para reenviar: ' + conAdj.map(function(m) { var mm = m.attachmentMeta || {}; return (m.attachmentType || '?') + (mm.size ? ' ' + Math.round(Number(mm.size) / 1024) + ' KB' : ' ?KB') + (mm.big ? ' big' : ''); }).join(', '));
      return _hydrateAttachments(list);
    });
    getPending.then(function(pending) {
      pending = pending || [];
      if (pending.length === 0) { finish(); return; }
      var relayDst = null;
      if (!direct) {
        if (!rh) {
          console.log('[BLEInterface] ' + pending.length + ' archivo(s) pendiente(s) para ' + nexoId + ': sin enlace ni ruta, van al buzón de archivos');
          self._noteWakePending(nexoId); // Build 2967 (Fase A): lo que queda en espera entra al wake-por-pendiente (toque FCM con backoff)
          if (self.relay) self.relay.discover(nexoId);
        } else {
          deviceId = rh.deviceId;
          relayDst = _normId(nexoId); run.relay = true;
          console.log('[JUMP] Reenviando', pending.length, 'pending para', nexoId, 'por', rh.via);
          pending.forEach(function(m) { self._noteRelayedOut(m.msgId || m.messageId || m.id, relayDst); });
        }
      } else {
        console.log('[BLEInterface] Reenviando', pending.length, 'pending para', nexoId + (probe && pending.length > 1 ? ' (primero una prueba: la vuelta anterior no confirmó nada)' : ''));
        if (!probe && self.ackSystem && typeof self.ackSystem.resumeOutgoingTransfers === 'function') {
          try { self.ackSystem.resumeOutgoingTransfers(deviceId); } catch (e) {}
        }
      }
      // 3058 + F-11b2 (21-12): la prueba es el texto MÁS VIEJO sin adjunto (no lo más corto: el receptor los recibía desordenados) y
      // el resto sigue en orden de escritura; si todo lleva adjunto, va primero el más viejo
      if (probe && pending.length > 1) {
        var tsOf = function(m) { return Number(m.timestamp) || 0; };
        pending = pending.slice().sort(function(a, b) { return tsOf(a) - tsOf(b); });
        var k = pending.findIndex(function(m) { return !(m.attachmentType || m.attachmentRef); });
        if (k > 0) pending.unshift(pending.splice(k, 1)[0]);
      }
      // 3058: tras el primero de una vuelta de prueba: confirmado → sigue todo (y lo grande se reanuda); sin confirmar → se para aquí
      var probeDone = function() {
        if (!probe) return false;
        probe = false;
        if (run.ok > 0) {
          if (direct) self._resendBackoff.delete(nxKey); // Z dormido: confirmó la prueba → la reanudación con pista ya no espera
          if (direct && self.ackSystem && typeof self.ackSystem.resumeOutgoingTransfers === 'function') { try { self.ackSystem.resumeOutgoingTransfers(deviceId); } catch (e) {} }
          return false;
        }
        if (run.noAck > 0 && idx < pending.length) {
          console.log('[BLEInterface] ' + nxKey + ': no confirma ni la prueba: los otros ' + (pending.length - idx) + ' pendiente(s) esperan a la próxima vuelta (no se martilla el enlace)');
          finish();
          return true;
        }
        return false;
      };
      var idx = 0;
      function sendNext() {
        run.at = Date.now();
        if (idx >= pending.length) { finish(); return; }
        var msg = pending[idx++];
        var mid = idOf(msg);
        // Ronda 2767: se vuelve a mirar justo antes de mandarlo (otra vuelta o un envío nuevo pudo mandarlo ya)
        if (!mid || self._isMsgInFlight(mid) || (self.ackSystem && typeof self.ackSystem.isDone === 'function' && self.ackSystem.isDone(mid))) {
          sendNext();
          return;
        }
        if (blobOnly && !blobCandidate(msg)) { sendNext(); return; } // Fase B: sin enlace solo salen los archivos (al buzón de archivos)
        // 3209 (diagnóstico del Motorola 02-12 16:02, build 3205: 41 pendientes de ~240 KB por un puente Bluetooth que no confirmaba,
        // uno tras otro, ~8 s cada uno, con el contacto EN LÍNEA por internet): el camino se decidía UNA vez al empezar la vuelta y no
        // se volvía a mirar. Antes de cada mensaje que va por un puente: si ya hay camino directo (internet, Wi-Fi, Bluetooth propio)
        // se rehace la vuelta por él; si el puente acaba de quedar «sin confirmar» y no hay otro camino, lo troceado espera (abajo).
        var bridgeStalled = !!(relayDst && rh && self.relay && typeof self.relay.isBridgeStalled === 'function' && self.relay.isBridgeStalled(rh.via));
        if (relayDst && rh) {
          var dNow = self._resolveDeviceIdForNexoId(nexoId), sNow = dNow ? self._getDeviceState(dNow) : {};
          if (sNow.state === BLE_STATES.READY_TO_CHAT || sNow.state === BLE_STATES.NOTIFICATIONS_READY) {
            console.log('[JUMP] ' + nxKey + ': ya hay camino directo (' + String(dNow).substring(0, 6) + '…): lo que queda (' + (pending.length - idx + 1) + ') sale por él, no por el puente ' + rh.via); // i18n-ok: registro
            idx = pending.length; run.again = true; run.ocultos = null; finish(); self._resendBackoff.delete(nxKey);
            return;
          }
        }
        _vaultUpdateMessageStatus(nexoId, mid, 'sending');
        try {
          if (window.NEXO_updateMessageStatus) {
            window.NEXO_updateMessageStatus(mid, 'sending');
          }
        } catch (e) {}

        var attachmentType = msg.attachmentType || null;
        var attachmentPayload = msg.attachmentPayload || null;
        var attachmentMeta = msg.attachmentMeta || null;

        if ((!attachmentType || !attachmentPayload) && msg.content && typeof msg.content === 'string' && msg.content.charAt(0) === '{') {
          try {
            var parsed = JSON.parse(msg.content);
            if (parsed && parsed.type === 'attachment') {
              attachmentType = parsed.attachmentType || null;
              attachmentPayload = parsed.payload || null;
              attachmentMeta = parsed.meta || null;
            }
          } catch (e) {}
        }

        var msgSeq = (typeof msg.seq === 'number') ? msg.seq : undefined;
        var doSend;
        // Ronda 2756: archivo grande (big_file.js): el mensaje es pequeño (nombre, tamaño, clave) y va como texto; el
        // archivo va aparte por Wi-Fi. Sin clave aún se está preparando: nada que reenviar todavía.
        var bigMeta = attachmentMeta && attachmentMeta.big;
        if (bigMeta && !bigMeta.key) { sendNext(); return; }

        if (
          attachmentType &&
          (attachmentPayload || msg._bigx) &&
          !bigMeta &&
          (attachmentType === 'image' ||
           attachmentType === 'video' ||
           attachmentType === 'file' ||
           attachmentType === 'audio')   // 3015: la nota de voz se reenvía como archivo (como al enviarla)
        ) {
          if (!self.ackSystem || typeof self.ackSystem.sendFile !== 'function') {
            console.warn('[BLEInterface] AckSystem sin sendFile para pending:', mid);
            _vaultUpdateMessageStatus(nexoId, mid, 'failed');
            try {
              if (window.NEXO_updateMessageStatus) {
                window.NEXO_updateMessageStatus(mid, 'failed');
              }
            } catch (e2) {}
            sendNext();
            return;
          }
          // 3021: el puente de esta ruta no confirmó ni un trozo de un archivo hace poco (relay.bridgeStalled): el archivo NO vuelve
          // por él; va al buzón de archivos si se puede y, si no, queda ⏳ (lo de texto sigue por el puente con su custodia)
          var stalledFile = !!(relayDst && rh && self.relay && typeof self.relay.isBridgeStalled === 'function' && self.relay.isBridgeStalled(rh.via));
          if (stalledFile && !(self.net && typeof self.net.mailboxFilesOk === 'function' && blobCandidate(msg) && self.net.mailboxFilesOk(nxKey, blobLen(msg)))) {
            console.log('[JUMP] ' + mid + ': el puente ' + rh.via + ' no avanzó con archivos hace poco y no hay buzón de archivos: queda en espera');
            _vaultUpdateMessageStatus(nexoId, mid, 'pending');
            try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(mid, 'pending'); } catch (e4) {}
            sendNext();
            return;
          }
          // Ronda 2767: directo, a quién va (como al enviarlo: se cifra para él y solo sale por una conexión suya)
          var fileMeta = Object.assign(
            { type: attachmentType },
            attachmentMeta || {},
            (relayDst && !stalledFile) ? { dst: relayDst } : { to: nxKey }
          );
          var gwBlob = bridgedNet && blobCandidate(msg) && self.net.mailboxFilesOk(nxKey, blobLen(msg));
          doSend = (blobOnly || stalledFile || gwBlob)
            ? function() { // Fase B (2969): al buzón de archivos (si justo dejó de aplicar, queda pendiente)
              return self._fileToBlobMailbox(nxKey, mid, attachmentPayload, fileMeta) ||
                Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' }));
            }
            : function() {
              // 3224 (diagnóstico de la S23 17-11 20:41, nota de voz de 2,7 MB «trabada en el 15 %»): un adjunto pendiente que se
              // reenvía a un contacto EN LÍNEA solo por los relés iba como flujo por trozos (cada ventana espera su confirmación a
              // través de los relés; con su app en segundo plano no avanza): llegó a los 17 min, a 2,2 KB/s. Como al enviarlo
              // (3128), va al buzón de archivos; > 5 MB, por Tor o sin los datos en memoria, sigue el flujo por trozos.
              var viaBlobOn = (!relayDst && _netNx(deviceId)) ? self._fileToBlobMailbox(nxKey, mid, attachmentPayload, fileMeta, true) : null;
              if (viaBlobOn) return viaBlobOn;
              return self.ackSystem.sendFile(
                deviceId,
                mid,
                attachmentPayload || null,   // 3007: null = sigue con lo guardado (msg._bigx)
                fileMeta
              );
            };
          console.log('[BLEInterface] Reenviando ADJUNTO' + ((blobOnly || stalledFile || gwBlob) ? ' al buzón de archivos' : '') + ':', attachmentType, mid);
        } else {
          var txt;
          if (bigMeta) txt = JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: attachmentMeta });
          // Ronda 2767 (revisión): nota de voz, ubicación… van como texto con el adjunto dentro, como al enviarlos. El
          // historial guarda el adjunto aparte y el texto como "[adjunto]": antes llegaba ese texto, no la nota de voz
          else if (attachmentType && attachmentPayload) txt = JSON.stringify({ type: 'attachment', attachmentType: attachmentType, payload: attachmentPayload, meta: attachmentMeta || {} });
          else if (attachmentType) {
            // 2995: no se marca ✗ a la primera (puede estar a medio escribir tras un reinicio): queda ⏳ y se reintenta; solo tras 3 fallos y 5 min
            // 3063 (diagnósticos S24 3041 13-11: el APK de 25 MB del 10-11 seguía «pendiente viejo» 4117 min y se releía del disco cada
            // vez que su contacto aparecía): la cuenta de intentos vivía solo en memoria y la app se cerraba antes de juntar 3 en 5 min.
            // Ahora se guarda con el mensaje (attMissN/attMissT0): varias sesiones cortas también lo dan por ilegible.
            var memoAM = self._attMiss || (self._attMiss = {});
            if (!memoAM[mid] && Number(msg.attMissN) > 0) memoAM[mid] = { n: Number(msg.attMissN), t0: Number(msg.attMissT0) || Date.now() };
            var miss = _attMissDecision(memoAM, mid, Date.now());
            if (miss === 'wait') {
              try { if (typeof window.vaultPatchMessage === 'function') window.vaultPatchMessage(nexoId, mid, { attMissN: memoAM[mid].n, attMissT0: memoAM[mid].t0 }); } catch (e6) {}
              console.log('[BLEInterface] Adjunto pendiente sin sus datos (aún no se lee del teléfono): queda ⏳ y se reintenta', mid);
              sendNext();
              return;
            }
            console.warn('[BLEInterface] Adjunto pendiente sin sus datos (no se pudo leer del teléfono tras varios intentos): no se reenvía solo (✗, «Reintentar» a mano)', mid);
            _vaultUpdateMessageStatus(nexoId, mid, 'failed');
            // 3038: marca para no volver a leerlo del disco en cada vuelta (25 MB cada 15–60 s durante días); «Reintentar» la quita
            try { if (typeof window.vaultPatchMessage === 'function') window.vaultPatchMessage(nexoId, mid, { attMissing: true }); } catch (e5) {}
            if (self._attMiss) delete self._attMiss[mid];
            try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(mid, 'failed'); } catch (e3) {}
            sendNext();
            return;
          }
          else txt = msg.content || msg.text || '';
          // F-119: un texto que se reenvía por un enlace local también lleva su red de seguridad (como al escribirlo): si nadie lo confirma, sale
          // por el buzón. Sin esto, uno escrito justo antes de cerrarse la app solo reintentaba por el Bluetooth que no confirmaba. Los controles
          // internos de un grupo no: no hay nada que leer y despertarían al otro
          var ctlG = self.groups && typeof self.groups._callado === 'function' && self.groups._callado(txt);
          if (!relayDst && !/^(net|gw):/i.test(String(deviceId || '')) && !_isQuietHidden(msg) && !ctlG && typeof self._armDeliverySafetyNet === 'function') self._armDeliverySafetyNet(nxKey, txt, mid, msgSeq);
          // 3209: un texto troceado no vuelve por un puente que no confirmó ni un trozo hace poco (BRIDGE_STALL_MS): espera ⏳ a
          // otro camino (lo corto sigue por el puente con su custodia). Antes salía cada uno ~8 s por el mismo puente muerto.
          // 03-12 (diagnóstico de Roberto 09:03, 3211): lo mismo por un Bluetooth DIRECTO que el nativo ya soltó (_bleCongested, MTU 23 con
          // Arzel): 30 textos de ~250 KB salían uno tras otro, ~10 s cada uno, y cada uno «se rinde, queda pendiente». Esperan otro camino.
          var bleDeadNow = !relayDst && !/^(lan|net|wd)/i.test(String(deviceId)) && typeof self._bleCongested === 'function' && self._bleCongested(deviceId);
          if (bleDeadNow && txt.length > 180) {
            if (!run.deadSaid) { run.deadSaid = true; console.log('[BLEInterface] ' + nxKey + ': el Bluetooth directo quedó muerto: los textos largos esperan otro camino (no se prueban uno por uno por él)'); } // i18n-ok: registro
            _vaultUpdateMessageStatus(nexoId, mid, 'pending');
            try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(mid, 'pending'); } catch (e8) {}
            sendNext();
            return;
          }
          if (bridgeStalled && txt.length > 180) {
            if (!run.stallSaid) { run.stallSaid = true; console.log('[JUMP] ' + nxKey + ': el puente ' + rh.via + ' no confirmó hace poco: los textos largos esperan otro camino (no se prueban uno por uno por él)'); } // i18n-ok: registro
            _vaultUpdateMessageStatus(nexoId, mid, 'pending');
            try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(mid, 'pending'); } catch (e7) {}
            sendNext();
            return;
          }
          // F-150/F-178: gastó sus textos de hoy por el internet de otro: por ahí no sale. Si alguien cerca llega al contacto, por él; si no, espera ⏳.
          // PORQUÉ aquí también: escribirlo ya lo miraba (ble_send.js), pero lo que vuelve a salir iba siempre directo por internet y se quedaba
          var gwR0 = self.net && self.net.gw && self.net.gw.rec, gwR = !relayDst && /^(net|gw):/i.test(String(deviceId || '')) && gwR0;
          if (gwR && gwR.frena(mid)) {
            if (!(self.relay && self.relay.relayHop(nxKey))) {
              _vaultUpdateMessageStatus(nexoId, mid, 'pending');
              try { if (window.NEXO_updateMessageStatus) window.NEXO_updateMessageStatus(mid, 'pending'); } catch (e9) {}
              sendNext(); return;
            }
            doSend = function() { return self._sendViaRelay(nxKey, txt, mid, msgSeq); };
          } else if (
            txt.length > 180 &&
            self.ackSystem &&
            typeof self.ackSystem.sendChunkedMessage === 'function'
          ) {
            doSend = function() {
              return self.ackSystem.sendChunkedMessage(
                deviceId,
                txt,
                relayDst ? { dst: relayDst } : { to: nxKey },
                mid,
                msgSeq
              );
            };
          } else if (self.ackSystem) {
            // F-217: su app duerme y la vuelta anterior no confirmó nada por el enlace local: ya, a su buzón de internet
            var aBuzon = !relayDst && duerme && probe0 && self.net && self.net.mailboxOk(nxKey) && !(gwR0 && gwR0.frena(mid));
            doSend = function() {
              return self.ackSystem.sendWithRetry(
                aBuzon ? 'net:' + nxKey : deviceId,
                txt,
                mid,
                msgSeq,
                relayDst ? { dst: relayDst } : Object.assign({ to: nxKey }, una)
              );
            };
          } else {
            doSend = function() {
              return self._sendMessageNative(
                deviceId,
                txt,
                mid,
                msgSeq
              );
            };
          }
        }

        // 3004: un intento grande se anota ANTES (llega al disco) y se borra al terminar sin morir (freno de bucle de arranque)
        var bigTry = ((typeof attachmentPayload === 'string' && attachmentPayload.length > 2000000) || !!msg._bigx) && typeof window.vaultBigSendBegin === 'function';
        var endTry = function() { if (bigTry && typeof window.vaultBigSendEnd === 'function') window.vaultBigSendEnd(mid).catch(function() {}); };
        (bigTry ? window.vaultBigSendBegin(mid, run.cam).catch(function() {}).then(function() { return doSend(); }) : doSend())
          .then(function(v) { endTry(); return v; }, function(err) { endTry(); throw err; })
          .then(function() {
            console.log('[BLEInterface] Pending OK:', mid);
            if (self._omitidoVisto) delete self._omitidoVisto[mid];
            run.ok++; run.ocultos = (run.ocultos || []).filter(function(m) { return idOf(m) !== mid; });
            probeDone();
            _vaultUpdateMessageStatus(nexoId, mid, 'sent');
            try {
              if (window.NEXO_updateMessageStatus) {
                window.NEXO_updateMessageStatus(mid, 'sent');
              }
            } catch (e) {}
            sendNext();
          })
          .catch(function(e) {
            console.warn('[BLEInterface] Pending fallo:', mid, e.message);
            // 3328 (diagnóstico automático de Roberto 3146, 24-11 10:42–10:44: «Rechazado por los relés: rate-limited» cada ~12 s, un sobre
            // nuevo por vuelta): que los relés limiten también pide esperar entre vueltas (15 s → 2 min), como lo que no confirma
            if (e && e.code === 'DORMIDO') run.dorm = (run.dorm || 0) + 1; else if (_resendWaitErr(e)) run.noAck++; else run.other++; // z1: la pausa no es intento
            if (probeDone()) return;
            // No marcar failed de forma agresiva si es transitorio
            var isTransient = /timeout|abort|network|disconnected|not ready|busy|interrupted|temporary/i.test(e.message || '') || _failStatus(e) !== 'failed'; // 3211: también «ya en el buzón de internet»
            if (!isTransient) {
              _vaultUpdateMessageStatus(nexoId, mid, 'failed');
              try {
                if (window.NEXO_updateMessageStatus) {
                  window.NEXO_updateMessageStatus(mid, 'failed');
                }
              } catch (e2) {}
            }
            sendNext();
          });
      }
      sendNext();
    }).catch(function(e) {
      console.warn('[BLEInterface] Error cargando pending:', e.message);
    });
  }
};
// Reestructuración 15-11: BLE_MESSAGE_METHODS = estos métodos + los de ble_receive.js, ble_send.js, ble_blobs.js, ble_callroute.js (mismos nombres, mismo objeto).
export const BLE_MESSAGE_METHODS = Object.assign({}, _BLE_MESSAGE_METHODS_BASE, BLE_RECEIVE_METHODS, BLE_SEND_METHODS, BLE_BLOB_METHODS, BLE_CALLROUTE_METHODS);



