import { nombreO } from './i18n.js'; // F-222
import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { miraAviso } from '../net/gw_texto.js';
import { _normId, _isGenericName, _getBLEContacts, _saveBLEContacts, _lanNx, _netNx, _normMac, _hasNativeMethod, _isControlPacket, _isResendable, _safeNativeCall, _safeDispatchEvent, _vaultUpdateMessageStatus, BLE_STATES, _failStatus, _vaultLoadMessages, _esperaStatus, _isPathDev, _netId } from './ble_helpers.js';
import { e2eAckTag } from '../vault/e2e_crypto.js'; import { nfPone } from './sello_nombre.js'; import { e2eAnyEncrypted } from '../vault/e2e_proto.js';
import { sinAcuseVencido, vencido } from '../core/late_ts.js'; // F-119
import { isBlocked, isGroupWire, dejaId, puedeSalir } from './bloqueo.js';
import { sinMi } from './sin_mi.js'; // F-90
import { smCampos, smDesde, smEntero, smHuella } from './sello_marcas.js';
import { soSello, spSello } from './sello_oculto.js';
import { fxRevoked, fxRevHas } from '../fenix/fenix_rev.js'; // Fénix fase 3: «No fue él»
import { Sombra } from '../core/ruta/elegir.js'; // fase 1 (contrato D.3 1a): modo sombra del cambio entre caminos (solo anota)
import { btFalla } from './bt_fallos.js';
import { _isFenixTx, _netArchivo, UPGRADE_MIN_LEFT, UPGRADE_NET_RATE } from './ble_ack_shared.js'; // 14 E4a
import { NET_MAX_B64_BYTES } from '../core/ruta/topes.js';
import { t } from './i18n.js'; import { hayNet } from '../net/net_oida.js';
import { esNotas } from './notas.js'; // D-2
var LAN_ALT_RATE = 200000;  // 14 E4a: car./s que se dan por buenos al Wi-Fi local para comparar con un Bluetooth a cuentagotas
var FLUJO_SANO_MS = 30000;   // 14 E4a: con un ACK en estos ms el flujo sigue «sano» (= CAL.RESPALDO_VENTANA_MS)
// Build 2836 (pedido del dueño): la «red de seguridad de entrega» (10 s sin ✓✓ → buzón + toque). Desde Grande 14 E3 el plazo es
// CAL.RESPALDO_MS del calendario (src/core/ruta/calendario.js) y la programa net_cal.calRespaldo.

// Métodos de BLE_MESSAGE_METHODS: ENVÍO de textos: a quién va, por qué enlace, escritura al nativo, pendientes y red de seguridad de entrega.
// Reestructuración 15-11: movidos TAL CUAL desde ble_messages.js, que los une en BLE_MESSAGE_METHODS.
export const BLE_SEND_METHODS = {

  _notePeerName(nexoId, nm) {
    var nx = _normId(nexoId), name = String(nm).replace(/[\u0000-\u001f<>]/g, '').trim().substring(0, 40);
    if (!name || _isGenericName(name)) return;
    var found = this.foundDevices && this.foundDevices.get(nx);
    if (found && _isGenericName(found.name)) { found.name = name; this._newBarSoon(true); } // 3184: su nombre (kx), al momento
    var contacts = _getBLEContacts(), c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    // F-221: el suyo se guarda aparte del que yo le ponga (es el que sale hacia un grupo). El de la libreta solo cambia si no era de nadie, era su
    // ID o lo trajo otra persona (nomT)
    var gsN = this.groups, pon = !!c && (_isGenericName(c.name) || /^nx[0-9a-z]{8}$/i.test(String(c.name).trim()) || (!!c.nomT && c.nomT === c.name)) && c.name !== name;
    if (!c || (c.suyo === name && !pon)) return;
    c.suyo = name; if (pon) c.name = name; delete c.nomT;
    if (gsN && typeof gsN._nombreLlego === 'function') setTimeout(function() { gsN._nombreLlego(nx); }, 0);
    if (!pon) { _saveBLEContacts(contacts); return; }
    _saveBLEContacts(contacts);
    console.log('[ADD] Nombre de ' + nx + ' recibido (' + Array.from(String(name)).length + ' letras)'); // S6 (E-6): el registro no escribe nombres, se anonimiza en el origen // i18n-ok: registro
    this.renderContactsList();
  },

  // ===== Ronda 2764: cada conexión, de quien es de verdad =====
  // NEXO ID al que va lo que sale por esta conexión ('' si no se sabe)
  _destNx(deviceId) {
    var d = String(deviceId || '');
    var nx = _lanNx(d) || _netNx(d) || (/^nx[0-9a-z]{8}$/i.test(d) ? d : this._macToNexoId.get(_normMac(d)));
    nx = _normId(nx || '');
    return /^nx[0-9a-z]{8}$/.test(nx) ? nx : '';
  },
  // ¿Esta dirección consta como de otro contacto (no de nx)?
  _macOfOther(mac, nx) {
    var owner = _normId(this._macToNexoId.get(_normMac(mac)) || '');
    return !!owner && /^nx[0-9a-z]{8}$/.test(_normId(nx)) && owner !== _normId(nx);
  },
  // Esta conexión es de nx (lo dijo su kx o su 'ni'): fuera de cualquier otro contacto que la tuviera apuntada
  _remapDevice(deviceId, nexoId, why) {
    var nd = _normMac(deviceId), nx = _normId(nexoId || '');
    if (!nd || /^(lan|net)/i.test(String(deviceId)) || !/^nx[0-9a-z]{8}$/.test(nx)) return;
    var old = _normId(this._macToNexoId.get(nd) || ''), cd = this.connectedDevices.get(deviceId);
    // velocidad V6: la entrada se pone al día aunque el mapa ya lo supiera (el escaneo lo apunta antes de conectar)
    if (cd) cd.deviceUUID = nx.toUpperCase();
    if (old === nx) return;
    if (old) {
      console.warn('[SEND] La conexión ' + deviceId + ' estaba apuntada como de ' + old + ' y es de ' + nx + ' (' + why + '): corregido');
      if (_normMac(this._nexoIdToMac.get(old) || '') === nd) this._nexoIdToMac.delete(old);
      var contacts = _getBLEContacts(), changed = false;
      contacts.forEach(function(c) { if (_normId(c.nexoId || c.deviceUUID) === old && _normMac(c.deviceId || '') === nd) { c.deviceId = null; changed = true; } });
      if (changed) _saveBLEContacts(contacts);
    }
    this._macToNexoId.set(nd, nx);
    if (!this._nexoIdToMac.get(nx) || this._macOfOther(this._nexoIdToMac.get(nx), nx)) this._nexoIdToMac.set(nx, nd);
    this._capIdMaps(nx);
    if (old) this._avisar(old, 'id_cambia', 500);
  },
  // S4 (hermano del punto 3, revisora 14-12): la ÚNICA escritura del par dirección↔contacto a partir de lo que DICE el otro (anuncio,
  // «conectado», _kickPeer, nombre del nativo): escribe el par y pasa el tope. free: cada lado solo si estaba vacío; noNx: solo la dirección.
  _pairSet(nd, nx, free, noNx) {
    nd = _normMac(nd || ''); nx = _normId(nx || '');
    if (!nd || !nx) return;
    if (!free || !this._macToNexoId.get(nd)) this._macToNexoId.set(nd, nx);
    if (!noNx && (!free || !this._nexoIdToMac.get(nx))) this._nexoIdToMac.set(nx, nd);
    this._capIdMaps(nx);
  },
  // S4 (hermano; CAMBIOS 3 de la revisora 13-12): tope de 300 en los dos mapas dirección↔contacto, como _linkOwner. PORQUÉ: cualquiera
  // crea las identidades que quiera (TOFU sin clave): una ráfaga no los hace crecer sin fin NI echa a un contacto con clave. Sale primero
  // la entrada más vieja SIN clave de contacto (si todas la tienen, la más vieja), y siempre el PAR en los dos mapas (coherentes).
  _capIdMaps(keep) {
    var CAP = 300;
    if (this._nexoIdToMac.size <= CAP && this._macToNexoId.size <= CAP) return;
    var keyed = new Set();
    _getBLEContacts().forEach(function(c) { if (c && c.publicKey) keyed.add(_normId(c.nexoId || c.deviceUUID)); });
    var self = this, k = _normId(keep || '');
    var pick = function(map, nxOf) {
      var first = null, it;
      for (it of map.keys()) { var n = nxOf(it); if (n === k) continue; if (!keyed.has(n)) return it; if (first == null) first = it; }
      return first;
    };
    var dropPair = function(nx, mac) {
      if (nx && _normMac(self._nexoIdToMac.get(nx) || '') === mac) self._nexoIdToMac.delete(nx);
      if (mac && _normId(self._macToNexoId.get(mac) || '') === nx) self._macToNexoId.delete(mac);
    };
    for (var g = 0; g < 1000 && this._nexoIdToMac.size > CAP; g++) {
      var nx0 = pick(this._nexoIdToMac, function(n) { return _normId(n); }); if (nx0 == null) break;
      var mac0 = _normMac(this._nexoIdToMac.get(nx0) || '');
      this._nexoIdToMac.delete(nx0); dropPair(_normId(nx0), mac0);
    }
    for (var h = 0; h < 1000 && this._macToNexoId.size > CAP; h++) {
      var mac1 = pick(this._macToNexoId, function(m) { return _normId(self._macToNexoId.get(m) || ''); }); if (mac1 == null) break;
      var nx1 = _normId(this._macToNexoId.get(mac1) || '');
      this._macToNexoId.delete(mac1); dropPair(nx1, _normMac(mac1));
    }
  },
  // S4 (seguridad 3341: N10 + M5 + P-5 + P-6; diseño 16 E1). PORQUÉ: el mapeo dirección→contacto cambiaba por una AFIRMACIÓN: un kx con
  // la clave PÚBLICA del contacto (cualquiera la conoce; incluso con firma falsa), un `ni` o el anuncio. Al impostor se le apuntaba la
  // conexión del contacto y se le mandaba lo suyo (lo cifrado no lo lee, pero el contacto ya no lo recibe por Bluetooth). Como Briar
  // (una conexión es de un contacto solo si presenta la etiqueta del secreto de pareja), aquí una dirección pasa a ser de un contacto
  // CON CLAVE solo con la prueba de vida firmada con la clave de pareja (lp → lpa, LinkLp.kt), que el nativo da como enlace «probado»
  // (5.º campo de la foto: ble_link_view). Un mensaje descifrado NO vale de prueba: se puede repetir uno viejo por otra dirección.
  // Sin clave del contacto (primer contacto, TOFU) no hay con qué probar: como antes (igual que OutboxBle.challenge sin b2Key).
  // Esta dirección PROBÓ ser de nx: es suya (fuera del que la tuviera), y la libreta lo recuerda.
  _linkProof(deviceId, nexoId, why) {
    var nd = _normMac(deviceId), nx = _normId(nexoId || '');
    if (!nd || /^(lan|net)/i.test(String(deviceId)) || !/^nx[0-9a-z]{8}$/.test(nx)) return;
    this._remapDevice(deviceId, nx, why);
    if (_normMac(this._nexoIdToMac.get(nx) || '') !== nd) this._nexoIdToMac.set(nx, nd); // la última dirección PROBADA manda
    var contacts = _getBLEContacts(), c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    var guarda = false;
    if (c && _normMac(c.deviceId || '') !== nd) { c.deviceId = deviceId; guarda = true; }
    // 23-12: el teléfono que tiene SU llave está aquí al lado, por Bluetooth directo: es la prueba de cerca (near_proof.js)
    // (si aceptaste una clave nueva o recuperó su cuenta, el nativo puede seguir dando por probada la anterior: ahí se verifica a mano)
    var cerca = !!(c && c.s9 && c.publicKey && !c.pendingKey && !c.pkHearsay && !c.keyAcceptedAt && !c.recoveredAt && c.nearPk !== c.publicKey);
    if (cerca) { c.nearPk = c.publicKey; c.nearAt = Date.now(); guarda = true; }
    if (guarda) _saveBLEContacts(contacts);
    if (cerca) _safeDispatchEvent('nexo:cerca', { nexoId: nx }); // el aviso del chat, si está abierto (main.js)
  },
  // Alguien en esta dirección DICE ser nx (kx, `ni`, rt/rq/rp): con clave suya no se apunta nada; se le pide al nativo que lo pruebe
  // (setLinkIdentity → lp firmado; si contesta bien llega como «probado» y entonces _linkProof). CAMBIOS 2 de la revisora (13-12): también
  // si la dirección ya consta de OTRO (mapeo envenenado de antes de S4, o dirección reutilizada): decide el nativo con la prueba; si no,
  // el contacto verdadero quedaba sin prueba por esa dirección (camino BT cerrado). El mapa de la app no se toca hasta la prueba.
  // Devuelve true si la dirección quedó apuntada a nx (sin clave: TOFU como antes).
  _linkClaim(deviceId, nexoId, why) {
    var nd = _normMac(deviceId), nx = _normId(nexoId || '');
    if (!nd || /^(lan|net)/i.test(String(deviceId)) || !/^nx[0-9a-z]{8}$/.test(nx)) return false;
    var owner = _normId(this._macToNexoId.get(nd) || '');
    if (owner === nx) return true;
    if (!this._contactKey(nx)) { this._remapDevice(deviceId, nx, why); return true; }
    if (typeof this._linkTellId === 'function') this._linkTellId(nd, nx);
    if (this.relay && typeof this.relay.pasoDice === 'function') this.relay.pasoDice(deviceId, nx); // F-124
    console.log('[SEND] ' + deviceId + ' dice ser ' + nx + ' (' + why + '): sin apuntar hasta que lo pruebe');
    return false;
  },
  // Llegó algo que va a otro (dn): no se procesa; se le dice al que lo mandó (una vez cada 5 s por conexión)
  _notMine(deviceId, dn) {
    var me = _normId(this.localNexoId), now = Date.now();
    this._niSent = this._niSent || new Map();
    if (now - (this._niSent.get(deviceId) || 0) < 5000) return;
    this._niSent.set(deviceId, now);
    console.warn('[SEND] Llegó por ' + deviceId + ' algo que va a ' + dn + ': no es para este teléfono (se ignora y se avisa)');
    this._sendMessageNative(deviceId, JSON.stringify({ v: 1, type: 'ni', from: me, x: dn }), null).catch(function() {});
  },
  // El otro dice que no es dn: esta conexión es suya, no de dn
  _wrongPeer(deviceId, from, dn) {
    var nd = _normMac(deviceId), wrong = _normId(dn || ''), real = _normId(from || '');
    if (!nd || /^(lan|net)/i.test(String(deviceId))) return;
    console.warn('[SEND] ' + (real || 'El otro') + ' dice que lo enviado por ' + deviceId + ' (para ' + wrong + ') no es para él');
    // M5/M6 (#dueño 07-11, control sin autenticar): un 'ni' puede re-apuntar esta conexión a 'real'. Solo lo honro si 'real' es
    // un CONTACTO conocido — así un DESCONOCIDO no puede forjar un 'ni' para re-etiquetar/re-enrutar la conexión (es molestia:
    // el contenido ya lo protege el cifrado E2E, pero sin esto podía estorbar el enrutado o inferir presencia). Un 'ni' legítimo
    // (corregir un mensaje mal dirigido entre los que ya hablan) siempre viene de un contacto, así que no rompe el caso real.
    // S4 (M5): el `ni` ya no apunta la conexión a `real` (eso lo hace solo la prueba de pareja, _linkProof): solo deja de creer que es de
    // `wrong` (lo suyo sale por otro camino) y, si `real` es contacto, se le pide al nativo que lo pruebe (_linkClaim).
    if (_normId(this._macToNexoId.get(nd) || '') === wrong) {
      this._macToNexoId.delete(nd); if (_normMac(this._nexoIdToMac.get(wrong) || '') === nd) this._nexoIdToMac.delete(wrong);
      this._avisar(wrong, 'mac_ajena', 500);
    }
    if (/^nx[0-9a-z]{8}$/.test(real) && this._isKnownSender(real)) this._linkClaim(deviceId, real, 'no era él');
  },

  // El sobre v1 «chat» de un mensaje (3268: sacado tal cual de _sendMessageNative para que la bandeja de salida nativa, ble_outbox.js,
  // arme EXACTAMENTE el mismo paquete que el envío normal). content = el texto ya cifrado de punta a punta (o el adjunto).
  _chatEnv(content, msgId, msgSeq, dst) {
    var self = this;
    var senderId = self.localNexoId || self.localDeviceUUID;
    var payloadObj = { text: content, senderNexoId: senderId, senderName: self.localDeviceName || 'Nexo Device', timestamp: Date.now() };
    if (content && content.charAt(0) === '{') {
      try {
        var parsedContent = JSON.parse(content);
        if (parsedContent && parsedContent.type === 'attachment') payloadObj.attachment = parsedContent;
      } catch (e) {}
    }
    var env = { v: 1, type: 'chat', from: senderId, to: dst ? _normId(dst) : '', ts: Date.now(), seq: msgSeq, msgId: msgId, payload: payloadObj, ss: 1, nt: 1 };
    // Ronda 2758: acción oculta (borrar para todos…): si el otro tiene la app cerrada, sin notificación
    if (self._quietOut && self._quietOut.has(msgId)) env.q = 1;
    // Ronda 2763: mensaje de grupo directo (no por Jump): el id del grupo (al azar, sin nombre) va por fuera para que
    // el aviso con la app cerrada lleve el nombre del grupo (BgInbox.kt)
    if (!dst && self._groupOut && self._groupOut.has(msgId)) env.g = self._groupOut.get(msgId);
    // Ronda 2759: oferta de llamada: con la app del otro cerrada, su aviso dice "Llamada entrante" (BgInbox.kt)
    if (self._callOut && self._callOut.has(msgId)) env.cl = 1;
    if (self._callVideoOut && self._callVideoOut.has(msgId)) env.cv = 1; // 3089: videollamada (el aviso nativo lo dice)
    // 3087: «colgar» del que llama: el id de su oferta por fuera, para que el nativo del otro deje de sonar con la app cerrada
    if (self._callEndOut && self._callEndOut.has(msgId)) env.ce = self._callEndOut.get(msgId);
    // Concierto (nativo, propuesta A): la marca firmada de «te busco» por fuera, para el nativo del buscado con la app dormida
    if (self._ccsOut && self._ccsOut.has(msgId)) env.cs = self._ccsOut.get(msgId);
    return env;
  },

  // Decisión del dueño 23-11 (2A, auditoría S-A1/T-D3): SELLO DE PAREJA. Cada mensaje lleva `sl` = HMAC con la clave de la pareja
  // (la de las confirmaciones, e2eAckTag) de «msg|msgId|de|para». Con la app del otro cerrada o dormida, su parte nativa solo guarda,
  // avisa y confirma (✓✓) un mensaje cuyo sello cuadra: alguien cerca ya no puede hacer sonar avisos con el nombre de un contacto ni
  // pedir una ✓✓ firmada de un mensaje que no llegó. Milisegundos (un HMAC); el mismo sello en cada reintento.
  // D-11: el id de la invitación a una llamada de grupo lleva, tras 6 al azar, una marca de qué grupo es: solo la entiende quien tiene la clave de
  // la pareja (Kotlin: MutedChats.grupoDeLlamada). La forma es la de siempre (gcs + 12) y nadie más puede saber que la lleva. '' = sin clave.
  _idLlamadaGrupo(to, grupo, azar) {
    var nx = _normId(to), c = (_getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }) || this.miembroDe(nx);
    if (!c || !c.publicKey || !/^gr[0-9a-z]{8}$/.test(grupo || '')) return Promise.resolve('');
    return e2eAckTag(c.publicKey, 'gcall|' + azar + '|' + grupo).then(function(m) {
      return m ? 'gcs' + azar + Array.from(atob(m).slice(0, 3), function(x) { return ('0' + x.charCodeAt(0).toString(16)).slice(-2); }).join('') : '';
    }).catch(function() { return ''; });
  },
  _pairSeal(msgId, to) {
    var self = this, nx = _normId(to), me = _normId(self.localNexoId);
    if (!msgId || !/^nx[0-9a-z]{8}$/.test(nx) || !/^nx[0-9a-z]{8}$/.test(me)) return Promise.resolve('');
    var cache = self._sealCache || (self._sealCache = new Map());
    var c = (_getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }) || self.miembroDe(nx); // (a un miembro de un grupo que no es contacto, también: su teléfono comprueba lo del grupo)
    if (!c || !c.publicKey) return Promise.resolve(''); // 5A: con la clave aceptada
    // El sello guardado es de esa clave: borrado el contacto (o con otra clave) no vale. Antes seguía saliendo, el segundo ya no se podía hacer y el
    // mensaje quedaba a medias para siempre: frenaba la bandeja de salida entera
    var ck = msgId + '|' + nx + '|' + c.publicKey;
    if (cache.has(ck)) return Promise.resolve(cache.get(ck));
    return e2eAckTag(c.publicKey, 'msg|' + msgId + '|' + me + '|' + nx).then(function(sl) {
      if (sl) { cache.set(ck, sl); if (cache.size > 2000) cache.delete(cache.keys().next().value); }
      return sl || '';
    }).catch(function() { return ''; });
  },

  // Los de un envío en trozos por un puente: { so, sh } (el segundo ata el contenido entero, F-251)
  _selloOculto(o, to, texto) {
    var me = this.localNexoId, nx = _normId(to), c = (_getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }), k = this._sealKeyFor(to) || (c && c.publicKey);
    return soSello(o, me, to, k).then(function(so) { return spSello(o.t, o.m, me, to, o.q, texto, k).then(function(sh) { return { so: so || '', sh: so ? sh || '' : '' }; }); });
  },
  // Pone en el sobre (o primer trozo) `o` los dos sellos: `sl` y el de sus marcas y contenido (`s2`, sello_marcas.js). Va lo último: con `o` completo.
  // texto = lo que va por trozos, entero (`s3`)
  _ponSellos(o, msgId, to, texto) {
    var self = this, nombre = o.payload ? o.payload.senderName : o.f;
    return nfPone(msgId, self.localNexoId, to, nombre).then(function(nf) { if (nf) o.nf = nf; return self._pairSeal(msgId, to); }).then(function(sl) { // nf: el nombre (sello_nombre.js)
      if (!sl) return o;
      o.sl = sl; smDesde();
      var c = (_getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === _normId(to); }) || self.miembroDe(to);
      return smHuella(o).then(function(h) { return e2eAckTag(c && c.publicKey, smCampos(o, self.localNexoId, to, h)); }).then(function(s2) {
        if (s2) o.s2 = s2;
        return smEntero(o, self.localNexoId, to, texto).then(function(f) { return f ? e2eAckTag(c && c.publicKey, f) : ''; }).then(function(s3) { if (s3) o.s3 = s3; return o; });
      }).then(null, function() { return o; });
    });
  },

  // otraVez (interno): ya es el reintento por la otra conexión tras un NOT_CONNECTED (no se encadena otro)
  // 15-12 (rojo btcopias): el acuse de ese texto ya llegó → el nativo suelta sus copias aún sin empezar (WritePacing.unstartedCopies)
  _dropQueuedText(deviceId, messageId) {
    if (!deviceId || !messageId || _lanNx(deviceId) || _netNx(deviceId) || !this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'dropQueuedText')) return Promise.resolve(0);
    return Promise.resolve(this.nativePlugin.dropQueuedText({ deviceId: deviceId, msgId: String(messageId) })).then(function(r) { return (r && r.dropped) || 0; }, function() { return 0; });
  },
  _sendMessageNative(deviceId, content, messageId, seq, dst, otraVez) {
    var self = this;
    return new Promise(function(resolve, reject) {
      var viaLan = _lanNx(deviceId), viaNet = _netNx(deviceId);
      if (!viaLan && !viaNet && (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'sendMessage'))) {
        reject(new Error('sendMessage nativo no disponible'));
        return;
      }
      // FIX v6.1.2: el nativo lee 'message' (no 'content'); desde v6.1.1 se enviaba vacío.
      // Mensajes normales viajan en el sobre v1 'chat' con datos del remitente (como en v6.1.0);
      // los paquetes de control (ack, ping, chunks, sync) van tal cual.
      var targetId = deviceId;
      var knownMac = self._nexoIdToMac.get(_normId(deviceId));
      if (knownMac && !self._macOfOther(knownMac, deviceId)) targetId = knownMac;
      var outgoing = content;
      var ready = Promise.resolve(); // 2A: el sello de pareja (asíncrono) se pone antes de mandar
      // Ronda 2764: un sobre sellado de Jump va tal cual a quien lo entiende (kx ss:1). Antes el puente lo metía en un
      // mensaje suyo y el teléfono siguiente (su parte nativa, con la app en segundo plano o cerrada) avisaba de
      // "Mensaje nuevo" por un paquete que solo estaba de paso
      var sxIn = null;
      if (content && content.indexOf('"type":"sx"') >= 0) { try { sxIn = JSON.parse(content); } catch (e) {} if (!sxIn || sxIn.type !== 'sx') sxIn = null; }
      var sxRaw = !!(sxIn && !dst && self.hopSeals(deviceId));
      if (!sxRaw && !_isControlPacket(content)) {
        var msgId = messageId || ('msg_' + Date.now() + '_' + rndId(9));
        var msgSeq = (typeof seq === 'number') ? seq : self.getNextSeq();
        var env = self._chatEnv(content, msgId, msgSeq, dst);
        // Sobre de paso hacia una build anterior (lo desenvuelve como texto del puente): sin aviso si no es para ella
        if (sxIn && _normId(sxIn.to) !== self._destNx(deviceId)) env.q = 1;
        // Ronda 2764: a quién va (el que lo recibe lo ignora si no es él; ver _prePayload). Se fija la primera vez: un
        // reintento sigue siendo para el mismo aunque la conexión resultara ser de otro (entonces va por la buena)
        var dn0 = '';
        if (!dst) {
          self._msgDest = self._msgDest || new Map();
          dn0 = self._msgDest.get(msgId) || self._destNx(deviceId);
          if (dn0) { self._msgDest.set(msgId, dn0); if (self._msgDest.size > 2000) self._msgDest.delete(self._msgDest.keys().next().value); }
          var curDn = (!viaLan && !viaNet) ? self._destNx(deviceId) : '';
          if (dn0 && curDn && curDn !== dn0) {
            var right = self._resolveDeviceIdForNexoId(dn0);
            if (right && _normMac(right) !== _normMac(deviceId) && self._destNx(right) !== curDn) {
              console.log('[SEND] ' + msgId + ' es para ' + dn0 + ': por su conexión, no por la de ' + curDn);
              self._sendMessageNative(right, content, msgId, msgSeq, dst).then(resolve, reject);
              return;
            }
            var ePa = new Error('Contacto no disponible: queda pendiente'); ePa.code = 'PEER_ABSENT';
            reject(ePa);
            return;
          }
        }
        if (dn0) env.dn = dn0;
        outgoing = JSON.stringify(env);
        var sealTo = dst ? _normId(dst) : dn0;
        if (sealTo) ready = self._ponSellos(env, msgId, sealTo).then(function() { outgoing = JSON.stringify(env); });
      }
      var send = function(out) {
        // Fénix fase 3: ni reintentos ni la bandeja de salida llevan un mensaje al teléfono del «No fue él» (los de control sí: kx, acuses)
        var dnR = dst ? _normId(dst) : self._destNx(deviceId);
        if (!_isControlPacket(content) && dnR && fxRevoked(dnR, deviceId, { relayed: !!dst })) { var eR = new Error('FENIX_REVOKED'); eR.code = 'FENIX_REVOKED'; reject(eR); return; }
        if (viaLan) { self.lan.send(viaLan, out).then(resolve).catch(reject); return; }
        if (viaNet) {
          if (!self.net) { reject(new Error('Sin internet')); return; }
          self.net.send(viaNet, out).then(function(r) {
            // Un mensaje guardado en un relé ya está a salvo (buzón): ✓ y sin reintentos; ✓✓ cuando el otro confirme
            if (!_isControlPacket(content) && messageId && self.ackSystem) self.ackSystem.handleCustody(messageId);
            resolve(r);
          }).catch(reject);
          return;
        }
        if (self.relay && self.relay.pasoSale) { // F-120: por un enlace de paso, nada con mi NEXO ID a la vista
          out = self.relay.pasoSale(targetId, out);
          if (out === null) { var eZ = new Error('Contacto no disponible: queda pendiente'); eZ.code = 'PEER_ABSENT'; reject(eZ); return; } // i18n-ok: error interno
        }
        _safeNativeCall(self.nativePlugin, 'sendMessage', { deviceId: targetId, message: out })
          .then(function(r) {
            if (r && typeof r.mtu === 'number' && r.mtu >= 23) self._noteMtu(targetId, r.mtu);
            resolve(r);
          })
          .catch(function(e) {
            // 13-12 (colacruzada, condición 5 del validador): esa dirección ya no tiene enlace (cayó una de las dos conexiones cruzadas):
            // se sigue YA por la otra conexión Bluetooth lista del mismo contacto, una vez (como el texto nuevo, que saldría por ella).
            // Solo Bluetooth→Bluetooth y nunca un paquete del puente ('ig': su sesión es de UN enlace, T-G1; gw_link lo toma como enlace
            // caído: _txLost cierra y la vuelve a pedir). Sin otra conexión, NOT_CONNECTED sube y lo lleva quien manda (reintento del
            // texto, ChatStream.useLink, puente _txLost).
            var nxO = (!otraVez && e && e.code === 'NOT_CONNECTED' && String(content).indexOf('"type":"ig"') < 0) ? (self._destNx(targetId) || dn0) : ''; // la dirección caída ya puede no tener dueño: el del mensaje
            var otra = nxO && typeof self._bleReadyFor === 'function' ? self._bleReadyFor(nxO) : null;
            if (otra && _normMac(otra) !== _normMac(targetId)) {
              console.log('[SEND] Sin enlace con ' + targetId + ': sigue por la otra conexión con ' + nxO + ' (' + otra + ')');
              self._sendMessageNative(otra, content, messageId || msgId, msgSeq, dst, true).then(resolve, reject);
              return;
            }
            reject(e);
          });
      };
      ready.then(function() {
        // v6.11.0: por Jump (dst), en sobre sellado para el destino: los puentes no ven quién lo manda
        if (dst && !_isControlPacket(content) && self.hopSeals(deviceId)) {
          var mid = null;
          try { mid = JSON.parse(outgoing).msgId; } catch (e) {}
          self._sealString(dst, outgoing, mid).then(send).catch(function() { send(outgoing); });
          return;
        }
        send(outgoing);
      });
    });
  },

  // Ronda 2753: trozo de archivo en binario (BinFrame.kt). Solo Bluetooth directo
  _sendBinaryNative(deviceId, header, b64, alta, otraVez) { // alta: voz de una llamada (delante de los archivos)
    var self = this;
    if (_lanNx(deviceId) || _netNx(deviceId) || !self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'sendBinary')) {
      var e = new Error('sendBinary no disponible'); e.code = 'UNIMPLEMENTED';
      return Promise.reject(e);
    }
    var targetId = self._nexoIdToMac.get(_normId(deviceId)) || deviceId;
    return _safeNativeCall(self.nativePlugin, 'sendBinary', alta ? { deviceId: targetId, header: header, data: b64, alta: true } : { deviceId: targetId, header: header, data: b64 }).then(function(r) {
      if (r && typeof r.mtu === 'number' && r.mtu >= 23) self._noteMtu(targetId, r.mtu);
      return r;
    }).catch(function(e2) { // la voz, como en _sendMessageNative: si cayó esta conexión, por la otra del mismo contacto, una vez
      var nxO = alta && !otraVez && e2 && e2.code === 'NOT_CONNECTED' ? self._destNx(targetId) : '', otra = nxO && typeof self._bleReadyFor === 'function' ? self._bleReadyFor(nxO) : null;
      if (otra && _normMac(otra) !== _normMac(targetId)) return self._sendBinaryNative(otra, header, b64, alta, true);
      throw e2;
    });
  },

  // Ronda 2757 (plan punto 8): MTU de cada enlace; al diagnóstico cuando cambia (23 = mínimo: todo ~20 veces más lento)
  _noteMtu(targetId, mtu) {
    var nd = _normMac(targetId), prev = this._mtuByDevice.get(nd);
    this._mtuByDevice.set(nd, mtu);
    if (prev === mtu) return;
    var nx = this._macToNexoId.get(nd) || nd, self = this;
    // 3214 (diagnóstico de Roberto 17-11 14:48): al abrir o rehacer un enlace, el primer envío ve 23 ANTES de negociar el MTU y a
    // los ~3 s ya es 517: el aviso de «muy lento» era ruido. Se avisa solo si a los 4 s sigue en 23 (el valor sí se anota al momento)
    var lw = this._mtuLowWarn || (this._mtuLowWarn = new Map());
    if (lw.has(nd)) { clearTimeout(lw.get(nd)); lw.delete(nd); }
    if (mtu <= 23) {
      lw.set(nd, setTimeout(function() {
        lw.delete(nd);
        if (self._mtuByDevice.get(nd) <= 23) { try { btFalla(self, _normId(self._macToNexoId.get(nd) || nx), 'mtu_minima'); } catch (e) {} } // M9b
        if (self._mtuByDevice.get(nd) <= 23) console.warn('[MTU] ' + (self._macToNexoId.get(nd) || nx) + ': ' + self._mtuByDevice.get(nd) + ' (mínimo: Bluetooth muy lento con este teléfono)');
      }, 4000));
    } else console.log('[MTU] ' + nx + ': ' + mtu);
  },

  _sendRawNative(deviceId, packet) {
    var self = this;
    if (_lanNx(deviceId) && self.lan) return self.lan.send(_lanNx(deviceId), packet);
    if (_netNx(deviceId) && self.net) return self.net.send(_netNx(deviceId), packet);
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'sendMessage')) return Promise.reject(new Error('sendMessage nativo no disponible'));
    return _safeNativeCall(self.nativePlugin, 'sendMessage', { deviceId: deviceId, message: packet });
  },

  _processPendingMessages(deviceId) {
    var self = this;
    // v6.1.9: cola por contacto ('nx:<id>') + la antigua por dirección
    var keys = [_normMac(deviceId)];
    var nxQ = self._macToNexoId.get(_normMac(deviceId));
    if (nxQ) keys.push('nx:' + _normId(nxQ));
    var queue = [];
    keys.forEach(function(k) {
      var q = self._pendingMessageQueue.get(k);
      if (q && q.length) { queue = queue.concat(q); self._pendingMessageQueue.delete(k); }
    });
    if (queue.length === 0) return;
    // 3058: en llamada, lo que esperaba en memoria para este contacto (escrito cuando no estaba) no sale por Bluetooth hasta colgar;
    // las señales de llamada (cs…/gcs…) sí salen (p. ej. la oferta que esperaba a que apareciera el otro)
    if (self._callUsesBle() && !/^(lan|net)/i.test(String(deviceId))) {
      var isSig = function(it) { return /^g?cs/.test(String(it.messageId || '')); };
      var later = queue.filter(function(it) { return !isSig(it); });
      if (later.length) {
        var hk = nxQ ? 'nx:' + _normId(nxQ) : _normMac(deviceId);
        self._pendingMessageQueue.set(hk, later.concat(self._pendingMessageQueue.get(hk) || []));
        self._callHeld = self._callHeld || new Set();
        var hnx = nxQ ? _normId(nxQ) : null;
        if (hnx && !self._callHeld.has(hnx)) console.log('[BLEInterface] En llamada: ' + later.length + ' mensaje(s) en espera para ' + hnx + ' por Bluetooth esperan a colgar (la radio es de la llamada)');
        if (hnx) self._callHeld.add(hnx);
        queue = queue.filter(isSig);
        if (!queue.length) return;
      }
    }
    queue.forEach(function(item) {
      // v6.1.6: con confirmación y reintentos. Antes salía una sola vez sin ack: si el otro teléfono
      // acababa de abrir la app y su JS aún no escuchaba, se perdía mostrando ✓.
      var send = (self.ackSystem && typeof self.ackSystem.sendWithRetry === 'function')
        ? self.ackSystem.sendWithRetry(deviceId, item.content, item.messageId, item.seq)
        : self._sendMessageNative(deviceId, item.content, item.messageId, item.seq);
      send.then(function() { if (item.resolve) item.resolve(); })
        .catch(function(err) { if (item.reject) item.reject(err); });
    });
  },

  sendChatMessage(deviceUUID, content, messageId, seq) {
    if (esNotas(deviceUUID)) return Promise.resolve(); // D-2: una nota para mí se queda en este teléfono
    var self = this, ackY = self.ackSystem; if (self.net && self.net._oida && !self.net._oidaChico(content)) self.net._oidaManda('un envío'); // F-212: escuchaba solo el teléfono; lo chico sale por él // i18n-ok: registro
    var sinYo = ackY && ackY._sinMyNx && ackY._sinMyNx(function() { return self.sendChatMessage(deviceUUID, content, messageId, seq); }, messageId);
    if (sinYo) return sinYo; // F-ROTID2: el camino, el puente y el cifrado necesitan mi ID
    return new Promise(function(resolve, reject) {
      try {
        var uuid = _normId(deviceUUID);
        if (!uuid) { reject(new Error('deviceUUID vacio')); return; }
        if (typeof self._frenoNuevo === 'function') self._frenoNuevo(uuid, messageId, content); // F-210: escrito en la llamada: no espera
        // Bloqueo (dueño 24-11): a un contacto bloqueado no le sale nada mío (mensajes, llamadas, estados, foto, datos); lo de grupo sí
        if (isBlocked(uuid) && isGroupWire(content)) { messageId = messageId || ('msg_' + Date.now() + '_' + rndId(5)); dejaId(messageId); }
        if (!puedeSalir(uuid, messageId)) { var be = new Error('Contacto bloqueado'); be.code = 'BLOCKED'; reject(be); return; }
        // F-90: no me tiene agregado: lo de 1 a 1 no le entraría; queda pendiente y sale al volver a tenernos
        if (sinMi(uuid) && !isGroupWire(content) && !(self.groups && self.groups.deGrupo(content, messageId))) { var sm = new Error('Falta que me agregue'); sm.code = 'PEER_ABSENT'; reject(sm); return; } // i18n-ok: error interno
        // F-84: a un miembro de un grupo que no es contacto solo le sale lo del grupo
        if (self.miembroDe(uuid) && !self.groups.deGrupo(content, messageId)) { var me84 = new Error('No es contacto: solo le sale lo del grupo'); me84.code = 'PEER_ABSENT'; reject(me84); return; } // i18n-ok: error interno
        // Fénix fase 3: con un «No fue él», nada mío sale hacia un enlace que no sea el teléfono de siempre (fenix_rev.js)
        if (fxRevHas(uuid) && fxRevoked(uuid, self._resolveDeviceIdForNexoId(uuid, false, 'text'))) { var fe = new Error(t('fx3_send_rev', 'Ya no se confía en el teléfono nuevo de {name}: el mensaje no sale. Habla con {name} en persona.').replace(/\{name\}/g, function() { var cR = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === _normId(uuid); }); return nombreO(cR && cR.name); })); fe.code = 'FENIX_REVOKED'; reject(fe); return; }
        var msgId = messageId || ('msg_' + Date.now() + '_' + rndId(5));
        var msgSeq = (typeof seq === 'number') ? seq : self.getNextSeq();
        // Ronda 2766: a quién va, desde el principio (dn del paquete y para quién se cifra)
        if (/^nx[0-9a-z]{8}$/.test(uuid)) { self._msgDest = self._msgDest || new Map(); self._msgDest.set(msgId, uuid); }

        // M11c (06-12): por dónde sale lo decide elegir() (src/core/ruta/elegir.js): directo listo (escalón 3: cerca, el texto por
        // Bluetooth) > Jump (v6.3.0: ruta por otro teléfono) > buzón de internet > en cola pidiendo el enlace. Aquí solo se ejecuta.
        miraAviso(self, msgId, content); // F-178
        var relayHop = self.relay && self.relay.relayHop(uuid);
        var sinGw = !!(self.net && self.net.gw && self.net.gw.rec && self.net.gw.rec.frena(msgId)); // F-150: gastó sus textos de hoy por el internet de otro
        var ruta = typeof self._rutaElegir === 'function' && /^nx[0-9a-z]{8}$/.test(uuid)
          ? self._rutaElegir(uuid, 'text', { jump: !!(relayHop && !self._cameraBlePaused), buzon: !sinGw && !!(self.net && self.net.mailboxOk(uuid)), sinGw: sinGw,
            jumpBt: !!(relayHop && !self._cameraBlePaused && !/^net:?nx/i.test(String(relayHop.deviceId || '')) && !(self._jumpFallo && self._jumpFallo.has(msgId))) }) : null; // 🔴 3: Jump por un salto local
        var deviceId = ruta ? (ruta.id || self._resolveFallback(uuid)) : self._resolveDeviceIdForNexoId(uuid, false, 'text');
        var porJump = ruta ? ruta.e.carril === 'jump' : !!(relayHop && !self._cameraBlePaused);
        self._rutaSombra(uuid, msgId, deviceId, porJump); // fase 1: anota lo que elegiría la tabla del contrato frente a lo que se hizo
        if (porJump) {
          self._sendViaRelay(uuid, content, msgId, msgSeq)
            .then(function() { _vaultUpdateMessageStatus(uuid, msgId, 'sent'); resolve(); })
            .catch(function(err) {
              // 🔴 3 (07-12): había un camino directo (internet de doble salto, que elegir() dejó detrás del Jump local): sale por él ya
              if (ruta && ruta.e.orden.length && !(self._jumpFallo && self._jumpFallo.has(msgId))) {
                (self._jumpFallo = self._jumpFallo || new Set()).add(msgId); if (self._jumpFallo.size > 200) self._jumpFallo.delete(self._jumpFallo.values().next().value);
                console.warn('[JUMP] Sin confirmación del puente: sale por ' + ruta.e.orden[0], err && err.message); // i18n-ok: registro
                self.sendChatMessage(deviceUUID, content, msgId, msgSeq).then(resolve, reject); return;
              }
              // Sin custodia: queda en cola para el contacto (directo o por otra ruta)
              var qr = self._pendingMessageQueue.get('nx:' + uuid) || [];
              qr.push({ content: content, messageId: msgId, seq: msgSeq, resolve: resolve, reject: reject });
              self._pendingMessageQueue.set('nx:' + uuid, qr);
              console.warn('[JUMP] Sin confirmación del puente, en cola:', err && err.message);
            });
          return;
        }
        // v6.13.0: sin camino ahora pero con internet: al buzón (lo recoge al conectarse)
        var tryMailbox = function(onFail) {
          if (!self.net || !self.net.mailboxOk(uuid)) return false;
          self._sendViaNetMailbox(uuid, content, msgId, msgSeq)
            .then(function() { _vaultUpdateMessageStatus(uuid, msgId, 'sent'); resolve(); })
            .catch(function(err) { console.warn('[NET] Buzón no disponible: ' + (err && err.message)); onFail(); });
          return true;
        };
        if (!deviceId) {
          if (self.relay) self.relay.discover(uuid);
          if (tryMailbox(function() {
            var qm = self._pendingMessageQueue.get('nx:' + uuid) || [];
            qm.push({ content: content, messageId: msgId, seq: msgSeq, resolve: resolve, reject: reject });
            self._pendingMessageQueue.set('nx:' + uuid, qm);
          })) return;
          // v6.1.11: contacto aún no visto por radio (p.ej. compartido): en cola hasta encontrarlo
          var q0 = self._pendingMessageQueue.get('nx:' + uuid) || [];
          q0.push({ content: content, messageId: msgId, seq: msgSeq, resolve: resolve, reject: reject });
          self._pendingMessageQueue.set('nx:' + uuid, q0);
          console.log('[BLEInterface] sendChatMessage: contacto aún no visto, en cola hasta encontrarlo', uuid);
          self._markPeerLost(uuid);
          self._wantLink(uuid, { why: 'pendientes' });
          return;
        }

        var state = self._getDeviceState(deviceId);
        var isReady = state.state === BLE_STATES.READY_TO_CHAT || state.state === BLE_STATES.NOTIFICATIONS_READY;
        var isConnecting = state.state === BLE_STATES.CONNECTING || state.state === BLE_STATES.DISCOVERING_SERVICES;

        if (self._cameraBlePaused) {
          // 3197 (hallazgo del ayudante de la 3193, 17-11): mientras espera a que se cierre la cámara (≤ 8 s) cuenta como en vuelo; antes
          // el reenvío de pendientes lo mandaba en ese rato y al cerrarla salía otra vez
          var heldCam = self._holdOut(msgId);
          self._waitIfCameraPaused().then(function() {
            self.sendChatMessage(deviceUUID, content, msgId, msgSeq).then(resolve).catch(reject);
            heldCam();
          }).catch(function(err) { heldCam(); reject(err); });
          return;
        }

        function doSend() {
          var isLong = content.length > 180;
          if (isLong && self.ackSystem && typeof self.ackSystem.sendChunkedMessage === 'function') {
            self.ackSystem.sendChunkedMessage(deviceId, content, { to: uuid }, msgId, msgSeq)
              .then(function() { _vaultUpdateMessageStatus(uuid, msgId, 'sent'); resolve(); })
              .catch(function(err) { _vaultUpdateMessageStatus(uuid, msgId, _failStatus(err)); reject(err); });
            return;
          } else if (self.ackSystem && typeof self.ackSystem.sendWithRetry === 'function') {
            // v6.1.5: con confirmación y reintentos; antes un paquete perdido en el aire se perdía
            // para siempre aunque mostrara ✓ (el receptor descarta duplicados por id)
            self.ackSystem.sendWithRetry(deviceId, content, msgId, msgSeq, { to: uuid })
              .then(function() { _vaultUpdateMessageStatus(uuid, msgId, 'sent'); resolve(); })
              .catch(function(err) { _vaultUpdateMessageStatus(uuid, msgId, _failStatus(err)); reject(err); });
          } else {
            self._sendMessageNative(deviceId, content, msgId, msgSeq)
              .then(function() { _vaultUpdateMessageStatus(uuid, msgId, 'sent'); resolve(); })
              .catch(function(err) { _vaultUpdateMessageStatus(uuid, msgId, _esperaStatus(err)); reject(err); });
          }
        }

        function enqueueMsg() {
          var qKey = 'nx:' + uuid;
          var queue = self._pendingMessageQueue.get(qKey) || [];
          queue.push({ content: content, messageId: msgId, seq: msgSeq, resolve: resolve, reject: reject });
          self._pendingMessageQueue.set(qKey, queue);
        }

        if (isReady) { doSend(); self._armDeliverySafetyNet(uuid, content, msgId, msgSeq); return; }
        if (tryMailbox(enqueueMsg)) {
          if (self.relay) self.relay.discover(uuid);
          return;
        }
        enqueueMsg();
        self._markPeerLost(uuid);
        // v6.4.0: sin enlace directo: buscar camino por otros teléfonos NEXO (Jump bajo demanda)
        if (self.relay) self.relay.discover(uuid);
        // Fase 2 de Bluetooth, paso 3: aquí se forzaba la conexión Bluetooth (con sus excepciones: en pausa, lejos, destino net:/lan:).
        // Ahora el mensaje que espera es un DESEO con prisa: el nativo llama si el contacto está cerca, hace sitio si los enlaces
        // están llenos y respeta sus esperas (ble_link_view.js `_wantLink`).
        self._wantLink(uuid, { why: 'pendientes' });
      } catch (fatal) { reject(fatal); }
    });
  },

  // Fase 1 del contrato de los caminos (D.3 1a), MODO SOMBRA: con los hechos de hoy (adaptadores aproximados) calcula el camino que la
  // tabla TEXTO elegiría y lo anota junto al que se usó: «[RUTA-SOMBRA] … elegiría X / se hizo Y». No manda nada ni cambia el camino.
  // Solo mensajes nuevos de contacto (no acciones ocultas ni grupos: los grupos se deciden por miembro y pasan por aquí uno a uno).
  _rutaSombra(uuid, msgId, deviceId, viaJump) {
    try {
      if (!/^nx[0-9a-z]{8}$/.test(uuid)) return;
      if (this._quietOut && this._quietOut.has(msgId)) return;
      var net = this.net, lan = this.lan;
      if (!this._sombra) { this._sombra = new Sombra(function(l) { console.log(l); }); if (typeof window !== 'undefined') window.NEXO_rutaSombra = this._sombra; }
      var yo = hayNet(net), gw = !!(net && net.gwOnly && net.gwOnly());
      var hechos = {
        lan: !!(lan && lan.canReach && lan.canReach(uuid)),
        cerca: !!(typeof this.btNear === 'function' && this.btNear(uuid)),
        yoNet: yo && !gw, gw: gw,
        elNet: !!(net && net.canReach && (typeof this._netLlego === 'function' ? this._netLlego(uuid) : net.canReach(uuid))),
        buzon: !!(net && net.mailboxOk && net.mailboxOk(uuid)),
        jump: !!viaJump
      };
      this._sombra.anotar(msgId, 'TEXTO', hechos, { deviceId: deviceId, jump: !!viaJump, buzon: hechos.buzon, gwOnly: gw });
    } catch (e) {}
  },

  // Build 2836 (pedido del dueño: «enviar mensaje con ahorro de batería, como WhatsApp que siempre llega»): red de
  // seguridad de entrega. El mensaje sale primero por Bluetooth (rápido y local). Si a los ~10 s NO se confirmó
  // «entregado» —el otro puede estar dormido en ahorro de batería, con su app/servicio parados por el fabricante—, se
  // deja ADEMÁS una copia en el buzón de relés, que dispara el «toque» FCM de ALTA prioridad (atraviesa Doze/ahorro): el
  // otro despierta y recibe por internet, o por Bluetooth al revivir su servicio. Mismo msgId → el receptor deduplica
  // (nunca llega doble) y un solo acuse de entrega resuelve el estado. Es el modelo servidor+push de WhatsApp.
  // Defensivo: solo con internet + token del contacto (mailboxOk); nada para acciones ocultas; si ya se entregó, no hace nada.
  // Grande 14 E3: ya no es un setTimeout por mensaje: el paso `respaldo` del calendario (net_cal.calRespaldo) lo apunta y, a los 10 s sin
  // ✓✓, llama a `_respaldoSale` (el cuerpo de siempre). El texto queda solo en memoria (cond. 1: el estado guarda id/contacto/seq/hora).
  _armDeliverySafetyNet(nexoId, content, msgId, seq) {
    try {
      if (!this.net || !msgId || typeof this.net.calRespaldo !== 'function') return;
      var m = this._respTxt || (this._respTxt = new Map());
      var oc = !!(this._quietOut && this._quietOut.has(msgId)), lla = !!(this._callOut && this._callOut.has(msgId)); // ni unas ni otras usan el respaldo: su texto (con llaves de llamada) no se queda en memoria
      if (typeof content === 'string' && !oc && !lla) { m.set(msgId, content); if (m.size > 300) m.delete(m.keys().next().value); }
      this.net.calRespaldo(_normId(nexoId), msgId, seq, Date.now(), {
        oculto: oc, // acción oculta (react/edit/estado): no despertar al otro
        llamada: lla   // oferta de llamada: ya dispara su propio toque inmediato (calls.js, build 2837)
      });
    } catch (e) {}
  },
  // El cuerpo de la red de seguridad (sin cambio desde 3211): true = hecho o ya entregado; false = el buzón no pudo (el calendario reintenta)
  // F-119: antes de publicar se mira el chat guardado, también con el texto en memoria o esperando a Bluetooth: lo que ya no vale no sale
  _respaldoSale(nexoId, msgId, seq) {
    var self = this, nx = _normId(nexoId), leido;
    try { leido = Promise.resolve(_vaultLoadMessages(nx)); } catch (e) { leido = Promise.resolve(null); }
    return leido.catch(function() { return null; }).then(function(l) {
      var m = (l || []).filter(function(x) { return x && (x.msgId || x.messageId || x.id) === msgId; })[0] || null;
      if (!self._respaldoVale(nx, m, self._respTxt && self._respTxt.get(msgId))) { if (self._respTxt) self._respTxt.delete(msgId); return 'sin_sobre'; }
      return self._respaldoVa(nx, msgId, seq, m, !l || !!l._nxPend);
    });
  },
  // Borrado, vencido, temporal pasado o contacto bloqueado: no. m = null: aún no guardado (vale lo que diga la memoria)
  _respaldoVale(nx, m, txt) {
    if (isBlocked(nx) && !isGroupWire(typeof txt === 'string' ? txt : m && m.content)) return false;
    if (!m) return true;
    if (m.deleted || m._own !== true || vencido(m) || sinAcuseVencido(m)) return false;
    var d = null, ts = Number(m.timestamp) || 0; try { d = typeof window.NEXO_disappearOf === 'function' ? window.NEXO_disappearOf(nx) : null; } catch (e) {}
    return !(d && ts >= d.ts && Date.now() - ts >= d.ttl);
  },
  // Se borró para mí (chat_actions.js): fuera su texto y su apunte, y los de las copias de un grupo (id_XXXXXXXX)
  _respaldoOlvida(id) {
    var es = function(k) { return k === id || k.indexOf(id + '_') === 0; }, m = this._respTxt;
    if (m) Array.from(m.keys()).forEach(function(k) { if (es(k)) m.delete(k); });
    if (this.net && typeof this.net.calRespaldoOlvida === 'function') this.net.calRespaldoOlvida(es);
  },
  _respaldoVa(nx, msgId, seq, m, sinLeer) {
    var self = this, txt = this._respTxt && this._respTxt.get(msgId);
    try {
      if (self.ackSystem && self.ackSystem.isDone(msgId)) { if (self._respTxt) self._respTxt.delete(msgId); return Promise.resolve('sin_sobre'); } // ya entregado/leído (CAMBIOS (C): sin sobre)
      // 3088 (idea del dueño 14-11: «cada mensaje que se le manda a un teléfono dormido lleve su despertador hasta que haya
      // confirmación de que despertó»): sin ✓✓ a los ~10 s, el contacto entra al calendario de toques (30 s → 2 m → 8 m…) y
      // sigue ahí aunque parezca alcanzable, mientras lo suyo siga sin confirmar (_tickWakePending)
      if (typeof self._noteWakePending === 'function') self._noteWakePending(nx);
      // sin internet/token: vuelve al reintento (cond. 3) sin gastar el tope por hora (F-17 S2). Revisión 2: 'sin_red' solo si de verdad no
      // hay internet (espera corta, ≤ 60 s); con internet pero sin buzón de ese contacto, 'sin_token' (puede ser permanente: espera creciente)
      if (!self.net || !self.net.mailboxOk(nx)) return Promise.resolve(!self.net || (typeof self.net.online === 'function' && !hayNet(self.net)) ? 'sin_red' : 'sin_token'); // F-17b: sin net tampoco hay internet
      console.log('[NET] red de seguridad de entrega: ' + msgId + ' sin confirmar por Bluetooth → buzón + toque FCM');
      // 3211 (diagnóstico del HONOR 17-11 16:05): si el mismo mensaje aún espera su confirmación por Bluetooth, el envío por el buzón
      // se quedaba esperando con él (ble_ack._sendWithRetryRaw) y NO salía nada; al agotarse los reintentos, ✗. Ahora sale YA por
      // internet el mismo sobre ya cifrado (mismo id: el otro lo cuenta una vez); su confirmación resuelve la espera de Bluetooth
      var ack = self.ackSystem, pend = ack && ack.pendingAcks && ack.pendingAcks.get(msgId);
      if (pend && !pend.raw && typeof pend.content === 'string' && !/^net:/i.test(String(pend.deviceId || ''))) {
        return Promise.resolve(self._sendMessageNative(_netId(nx), pend.content, msgId, seq, pend.dst)).then(function() {
          self._netSafeOut = self._netSafeOut || new Set();
          self._netSafeOut.add(msgId);
          if (self._netSafeOut.size > 300) self._netSafeOut.delete(self._netSafeOut.values().next().value);
          return true;
        }, function(e) { console.warn('[NET] red de seguridad: ' + msgId + ' no salió por el buzón (' + (e && e.message) + ')'); return false; }); // i18n-ok: registro
      }
      // tras un reinicio no queda el texto en memoria: el de la cola de salida persistida (vault) por su msgId, al BUZÓN (cond. 1; CAMBIOS
      // (1) a2cf74b: no `_resendPendingMessages`, que lo mandaría por el mismo Bluetooth que no confirmó). Ya no pendiente = nada que hacer
      if (typeof txt !== 'string') {
        // F-119: del chat del almacén. ANTES pedía una lista de «pendientes» que main.js no expone (siempre «no se pudo») y que además deja
        // fuera lo que sigue «enviando», que es como queda un texto que Bluetooth no confirma
        if (!m) return Promise.resolve(!sinLeer); // no se pudo leer del disco: se reintenta, no se da por hecho
        // lo reenviable, y lo que solo tiene el ✓ de un camino local (lo oculto con ✓ lo lleva la sincronía)
        if (!(_isResendable(m, nx) || (m.status === 'sent' && !m.attMissing && !m.hidden))) return Promise.resolve(true);
        return Promise.resolve().then(function() {
          var q = m.seq !== undefined ? m.seq : seq;
          var bien = function() { return true; }, mal = function() { return false; };
          // CAMBIOS 2280284: un ADJUNTO se guarda como «[adjunto]» con el dato aparte: se arma su sobre como lo hace el reenvío de
          // pendientes (ble_messages.js), nunca «[adjunto]» con su msgId (el otro lo daría por recibido y el adjunto se perdería)
          if (!(m.attachmentType || m.attachmentRef)) return typeof m.content === 'string' ? self._sendViaNetMailbox(nx, m.content, msgId, q).then(bien, mal) : false;
          var hyd = typeof window.vaultHydrateAttachments === 'function' ? window.vaultHydrateAttachments([m]) : null;
          if (!hyd) return false;
          return Promise.resolve(hyd).then(function(l2) {
            var h = (l2 && l2[0]) || {}, at = h.attachmentType, pl = h.attachmentPayload, me = h.attachmentMeta || {};
            // cond. 1 de 4eb2f59: un archivo GRANDE (de Wi-Fi) manda su TARJETA por el buzón (como send.js / ble_messages.js): el otro sabe
            // que viene y lo pide por el camino de los grandes; antes no salía nada y la tarjeta no llegaba
            if (at && me.big) return self._sendViaNetMailbox(nx, JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: me }), msgId, q).then(bien, mal);
            if (!at || !pl) return false; // sin el dato: lo lleva su propio camino
            if (/^(image|video|file|audio)$/.test(at) && typeof self._fileToBlobMailbox === 'function') {
              var pb = self._fileToBlobMailbox(nx, msgId, pl, Object.assign({ type: at }, me, { to: nx }), true);
              if (pb) return Promise.resolve(pb).then(bien, mal);
              // cond. 2 de 4eb2f59: el buzón de archivos no aplica (p. ej. Bluetooth «listo» que no confirmó, ble_blobs.js): va como sobre
              // por el buzón de siempre, no se queda sin salir
            }
            return self._sendViaNetMailbox(nx, JSON.stringify({ type: 'attachment', attachmentType: at, payload: pl, meta: me }), msgId, q).then(bien, mal);
          }, mal);
        }, function() { return false; });
      }
      return self._sendViaNetMailbox(nx, txt, msgId, seq).then(function() { return true; }, function() { return false; });
    } catch (e) { return Promise.resolve(false); }
  },
  // ---- Grande 14 E4a (14_un_decisor.md §5 «Diseño E4a»; APROBADO revisora b57b787 cond. 1–4, CONFIRMADO validador 91782cf cond. 5–6) ----
  // Causa raíz: el respaldo de E3 solo se apuntaba en el camino de TEXTO; un ARCHIVO por un flujo Bluetooth (ackSystem.outgoingStreams)
  // sin ACK no lo pasaba nadie a otro camino y quedaba «A MEDIAS» hasta que volvía el enlace (diag. 11-12 17:23 y 14-12 01:10). Ahora el
  // arranque del flujo lo apunta en el MISMO paso `respaldo` del calendario (tipo ARCHIVO), cada ACK lo avanza y al vencer decide elegir().
  // Solo un flujo de archivo DIRECTO por Bluetooth (una MAC) y nuestro: no reenvíos de puente (fwd), copias para otro (dst) ni Fénix.
  _respaldoFlujoNx(st) {
    var m = (st && st.meta) || {};
    if (!st || st.type !== 'file' || m.fwd || m.dst || _isFenixTx(m) || !/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(String(st.deviceId || ''))) return '';
    var nx = ''; try { nx = _normId(typeof st._peerNexoId === 'function' ? st._peerNexoId() : m.to); } catch (e) {}
    return /^nx[0-9a-z]{8}$/.test(nx) ? nx : '';
  },
  _respaldoFlujo(st) {
    try {
      var nx = this._respaldoFlujoNx(st), net = this.net;
      if (!nx || !net || typeof net.calRespaldo !== 'function') return false;
      var conf = typeof st.ackedChars === 'function' ? st.ackedChars() : 0;
      return !!net.calRespaldo(nx, st.msgId, st.meta && st.meta.seq, Date.now(), { tipo: 'ARCHIVO', total: String(st.content || '').length, conf: conf });
    } catch (e) { return false; }
  },
  // Cada ACK del flujo: lo confirmado de corrido. `altMs` = lo que tardaría el resto por internet al ritmo medido (cond. 6); sin medida, nada
  _respaldoFlujoAvance(st, fin) {
    try {
      var nx = this._respaldoFlujoNx(st), net = this.net;
      if (!nx || !net || typeof net.calRespaldoAvance !== 'function') return false;
      var total = String(st.content || '').length, conf = fin ? total : typeof st.ackedChars === 'function' ? st.ackedChars() : 0, alt;
      // menor de 48fafd5: el otro camino estimado aunque no haya medida: Wi-Fi local listo = lo de LAN_ALT_RATE; internet = su velocidad
      // medida o, sin medida, UPGRADE_NET_RATE (el mismo umbral con que 3080 sube un Bluetooth lento a internet)
      var rate = 0;
      try { if (this.lan && typeof this.lan.canReach === 'function' && this.lan.canReach(nx)) rate = LAN_ALT_RATE; } catch (e) {}
      if (!rate) { var k = 0; try { k = typeof window !== 'undefined' && typeof window.NEXO_recentSpeed === 'function' ? window.NEXO_recentSpeed('internet', 'out') : 0; } catch (e) {} rate = k > 0 ? k * 1024 : UPGRADE_NET_RATE; } // car./s
      alt = (total - conf) * 1000 / rate;
      return !!net.calRespaldoAvance(nx, st.msgId, conf, total, Date.now(), alt);
    } catch (e) { return false; }
  },
  // Vencido sin ✓✓: true = hecho (movido, ya entregado o el flujo ya no está); false = no hay otro camino ahora (el calendario lo re-arma
  // con espera creciente, cond. 3). Cond. 1: decide elegir() SIN el Bluetooth atascado (Wi-Fi local antes que internet; internet solo si
  // lleva ESTE archivo: tope del relé y troceo, _netArchivo). Cond. 2/5: el flujo no se pierde ni se duplica: SIGUE por el camino elegido
  // desde lo que el otro ya confirmó (_restartStream, M1b), un solo flujo por msgId; si ese camino tampoco llega, la reanudación de
  // siempre lo devuelve al mejor que haya (el Bluetooth incluido) cuando vuelva.
  _respaldoArchivo(nexoId, msgId) {
    var ack = this.ackSystem, nx = _normId(nexoId);
    try {
      // CAMBIOS (C) 843c17b: 'sin_sobre' = bien sin usar el buzón: el calendario devuelve el hueco del cupo de textos del contacto
      if (!ack || (typeof ack.isDone === 'function' && ack.isDone(msgId))) return Promise.resolve('sin_sobre');
      var st = ack.outgoingStreams && ack.outgoingStreams.get(msgId);
      if (!st || st.aborted || !this._respaldoFlujoNx(st)) return Promise.resolve('sin_sobre'); // terminó o ya va por otro camino
      if (typeof this._rutaElegir !== 'function' || typeof ack._restartStream !== 'function') return Promise.resolve(false);
      var len = String(st.content || '').length, now = Date.now(), sano = now - (st.lastAckAt || st.startTime || 0) < FLUJO_SANO_MS;
      // menor de 48fafd5: un flujo que sigue confirmando no se mueve si le queda poco (como 3080) ni empieza de cero sin M1b
      if (sano && (len - (typeof st.ackedChars === 'function' ? st.ackedChars() : 0) < UPGRADE_MIN_LEFT || !(typeof ack._peerResumes === 'function' && ack._peerResumes(st)))) return Promise.resolve(false);
      var netA = _netArchivo(this.net, nx, { len: len, tope: NET_MAX_B64_BYTES }), bz = false; // menor: con el tope de los hermanos
      // CAMBIOS (B) 843c17b: el carril buzón lleva el archivo por el BUZÓN DE ARCHIVOS (sus propios topes), no a trozos por los relés
      try { bz = !!(this.net && typeof this.net.mailboxOk === 'function' && this.net.mailboxOk(nx) && typeof this.net.mailboxFilesOk === 'function' && this.net.mailboxFilesOk(nx, len)); } catch (e) {}
      var ru = this._rutaElegir(nx, null, { sin: 'ble', netArchivo: netA, buzon: bz });
      var id = ru && ru.id;
      // CAMBIOS (B) 843c17b (antes 48fafd5 hacía _restartStream a net:nx: con él fuera de línea un flujo por internet sube UNA ventana
      // —12 × 16 000 = 192 KB, chat_stream.js:123-126/643-657— y el resto espera a coincidir en línea ≤ 2 h; no era store-and-forward).
      // Él fuera de línea y yo con internet → carril «buzon» de elegir(): el archivo ENTERO va al buzón de archivos (como ble_send.js:603:
      // se cifra una vez, se sube en trozos sin esperar a nadie y él lo baja al volver) y se suelta el flujo Bluetooth (un solo envío por
      // msgId). `sinBle`: elegir() ya lo dejó fuera por no confirmar, aunque su enlace siga «listo». Sin buzón de archivos → false (re-arma).
      // CAMBIOS 1490b45 (1): solo un adjunto de verdad (image|video|file|audio, sin `big`), como ble_send.js:602; otro tipo (avbig, stmedia…)
      // llegaría al otro como burbuja de chat → sigue por el Bluetooth
      var tm = st.meta || {}, adj = /^(image|video|file|audio)$/.test(String(tm.type || '')) && !tm.big;
      if (!id && ru && ru.e && ru.e.carril === 'buzon' && bz && adj) {
        // El flujo Bluetooth lleva el archivo ya cifrado para ese camino (contenido y nombre): al buzón de archivos va el ORIGINAL guardado
        var self = this, org = Promise.resolve({ pl: st.content, me: st.meta });
        if (e2eAnyEncrypted(String(st.content || ''))) org = Promise.resolve(_vaultLoadMessages(nx)).then(function(l) { // el mensaje sigue «enviando» (no es de los «pendientes»)
          var m = (l || []).filter(function(x) { return x && (x.msgId || x.messageId || x.id) === msgId && x._own === true && !x.deleted && x.status !== 'delivered' && x.status !== 'read'; })[0];
          return m && typeof window.vaultHydrateAttachments === 'function' ? window.vaultHydrateAttachments([m]) : [];
        }).then(function(l) { var h = (l || [])[0]; return h && h.attachmentPayload ? { pl: h.attachmentPayload, me: Object.assign({ type: h.attachmentType }, h.attachmentMeta || {}) } : null; });
        return org.then(function(o) {
          if (!o || st.aborted || ack.outgoingStreams.get(msgId) !== st) return false; // no está guardado, o el flujo terminó o cambió mientras se leía
          var pb = typeof self._fileToBlobMailbox === 'function' ? self._fileToBlobMailbox(nx, msgId, String(o.pl || ''), Object.assign({}, o.me || {}, { to: nx }), false, true) : null;
          if (!pb) { console.log('[RUTA] ' + msgId + ' para ' + nx + ': el Bluetooth no confirma el archivo, él no está en línea y el buzón de archivos no lo admite: sigue por el Bluetooth'); return false; } // i18n-ok: registro
          console.log('[RUTA] ' + msgId + ' para ' + nx + ': el Bluetooth no confirma el archivo y él no está en línea: va entero al buzón de archivos'); // i18n-ok: registro
          var res = st.resolve, rej = st.reject; st.resolve = null; st.reject = null;
          try { st.abort(); } catch (e) {}
          if (ack.outgoingStreams.get(msgId) === st) ack.outgoingStreams.delete(msgId);
          // CAMBIOS 1490b45 (2): si el buzón rechaza, la promesa del envío no queda colgada: PEER_ABSENT (queda pendiente, como ble_ack.js:357)
          return Promise.resolve(pb).then(function() { if (res) res(); return true; }, function(e) {
            if (rej) rej(Object.assign(new Error('Contacto no disponible: queda pendiente (' + ((e && e.message) || 'buzón') + ')'), { code: 'PEER_ABSENT' })); // i18n-ok: registro
            return false;
          });
        }, function() { return false; });
      }
      if (!id || !/^(lan|net):/i.test(String(id))) { console.log('[RUTA] ' + msgId + ' para ' + nx + ': el Bluetooth no confirma el archivo y no hay otro camino ahora: sigue por él'); return Promise.resolve(false); } // i18n-ok: registro
      console.log('[RUTA] ' + msgId + ' para ' + nx + ': el Bluetooth no confirma el archivo (' + (typeof st.pctDone === 'function' ? st.pctDone() + ' %' : 'a medias') + '): sigue por ' + (/^lan:/i.test(id) ? 'el Wi-Fi local' : 'internet') + ' desde lo confirmado'); // i18n-ok: registro
      ack._restartStream(st, msgId, id);
      return Promise.resolve('sin_sobre'); // siguió en vivo por otro camino: no usó el buzón
    } catch (e) { return Promise.resolve(false); }
  },
};
