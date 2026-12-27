import { corta } from './corta.js'; // F-167
import { idDeAqui, rxClave, _deQuien } from '../core/id_autor.js';
import { XS_MAX } from './adj_opciones.js';
import { camDe } from '../core/ruta/etapas_archivo.js'; // M1 (paquete multimedia): camino del envío en el progreso
import { MAX_CHUNKS, MAX_CHUNK_CHARS, MAX_BUF_CHARS, MAX_BUFS_PER_DEVICE, MAX_DEV_CHARS, MAX_ALL_CHARS, MAX_BUFS_TOTAL, _chunkBad, _isNetDevice, _nxOf, _assemblyTimeoutFor, NACK_INTERVAL_MS, _bigxBlk, _bigxMinChunks, _bigxFullBlock, ACK_EVERY, ACK_DEBOUNCE_MS, NET_TOR_PREFER_CHUNKS, COMPLETED_TTL_MS, _isFenixTx, _isLanDevice, _compressRanges, PROTOCOL_VERSION, _decompressRanges, _normId, _maxSeqFromPeer, _ctEq, _normMac } from './ble_ack_shared.js';
import { _isBLEContact } from './ble_helpers.js'; import { trozoMudo } from './bloqueo.js'; import { evidTrozo } from './evidencia.js';
import { e2eAckTag } from '../vault/e2e_crypto.js';
import { rxTandaListo } from './rx_disco.js'; // F-37
import { e1Retired } from '../vault/e2e_proto.js'; // P5·S5 (#13): «sr» sin firma solo antes del corte
import { soLee } from './sello_oculto.js';
import { SYNC_X } from './ble_sync.js'; // S2/S3 (07-12): versión de la sincronía
import { afterArrivals } from './llegadas.js'; // dueño 09-12: la sincronía arranca después de que entre lo recibido
// palomitas (k) (diag. dueño 14-12 20:25 UTC, S23: «sin firma válida o vencida (vencida o desconocida)» y la sincronía no converge): el
// número del pedido vivía 2 min y solo en memoria; la respuesta por relés llega más tarde o tras reiniciar/actualizar la app. La frescura
// la da el número de UN SOLO USO firmado (como un reto de TLS/Noise), no un reloj corto: se guarda en disco 24 h y se borra al usarlo.
var FXS_MAX_CHUNKS = 300; // F-82: un medio del respaldo (medItemMax) sellado no pasa de aquí
var SS_TTL = 24 * 3600 * 1000, SS_KEY = 'nexo_ss_nonces_v1';
function _ssLoad(self) {
  if (self._ssNonces) return;
  self._ssNonces = new Map(); if (!self._ssUsed) self._ssUsed = new Map();
  try {
    var o = JSON.parse((window.localStorage && window.localStorage.getItem(SS_KEY)) || '{}'), now = Date.now();
    Object.keys(o.p || {}).forEach(function(k) { var l = (o.p[k] || []).filter(function(w) { return w && typeof w.n === 'string' && now - w.at <= SS_TTL; }).slice(-8); if (l.length) self._ssNonces.set(k, l); });
    Object.keys(o.u || {}).forEach(function(k) { if (!self._ssUsed.has(k)) self._ssUsed.set(k, (o.u[k] || []).slice(-16)); });
  } catch (e) {}
}
function _ssSave(self) {
  try { var p = {}, u = {}; (self._ssNonces || new Map()).forEach(function(v, k) { p[k] = v; }); (self._ssUsed || new Map()).forEach(function(v, k) { u[k] = v; }); window.localStorage.setItem(SS_KEY, JSON.stringify({ p: p, u: u })); } catch (e) {}
}
// Métodos de BleAckSystem: RECEPCIÓN: trozos que llegan, armado, NACK y ack de bloque, sincronía de sesión.
// Reestructuración 15-11: movidos TAL CUAL desde ble_ack.js; ble_ack.js los une a la clase (como métodos normales).
// (e) 08-12: memoria que tienen los mensajes a medias (los trozos guardados, `mem`) de un enlace y de todos
function _bufMem(self, deviceId) {
  var dev = 0, all = 0;
  self.incomingBuffers.forEach(function(b) { if (!b) return; var m = b.mem || 0; all += m; if (deviceId !== null && b.deviceId === deviceId) dev += m; });
  return { dev: dev, all: all };
}
// E1b del cambio de caminos (CAMBIO_CAMINOS_PLAN §1): parte de los trozos que faltaron al recibir por Bluetooth (huecos del NACK / mayor
// índice), solo para el diagnóstico de calidad (calidad_live.js). Wi-Fi e internet tienen su propia medida.
function _calidadPerdida(self, deviceId, senderId, frac) {
  try {
    if (_isNetDevice(deviceId) || /^lan/i.test(String(deviceId || ''))) return;
    var nx = _nxOf(senderId), q = self.ble && self.ble.calidad;
    if (nx && q && typeof q.perdidaBle === 'function') q.perdidaBle(nx, frac);
  } catch (e) {}
}

// De quién es un trozo: lo que dice el primero o, sin decirlo, el contacto de ese enlace
function _rxQuien(ack, from, deviceId) {
  if (from) return _deQuien({ fr: from });
  var b = ack.ble; try { return _deQuien({ fr: (b && typeof b._resolveNexoId === 'function' && b._resolveNexoId(deviceId)) || '' }); } catch (e) { return ''; }
}
export const ackIncoming = {
  processIncomingFragment(dataObj) {
    try {
      var deviceId = dataObj.deviceId;
      var content = dataObj.content;
      var msg = JSON.parse(content);
      var type = msg.t || msg.type;
      if (type === 'ba' || type === 'block_ack') { this._handleBlockAck(msg, deviceId); return true; }
      if (type === 'ack' || type === 'read_receipt') { this.processIncomingAck(content, deviceId); return true; }
      if (type === 'acks') { this.processAckBatch(msg, deviceId); return true; } // esperas eternas, punto 4: varios acuses en un paquete
      if (type === 'n') { this._handleNack(msg, deviceId); return true; }
      if (type === 'a') { this._handleLegacyChunkAck(msg, deviceId); return true; }
      if (type === 'ss') { this._handleSessionSync(deviceId, msg); return true; }
      if (type === 'sr') { this._handleSessionSyncResponse(deviceId, msg); return true; }
      if (type === 'sd') { this._handleSyncDiff(deviceId, msg); return true; } // S1: sincronía por tramos (ble_sync.js)
      if (type === 'c' || type === 'f') {
        this._handleIncomingChunk(deviceId, msg, type, dataObj.ts, dataObj.entero, dataObj.at, dataObj.medio);
        return true;
      }
      if (type === 'fm' || type === 'fd') {
        console.warn('[BleAckSystem] Ignorando chunk nativo obsoleto:', type);
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  },
  // rxTs: cuándo llegó este trozo (con la app cerrada, cuándo lo guardó la parte nativa)
  // guardado: el nativo lo tiene ENTERO en su buzón y ya lo confirmó (F-37): no se puede descartar esperando un reenvío
  // at (F-168): cuándo lo mandó el otro (internet); sin él, ahora. medio: el nativo solo tiene parte de ese intento
  _handleIncomingChunk(deviceId, msg, type, rxTs, guardado, at, medio) {
    var self = this;
    var msgId = msg.m || msg.msgId;
    var idx = (typeof msg.i === 'number') ? msg.i : msg.idx;
    var total = (typeof msg.n === 'number') ? msg.n : msg.total;
    var data = msg.d || msg.data;
    var from = msg.fr || msg.from;
    var seq = (typeof msg.seq === 'number') ? msg.seq : 0;
    if (!msgId || !Number.isInteger(idx) || !Number.isInteger(total)) return; // revisión 24-11: enteros (no 1.5, NaN ni Infinity)
    if (data != null && typeof data !== 'string') return;                    // revisión 24-11: el trozo es texto
    if (data && data.length > MAX_CHUNK_CHARS) return;                        // revisión 24-11: ningún trozo legítimo es tan grande
    if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(String(msgId)) || idDeAqui(msgId)) return; // auditoría 23-11 (I-X1): id elegido por quien manda
    if (total <= 0 || idx < 0 || idx >= total) return;
    // Robustez (auditoría 2804): un 'n' (total) desproporcionado haría que el block-ack / NACK recorrieran miles de
    // millones de índices en el hilo principal (congelación de la interfaz → ANR). Por encima de MAX_CHUNKS es un
    // ataque: se ignora. Esto también acota idx (idx<total), así que corta el array de huecos de más abajo.
    if (total > MAX_CHUNKS) return;
    var abierto = self.incomingBuffers.get(msgId), deAntes = abierto && abierto.meta && abierto.meta.fr;
    if (trozoMudo(from || deAntes || self._resolveNexoId(deviceId), msg, self.ble && self.ble.localNexoId)) { if (abierto) self.dropAssembly(msgId); evidTrozo(self, from || deAntes || self._resolveNexoId(deviceId), msg, deviceId, rxTs); return; } // F-90, F-91
    // Trozo dañado por el camino: se ignora (queda como hueco y se vuelve a pedir)
    if (_chunkBad(msg)) {
      self.stats = self.stats || {}; self.stats.badChunks = (self.stats.badChunks || 0) + 1;
      console.warn('[BleAckSystem] Trozo ' + idx + ' de ' + msgId + ' dañado: se vuelve a pedir');
      // Se pide ya (sin esperar a notar el hueco): el emisor lo reenvía enseguida
      if (!self.completedMessages.get(msgId)) self._sendNack(deviceId, msgId, [idx]);
      return;
    }
    if (!self.incomingBuffers.has(msgId) && self.completedMessages.get(msgId) && typeof self.syncBypassDedup === 'function') self.syncBypassDedup(msgId, self.completedMessages.get(msgId).de); // S1
    // SEG-M5b: «ya lo tengo» vale para lo de ESE autor. Solo el primer trozo dice de quién es: de los demás, sin reensamblado abierto, se
    // sabe por el enlace; si tampoco, se le pide el primero (abajo, «missing»)
    var completed = self.completedMessages.get(msgId), quien = _rxQuien(self, from, deviceId);
    if (completed && completed.de && !completed.relayDev && completed.de !== quien && !(completed.dev && self._sameLinkPeer(completed.dev, deviceId) && !/^nx/.test(quien))) completed = null;
    // Seguridad 07-12: un flujo de paso (Jump) ya completo solo se da por repetido si vuelve por el mismo enlace; otro teléfono con el
    // mismo msgId (en claro) se recibe entero y el puente compara su huella (ble_relay_seen.js): antes un falso adelantado hacía que al
    // real se le diera la custodia sin guardarlo
    if (completed && completed.relayDev && !self._sameLinkPeer(completed.relayDev, deviceId)) completed = null;
    // F-230: ni si es otro intento (otra marca): puede venir sellado de nuevo porque el anterior no se pudo guardar allá. Contestar «ya lo
    // tengo» lo tiraba, y el puente seguía con la copia vieja, que ya nadie puede abrir
    if (completed && completed.relayDev && completed.intentos && completed.intentos.indexOf(msg.a || '') < 0) completed = null;
    if (completed) {
      // Ronda 2767: mientras se descifra no se confirma (si no se puede descifrar, el emisor no lo da por entregado)
      if (!completed.pending) {
        rxTandaListo(self.ble, msgId, true); self._sendFinalAck(deviceId, msgId, total);
        // F-70: si pregunta otra vez por el primero, su ✓✓ firmada se perdió (con la app cerrada, el otro solo se fía de esa)
        if (idx === 0 && !completed.relayDev && !msg.dt && msg.q !== 1) self.sendAck(deviceId, msgId);
      }
      return;
    }
    // P6 (dueño 01-11): el MISMO mensaje ya llegó ENTERO por otro camino (internet/Jump/BLE corto; dedup central
    // _receivedMessageIds). No reabrir un reensamblado BLE con trozos tardíos que nunca completaría: acusar recibo (que el
    // emisor pare) y salir. Cubre el orden «internet antes, trozos BLE después»; el buffer ya a medias lo cierra dropAssembly.
    if (self.ble && self.ble._receivedMessageIds && self.ble._receivedMessageIds.has(rxClave(quien, msgId))) {
      var rxW = self.ble._rxDurable && self.ble._rxDurable.get(rxClave(quien, msgId)); // S-29: aún se está guardando: espera al disco
      rxTandaListo(self.ble, msgId, true);
      if (rxW) rxW.then(function(ok) { if (ok) self._sendFinalAck(deviceId, msgId, total); }); else self._sendFinalAck(deviceId, msgId, total);
      return;
    }
    var buf = self.incomingBuffers.get(msgId);
    if (buf && buf._loading) return;   // 3007: se está trayendo del teléfono lo ya recibido para juntarlo
    // F-168: medio intento guardado por el nativo no tira lo que ya tengo de otro igual o más nuevo (el relé no lo repite)
    if (medio) {
      var tengo = buf || (_isNetDevice(deviceId) && !self._bigxAjeno(self._bigxIn.get(msgId), deviceId) && self._bigxIn.get(msgId)); // o a medias en el disco
      if (tengo && ((msg.a || '') !== (tengo.a || '') || total !== tengo.total) && at <= (tengo.at || 0)) return;
    }
    // 3007: archivo grande por internet a medias guardado en el teléfono (p. ej. tras reiniciarse la app) → seguir donde iba
    if (!buf && type !== 'c' && _isNetDevice(deviceId)) buf = self._bigxRestore(deviceId, msgId, msg, total);
    // M1b (06-12): el primer trozo de un intento que SIGUE (ro = desde qué carácter, ra = la marca del intento que tengo a medias): lo
    // que ya tenía de corrido se guarda y el intento nuevo solo trae lo que falta. Si no cuadra (no tengo ese intento, otra marca, o pide
    // más de lo que tengo de corrido), sin lo de antes no se podría juntar: se le pide que empiece DE CERO (z:1).
    var carry = null;
    if (idx === 0 && msg.ro !== undefined && !(buf && (msg.a || '') === (buf.a || ''))) {
      // T-GR3: lo que llegó por internet está por bloques en el disco (trozo null): se trae y se vuelve a mirar. Antes contaba como que no lo tenía
      if (buf && Number.isInteger(msg.ro) && msg.ro > 0 && msg.ra === (buf.a || '') && self._bigxEnDisco(buf, msgId).length) {
        buf._loading = true;
        self._bigxTrae(buf, msgId).then(function() {
          buf._loading = false;
          if (self.incomingBuffers.get(msgId) === buf) self._handleIncomingChunk(deviceId, msg, type, rxTs, guardado, at, medio);
        }, function() { buf._loading = false; });
        return;
      }
      var pre0 = (buf && Number.isInteger(msg.ro) && msg.ro > 0 && msg.ra === (buf.a || '')) ? self._contiguousText(buf) : null;
      if (pre0 !== null && msg.ro <= pre0.length) carry = pre0.substring(0, msg.ro);
      else {
        console.warn('[BleAckSystem] ' + msgId + ': quiere seguir desde ' + Math.round((Number(msg.ro) || 0) / 1365) + ' KB pero no tengo eso de corrido: que empiece de cero');
        if (buf) { if (buf.assemblyTimer) clearTimeout(buf.assemblyTimer); if (buf.ackTimer) clearTimeout(buf.ackTimer); self.incomingBuffers.delete(msgId); self._bigxForget(msgId, deviceId); }
        self._sendNack(deviceId, msgId, [0], true);
        return;
      }
    }
    // Ronda 2767: otro intento del mismo mensaje (marca 'a' distinta: cifrado otra vez, distinto). Sus trozos no se
    // mezclan con los del anterior (antes salía ilegible y se perdía): si el anterior está parado, se empieza de nuevo
    if (buf && (msg.a || '') !== (buf.a || '')) {
      if (Date.now() - (buf.lastActivity || 0) < 4000 && msg.rs !== 1 && !guardado) return;
      // M1b: un trozo que NO es el primero del intento nuevo no tira lo que tengo (el primero puede decir «sigue desde»): se pide el primero
      if (idx !== 0 && buf.received > 0) {
        if (!buf._nack0At || Date.now() - buf._nack0At > NACK_INTERVAL_MS) { buf._nack0At = Date.now(); self._sendNack(deviceId, msgId, [0]); }
        return;
      }
      console.warn('[BleAckSystem] ' + msgId + ': llega otro intento: se empieza de nuevo');
      if (buf.assemblyTimer) clearTimeout(buf.assemblyTimer);
      if (buf.ackTimer) clearTimeout(buf.ackTimer);
      self.incomingBuffers.delete(msgId);
      self._bigxForget(msgId, deviceId);   // 3007: lo guardado era de otro intento
      buf = null;
    }
    // Ronda 2758: el mismo mensaje llega por otro camino troceado distinto (el puente Jump lo empezó y se cortó, y el
    // emisor lo manda directo): si lo que había a medias está parado, se empieza con el nuevo (antes se mezclaban los
    // trozos y no se completaba nunca); si los dos siguen activos, se sigue con el primero
    if (buf && buf.total !== total) {
      // 3080: rs:1 = el emisor dejó el intento anterior a propósito (cambio de camino): no hay dos envíos vivos, se empieza ya
      if (Date.now() - (buf.lastActivity || 0) < 4000 && msg.rs !== 1 && !guardado) return;
      console.warn('[BleAckSystem] ' + msgId + ' llega troceado distinto (' + buf.total + ' → ' + total + ' trozos): se empieza de nuevo');
      if (buf.assemblyTimer) clearTimeout(buf.assemblyTimer);
      self.incomingBuffers.delete(msgId);
      self._bigxForget(msgId, deviceId);   // 3007
      buf = null;
    }
    if (!buf && idx !== 0) {
      var missing = [];
      for (var i = 0; i <= Math.min(idx, total - 1); i++) missing.push(i);
      self._sendNack(deviceId, msgId, missing);
      return;
    }
    if (!buf) {
      // Revisión 24-11: de un mismo enlace, como mucho MAX_BUFS_PER_DEVICE mensajes a medias a la vez (el resto se vuelve a pedir después)
      var open = 0; self.incomingBuffers.forEach(function(b) { if (b && b.deviceId === deviceId) open++; });
      // (e) 08-12: tampoco más de MAX_BUFS_TOTAL a medias en total, ni uno nuevo si la memoria de los a medias ya está al tope
      if (open < MAX_BUFS_PER_DEVICE && (self.incomingBuffers.size >= MAX_BUFS_TOTAL || _bufMem(self, deviceId).dev >= MAX_DEV_CHARS || _bufMem(self, null).all >= MAX_ALL_CHARS)) open = MAX_BUFS_PER_DEVICE;
      if (open >= MAX_BUFS_PER_DEVICE) {
        if (!self._tooManySaid || Date.now() - self._tooManySaid > 60000) { self._tooManySaid = Date.now(); console.warn('[BleAckSystem] Demasiados mensajes a medias desde un mismo enlace: se ignoran los nuevos por ahora'); }
        return;
      }
      var resolvedType = msg.tp || msg.type || (type === 'f' ? 'file' : null);
      var resolvedFrom = from || msg.fr || 'unknown';
      buf = {
        chunks: new Map(), total: total, t0: Date.now(), // 3081: t0 = llegó el primer trozo (velocidad de recepción)
        meta: {
          f: msg.f || 'NEXO', nf: msg.nf,
          fr: resolvedFrom,
          senderNexoId: resolvedFrom,
          fromNexoId: resolvedFrom,
          ts: msg.ts || Date.now(),
          // Ronda 2767 (revisión): la hora del mensaje en este teléfono es la de su llegada (la del primer trozo), como la
          // de un texto corto. Antes un texto largo o un archivo llevaba la hora del otro teléfono al mandarlo: con los
          // relojes desfasados (lo normal sin red) o al reenviarse, salían desordenados con los textos cortos
          rxTs: (typeof rxTs === 'number' && rxTs > 0) ? rxTs : Date.now(),
          seq: seq,
          type: resolvedType,
          name: msg.fn || msg.name,
          mime: msg.mt || msg.mime,
          size: msg.fs || msg.size,
          format: msg.ft || msg.format,
          duration: (typeof msg.du === 'number' && msg.du > 0 && msg.du < 86400) ? msg.du : undefined, // 3015: nota de voz
          mimeType: (typeof msg.am === 'string' && /^audio\/[a-z0-9.+-]+(;[ a-z0-9=.,"-]*)?$/i.test(msg.am) && msg.am.length < 80) ? msg.am : undefined,
          width: msg.w || msg.width,
          height: msg.h || msg.height,
          hdFor: msg.hf || null,
          preview: msg.pv === 1,
          once: msg.o1 === 1, // #94 «ver una vez»

          thumb: msg.th || null,
          pages: msg.pg || null,
          caption: (typeof msg.cp === 'string' && msg.cp) ? corta(msg.cp, 1000) : undefined, // 3242: comentario
          xs: (typeof msg.xs === 'string' && msg.xs.length < XS_MAX) ? msg.xs : undefined, // 4A (23-11): comentario y «ver una vez», sellados
          dst: msg.dt || null, so: soLee(msg),
          hp: msg.hp || 0
        },
        received: 0, deviceId: deviceId, lastActivity: Date.now(), at: at || Date.now(),
        isChat: type === 'c', nackSent: false, a: msg.a || ''
      };
      self.incomingBuffers.set(msgId, buf);
      if (carry !== null) { buf.pre = carry; buf.mem = carry.length; console.log('[BleAckSystem] ' + msgId + ': sigue por otro camino desde ' + Math.round(carry.length / 1365) + ' KB que ya tenía (no empieza de cero)'); } // M1b
      // #129 (dueño 31-10): recibir un respaldo FÉNIX de fondo tampoco debe parar el escaneo de contactos.
      if (!buf.isChat && buf.meta.type !== 'fenix' && !_isNetDevice(deviceId) && self.ble && typeof self.ble._stopAutoScan === 'function') self.ble._stopAutoScan();
      buf.assemblyTimer = setTimeout(function() {
        if (self.incomingBuffers.has(msgId)) {
          console.warn('[BleAckSystem] Assembly timeout msgId=' + msgId);
          self._reportIncomingProgress(msgId, self.incomingBuffers.get(msgId), 'failed');
          self.incomingBuffers.delete(msgId);
        }
      }, _assemblyTimeoutFor(_isNetDevice(deviceId), buf.isChat, buf.total));
    }
    if (!buf.chunks.has(idx)) {
      // (e) 08-12: si no cabe en lo que pueden tener en memoria los a medias de ese enlace o de todos, el trozo no se guarda (hueco que se
      // vuelve a pedir cuando haya sitio): nadie llena la memoria abriendo muchos mensajes desde muchos enlaces
      if (data && data.length) {
        var bm = _bufMem(self, deviceId);
        if (bm.dev + data.length > MAX_DEV_CHARS || bm.all + data.length > MAX_ALL_CHARS) {
          if (!self._memFullSaid || Date.now() - self._memFullSaid > 60000) { self._memFullSaid = Date.now(); console.warn('[BleAckSystem] Memoria de mensajes a medias al tope (' + (bm.dev > MAX_DEV_CHARS - data.length ? 'de este enlace' : 'de todos') + '): el trozo se pedirá otra vez'); }
          return;
        }
      }
      // Revisión 24-11: tope de lo que un mismo mensaje guarda en memoria; pasarlo = ataque: se tira el mensaje entero
      buf.mem = (buf.mem || 0) + (data ? data.length : 0);
      if (buf.mem > MAX_BUF_CHARS) {
        console.warn('[BleAckSystem] ' + msgId + ': pasa del tope de memoria por mensaje: se descarta');
        if (buf.assemblyTimer) clearTimeout(buf.assemblyTimer);
        if (buf.ackTimer) clearTimeout(buf.ackTimer);
        self.incomingBuffers.delete(msgId);
        self._bigxForget(msgId, deviceId);
        return;
      }
      buf.chunks.set(idx, data || '');
      buf.received++;
      if (typeof buf.maxIdx !== 'number' || idx > buf.maxIdx) buf.maxIdx = idx;
      buf.lastActivity = Date.now();
      if (buf.assemblyTimer) clearTimeout(buf.assemblyTimer);
      buf.assemblyTimer = setTimeout(function() {
        if (self.incomingBuffers.has(msgId)) {
          console.warn('[BleAckSystem] Assembly timeout msgId=' + msgId);
          self._reportIncomingProgress(msgId, self.incomingBuffers.get(msgId), 'failed');
          self.incomingBuffers.delete(msgId);
        }
      }, _assemblyTimeoutFor(_isNetDevice(deviceId), buf.isChat, buf.total));
    }
    self._bigxMaybeSave(deviceId, msgId, buf, idx);   // 3007
    var senderId = from || (buf.meta && buf.meta.fr) || 'unknown';
    if (buf.received >= buf.total) {
      if (!buf.lastNackAt) _calidadPerdida(self, deviceId, senderId, 0); // E1b: llegó entero sin pedir nada = sin pérdida
      if (buf.assemblyTimer) clearTimeout(buf.assemblyTimer);
      if (buf.ackTimer) { clearTimeout(buf.ackTimer); buf.ackTimer = null; }
      self._assembleAndDispatch(buf, deviceId, senderId, msgId);
      return;
    }
    // v3.3.0: ack agrupado (antes uno por trozo: saturaba la cola nativa de 80 ms por notify)
    self._scheduleBlockAck(deviceId, msgId, buf);
    self._reportIncomingProgress(msgId, buf);
    // v3.3.0: NACK solo de huecos reales (por debajo del mayor índice recibido). Antes incluía todos
    // los trozos futuros ("2-767") y el emisor los reenviaba todos: tormenta de retransmisiones.
    var gaps = self._findGaps(buf);
    var now = Date.now();
    if (gaps.length > 0 && (!buf.lastNackAt || now - buf.lastNackAt > NACK_INTERVAL_MS)) {
      buf.lastNackAt = now;
      self._sendNack(deviceId, msgId, gaps);
      _calidadPerdida(self, deviceId, senderId, gaps.length / Math.max(1, buf.maxIdx));
    }
  },
  // ── 3007: recepción de archivos grandes por internet que sigue donde iba (bloques en el teléfono) ──
  _bigxLoadIndex(n) {
    var self = this;
    try {
      if (typeof window !== 'undefined' && typeof window.vaultBigxInIndex === 'function') {
        window.vaultBigxInIndex().then(function(m) { Object.keys(m || {}).forEach(function(k) { if (!self._bigxIn.has(k)) self._bigxIn.set(k, m[k]); }); }).catch(function() {});
      } else if (n < 20) setTimeout(function() { self._bigxLoadIndex(n + 1); }, 500);   // main.js aún no lo expuso
    } catch (e) {}
  },
  // de (enlace): lo tira ese contacto; lo guardado de OTRO no se toca
  _bigxAjeno(rec, de) { var nx = de ? _normId(this._resolveNexoId(de)) : ''; return !!(rec && rec.from && nx && _normId(rec.from) !== nx); },
  _bigxForget(msgId, de) {
    if (de && this._bigxAjeno(this._bigxIn.get(msgId), de)) return false;
    var had = this._bigxIn.has(msgId);
    this._bigxIn.delete(msgId);
    try { if (typeof window !== 'undefined' && typeof window.vaultBigxInDrop === 'function') window.vaultBigxInDrop(msgId).catch(function() {}); } catch (e) {}
    return had;
  },
  // Rehace el buffer de un archivo grande a medias desde lo guardado (sus bloques quedan como «en el teléfono»: valor null)
  _bigxRestore(deviceId, msgId, msg, total) {
    var self = this, rec = self._bigxIn.get(msgId);
    if (!rec || self._bigxAjeno(rec, deviceId)) return null;
    if (rec.a !== (msg.a || '') || rec.total !== total) {
      console.log('[BleAckSystem] ' + msgId + ': llega otro intento del archivo grande: lo guardado de antes no sirve, se empieza de nuevo');
      self._bigxForget(msgId);
      return null;
    }
    var buf = { chunks: new Map(), total: total, meta: rec.meta || {}, received: 0, deviceId: deviceId, lastActivity: Date.now(), at: rec.at || 0, isChat: false, nackSent: false, a: rec.a, diskBlocks: new Set(), bigx: true };
    (rec.blocks || []).forEach(function(k) {
      var s0 = k * _bigxBlk(msgId), e0 = Math.min(total, s0 + _bigxBlk(msgId));
      for (var i = s0; i < e0; i++) { if (!buf.chunks.has(i)) { buf.chunks.set(i, null); buf.received++; if (typeof buf.maxIdx !== 'number' || i > buf.maxIdx) buf.maxIdx = i; } }
      buf.diskBlocks.add(k);
    });
    if (!buf.diskBlocks.size) return null;
    buf.assemblyTimer = setTimeout(function() {
      if (self.incomingBuffers.get(msgId) === buf) {
        console.warn('[BleAckSystem] Assembly timeout msgId=' + msgId);
        self._reportIncomingProgress(msgId, buf, 'failed');
        self.incomingBuffers.delete(msgId);
      }
    }, _assemblyTimeoutFor(true, false, total));
    self.incomingBuffers.set(msgId, buf);
    if (!_isNetDevice(buf.deviceId) && self.ble && typeof self.ble._stopAutoScan === 'function') self.ble._stopAutoScan();
    console.log('[BleAckSystem] ' + msgId + ': sigo recibiendo el archivo grande donde iba (' + buf.received + ' de ' + total + ' trozos guardados en el teléfono)');
    return buf;
  },
  // Guarda en el teléfono el bloque de idx si ya está completo (y libera esa memoria: queda como «en el teléfono»)
  _bigxMaybeSave(deviceId, msgId, buf, idx) {
    var self = this;
    if (!buf || buf.isChat || buf.pre || buf.total < _bigxMinChunks(msgId) || !_isNetDevice(deviceId)) return; // M1b: con lo de antes en memoria, no a disco (al volver no se sabría juntar)
    if (typeof window === 'undefined' || typeof window.vaultBigxInPutBlock !== 'function') return;
    var deNx = _normId(self._resolveNexoId(deviceId));
    if (/^fxs_/.test(msgId) && (buf.total > FXS_MAX_CHUNKS || !_isBLEContact(deNx))) return; // F-82: el respaldo de quien no es contacto no se guarda (fenix.onFile): tampoco a medias
    var k = Math.floor(idx / _bigxBlk(msgId));
    buf.diskBlocks = buf.diskBlocks || new Set(); buf._bigxSaving = buf._bigxSaving || new Set();
    if (buf.diskBlocks.has(k) || buf._bigxSaving.has(k)) return;
    var arr = _bigxFullBlock(buf.chunks, k, buf.total, _bigxBlk(msgId));
    if (!arr) return;
    var s0 = k * _bigxBlk(msgId), e0 = s0 + _bigxBlk(msgId);
    buf.bigx = true; buf._bigxSaving.add(k);
    window.vaultBigxInPutBlock(msgId, k, arr, { a: buf.a || '', total: buf.total, meta: buf.meta, at: buf.at || 0, from: deNx || (buf.meta && buf.meta.fr) }).then(function(ok) {
      buf._bigxSaving.delete(k);
      if (!ok || buf._assembled || buf._loading || self.incomingBuffers.get(msgId) !== buf) return;   // juntándose: se queda en memoria
      buf.diskBlocks.add(k);
      for (var j = s0; j < e0; j++) { var cj = buf.chunks.get(j); if (typeof cj === 'string') { buf.mem = Math.max(0, (buf.mem || 0) - cj.length); buf.chunks.set(j, null); } }
      var rec = self._bigxIn.get(msgId);
      if (!rec || rec.a !== (buf.a || '') || rec.total !== buf.total) { rec = { a: buf.a || '', total: buf.total, meta: buf.meta, at: buf.at || 0, from: deNx || '', blocks: [] }; self._bigxIn.set(msgId, rec); }
      if (rec.blocks.indexOf(k) < 0) rec.blocks.push(k);
    }, function() { buf._bigxSaving.delete(k); });
  },
  // Los bloques que están solo en el teléfono (trozos con valor null)
  _bigxEnDisco(buf, msgId) {
    var ks = [];
    for (var iq = 0; iq < buf.total; iq++) { if (buf.chunks.get(iq) === null) { var kq = Math.floor(iq / _bigxBlk(msgId)); if (ks.indexOf(kq) < 0) ks.push(kq); } }
    return ks;
  },
  // Los trae a la memoria, de uno en uno; los que ya no estén quedan como hueco. Devuelve (promesa) cuántos faltan
  _bigxTrae(buf, msgId) {
    var ks = this._bigxEnDisco(buf, msgId), bad = [];
    var step = function(i) {
      if (i >= ks.length) return Promise.resolve();
      var k = ks[i];
      return Promise.resolve(window.vaultBigxInGetBlock(msgId, k)).then(function(arr) {
        var s0 = k * _bigxBlk(msgId), e0 = Math.min(buf.total, s0 + _bigxBlk(msgId));
        if (!arr || arr.length !== e0 - s0) bad.push(k);
        else for (var j = s0; j < e0; j++) { if (buf.chunks.get(j) === null) buf.chunks.set(j, arr[j - s0]); }
        return step(i + 1);
      });
    };
    return step(0).then(function() {
      bad.forEach(function(k) {
        buf.diskBlocks.delete(k);
        var s0 = k * _bigxBlk(msgId), e0 = Math.min(buf.total, s0 + _bigxBlk(msgId));
        for (var j = s0; j < e0; j++) { if (buf.chunks.get(j) === null) { buf.chunks.delete(j); buf.received--; } }
      });
      return bad.length;
    });
  },
  // Trae del teléfono los bloques guardados (de uno en uno) y junta; si falta alguno, se piden de nuevo esos trozos
  _bigxLoadThenAssemble(buf, deviceId, senderId, msgId) {
    var self = this;
    buf._loading = true;
    self._bigxTrae(buf, msgId).then(function(faltan) {
      buf._loading = false;
      if (faltan) {
        console.warn('[BleAckSystem] ' + msgId + ': faltan ' + faltan + ' bloque(s) guardados en el teléfono: se piden de nuevo');
        buf.lastActivity = Date.now();
        self._sendNack(deviceId, msgId, self._findMissing(buf));
        return;
      }
      self._assembleAndDispatch(buf, deviceId, senderId, msgId);
    }, function() { buf._loading = false; });
  },
  _findGaps(buf) {
    var gaps = [];
    for (var i = 0; i < buf.maxIdx; i++) {
      if (!buf.chunks.has(i)) gaps.push(i);
    }
    return gaps;
  },
  _scheduleBlockAck(deviceId, msgId, buf) {
    var self = this;
    if (buf.received % ACK_EVERY === 0) {
      if (buf.ackTimer) { clearTimeout(buf.ackTimer); buf.ackTimer = null; }
      self._sendBlockAck(deviceId, msgId, buf);
      return;
    }
    if (buf.ackTimer) return;
    buf.ackTimer = setTimeout(function() {
      buf.ackTimer = null;
      if (self.incomingBuffers.get(msgId) === buf) self._sendBlockAck(deviceId, msgId, buf);
    }, ACK_DEBOUNCE_MS);
  },
  _findMissing(buf) {
    var missing = [];
    for (var i = 0; i < buf.total; i++) {
      if (!buf.chunks.has(i)) missing.push(i);
    }
    return missing;
  },
  // M1b: lo recibido DE CORRIDO desde el principio del contenido (lo de antes + los trozos seguidos desde el 0); null si nada
  _contiguousText(buf) {
    if (!buf || buf.isChat) return null;
    var s = buf.pre || '';
    for (var i = 0; i < buf.total; i++) { var c = buf.chunks.get(i); if (typeof c !== 'string') break; s += c; }
    return s.length ? s : null;
  },
  _assembleAndDispatch(buf, deviceId, senderId, msgId) {
    var self = this;
    // 3007: parte de lo recibido está en el teléfono (bloques guardados) → traerlo primero (de bloque en bloque) y juntar después
    if (buf && buf.diskBlocks && buf.diskBlocks.size) {
      for (var iz = 0; iz < buf.total; iz++) { if (buf.chunks.get(iz) === null) { self._bigxLoadThenAssemble(buf, deviceId, senderId, msgId); return; } }
    }
    if (buf) buf._assembled = true;
    if (buf && (buf.bigx || self._bigxIn.has(msgId))) self._bigxForget(msgId);
    // #dueño 06-11 (paso 2b): archivo GRANDE por internet COMPLETO → suelto el «mantenerme despierto» (lo había tomado
    // _sendBlockAck). Si por algo no llegáramos acá (transferencia muerta), el nativo lo suelta igual por su tope duro.
    try { if (buf && !buf.isChat && _isNetDevice(deviceId) && buf.total > NET_TOR_PREFER_CHUNKS && self.ble && self.ble.net && typeof self.ble.net.xferKeepAwake === 'function') self.ble.net.xferKeepAwake(false); } catch (e) {}
    var assembled = buf.pre || ''; // M1b: lo que ya tenía de un intento anterior
    for (var i = 0; i < buf.total; i++) {
      assembled += buf.chunks.has(i) ? buf.chunks.get(i) : '';
    }
    self.incomingBuffers.delete(msgId);
    // Ronda 2767 (revisión): la confirmación final sale cuando ya se ha podido descifrar. Antes salía al juntar los
    // trozos: si no se podía descifrar, se perdía y el emisor lo daba por entregado. Mientras se descifra, los trozos
    // repetidos no se confirman; si no se puede, se olvida y el emisor lo reintenta (o lo marca como no enviado)
    var entry = { total: buf.total, expireAt: Date.now() + COMPLETED_TTL_MS, pending: true, relayDev: (buf.meta && buf.meta.dst) ? deviceId : null, dev: deviceId, de: _deQuien(buf.meta) };
    var yaI = self.completedMessages.get(msgId); entry.intentos = ((yaI && yaI.relayDev && yaI.intentos) || []).slice(-7).concat(buf.a || ''); // F-230
    self.completedMessages.set(msgId, entry);
    var finalAck = function(ok) {
      rxTandaListo(self.ble, msgId, ok === true); // F-37
      var ahora = self.completedMessages.get(msgId);
      if (ahora !== entry) { if (ok && ahora && ahora.de !== entry.de) self._sendFinalAck(deviceId, msgId, buf.total); return; } // (otro autor con ese id)
      if (!ok) { self.completedMessages.delete(msgId); return; }
      entry.pending = false;
      self._sendFinalAck(deviceId, msgId, buf.total);
    };
    // Jump: va para otro teléfono → hacer de puente (no se muestra ni se descifra aquí). 07-12 (verificación): la confirmación final
    // (= custodia) sale cuando el puente ya lo guardó en disco (onStreamComplete llama a finalAck); si no pudo, sin confirmar
    var relay = self.ble && self.ble.relay;
    if (relay && buf.meta.dst && relay.onStreamComplete(buf.isChat ? 'chat' : 'file', msgId, assembled, buf.meta, deviceId, finalAck)) return;
    // v3.11.0: remitente sellado: abrir antes de seguir
    if (String(buf.meta.fr || '').indexOf('sx:') === 0) {
      self._unsealFrom(buf).then(function() {
        entry.de = _deQuien(buf.meta);
        if (buf.meta.badSeal) { finalAck(false); return; } // SEG-M5: no se sabe de quién es ni se guardó: sin confirmar
        self._finishAssembly(buf, deviceId, buf.meta.fr, msgId, assembled, finalAck);
      }, function() { finalAck(false); });
      return;
    }
    self._finishAssembly(buf, deviceId, senderId, msgId, assembled, finalAck);
  },
  _finishAssembly(buf, deviceId, senderId, msgId, assembled, finalAck) {
    var self = this, called = false;
    var done = function(ok, pedido) { // pedido (F-230): promesa de true cuando su copia nueva ya está pedida
      if (called) return; // una sola vez (un fallo después de leerlo no lo deshace)
      called = true;
      if (finalAck) finalAck(ok);
      // Llegó por otro teléfono: confirmación de extremo a extremo al origen (ronda 2767: cuando ya se pudo leer)
      if (ok && buf.meta.hp > 0 && buf.meta.fr) self.sendAck(deviceId, msgId, buf.meta.fr);
      // F-230: la copia del puente no se puede abrir otra vez y ya se pidió otra a quien lo mandó: que el puente la suelte (sin ✓✓ para el
      // origen). Sin esto la reenviaba horas, tapaba a la nueva, y cada vuelta era otro pedido
      if (!ok && pedido && buf.meta.hp > 0 && buf.meta.dst) pedido.then(function(si) { if (si) self._sendFinalAck(deviceId, msgId, buf.total); }, function() {});
    };
    if (buf.isChat) {
      self._dispatchChunkedMessageComplete(senderId, assembled, buf.meta, deviceId, msgId, done);
    } else {
      // 3081: velocidad real de esta recepción (desde el primer trozo hasta tenerlo entero)
      if (buf.t0 && !(buf.meta && (buf.meta.hp > 0 || _isFenixTx(buf.meta))) && typeof window.NEXO_noteSpeed === 'function') {
        try { window.NEXO_noteSpeed(_isLanDevice(deviceId) ? 'wifi' : (_isNetDevice(deviceId) ? 'internet' : 'bluetooth'), 'in', Math.round(String(assembled || '').length * 3 / 4), Date.now() - buf.t0, deviceId); } catch (e) {}
      }
      self._dispatchFileComplete(msgId, assembled, buf.meta, done);
      self._dispatchFileProgress(msgId, buf.total, buf.total, 'received', 100);
    }
  },
  // zero (M1b): «no puedo seguir desde donde dices: empieza de cero» (solo a un intento que sigue: ro)
  _sendNack(deviceId, msgId, indices, zero) {
    var ranges = _compressRanges(indices);
    var o = { v: PROTOCOL_VERSION, t: 'n', m: msgId, r: ranges, bf: 1 }; if (zero) o.z = 1;
    var payload = JSON.stringify(o);
    if (this.ble && this.ble._sendMessageNative) {
      this.ble._sendMessageNative(deviceId, payload, null).catch(function(){});
    }
  },
  _sendBlockAck(deviceId, msgId, buf) {
    // #dueño 06-11 (LATIDO de vuelta): si estoy RECIBIENDO un archivo por internet, al confirmar un bloque le devuelvo el
    // «toque» FCM al que ENVÍA para que su app tampoco se duerma a mitad del envío → los dos se mantienen despiertos
    // hasta terminar. net_link lo throttlea a 1 cada 15 s (bucket propio), así que es barato aunque confirme muchos
    // bloques; en un envío sano (los dos despiertos) el toque extra es inofensivo. Solo archivos por net (no textos/BT).
    if (buf && !buf.isChat && _isNetDevice(deviceId) && this.ble && this.ble.net && typeof this.ble.net.wakeKeepAlive === 'function') {
      try { var _nxKa = this._resolveNexoId(deviceId); if (_nxKa) this.ble.net.wakeKeepAlive(_nxKa); } catch (e) {}
      // #dueño 06-11: si lo que recibo es un archivo GRANDE por internet, arranco Tor a demanda (no hace nada si lo apagué)
      // para que se forme el Tor directo con el que envía (él también lo prefiere) → los 25 MB viajan por Tor, no por relés.
      try { if (buf.total > NET_TOR_PREFER_CHUNKS && typeof this.ble.net.ensureTor === 'function') this.ble.net.ensureTor(); } catch (e) {}
      // #dueño 06-11 (paso 2b): y le pido al nativo que me mantenga despierto de corrido (wakelock + Wi-Fi) mientras dura
      // el envío largo, para no dormirme con la pantalla apagada. Se re-toma en cada bloque (se renueva); se suelta al
      // completar el archivo (_assembleAndDispatch) y, por las dudas, el nativo tiene un tope duro de seguridad.
      try { if (buf.total > NET_TOR_PREFER_CHUNKS && typeof this.ble.net.xferKeepAwake === 'function') this.ble.net.xferKeepAwake(true); } catch (e) {}
    }
    var received = [];
    for (var i = 0; i < buf.total; i++) {
      if (buf.chunks.has(i)) received.push(i);
    }
    var ranges = _compressRanges(received);
    var payload = JSON.stringify({ v: PROTOCOL_VERSION, t: 'ba', m: msgId, r: ranges, n: buf.total, bf: 1 });
    if (this.ble && this.ble._sendMessageNative) {
      this.ble._sendMessageNative(deviceId, payload, null).catch(function(){});
    }
  },
  _sendFinalAck(deviceId, msgId, total) {
    var ranges = (total <= 1) ? '0' : '0-' + (total - 1);
    var payload = JSON.stringify({ v: PROTOCOL_VERSION, t: 'ba', m: msgId, r: ranges, n: total, f: 1, bf: 1 });
    if (this.ble && this.ble._sendMessageNative) {
      this.ble._sendMessageNative(deviceId, payload, null).catch(function(){});
    }
  },
  // Seguridad (07-12): ¿esta confirmación ('ba') o petición de trozos ('n') llegó por el enlace del envío? El msgId viaja en claro: antes
  // cualquier vecino que lo viera podía mandar un 'ba' final (f:1) y el envío se daba por entregado sin que el otro tuviera nada, o un
  // 'n' para hacer reenviar la ventana. Vale el mismo enlace o OTRO enlace del MISMO teléfono (al pasar un archivo del Bluetooth al Wi-Fi
  // —upgrade.js— la confirmación final del intento por Bluetooth sigue valiendo, 3080). Sin enlace conocido, no vale.
  _ackFromStreamLink(stream, deviceId) { return !!stream && this._sameLinkPeer(stream.deviceId, deviceId); },
  // El mismo enlace u otro enlace del mismo teléfono (false si falta alguno)
  _sameLinkPeer(dev1, deviceId) {
    if (!dev1 || !deviceId) return false;
    if (_normMac(deviceId) === _normMac(dev1)) return true;
    var self = this;
    // enlaces con el NEXO ID en el nombre (lan:, net:, wd:, p2p:…) o una dirección Bluetooth que ya sabemos de quién es
    var peer = function(d) { var v = String(d || '').toLowerCase().match(/^[a-z0-9]{2,4}:?(nx[0-9a-z]{8})$/); return v ? v[1] : _normId(self._resolveNexoId(d)); };
    var a = peer(deviceId), b = peer(dev1);
    return /^nx[0-9a-z]{8}$/.test(a) && a === b;
  },
  _handleNack(msg, deviceId) {
    var msgId = msg.m;
    // Seguridad (bomba de rangos, 07-12): primero el envío y su enlace; los rangos se expanden SOLO hasta sus trozos (antes se expandían
    // antes de buscarlo y sin tope: un 'n' con r:'0-2000000000' de cualquiera congelaba la app)
    var stream = this.outgoingStreams.get(msgId);
    if (!stream) return;
    if (!this._ackFromStreamLink(stream, deviceId)) { console.warn('[BleAckSystem] NACK de ' + msgId + ' por otro enlace: ignorado'); return; }
    var total = stream.total || 0;
    var indices = [];
    if (msg.r) {
      indices = _decompressRanges(msg.r, total);
    } else if (Array.isArray(msg.k)) {
      for (var q = 0; q < msg.k.length && indices.length < total; q++) { var kq = msg.k[q]; if (Number.isInteger(kq) && kq >= 0 && kq < total) indices.push(kq); }
    }
    if (msg.bf) this.markBin(stream.deviceId);
    // M1b: el otro no tiene lo de antes de corrido: el mismo envío, de cero y por el mismo camino
    if (msg.z === 1 && stream._roff) { console.log('[ChatStream] ' + msgId + ': el otro no tiene lo de antes: empieza de cero'); this._restartStream(stream, msgId, stream.deviceId, true); return; }
    stream.handleNack(indices);
  },
  _handleBlockAck(msg, deviceId) {
    var msgId = msg.m || msg.msgId;
    var total = msg.n || 0;
    var isFinal = msg.f === 1;
    var stream = this.outgoingStreams.get(msgId);
    if (!stream) return;
    if (!this._ackFromStreamLink(stream, deviceId)) { console.warn('[BleAckSystem] Confirmación de ' + msgId + ' por otro enlace: ignorada'); return; }
    // upgrade.js --caso=acuse (25-12): el intento nuevo (_restartStream) aún no partió sus trozos (total 0): lo que confirma un trozo es del intento
    // de antes, por el otro camino. Pasaba el filtro y 0 de 0 contaba como «completo»: ✓✓ de un archivo que nunca llegaba
    if (!isFinal && !(stream.total > 0)) return;
    if (!isFinal && total && stream.total && total !== stream.total) return;
    if (msg.bf) this.markBin(stream.deviceId);
    stream.lastAckAt = stream._ackAt = Date.now(); stream._downWaitMs = 0; stream._storedSince = 0; stream._storedWaitMs = 0; // 3353: el otro confirma: el calendario de «ya guardado» empieza de nuevo
    var bR = this.ble; // 14 E4a: el ACK del flujo avanza su respaldo en el calendario (el final lo da por terminado)
    if (isFinal) {
      try { if (bR && typeof bR._respaldoFlujoAvance === 'function') bR._respaldoFlujoAvance(stream, true); } catch (e) {}
      console.log('[BleAckSystem] handleFinalAck msgId=' + msgId);
      stream.handleFinalAck();
      return;
    }
    var ackedIndices = [];
    if (msg.r) {
      ackedIndices = _decompressRanges(msg.r, stream.total);
      if (!_isNetDevice(stream.deviceId) && typeof stream.soloTiene === 'function') stream.soloTiene(ackedIndices);
    } else if (typeof msg.b === 'string' && msg.b.length > 0) {
      for (var i = 0; i < Math.min(msg.b.length, stream.total); i++) {
        if (msg.b.charAt(i) === '1') ackedIndices.push(i);
      }
    } else if (typeof msg.b === 'number') {
      var bitmap = msg.b;
      for (var i = 0; i < stream.total; i++) {
        if (bitmap & (1 << i)) ackedIndices.push(i);
      }
    }
    for (var i = 0; i < ackedIndices.length; i++) {
      var idx = ackedIndices[i];
      if (idx >= 0 && idx < stream.total) stream.ackedMask[idx] = true;
    }
    var oldWindowStart = stream.windowStart;
    while (stream.windowStart < stream.total && stream.ackedMask[stream.windowStart]) {
      stream.windowStart++;
    }
    if (stream.windowStart !== oldWindowStart) {
      try { if (typeof this._noteOk === 'function') this._noteOk(stream); } catch (eN) {} // G6 (16-12): UN registro de lo confirmado por msgId, al avanzar la ventana (no solo al fallar el flujo)
      console.log('[BleAckSystem] windowStart avanzo: ' + oldWindowStart + ' -> ' + stream.windowStart);
      try { if (bR && typeof bR._respaldoFlujoAvance === 'function') bR._respaldoFlujoAvance(stream); } catch (e) {} // 14 E4a (cond. 6: solo si avanza)
      // v3.3.2: progreso de envío (cada 5 %) para la burbuja propia
      var pctOut = typeof stream.pctDone === 'function' ? stream.pctDone() : Math.floor(stream.windowStart * 100 / stream.total); // M1b: con lo de antes
      if (stream.type === 'file' && !stream.meta.fwd && pctOut < 100 && (typeof stream._lastPct !== 'number' || pctOut - stream._lastPct >= 5)) {
        stream._lastPct = pctOut;
        this._dispatchFileProgress(msgId, stream.windowStart, stream.total, 'sending', pctOut, stream.meta && stream.meta.type === 'fenix' ? { kind: 'fenix' } : { cam: camDe(stream.deviceId, stream.meta) }); // M1: el camino de este momento (etapas_archivo.js)
      }
    }
    if (stream.windowStart < stream.total) {
      var windowEnd = Math.min(stream.windowStart + stream.windowSize, stream.total);
      var missingInWindow = [];
      for (var i = stream.windowStart; i < windowEnd; i++) {
        if (!stream.ackedMask[i]) missingInWindow.push(i);
      }
      // v3.3.0: lo no confirmado de la ventana suele seguir en vuelo; los huecos reales llegan por
      // NACK y las pérdidas por timeout de ventana. Antes se reenviaba aquí: retransmisiones espurias.
    }
    var sentAllAcked = stream._windowResolve && stream._windowEndAtSend > stream._windowStartAtSend;
    for (var w = stream._windowStartAtSend; sentAllAcked && w < stream._windowEndAtSend; w++) {
      if (!stream.ackedMask[w]) sentAllAcked = false;
    }
    if (sentAllAcked && stream.windowStart < stream.total) {
      // v3.3.0: ventana confirmada => seguir ya (antes esperaba al timeout de 3-8 s por ventana)
      if (stream.timer) { clearTimeout(stream.timer); stream.timer = null; }
      var res = stream._windowResolve;
      stream._windowResolve = null;
      stream._windowReject = null;
      res();
    }
    // 3005: el otro volvió a confirmar durante el «sondeo» → ritmo normal ya (no esperar al minuto del sondeo)
    if (stream._probing) {
      stream._probing = false; stream.windowRetryCount = 0; stream._sleepSince = 0; // 3124: también el sondeo de una app dormida
      console.log('[BleAckSystem] El otro volvió a confirmar: sigo al ritmo normal msgId=' + msgId);
      if (!stream.aborted && stream._windowResolve && stream.windowStart < stream.total) {
        if (stream.timer) { clearTimeout(stream.timer); stream.timer = null; }
        stream._retransmitWindow();
      }
    }
    if (stream.windowStart >= stream.total) {
      console.log('[BleAckSystem] Mensaje completo, finalizando msgId=' + msgId);
      if (stream.timer) clearTimeout(stream.timer);
      stream._finish();
    }
  },
  _handleLegacyChunkAck(msg, deviceId) {
    var msgId = msg.m;
    var isFinal = msg.f === 1;
    var stream = this.outgoingStreams.get(msgId);
    if (!stream) return;
    if (!this._ackFromStreamLink(stream, deviceId)) return; // seguridad (07-12): como 'ba', solo por el enlace del envío
    if (isFinal) {
      stream.handleFinalAck();
      return;
    }
    if (!(stream.total > 0)) return; // igual que en _handleBlockAck
    var mask = msg.r || '';
    for (var i = 0; i < Math.min(mask.length, stream.total); i++) {
      if (mask.charAt(i) === '1') stream.ackedMask[i] = true;
    }
    while (stream.windowStart < stream.total && stream.ackedMask[stream.windowStart]) {
      stream.windowStart++;
    }
    if (stream.timer) clearTimeout(stream.timer);
    if (stream.windowStart >= stream.total) {
      stream._finish();
    } else if (stream._windowResolve) {
      stream._windowResolve();
      stream._windowResolve = null;
      stream._windowReject = null;
    }
  },
  // Auditoría M6 (2998): «ss»/«sr» llegan SIN firmar. Una «ss» falsa de un desconocido hacía reenviar los propios mensajes (ya cifrados) y
  // revelaba el último número de secuencia. Ahora solo se atiende si el NEXO ID que dice ser coincide con el DUEÑO CONOCIDO de ese enlace
  // (el que ya resolvió el flujo de enlace: Wi-Fi/internet por su id, Bluetooth por el mapa MAC→NEXO ID); si no, se ignora.
  _syncFromLinkOwner(deviceId, claimed) {
    var linkNx = this._resolveNexoId(deviceId);
    var ok = !!claimed && /^nx[0-9a-z]{8}$/.test(String(linkNx || '')) && _normId(claimed) === _normId(linkNx);
    if (!ok) console.log('[BleAckSystem] Sync ignorado: quien lo manda (' + (claimed || '?') + ') no es el dueño conocido de este enlace');
    return ok;
  },
  _handleSessionSync(deviceId, msg) {
    var self = this;
    var peerLastSeq = msg.l || 0;
    var peerNexoId = msg.fr || msg.from;
    if (!self._syncFromLinkOwner(deviceId, peerNexoId)) return;
    if (msg.p === 1 && typeof self.syncPull === 'function') self.syncPull(peerNexoId, true); // deslizó el otro: hasta igual aquí también
    var myLastSeq = 0;
    if (window.vaultLoadMessages && peerNexoId) {
      // dueño 09-12: mi resumen va DESPUÉS de que entre lo recibido (si no, el otro ve «me falta» lo que ya me llegó y lo reenvía)
      afterArrivals(self.ble, 'respuesta de sincronía a ' + peerNexoId).then(function() { return self._whenMyNx(); }).then(function() { return window.vaultLoadMessages(peerNexoId); }).then(function(msgs) {
        if (msgs && msgs.length > 0) {
          myLastSeq = _maxSeqFromPeer(msgs);
        }
        var me = self.ble && self.ble.localNexoId; if (!me) return; // F-ROTID2: de «unknown» no le sirve a nadie
        var resp = { v: PROTOCOL_VERSION, t: 'sr', fr: me, l: myLastSeq };
        var send = function() { if (self.ble && self.ble._sendMessageNative) self.ble._sendMessageNative(deviceId, JSON.stringify(resp), null).catch(function(){}); };
        // Auditoría 23-11 (C-N10): la respuesta va FIRMADA con el secreto de la pareja y atada al número al azar del «ss» (ver
        // _srSigned): un impostor que se hace pasar por el contacto en un enlace no puede fabricarla ni repetir una vieja
        var c = self._contactOf(null, peerNexoId), n = String(msg.n || '');
        if (!/^[0-9a-f]{16,32}$/.test(n) || !c || !c.publicKey) return send();
        resp.n = n;
        // S1 (ble_sync.js): con la clave de pareja va también el resumen del chat (total + huella) y lo más viejo que guardo si estoy
        // cerca del tope; entran en la firma. El que pidió compara y, si difiere, sigue con «sd» firmados atados a este número.
        // S2/S3 (07-12): si el que pide sabe comparar archivos y grupos (x:2) y yo también, el resumen los cuenta y x va en la firma
        var sx = Number(msg.x) >= SYNC_X ? SYNC_X : 0;
        var sumP = (c.proto === 2 && 'o' in msg) ? self._syncSummary(peerNexoId, 0, msg.o, sx).then(function(S0) {
          // F-80b: si los dos tenemos la misma lista de lo que nadie puede mandar, el total va sin eso y la respuesta (firmada) lo dice
          var sc = msg.u && S0.sc && S0.sc.h === msg.u ? S0.sc : null;
          return !sc ? S0 : self._syncSummary(peerNexoId, 0, msg.o, sx, sc.set).then(function(S1) { S1.sc0 = sc; return S1; });
        }).catch(function() { return null; }) : Promise.resolve(null);
        sumP.then(function(S) {
          var extra = '';
          if (S) { resp.z = S.z; resp.o = S.own; resp.oa = Number(msg.o) || 0; extra = '|' + resp.o + '|' + resp.oa + '|' + resp.z; if (sx) { resp.x = sx; extra += '|x' + sx; } if (S.sc0) { resp.u = S.sc0.h; extra += '|u' + resp.u; } self._syncAnswered(deviceId, peerNexoId, n, S.floor, sx, S.sc0); self.apSinAcuse(deviceId, peerNexoId, S.items); }
          e2eAckTag(c.publicKey, 'sr|' + n + '|' + myLastSeq + '|' + _normId(me) + '|' + _normId(peerNexoId) + extra).then(function(a) { if (a) resp.a = a; send(); }, send);
        });
      }).catch(function(){});
    }
  },
  _handleSessionSyncResponse(deviceId, msg) {
    var self = this;
    var peerLastSeq = msg.l || 0;
    var peerNexoId = msg.fr || msg.from;
    if (!peerNexoId || !window.vaultLoadMessages) return;
    if (!self._syncFromLinkOwner(deviceId, peerNexoId)) return;
    self._srSigned(deviceId, peerNexoId, msg).then(function(ok) {
      if (!ok) {
        // 3339 (diag. S24 3154 25-11 10:57: tres «sr» de la S23 que llegaron con la app en segundo plano y entraron al volver, ya vencidos):
        // se ignora (seguridad C-N10), pero la sincronía no se pierde: se vuelve a pedir una vez (como mucho una por minuto y contacto)
        var rx = _normId(peerNexoId), t0 = Date.now();
        if (msg._why === 'repetida') { console.log('[BleAckSystem] Respuesta de sincronía de ' + rx + ' repetida (ese pedido ya se contestó y se usó): se ignora'); return null; } // i18n-ok: registro
        self._ssRetryAt = self._ssRetryAt || new Map();
        if (t0 - (self._ssRetryAt.get(rx) || 0) > 60000 && self.apFalta(rx)) { // F-80b: si en esta apertura ya se comparó, no
          self._ssRetryAt.set(rx, t0);
          console.warn('[BleAckSystem] Respuesta de sincronía de ' + rx + ' sin firma válida o vencida' + (msg._why ? ' (' + msg._why + ')' : '') + ': se ignora y se vuelve a pedir'); // i18n-ok: registro
          self.sendSessionSync(deviceId, peerNexoId);
        }
        return null;
      }
      self._apHecha(peerNexoId); // F-80b: comparado en esta apertura
      if (msg._n) self._syncStart(deviceId, peerNexoId, msg._n, msg); // S1: compara los dos chats por tramos (ble_sync.js)
      return true;
    }).then(function(ok2) {
      if (!ok2) return;
      // v3.3.1: peerLastSeq es el mayor seq NUESTRO que el otro tiene (antes mezclaba los contadores de
      // ambos teléfonos y dejaba sin reenviar). Se reenvía lo propio sin confirmar: pendiente/fallido
      // siempre; 'sent' (sin ack) si su seq es mayor que lo que el otro tiene. Máx. 7 días y MAX_RESEND (ble_sync.js).
      // Ronda 2767: lo pendiente lo manda la vuelta de reenvíos del contacto (una sola a la vez y en orden); antes esta
      // lista lo mandaba también, a la vez que ella. Aquí solo lo que salió (✓) y el otro dice no tener
      var bi = self.ble;
      if (bi && typeof bi._resendPendingMessages === 'function') (typeof bi._avisar === 'function' ? bi._avisar(peerNexoId, 'sync_sesion') : bi._resendPendingMessages(peerNexoId));
      // 13-12 (relé → enlace directo, condición 1): un solo dueño del reenvío de lo mío con ✓ sin ✓✓ (ble_sync._syncReofrecer: mismo
      // mapa, tope, callado, en vuelo; sin lo borrado ni lo temporal vencido). Aquí, lo de seq mayor que el último suyo (≤ 7 días)
      self._syncReofrecer(deviceId, peerNexoId, 'sr', peerLastSeq);
    }).catch(function(){});
  },
  // Auditoría 23-11 (C-N10, bajo): un «kx» falso podía reapuntar un enlace al NEXO ID de un contacto y su «sr» con l:0 hacía reenviar
  // hasta 50 mensajes propios (cifrados: no leía nada, pero se gastaba la radio y se le contaba cuántos y cuándo). Con un contacto de
  // protocolo 2, el «sr» solo vale si responde a un «ss» que este teléfono mandó por ESE enlace hace < 2 min y lleva la firma de la
  // pareja sobre «sr|número|l|él|yo» (como las ✓✓, C1). Sin clave de pareja (protocolo 1), como antes.
  _srSigned(deviceId, peerNexoId, msg) {
    var nx = _normId(peerNexoId), c = this._contactOf(null, nx);
    // 01-12 (diag. tablet 11:46–12:07: «Confirmación sin firma válida» del vivo 20 min, reenvío sin fin y «no te tiene como contacto»): con una clave NUEVA pendiente se firma y se comprueba con la ACEPTADA (5A, como el cifrado); antes no se firmaba y el otro rechazaba todo
    // P5·S5 (#13, CONF p1/p2): sin firma (sin contacto o protocolo 1) solo ANTES del corte del 1; después, false con el motivo en el
    // registro (el reintento de la sincronía sigue). El emparejamiento nuevo es protocolo 2 (número k '' de abajo): no se traba
    if (!c || c.proto !== 2) { if (!e1Retired()) return Promise.resolve(true); msg._why = !c ? 'sin contacto' : 'proto 1 retirado'; return Promise.resolve(false); } // i18n-ok: registro
    if (!c.publicKey) { msg._why = 'sin_clave'; return Promise.resolve(false); }
    var kk = String(c.publicKey).slice(-16); // cond. k2: el número va atado a la clave aceptada del contacto
    // 24-11 (diagnóstico S24 08:41: TODAS las respuestas de Roberto, 3142, «sin firma válida»): el número se guardaba por ENLACE (deviceId)
    // y uno solo: al pedir la sincronía dos o tres veces seguidas (al conectar, al volver la app, por cada enlace) cada pedido pisaba al
    // anterior, y la dirección del enlace no siempre se escribe igual al pedir y al contestar. Ahora se guardan los números pendientes por
    // CONTACTO (varios, 2 min cada uno) y la respuesta vale si firma cualquiera de ellos; cada número sirve una sola vez.
    _ssLoad(this);
    var list = this._ssNonces.get(nx) || [], now = Date.now(), n = String(msg.n || '');
    // k2 (rojo btcopias rev/aadb401): el número del emparejamiento se pide ANTES de aceptar la clave (k '') y nunca casaba: la sincronía
    // se repetía por el enlace lento delante de textos y acuses. Ese número queda atado a la PRIMERA clave aceptada (y guardado);
    // si luego cambia, ya no vale, como los demás.
    var stamp = false; list.forEach(function(w) { if (w && !w.k) { w.k = kk; stamp = true; } }); if (stamp) { this._ssNonces.set(nx, list); _ssSave(this); }
    var want = list.filter(function(w) { return w.n === n && w.k === kk && now - w.at <= SS_TTL; })[0];
    // 06-12 (diag. manual S24 3226 19:05 y automático 3212 14:35: «sin firma válida o vencida» al volver a la app para 3 contactos, con
    // la sincronía del mismo contacto hecha 40 ms después): el registro no decía POR QUÉ. Ahora lo dice (msg._why): «repetida» = ese
    // número ya se usó con una respuesta buena (llegó dos veces: relé + lo recibido en segundo plano, o dos caminos): la sincronía ya
    // se hizo y no se vuelve a pedir; «vencida o desconocida» = número de hace > 2 min o de antes de reiniciar la app; «sin firma».
    if (!want) { var used = this._ssUsed && this._ssUsed.get(nx); msg._why = used && used.indexOf(n) >= 0 ? 'repetida' : 'vencida o desconocida'; return Promise.resolve(false); }
    if (!msg.a) { msg._why = 'sin firma'; return Promise.resolve(false); }
    var self = this;
    var l = msg.l || 0, extra = typeof msg.z === 'string' ? '|' + msg.o + '|' + msg.oa + '|' + msg.z + (msg.x ? '|x' + msg.x : '') + (msg.u ? '|u' + msg.u : '') : ''; // S1: el resumen entra en la firma (S2/S3: y la versión)
    return this._whenMyNx().then(function(me) {
      return e2eAckTag(c.publicKey, 'sr|' + want.n + '|' + l + '|' + nx + '|' + _normId(me) + extra);
    }).then(function(exp) { var ok = !!exp && _ctEq(String(msg.a), exp); if (!ok) { msg._why = 'firma que no cuadra'; return false; } // i18n-ok
      // r1 (revisora 00:35): el número se gasta SOLO tras una firma válida (una mal firmada no lo quema) y una sola vez (también tras
      // reiniciar): si otra respuesta con el mismo número ya lo gastó mientras se comprobaba esta, esta es la repetida
      var cur = self._ssNonces.get(nx) || [], t1 = Date.now();
      if (!cur.some(function(w) { return w.n === want.n; })) { msg._why = 'repetida'; return false; }  // i18n-ok
      self._ssNonces.set(nx, cur.filter(function(w) { return w.n !== want.n && t1 - w.at <= SS_TTL; })); _ssSave(self);
      msg._n = want.n; self._ssUsedNote(nx, want.n); return true; }, function() { msg._why = 'firma que no cuadra'; return false; }); // i18n-ok: motivo para el registro
  },
  // 06-12: números de sincronía ya usados con una respuesta BIEN firmada (solo esas: una mal firmada no puede marcar «repetida» la buena)
  _ssUsedNote(nx, n) {
    if (!this._ssUsed) this._ssUsed = new Map();
    var u0 = (this._ssUsed.get(nx) || []).slice(-15); u0.push(n); this._ssUsed.set(nx, u0);
    if (this._ssUsed.size > 200) this._ssUsed.delete(this._ssUsed.keys().next().value);
    _ssSave(this);
  },
  sendSessionSync(deviceId, peerNexoId) {
    var self = this;
    var myLastSeq = 0;
    if (window.vaultLoadMessages) {
      // dueño 09-12 («la sincronía arranca DESPUÉS de que hayan llegado»): frío, vuelta a la app, abrir el chat desde el aviso, saludo del enlace
      afterArrivals(self.ble, 'sincronía con ' + peerNexoId).then(function() { return self._whenMyNx(); }).then(function(me) { if (!me) throw new Error('sin ID propio'); return Promise.all([window.vaultLoadMessages(peerNexoId), self._syncSummary(peerNexoId, 0).catch(function() { return null; })]); }).then(function(rr) {
        var msgs = rr[0], S1 = rr[1];
        myLastSeq = _maxSeqFromPeer(msgs);
        // C-N10: número al azar que la respuesta («sr») tiene que firmar (por contacto; un solo uso, guardado 24 h: palomitas (k))
        var n = Array.prototype.map.call(window.crypto.getRandomValues(new Uint8Array(8)), function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        _ssLoad(self);
        var snx = _normId(peerNexoId), now0 = Date.now();
        var pend = (self._ssNonces.get(snx) || []).filter(function(w) { return now0 - w.at <= SS_TTL; }).slice(-7);
        var cc = typeof self._contactOf === 'function' ? self._contactOf(null, snx) : null;
        pend.push({ n: n, at: now0, k: cc && cc.publicKey ? String(cc.publicKey).slice(-16) : '' }); // k2: si la clave cambia, el número no vale
        self._ssNonces.set(snx, pend);
        if (self._ssNonces.size > 200) self._ssNonces.delete(self._ssNonces.keys().next().value);
        _ssSave(self);
        var ssObj = { v: PROTOCOL_VERSION, t: 'ss', fr: self.ble.localNexoId, l: myLastSeq, n: n };
        if (S1) { ssObj.o = S1.own; ssObj.x = SYNC_X; if (S1.sc) ssObj.u = S1.sc.h; } // S1: pide el resumen del chat (lo más viejo que guardo si estoy cerca del tope; 0 = todo); S2/S3: x
        try { var pl = self._syncPulling && self._syncPulling(snx); if (pl && !pl.told) { ssObj.p = 1; pl.told = true; } } catch (eP) {} // deslizar: el otro también va hasta igual
        var payload = JSON.stringify(ssObj);
        if (self.ble && self.ble._sendMessageNative) {
          self.ble._sendMessageNative(deviceId, payload, null).catch(function(){});
        }
      }).catch(function(){});
    }
  },
};
