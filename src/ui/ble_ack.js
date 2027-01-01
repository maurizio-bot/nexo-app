import { idCable } from '../core/id_autor.js';
import { archivoMudo, puedeSalir, sinSalida } from './bloqueo.js'; import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { _notaCamb, _causaSubida, _netArchivo, SHORT_MSG_TIMEOUT_MS, SHORT_MSG_MAX_RETRIES, CHAT_CHUNK_SIZE, CHAT_WINDOW_SIZE, CHAT_WINDOW_TIMEOUT_MS, _normMac, _normId, _isLanDevice, _isNetDevice, _isFenixTx, UPGRADE_COOLDOWN_MS, UPGRADE_MIN_LEFT, XFER_STUCK_MS, LONG_TEXT_TINY_BLE, TINY_MTU, _newMsgId, NET_TEXT_ONE, _nxOf, BLE_HD_MAX_CHARS, BLE_FILE_MAX_CHARS, NET_BIG_MIN_CHUNKS, SHORT_MSG_BACKOFF_DELAYS, _ackRe, _ctEq, _readTooEarly } from './ble_ack_shared.js';
import { NET_MAX_B64_BYTES } from '../core/ruta/topes.js'; // de core: el transporte no carga la interfaz (rojo rev/8efe390)
import { subirArchivo } from '../core/ruta/elegir.js'; // 07-12 (C1): si un archivo deja el Bluetooth lo decide el mando único
import { e2eAvailable, e2eAckTag } from '../vault/e2e_crypto.js';
import { e2eAnyEncrypted, e2eSealText, e1Retired } from '../vault/e2e_proto.js';
import { ChatStream } from './chat_stream.js';
import { ackFiles } from './ble_ack_files.js';
import { ackIncoming } from './ble_ack_incoming.js';
import { ackSync } from './ble_sync.js';
import { ackResume } from './ble_ack_resume.js';
import { ackBt } from './ble_ack_bt.js'; // 02-12: espera del acuse por Bluetooth
import { ackRcpt } from './ble_ack_rcpt.js'; import { ackLeidos, calladoHasta } from './leidos_repite.js'; // acuses juntos y acuses que no salieron; «leído» repetido una vez (F-113)
import { ackKeys } from './ble_ack_keys.js'; // clave para cifrar al contacto y su pedido (kx)
import { noteUnsignedAck } from './ack_lostme.js';
import { msgEntregado } from '../core/ruta/diag_v2.js'; // diagnóstico v2: línea MSG
/**
* v3.14.0: el mismo mensaje troceado distinto por otro camino (puente cortado y reenvío directo) ya no se queda sin completar
* v3.13.0: trozos de archivo en binario por Bluetooth (BinFrame.kt; sin el 33 % del base64) con quien lo anuncia
*         ('bf' en kx, pings y acks); con builds anteriores, el JSON de siempre.
* v3.12.1: el registro de arranque dice la versión real (decía v3.2.12).
* v3.12.0: internet: enlace "net:" (trozos de 8-16 KB; archivos solo si los dos están en Wi-Fi).
* v3.11.0: remitente sellado por Jump: el nombre y el NEXO ID de quien manda un flujo van en un sobre para el destino
*         (meta.sealedFrom → fr "sx:…"); las confirmaciones dirigidas también (ble._sealObj).
* v3.10.0: Wi-Fi normal (lan.js): por un enlace "lan:<NEXO ID>" van trozos grandes y los archivos sin Wi-Fi Direct;
*         si el Wi-Fi se cae a mitad, el envío sigue por Bluetooth (useLink).
* v3.9.0: cada trozo lleva su comprobación (k): uno dañado por el camino se vuelve a pedir en vez de aceptarse
*         (la foto acababa sin poder descifrarse). Tiempos de cada texto en el diagnóstico ([SEND]).
* v3.8.0: Fénix: los archivos con meta.type 'fenix' van a fenix.onFile (no al chat ni a su progreso).
* v3.7.1: Wi-Fi Direct fallido: WD_FAILED si no cabe por Bluetooth (antes quedaba pendiente para siempre);
*         el HD de un vídeo (hasta BLE_HD_MAX_CHARS) sigue por Bluetooth como antes de Wi-Fi Direct.
* v3.7.0: Protocolo 2 de cifrado (e2e_ratchet.js, como Signal) con los contactos que lo tienen; el 1 con builds
*         anteriores (e2e_proto.js elige). Los datos del sobre (emisor|destino|id) van atados al cifrado: el id
*         se fija antes de cifrar. Nombre y miniatura de un archivo: ids "<id>#n" y "<id>#t". Un reintento de
*         algo ya descifrado (DUP) no se muestra otra vez.
* v3.6.0: Wi-Fi Direct (wifi_direct.js): los archivos grandes van primero por Wi-Fi Direct si el contacto
*         está a alcance y también lo tiene; si falla, por Bluetooth como siempre (_sendFileBest).
* v3.5.0: Jump (ble_relay.js): envío a un destino por otro teléfono (opts.dst / meta.dst: se cifra
*         para el destino; trozos con 'dt' y 'hp'), custodia 'rk', reenvío de flujos en un puente
*         (forwardStream) y ack de extremo a extremo dirigido al origen.
* v3.4.0: Cifrado de extremo a extremo: textos (cortos y largos) y adjuntos se cifran aquí con la
*         clave pública del destinatario (nunca salen en claro; sin clave → NO_KEY y queda pendiente)
*         y se descifran al llegar (también nombre y miniatura del archivo). Una transferencia entregada se borra del registro de salientes
*         (antes se reenviaba entera al abrir la app o reconectar).
* v3.3.4: Miniatura del vídeo ('th') en la cabecera.
* v3.3.3: Vídeo HD: cabecera 'hf' (mensaje que mejora), tiempo máximo según tamaño y sin
*         transferencias duplicadas al reanudar una que sigue en curso.
* v3.3.2: Eventos de progreso de envío y recepción de archivos (cada 5 %).
* v3.3.1: Sincronización de sesión con el seq correcto (solo mensajes recibidos del otro) y reenvío de
 *         lo propio sin confirmar.
 * v3.3.0: Transferencias sin tormenta de retransmisiones: NACK solo de huecos reales, ack agrupado
 *         (cada 4 trozos o 150 ms), sin reenvío por ack parcial, la ventana avanza al confirmarse,
 *         trozos de 360, ventana 8, sin persistir cada trozo recibido (se escribía y nunca se leía).
 * FIX v3.2.13: read_receipt ya no se descarta tras el ack del mismo mensaje; mensajes largos
 *             reensamblados se guardan (sin fromVault); el MIME viaja en 'mt'.
 * FIX v3.2.12: resumeOutgoingTransfers respeta tx.type — antes reenviaba SIEMPRE
 *             vía sendChunkedMessage (tipo 'chat'), corrompiendo fotos/videos
 *             interrumpidos (llegaban como texto plano en vez de adjunto)
 * FIX v3.2.12: width/height de imagen ahora viajan en el chunk 0 (se descartaban)
 * FIX v3.2.12: eliminado ChatStream.handlePartialAck (código muerto, nunca se
 *             invocaba; _handleBlockAck ya tiene la lógica real inline)
 * FIX: Transferencia de archivos/fotos fiable — chunk 60, ventana 3, pacing 40ms
 * FIX: Timeout global de archivos 10 min (escala con nº de chunks)
 * FIX: Assembly timeout 120s (fotos grandes)
 * FIX: Emisor ya NO dispara fileComplete con data=null (solo receptor)
 * FIX: Meta de recepción incluye type/format/sender de forma consistente
 * FIX: firstChunkMax 40 para archivos (respeta MTU BLE)
 * FIX: restaurado _normMac/_normId (rompían envío de archivos)
 * FIX: getBLEContacts vía this.ble (resumeOutgoingTransfers y _resolveNexoId)
 * Base: v3.2.11-NEXO
 */
function _relayLimited(e) { var m = String((e && e.message) || ''); return /Rechazado por los relés/.test(m) && /rate.?limit|slow down|too many|banned|en espera/i.test(m); } // 3347; fase 1: «en espera» = ninguno de sus relés abierto

// Prueba destructiva 3247 (decisión C del dueño): sin WebCrypto un mensaje salía EN CLARO (fail-open). Ahora NO sale: queda pendiente (⏳,
// código NO_CRYPTO → _failStatus 'pending') y la cola lo reintenta sola cuando vuelva el cifrado. Los paquetes de control no pasan por aquí.
function _mismoHop(a, b) { return String(a || '').toLowerCase() === String(b || '').toLowerCase(); } // P-28
var CLARO_OK = ['puente']; // P-28: lista CERRADA de quien puede mandar algo no cifrado por Raw (ver inventario en _sendWithRetryRaw)
function _noCryptoReject(content) {
  if (e2eAvailable() || !content || e2eAnyEncrypted(content)) return null;
  console.warn('[E2E] Sin cifrado disponible: no enviado (queda pendiente)'); // i18n-ok: registro
  return Promise.reject(Object.assign(new Error('Sin cifrar: no enviado'), { code: 'NO_CRYPTO' })); // i18n-ok: registro (se ve ⏳)
}

// F-227: un ✓✓ firmado y por dónde entró (prueba_sin_net.js: «Llegó por Bluetooth» solo si de verdad llegó por ahí)
function _porDonde(id, de, dev) { try { window.dispatchEvent(new CustomEvent('nexo:ble:ackPor', { detail: { msgId: id, de: de, via: !dev ? '' : _isNetDevice(dev) ? 'internet' : _isLanDevice(dev) ? 'wifi' : 'bluetooth' } })); } catch (e) {} }
export class BleAckSystem {
  constructor(bleInterface) {
    this.ble = bleInterface;
    this.pendingAcks = new Map();
    this.ackTimeoutMs = SHORT_MSG_TIMEOUT_MS;
    this.maxRetries = SHORT_MSG_MAX_RETRIES;
    this.receivedAcks = new Set();
    this.maxReceivedAcks = 500;
    this.chunkSize = CHAT_CHUNK_SIZE;
    this.windowSize = CHAT_WINDOW_SIZE;
    this.windowTimeoutMs = CHAT_WINDOW_TIMEOUT_MS;
    this.outgoingStreams = new Map();
    // 3007: transferencias grandes por internet a medias guardadas en el teléfono (msgId → { a, total, meta, blocks })
    this._bigxIn = new Map();
    this._bigxLoadIndex(0);
    this.preparing = new Set(); // ids cifrándose (aún sin ack pendiente ni flujo): cuentan como en vuelo
    // #129 parte 2 (dueño 01-11): tope de transferencias de ARCHIVO simultáneas por enlace Bluetooth (MTU 23 se
    // inunda si arrancan muchas a la vez; los textos/acks/control quedaban atrás → mensajes en ○). Las que no caben
    // esperan en esta cola y arrancan al liberarse un hueco. net:/lan:/Wi-Fi Direct NO se limitan.
    this._fileStartQueue = new Map(); // fileId -> { deviceId, data, meta, at, waiters:[{resolve,reject}] }
    this._maxBleFilesPerLink = 1;
    this._chatPrep = new Map(); // id → envío de un texto en curso (cifrándose, en flujo o esperando ✓✓): no sale dos veces a la vez
    this._mtuDeferSince = new Map(); // #B2: msgId → cuándo se aplazó por 1ª vez (MTU mínimo + archivo grande); tras un rato se intenta igual
    // #CRASH 02-11: cola global para reanudar transferencias pendientes sin saturar (ver MAX_RESUME_CONCURRENT)
    this._resumeQueue = [];          // trabajos pendientes de reanudar { cid, tx, contactDeviceId }
    this._resumeActive = 0;          // transferencias reanudadas en vuelo ahora mismo
    this._resumeSeen = new Set();    // transferId ya en cola o en vuelo (no encolar dos veces)
    this._resumeFail = new Map();    // 3038: transferId → { n, at } reanudaciones seguidas que se rindieron
    this._resumeHint = new Set();    // 3038: contactos cuyo enlace acaba de servir (sus transferencias se reanudan sin esperar)
    this._done = new Map();     // id → cuándo se confirmó (entregado o leído): no se reenvía
    this.incomingBuffers = new Map();
    this.pendingFragments = new Map();
    this.maxFragmentAge = 300000;
    this.pendingOutgoingFiles = new Map();
    this.pendingOutgoingTransfers = new Map();
    this.blockAckTimers = new Map();
    this.completedMessages = new Map();
    this._startCleanupInterval();
    console.log('[BleAckSystem] v3.14.0-NEXO iniciado');
  }
  _resolveNexoId(deviceId) {
    // Enlaces Wi-Fi e internet: el NEXO ID va en el propio identificador ("lan:nx…", "net:nx…")
    var v = (deviceId || '').toString().toLowerCase().match(/^(?:lan|net):?(nx[0-9a-z]{8})$/);
    if (v) return v[1];
    var mac = _normMac(deviceId);
    if (this.ble && this.ble._macToNexoId) {
      var nx = this.ble._macToNexoId.get(mac);
      if (nx) return nx;
    }
    var contacts = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [];
    for (var i = 0; i < contacts.length; i++) {
      if (_normMac(contacts[i].deviceId) === mac) return _normId(contacts[i].nexoId);
    }
    return mac;
  }
  // Ronda 2760: ¿hay un archivo o texto largo yendo o viniendo con ese teléfono? (el vigilante de la conexión no la
  // corta mientras tanto; lo preguntaba desde siempre pero no existía y cortaba enlaces a mitad de una foto)
  // 3080 (dueño 14-11: «el Bluetooth es la emergencia… siempre el camino más rápido»; diagnóstico S23→Redmi 21:46: un vídeo HD de
  // 2,9 MB salió por Bluetooth a ~0,4 KB/s porque al empezar no había otro camino, y siguió así aunque un minuto después el Wi-Fi
  // de los dos quedó comprobado). Un archivo que va por Bluetooth con un contacto pasa al camino rápido en cuanto está listo:
  //  - Wi-Fi local: siempre (es el más rápido de todos); se rehace a su medida (segundos para megas).
  //  - internet: solo si el archivo cabe por internet (las mismas reglas que _sendFileBest) y el Bluetooth, medido en ESTE envío,
  //    va más lento que lo que da internet por los relés (UPGRADE_NET_RATE); si el Bluetooth va bien, cambiar lo haría más lento.
  // No se mueve lo que ya casi terminó (UPGRADE_MIN_LEFT), lo de Jump/puente, los respaldos Fénix, ni dos veces seguidas el mismo
  // envío en UPGRADE_COOLDOWN_MS (si el camino nuevo se cae, relink lo devuelve al Bluetooth y no se rebota sin parar).
  upgradeLinks(nexoId, why) {
    var self = this, nx = _normId(nexoId), ble = self.ble, now = Date.now(), moved = 0;
    if (!nx || !ble) return 0;
    // M11c (06-12): A DÓNDE sube lo decide elegir() (tipo archivo, con el Bluetooth en los hechos): el 1.º de su orden si no es el
    // Bluetooth. Igual que antes (Wi-Fi > internet) salvo que no sube a un camino en MALO si hay otro bueno (tests/sim/mando.js P3).
    var net = ble.net, lanOk, netOk, dest;
    if (typeof ble._rutaElegir === 'function') {
      dest = ble._rutaElegir(nx, 'file').e.orden[0];
      lanOk = dest === 'lan'; netOk = dest === 'net' || dest === 'gw';
    } else {
      lanOk = !!(ble.lan && typeof ble.lan.canReach === 'function' && (typeof ble._caminoListo === 'function' ? ble._caminoListo(nx, 'lan') : ble.lan.canReach(nx))); // 14 E6a2: llega y es el bueno
      netOk = !lanOk && !!(net && typeof net.canReach === 'function' && (typeof ble._caminoListo === 'function' ? ble._caminoListo(nx, 'net') : net.canReach(nx))); dest = lanOk ? 'lan' : netOk ? 'net' : null;
    }
    if (!lanOk && !netOk) return 0;
    self._upgradedAt = self._upgradedAt || new Map();
    self.outgoingStreams.forEach(function(st, id) {
      if (!st || st.aborted || st.type !== 'file' || _isLanDevice(st.deviceId) || _isNetDevice(st.deviceId)) return;
      if (st.meta && (st.meta.dst || st.meta.fwd || _isFenixTx(st.meta))) return;
      if (_normId(st._dn || self._resolveNexoId(st.deviceId)) !== nx) return;
      if (now - (self._upgradedAt.get(id) || 0) < UPGRADE_COOLDOWN_MS) return;
      var len = String(st.content || '').length, done = Math.min(len, (st._roff || 0) + (st.windowStart || 0) * (st.chunkSize || 0)), left = len - done; // M1b: con lo de antes
      if (left < UPGRADE_MIN_LEFT) return;
      // 07-12 (C1): si sube y a dónde lo decide elegir.js (subirArchivo: Wi-Fi siempre; internet solo si lleva ESTE archivo y el Bluetooth
      // medido en ESTE envío va más lento que internet); aquí solo se dan los hechos
      var el = now - (st.startTime || now), rate = el > 0 ? done / (el / 1000) : 0;
      var a = subirArchivo(lanOk ? 'lan' : dest, { netArchivo: !lanOk && _netArchivo(net, nx, { len: len, tope: NET_MAX_B64_BYTES }), ms: el, hecho: done });
      if (!a) return;
      var next = a === 'lan' ? 'lan:' + nx : 'net:' + nx, rateTxt = a === 'lan' ? '' : ', Bluetooth a ' + Math.round(rate / 1365 * 10) / 10 + ' KB/s';
      self._upgradedAt.set(id, now);
      if (self._upgradedAt.size > 200) self._upgradedAt.delete(self._upgradedAt.keys().next().value);
      console.log('[ChatStream] ' + id + ': ' + (lanOk ? 'Wi-Fi' : 'internet') + ' listo con ' + nx + ' (' + (why || 'repaso') + rateTxt +
        '): el archivo deja el Bluetooth y sigue por ' + (lanOk ? 'el Wi-Fi' : 'internet') + ' (' + Math.round(left / 1365) + ' KB por mandar)'); // i18n-ok: registro para el diagnóstico
      self._restartStream(st, id, next, false, _causaSubida(why));
      moved++;
    });
    return moved + self._upgradeQueued(nx, lanOk, why); // 3180: y lo que esperaba en la cola del Bluetooth ocupado
  }
  // Z dormido (B33 20-12, rojo #3548; diseño APR + CONF d1–d5): el NATIVO dio el enlace de nx por medio muerto / sin respuesta → lo que
  // le va por trozos por BLUETOOTH se para a ⏳ (no ✗, el registro sigue para reanudar desde el último ACK) y la vuelta de pendientes
  // queda en «prueba». Internet y Wi-Fi local del mismo contacto siguen (no se recorta camino). Antes: ventanas reintentando y reanudando.
  pauseBleDormido(nx) {
    var self = this, n = 0;
    self.outgoingStreams.forEach(function(st, id) {
      if (!st || st.aborted || _isLanDevice(st.deviceId) || _isNetDevice(st.deviceId)) return;
      if (_normId(st._dn || self._resolveNexoId(st.deviceId)) !== nx) return;
      // d4 (u3): el motivo sale ANTES del abort (el abort rechaza con «Abortado», que no pide espera y borraba la de la prueba); el
      // abort solo para temporizadores (el de 60 s no corre en la pausa) y lo confirmado queda para seguir desde el último ACK
      var rj = st.reject; st.reject = null;
      try { if (rj) rj.call(st, Object.assign(new Error('ACK timeout: ' + nx + ' dormido (Bluetooth en pausa hasta la prueba)'), { code: 'DORMIDO' })); } catch (e) {}
      st.abort(); n++;
      try { self._dispatchStatus(id, 'pending'); } catch (e) {}
    });
    // rojo RADIOLLAMADA Z bimodal (20-12, medido): el texto que ya iba ENTERO (M10c rescate) o corto no está en outgoingStreams sino en
    // pendingAcks, con su reintento y sus copias en la cola NATIVA (~38 k a la tablet dormida tras el veredicto). Se para igual: sin
    // reintento, copias sin empezar soltadas (la que sale termina) y ⏳. Acuses/control (raw) e internet/Wi-Fi siguen.
    if (self.pendingAcks) self.pendingAcks.forEach(function(e, id) {
      if (!e || e.raw || _isLanDevice(e.deviceId) || _isNetDevice(e.deviceId)) return;
      if (_normId(self._resolveNexoId(e.deviceId)) !== nx) return;
      clearTimeout(e.timer); self.pendingAcks.delete(id); n++;
      try { if (self.ble && typeof self.ble._dropQueuedText === 'function') self.ble._dropQueuedText(e.deviceId, id); } catch (x) {}
      try { e.reject(Object.assign(new Error('ACK timeout: ' + nx + ' dormido (Bluetooth en pausa hasta la prueba)'), { code: 'DORMIDO' })); } catch (x) {}
      try { if (!e.quiet) self._dispatchStatus(id, 'pending'); } catch (x) {}
    });
    if (n) console.log('[ChatStream] ' + nx + ' dormido: ' + n + ' envío(s) por Bluetooth en pausa (⏳) hasta que confirme la prueba'); // i18n-ok: registro
    return n;
  }
  // 3080: el repaso del vigilante (cada ~6 s) mira los archivos que van por Bluetooth (el camino rápido pudo quedar listo sin
  // aviso, o el Bluetooth se volvió lento a mitad)
  upgradeAll(why) {
    var self = this, seen = new Set();
    self.outgoingStreams.forEach(function(st) {
      if (!st || st.aborted || st.type !== 'file' || _isLanDevice(st.deviceId) || _isNetDevice(st.deviceId)) return;
      var nx = _normId(st._dn || self._resolveNexoId(st.deviceId));
      if (nx && /^nx[0-9a-z]{8}$/.test(nx)) seen.add(nx);
    });
    // 3180: también los contactos con algo en la cola del Bluetooth ocupado, y la cola se repasa por si quedó un hueco sin aviso
    self._fileStartQueue.forEach(function(it) { var nx = _normId(self._resolveNexoId(it.deviceId)); if (/^nx[0-9a-z]{8}$/.test(nx)) seen.add(nx); });
    var n = 0;
    seen.forEach(function(nx) { n += self.upgradeLinks(nx, why); });
    self._pumpFileQueue();
    return n;
  }
  hasActiveTransfer(deviceId) {
    var nx = this._resolveNexoId(deviceId), now = Date.now(), self = this, busy = false;
    var same = function(d) { return d && (_normMac(d) === _normMac(deviceId) || self._resolveNexoId(d) === nx); };
    // #dueño 09-11 (diagnóstico S24 12:15, tablet zombi por Bluetooth): un flujo saliente que lleva > XFER_STUCK_MS sin NINGÚN
    // ACK no «protege» el enlace. Antes el vigilante saltaba el ping/zombie PARA SIEMPRE («transferencia activa») mientras cada
    // pendiente se arrastraba 8 reintentos de ventana sobre un enlace muerto y, al abortar, arrancaba el siguiente sobre el
    // mismo. Atascado → se pinga; sin pong, zombi → se rehace el enlace y lo pendiente se reanuda por el nuevo (como siempre).
    // 3037 (dueño 13-11, S24 3030 con el Vivo …db61, 19:03–19:45): un texto largo pendiente se REANUDABA cada 10–30 s y cada flujo
    // nuevo trae su propia hora de inicio: contado solo desde ella, nunca pasaba de 20 s y el vigilante se saltó el ping/zombie
    // 40 min con un enlace que no confirmaba nada. Ahora también cuenta cuándo se oyó por última vez CUALQUIER cosa de ese teléfono
    // (_heardAt, cada paquete recibido): si lleva > XFER_STUCK_MS callado, un flujo sin ACK propio no protege el enlace.
    // 3338 (diag. S24 3154 25-11 10:31–10:57, Zhelowsky): oírlo por INTERNET (net:nx…) no dice nada del enlace Bluetooth: contaba igual y un
    // texto atascado sobre un Bluetooth mudo «protegió» el enlace 25 min. Solo cuenta lo oído por el mismo tipo de camino.
    var heard = 0, ble = this.ble, kind = function(d) { return /^(net|lan):?nx/i.test(String(d || '')) ? String(d).substring(0, 3).toLowerCase() : 'bt'; }, myKind = kind(deviceId);
    try { if (ble && ble._heardAt) ble._heardAt.forEach(function(t, k) { if (t > heard && kind(k) === myKind && same(k)) heard = t; }); } catch (e) {}
    this.outgoingStreams.forEach(function(s) {
      if (busy || !s || s.aborted || !same(s.deviceId)) return;
      if (s.lastAckAt) { if (now - s.lastAckAt < XFER_STUCK_MS) busy = true; return; }
      if (now - (s.startTime || now) < XFER_STUCK_MS && (!heard || now - heard < XFER_STUCK_MS)) busy = true;
    });
    this.incomingBuffers.forEach(function(b) { if (!busy && b && now - (b.lastActivity || 0) < 30000 && same(b.deviceId)) busy = true; });
    return busy;
  }
  // 2975: ¿hay un archivo/texto largo yendo o viniendo por ESE enlace exacto (p. ej. "lan:nx…")? Lo usa el latido del Wi-Fi para
  // no tomar por mala señal la ida y vuelta inflada por la propia carga (una transferencia por Bluetooth con el mismo contacto
  // no carga el Wi-Fi: por eso aquí no se resuelve al contacto como en hasActiveTransfer).
  // P7 (10-12, diag. 3278): ¿hay un archivo/texto largo yendo o viniendo por CUALQUIER enlace Wi-Fi local (lan:/wd:) de este teléfono?
  // La red local es una sola: un archivo a la tablet infla la ida y vuelta del latido con todos los contactos de esa Wi-Fi.
  hasActiveLocalTransfer() {
    var now = Date.now(), busy = false, loc = function(d) { return /^(lan|wd):/i.test(String(d || '')); };
    this.outgoingStreams.forEach(function(s) { if (!busy && s && !s.aborted && loc(s.deviceId) && now - (s.lastAckAt || s.startTime || now) < XFER_STUCK_MS) busy = true; });
    this.incomingBuffers.forEach(function(b) { if (!busy && b && loc(b.deviceId) && now - (b.lastActivity || 0) < 30000) busy = true; });
    return busy;
  }
  hasActiveTransferOn(deviceId) {
    var id = _normMac(deviceId), now = Date.now(), busy = false;
    this.outgoingStreams.forEach(function(s) { if (!busy && s && !s.aborted && _normMac(s.deviceId) === id && now - (s.lastAckAt || s.startTime || now) < XFER_STUCK_MS) busy = true; });
    this.incomingBuffers.forEach(function(b) { if (!busy && b && _normMac(b.deviceId) === id && now - (b.lastActivity || 0) < 30000) busy = true; });
    return busy;
  }
  // 2993 (diagnóstico automático del dueño, vivo 10-11 16:46: un mensaje de grupo al tablet, por el puente del S24, agotó sus 8 reintentos —31 s—
  // y quedó ✗ mientras una foto de 212 KB salía por ese mismo Bluetooth): ¿hay OTRO envío avanzando ahora (ACKs en los últimos 8 s)?
  // Mientras sí, un texto que espera no gasta reintentos (la radio está ocupada, no muerta).
  // 3209 (diagnóstico del Motorola 02-12 16:02, build 3205: textos nuevos esperando > 3 min «mientras otro envío avanza»): contaba
  // lastAckAt, que también se pone al ARRANCAR un flujo; una cola de 41 pendientes por un puente que no confirmaba arrancaba uno cada
  // ~8 s y parecía «avanzar» sin un solo ACK. Ahora cuenta solo un ACK de verdad (_ackAt) y solo en el MISMO camino (Bluetooth,
  // Wi-Fi local o internet): lo que avanza por internet no ocupa la radio Bluetooth de un texto, ni al revés.
  _otherProgressing(excludeMsgId, deviceId) {
    var now = Date.now(), busy = false;
    var cls = function(d) { return _isNetDevice(d) ? 'net' : (_isLanDevice(d) ? 'lan' : 'ble'); };
    var mine = deviceId ? cls(deviceId) : null;
    this.outgoingStreams.forEach(function(st, id) {
      if (busy || id === excludeMsgId || !st || st.aborted) return;
      if (mine && cls(st.deviceId) !== mine) return;
      if (st._ackAt && now - st._ackAt < 8000) busy = true;
    });
    return busy;
  }
  // #dueño 05-11: ¿hay un envío INTERACTIVO (texto/foto/sticker, no un archivo grande) activo AHORA? Si sí, un archivo
  // grande le cede la radio para que lo chico salga ya. Los streams terminados ya no están en outgoingStreams.
  _interactiveActive(excludeMsgId) {
    var active = false;
    this.outgoingStreams.forEach(function(s, id) {
      if (active || id === excludeMsgId || !s || s.aborted || s._bulk) return;
      active = true;
    });
    return active;
  }
  // _fromPrep: llamada interna con el texto ya cifrado por este mismo envío
  // 3032 (diagnóstico vivo 3018 12-11 13:45 y regla del dueño 04-11 «internet antes que Bluetooth»): un texto LARGO a un
  // contacto cuyo Bluetooth está al MÍNIMO (MTU 23: ~20 bytes por escritura, cientos de trozos) y que está EN LÍNEA por internet
  // va por internet. Antes un diagnóstico de 57 KB salió por un Bluetooth MTU 23 en 288 trozos con el otro en línea por datos.
  // Solo con el MTU conocido y mínimo; un puente Jump (dst/fwd) no se toca.
  _avoidTinyBleText(deviceId, content, meta) {
    if (!deviceId || !content || content.length < LONG_TEXT_TINY_BLE || _isNetDevice(deviceId) || _isLanDevice(deviceId) || (meta && (meta.dst || meta.fwd))) return deviceId;
    var ble = this.ble, net = ble && ble.net;
    if (!net || typeof net.canReach !== 'function' || typeof ble.getMtu !== 'function') return deviceId;
    var mtu = ble.getMtu(deviceId);
    if (!mtu || mtu > TINY_MTU) return deviceId;
    var cid = _normId((meta && meta.to) || (ble._macToNexoId && ble._macToNexoId.get(_normMac(deviceId))) || '');
    if (!cid || !(typeof ble._caminoListo === 'function' ? ble._caminoListo(cid, 'net') : net.canReach(cid))) return deviceId; // 14 E6a2
    console.log('[ChatStream] Texto largo (' + Math.round(content.length / 1024) + ' KB) con el Bluetooth al mínimo (MTU ' + mtu + ') y ' + cid + ' en línea por internet: va por internet');
    return 'net:' + cid;
  }
  sendChunkedMessage(deviceId, content, meta, messageId, seq, _fromPrep) {
    var self = this, sinYo = self._sinMyNx(function() { return self.sendChunkedMessage(deviceId, content, meta, messageId, seq, _fromPrep); }, messageId);
    if (sinYo) return sinYo; // F-ROTID2
    deviceId = self._avoidTinyBleText(deviceId, content, meta);
    var dst = meta && meta.dst, to = meta && meta.to;
    if (this._bloqueado(deviceId, dst || to, messageId)) return sinSalida(); // F-90
    // Ronda 2767 (revisión): el mismo texto largo no sale dos veces a la vez. Al reconectar arrancaban varios reenvíos
    // de lo pendiente y cada uno lo cifraba otra vez (distinto): el otro mezclaba los trozos de los dos, no lo podía
    // descifrar y se perdía, mientras aquí constaba como entregado
    if (messageId) {
      var running = self.outgoingStreams.get(messageId);
      if (running && !running.aborted && running._promise) return running._promise;
      if (!_fromPrep && self._chatPrep.has(messageId)) return self._chatPrep.get(messageId);
    }
    var ncC = _noCryptoReject(content); if (ncC) return ncC; // 3247 (C)
    if (e2eAvailable() && content && !e2eAnyEncrypted(content)) {
      if (content.length <= 150) return self.sendWithRetry(deviceId, content, messageId, seq, { dst: dst, to: to });
      var cid = messageId || _newMsgId();
      var p = self._preparingFor(cid, self._ensurePeerKey(deviceId, dst, to)
        .then(function(t) { return e2eSealText(t, content, self._outAd(t, cid)); }))
        .then(function(enc) { return self.sendChunkedMessage(deviceId, enc, meta, cid, seq, true); });
      self._chatPrep.set(cid, p);
      var clear = function() { if (self._chatPrep.get(cid) === p) self._chatPrep.delete(cid); };
      p.then(clear, clear);
      return p;
    }
    // v3.12.0: por internet un texto va en un solo paquete: sirve de buzón (el otro puede no estar en línea; un flujo
    // por trozos esperaría confirmaciones que no llegan)
    if (_isNetDevice(deviceId) && !dst && content.length <= NET_TEXT_ONE && (!e2eAvailable() || e2eAnyEncrypted(content))) {
      return self._sendWithRetryRaw(deviceId, content, messageId || _newMsgId(), seq);
    }
    if (dst && content.length > 150 && !(meta && 'sealedFrom' in meta)) {
      return self._withSealedFrom(Object.assign({}, meta), messageId).then(function(m2) { return self.sendChunkedMessage(deviceId, content, m2, messageId, seq, _fromPrep); });
    }
    return new Promise(function(resolve, reject) {
      var msgId = messageId || ('msg_' + Date.now() + '_' + rndId(6));
      var senderId = (self.ble && self.ble.localNexoId) || ((self.ble && self.ble.localDeviceUUID) ? self.ble.localDeviceUUID : 'unknown');
      var fromName = (self.ble && self.ble.localDeviceName) || 'NEXO';
      var ts = Date.now();
      if (meta && meta.sealedFrom) { senderId = meta.sealedFrom; fromName = ''; }
      var finalMeta = Object.assign({}, meta || {}, { f: fromName, fr: senderId, ts: ts });
      if (typeof seq !== 'number') {
        seq = (self.ble && typeof self.ble.getNextSeq === 'function') ? self.ble.getNextSeq() : 0;
      }
      finalMeta.seq = seq;
      if (content.length <= 150) {
        self.sendWithRetry(deviceId, content, msgId, seq, { dst: dst, to: to }).then(resolve).catch(reject);
        return;
      }
      var stream = new ChatStream(self, deviceId, msgId, content, finalMeta, 'chat');
      self.outgoingStreams.set(msgId, stream);
      stream._promise = stream.start();
      stream._promise.then(function() {
        if (self.outgoingStreams.get(msgId) === stream) self.outgoingStreams.delete(msgId);
        resolve();
      }).catch(function(err) {
        if (self.outgoingStreams.get(msgId) === stream) self.outgoingStreams.delete(msgId);
        reject(err);
      });
    });
  }
  // F-90: ¿es para alguien a quien bloqueé? (lo suyo espera ⏳ a que lo desbloquee; lo de un grupo sale)
  _bloqueado(deviceId, nx, id) { return !puedeSalir(_nxOf(nx) || _normId(this._resolveNexoId(deviceId)), id); }
  sendFile(deviceId, fileId, base64Data, meta) {
    var self = this, sinYo = self._sinMyNx(function() { return self.sendFile(deviceId, fileId, base64Data, meta); }, fileId);
    if (sinYo) return sinYo; // F-ROTID2
    if (archivoMudo(_nxOf(meta && (meta.dst || meta.to)) || _normId(this._resolveNexoId(deviceId)), fileId, meta)) return sinSalida();
    var running = self.outgoingStreams.get(fileId);
    if (running && !running.aborted && running._promise) return running._promise;
    // 3007: hay un envío GRANDE guardado a medias para este archivo y el camino para archivos grandes es internet → se sigue con
    // lo guardado (mismo contenido cifrado, misma marca 'a'): el receptor reconoce lo que ya tiene y el envío salta hasta ahí.
    if (!(meta && (meta._noBigx || meta.fwd)) && typeof window !== 'undefined' && typeof window.vaultBigxOutHas === 'function' && window.vaultBigxOutHas(fileId)) {
      var cidR = (meta && (meta.dst || meta.to)) ? _nxOf(meta.dst || meta.to) : self._resolveNexoId(deviceId);
      var bestR = (cidR && self.ble && typeof self.ble._resolveDeviceIdForNexoId === 'function') ? self.ble._resolveDeviceIdForNexoId(cidR, true) : null;
      var netR = _isNetDevice(deviceId) ? deviceId : ((bestR && _isNetDevice(bestR)) ? bestR : null);
      if (netR) {
        return self._preparingFor(fileId, window.vaultBigxOutGet(fileId).then(function(x) {
          if (!x || (x.rec.cid && cidR && _normId(x.rec.cid) !== _normId(cidR))) { // F-82: va sellado para SU destinatario: a otro, nunca
            if (base64Data) return self.sendFile(deviceId, fileId, base64Data, Object.assign({}, meta || {}, { _noBigx: true }));
            throw Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' });
          }
          console.log('[BleAckSystem] ' + fileId + ': sigo el archivo grande donde iba (guardado en el teléfono; sin volver a leerlo ni cifrarlo)');
          var m2 = Object.assign({}, x.rec.meta || {}, { _att: x.rec.att, _bigxResumed: true });
          if (meta && meta.to && !m2.dst) m2.to = meta.to;
          return self._sendFileBest(netR, fileId, x.content, m2);
        }));
      }
      // Sin internet para archivos grandes ahora (p. ej. Wi-Fi local): sale como siempre, con el adjunto
      if (!base64Data) return Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' }));
    }
    // 3007: null = «seguir con lo guardado» y ya no hay nada guardado → queda ⏳ y la siguiente vuelta carga el adjunto
    if (base64Data === null) return Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' }));
    var ncF = _noCryptoReject(base64Data), ya = self.isDone(fileId); if (ncF) return ncF; // 3247 (C)
    if (e2eAvailable() && base64Data && !e2eAnyEncrypted(base64Data)) {
      return self._preparingFor(fileId, self._sealFile(deviceId, fileId, base64Data, meta)).then(function(r) { if (!ya && self._entregadoCifrando(fileId, meta)) return;
        return self._withSealedFrom(r[1], fileId).then(function(em2) { return self._sendFileBest(deviceId, fileId, r[0], em2); });
      });
    }
    return self._sendFileBest(deviceId, fileId, base64Data, meta);
  }
  // v3.11.0: por Jump (meta.dst) a un contacto que entiende el remitente sellado: nombre y NEXO ID en sobre
  _withSealedFrom(meta, id) {
    var self = this, ble = self.ble;
    if (!meta || !meta.dst || meta.sealedFrom || !ble || typeof ble.sealedFrom !== 'function') return Promise.resolve(meta || {});
    return ble.sealedFrom(meta.dst, ble.localDeviceName || 'NEXO', ble.localNexoId, id).then(function(sf) {
      meta.sealedFrom = sf || null;
      return meta;
    }).catch(function() { meta.sealedFrom = null; return meta; });
  }
  // Receptor: el remitente de un flujo llegó sellado ("sx:…"): se abre (una vez) y se pone en la cabecera
  _unsealFrom(buf) {
    var self = this, fr = buf && buf.meta && buf.meta.fr;
    if (!fr || String(fr).indexOf('sx:') !== 0 || !self.ble || typeof self.ble.openSealedFrom !== 'function') return Promise.resolve(buf);
    if (!buf._unsealing) {
      buf._unsealing = self.ble.openSealedFrom(fr).then(function(o) {
        buf.meta.fr = buf.meta.senderNexoId = buf.meta.fromNexoId = o.fr;
        if (o.f) { buf.meta.f = o.f; buf.meta.nf = o.nf; }
        return buf;
      }).catch(function(e) { console.warn('[JUMP] Remitente sellado ilegible: ' + (e && e.message)); buf.meta.badSeal = true; return buf; });
    }
    return buf._unsealing;
  }
  // v3.10.0: se cayó el Wi-Fi con un contacto (oldId "lan:<nx>"). Lo que iba por él sigue por `next` (Bluetooth);
  // lo que no cabe por Bluetooth (vídeo original, archivo grande) o si no hay Bluetooth, se para con WD_FAILED /
  // PEER_ABSENT y quien lo mandó decide (vídeo: previa + HD; lo demás: pendiente hasta que vuelva un camino).
  relink(oldId, next, opts) {
    var self = this, nd = _normMac(oldId), causa = (opts && opts.causa) || '?'; // Grande 17 E1: causa solo para la línea CAMB (no cambia lo que se hace)
    self.pendingAcks.forEach(function(e, k) { if (next && _normMac(e.deviceId) === nd) { _notaCamb(self, { ej: 'relink', id: e.msgId || k, de: e.deviceId, a: next, causa: causa, tipo: 'texto' }); e.deviceId = next; } });
    self.outgoingStreams.forEach(function(st, id) {
      if (!st || _normMac(st.deviceId) !== nd) return;
      if (opts && opts.textsOnly && st.type === 'file') return; // 3022: el archivo espera el margen del Wi-Fi
      var limit = (st.meta && st.meta.hdFor) ? BLE_HD_MAX_CHARS : BLE_FILE_MAX_CHARS;
      var tooBig = st.type === 'file' && ((st.meta && st.meta.wdOnly) || String(st.content || '').length > limit);
      // 2975 (diagnóstico del dueño 13:35): Wi-Fi DEGRADADO (no caído) con un archivo grande en vuelo: el enlace sigue arriba y
      // el archivo no cabe por el camino nuevo → se queda donde está (antes se abortaba a ⏳ y el siguiente intento empezaba de cero)
      if (tooBig && opts && opts.keepTooBig) return;
      // 3006 (diagnóstico S24 11-11 07:48: el APK de 25 MB a un contacto se abortó en el instante en que éste salió «ya no está
      // en línea por internet» → ⏳ y el siguiente intento, de cero): un archivo GRANDE por internet sin otro camino NO se aborta
      // al caerse el contacto; el envío queda vivo esperando (rama «enlace caído» de _onWindowTimeout: sin reenviar, con el toque
      // de despertador) hasta NET_BIG_IDLE_MS sin confirmaciones, y al volver el contacto sigue donde iba (el receptor guarda lo
      // recibido ese mismo rato).
      if (!next && st.type === 'file' && _isNetDevice(st.deviceId) && st.total >= NET_BIG_MIN_CHUNKS) {
        console.log('[ChatStream] ' + id + ': el contacto salió de internet; el archivo grande espera a que vuelva (sigue donde iba)');
        try { self._dispatchStatus(id, 'pending'); } catch (e2) {}
        return;
      }
      if (next && !tooBig) {
        if (st.tooBigFor(next)) self._restartStream(st, id, next, false, causa); else st.useLink(next, causa);
        return;
      }
      // #dueño 02-11: al caerse el Wi-Fi, solo el VÍDEO ORIGINAL (wdOnly) va por su camino aparte (previa + HD → WD_FAILED).
      // Un archivo/foto grande NO se marca ✗: queda PENDIENTE (PEER_ABSENT, ⏳) y resumeOutgoingTransfers lo reenvía
      // cuando vuelva Wi-Fi/internet (el registro sigue en el vault). Antes todo lo «tooBig» caía a 'failed' y parecía perdido.
      var videoWd = tooBig && st.meta && st.meta.wdOnly;
      var e = new Error(videoWd ? 'Wi-Fi caído y no cabe por Bluetooth' : 'Contacto no disponible: queda pendiente');
      e.code = videoWd ? 'WD_FAILED' : 'PEER_ABSENT';
      var rej = st.reject; st.reject = null;
      st.abort();
      self.outgoingStreams.delete(id);
      if (st.type === 'file') self._dispatchFileProgress(id, 0, 1, videoWd ? 'failed' : 'sending', 0, st.meta && st.meta.type === 'fenix' ? { kind: 'fenix' } : null); // S-15: Fénix marcado
      if (rej) rej(e);
    });
  }
  // Ronda 2767 (revisión): el envío sigue por otro enlace en el que sus trozos no caben (trozos de Wi-Fi de 24 KB por
  // un Bluetooth de MTU 23: cada uno tarda más de lo que el nativo del otro espera a completarlo y lo descarta; la foto
  // no terminaba nunca). Se vuelve a empezar por el enlace nuevo, el mismo contenido en trozos a su medida (el otro
  // ve otro intento y empieza de nuevo); quien lo mandó sigue esperando la misma promesa
  // M1b: ¿el otro entiende un archivo que sigue desde donde iba? (md bit 3; no por puente ni reenvío: el que lo junta es otro)
  _peerResumes(st) {
    if (!st || !st.meta || st.meta.dst || st.meta.fwd || _isFenixTx(st.meta)) return false;
    var c = this._contactOf(st.deviceId, st._dn);
    return !!(c && ((c.md || 0) & 4));
  }
  // fromZero (M1b): de cero aunque el otro entienda seguir (dijo que no tiene lo de antes)
  _restartStream(st, id, next, fromZero, causa) {
    var self = this, res = st.resolve, rej = st.reject;
    st.resolve = null; st.reject = null;
    st.abort();
    if (self.outgoingStreams.get(id) === st) self.outgoingStreams.delete(id);
    // M1b (06-12, TABLERO §3b): antes el archivo EMPEZABA DE CERO por el camino nuevo (600 KB por Bluetooth al 50 % → otra vez los
    // 600 KB por Wi-Fi). Ahora, con quien lo entiende (md bit 3), SIGUE desde lo que el otro ya confirmó de corrido: el intento nuevo
    // trocea solo lo que falta y su primer trozo dice desde dónde (ro) y de qué intento (ra); el otro guarda lo que ya tenía.
    var off = (!fromZero && st.type === 'file' && typeof st.ackedChars === 'function' && self._peerResumes(st)) ? st.ackedChars() : 0;
    if (off >= String(st.content || '').length) off = 0; _notaCamb(self, { ej: 'restart', id: id, st: st, de: st.deviceId, a: next, causa: causa || (fromZero ? 'sin_lo_previo' : '?'), desde: off ? 'ro' : 'cero' }); // Grande 17 E1
    console.log('[ChatStream] ' + id + ': sus trozos no caben por el enlace nuevo: ' + (off ? 'sigue desde el ' + Math.floor(off * 100 / String(st.content).length) + ' % (' + Math.round(off / 1365) + ' KB ya los tiene el otro) con trozos a su medida' : 'se vuelve a empezar con trozos a su medida'));
    var ns = new ChatStream(self, next, id, st.content, st.meta && st.meta._att ? self._sinMarca(st.meta) : st.meta, st.type);
    if (off) { ns._roff = off; ns._ra = st.att; }
    ns._restart = true; // 3080: su primer trozo lleva rs:1 → el receptor suelta YA lo del intento anterior (no espera 4 s)
    self.outgoingStreams.set(id, ns);
    ns._promise = ns.start();
    ns._promise.then(function() {
      if (self.outgoingStreams.get(id) === ns) self.outgoingStreams.delete(id);
      if (res) res();
    }, function(e) {
      if (self.outgoingStreams.get(id) === ns) self.outgoingStreams.delete(id);
      if (rej) rej(e);
    });
  }
  // ===== v3.4.0: E2E =====
  _contactOf(deviceId, dst) {
    var nx = _normId(dst || this._resolveNexoId(deviceId));
    var cs = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [];
    for (var i = 0; i < cs.length; i++) if (_normId(cs[i].nexoId || cs[i].deviceUUID) === nx) return cs[i];
    return (this.ble && typeof this.ble.miembroDe === 'function' && this.ble.miembroDe(nx)) || null; // F-84: miembro de un grupo que no es contacto
  }
  // 'ok' | 'hold' (clave distinta de la del contacto: retener hasta que el usuario decida) | 'drop'
  // (protocolo 1 de quien ya usa el 2)
  _checkSender(nexoId, r) {
    if (this.ble && typeof this.ble._checkSender === 'function') return this.ble._checkSender(nexoId, r.senderKey, r.proto);
    return 'ok';
  }
  _hold(nexoId, release, id, rec) {
    if (this.ble && typeof this.ble._quarantine === 'function') this.ble._quarantine(nexoId, release, id, rec);
  }
  // opts.dst: destino final (Jump) si deviceId es un puente
  sendWithRetry(deviceId, content, messageId, seq, opts) {
    var self = this;
    var dst = opts && opts.dst, to = opts && opts.to;
    if (this._bloqueado(deviceId, dst || to, messageId)) return sinSalida(); // F-90
    if (content && content.length > 150 && !e2eAnyEncrypted(content)) {
      return self.sendChunkedMessage(deviceId, content, dst ? { dst: dst } : (to ? { to: to } : {}), messageId, seq);
    }
    var ncW = _noCryptoReject(content); if (ncW) return ncW; // 3247 (C)
    var mid = messageId || _newMsgId();
    // Ronda 2766: a quién va (el 'dn' del paquete), fijado desde ya para este id
    if (_nxOf(to) && !dst && self.ble) { self.ble._msgDest = self.ble._msgDest || new Map(); self.ble._msgDest.set(mid, _nxOf(to)); }
    if (!e2eAvailable() || e2eAnyEncrypted(content)) return self._sendWithRetryRaw(deviceId, content, mid, seq, dst, undefined, opts);
    // Ronda 2767: si ya se está mandando (cifrándose o esperando su confirmación), se espera con ese envío
    if (self._chatPrep.has(mid)) return self._chatPrep.get(mid);
    // P-28 (seguridad): mismo id ya pendiente (crudo o no) = se espera con SU promesa; nunca se vuelve a entrar a Raw con el texto en
    // claro (si la entrada se quitaba entre los dos get, salía en claro; si era cruda, se pisaba y su promesa quedaba colgada)
    var pend = self.pendingAcks.get(mid);
    if (pend && pend._promise && _mismoHop(pend.deviceId, deviceId)) return pend._promise; // otro hop: sella y entra a Raw (salida extra por el nuevo)
    var t0 = Date.now();
    var p = self._preparingFor(mid, self._ensurePeerKey(deviceId, dst, to)
      .then(function(t) { return e2eSealText(t, content, self._outAd(t, mid)); }))
      .then(function(enc) { return self._sendWithRetryRaw(deviceId, enc, mid, seq, dst, { t0: t0, seal: Date.now() - t0 }, opts); });
    self._chatPrep.set(mid, p);
    var clear = function() { if (self._chatPrep.get(mid) === p) self._chatPrep.delete(mid); };
    p.then(clear, clear);
    return p;
  }
  // Jump: un puente reenvía un paquete tal cual y espera la confirmación del siguiente salto
  // 3354 (dueño 27-11, diag. S24 21:53/23:33: 6 paquetes de puente ×5 reintentos seguidos, cada 10 min, gastando el cupo de los relés):
  // opts.maxRetries / opts.ackWaitMs: el puente manda cada paquete con su propio calendario (ble_relay._hopFail) y no 5 veces seguidas
  sendRawWithRetry(deviceId, packet, msgId, opts) {
    var self = this;
    // P-28: mismo id ya pendiente → se espera con esa promesa (antes se pisaba la entrada: su temporizador seguía y su promesa se perdía)
    var prev0 = self.pendingAcks.get(msgId);
    if (prev0 && prev0._promise) return self._dedupHop(prev0, deviceId, packet, null, true);
    var entry;
    var pr = new Promise(function(resolve, reject) {
      entry = { msgId: msgId, deviceId: deviceId, content: packet, raw: true, quiet: true,
        resolve: resolve, reject: reject, retries: 0, timer: null, sentAt: Date.now() };
      if (opts && typeof opts.maxRetries === 'number') entry.maxRetries = opts.maxRetries;
      if (opts && opts.ackWaitMs > 0) entry.ackWaitMs = opts.ackWaitMs;
      var prev = self.pendingAcks.get(msgId);
      if (prev) { clearTimeout(prev.timer); prev.reject(new Error('reemplazado')); }
      self.pendingAcks.set(msgId, entry);
    });
    entry._promise = pr;
    self._doSend(entry);
    return pr;
  }
  // P-28 (revisora): dedup por id + hop. Mismo id y mismo deviceId → la misma promesa. Mismo id a OTRO deviceId → la entrada del primero
  // no se toca (sigue con sus reintentos); por el hop nuevo sale UNA copia (sin entrada propia, sin reintentos nuevos) y se espera con la
  // misma promesa: el ack/custodia del id (clave del mapa) resuelve a todos.
  _dedupHop(existente, deviceId, content, dst, raw) {
    var self = this;
    if (!_mismoHop(existente.deviceId, deviceId) && self.ble) {
      try {
        var sp = raw ? (typeof self.ble._sendRawNative === 'function' && self.ble._sendRawNative(deviceId, content))
          : (typeof self.ble._sendMessageNative === 'function' && self.ble._sendMessageNative(deviceId, content, existente.msgId, undefined, dst));
        if (sp && typeof sp.catch === 'function') sp.catch(function() {});
      } catch (e) { /* el primero sigue con sus reintentos */ }
    }
    return existente._promise;
  }
  // 'rk': el puente guardó el mensaje (✓ enviado; ✓✓ cuando confirme el destino)
  handleCustody(msgId) {
    var entry = msgId && this.pendingAcks.get(msgId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pendingAcks.delete(msgId);
    entry.resolve();
    if (!entry.quiet) this._dispatchStatus(msgId, 'sent');
  }
  // Un ack de extremo a extremo que pasa por este puente confirma también su salto
  resolveHopQuiet(msgId) {
    var entry = msgId && this.pendingAcks.get(msgId);
    if (!entry || !entry.quiet) return;
    clearTimeout(entry.timer);
    this.pendingAcks.delete(msgId);
    entry.resolve();
  }
  // P-28 (seguridad): INVENTARIO de quien llega a Raw (grep src/, 15-12). Raw solo manda contenido cifrado (e2eAnyEncrypted); algo en
  // claro solo con opts.claro de la lista CERRADA CLARO_OK. Quien no manda texto propio no pasa por aquí:
  //  - ble_ack.js sendWithRetry (:531 ya cifrado; :539 recién sellado con e2eSealText) y ble_ack.js sendChunkedMessage (:311, internet,
  //    solo cifrado; el claro con e2e disponible se sella antes, sin e2e lo rechaza _noCryptoReject): sin opt, deben ir cifrados.
  //  - chat_stream_path.js _btWholeRescue: contenido del flujo (cifrado de origen); si es un flujo REENVIADO por un puente (meta.fwd,
  //    forwardStream) no se puede leer: opts.claro='puente'.
  //  - kx / ack / control sync (ble_ack.js ~843-872, ble_sync.js, ble_links.js) NO usan Raw: van directo por _sendMessageNative con su
  //    propio sellado de control (e2eSealControl); sendWithRetry sella cualquier texto en claro antes de llegar aquí.
  //  - sendRawWithRetry (Jump: ble_relay.js:530) NO llama a Raw: reenvía un paquete ajeno tal cual (_sendRawNative), con su propia entrada.
  // opts: { claro: 'puente', maxRetries, ackMinMs } (F-122: por un puente, pocos reintentos y nunca antes de ackMinMs)
  // timing: { t0, seal } para el diagnóstico (cuánto tarda cada texto y en qué)
  _sendWithRetryRaw(deviceId, content, messageId, seq, dst, timing, opts) {
    var self = this;
    var claro = opts && opts.claro, dnx = _isLanDevice(deviceId) || _isNetDevice(deviceId) || typeof self._resolveNexoId !== 'function' ? '' : _normId(self._resolveNexoId(deviceId));
    // RADIOLLAMADA Z z3 (CONF 272f4cae): con la pausa «dormido» vigente nada nuevo entra a la cola Bluetooth de ese contacto (rescate
    // ENTERO, corto): DORMIDO → ⏳, sin contar intento; la prueba (al vencer la pausa) o su señal de vida lo sacan. Internet/Wi-Fi siguen.
    if (dnx && self.ble && typeof self.ble._dormidoActivo === 'function' && self.ble._dormidoActivo(dnx)) { if (messageId) self._dispatchStatus(messageId, 'pending'); return Promise.reject(Object.assign(new Error('ACK timeout: ' + dnx + ' dormido (Bluetooth en pausa hasta la prueba)'), { code: 'DORMIDO' })); } // i18n-ok: registro
    if (!e2eAnyEncrypted(content) && !(claro && CLARO_OK.indexOf(claro) >= 0)) {
      // P-28: nada en claro sale por aquí; se anota (una vez por id) y la promesa se rechaza como NO_CRYPTO (queda ⏳, no ✗ ni colgada)
      var oid = messageId || '?', onx = (typeof self._resolveNexoId === 'function' && self._resolveNexoId(deviceId)) || deviceId;
      if (self.ble && typeof self.ble._omitido === 'function') self.ble._omitido(onx, oid, 'contenido sin cifrar en el envío (no sale en claro)', 'sin_cifrar'); // i18n-ok: registro
      return Promise.reject(Object.assign(new Error('Sin cifrar: no enviado'), { code: 'NO_CRYPTO' })); // i18n-ok: registro
    }
    var msgId = messageId || ('msg_' + Date.now() + '_' + rndId(6));
    var existente = self.pendingAcks.get(msgId);
    if (existente && existente._promise) return self._dedupHop(existente, deviceId, content, dst, false); // P-28: nunca se pisa una entrada pendiente
    var entry;
    var pr = new Promise(function(resolve, reject) {
      // Ronda 2767 (revisión): si ese mismo mensaje ya está esperando su confirmación, se espera con él. Antes se
      // pisaba su entrada sin parar su temporizador: los reintentos se gastaban el doble de rápido y quien lo mandó
      // primero se quedaba esperando para siempre (y con él el resto de su lista de pendientes)
      entry = {
        msgId: msgId, deviceId: deviceId, content: content, dst: dst || null,
        resolve: resolve, reject: reject, retries: 0, timer: null, sentAt: Date.now(),
        t0: (timing && timing.t0) || Date.now(), seal: (timing && timing.seal) || 0, outMs: 0
      };
      if (opts && typeof opts.maxRetries === 'number') entry.maxRetries = opts.maxRetries;
      if (opts && opts.ackMinMs > 0) entry.ackMinMs = opts.ackMinMs;
      self.pendingAcks.set(msgId, entry);
    });
    entry._promise = pr; // P-28: quien llegue con el mismo id se espera con esta promesa
    self._dispatchStatus(msgId, 'sending');
    self._doSend(entry);
    return pr;
  }
  _doSend(entry) {
    var self = this;
    if (!entry.quiet) self._dispatchStatus(entry.msgId, 'sending');
    if (!self.ble || typeof self.ble._sendMessageNative !== 'function') {
      entry.reject(new Error('BLE no disponible'));
      self.pendingAcks.delete(entry.msgId);
      return;
    }
    var delay = entry.ackWaitMs || SHORT_MSG_BACKOFF_DELAYS[Math.min(entry.retries, SHORT_MSG_BACKOFF_DELAYS.length - 1)];
    // 02-12: por Bluetooth, nunca menos que lo que de verdad tarda el acuse en volver por ESE enlace (aprendido, _btRttNote)
    if (!entry.ackWaitMs && !entry.raw) delay = Math.max(delay, entry.ackMinMs || 0, this._btAckWait(entry.deviceId));
    var maxR = typeof entry.maxRetries === 'number' ? entry.maxRetries : self.maxRetries;
    var sendP = entry.raw ? self.ble._sendRawNative(entry.deviceId, entry.content)
      : self.ble._sendMessageNative(entry.deviceId, entry.content, entry.msgId, undefined, entry.dst);
    var tOut = Date.now(), vuelta = entry.vuelta; // F-187
    sendP
      .then(function(r) {
        if (entry.vuelta !== vuelta) return; // F-187: ya sale por otro camino (_btCaido)
        if (!entry.outMs) entry.outMs = Date.now() - tOut;
        if (!entry.firstOut) entry.firstOut = Date.now();
        // 02-12 (diag. vivo 23:38 y S24 00:27: casi todo texto por Bluetooth con 3 reintentos, «entregado en 4,5–5,7 s»): el nativo dice
        // «enviado» al ENCOLAR; si la copia anterior aún no terminó de salir, ya no encola otra (already-queued, WritePacing.textKey) y
        // dice cuántos trozos le quedan. Eso no es un reintento: no gasta uno y se espera lo que le falta (≈60 ms por trozo con la radio
        // cargada) más la vuelta del acuse (1 s, que también sale en trozos), como mucho 8 veces.
        if (r && r.mode === 'already-queued' && entry.retries > 0 && (entry.qWaits || 0) < 8) {
          entry.qWaits = (entry.qWaits || 0) + 1; entry.retries--;
          entry.qLvl = Math.max(entry.qLvl || 0, self._btQLvl(entry.deviceId)) + 1; self._btQLvl(entry.deviceId, entry.qLvl); // y2b: por enlace
          // 14-12 (btcopias rojo #3375): se espera hasta su ÚLTIMO trozo con lo que tiene delante (hasta), no solo los suyos (left): con
          // tres textos seguidos el tercero espera también a los otros dos y salía otra copia justo antes de su acuse
          // 15-12 (rojo btcopias rev/e171d00, y NEXOCHAT 1 de 4 bajo carga): tras su último trozo, el acuse aún cruza la cola del OTRO (que en
          // un enlace así de lento también está cargada): el margen de 1 s vencía 0,4 s antes del acuse y salía otra copia entera (~2 KB, ~110
          // trozos con MTU 23) que tapaba los acuses siguientes. El margen DOBLA con cada espera (2 → 4 → 8 … 15 s desde la 1.ª, que ya es la 2.ª vuelta; RFC 6298 §5.5, como el RTO
          // de TCP y el PTO de QUIC). Un enlace rápido nunca llega aquí (no hay copia anterior en la cola) y no cambia.
          // El vencimiento normal (sin copia en la cola) no dobla: ahí la copia salió y el acuse no vino en lo aprendido (_btAckWait, ×1,3 del
          // RTT por ese enlace) → se perdió, y repetirla pronto es lo que la recupera; el temporizador ya crece con SHORT_MSG_BACKOFF_DELAYS.
          delay = Math.max(delay, Math.min(15000, 1000 * Math.pow(2, entry.qLvl)) + Math.max(Number(r.left) || 0, Number(r.hasta) || 0) * 60);
          if (entry.qWaits === 1) console.log('[BleAckSystem] ' + entry.msgId + ': la copia anterior aún sale por Bluetooth (' + (Number(r.left) || 0) + ' trozos): espero sin mandar otra');
        }
        entry.timer = setTimeout(function() { self._onAckTimeout(entry.msgId); }, delay);
      })
      .catch(function(err) {
        if (entry.vuelta !== vuelta) return; // F-187
        // Medición de caminos (dueño 13-11, 3050): el Wi-Fi se cayó justo al mandar (el texto se resolvió por el Wi-Fi un
        // instante antes de que se supiera del corte, y el traspaso de lo «en vuelo» ya había pasado): se reintentaba 5 veces
        // por el Wi-Fi caído (~8 s) y después quedaba ⏳ otros ~12 s (20 s en total). Ahora va ya por el camino listo.
        // Auditoría de caminos (07-12, hallazgo A2): un TEXTO, con el orden de los textos y sin el Wi-Fi (elegir(), como _lanSoftDown y como
        // saldría uno nuevo: Bluetooth listo antes que internet). Antes se preguntaba con el orden de los archivos (internet primero).
        if (err && err.code === 'LAN_DOWN' && _isLanDevice(entry.deviceId) && self.ble && typeof self.ble._rutaElegir === 'function') {
          var lnx = String(entry.deviceId).toLowerCase().replace(/^lan:?/, ''), nextDev = self.ble._rutaElegir(lnx, 'text', { sin: 'lan' }).id;
          if (nextDev && !_isLanDevice(nextDev)) {
            console.log('[BleAckSystem] ' + entry.msgId + ': el Wi-Fi con ' + lnx + ' se cayó al mandar → sigue por ' + (_isNetDevice(nextDev) ? 'internet' : 'Bluetooth'));
            entry.deviceId = nextDev;
            self._doSend(entry);
            return;
          }
        }
        // 3347 (diag. del dueño 26-11 17:10, build 3159: 5 textos a Galaxy S23 con «!» y Reintentar; relés: «rate-limited: too many gift wraps»
        // y luego «banned: too many rate-limit violations»): los 5 reintentos en ~10 s eran 5 sobres más al relé que ya limitaba (cada uno
        // cuenta como infracción → baneo) y al final salía «!». Si el relé limita, NO se reintenta aquí: queda pendiente (⏳) y la vuelta de
        // reenvío espera (15 s → 2 min, _resendWaitErr). Es una espera, no un fallo.
        // P6 (diag. 3266/3283): sin su paquete del protocolo 2 no hay nada que reintentar (cada intento era un kx a los relés + 5 s): queda ⏳ y
        // espera el HECHO (llega su paquete → _markProto2 lo saca). Se le toca una vez (Fase A) para que su app despierte y conteste.
        if (err && err.code === 'NO_KEY' && (err.e1 || err.netHold)) { // S-7: retenido hasta aceptar: tampoco se reintenta por reloj
          self.pendingAcks.delete(entry.msgId);
          entry.reject(err);
          if (!entry.quiet) self._dispatchStatus(entry.msgId, 'pending');
          if (err.e1 && self.ble && typeof self.ble._e1Note === 'function') self.ble._e1Note(err.e1);
          return;
        }
        if (_relayLimited(err)) {
          self.pendingAcks.delete(entry.msgId);
          entry.reject(err);
          if (!entry.quiet) self._dispatchStatus(entry.msgId, 'pending');
          return;
        }
        if (entry.retries < maxR) {
          entry.retries++;
          console.warn('[BleAckSystem] Envio nativo fallo msgId=' + entry.msgId + ', reintento ' + entry.retries + '/' + maxR + ' DIAG ' + (err && err.code) + ' ' + (err && err.message) + ' dev=' + entry.deviceId);
          clearTimeout(entry.reint); entry.reintV = vuelta; entry.reint = setTimeout(function() { self._reintenta(entry); }, delay);
        } else {
          self.pendingAcks.delete(entry.msgId);
          entry.reject(err);
          // Ronda 2767: si es que se espera a un camino (Wi-Fi cortado, contacto ausente), pendiente y no "!"
          // F15 (dueño 16-12): ✕ solo al vencer (24 h, envio_estado.js); un fallo transitorio con reintento por delante es ⏳ «Esperando a que lo reciba»
          if (!entry.quiet) self._dispatchStatus(entry.msgId, 'pending');
        }
      });
  }
  // F-11b (27-12): al volver la red, el primer reintento que toca se lleva por delante los que se escribieron ANTES al mismo contacto y aún esperaban su
  // turno (fallaron una vez más y su espera es más larga): si no, el primero que se escribió llegaba el último. pendingAcks va en orden de escritura.
  _reintenta(entry) {
    var self = this, van = [];
    if (_isNetDevice(entry.deviceId)) { var ya = false; this.pendingAcks.forEach(function(x) { if (x === entry) ya = true; if (!ya && x.reint && x.deviceId === entry.deviceId) van.push(x); }); if (!ya) van = []; }
    van.concat(entry).forEach(function(x) { clearTimeout(x.reint); x.reint = null; if (x.vuelta === x.reintV) self._doSend(x); });
  }
  // 02-12: la espera del acuse por Bluetooth aprende lo que tarda cada enlace (_btIsBt/_btRttNote/_btAckWait en ble_ack_bt.js)
  _onAckTimeout(msgId) {
    var entry = this.pendingAcks.get(msgId);
    if (!entry) return;
    var maxR = typeof entry.maxRetries === 'number' ? entry.maxRetries : this.maxRetries;
    if (typeof window !== 'undefined' && typeof window.NEXO_noAck === 'function') window.NEXO_noAck(entry, msgId, this._resolveNexoId(entry.deviceId)); // D1: ANOM noack (> 30 s)
    if (entry.rescue && entry.retries >= 2 && this._btMoveIfBetter(entry)) return; // M10c: el rescate entero tampoco se confirma e internet/Wi-Fi ya está listo → por ahí (ble_ack_bt.js)
    if (this._sinAppCorto(entry, maxR)) return; // F-217
    if (entry.retries < maxR) {
      entry.retries++;
      console.log('[BleAckSystem] ACK timeout msgId=' + msgId + ' reintento ' + entry.retries + '/' + maxR);
      // 17: por internet, la confirmación pudo perderse en el reparto en vivo de los relés: se les vuelve a pedir lo reciente
      if (_isNetDevice(entry.deviceId) && this.ble && this.ble.net && typeof this.ble.net.resync === 'function') { try { this.ble.net.resync(msgId, (entry.sentAt || Date.now()) - 5000); } catch (e) {} }
      this._doSend(entry);
    } else {
      this.pendingAcks.delete(msgId); if (typeof window !== 'undefined' && typeof window.NEXO_tEnvio === 'function') window.NEXO_tEnvio(entry, msgId, true); // D1: flujo T a medias (fin=ack)
      // 3211: ya salió por el buzón de internet (red de seguridad): está en camino (✓), no fallido (✗); su confirmación llega por ahí
      var inBox = !!(this.ble && this.ble._netSafeOut && this.ble._netSafeOut.has(msgId));
      // M10c: rescate ENTERO (chat_stream_path._btWholeRescue) sin acuse → ⏳ pendiente (su cola lo reenvía al volver), como en trozos (3009), no ✗
      if (!inBox && entry.rescue) { entry.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' })); if (!entry.quiet) this._dispatchStatus(msgId, 'pending'); return; } // i18n-ok: motivo interno
      entry.reject(Object.assign(new Error(inBox ? 'En el buzón de internet' : 'ACK timeout'), inBox ? { code: 'IN_MAILBOX' } : {})); // i18n-ok: motivo interno
      // 3238 (diagnóstico del dueño 18-11 11:43: dos textos por un puente salían «!» a los ~11 s y luego llegaban ✓✓): sin la confirmación del
      // puente (dst) el mensaje queda EN COLA para el contacto (ble_send.js) y se reintenta: es una espera (⏳), no un fallo
      if (!entry.quiet) this._dispatchStatus(msgId, inBox ? 'sent' : 'pending'); // F15: ✕ solo al vencer; sin acuse sigue ⏳ y el reenvío lo retoma
    }
  }
  processIncomingAck(content, deviceId) {
    var self = this;
    var ack;
    try { ack = JSON.parse(content); } catch (e) { return false; }
    var ackMsgId = ack.msgId || ack.messageId || ack.id || null;
    if (!ackMsgId) return false;
    if (ack.type !== 'ack' && ack.type !== 'read_receipt') return false;
    // Auditoría C1 (ronda 2777): con un contacto moderno (protocolo 2) se exige que la confirmación venga firmada con
    // el secreto de la pareja; una confirmación sin firma válida (falsa) se ignora para no marcar "entregado"/"leído"
    // algo que quizá no llegó (si no, un tercero que supiera el msgId paraba los reintentos y el mensaje se perdía con
    // ✓✓). Con contactos de protocolo 1 o desconocidos se mantiene el comportamiento de antes (compatibilidad).
    var acker = _normId(ack.from);
    var c = this._contactOf(null, acker);
    // 01-12 (igual al comprobar: sin esto, una clave pendiente —p. ej. un kx falso de cualquiera cerca— dejaba pasar ✓✓ SIN firma) (diag. tablet 11:46–12:07: «Confirmación sin firma válida» del vivo 20 min, reenvío sin fin y «no te tiene como contacto»): con una clave NUEVA pendiente se firma y se comprueba con la ACEPTADA (5A, como el cifrado); antes no se firmaba y el otro rechazaba todo
    if (c && c.proto === 2 && c.publicKey && _ackRe.test(acker)) {
      // 3215 (Marcos 17-11 16:13:41): al ARRANCAR, lo que llegó con la app cerrada se procesaba antes de cargar el NEXO ID propio y la
      // firma se comprobaba contra «…|» → «sin firma válida» con confirmaciones buenas (y el mensaje se volvía a mandar). Se espera al ID.
      this._whenMyNx().then(function(me) {
        // auditoría 23-11 (C-N8): «ya lo bajé» (got) va dentro de lo firmado: un tercero no se lo puede añadir a una ✓✓ ajena
        return e2eAckTag(c.publicKey, ack.type + (ack.got === 1 ? '+got' : '') + '|' + ackMsgId + '|' + acker + '|' + _normId(me));
      }).then(function(exp) {
        if (ack.a && exp && _ctEq(String(ack.a), exp)) { self._applyAck(ack, ackMsgId); _porDonde(ackMsgId, acker, deviceId); if (ack.cr && self.ble && self.ble._callRejected) return self.ble._callRejected(acker, ackMsgId, String(ack.cr), c.publicKey); }
        else { console.warn('[BleAckSystem] Confirmación sin firma válida de ' + acker + ' (' + ackMsgId + '): ignorada'); noteUnsignedAck(self.ble, acker, c.name || ''); } // 28-11: ¿me perdió? (ack_lostme.js)
      }).catch(function() {});
      return true;
    }
    // SEG-4: protocolo 1 retirado: la confirmación sin firma de un contacto que sigue en el 1 ya no vale (lo suyo queda ⏳ hasta que actualice)
    if (c && c.publicKey && e1Retired()) { console.warn('[BleAckSystem] Confirmación sin firma de ' + acker + ' (' + ackMsgId + '): protocolo 1 retirado, ignorada'); return true; } // i18n-ok: registro
    // Auditoría 23-11 (C-N1): una confirmación SIN remitente o de quien no es contacto se aplicaba sin firma: quien viera el id del
    // mensaje en el aire paraba los reintentos y el mensaje se perdía marcado ✓✓. Solo vale para un paquete de control en espera
    // (los que se mandan a quien aún no es contacto); para un mensaje, la confirmación tiene que ser de un contacto.
    if (!c || !c.publicKey) {
      var pendRaw = this.pendingAcks.get(ackMsgId);
      if (!pendRaw || !pendRaw.raw) { console.warn('[BleAckSystem] Confirmación de ' + (acker || 'nadie') + ' (no es contacto) para ' + ackMsgId + ': ignorada'); return true; }
    }
    // Seguridad 07-12: el salto de un puente (raw) solo lo libera una confirmación sin firma que llegue por el enlace al que se le dio
    var pRaw = this.pendingAcks.get(ackMsgId);
    if (pRaw && pRaw.raw && !this._sameLinkPeer(pRaw.deviceId, deviceId)) { console.warn('[BleAckSystem] Confirmación sin firma de ' + ackMsgId + ' por otro enlace: ignorada'); return true; }
    return this._applyAck(ack, ackMsgId);
  }
  // 3215: el NEXO ID propio; al arrancar se espera a que se cargue del almacén (unos ms) en vez de usar «» o «unknown»
  _whenMyNx() {
    var ble = this.ble;
    if (!ble || ble.localNexoId) return Promise.resolve(ble ? ble.localNexoId : null);
    var p = ble._nexoIdP;
    if (!p || typeof p.then !== 'function') return Promise.resolve(null);
    return p.then(function() { return ble.localNexoId; }, function() { return ble.localNexoId; });
  }
  // Aplica una confirmación ya aceptada (firmada, o de un contacto antiguo): dedup y marcar entregado/leído
  _applyAck(ack, ackMsgId) {
    try {
      // 3016: una confirmación del contacto quita la espera de reenvíos sin confirmar (ble_messages `_resendBackoff`)
      var bmap = this.ble && this.ble._resendBackoff, bnx = _normId(ack.from);
      // 3020: la confirmación de un mensaje oculto de PROTOCOLO (el pedido de diagnóstico emparejado) no prueba que lo
      // atascado ya pase: no quita la espera (si no, cada pedido daba una vuelta de reenvío de más; resendloop.js)
      var nbk = this.ble && this.ble._noBackoffAckIds, nbHit = !!(nbk && nbk.has(ackMsgId));
      if (nbHit) nbk.delete(ackMsgId);
      if (bmap && bnx && bmap.has(bnx) && !nbHit) { var bb = bmap.get(bnx), bble = this.ble; if (bb && bb.timer) clearTimeout(bb.timer); bmap.delete(bnx); if (typeof bble._avisar === 'function') bble._avisar(bnx, 'ack_recibido', 300); else setTimeout(function() { try { bble._resendPendingMessages(bnx); } catch (e) {} }, 300); }
      // FIX v3.2.13: dedup por tipo+id; antes el 'ack' de un mensaje hacía descartar su 'read_receipt'
      var ackKey = ack.type + (ack.got === 1 ? ':got' : '') + ':' + ackMsgId; // 3075: el «ya lo bajé» no se descarta por repetido
      var entry = this.pendingAcks.get(ackMsgId);
      // v3.4.0: un ack repetido también resuelve un reenvío que lo espera (antes se descartaba y el
      // mensaje, ya entregado, acababa en rojo tras 5 reintentos)
      // S-11 (dueño 21-12; diag. «31 guardado(s) sin ✓✓, el más viejo hace 10177 min» con ack ×278/h): el ✓✓ repetido sin envío que
      // lo espere se tiraba sin avisar al calendario de internet; si ese texto volvió a subir a un relé después del primer ✓✓ (reenvío de
      // la sincronía, de pendientes…) quedaba GUARDADO para siempre y recibía «un envío más» cada vez. Solo el ✓✓ (no el «leído», que en un archivo puede ser el de su tarjeta) y solo al calendario.
      if (this.receivedAcks.has(ackKey) && !entry) { var cnet = this.ble && this.ble.net; if (ack.type === 'ack' && ack.got !== 1 && cnet && typeof cnet.calAcuse === 'function') { try { cnet.calAcuse(ackMsgId, false, { repetido: true, nx: _normId(ack.from) }); } catch (eC) {} } return true; }
      this.receivedAcks.add(ackKey);
      if (this.receivedAcks.size > this.maxReceivedAcks) {
        var first = this.receivedAcks.values().next().value;
        this.receivedAcks.delete(first);
      }
      var status = ack.type === 'read_receipt' ? 'read' : 'delivered';
      // F-21 (dueño 22-12): el ✓✓ de uno mío prueba que el otro está recibiendo: lo anterior a ese que sigue en ✓ se reofrece (ble_sync.js)
      if (status === 'delivered' && ack.got !== 1 && !nbHit && bnx && typeof this._reofPorAcuse === 'function') { try { this._reofPorAcuse(bnx, ackMsgId); } catch (eRf) {} }
      // 3096: el ✓✓ de un texto que aún va en trozos (lo da el nativo del otro con su app dormida): sin reenvíos rápidos (ver PEER_SAFE_*)
      var osSafe = this.outgoingStreams && this.outgoingStreams.get(ackMsgId);
      if (osSafe && !osSafe.aborted && osSafe.type === 'chat' && !osSafe.peerSafeAt) {
        osSafe.peerSafeAt = Date.now();
        console.log('[ChatStream] ' + ackMsgId + ': el teléfono del otro ya lo tiene (✓✓) aunque su app no ha confirmado los trozos: no se reenvía mientras duerme');
      }
      // Fase B/C: el archivo ya está en el otro teléfono (en grupo, en ESE miembro) → se borran sus trozos de los relés.
      // 3075 (S23→S24 14-11 18:34: «Faltan 5 de 5 trozos»): NO con el ✓✓ a secas, que lo da el nativo en segundo plano al llegar el
      // aviso SIN haber bajado nada; solo con el «ya lo bajé» de su app (got). F-282: un «leído» sin él tampoco lo prueba: lo da el teléfono al contestar desde la notificación
      if (this._blobOut && this._blobOut.size) { if (status === 'delivered' && ack.got === 1) this._blobCleanup(ackMsgId, ack.from); else if (status === 'read' && this._leidoSinBajar(ackMsgId, ack)) { status = 'delivered'; this.receivedAcks.delete(ackKey); } }
      // 3004 (investigación 11-11): un «leído» de un ARCHIVO propio que todavía no se entregó es el de su tarjeta de cita (mismo id;
      // los teléfonos con versiones anteriores lo siguen mandando): no lo da por leído ni por hecho. Antes lo marcaba ✓✓, dejaba de
      // reenviarse y, si la app se reiniciaba antes de entregarlo, se perdía en silencio.
      if (status === 'read' && !entry && !this._done.has(ackMsgId) && ack.from && typeof window.vaultLoadMessages === 'function') {
        var selfR = this;
        window.vaultLoadMessages(_normId(ack.from)).then(function(msgs) {
          var m = (msgs || []).find(function(x) { return (x.msgId || x.messageId || x.id) === ackMsgId; });
          if (m && m._own && (m.attachmentType || m.attachmentRef) && _readTooEarly(m.status)) {
            console.log('[BleAckSystem] «Leído» de ' + ackMsgId + ' ignorado: el archivo aún no se entregó (es el de su tarjeta de cita)');
            return;
          }
          selfR._leidoHasta(ackMsgId, ack); // F-223: y los de antes
        }).catch(function() { selfR._dispatchStatus(ackMsgId, status); });
        return true;
      }
      if (entry) {
        clearTimeout(entry.timer);
        this.pendingAcks.delete(ackMsgId);
        // 15-12 (Karn, revisora y2): de un texto con más de una copia no se sabe a cuál responde el acuse → no se aprende (RFC 6298 §3).
        // Tampoco si esperó a que saliera la copia anterior (qWaits; validador y2a): esa muestra lleva la cola del enlace y subía
        // _btAckWait hasta 15 s para los siguientes. Solo una muestra limpia enseña, y borra el margen doblado del enlace (y2b).
        if (!entry.raw && entry.firstOut && !entry.retries && !entry.qWaits) { this._btRttNote(entry.deviceId, Date.now() - entry.firstOut); this._btQLvl(entry.deviceId, 0); }
        // 15-12 (rojo btcopias): si salió más de una copia, las que aún no empezaron sobran: el nativo las suelta (la que sale termina)
        if (!entry.raw && (entry.retries > 0 || entry.qWaits) && this.ble && typeof this.ble._dropQueuedText === 'function' && this._btIsBt(entry.deviceId)) this.ble._dropQueuedText(entry.deviceId, ackMsgId);
        entry.resolve();
        if (!entry.quiet) { if (status === 'read') this._leidoHasta(ackMsgId, ack); else this._dispatchStatus(ackMsgId, status); }
        if (!entry.quiet && !entry.raw && entry.t0) {
          // 3096 (wifivuelve): el camino de verdad (antes decía «Bluetooth» siempre, también por Wi-Fi o internet: confundía el diagnóstico)
          var dvia = String(entry.deviceId || '').toLowerCase();
          dvia = /^lan:?nx/.test(dvia) ? 'Wi-Fi' : /^net:?nx/.test(dvia) ? 'internet' : /^wd:?nx/.test(dvia) ? 'Wi-Fi Direct' : 'Bluetooth';
          console.log('[SEND] Texto entregado en ' + (Date.now() - entry.t0) + ' ms (cifrar ' + entry.seal + ' ms, salir por ' + dvia + ' ' +
            entry.outMs + ' ms, reintentos ' + entry.retries + (entry.qWaits ? ', esperas a que salga la copia anterior ' + entry.qWaits : '') + ')'); // i18n-ok: registro
          console.log(msgEntregado(_normId(ack.from), ackMsgId, entry.deviceId, Date.now() - entry.t0, entry.retries)); if (typeof window !== 'undefined' && typeof window.NEXO_tEnvio === 'function') window.NEXO_tEnvio(entry, ackMsgId); // i18n-ok: registro (D1: evento v2 MSG y flujo T del envío)
        }
      } else if (status === 'read') this._leidoHasta(ackMsgId, ack);
      else this._dispatchStatus(ackMsgId, status);
      return true;
    } catch (e) { return false; }
  }
  // routeTo: origen de un mensaje que llegó por otro teléfono (Jump): el ack vuelve dirigido a él
  // extra (3075): { got: 1 } = «ya BAJÉ el archivo del buzón» (lo manda la app al terminar; el ✓✓ del nativo en segundo plano no lo lleva)
  sendAck(deviceId, msgId, routeTo, extra) { return this._sendReceipt('ack', deviceId, msgId, routeTo, extra); }
  sendReadReceipt(deviceId, msgId, routeTo) { return this._sendReceipt('read_receipt', deviceId, msgId, routeTo); }
  // Auditoría C1 (ronda 2777): la confirmación se firma con el secreto de la pareja (si el contacto es proto 2 y hay
  // clave) para que el emisor pueda comprobar que es de verdad. `a` es un campo más: los contactos antiguos lo ignoran.
  // 3178: resuelve true si SALIÓ (ver _rcptNote); si no, queda apuntada y se reintenta por el camino que haya.
  _sendReceipt(type, deviceId, msgId, routeTo, extra, waited) {
    msgId = idCable(msgId); // SEG-M5b
    var self = this;
    // 3215: al arrancar, una confirmación antes de tener el NEXO ID propio salía como «unknown» y con la firma de «unknown»: se espera
    if (!waited && !(this.ble && this.ble.localNexoId)) return this._whenMyNx().then(function() { return self._sendReceipt(type, deviceId, msgId, routeTo, extra, true); });
    var myNx = (this.ble && this.ble.localNexoId) || 'unknown';
    var obj = { v: 1, type: type, msgId: msgId, from: myNx, ts: Date.now() };
    if (extra && extra.got === 1) obj.got = 1;
    var target = _normId(routeTo) || _normId(this._resolveNexoId(deviceId));
    if (type === 'read_receipt') { this._lrNota(target, msgId, ''); var callado = calladoHasta(target, msgId); if (callado) obj.p = callado; } // F-113; F-223: hasta dónde no cuenta de los anteriores
    if (type === 'ack' && !routeTo && !obj.got && _isNetDevice(deviceId) && this.ble && this.ble.net && this.ble.net._oidaDio && this.ble.net._oidaDio(target, msgId)) { this._rcptNote(target, type, msgId, extra, true); return Promise.resolve(true); } // F-212: la dio ya el teléfono
    if (!puedeSalir(target, msgId)) { this._rcptNote(target, type, msgId, extra, false); return Promise.resolve(false); } // F-90: espera a que lo desbloquee
    // 3178: por Bluetooth solo «sale» con el enlace listo: con el otro lejos el nativo la acepta igual y la deja en una cola que solo
    // se vacía si vuelven a conectar por Bluetooth (si después se ven por internet, nunca llegaba)
    var btReady = !!routeTo || _isLanDevice(deviceId) || _isNetDevice(deviceId) || this._rcptLinkReady(deviceId);
    var out = function() {
      if (routeTo) { obj.to = String(routeTo).toLowerCase(); self._sendRouted(obj, deviceId); return Promise.resolve(true); } // queda en la cola de Jump
      if (!deviceId || !self.ble || !self.ble._sendMessageNative) return Promise.resolve(false);
      var sent = self._ackBatchOk(deviceId, target) ? self._ackBatchAdd(deviceId, obj) : self.ble._sendMessageNative(deviceId, JSON.stringify(obj), null);
      return sent.then(function(r) { return btReady && !(r && r.sent === false); }, function() { return false; });
    };
    var c = this._contactOf(deviceId, routeTo);
    // 01-12 (diag. tablet 11:46–12:07: «Confirmación sin firma válida» del vivo 20 min, reenvío sin fin y «no te tiene como contacto»): con una clave NUEVA pendiente se firma y se comprueba con la ACEPTADA (5A, como el cifrado); antes no se firmaba y el otro rechazaba todo
    var p = (c && c.proto === 2 && c.publicKey && _ackRe.test(target))
      ? e2eAckTag(c.publicKey, type + (obj.got === 1 ? '+got' : '') + '|' + msgId + '|' + _normId(myNx) + '|' + target).then(function(a) { if (a) obj.a = a; return out(); }, out)
      : out();
    return p.then(function(ok) { self._rcptNote(target, type, msgId, extra, ok); if (ok && type === 'read_receipt') self._lrNota(target, msgId, self._lrVia(deviceId, routeTo)); return ok; }, function() { self._rcptNote(target, type, msgId, extra, false); return false; });
  }
  _sendRouted(obj, fallbackDeviceId) {
    var self = this, relay = this.ble && this.ble.relay;
    // 3315 (puente nativo con la app dormida): un puente dormido no anuncia rutas, así que sin internet el destino no tenía camino de vuelta
    // y el que lo mandó seguía viendo ⏳ aunque el mensaje hubiera llegado. Si ahora no hay ruta hacia él, la confirmación sale TAMBIÉN por
    // el enlace por el que llegó el mensaje (el puente, despierto o su nativo, la reenvía); la cola de Jump sigue como siempre.
    var back = function(o) {
      try {
        var dev = fallbackDeviceId;
        if (!dev || _isNetDevice(dev) || _isLanDevice(dev) || !self.ble || !self.ble._sendMessageNative || !self._rcptLinkReady(dev)) return;
        if (relay && typeof relay.nextHop === 'function' && relay.nextHop(o.to)) return;
        self.ble._sendMessageNative(dev, JSON.stringify(o), null).catch(function() {});
      } catch (e) {}
    };
    // v3.11.0: en sobre sellado para el destino si lo entiende (el puente no ve de quién es la confirmación)
    if (relay && this.ble && typeof this.ble._sealObj === 'function') {
      // F-120: vino por un enlace de paso: vuelve por él, sellada, sin buscar otra vez el camino
      var paso = typeof relay.esPaso === 'function' && fallbackDeviceId && relay.esPaso(fallbackDeviceId) && !relay.nextHop(obj.to);
      (paso ? this.ble._sealString(obj.to, JSON.stringify(obj), null).then(function(s) { return JSON.parse(s); }) : this.ble._sealObj(obj.to, obj)).then(function(o) {
        if (paso && relay.pasoResponde(fallbackDeviceId, o, obj.msgId, function() { relay.sendRouted(o); })) return;
        relay.sendRouted(o); back(o);
      }).catch(function() { relay.sendRouted(obj); back(obj); });
      return;
    }
    if (relay) { relay.sendRouted(obj); back(obj); return; }
    if (fallbackDeviceId && this.ble && this.ble._sendMessageNative) this.ble._sendMessageNative(fallbackDeviceId, JSON.stringify(obj), null).catch(function(){});
  }
  // Jump: un puente reenvía un flujo completo (texto largo o archivo) tal cual hacia el siguiente salto
  forwardStream(deviceId, msgId, data, meta, kind) {
    var self = this;
    var running = self.outgoingStreams.get(msgId);
    if (running && !running.aborted && running._promise) return running._promise;
    var fm = Object.assign({}, meta, { fwd: true });
    if (typeof fm.seq !== 'number') fm.seq = 0;
    var stream = new ChatStream(self, deviceId, msgId, data, fm, kind === 'chat' ? 'chat' : 'file');
    self.outgoingStreams.set(msgId, stream);
    stream._promise = stream.start();
    // 3180: un reenvío de Jump ocupa el hueco de archivos de ese enlace: al terminar, la cola del Bluetooth ocupado sigue (antes no avisaba)
    return stream._promise.then(function() { self.outgoingStreams.delete(msgId); self._pumpFileQueue(); },
      function(err) { self.outgoingStreams.delete(msgId); self._pumpFileQueue(); throw err; });
  }
  _processBlockAck(msg) {
    var transferId = msg.transferId;
    var tx = this.pendingOutgoingTransfers.get(transferId);
    if (!tx) return;
    var mask = msg.receivedMask || '';
    for (var i = 0; i < Math.min(mask.length, tx.total); i++) { tx.ackMask[i] = mask.charAt(i) === '1'; }
    if (tx.ackMask.every(function(v){return v;})) { this._completeLegacyTransfer(transferId); }
  }
  _completeLegacyTransfer(transferId) {
    var tx = this.pendingOutgoingTransfers.get(transferId);
    if (!tx) return;
    this.pendingOutgoingTransfers.delete(transferId);
    if (!tx.legacy) { tx.resolve(); this._dispatchStatus(transferId, 'delivered'); }
  }
}
// Reestructuración 15-11: los métodos de BleAckSystem están repartidos en ble_ack_files.js (envío de archivos), ble_ack_incoming.js
// (recepción), ble_ack_resume.js (reanudar y limpiar) y ble_ack_keys.js (clave para cifrar y su pedido). Se unen a la clase como sus métodos normales (no enumerables).
function _mixAck(o) { Object.getOwnPropertyNames(o).forEach(function(k) { Object.defineProperty(BleAckSystem.prototype, k, { value: o[k], writable: true, configurable: true, enumerable: false }); }); }
_mixAck(ackFiles); _mixAck(ackIncoming); _mixAck(ackResume); _mixAck(ackSync); _mixAck(ackBt); _mixAck(ackRcpt); _mixAck(ackLeidos); _mixAck(ackKeys);
export function createAckSystem(bleInterface) { return new BleAckSystem(bleInterface); }
// Lo que otros archivos y las pruebas importan de aquí (ahora en ble_ack_shared.js)
export { _isBusyErr, _busyBackoffMs, _fenixYieldBle, _readTooEarly, _netFileAutoRetry, _bigxFullBlock, _assemblyTimeoutFor } from './ble_ack_shared.js';
