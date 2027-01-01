import { corta } from './corta.js'; // F-167
import { modoAviso } from './wifi_aviso.js'; // F-140
import * as etapas from '../core/ruta/etapas_archivo.js'; // M1 (paquete multimedia): causa cuando Wi-Fi Direct falla
import { _LOCALES, _nxOf, _notaCamb, _causaSubida, _netArchivo, _grandeSinTor, _grandeEsperaMarca, _grandeEsperaClear, _torDirecto, _torEsperaMs, _umbralGrandeNet, _isLanDevice, _isNetDevice, _normMac, _normId, BLE_FILE_MAX_CHARS, NET_TOR_PREFER_BYTES, BLE_HD_MAX_CHARS, PTR_ONE_MAX, _isBulkFileData, _bigxMinChars, ACK_EVERY } from './ble_ack_shared.js'; import { sinBajar } from './leidos_repite.js';
import { NET_MAX_B64_BYTES } from '../core/ruta/topes.js'; // de core: el transporte no carga la interfaz (rojo rev/8efe390)
import { segundaDisco } from './segunda_disco.js'; import { loadBlobOut, pointerReusable, saveBlobOut, stageBlob, stageFromPtr, stageAbsorb, stageForget, stageDetrasPara, _b64ToBytes as _blobB64ToBytes } from '../net/blob_mailbox.js';
import { e2eAnyEncrypted, e2eSealText, e2eSealB64 } from '../vault/e2e_proto.js';
import { ChatStream } from './chat_stream.js'; import { nfPone } from './sello_nombre.js'; import { archivoMudo, sinSalida } from './bloqueo.js';
import { XS_ANTES, opCampos, opDeChat, opDesde, opRecorta, opSabe } from './adj_opciones.js';
// Métodos de BleAckSystem: ENVÍO de archivos: Wi-Fi Direct, buzón de archivos en relés, cola de archivos por Bluetooth.
// Reestructuración 15-11: movidos TAL CUAL desde ble_ack.js; ble_ack.js los une a la clase (como métodos normales).
function _isFenixMeta(m) { return !!(m && m.type === 'fenix'); }
// S-15 (diag. 3588/3592): todo aviso de progreso de salida de un segmento Fénix va marcado kind:'fenix' (el cuadre del diagnóstico
// solo aparta los marcados; sin marca salían como archivos del usuario «sin chat conocido (1 %)»).
function _fxK(meta) { return _isFenixMeta(meta) ? { kind: 'fenix' } : null; }
function _progExtra(meta, cam) { return _isFenixMeta(meta) ? { kind: 'fenix', cam: cam } : { cam: cam }; }
var RESUME_OUT_TTL_MS = 30 * 60000, RESUME_OUT_MAX = 8, RESUME_OUT_MAX_CHARS = 20000000; // tope por cantidad Y por letras totales guardadas (los más viejos caen primero): memoria acotada // 13-12 (G6): el último intento cortado se recuerda para seguir desde el trozo (uno: hasta ~17 M letras en memoria)
// 13-12 (archivos grandes por relés): por qué espera ESTE archivo (lo lee la fila, envio_estado.js waitText): fileId → motivo, o null = ya no
function _notaEspera(fileId, motivo) {
  try {
    if (typeof window === 'undefined' || !window || !fileId) return;
    var m = window.NEXO_esperaPor || (window.NEXO_esperaPor = new Map());
    if (motivo) m.set(String(fileId), { motivo: motivo, at: Date.now() }); else m.delete(String(fileId));
  } catch (e) {}
}
export const ackFiles = {
  // v3.13.0: el otro teléfono entiende trozos binarios (lo dice con 'bf' en sus acks y pings)
  markBin(deviceId, off) {
    if (!deviceId || _isLanDevice(deviceId) || _isNetDevice(deviceId)) return;
    if (!this._binPeers) this._binPeers = new Set();
    var nx = this._resolveNexoId(deviceId), keys = [_normMac(deviceId)];
    if (nx) keys.push(_normId(nx));
    var set = this._binPeers;
    keys.forEach(function(k) { if (off) set.delete(k); else set.add(k); });
  },
  peerBin(deviceId) {
    if (!this._binPeers || !deviceId || _isLanDevice(deviceId) || _isNetDevice(deviceId)) return false;
    if (this._binPeers.has(_normMac(deviceId))) return true;
    var nx = this._resolveNexoId(deviceId);
    return !!(nx && this._binPeers.has(_normId(nx)));
  },
  // Un adjunto cifrado para su destinatario: [contenido, datos de su cabecera] (lo usan el envío y la bandeja de salida, F-70)
  _sealFile(deviceId, fileId, base64Data, meta) {
    var self = this;
    // También el nombre y la miniatura del vídeo, que van en la cabecera
    var m = meta || {}, xm = null; // xm: seguridad 07-12, metadatos que van sellados (abajo)
    return self._ensurePeerKey(deviceId, m.dst, m.to).then(function(t) {
      // Decisión del dueño 23-11 (4A, auditoría T-T1): el COMENTARIO y «ver una vez» también van sellados (antes viajaban en claro en
      // la cabecera: un puente los leía, o quitaba «ver una vez» para que la foto se quedara)
      // 27-11 (dueño): la cita de un adjunto que responde a un mensaje (rp) también va sellada: lleva el resumen del mensaje citado
      var rpX = (m.rp && typeof m.rp.id === 'string') ? { id: m.rp.id.substring(0, 120), a: corta(m.rp.a, 40), s: corta(m.rp.s, 200), k: String(m.rp.k || '').substring(0, 20) } : null;
      // Seguridad 07-12 (hueco 4): por Jump (m.dst) a quien lo entiende, el tipo, las medidas, las páginas… también van sellados
      // (el puente solo necesita a quién va y el tamaño); a una build anterior, en claro como antes
      xm = null;
      if (m.dst && self.ble && typeof self.ble._metaSealOk === 'function' && self.ble._metaSealOk(_nxOf(m.dst))) {
        xm = opCampos(m);
        if (!Object.keys(xm).length) xm = null;
      }
      // Un adjunto del chat lleva SIEMPRE su sello, con todas sus opciones y desde cuándo lo hace este teléfono (adj_opciones.js)
      var chat = opDeChat(m.type), cp0 = typeof m.caption === 'string' ? corta(m.caption, 1000) : '', d0 = chat ? opDesde() : 0;
      var xtra = (chat || m.caption || m.once || rpX || xm) ? function(cp) {
        return e2eSealText(t, JSON.stringify(Object.assign({ cp: cp, o1: m.once ? 1 : 0 }, rpX ? { rp: rpX } : {}, xm ? { xm: xm } : chat ? { xm: opCampos(m) } : {}, chat ? { ty: m.type || 'file', sz: m.size } : {}, d0 ? { d: d0 } : {})), self._outAd(t, fileId + '#x'));
      } : null;
      return Promise.all([
        e2eSealB64(t, base64Data, self._outAd(t, fileId)),
        (m.thumb && !e2eAnyEncrypted(m.thumb)) ? e2eSealB64(t, m.thumb, self._outAd(t, fileId + '#t')) : m.thumb,
        (m.name && !e2eAnyEncrypted(m.name)) ? e2eSealText(t, m.name, self._outAd(t, fileId + '#n')) : m.name,
        // una versión anterior (el otro o un puente) tira un sello de más de XS_ANTES letras: antes que perderlo entero, se acorta el comentario
        xtra ? xtra(cp0).then(function(x) { return x.length >= XS_ANTES && cp0 && (m.dst || !opSabe(t.nx, t.key)) ? xtra(opRecorta(cp0, x.length)) : x; }) : null
      ]);
    }).then(function(r) {
      var em = Object.assign({}, m);
      if (r[1]) em.thumb = r[1];
      if (r[2]) em.name = r[2];
      if (r[3]) em.xs = r[3]; // 4A: la cabecera lleva xs y no el comentario ni «ver una vez» en claro
      if (r[3] && xm) Object.keys(xm).forEach(function(k) { delete em[k]; }); // seguridad 07-12: ni el tipo ni las medidas
      delete em.rp; // la cita solo viaja sellada (en xs)
      _LOCALES.forEach(function(k) { delete em[k]; }); // referencias de ESTE teléfono: no viajan en la cabecera
      return [r[0], em];
    });
  },
  // Datos de cabecera de un archivo (los mismos por Bluetooth y por Wi-Fi Direct)
  _fileMeta(meta, size) {
    var senderId = (this.ble && this.ble.localNexoId) || ((this.ble && this.ble.localDeviceUUID) ? this.ble.localDeviceUUID : 'unknown');
    var fromName = (this.ble && this.ble.localDeviceName) || 'NEXO';
    var seq = (this.ble && typeof this.ble.getNextSeq === 'function') ? this.ble.getNextSeq() : 0;
    // v3.11.0: por Jump con remitente sellado, el nombre y el NEXO ID van en el sobre (meta.sealedFrom)
    if (meta && meta.sealedFrom) { fromName = ''; senderId = meta.sealedFrom; }
    return Object.assign({}, meta || {}, {
      f: fromName,
      fr: senderId,
      senderNexoId: senderId,
      ts: Date.now(),
      seq: seq,
      file: true,
      type: (meta && meta.type) ? meta.type : 'file',
      size: (meta && meta.size) ? meta.size : size
    });
  },
  // v3.6.0: Wi-Fi Direct primero si se puede (mucho más rápido); si falla, Bluetooth
  // F14 c3: borra la marca de la espera grande y su temporizador de ese contacto (Tor directo, «Usar Tor siempre» o envío entregado).
  _grandeLimpiar(cid) {
    _grandeEsperaClear(cid);
    if (this._gEspTimer && this._gEspTimer[cid]) { clearTimeout(this._gEspTimer[cid]); delete this._gEspTimer[cid]; }
  },
  _sendFileBest(deviceId, fileId, data, meta) {
    var self = this, wd = self.ble && self.ble.wifiDirect;
    // F-6: ya va (o espera turno) por el canal rápido: es ese mismo envío. Si espera y ahora hay Wi-Fi, sale por él (nunca los dos a la vez)
    var pL2 = self._l2Pending && self._l2Pending.get(fileId);
    if (pL2 && pL2.nx === _normId(self._resolveNexoId(deviceId))) { if (_isLanDevice(deviceId)) self.ble.l2Fast.mover(fileId, deviceId); return pL2; }
    // #dueño 07-11 (REGLA ÚNICA de caminos, en el ÚNICO embudo por el que pasan TODOS los envíos de archivo): un archivo
    // PESADO (> tope de Bluetooth) nunca se arrastra por Bluetooth si hay algo mejor. Aunque el que llama ya haya resuelto
    // un enlace Bluetooth sin pedir «preferir internet» (p. ej. el reintento de pendientes, _resendPendingMessages, que
    // resolvía Bluetooth sin preferNet), aquí se RE-RESUELVE con preferNet para un archivo grande en un envío DIRECTO (no
    // Jump/puente): si el contacto tiene Wi-Fi de la misma red o internet, se va por ahí; si no, el propio flujo de abajo
    // prueba Wi-Fi Direct antes que Bluetooth crudo. Así NINGÚN camino puede saltarse la regla (antes cada uno decidía suelto).
    if (data && data.length > BLE_FILE_MAX_CHARS && !_isNetDevice(deviceId) && !_isLanDevice(deviceId) &&
        !(meta && (meta.dst || meta.fwd)) && self.ble && typeof self.ble._resolveDeviceIdForNexoId === 'function') {
      try {
        var cidHeavy = (meta && meta.to) || self._resolveNexoId(deviceId);
        if (cidHeavy) {
          var better = self.ble._resolveDeviceIdForNexoId(cidHeavy, true);
          if (better && (_isNetDevice(better) || _isLanDevice(better))) {
            console.log('[BleAckSystem] archivo grande re-ruteado de Bluetooth a ' + (_isLanDevice(better) ? 'Wi-Fi' : 'internet') + ' (regla única de caminos) fileId=' + fileId);
            deviceId = better;
          }
        }
      } catch (e) {}
    }
    // v3.10.0: misma red Wi-Fi: por ahí directamente (rápido, sin montar grupo; también el vídeo original)
    if (_isNetDevice(deviceId)) {
      // Ronda 2780 (pedido del dueño): fotos y archivos medianos SIEMPRE por internet: por Tor directo/Wi-Fi si está en
      // línea (filesOk), o al buzón de los relés si no (mailboxOk), bajo el tope. Si ni eso, queda pendiente y se reintenta.
      var net = self.ble && self.ble.net, cid = self._resolveNexoId(deviceId);
      // #dueño 06-11: un archivo GRANDE por internet (> ~12 MB) prefiere Tor DIRECTO (los relés no aguantan 25 MB). Se
      // marca al contacto y se arranca Tor a demanda (no hace nada si el usuario apagó Tor). Lo chico/mediano sigue por
      // relés (rápido). Con el latido (2930/2931) manteniendo despiertos a los dos, se forma el Tor directo y el archivo va por ahí.
      var torBig = (typeof window !== 'undefined' && Number(window.NEXO_NET_TOR_PREFER_BYTES)) || NET_TOR_PREFER_BYTES;
      if (net && typeof net.preferTorFor === 'function' && cid && data && data.length > torBig) net.preferTorFor(cid);
      // 2970 (diagnóstico del dueño S24 09-11): acá `data` YA viene SELLADO de extremo a extremo (sendFile sella antes de
      // elegir camino), así que el buzón de archivos (Fase B) NO se decide aquí: se decide ANTES de sellar, en el embudo
      // bleInterface.sendFile y en el reenvío de pendientes (ble_messages.js). El enganche que estaba acá mandaba al buzón
      // de archivos contenido sellado y hasta segmentos de Fénix (reanudaciones) → «atob … not correctly encoded».
      // Y un flujo por relés a un contacto AUSENTE no sirve de nada (la ventana espera confirmaciones EN VIVO: se quedaba
      // «Ventana sin ACK con el enlace caído» con el archivo entero en memoria): por internet solo si el contacto está EN
      // LÍNEA (canReach); si no, queda ⏳ pendiente y lo reanuda _netUp/_netOnline (los ≤ 5 MB ya fueron al buzón de archivos).
      // 13-12 (archivos grandes por relés, diag. 3323; diseño APROBADO 10:43): GRANDE para los relés (umbral de grandes_reles.js) y sin Tor
      // directo: NO a trozos por los relés (2230 sobres de 16 KB con los relés limitando: 0 % y «sin_avance»). Con el Wi-Fi local con él,
      // sale por ahí en el acto; si no, queda ⏳ con su motivo en la fila (nunca «!») y sale al formarse el Tor directo (net_tor avisa) o
      // al aparecer el Wi-Fi (_lanUp), con el mismo id: lo que el otro ya tenga no se vuelve a mandar (reanudación por trozos).
      if (cid && ((net && net.state && net.state.tor === true) || _torDirecto(net, cid))) { // F14: con Tor directo o «Usar Tor siempre» no hay espera que contar: se borra la marca y su temporizador
        self._grandeLimpiar(cid);
      }
      if (data && cid && !(meta && (meta.dst || meta.fwd)) && _grandeSinTor(net, cid, data.length)) {
        var lanG = self.ble && self.ble.lan;
        if (lanG && typeof lanG.canReach === 'function' && lanG.canReach(cid)) {
          console.log('[BleAckSystem] archivo grande ' + fileId + ': sin Tor directo con ' + cid + ', sale por el Wi-Fi local (no a trozos por los relés)'); // i18n-ok: registro
          _notaEspera(fileId, null);
          return self._sendFileJS('lan:' + cid, fileId, data, meta);
        }
        var torOff = !!(net && net.state && net.state.tor === false);
        if (!(net && net.state && net.state.tor === true) && !(self._gEspTimer && self._gEspTimer[cid])) { // F14: a los TOR_ESPERA_GRANDE_MS sin Tor directo, reintenta: ya sale por internet normal
          _grandeEsperaMarca(cid); self._gEspTimer = self._gEspTimer || {};
          self._gEspTimer[cid] = setTimeout(function() { delete self._gEspTimer[cid]; try { var bb = self.ble; if (bb && typeof bb._avisar === 'function') bb._avisar(cid, 'grande_espera_fin'); else if (bb && typeof bb._resendPendingMessages === 'function') bb._resendPendingMessages(); } catch (e) {} }, _torEsperaMs() + 1000);
        }
        _notaEspera(fileId, torOff ? 'grande_sin_tor_apagado' : 'grande_sin_tor');
        console.log('[BleAckSystem] archivo grande ' + fileId + ' (' + Math.round(data.length * 3 / 4 / 1048576) + ' MB, ' + data.length + ' letras; umbral ' + _umbralGrandeNet(net) + ') a ' + cid + ': espera Tor directo o el Wi-Fi local (los relés no lo llevan a trozos)' + (torOff ? '; Tor apagado en Ajustes' : '')); // i18n-ok: registro
        var eg = new Error('Archivo grande: espera Tor directo o el Wi-Fi local; queda pendiente'); eg.code = 'PEER_ABSENT'; eg.espera = 'grande'; // i18n-ok: registro. PEER_ABSENT = queda pendiente (⏳) para TODOS los que llaman (send.js, ble_ack.js), nunca «!»
        return Promise.reject(eg);
      }
      var netOk = net && typeof net.canReach === 'function' && (typeof self.ble._netLlego === 'function' ? self.ble._netLlego(cid) : net.canReach(cid)) && _netArchivo(net, cid, { len: data ? data.length : undefined, tope: NET_MAX_B64_BYTES, soloEnLinea: !data }); // 07-12 (C1): lo decide elegir.js
      if (!netOk) {
        var en = new Error('Contacto no disponible: queda pendiente'); en.code = 'PEER_ABSENT';
        return Promise.reject(en);
      }
      return self._sendFileJS(deviceId, fileId, data, meta);
    }
    if (_isLanDevice(deviceId)) return self._sendFileJS(deviceId, fileId, data, meta);
    try { if (data && wd && !(meta && meta.dst) && typeof wd.noteChoice === 'function') wd.noteChoice(deviceId, data.length); } catch (e) {} // 3258: por qué sí/no Wi-Fi Direct (contador del día)
    // 3261 (diseño del dueño 20-11): este intento por Wi-Fi Direct viene del PLAN POR TIEMPO (el contacto está en línea por internet y
    // cerca por Bluetooth: ble_blobs.sendFile). Si Wi-Fi Direct no sale, el archivo NO se arrastra por Bluetooth: vuelve a internet.
    var planned = !!(self._wdPlan && self._wdPlan.has(fileId));
    if (planned) self._wdPlan.delete(fileId);
    var planFail = function(why) { var ep = new Error('Wi-Fi Direct no salió (' + why + ')'); ep.code = 'WD_PLAN_FAILED'; return ep; };
    // B.2.10 (caminos nuevos, 07-12): Wi-Fi Aware, si los dos lo tienen y elegir() lo pone primero, antes que Wi-Fi Direct y el Bluetooth.
    // Si no sale, el archivo vuelve a este mismo embudo (con el plan de internet tal cual) y sigue por Wi-Fi Direct, el canal rápido o trozos.
    if (data && !(meta && meta.dst)) {
      var pAw = self._sendFileNuevo(deviceId, fileId, data, meta, ['aware'], function() { if (planned) (self._wdPlan || (self._wdPlan = new Set())).add(fileId); return self._sendFileBest(deviceId, fileId, data, meta); });
      if (pAw) return pAw;
    }
    if (planned && (!data || !wd || !wd.eligible(deviceId, data.length, modoAviso(fileId, meta)))) return Promise.reject(planFail('no disponible'));
    if (!data || !wd || (meta && meta.dst) || !wd.eligible(deviceId, data.length, modoAviso(fileId, meta))) {
      // Vídeo original pensado para Wi-Fi Direct que ya no puede ir por ahí: la app lo manda como previa + HD
      if (meta && meta.wdOnly) { var e0 = new Error('Wi-Fi Direct no disponible'); e0.code = 'WD_FAILED'; return Promise.reject(e0); }
      return self._sendFileL2OrJS(deviceId, fileId, data, meta);
    }
    var running = self.outgoingStreams.get(fileId);
    if (running && !running.aborted && running._promise) return running._promise;
    // 3289 (dueño 23-11): el canal rápido del Bluetooth va ANTES que Wi-Fi Direct solo si las medidas de hoy en este teléfono dicen
    // que es más rápido (l2_fast.fasterThanWd). Si no sale, sigue por aquí mismo: Wi-Fi Direct y, si tampoco, trozos.
    var l2f = self.ble && self.ble.l2Fast;
    if (!planned && l2f && !(self._l2Tried && self._l2Tried.has(fileId)) && l2f.eligible(deviceId, data.length) && l2f.fasterThanWd(deviceId)) return self._sendFileL2OrJS(deviceId, fileId, data, meta, true);
    self._dispatchFileProgress(fileId, 0, 1, 'sending', 1, _progExtra(meta, 'WD'));
    return wd.send(deviceId, fileId, data, self._fileMeta(meta, data.length)).then(function() {
      self._dispatchStatus(fileId, 'delivered');
      self._dispatchFileProgress(fileId, 1, 1, 'delivered', 100, _fxK(meta));
    }, function(err) {
      if (planned) throw planFail((err && err.message) || 'error'); // 3261: de vuelta a internet (lo decide ble_blobs.sendFile)
      // v3.7.1: falló Wi-Fi Direct. Si no cabe por Bluetooth (o es el vídeo original, que la app manda por
      // otro camino) → WD_FAILED: quien llama decide (vídeo: previa + HD por Bluetooth; archivo: fallido con
      // aviso). Hasta la 2712 quedaba "pendiente" para siempre (1 % en el emisor). El HD sí va por Bluetooth.
      var limit = (meta && meta.hdFor) ? BLE_HD_MAX_CHARS : BLE_FILE_MAX_CHARS;
      if ((meta && meta.wdOnly) || data.length > limit) {
        var e = new Error('Wi-Fi Direct falló (' + (err && err.message) + ')');
        e.code = 'WD_FAILED';
        try { etapas.para(fileId, 'wd_fallo'); } catch (eE) {} // M1
        self._dispatchFileProgress(fileId, 0, 1, 'failed', 0, _fxK(meta));
        throw e;
      }
      return self._sendFileL2OrJS(deviceId, fileId, data, meta);
    });
  },
  // 3288 (COLA 14): por Bluetooth, cuando Wi-Fi Direct no puede (Wi-Fi apagado, el otro no lo tiene, falló hace poco: lo normal en un
  // vagón o un festival) o acaba de fallar, lo MEDIANO va por el canal rápido del Bluetooth (L2CAP, ~1 MB/s contra ~17 KB/s en trozos)
  // si los dos lo tienen (l2_fast.js). Si no sale —por lo que sea— va en trozos como siempre: este atajo nunca frena un envío.
  // Wi-Fi Direct sigue yendo primero cuando puede (decisión del dueño 12-11).
  // thenBest: si el canal rápido no sale, volver al embudo entero (Wi-Fi Direct y luego trozos) en vez de ir directo a trozos
  _sendFileL2OrJS(deviceId, fileId, data, meta, thenBest) {
    var self = this, l2 = self.ble && self.ble.l2Fast;
    // (un reintento del mismo archivo mientras el canal rápido lo está mandando espera a ese mismo envío: no sale dos veces)
    if (self._l2Pending && self._l2Pending.has(fileId)) return self._l2Pending.get(fileId);
    // B.2.10 (caminos nuevos, 07-12): el punto de acceso local y el Bluetooth clásico, donde elegir() los ponga frente al Bluetooth (no
    // cuando el canal rápido va antes que Wi-Fi Direct: thenBest; esos llegan al fallar Wi-Fi Direct). Si no salen, se vuelve aquí.
    if (!thenBest && data && !(meta && (meta.dst || meta.wdOnly))) {
      var pN = self._sendFileNuevo(deviceId, fileId, data, meta, ['hs', 'rf'], function() { return self._sendFileL2OrJS(deviceId, fileId, data, meta); });
      if (pN) return pN;
    }
    if (!data || !l2 || (meta && (meta.dst || meta.wdOnly)) || (self._l2Tried && self._l2Tried.has(fileId)) || !l2.eligible(deviceId, data.length)) {
      // v1 (validador 15-12 02:35; revisora CAMBIOS 5720eba: después de hs/rf, justo antes de los trozos): lo que no cabe por Bluetooth (mismo tope que la rama de fallo de Wi-Fi Direct, abajo) nunca va a trozos
      // por BT cuando ni Wi-Fi Direct ni el punto de acceso/BT clásico (arriba) ni el canal rápido lo llevan (2976/3050: 35 MB leídos y mandados por BT; bucle 3004): queda pendiente y lo retoma
      // la vuelta de pendientes por el camino que elegir() dé entonces (Wi-Fi Direct, Wi-Fi local o internet).
      var limNe = (meta && meta.hdFor) ? BLE_HD_MAX_CHARS : BLE_FILE_MAX_CHARS;
      if (data && data.length > limNe && !(meta && (meta.dst || meta.fwd))) {
        console.log('[BleAckSystem] archivo grande ' + fileId + ': Wi-Fi Direct no elegible ahora y por Bluetooth no cabe: queda pendiente');
        var eNe = new Error('Archivo grande: Wi-Fi Direct no disponible ahora; queda pendiente'); eNe.code = 'PEER_ABSENT'; eNe.espera = 'grande';
        return Promise.reject(eNe);
      }
      return self._sendFileJS(deviceId, fileId, data, meta);
    }
    var running = self.outgoingStreams.get(fileId);
    if (running && !running.aborted && running._promise) return running._promise;
    (self._l2Tried || (self._l2Tried = new Set())).add(fileId);
    if (self._l2Tried.size > 200) self._l2Tried.delete(self._l2Tried.values().next().value);
    self._dispatchFileProgress(fileId, 0, 1, 'sending', 1, _progExtra(meta, 'BT'));
    var fm = self._fileMeta(meta, data.length);
    var p = nfPone(fileId, self.ble && self.ble.localNexoId, _nxOf(fm.to) || l2._nexoOf(deviceId), fm.f).then(function(nf) { if (nf) fm.nf = nf; return l2.send(deviceId, fileId, data, fm); }).then(function() {
      self._l2Pending.delete(fileId);
      self._dispatchStatus(fileId, 'delivered');
      self._dispatchFileProgress(fileId, 1, 1, 'delivered', 100, _fxK(meta));
    }, function(e) { self._l2Pending.delete(fileId); return (e && e.dest) ? self._sendFileBest(e.dest, fileId, data, meta) : thenBest ? self._sendFileBest(deviceId, fileId, data, meta) : self._sendFileL2OrJS(deviceId, fileId, data, meta); }); // B.2.10: de vuelta aquí (ya probado el canal rápido: el Bluetooth clásico o trozos)
    p.nx = l2._nexoOf(deviceId);
    (self._l2Pending || (self._l2Pending = new Map())).set(fileId, p);
    return p;
  },
  // B.2.10 (caminos nuevos, 07-12): si elegir() pone primero uno de `kinds` ('aware', 'hs', 'rf') para este archivo a este enlace, se
  // manda por él (una vez por archivo y camino); si no sale, `luego()` lo devuelve al embudo. null = no toca ninguno de esos ahora.
  _sendFileNuevo(deviceId, fileId, data, meta, kinds, luego) {
    var self = this, cn = self.ble && self.ble.caminos, l2 = self.ble && self.ble.l2Fast;
    if (!cn || !data || _isNetDevice(deviceId) || _isLanDevice(deviceId)) return null;
    var tried = self._cnTried || (self._cnTried = new Map()), sin = tried.get(fileId) || new Set();
    var l2ok = false; try { l2ok = !!l2 && !(self._l2Tried && self._l2Tried.has(fileId)) && l2.eligible(deviceId, data.length); } catch (e) {}
    var wd = self.ble && self.ble.wifiDirect, wdok = false; try { wdok = kinds.indexOf('aware') >= 0 && !!wd && wd.eligible(deviceId, data.length, 'no'); } catch (e) {}
    var c = cn.primero(deviceId, data.length, { l2: l2ok, wd: wdok, sin: sin }, kinds);
    if (!c) return null;
    sin.add(c); tried.set(fileId, sin);
    if (tried.size > 200) tried.delete(tried.keys().next().value);
    var cam = cn.porCamino(c);
    self._dispatchFileProgress(fileId, 0, 1, 'sending', 1, _progExtra(meta, cam.cfg.cam));
    return cam.send(deviceId, fileId, data, self._fileMeta(meta, data.length)).then(function() {
      tried.delete(fileId);
      self._dispatchStatus(fileId, 'delivered');
      self._dispatchFileProgress(fileId, 1, 1, 'delivered', 100, _fxK(meta));
    }, function() {
      var fin = function() { tried.delete(fileId); };   // el siguiente intento (otro reenvío) vuelve a mirar todos los caminos
      return luego().then(function(r) { fin(); return r; }, function(e) { fin(); throw e; });
    });
  },
  // ===== Fase B/C (2969/2971): BUZÓN DE ARCHIVOS en relés — ver src/net/blob_mailbox.js =====
  // Registro de blobs salientes: fileId → { expires, rec (sk, ids, relays), ptr, to: { cid: 'sent'|'delivered' }, byRef, group }.
  // Fase C: UN archivo se cifra y sube UNA sola vez; varios destinatarios (grupo, varios chats, reenvíos) comparten el mismo
  // blob y reciben solo el puntero. Un puntero VIGENTE guardado en el mensaje de origen (meta.blobPtr) se reenvía POR REFERENCIA.
  _blobRecord(fileId) {
    if (!this._blobOut) this._blobOut = loadBlobOut();
    var r = this._blobOut.get(fileId);
    return (r && r.expires > Date.now()) ? r : null;
  },
  // 3030: ¿este archivo ya va por el buzón de archivos de este contacto? 'subiendo' | 'en su buzón' | ''
  _blobBusyFor(fileId, cid) {
    if (!fileId) return '';
    if (this._blobOutRunning && this._blobOutRunning.has(fileId)) return 'subiendo';
    var r = this._blobRecord(fileId), k = _normId(cid);
    return (r && r.to && k && r.to[k]) ? 'en su buzón' : '';
  },
  // F-21 (resto, 23-12): el otro no tiene este archivo aunque su aviso (puntero) ya se dejó en su buzón: un relé contestó OK y no lo guardó, o
  // caducó. Antes cada reenvío acababa en «ya está en el buzón: no se vuelve a mandar» hasta 7 días y la foto no llegaba. Se olvida que se le
  // mandó (sale otra vez el aviso, chico) y, si los relés ya no tienen los trozos o es la segunda vez, también lo subido (se sube de nuevo).
  // Subirlo entero, como mucho una vez al día por archivo (la hora va en el mensaje, resubeAt); el aviso, según la espera creciente de quien llama.
  _blobOtraVez(fileId, cid, m, falta) { // falta: ya se preguntó y los relés no lo tienen
    var self = this, bi = self.ble, net = bi && bi.net, k = _normId(cid), rec = self._blobRecord(fileId);
    if (!rec || !rec.ptr || !rec.to || !rec.to[k] || rec.to[k] === 'delivered' || rec.group || !net) return Promise.resolve();
    if ((bi.lan && typeof bi.lan.canReach === 'function' && bi.lan.canReach(k)) || (typeof bi._bleReadyFor === 'function' && bi._bleReadyFor(k))) return Promise.resolve(); // va directo
    var ya = Number(m && m.resubeAt) || 0, puede = !(ya > 0 && Math.abs(Date.now() - ya) < 24 * 3600000);
    var olvida = function(todo) {
      todo = todo && puede;
      if (self._blobOut.get(fileId) !== rec) return;
      if (todo) { if (typeof window !== 'undefined' && window.vaultSetMessageFields) window.vaultSetMessageFields(k, fileId, { resubeAt: Date.now() }).catch(function() {}); stageForget(fileId); stageDetrasPara(fileId); segundaDisco(self.ble).quita(fileId); self._blobOut.delete(fileId); } else { delete rec.to[k]; rec.rn = (rec.rn || 0) + 1; }
      saveBlobOut(self._blobOut);
      console.log('[BLOB] ' + fileId + ' no le llegó a ' + k + ': ' + (todo ? 'se sube otra vez' : 'se le manda otra vez el aviso')); // i18n-ok: registro
    };
    if (rec.rn >= 1 || falta) { olvida(true); return Promise.resolve(); }
    if (!puede) { olvida(false); return Promise.resolve(); }
    return self._blobSigue(rec).then(function(si) { olvida(!si); });
  },
  // ¿Los relés aún tienen lo subido? Se pide un solo trozo. Sin relés a quien preguntar, se da por bueno
  _blobSigue(rec) {
    var net = this.ble && this.ble.net, c = rec.ptr.chunks[rec.ptr.chunks.length - 1]; // el último: el más chico
    var urls = (rec.ptr.relays || []).filter(function(u) { var r = typeof net._relayFor === 'function' ? net._relayFor(u) : null; return r && r.open; });
    if (!urls.length || typeof net.fetchEvents !== 'function') return Promise.resolve(true);
    return Promise.all(urls.map(function(u) { return net.fetchEvents(u, [c.id], 6000).catch(function() { return []; }); })).then(function(l) {
      return l.some(function(evs) { return (evs || []).some(function(e) { return e && e.id === c.id; }); });
    });
  },
  _blobGuarda() { saveBlobOut(this._blobOut); },
  // F-208: un toque al EMPEZAR a subir (con señal débil la subida tarda minutos y el del final llega tarde). Solo si de verdad se sube; uno por
  // archivo y contacto cada 10 min si de verdad salió, y uno por contacto cada 8 s. No gasta el turno del toque del final (_wakeAt vuelve a como
  // estaba). A quien los toques le llegan degradados (uno por minuto) no.
  _toqueAlSubir(cids, fileId, meta) {
    var net = this.ble && this.ble.net, rec = this._blobRecord(fileId), m = this._toqueSube || (this._toqueSube = new Map()), now = Date.now();
    if (!net || typeof net.wakeFor !== 'function' || (rec && rec.ptr) || pointerReusable(meta && meta.blobPtr)) return;
    cids.forEach(function(c) {
      var k = _normId(c), p = net.peers && net.peers.get(k), kk = k + '|' + fileId, antes = p && p._wakeAt;
      if (!p || p.fcmDeg || Math.abs(now - (m.get(kk) || 0)) < 600000 || Math.abs(now - (p._subeAt || 0)) < 8000) return;
      net.wakeFor(c, 'empieza a subir un archivo'); // i18n-ok: registro
      if (p._wakeAt === antes) return; // no salió (hubo otro toque hace un momento, sin sello…)
      p._wakeAt = antes; p._subeAt = now; m.set(kk, now); if (m.size > 200) m.delete(m.keys().next().value);
    });
  },
  _stageBlobOnce(fileId, data, meta) {
    var self = this, net = self.ble && self.ble.net;
    var live = self._blobRecord(fileId);
    if (live && live.ptr) return Promise.resolve(live);
    // 3281: el teléfono (bandeja de salida nativa) lo tenía a su cargo con la app dormida: si ya subió todos los trozos, se sigue con eso
    // (no se vuelve a subir nada); si no, se olvida y lo sube la app de cero
    if (live && live.natPtr) return self._blobNatTake(fileId, live, data).then(function(rec) { return rec === 'sigue' ? self._stageBlobGo(fileId, data, meta) : (rec || self._stageBlobOnce(fileId, data, meta)); });
    var ref = meta && meta.blobPtr;
    if (pointerReusable(ref)) {
      var recRef = { expires: ref.expires * 1000, rec: null, ptr: ref, to: {}, byRef: true };
      self._blobOut.set(fileId, recRef); saveBlobOut(self._blobOut);
      console.log('[BLOB] ' + fileId + ' va POR REFERENCIA (el mismo archivo ya está en los relés, huella ' + String(ref.hash).substring(0, 12) + '…): no se vuelve a subir nada');
      return Promise.resolve(recRef);
    }
    return self._stageBlobGo(fileId, data, meta);
  },
  _stageBlobGo(fileId, data, meta) {
    var self = this, net = self.ble && self.ble.net;
    if (!self._blobOutRunning) self._blobOutRunning = new Map();
    if (self._blobOutRunning.has(fileId)) return self._blobOutRunning.get(fileId);
    var type = (meta && meta.type) || 'file';
    self._dispatchFileProgress(fileId, 0, 1, 'sending', 1, _progExtra(meta, 'NET'));
    console.log('[BLOB] ' + fileId + ' (' + type + ', ' + Math.round(data.length * 3 / 4 / 1024) + ' KB) → buzón de archivos: cifro una vez y subo trozos a los relés');
    var tUp = Date.now(); // 3081: velocidad de subida al buzón de archivos
    var p = stageBlob(net, data, { resumeKey: fileId, disco: segundaDisco(self.ble), onChunk: function(i, evId, urls) { if (typeof self.ble._outboxBigUp === 'function') self.ble._outboxBigUp(fileId, i, evId, urls); }, onProgress: function(i, n) { self._dispatchFileProgress(fileId, i, n, 'sending', Math.max(1, Math.round(95 * i / n)), _progExtra(meta, 'NET')); } }).then(function(res) {
      try { if (typeof window.NEXO_noteSpeed === 'function') window.NEXO_noteSpeed('buzon', 'out', Math.round(data.length * 3 / 4), Date.now() - tUp); } catch (e) {}
      var rec = { expires: res.pointer.expires * 1000, rec: res.outRecord, ptr: res.pointer, to: {} };
      self._blobOut.set(fileId, rec); saveBlobOut(self._blobOut);
      console.log('[BLOB] ' + fileId + ': ' + res.pointer.chunks.length + ' trozos en ' + res.pointer.relays.length + ' relés (réplica mínima ' + res.replication + ')');
      return rec;
    }).catch(function(e) {
      if (e && e.code === 'STAGE_LOST') { // F-36: el teléfono perdió un trozo: se olvida lo suyo y el próximo intento lo sube la app de cero
        stageForget(fileId); var l = self._blobOut && self._blobOut.get(fileId);
        if (l && l.natPtr && !l.ptr) { self._blobOut.delete(fileId); saveBlobOut(self._blobOut); }
        if (typeof self.ble._outboxDrop === 'function') self.ble._outboxDrop(fileId, true);
      }
      throw e;
    });
    self._blobOutRunning.set(fileId, p);
    var clear = function() { self._blobOutRunning.delete(fileId); };
    p.then(clear, clear);
    return p;
  },
  // 3281: ¿qué hizo el nativo con el archivo que se le dejó (ble_outbox._outboxFileItem)? Resuelve con el registro ya «en los relés»
  // (y, si también dejó el aviso en el buzón, anotado como mandado a ese contacto) o con null (no terminó: se olvida y lo retira).
  // F-36: de un archivo grande a medias no se tira nada: resuelve con 'sigue' y la app sube solo los trozos que faltan (los mismos).
  _blobNatTake(fileId, live, data) {
    var self = this, ble = self.ble, pl = ble && ble.nativePlugin;
    var drop = function(why) {
      if (self._blobOut.get(fileId) === live) { self._blobOut.delete(fileId); saveBlobOut(self._blobOut); }
      try { if (ble && typeof ble._outboxDrop === 'function') ble._outboxDrop(fileId, true); } catch (e) {}
      console.log('[BLOB] ' + fileId + ': el teléfono no terminó de subirlo con la app dormida (' + why + '): lo sube la app');
      return null;
    };
    if (!pl || typeof pl.netOutboxList !== 'function') return Promise.resolve(drop('sin bandeja nativa'));
    return Promise.resolve().then(function() { return pl.netOutboxList({}); }).then(function(r) {
      var x = ((r && r.items) || []).filter(function(y) { return y && y.id === fileId; })[0];
      if (x && x.ui && x.up < x.ck && live.rec && live.natPtr) {
        stageFromPtr(fileId, data, live.natPtr, _blobB64ToBytes(live.rec.sk), function(i) { return Promise.resolve(pl.netOutboxEv({ id: fileId, i: i })).then(function(q) { return q && q.ev ? JSON.parse(q.ev) : null; }); });
        stageAbsorb(fileId, live.natPtr, x.ui);
        console.log('[BLOB] ' + fileId + ': el teléfono subió ' + x.up + ' de ' + x.ck + ' trozos con la app dormida: la app sigue con los demás'); // i18n-ok: registro
        return 'sigue';
      }
      if (!x || !(x.ck > 0) || x.up < x.ck) return drop(x ? (x.up + ' de ' + x.ck + ' trozos') : 'ya no lo tiene'); // i18n-ok: registro
      live.ptr = live.natPtr; delete live.natPtr;
      if (x.ok && live.nat) { live.to = live.to || {}; if (!live.to[live.nat]) { live.to[live.nat] = 'sent'; live.at = live.at || {}; live.at[live.nat] = Date.now(); } }
      saveBlobOut(self._blobOut);
      console.log('[BLOB] ' + fileId + ': el teléfono ya subió sus ' + x.ck + ' trozo(s) con la app dormida' + (x.ok ? ' y dejó el aviso en el buzón' : '') + ': no se vuelve a subir');
      try { if (ble && typeof ble._outboxDrop === 'function') ble._outboxDrop(fileId, true); } catch (e) {} // desde aquí sigue la app (el aviso, la ✓✓)
      return live;
    }).catch(function() { return drop('no contestó'); });
  },
  // El puntero (chiquito, E2E) a UN destinatario por su buzón normal; se anota a quién fue (la limpieza espera a TODOS)
  _sendBlobPointer(cid, fileId, rec, meta) {
    var self = this, type = (meta && meta.type) || 'file';
    var metaWire = Object.assign({}, meta || {}); delete metaWire.to; delete metaWire.dst; delete metaWire.fwd; delete metaWire.blobPtr;
    var att = { type: 'attachment', attachmentType: type, payload: 'ptr', meta: Object.assign({}, metaWire, { ptr: 1, size: rec.ptr.raw }), ptr: rec.ptr };
    // 3031 (diagnóstico S24 3021 12-11): el puntero tiene que caber en UN paquete del buzón (NET_TEXT_ONE, ya cifrado). Con la
    // miniatura de un vídeo dentro (~24 KB) no cabía: salía por trozos esperando confirmaciones de un contacto AUSENTE y al volver
    // la app se abortaba y se volvía a subir. La miniatura grande no viaja en el puntero: el que recibe la hace al bajar el vídeo.
    if (JSON.stringify(att).length > PTR_ONE_MAX && att.meta.thumb) {
      console.log('[BLOB] ' + fileId + ': la miniatura grande no va en el puntero (' + Math.round(String(att.meta.thumb).length / 1024) + ' KB): el puntero cabe en un paquete');
      delete att.meta.thumb;
    }
    console.log('[BLOB] ' + fileId + ': mando el puntero al buzón de ' + cid);
    try { var net = self.ble.net; if (net && typeof net.calAvisoNuevo === 'function') net.calAvisoNuevo(cid, fileId); } catch (eA) {} // T-REOF: que el aviso viejo no frene a este
    return self.ble._sendViaNetMailbox(cid, JSON.stringify(att), fileId).then(function() {
      var cur = self._blobOut.get(fileId);
      // diag. nx1e50c95d (08-12): con su hora por contacto: la sincronía solo cede «ya está en su buzón» si el puntero es reciente
      if (cur) { cur.to = cur.to || {}; if (cur.to[cid] !== 'delivered') { cur.to[cid] = 'sent'; cur.at = cur.at || {}; cur.at[cid] = Date.now(); } saveBlobOut(self._blobOut); }
      self._dispatchStatus(fileId, 'sent'); // ✓ «en el buzón» (el icono limpio, no «✓ 99 %» de progreso)
    });
  },
  // Un reenvío futuro de este mensaje va por referencia: el puntero se guarda en el propio mensaje (meta.blobPtr)
  _rememberBlobPtr(chatId, fileId, ptr) {
    try { if (typeof window !== 'undefined' && window.vaultSetMessageFields) window.vaultSetMessageFields(chatId, fileId, { metaMerge: { blobPtr: ptr } }).catch(function() {}); } catch (e) {}
  },
  // Archivo a UN contacto (ausente, o en línea solo por internet con puntero reutilizable): resuelve con ✓ al guardarse el
  // puntero en un relé; el ✓✓ llega con el ack del receptor cuando bajó, verificó y descifró. Un puntero ya mandado a ese
  // contacto no se vuelve a mandar (reenvíos de pendientes).
  _sendFileViaBlobMailbox(cid, fileId, data, meta) {
    var self = this;
    var live = self._blobRecord(fileId);
    if (live && live.to && live.to[cid]) { console.log('[BLOB] ' + fileId + ' ya está en el buzón de ' + cid + ' (puntero vigente hasta ' + new Date(live.expires).toISOString() + '): no se vuelve a mandar'); return Promise.resolve(); }
    if (data && self.ble && typeof self.ble._outboxFile === 'function') self.ble._outboxFile(cid, data); // F-36: también al reenviarlo
    self._toqueAlSubir([cid], fileId, meta);
    return self._stageBlobOnce(fileId, data, meta).then(function(rec) {
      self._rememberBlobPtr(cid, fileId, rec.ptr);
      // 3281: el nativo ya dejó también el aviso en su buzón con la app dormida: ✓ y nada más que mandar
      if (rec.to && rec.to[cid]) { self._dispatchStatus(fileId, 'sent'); return; }
      return self._sendBlobPointer(cid, fileId, rec, meta);
    }).catch(function(e) {
      // «⏳, nunca ✗» (contratos §7): si ningún relé guardó un trozo o se cayó internet a mitad, el archivo queda PENDIENTE y
      // se reintenta al volver internet (_netOnline → _resendPendingMessages → buzón de archivos); jamás se marca fallido
      console.warn('[BLOB] ' + fileId + ' no pudo subirse al buzón de archivos (' + ((e && e.message) || 'sin relés') + '): queda pendiente');
      self._dispatchStatus(fileId, 'pending');
      var en = new Error('Buzón de archivos no disponible: queda pendiente'); en.code = 'PEER_ABSENT';
      throw en;
    });
  },
  // Fase C: adjunto de GRUPO por referencia — se sube UNA vez y cada miembro recibe el puntero dentro del sobre del grupo
  // (groups.sendText). Devuelve el puntero. `members` = a quién se le manda (se espera a TODOS antes de borrar los trozos).
  stageBlobFor(msgId, data, meta, members) {
    var self = this;
    self._toqueAlSubir(members || [], msgId, meta);
    return self._stageBlobOnce(msgId, data, meta).then(function(rec) {
      rec.to = rec.to || {}; rec.at = rec.at || {}; (members || []).forEach(function(nx) { var k = _normId(nx); if (k && !rec.to[k]) { rec.to[k] = 'sent'; rec.at[k] = Date.now(); } });
      rec.group = true; saveBlobOut(self._blobOut);
      return rec.ptr;
    });
  },
  // Al confirmar un receptor (✓✓) se anota; cuando confirmaron TODOS se pide a los relés que borren los trozos (NIP-09,
  // best-effort; la caducidad de 7 días es la garantía). Por referencia (los trozos son de otro envío) solo se olvida el registro.
  // F-282 (30-12, un audio con ✓✓ azul que el otro no tenía): su «leído» de un archivo que aún no dijo haber bajado. Se recuerda y se da por leído
  // al llegar su «ya lo bajé»; hasta entonces es una ✓✓ y los trozos siguen en los relés. → true si es de esos
  _leidoSinBajar(id, ack) {
    var key = this._blobOut.has(id) ? id : String(id).split('_')[0], rec = this._blobOut.get(key), who = _normId(ack.from);
    if (!sinBajar(this, id, who)) return false;
    rec.leido = rec.leido || {}; rec.leido[who] = ack.p || 1; saveBlobOut(this._blobOut);
    console.log('[BLOB] ' + id + ': ' + who + ' lo da por leído sin haberlo bajado: los trozos se quedan'); // i18n-ok: registro
    return true;
  },
  // F-282: entregado entero por un camino directo (Bluetooth, Wi-Fi…): ya lo tiene, aunque su aviso siguiera en el buzón
  _blobDirecto(id, nx) { if (this._blobOut && sinBajar(this, id, _normId(nx))) this._blobCleanup(id, nx); },
  _blobCleanup(ackMsgId, acker) {
    var self = this;
    if (!self._blobOut || !self._blobOut.size) return;
    var key = self._blobOut.has(ackMsgId) ? ackMsgId : String(ackMsgId).split('_')[0]; // grupo: wid = gm…_<sufijo del miembro>
    var rec = self._blobOut.get(key);
    if (!rec) return;
    var who = _normId(acker || '');
    if (!who && rec.group) { var mm = /_([0-9a-z]{8})$/.exec(String(ackMsgId)); if (mm) who = 'nx' + mm[1]; }
    rec.to = rec.to || {};
    if (who && rec.leido && rec.leido[who]) { var lp = rec.leido[who]; delete rec.leido[who]; setTimeout(function() { self._leidoHasta(ackMsgId, { from: who, p: lp === 1 ? 0 : lp }); }, 0); } // F-282: ya lo había dado por leído
    if (who) rec.to[who] = 'delivered'; else Object.keys(rec.to).forEach(function(k) { rec.to[k] = 'delivered'; });
    var left = Object.keys(rec.to).filter(function(k) { return rec.to[k] !== 'delivered'; });
    if (left.length) { saveBlobOut(self._blobOut); console.log('[BLOB] ' + key + ' confirmado por ' + (who || '?') + '; faltan ' + left.length + ' destinatario(s)'); return; }
    self._blobOut.delete(key); saveBlobOut(self._blobOut); stageDetrasPara(key); segundaDisco(self.ble).quita(key); // ya lo tienen todos: la segunda copia no hace falta
    var net = self.ble && self.ble.net;
    if (rec.byRef || !net || !rec.rec || !rec.rec.sk || typeof net.blobDeleteEvent !== 'function') { console.log('[BLOB] ' + key + ' confirmado por todos' + (rec.byRef ? ' (por referencia: los trozos son de otro envío y caducan solos)' : '')); return; }
    try {
      var ev = net.blobDeleteEvent(_blobB64ToBytes(rec.rec.sk), rec.rec.ids);
      net.publishEach(ev, 8000).then(function(ok) { console.log('[BLOB] ' + key + ' confirmado por todos: pedí borrar sus ' + rec.rec.ids.length + ' trozos (' + ok.length + ' relés aceptaron; igual caducan solos)'); });
    } catch (e) {}
  },
  _sendFileJS(deviceId, fileId, base64Data, meta) {
    var self = this;
    return new Promise(function(resolve, reject) {
      if (!base64Data || typeof base64Data !== 'string' || base64Data.length === 0) {
        reject(new Error('Datos de archivo vacios'));
        return;
      }
      // v3.3.3: reanudar (resumeOutgoingTransfers) una transferencia que sigue en curso creaba un segundo
      // flujo con el mismo id que pisaba al primero
      var running = self.outgoingStreams.get(fileId);
      if (running && !running.aborted && running._promise) {
        console.log('[BleAckSystem] sendFile ya en curso fileId=' + fileId);
        running._promise.then(resolve, reject);
        return;
      }
      // #129 parte 2: si ya está esperando en la cola de arranque (otro reenvío pidió lo mismo), no duplicar
      var isBle = !_isNetDevice(deviceId) && !_isLanDevice(deviceId);
      var q = self._fileStartQueue.get(fileId);
      if (q) {
        // 3180 (ciudad 17-11: fotos ⏳ toda la fase final con «Reenviando ADJUNTO» y ningún «sendFile START»): un reenvío por OTRO
        // camino (Wi-Fi, internet) o con hueco en el Bluetooth sale YA; antes solo se sumaba a la espera de la cola del Bluetooth
        if (isBle && self._bleFileSlots(deviceId, _isBulkFileData(base64Data), !_isFenixMeta(meta)) >= self._maxBleFilesPerLink) {
          q.waiters.push({ resolve: resolve, reject: reject });
          q.deviceId = deviceId; q.data = base64Data; q.meta = meta; // espera con lo del último intento (su enlace y su sobre)
          return;
        }
        self._fileStartQueue.delete(fileId);
        console.log('[BleAckSystem] sendFile ' + fileId + ' esperaba en la cola del Bluetooth ocupado: sale ya por ' + (isBle ? 'Bluetooth (hay hueco)' : _isLanDevice(deviceId) ? 'Wi-Fi' : 'internet'));
        self._startQueued(deviceId, fileId, base64Data, meta, q.waiters.concat([{ resolve: resolve, reject: reject }]));
        return;
      }
      // #129 parte 2 (dueño 01-11): no inundar un enlace BLUETOOTH (MTU 23) arrancando muchas transferencias de
      // archivo a la vez. Máximo _maxBleFilesPerLink por enlace Bluetooth; las demás esperan en cola y arrancan al
      // liberarse un hueco, así los textos/acks/control (que NO se limitan) tienen aire y no se quedan en ○ detrás de
      // miles de trozos. net:/lan:/Wi-Fi Direct no tienen la cola nativa de Bluetooth → no se limitan.
      // #dueño 05-11: cupo POR CLASE. Un archivo GRANDE hace cola detrás de otro grande; uno CHICO (foto/sticker) hace
      // cola detrás de otro chico — PERO un chico arranca YA aunque haya un grande en curso (son clases distintas) → la
      // foto no espera a que termine el archivo grande, y a la vez NO se inunda el enlace con muchos (máx. 1 por clase, #129).
      if (isBle && self._bleFileSlots(deviceId, _isBulkFileData(base64Data), !_isFenixMeta(meta)) >= self._maxBleFilesPerLink) {
        self._fileStartQueue.set(fileId, { deviceId: deviceId, data: base64Data, meta: meta, at: Date.now(), waiters: [{ resolve: resolve, reject: reject }] });
        console.log('[BleAckSystem] sendFile EN COLA (enlace Bluetooth ocupado) fileId=' + fileId + ' to=' + deviceId + ' cola=' + self._fileStartQueue.size);
        return;
      }
      self._startFileStream(deviceId, fileId, base64Data, meta, resolve, reject);
    });
  },
  // #129 parte 2: nº de transferencias de ARCHIVO activas hacia ese enlace Bluetooth (mismo teléfono; net:/lan: no cuentan)
  // user = lo que pide sitio es del usuario: un respaldo Fénix de fondo no le ocupa el hueco (regla del dueño «el usuario primero»;
  // 06-12, jumpdead: con la fase 3 Fénix ya reparte con 2 contactos y su pedazo al puente dormido retenía 15 s la foto en cola).
  _bleFileSlots(deviceId, bulk, user) {
    var self = this, n = 0, mac = _normMac(deviceId), nx = self._resolveNexoId(deviceId);
    self.outgoingStreams.forEach(function(s) {
      if (!s || s.aborted || s.type !== 'file' || (!!s._bulk !== !!bulk)) return;
      if (user && s.meta && s.meta.type === 'fenix') return;   // #dueño 05-11: cupo POR CLASE (grandes con grandes, chicos con chicos) → 1 grande + 1 chico a la vez; muchos de la misma clase hacen cola (sigue sin inundar, #129)
      if (_isNetDevice(s.deviceId) || _isLanDevice(s.deviceId)) return;
      if (_normMac(s.deviceId) === mac || self._resolveNexoId(s.deviceId) === nx) n++;
    });
    return n;
  },
  // G6 (16-12, rojo #3524 grandesreles3: Tor re-enviaba el 100 %): UN solo registro de lo que el otro confirmó de corrido por msgId, escrito cada vez
  // que avanza la ventana. Cualquier flujo nuevo del mismo id (reenvío por Tor, otro camino, tras fallar el anterior o cuando lo reemplaza) sigue de ahí;
  // antes solo se anotaba al FALLAR el flujo y, según quién llegara antes (el fallo o el reenvío), el nuevo salía de cero.
  _noteOk(st) {
    var self = this, md = st && st.meta;
    if (!st || st.aborted || st.type !== 'file' || !st.msgId || (md && (md.dst || md.fwd)) || _isFenixMeta(md)) return;
    var off = typeof st.ackedChars === 'function' ? st.ackedChars() : 0, len = String(st.content || '').length;
    var mR = self._resumeOut || (self._resumeOut = new Map());
    if (!(off > 0 && off < len)) { mR.delete(st.msgId); return; }
    var nx = self._resolveNexoId(st.deviceId) || '';
    mR.delete(st.msgId); mR.set(st.msgId, { content: st.content, att: st.att, off: off, at: Date.now(), nx: nx });
    var tot = 0; mR.forEach(function(v) { tot += String(v.content || '').length; });
    while (mR.size > 1 && (mR.size > RESUME_OUT_MAX || tot > RESUME_OUT_MAX_CHARS)) { var k0 = mR.keys().next().value; tot -= String((mR.get(k0) || {}).content || '').length; mR.delete(k0); }
  },
  // F-82: el otro ya lo tiene todo y aun así no lo confirma (dos veces): no puede abrir ESE sellado (p. ej. reinstaló). Lo guardado se tira y
  // el siguiente intento se sella de nuevo; sin esto se repetiría lo mismo hasta caducar (48 h)
  _bigxNoAbre(fileId, st, guardado) {
    if (!guardado || !st || !(st.total > 0) || st.total - st.windowStart > ACK_EVERY) return false; // (los últimos pueden quedar sin su confirmación suelta)
    var m = this._bigxFin || (this._bigxFin = new Map()), n = (m.get(fileId) || 0) + 1;
    if (n < 2) { m.set(fileId, n); if (m.size > 50) m.delete(m.keys().next().value); return false; }
    m.delete(fileId); if (this._resumeOut) this._resumeOut.delete(fileId); // tampoco desde la memoria
    console.warn('[BleAckSystem] ' + fileId + ': recibido entero y sin confirmar dos veces: se vuelve a sellar'); // i18n-ok: registro
    try { window.vaultBigxOutDrop(fileId).catch(function() {}); } catch (e) {}
    return true;
  },
  // F-82: sesión nueva con nx: nada sellado con la de antes sigue, ni en curso ni desde la memoria (el HD de un vídeo o una copia de grupo no van
  // en la lista de mensajes que se reenvían). Lo que se corta queda pendiente y vuelve a salir, sellado de nuevo
  bigxSesionNueva(nx) {
    var self = this, k = _normId(nx);
    self.outgoingStreams.forEach(function(st, id) {
      if (!st || st.type !== 'file' || (st.meta && (st.meta.fwd || st.meta.dst)) || _normId(self._resolveNexoId(st.deviceId)) !== k) return;
      var rej = st.reject; st.reject = null; st.abort(); self.outgoingStreams.delete(id);
      if (rej) rej(Object.assign(new Error('Sesión nueva: queda pendiente'), { code: 'PEER_ABSENT' })); // i18n-ok: registro
    });
    var olvida = function() { if (self._resumeOut) self._resumeOut.forEach(function(r, id) { if (_normId(r && r.nx) === k) self._resumeOut.delete(id); }); };
    olvida(); return new Promise(function(ok) { setTimeout(function() { olvida(); ok(); }, 0); }); // (el corte de arriba apunta lo suyo un instante después)
  },
  // F-82: seguir desde la memoria («sigue desde aquí») es un intento nuevo: nunca con la marca de lo guardado en el disco (el otro creería que es
  // el mismo intento, no miraría desde dónde sigue y se quedaría solo con el final)
  _sinMarca(meta) { var m = Object.assign({}, meta || {}); delete m._att; delete m._bigxResumed; return m; },
  _startFileStream(deviceId, fileId, base64Data, meta, resolve, reject) {
    var self = this;
    if (archivoMudo(_nxOf((meta || {}).dst || (meta || {}).to) || _normId(self._resolveNexoId(deviceId)), fileId, meta)) { sinSalida().catch(reject); return; } // F-90: esperaba turno (o venía de otro camino) y se bloqueó entretanto
    // 13-12 (archivos grandes por relés, condición 3 de 10:38; G6 de grandesreles3.js): un archivo que se CORTÓ a medias (el Wi-Fi se fue y
    // quedó pendiente) y vuelve a salir por otro camino (Tor directo, otra vez el Wi-Fi…) SIGUE desde lo que el otro ya confirmó de corrido,
    // como el cambio de camino en vivo (M1b, _restartStream): mismo contenido sellado del intento cortado, su primer trozo dice desde dónde
    // (ro) y de qué intento (ra). Antes el reenvío desde pendientes empezaba de cero (el otro: «llega otro intento: se empieza de nuevo»;
    // 16 MB cortados al 41 % por Wi-Fi → 140 % otra vez por Tor). Solo con quien lo entiende (md bit 3) y no por puente/reenvío ni Fénix.
    // Lo guardado va sellado para SU destinatario: solo sigue si este envío va al mismo nx (coordinador 13-12 13:45; si el mismo id sale a
    // otro —sincronía de grupo, otro llamador— se empieza de cero con lo suyo).
    var prevR = self._resumeOut && self._resumeOut.get(fileId), roff = 0, rAtt = '', causaR = prevR ? 'sin_condicion' : 'sin_registro';
    // F-82: el intento cortado es el mismo que está guardado en el disco: va entero con su marca y el otro salta lo que ya tiene
    if (prevR && meta && meta._att && meta._att === prevR.att) { self._resumeOut.delete(fileId); prevR = null; causaR = 'en_disco'; }
    if (prevR) {
      self._resumeOut.delete(fileId);
      var sinPuente = !(meta && (meta.dst || meta.fwd)) && !_isFenixMeta(meta);
      var nxR = self._resolveNexoId(deviceId);
      causaR = !sinPuente ? 'puente_o_fenix' : (!prevR.nx || !nxR || prevR.nx !== nxR) ? 'otro_contacto' : (Date.now() - prevR.at >= RESUME_OUT_TTL_MS) ? 'vencido' : !(prevR.off > 0 && prevR.off < prevR.content.length) ? 'fuera_de_rango' : (typeof self._peerResumes === 'function' && self._peerResumes({ meta: meta || {}, deviceId: deviceId })) ? 'ok' : 'par_no_sigue';
      if (sinPuente && prevR.nx && nxR && prevR.nx === nxR && Date.now() - prevR.at < RESUME_OUT_TTL_MS && prevR.off > 0 && prevR.off < prevR.content.length &&
          typeof self._peerResumes === 'function' && self._peerResumes({ meta: meta || {}, deviceId: deviceId })) {
        base64Data = prevR.content; roff = prevR.off; rAtt = prevR.att; meta = self._sinMarca(meta);
      }
    }
    console.log('[BleAckSystem] sendFile resume=' + (roff ? 'ro' : 'cero') + ' causa=' + causaR + ' fileId=' + fileId); // G6: cada decisión de seguir o empezar de cero deja su causa
    var finalMeta = self._fileMeta(meta, base64Data.length);
    console.log('[BleAckSystem] sendFile START fileId=' + fileId + ' type=' + finalMeta.type + ' bytes(b64)=' + base64Data.length + ' to=' + deviceId + (roff ? ' (sigue desde el ' + Math.floor(roff * 100 / base64Data.length) + ' %: el otro ya tiene ' + Math.round(roff / 1365) + ' KB del intento cortado)' : ''));
    // #129 (dueño 31-10): un respaldo FÉNIX de fondo NO debe parar el escaneo de contactos (sí lo hace una foto/archivo que el usuario espera).
    if (self.ble && typeof self.ble._stopAutoScan === 'function' && finalMeta.type !== 'fenix' && !_isNetDevice(deviceId)) self.ble._stopAutoScan();   // 3016: por internet no usa la radio
    var stream = new ChatStream(self, deviceId, fileId, base64Data, finalMeta, 'file');
    if (roff) { stream._roff = roff; stream._ra = rAtt; stream._restart = true; } // rs:1: el otro suelta ya la espera del intento anterior
    self.outgoingStreams.set(fileId, stream);
    // 3007: archivo grande del usuario por internet → se guarda (cifrado) para poder seguir donde iba; se borra al entregarse
    var bigx = _isNetDevice(deviceId) && base64Data.length >= _bigxMinChars(fileId) && !(meta && meta.fwd) && typeof window !== 'undefined' && typeof window.vaultBigxOutPut === 'function';
    if (bigx && !finalMeta._bigxResumed) {
      var metaX = Object.assign({}, meta || {}); delete metaX._att; delete metaX._bigxResumed; delete metaX._noBigx;
      try { window.vaultBigxOutPut(fileId, { att: stream.att, cid: self._resolveNexoId(deviceId), meta: metaX }, base64Data).catch(function() {}); } catch (e) {}
    }
    stream._promise = stream.start();
    stream._promise.then(function() {
      self.outgoingStreams.delete(fileId);
      // F-82: también si se entregó por otro camino (Wi-Fi, Bluetooth): lo guardado para internet ya sobra
      if (bigx || finalMeta._bigxResumed || (typeof window !== 'undefined' && typeof window.vaultBigxOutHas === 'function' && window.vaultBigxOutHas(fileId))) { try { window.vaultBigxOutDrop(fileId).catch(function() {}); } catch (e) {} }
      if (self._resumeOut) self._resumeOut.delete(fileId); // G6: entregado: nada que seguir
      console.log('[BleAckSystem] sendFile OK fileId=' + fileId);
      if (_isNetDevice(deviceId)) { try { self._grandeLimpiar(self._resolveNexoId(deviceId)); } catch (e) {} } // F14 c3: entregado: ni marca ni temporizador de la espera grande
      resolve();
      self._pumpFileQueue();
    }).catch(function(err) {
      self.outgoingStreams.delete(fileId);
      var resella = self._bigxNoAbre(fileId, stream, bigx || finalMeta._bigxResumed); // F-82
      // 13-12 (G6): lo que el otro ya confirmó de corrido se recuerda (en memoria, 30 min, el último) para seguir desde ahí al reenviarlo
      try {
        var offF = (typeof stream.ackedChars === 'function') ? stream.ackedChars() : 0;
        if (!resella && offF > 0 && offF < base64Data.length && !(meta && (meta.dst || meta.fwd)) && !_isFenixMeta(meta)) {
          var mR = self._resumeOut || (self._resumeOut = new Map());
          mR.delete(fileId); mR.set(fileId, { content: base64Data, att: stream.att, off: offF, at: Date.now(), nx: self._resolveNexoId(deviceId) || '' });
          while (mR.size > RESUME_OUT_MAX) mR.delete(mR.keys().next().value);
        }
      } catch (eR) {}
      console.warn('[BleAckSystem] sendFile FAIL fileId=' + fileId, err && err.message);
      reject(err);
      self._pumpFileQueue();
    });
  },
  // #129 parte 2: al liberarse un hueco, arrancar la siguiente transferencia de archivo en cola que lo tenga (de su clase, grande/chico)
  // 3180 (ciudad 17-11): se mira TODA la cola, no solo el enlace que avisó: un hueco que se abrió sin aviso (un reenvío de Jump que
  // terminó —forwardStream no avisaba—, un enlace con otra dirección) dejaba el archivo esperando para siempre. Lo llama también el
  // repaso del vigilante (upgradeAll), por si acaso.
  _pumpFileQueue() {
    var self = this;
    if (!self._fileStartQueue || self._fileStartQueue.size === 0) return;
    Array.from(self._fileStartQueue.entries()).forEach(function(kv) {
      var id = kv[0], it = kv[1];
      if (self._fileStartQueue.get(id) !== it || _isNetDevice(it.deviceId) || _isLanDevice(it.deviceId)) return;
      if (self._bleFileSlots(it.deviceId, _isBulkFileData(it.data), !_isFenixMeta(it.meta)) >= self._maxBleFilesPerLink) return;
      self._fileStartQueue.delete(id);
      self._startQueued(it.deviceId, id, it.data, it.meta, it.waiters);
    });
  },
  // Arranca un archivo que esperaba en la cola; avisa a todos los que lo esperaban
  _startQueued(deviceId, fileId, data, meta, waiters) {
    var ws = waiters || [];
    this._startFileStream(deviceId, fileId, data, meta,
      function() { ws.forEach(function(w) { try { w.resolve(); } catch (e) {} }); },
      function(err) { ws.forEach(function(w) { try { w.reject(err); } catch (e) {} }); });
  },
  // 3180: Wi-Fi o internet listo con nx (upgradeLinks): lo que esperaba en la cola del Bluetooth ocupado para él sale ya por ahí (no
  // lo de Jump/puente ni los respaldos Fénix; por internet, con las mismas reglas que _sendFileBest). Devuelve cuántos salieron.
  _upgradeQueued(nx, lanOk, why) {
    var self = this, ble = self.ble, net = ble && ble.net, moved = 0;
    // F-6: también lo que espera turno en el canal rápido (solo al Wi-Fi: internet no le gana al canal, y si no le toca vuelve a esta cola)
    if (lanOk && ble.l2Fast) moved += ble.l2Fast.mover(nx, 'lan:' + nx);
    if (!self._fileStartQueue || !self._fileStartQueue.size) return moved;
    Array.from(self._fileStartQueue.entries()).forEach(function(kv) {
      var id = kv[0], it = kv[1], len = String(it.data || '').length;
      if (_isNetDevice(it.deviceId) || _isLanDevice(it.deviceId)) return;
      if (it.meta && (it.meta.dst || it.meta.fwd || it.meta.type === 'fenix')) return;
      if (_normId(self._resolveNexoId(it.deviceId)) !== nx) return;
      if (!lanOk && !_netArchivo(net, nx, { len: len, tope: NET_MAX_B64_BYTES })) return; // 07-12 (C1): «¿lleva internet este archivo?» lo decide elegir.js
      self._fileStartQueue.delete(id);
      _notaCamb(self, { ej: 'cola', nx: nx, id: id, de: it.deviceId, a: lanOk ? 'lan' : 'net', causa: _causaSubida(why), tipo: 'archivo', pct: 0, desde: 'cero' }); // Grande 17 E1
      console.log('[BleAckSystem] sendFile ' + id + ' esperaba en la cola del Bluetooth ocupado: ' + (lanOk ? 'Wi-Fi' : 'internet') + ' listo con ' + nx + ' (' + (why || 'repaso') + '): sale ya por ahí');
      self._startQueued((lanOk ? 'lan:' : 'net:') + nx, id, it.data, it.meta, it.waiters);
      moved++;
    });
    return moved;
  },
};
