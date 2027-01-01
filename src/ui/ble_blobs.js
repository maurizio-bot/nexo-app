import { cabeSat } from '../net/satelite.js'; import { esNotas } from './notas.js'; // D-2
import { rxClave } from '../core/id_autor.js';
import { rxTrasGuardar, rxTandaEspera } from './rx_disco.js'; import { ptrGuarda, ptrQuita, ptrVuelve } from './ble_blobs_disco.js'; import { segundaVuelve } from './segunda_disco.js'; // S-29, F-73
import { _normId, _vaultLoadMessages, _vaultAppendMessage, _safeDispatchEvent, _netNx, BLE_STATES, BT_FILE_MAX_CHARS, _isPathDev, _hasNativeMethod, _safeNativeCall } from './ble_helpers.js';
import { pointerReusable, blobMailboxEligible, validatePointer, loadBlobSeen, _b64Bytes as _blobB64Bytes, saveBlobSeen, MAX_CONCURRENT as BLOB_MAX_CONCURRENT, fetchBlob, _fetchRetryDelay, loadCitaOut, loadCitaIn, MAILBOX_MAX_BYTES as BLOB_MAILBOX_MAX_BYTES, saveCitaOut, validateCita, saveCitaIn } from '../net/blob_mailbox.js';
import { NET_MAX_B64_BYTES } from '../core/ruta/topes.js'; // de core: el transporte no carga la interfaz (rojo rev/8efe390)
import { puedeSalir, sinSalida } from './bloqueo.js'; import { _netArchivo, metaDeFuera } from './ble_ack_shared.js'; // 07-12 (C1): «¿lleva internet este archivo?» lo decide elegir.js
// F-208: entre el comienzo de un intento y el del siguiente adelantado por una señal, según cuántas veces seguidas contestaron los relés que no lo tienen
var PRISA_MS = 10000, FRENO_MS = [0, 0, PRISA_MS, 60000, 5 * 60000, 30 * 60000];
// Métodos de BLE_MESSAGE_METHODS: ARCHIVOS: buzón de archivos en relés, citas para bajarlos y el envío de archivos.
// Reestructuración 15-11: movidos TAL CUAL desde ble_messages.js, que los une en BLE_MESSAGE_METHODS.
export const BLE_BLOB_METHODS = {

  // Fase B/C: archivo a un contacto AUSENTE (ni Bluetooth listo, ni Wi-Fi, ni en línea por internet) teniendo yo internet →
  // BUZÓN DE ARCHIVOS (≤ 5 MB; no Jump): cifrado una vez en los relés + puntero E2E en su buzón. Fase C: si el adjunto trae un
  // puntero VIGENTE (meta.blobPtr: ya vive en los relés —reenvío de algo recibido o enviado por el buzón—) va POR REFERENCIA
  // también a un contacto EN LÍNEA solo por internet (0 subidas); con Bluetooth/Wi-Fi listos sigue el camino local directo.
  // Devuelve la promesa del envío (✓ al guardarse el puntero) o null si no aplica.
  // `sinBle` (14 E4a, CAMBIOS (B) 843c17b): quien llama ya sabe que el Bluetooth no confirma (elegir() sin ble): su enlace «listo» no lo frena
  _fileToBlobMailbox(nexoId, fileId, base64Data, meta, online, sinBle) {
    var self = this, nx = _normId(nexoId), net = self.net;
    if (!nx || !net || !self.ackSystem || typeof self.ackSystem._sendFileViaBlobMailbox !== 'function') return null;
    if (self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(nx)) return null;
    if (!sinBle && typeof self._bleReadyFor === 'function' && self._bleReadyFor(nx)) return null;
    var byRef = pointerReusable(meta && meta.blobPtr);
    var bridged = typeof net.viaBridge === 'function' && net.viaBridge(nx); // puente parte 4: en línea, pero por un puente
    // 3128: EN LÍNEA solo por los relés (sin Tor directo) también va al buzón de archivos (ver _blobOnlineOk)
    var relaysOnline = !!online && self._blobOnlineOk(nx);
    if (!byRef && !bridged && !relaysOnline && (typeof net.canReach !== 'function' || (typeof self._netLlego === 'function' ? self._netLlego(nx) : net.canReach(nx)))) return null;
    if (!net.mailboxFilesOk(nx, base64Data && base64Data.length) || !blobMailboxEligible(base64Data, meta)) return null; // por un puente: solo lo pequeño (parte 3)
    // P4·F4 r2: si el buzón de archivos falla (rechaza), «le llega por buzón/FCM» se apaga hasta que llegue algo real suyo (net.alcanza)
    return Promise.resolve(self.ackSystem._sendFileViaBlobMailbox(nx, fileId, base64Data, meta)).catch(function(e) { try { if (typeof net.alcFalla === 'function') net.alcFalla(nx); } catch (x) {} throw e; });
  },
  // 3128 (diagnóstico S24 3067 15-11 08:41, «Velocidad de hoy»: archivos por internet 2,1 KB/s de media; por el buzón de archivos
  // 116 KB/s al subir y 54 KB/s al bajar): una foto o nota de voz a un contacto EN LÍNEA solo por los relés iba como flujo por
  // trozos (cada ventana espera la confirmación del otro a través de los relés y, con su app dormida, no avanza: una nota de voz
  // de 53 s = 1,2 MB a ~2 KB/s son ~10 min) y cada trozo le llegaba repetido por cada relé. Ahora va al buzón de archivos: se
  // cifra una vez, se sube en trozos de 40 KB sin esperar a nadie y el otro baja cada trozo de UN relé, por su id. Por Tor
  // directo (una conexión entre los dos, sin relés) sigue el flujo por trozos. Perilla de pruebas: NEXO_BLOB_ONLINE = false.
  _blobOnlineOk(nx) {
    var net = this.net;
    if (typeof window !== 'undefined' && window.NEXO_BLOB_ONLINE === false) return false;
    if (!net || typeof net.canReach !== 'function' || !(typeof this._netLlego === 'function' ? this._netLlego(nx) : net.canReach(nx))) return false;
    return !(typeof net.via === 'function' && net.via(nx) === 'tor');
  },
  // ===== Fase B/C: llegó un PUNTERO a un archivo del buzón de relés (1-a-1 o dentro de un sobre de GRUPO) =====
  // Orden obligatorio: techos anti-DoS (validatePointer, sin reservar nada) → ¿ya tengo este blob? (dedup local por huella,
  // Fase C) → si no, bajar por id de los relés del puntero → verificar cada trozo por su id → armar → huella → descifrar (GCM)
  // → recién entonces guardar, mostrar, avisar y confirmar (✓✓), reinyectando el adjunto completo por el mismo camino que un
  // adjunto normal (mismo msgId, mismo sobre E2E; en grupo, el mismo sobre nexo_grp con el adjunto entero). El puntero se
  // guarda en el mensaje (meta.blobPtr): un reenvío va por referencia. Dedup: un puntero repetido solo re-confirma. Si la
  // bajada falla, reintento con freno (30 s → 2 m → 8 m → 30 m…) hasta que caduque; máximo BLOB_MAX_CONCURRENT bajadas a la vez.
  _blobPointerReceived(deviceId, senderUUID, messageId, att, data, ackTo, genv) {
    var self = this;
    var hecho = data && data._hecho, k = rxClave(senderUUID, messageId); // SEG-M5b
    // S-29: repetido: si aún se está guardando, el ✓✓ espera al disco (antes salía ya, y si Android mataba la app se perdía confirmado)
    // F-21: si la sincronía dice que me falta (lo perdí con la app abierta), entra aunque ya lo recibiera (como en ble_receive.js)
    if (self._receivedMessageIds.has(k) && self.ackSystem && typeof self.ackSystem.syncBypassDedup === 'function') self.ackSystem.syncBypassDedup(messageId, senderUUID);
    if (self._receivedMessageIds.has(k)) { rxTrasGuardar(self, messageId, function(ok) { if (ok && self.ackSystem) self.ackSystem.sendAck(deviceId, messageId, ackTo, { got: 1 }); if (hecho) hecho(ok); }, senderUUID); return; } // F-282: ya lo tengo
    var why = validatePointer(att.ptr);
    if (why) { ptrQuita(self, k); console.warn('[BLOB] Puntero de ' + senderUUID + ' rechazado (' + why + '): no se baja nada'); if (hecho) hecho(false); return; }
    if (!self._blobIn) self._blobIn = new Map();
    // F-21 (lectura en frío): lo subió otra vez (otros trozos, otra llave) porque los de antes se perdieron: se baja lo nuevo, no lo viejo hasta que caduque
    var viejo = self._blobIn.get(k);
    if (viejo && viejo.att.ptr.hash !== att.ptr.hash) {
      viejo.att = att; viejo.tries = viejo.vacios = viejo.muertos = 0; viejo.enDisco = ptrGuarda(self, viejo);
      if (viejo.timer) { clearTimeout(viejo.timer); viejo.timer = null; }
      console.log('[BLOB] ' + messageId + ': ' + senderUUID + ' lo subió otra vez: bajo lo nuevo'); // i18n-ok: registro
      if (!viejo.running) setTimeout(function() { self._blobRunQueue(); }, 0);
    }
    if (self._blobIn.has(k)) { rxTandaEspera(self, self._blobIn.get(k).enDisco); if (hecho) self._blobIn.get(k).hechos.push(hecho); return; } // ya bajando / en cola
    var job = { k: k, deviceId: deviceId, senderUUID: senderUUID, messageId: messageId, att: att, data: data, ackTo: ackTo, genv: genv || null, tries: 0, vacios: 0, muertos: 0, senal: '', ini: 0, running: false, timer: null, t0: Date.now(), hechos: hecho ? [hecho] : [] };
    self._blobIn.set(k, job);
    job.enDisco = ptrGuarda(self, job); rxTandaEspera(self, job.enDisco); // F-73: hasta estar en disco, el nativo lo conserva
    self._blobProgress(job, 0, 'receiving'); // dueño 23-11: el aviso llegaba antes que el audio; en el chat ya se ve «Recibiendo audio… 0 %»
    console.log('[BLOB] Puntero de ' + senderUUID + (genv ? ' (grupo ' + genv.g + ')' : '') + ' (' + att.attachmentType + ', ' + att.ptr.chunks.length + ' trozos, ' + Math.round(att.ptr.raw / 1024) + ' KB): bajo del buzón de archivos');
    self._blobRunQueue();
  },
  // Dueño 23-11 («primero llega la notificación y luego tarda y llega el audio»): el aviso sale al llegar el puntero, pero el chat no
  // enseñaba nada hasta tener el archivo bajado de los relés. Ahora, como un archivo por Bluetooth, una burbuja «Recibiendo audio… N %»
  // aparece al momento en el chat abierto y se cambia por el mensaje al terminar (o se quita si no se pudo).
  _blobProgress(j, pct, status) {
    if (status === 'receiving') pct = j.pct = Math.max(j.pct || 0, pct); // F-208: no va hacia atrás en otro intento
    try {
      var chat = j.genv ? _normId(j.genv.g) : _normId(j.senderUUID), meta = (j.att && j.att.meta) || {};
      window.dispatchEvent(new CustomEvent('nexo:ble:fileProgress', { detail: { fileId: j.messageId, sent: 0, total: 0, status: status, percent: pct, direction: 'in',
        senderNexoId: chat, fileType: j.att && j.att.attachmentType, mime: meta.mime || meta.mimeType } }));
    } catch (e) {}
  },
  _blobSeenMap() { if (!this._blobSeen) this._blobSeen = loadBlobSeen(); return this._blobSeen; },
  // Fase C (dedup local por huella): ¿ya tengo este mismo blob (misma huella y misma llave) en algún chat? → su contenido, sin bajar
  _blobTryLocal(j) {
    var self = this, ptr = j.att.ptr, seen = self._blobSeenMap().get(ptr.hash);
    if (!seen || seen.k !== ptr.k || typeof window === 'undefined' || !window.vaultLoadMessages) return Promise.resolve(null);
    return window.vaultLoadMessages(seen.chat).then(function(list) {
      var m = (list || []).find(function(x) { return (x.messageId || x.msgId) === seen.msgId && x.attachmentType && !x.deleted; });
      if (!m) return null;
      if (m.attachmentPayload && typeof m.attachmentPayload === 'string' && m.attachmentPayload.length > 16) return m.attachmentPayload;
      return (m.attachmentRef && window.vaultLoadFile) ? window.vaultLoadFile(m.attachmentRef) : null;
    }).then(function(b64) { return (typeof b64 === 'string' && _blobB64Bytes(b64) === ptr.raw) ? b64 : null; }).catch(function() { return null; });
  },
  _blobComplete(j, b64, how, nuevos) { // nuevos: bytes que bajó ESTE intento (lo demás ya estaba de otro)
    var self = this;
    self._blobIn.delete(j.k);
    // 3081: velocidad de bajada del buzón de archivos. 3232 (resúmenes del 17-11: «recibidos» a 0,3–3 KB/s de media y «enviados» a
    // 40–160): se medía desde que llegó el aviso, con la cola, los reintentos (30 s, 2 min, 8 min…) y la app dormida dentro. Ahora la
    // velocidad es la de la bajada que funcionó; la espera y los intentos van al registro aparte.
    var now = Date.now(), tf = j.tf || j.t0;
    try { if (tf && typeof window.NEXO_noteSpeed === 'function') window.NEXO_noteSpeed('buzon', 'in', nuevos > 0 ? Math.min(nuevos, _blobB64Bytes(b64)) : _blobB64Bytes(b64), now - tf); } catch (e) {}
    if (j.t0 && tf && (tf - j.t0 > 5000 || j.tries > 1)) console.log('[BLOB] ' + j.messageId + ': esperó ' + Math.round((tf - j.t0) / 1000) + ' s antes de bajarse (' + j.tries + ' intento(s)); la bajada tardó ' + Math.round((now - tf) / 100) / 10 + ' s');
    var meta = metaDeFuera(j.att.meta); meta.blobPtr = j.att.ptr; // Fase C: un reenvío va por referencia
    var full = { type: 'attachment', attachmentType: j.att.attachmentType, payload: b64, meta: meta };
    var chat = j.genv ? _normId(j.genv.g) : _normId(j.senderUUID);
    try { var seen = self._blobSeenMap(); seen.set(j.att.ptr.hash, { k: j.att.ptr.k, chat: chat, msgId: j.messageId, at: Date.now() }); saveBlobSeen(seen); } catch (e) {}
    var text = j.genv ? JSON.stringify(Object.assign({}, j.genv, { c: JSON.stringify(full) })) : JSON.stringify(full);
    var env = { v: 1, type: 'chat', from: j.senderUUID, msgId: j.messageId, ts: j.data.timestamp || Date.now(), payload: { text: text, e2e: true, senderNexoId: j.senderUUID } };
    if (!j.genv) env.payload.attachment = full;
    var wire = JSON.stringify(env);
    self._blobProgress(j, 100, 'done');
    console.log('[BLOB] ' + j.messageId + ' ' + how + ' (' + Math.round(_blobB64Bytes(b64) / 1024) + ' KB): se guarda y se confirma');
    self._handlePayload(Object.assign({}, j.data, { content: wire, data: wire, reassembled: true, _blobResolved: true }));
    if (!self._receivedMessageIds.has(j.k)) { ptrQuita(self, j.k); j.hechos.forEach(function(h) { h(false); }); } // no entró (p. ej. lo bloqueé mientras bajaba)
    else rxTrasGuardar(self, j.messageId, function(ok) { if (ok) ptrQuita(self, j.k); j.hechos.forEach(function(h) { h(ok); }); }, j.senderUUID);
    self._blobRunQueue();
  },
  _blobRunQueue() {
    var self = this;
    if (!self._blobIn) return;
    var running = 0;
    self._blobIn.forEach(function(j) { if (j.running) running++; });
    self._blobIn.forEach(function(j) {
      if (running >= BLOB_MAX_CONCURRENT || j.running || j.timer || !cabeSat(self.net, j.att && j.att.ptr ? Math.ceil(j.att.ptr.size * 4 / 3) : 0)) return; // F-39: por satélite espera, sin gastar intentos
      running++; j.running = true; j.tries++; j.senal = ''; j.ini = Date.now();
      var att0 = j.att; // F-21: el puntero de ESTE intento (puede llegar otro mientras baja)
      var viaGw = !!(self.net && typeof self.net.gwOnly === 'function' && self.net.gwOnly()); // 3179: este intento va por un puente
      self._blobTryLocal(j).then(function(local) {
        if (local) { j.t0 = 0; return self._blobComplete(j, local, 'ya lo tenía (mismo archivo, no se baja nada)'); }
        j.tf = Date.now();   // 3232: empieza ESTE intento de bajada (la velocidad se mide desde aquí, no desde que llegó el aviso)
        return fetchBlob(self.net, j.att.ptr, { partes: j.partes || (j.partes = {}), log: function(s) { console.log(s); }, progress: function(got, n) { if (n > 1) self._blobProgress(j, Math.floor(got * 100 / n), 'receiving'); } }).then(function(res) {
          self._blobComplete(j, res.b64, 'bajado y verificado (' + res.relays + ' relés, ' + res.bad + ' trozos malos descartados)', res.nuevos);
        });
      }).catch(function(e) {
        j.running = false;
        if (j.att !== att0) { j.tries = j.vacios = j.muertos = 0; self._blobRunQueue(); return; } // falló el viejo: ya, con el nuevo
        var expMs = (j.att.ptr.expires || 0) * 1000;
        if (e && (e.code === 'BLOB_PTR' || e.code === 'BLOB_GCM' || e.code === 'BLOB_HASH')) { console.warn('[BLOB] ' + j.messageId + ' descartado: ' + e.message); self._blobProgress(j, 0, 'failed'); self._blobIn.delete(j.k); ptrQuita(self, j.k); j.hechos.forEach(function(h) { h(false); }); self._blobRunQueue(); return; }
        if (Date.now() + 30000 > expMs) { console.warn('[BLOB] ' + j.messageId + ' caducó sin poder bajarse (' + (e && e.message) + ')'); self._blobProgress(j, 0, 'failed'); self._blobIn.delete(j.k); ptrQuita(self, j.k); j.hechos.forEach(function(h) { h(false); }); self._blobRunQueue(); return; }
        // Cuenta el intento en que algún relé CONTESTÓ y no lo tenía; si bajó algo, se empieza de cero; si nadie contestó no había conexión: aparte
        if (e && e.nuevos > 0) j.vacios = j.muertos = 0; else if (e && e.contesto) { j.vacios++; j.muertos = 0; } else j.muertos++;
        // 3179: el intento iba por un puente y mientras tanto volvió el internet PROPIO: se reintenta ya por él (no a su turno)
        if (viaGw && self.net && typeof self.net._realOpenCount === 'function' && self.net._realOpenCount() > 0) j.senal = 'red';
        var wait = self._blobCuando(j);
        console.warn('[BLOB] ' + j.messageId + ' no se pudo bajar (' + (e && e.message) + '): reintento en ' + Math.round(wait / 1000) + ' s');
        self._blobPon(j, wait);
        self._blobRunQueue();
      });
    });
  },
  // ===== Fase D (2972): la «CITA» para archivos > 5 MB (no caben en el buzón de archivos) a un contacto AUSENTE =====
  // Emisor: deja en su buzón un aviso chiquito (nombre, tamaño, id) UNA vez por archivo; el archivo queda ⏳ y entra al toque FCM
  // por pendientes (Fase A). Receptor: marcador «esperando» en el chat, contesta «ya estoy» (+ toque FCM al emisor) y entra al
  // toque mutuo; cuando coinciden, el flujo directo de siempre lo entrega y el marcador se vuelve el archivo (mismo id).
  _citaOutMap() { if (!this._citaOut) this._citaOut = loadCitaOut(); return this._citaOut; },
  _citaInMap() { if (!this._citaIn) this._citaIn = loadCitaIn(); return this._citaIn; },
  _fileCita(nexoId, fileId, base64Data, meta) {
    var bytes = (typeof base64Data === 'string') ? Math.floor(base64Data.length * 3 / 4) : Number(base64Data) || 0;
    return this._fileCitaBytes(nexoId, fileId, bytes, meta);
  },
  _fileCitaBytes(nexoId, fileId, bytes, meta) {
    var self = this, nx = _normId(nexoId), net = self.net, type = (meta && meta.type) || 'file';
    if (!nx || !fileId || !net || !bytes || bytes <= BLOB_MAILBOX_MAX_BYTES) return false; // ≤ 5 MB: eso es el buzón de archivos
    // 3163: ni un «ver una vez» (el vídeo original > 5 MB): su aviso sería una burbuja «una vez» sin vídeo que se gastaría al tocarla;
    // queda ⏳ y sale directo (con la marca) cuando coincidan
    if (meta && (meta.dst || meta.fwd || meta.big || meta.hdFor || meta.once)) return false;
    if (type !== 'image' && type !== 'video' && type !== 'file') return false;
    if (typeof net.canReach !== 'function' || (typeof self._netLlego === 'function' ? self._netLlego(nx) : net.canReach(nx)) || typeof net.mailboxFilesOk !== 'function' || !net.mailboxFilesOk(nx)) return false;
    if (self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(nx)) return false;
    if (typeof self._bleReadyFor === 'function' && self._bleReadyFor(nx)) return false;
    var out = self._citaOutMap(), prev = out.get(String(fileId));
    self._noteWakePending(nx); // el archivo grande pendiente entra al toque por pendientes (Fase A)
    if (prev && prev.cid === nx) return true; // ya avisado
    var metaWire = Object.assign({}, meta || {}); delete metaWire.to; delete metaWire.blobPtr; delete metaWire.thumb;
    var att = { type: 'attachment', attachmentType: type, payload: 'cita', meta: Object.assign({}, metaWire, { cita: 1, size: bytes }),
      cita: { v: 1, id: String(fileId), bytes: bytes, name: metaWire.name ? String(metaWire.name).substring(0, 200) : undefined, mime: metaWire.mime ? String(metaWire.mime).substring(0, 100) : undefined } };
    out.set(String(fileId), { cid: nx, at: Date.now(), bytes: bytes }); saveCitaOut(out);
    console.log('[CITA] ' + fileId + ' (' + Math.round(bytes / 1048576) + ' MB) a ' + nx + ' ausente: le dejo el aviso en su buzón; el archivo queda ⏳ hasta coincidir');
    if (self.ackSystem && typeof self.ackSystem._dispatchStatus === 'function') self.ackSystem._dispatchStatus(String(fileId), 'pending'); // ⏳ «esperando que se conecte» visible (contratos §7), nunca ✗
    self._sendViaNetMailbox(nx, JSON.stringify(att), String(fileId) + '_c').catch(function(e) { out.delete(String(fileId)); saveCitaOut(out); console.warn('[CITA] el aviso de ' + fileId + ' no salió: ' + (e && e.message)); });
    return true;
  },
  _fileCitaFromMsg(nexoId, m) {
    var t = m.attachmentType, mm = m.attachmentMeta || {}, p = m.attachmentPayload;
    var bytes = (typeof p === 'string' && p.length > 16) ? Math.floor(p.length * 3 / 4) : Number(mm.size) || 0;
    if (!t || mm.big) return false;
    return this._fileCitaBytes(nexoId, m.messageId || m.msgId || m.id, bytes, Object.assign({ type: t }, mm));
  },
  _citaReceived(deviceId, senderUUID, messageId, att, data, ackTo) {
    var self = this, why = validateCita(att.cita);
    if (self.ackSystem && messageId) self.ackSystem.sendAck(deviceId, messageId, ackTo);
    if (why) { console.warn('[CITA] aviso de ' + senderUUID + ' rechazado (' + why + ')'); return; }
    if (messageId && self._receivedMessageIds.has(rxClave(senderUUID, messageId))) return;
    if (messageId) self._receivedMessageIds.add(rxClave(senderUUID, messageId));
    var fileId = att.cita.id, nx = _normId(senderUUID), inMap = self._citaInMap();
    if (inMap.has(fileId)) { self._citaReply(nx, fileId); return; }
    inMap.set(fileId, { from: nx, bytes: att.cita.bytes, at: Date.now() }); saveCitaIn(inMap);
    var meta = metaDeFuera(att.meta);
    meta.cita = { bytes: att.cita.bytes, from: nx, at: Date.now(), realType: att.attachmentType };
    if (att.cita.name && !meta.name) meta.name = att.cita.name;
    if (att.cita.mime && !meta.mime) meta.mime = att.cita.mime;
    if (!meta.size) meta.size = att.cita.bytes;
    var marker = { type: 'attachment', attachmentType: 'file', payload: 'cita', meta: meta };
    var ts = data.timestamp || Date.now();
    var vaultMsg = { messageId: fileId, content: JSON.stringify(marker), _own: false, status: 'delivered', timestamp: ts, senderName: '', senderNexoId: nx, seq: 0,
      attachmentType: 'file', attachmentPayload: null, attachmentMeta: meta };
    console.log('[CITA] ' + nx + ' tiene un archivo de ' + Math.round(att.cita.bytes / 1048576) + ' MB para mí (' + fileId + '): marcador en el chat, le aviso que ya estoy y lo toco si hace falta');
    _vaultLoadMessages(nx).then(function(list) {
      var cur = (list || []).find(function(x) { return (x.messageId || x.msgId) === fileId; });
      if (cur && (cur.attachmentPayload || cur.attachmentRef || cur.attQuitado)) { inMap.delete(fileId); saveCitaIn(inMap); return; } // ya lo tengo (o lo tuve: D-13)
      if (!cur) _vaultAppendMessage(nx, vaultMsg, false);
      self.noteContactMessage(nx, '📦 ' + (meta.name || 'archivo'), ts, fileId); // 3183: con su id
      _safeDispatchEvent('nexo:ble:messageReceived', { deviceId: deviceId, deviceUUID: nx, content: vaultMsg.content, messageId: fileId, senderName: '', senderNexoId: nx, seq: 0, timestamp: ts, attachmentType: 'file', attachmentPayload: null, attachmentMeta: meta });
    }).catch(function() {});
    self._noteWakePending(nx); // toque MUTUO (Fase A): si el que tiene el archivo duerme, lo despierto yo con freno creciente
    self._citaReply(nx, fileId);
  },
  _citaReply(nx, fileId) {
    var self = this;
    if (!self.net || typeof self.net.mailboxOk !== 'function' || !self.net.mailboxOk(nx)) return;
    var wire = JSON.stringify({ type: 'nexo_cita', id: String(fileId), ok: 1 });
    self._sendViaNetMailbox(nx, wire, 'cr' + String(fileId).replace(/[^A-Za-z0-9]/g, '').substring(0, 40) + Date.now().toString(36)).catch(function() {});
  },
  _onCitaReply(from, sig) {
    var self = this, nx = _normId(from);
    console.log('[CITA] ' + nx + ' ya está (espera ' + (sig && sig.id) + '): saludo y reenvío lo pendiente en cuanto lo vea en línea');
    try { if (self.net && typeof self.net.greet === 'function') self.net.greet(); } catch (e) {}
    self._avisar(nx, 'cita_lista', 2500);
    self._avisar(nx, 'cita_lista', 15000);
  },
  _citaResolved(fileId) {
    if (!fileId) return;
    var m = this._citaInMap();
    if (!m.has(fileId)) return;
    m.delete(fileId); saveCitaIn(m);
    console.log('[CITA] ' + fileId + ' llegó: marcador cumplido');
  },
  // ¿Sigo esperando un archivo grande de este contacto? (mantiene el toque mutuo de la Fase A)
  _citaPendingFrom(nx) {
    var m = this._citaInMap(), any = false; nx = _normId(nx);
    m.forEach(function(v) { if (v && _normId(v.from) === nx) any = true; });
    return any;
  },
  // Volvió internet / un relé: reintentar ya lo que esperaba su turno
  _blobRetryNow() {
    var self = this;
    ptrVuelve(self); segundaVuelve(self);
    if (!self._blobIn || !self._blobIn.size) return;
    self._blobIn.forEach(function(j) { self._blobSenal(j, 'red'); });
    self._blobRunQueue();
  },

  // F-208: algo de ese contacto acaba de llegar por internet, o un toque, o volvió la app (nx vacío = de todos): hay red, lo que esperaba se adelanta
  _blobPrisa(nx) {
    var self = this, k = _normId(nx || '');
    if (!self._blobIn || !self._blobIn.size) return;
    self._blobIn.forEach(function(j) { if (!k || _normId(j.senderUUID) === k) self._blobSenal(j, 'algo'); });
    self._blobRunQueue();
  },
  // Una señal ('red' = se reconectó; 'algo' = la de _blobPrisa). Al que está bajando se le apunta: si falla, cuenta entonces.
  _blobSenal(j, senal) {
    if (j.running) { if (j.senal !== 'red') j.senal = senal; return; }
    if (!j.timer) return;
    j.senal = senal; var ms = this._blobCuando(j);
    if (!ms) { clearTimeout(j.timer); j.timer = null; } else if (Date.now() + ms < j.vence) this._blobPon(j, ms);
  },
  _blobPon(j, ms) {
    var self = this;
    clearTimeout(j.timer); j.vence = Date.now() + ms;
    j.timer = setTimeout(function() { j.timer = null; self._blobRunQueue(); }, ms);
  },
  // El ÚNICO sitio que decide cuánto falta para el siguiente intento de un archivo que no se pudo bajar:
  //   · se reconectó → ya;  · otra señal → ya, pero cada vez más separados si los relés contestan que no lo tienen (FRENO_MS);
  //   · sin señal → 30 s, 2, 8, 30 min. Los intentos sin conexión solo alargan esta, y la primera señal los perdona.
  _blobCuando(j) {
    var s = j.senal, hace = Date.now() - j.ini; j.senal = '';
    if (s) j.muertos = 0;
    if (s === 'red') return 0;
    if (!s) return _fetchRetryDelay(Math.max(j.vacios, j.muertos));
    var freno = j.tries > 1 ? Math.max(PRISA_MS, FRENO_MS[Math.min(j.vacios, FRENO_MS.length - 1)]) : 0;
    return hace >= 0 && hace < freno ? freno - hace : 0;
  },

  sendFile(deviceUUID, fileId, base64Data, meta) {
    if (esNotas(deviceUUID)) return Promise.resolve(); // D-2
    var self = this;
    // 3197 (hallazgo del ayudante de la 3193, 17-11): en vuelo desde ya hasta que lo toma el sistema de envío (flujo por trozos o buzón
    // de archivos, que tienen su propia marca) o falla. Antes, en el margen de 0,5 s de abajo el reenvío de pendientes lo mandaba por
    // trozos y este envío lo subía además al buzón de archivos
    var held = self._holdOut(fileId); if (typeof self._frenoNuevo === 'function') self._frenoNuevo(deviceUUID, fileId); // F-210
    var out = new Promise(function(resolve, reject) {
      try {
        var uuid = _normId(deviceUUID);
        if (!uuid) { reject(new Error('deviceUUID vacio')); return; }
        if (!base64Data) { reject(new Error('base64Data vacio')); return; }
        if (!puedeSalir(uuid, fileId) && !/^(fenix|gavbig)$/.test((meta && meta.type) || '')) { sinSalida().catch(reject); return; } // F-90
        if (typeof self._outboxFile === 'function') self._outboxFile(uuid, base64Data);
        // 3197: al buzón de archivos, si aplica; desde que lo toma lo marca su subida (_blobOutRunning)
        var toBlob = function(online) { var v = self._fileToBlobMailbox(uuid, fileId, base64Data, meta, online); if (v) held(); return v; };

        var deviceId = self._resolveDeviceIdForNexoId(uuid);
        if (!deviceId) {
          // Último intento: active chat (ronda 2766: no si esa dirección consta como de otro contacto)
          if (self._activeChatDeviceId === uuid && self._activeChatDeviceIdNative && !self._macOfOther(self._activeChatDeviceIdNative, uuid)) {
            deviceId = self._activeChatDeviceIdNative;
          }
        }
        if (!deviceId && self.relay && self.relay.relayHop(uuid)) deviceId = uuid;
        if (!deviceId) {
          // Fase B (build 2969): contacto AUSENTE por todos los caminos pero con internet propio → BUZÓN DE ARCHIVOS (≤ 5 MB):
          // el archivo llega aunque los dos nunca coincidan en línea. Antes: PEER_ABSENT → ⏳ hasta coincidir.
          var viaBlob0 = toBlob();
          if (viaBlob0) { viaBlob0.then(resolve, reject); return; }
          self._fileCita(uuid, fileId, base64Data, meta); // Fase D (2972): > 5 MB a un ausente → aviso chiquito en su buzón (el archivo queda ⏳)
          // v6.1.11: contacto aún no visto: el adjunto queda pendiente y se reenvía al encontrarlo
          self._markPeerLost(uuid);
          if (self.relay) self.relay.discover(uuid);
          var eNf = new Error('Contacto no disponible: queda pendiente');
          eNf.code = 'PEER_ABSENT';
          reject(eNf);
          return;
        }

        if (!self.ackSystem || typeof self.ackSystem.sendFile !== 'function') {
          reject(new Error('AckSystem no disponible'));
          return;
        }

        function startTransfer() {
          console.log('[BLEInterface] sendFile START fileId=' + fileId + ' deviceId=' + deviceId + ' b64len=' + base64Data.length);
          // Ronda 2766: a quién va (se cifra para él y solo sale por una conexión suya)
          var m2 = (meta && meta.dst) ? meta : Object.assign({}, meta || {}, { to: uuid });
          self.ackSystem.sendFile(deviceId, fileId, base64Data, m2)
            .then(function() { resolve(); })
            .catch(function(err) { reject(err); });
          held(); // 3197: ya lo tiene el sistema de envío (cifrando, flujo o cola del Bluetooth: sus marcas)
        }

        // v6.1.9: el dispositivo se resuelve en cada intento (el otro puede volver con otra dirección).
        // Si en 8 s no hay enlace listo con ese contacto: PEER_ABSENT; el adjunto queda pendiente y se
        // reenvía al reconectar. Antes esperaba ~40 s a la dirección vieja y el vídeo se perdía.
        function ensureReadyThenSend() {
          var deadline = Date.now() + 8000;
          var nudged = false;
          var planTried = false;
          (function check() {
            var dev = self._resolveDeviceIdForNexoId(uuid) || (self._macOfOther(deviceId, uuid) ? null : deviceId);
            // 3261 (diseño del dueño 20-11): Wi-Fi Direct no tiene preferencia sobre internet; entra si llega ANTES. Con el contacto en
            // línea por internet Y cerca por Bluetooth (enlace directo listo), se comparan los tiempos estimados (wifi_direct.planFor:
            // internet a la velocidad medida de este momento contra ~4 s + 5 MB/s) y, si gana claro, el archivo va por Wi-Fi Direct.
            // Si no sale, sigue por internet como iba (nunca se arrastra por Bluetooth). Antes un archivo a alguien en línea por
            // internet nunca probaba Wi-Fi Direct aunque estuviera al lado (foto del 19-11: 25 s por los relés; así ≈ 3 s).
            if (_netNx(dev) && !planTried && self.wifiDirect && typeof self.wifiDirect.planFor === 'function' && self.ackSystem && !(meta && (meta.dst || meta.blobPtr || meta.fwd))) {
              planTried = true;
              var plan = null;
              try { plan = self.wifiDirect.planFor(uuid, base64Data.length); } catch (eP) { plan = null; }
              // B.2.10 (07-12): Wi-Fi Aware, con la misma regla (llega claro antes que internet); el embudo prueba Aware antes que Wi-Fi Direct
              if (!(plan && plan.use) && self.caminos) { try { var pAw = self.caminos.planInternet(uuid, base64Data.length); if (pAw && pAw.use) plan = pAw; } catch (eA) {} }
              if (plan && plan.use && plan.dev) {
                (self.ackSystem._wdPlan || (self.ackSystem._wdPlan = new Set())).add(fileId);
                self.ackSystem.sendFile(plan.dev, fileId, base64Data, Object.assign({}, meta || {}, { to: uuid })).then(function() { resolve(); }, function(errP) {
                  if (errP && errP.code === 'WD_PLAN_FAILED') { console.warn('[WIFI-DIRECT] ' + fileId + ': ' + errP.message + ': sigue por internet'); check(); } // i18n-ok: registro
                  else reject(errP);
                });
                held();
                return;
              }
            }
            // Fase C (2971): el adjunto ya vive en los relés (puntero vigente: reenvío de algo recibido/enviado por el buzón) y el
            // contacto está solo por internet → va POR REFERENCIA (0 subidas) aunque esté en línea; con Bluetooth/Wi-Fi, directo
            if (_netNx(dev) && meta && meta.blobPtr) { var viaRef = toBlob(); if (viaRef) { viaRef.then(resolve, reject); return; } }
            // Puente parte 4: por internet con un puente de por medio (yo o él), al buzón de archivos (paquete por Wi-Fi Direct al puente)
            if (_netNx(dev) && self.net && typeof self.net.viaBridge === 'function' && self.net.viaBridge(uuid)) { var viaGw = toBlob(); if (viaGw) { viaGw.then(resolve, reject); return; } }
            // 3128: en línea solo por los relés → buzón de archivos (rápido y sin esperar a que su app conteste); > 5 MB, flujo por trozos
            if (_netNx(dev)) { var viaOn = toBlob(true); if (viaOn) { viaOn.then(resolve, reject); return; } }
            // Ronda 2780 (pedido del dueño): fotos y archivos medianos SIEMPRE se pueden mandar por internet. Si el otro
            // está en línea van por Tor directo/Wi-Fi (filesOk); si no, al buzón de los relés (mailboxOk) y llegan cuando
            // abre, igual que los textos. Bajo un tope (~6 MB de archivo): los más grandes son la fase 2 (Tor). Antes solo
            // salían con los dos en Wi-Fi; por eso una foto a un contacto lejano/desconectado no llegaba.
            var netMediaOk = _netArchivo(self.net, uuid, { len: base64Data.length, tope: NET_MAX_B64_BYTES }); // por un puente: solo lo pequeño (parte 3); 07-12: lo decide elegir.js
            var netNo = !!_netNx(dev) && !netMediaOk;
            if (netNo) dev = self._bleReadyFor(uuid) || dev;
            var st = self._getDeviceState(dev);
            if ((!netNo || !_netNx(dev)) && (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY)) {
              deviceId = dev;
              startTransfer();
              return;
            }
            // v6.3.0 Jump: por otro teléfono si hay ruta
            var rh = self.relay && self.relay.relayHop(uuid, { files: true });
            // Fase C (2971): un puente por INTERNET (2 saltos cargando a otro teléfono, con su dato) no le gana al buzón de archivos
            // (una copia en los relés + toque FCM) si el archivo puede ir por ahí; con puntero vigente va por referencia (0 bytes).
            // Un puente por Bluetooth (local, gratis) sí va primero.
            if (rh && _netNx(rh.deviceId)) { var viaBlobJ = toBlob(); if (viaBlobJ) { viaBlobJ.then(resolve, reject); return; } }
            // 3053 (diagnóstico del vivo 12-11 22:00): un archivo que no cabe por Bluetooth no sale por Jump, aunque el primer tramo
            // sea Wi-Fi: algún tramo siguiente es Bluetooth (el puente no tiene Wi-Fi ni internet con él, si no iría directo)
            if (rh && typeof base64Data === 'string' && base64Data.length > BT_FILE_MAX_CHARS && !(meta && meta.big)) {
              console.log('[JUMP] ' + fileId + ' (' + Math.round(base64Data.length * 3 / 4 / 1024) + ' KB) no cabe por Bluetooth: no va por el puente ' + rh.via + ', espera Wi-Fi/internet con ' + uuid);
              rh = null;
            }
            // F-178: un salto que acaba en el internet de otro, sin internet propio, también gasta de mis megas; sin sitio, espera
            var mb = rh && rh.net && self.net && self.net.gw && !self.net._realOpenCount() ? self.net.gw.mb : null;
            if (mb && !mb.cabe(base64Data.length)) { console.log('[JUMP] ' + fileId + ': sin megas de internet prestado, espera'); rh = null; } // i18n-ok: registro
            if (rh) {
              if (mb) { var de0 = resolve, no0 = reject, mk = 's' + String(fileId).slice(-15); mb.abre(mk, base64Data.length); resolve = function(v) { mb.paga(mk, base64Data.length); mb.cierra(mk); de0(v); }; reject = function(e) { mb.cierra(mk); no0(e); }; }
              deviceId = rh.deviceId;
              meta = Object.assign({}, meta || {}, { dst: uuid });
              console.log('[JUMP] Adjunto ' + fileId + ' a ' + uuid + ' por ' + rh.via);
              self._noteRelayedOut(fileId, uuid);
              self.relay.plan(uuid, (meta && meta.type) || 'file', base64Data.length);
              startTransfer();
              return;
            }
            // Fase B (build 2969): sin enlace listo ni ruta Jump, nada conectándose y el contacto AUSENTE por internet → al
            // BUZÓN DE ARCHIVOS ya (no se esperan los 8 s: no hay nada que esperar). Si algo se está conectando, se le da
            // el plazo; al vencer, también va al buzón de archivos antes que quedar ⏳.
            var busy = st.state === BLE_STATES.CONNECTING || st.state === BLE_STATES.DISCOVERING_SERVICES;
            if (!busy || Date.now() >= deadline) {
              var viaBlob = toBlob();
              if (viaBlob) { viaBlob.then(resolve, reject); return; }
              self._fileCita(uuid, fileId, base64Data, meta); // Fase D (2972): > 5 MB → aviso chiquito (una vez); el archivo queda ⏳
            }
            if (!nudged) {
              nudged = true;
              console.log('[BLEInterface] sendFile: contacto no listo (' + (st.state || '?') + '), buscando…');
              self._markPeerLost(uuid);
              self._wantLink(uuid, { why: 'pendientes' }); // paso 3: el archivo que espera es un deseo con prisa; llama el nativo si está cerca
            }
            if (Date.now() >= deadline) {
              if (self.relay) self.relay.discover(uuid);
              var e = new Error('Contacto no disponible: queda pendiente');
              e.code = 'PEER_ABSENT';
              reject(e);
              return;
            }
            setTimeout(check, 500);
          })();
        }

        // Flujo post-cámara
        var afterCamera = function() {
          // Pequeño margen para estabilizar radio
          setTimeout(ensureReadyThenSend, 500);
        };

        if (self._cameraBlePaused) {
          self._waitIfCameraPaused()
            .then(afterCamera)
            .catch(reject);
        } else {
          afterCamera();
        }
      } catch (fatal) { reject(fatal); }
    });
    out.then(held, held);
    return out;
  },
};
