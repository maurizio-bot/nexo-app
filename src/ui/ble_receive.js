import { presenciaRecibe, presenciaSabe } from './presencia_viva.js'; // D-10
import { rxClave } from '../core/id_autor.js';
import { rxApunta, rxTrasGuardar, rxMarca, rxTandaCaja, rxTandaFin, rxTandaEspera, rxTandaListo, rxConfirma, rxHecho, rxSiLoTengo } from './rx_disco.js'; // S-29, F-73
import { lateTs } from '../core/late_ts.js'; // F-11a
import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { _hasNativeMethod, _normId, _msgIdOk, _isBLEContact, _isControlPacket, _isProtocolShaped, _normMac, _getContactByDeviceId, _getContactByUUID, _getBLEContacts, _saveBLEContacts, _vaultGetOrCreateContact, _chatKind, _vaultAppendMessage, _messagePreview, _safeDispatchEvent } from './ble_helpers.js';
import { nfVale } from './sello_nombre.js';
import { e2eOpenAnon } from '../vault/e2e_crypto.js';
import { diagNotePeerBuild } from './diag_state.js';
import { e2eAnyEncrypted, e2eOpenText, e2eOuterAd } from '../vault/e2e_proto.js';
import { blobPointerIn, citaIn } from '../net/blob_mailbox.js';
import { parseGroupEnvelope, groupAttachment, pideGrupos, claveEspera } from './groups.js'; import { sinLocales } from './ble_ack_shared.js';
import { parseCallSignal } from './calls.js';
import { parseGroupCallSignal, isGroupCallEnvelope } from './group_call.js';
import { vaultBorradoPorMi } from '../vault/vault_manager.js';
import { vaultEarlyTombstoned } from '../vault/vault_early_acts.js';
import { isBlocked, isGroupWire, msgWhileBlocked, dejaId } from './bloqueo.js'; import { meEscribe, sinMi } from './sin_mi.js'; import { evidLlega, evidPerdido } from './evidencia.js'; // F-90, F-91
import { fxRevoked } from '../fenix/fenix_rev.js'; // Fénix fase 3: «No fue él»
// 01-12 (cuadre de transporte, diag_cuadre.js): por qué camino llegó (el prefijo del deviceId)
function _rxVia(dev) { var d = String(dev || ''); return /^net:/.test(d) ? 'internet' : /^lan:/.test(d) ? 'wifi' : /^wd:/.test(d) ? 'wifi-direct' : d ? 'bluetooth' : '?'; }
// 3069: ¿texto cifrado del protocolo 2 en una sesión ya hecha? (cabecera de 3 o 4 campos: no es un primer mensaje X3DH)
function _e2Established(packed) {
  if (typeof packed !== 'string' || packed.indexOf('E2:') !== 0) return false;
  var hs = packed.substring(3).split(':')[0];
  return hs.split('.').length < 5; // 4 = con época poscuántica (SEG-PQ1)
}

// Métodos de BLE_MESSAGE_METHODS: RECEPCIÓN: lo que entrega el nativo (paquetes, textos, señales) y su reparto.
// Reestructuración 15-11: movidos TAL CUAL desde ble_messages.js, que los une en BLE_MESSAGE_METHODS.
export const BLE_RECEIVE_METHODS = {

  _setupNativePayloadListener() {
    if (!this.nativePlugin) return;
    if (!_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    if (this._nativePayloadListener) { try { this._nativePayloadListener.remove(); } catch (e) {} }
    var self = this;
    // v6.2.0: paso previo en orden (cadena de promesas): descifra textos cortos E2E y atiende 'kx'
    this._payloadChain = Promise.resolve();
    this._nativePayloadListener = this.nativePlugin.addListener('onPayloadReceived', function(data) {
      var tanda = rxTandaCaja(self, data); // F-73
      self._enCola(data, '');
      if (data && data.caja > 0 && tanda) rxTandaFin(tanda).then(function(ok) { if (ok) rxConfirma(self.nativePlugin, { caja: data.caja }); }); // F-73: el último del buzón
    });
    // #dueño 04-11: el nativo avisa cuando SUELTA un mensaje por un enlace BT muerto/atascado (~6 s sin poder escribir).
    // En vez de seguir martillando el BT, se re-rutea al toque por internet/Wi-Fi (regla «internet antes que un BT muerto»).
    if (this._nativeWriteDroppedListener) { try { this._nativeWriteDroppedListener.remove(); } catch (e) {} }
    this._nativeWriteDroppedListener = this.nativePlugin.addListener('onWriteDropped', function(d) {
      if (d && d.mac && typeof self._markBleDead === 'function') self._markBleDead(d.mac, { alive: d.alive === true, rxAgoMs: d.rxAgoMs }); // 06-12 (hallazgo 4)
    });
  },

  /** Lo recibido, en orden y de uno en uno. F-292: los textos cifrados seguidos de contactos míos se ABREN sin esperar a que el anterior esté guardado
   *  en el disco (e2e_ratchet los guarda juntos) y se ENTREGAN igual, en orden y ya guardados. Cualquier otro paquete espera a que acabe todo. */
  _enCola(data, por) {
    var self = this, fin0 = self._payloadChain || Promise.resolve(), ult = self._ultTexto, crudo = String((data && data.content) || '');
    var texto = crudo.length < 20000 && /^\{"v":1,"type":"chat"/.test(crudo) && crudo.indexOf('"E2:') > 0 && crudo.indexOf('\\"sx\\"') < 0 && !!self.localNexoId && _normId((/"to":"([^"]+)"/.exec(crudo) || [0, self.localNexoId])[1]) === _normId(self.localNexoId) && _isBLEContact(_normId((/"from":"([^"]+)"/.exec(crudo) || [])[1]));
    var abre = (texto && ult && ult.fin === fin0 ? ult.abre : fin0).then(function() { var p = Promise.resolve(self._prePayload(data)); p.catch(function() {}); return { p: p }; });
    abre.catch(function() {});
    var fin = fin0.then(function() { return abre; }).then(function(x) { return x.p; })
      .then(function(d) { if (d) self._handlePayload(d); })
      .catch(function(e) { console.warn('[BLEInterface] Error procesando paquete' + por + ':', e && e.message); });
    self._ultTexto = texto ? { fin: fin, abre: abre.then(function() {}, function() {}) } : null;
    self._payloadChain = fin;
  },

  _prePayload(data) {
    var self = this;
    // La última vez que la app recibió algo por cada enlace Bluetooth (solo para saber si una transferencia sigue viva:
    // ble_ack.hasActiveTransfer; la vida del enlace, el tope y los repetidos son del nativo: fase 2 de Bluetooth)
    if (data && data.deviceId && !/^(lan|net)/i.test(data.deviceId) && self._heardAt) self._heardAt.set(data.deviceId, Date.now());
    // #dueño 04-11: recibir algo por un enlace BT es prueba de que está vivo → se quita el cooldown de «muerto» (vuelve a elegible)
    if (data && data.deviceId && !/^(lan|net)/i.test(data.deviceId) && typeof self._clearBleDeadOnRecv === 'function') self._clearBleDeadOnRecv(data.deviceId);
    // Ronda 2753: trozo binario (el nativo trae la cabecera y los datos en base64): se rehace el trozo JSON de siempre
    if (data && typeof data.bin === 'string') {
      var bh = String(data.content || '');
      if (bh.charAt(0) !== '{' || bh.charAt(bh.length - 1) !== '}' || !/^[A-Za-z0-9+/]*={0,2}$/.test(data.bin)) return Promise.resolve(null);
      var full = bh.slice(0, -1) + (bh.length > 2 ? ',' : '') + '"d":"' + data.bin + '"}';
      // Diagnóstico: una línea por transferencia (no por trozo)
      var bm = (bh.match(/"m":"([^"]+)"/) || [])[1];
      if (bm && self._binSeen !== bm) { self._binSeen = bm; console.log('[BIN] Llegan trozos binarios de ' + bm); }
      data = Object.assign({}, data, { content: full, data: full, bin: undefined });
    }
    var raw = (data && (data.content || data.data || data.message) || '').trim();
    if (raw.charAt(0) !== '{') return Promise.resolve(data);
    if (data && typeof self._appOida === 'function') self._appOida(data.deviceId, raw); // F-210
    // F-ROTID2: sin mi ID aún (recién abierta, almacén lento) no se sabe si lo que lleva destino es para mí: lo mío se tomaba por ajeno y se
    // guardaba para reenviarlo. Se espera a tenerlo (lo demás de la cola va detrás, en orden)
    if (!self.localNexoId && self._nexoIdP && !(data && data._sinId) && /"(to|dn|dt)":"nx|"type":"(r[tqp]|ig)"/i.test(raw))
      return self._whenLocalId().then(function() { return self._prePayload(Object.assign({}, data, { _sinId: true })); });
    if (raw.indexOf('"type":"ni"') >= 0) {
      var pni = null;
      try { pni = JSON.parse(raw); } catch (e) {}
      if (pni && pni.type === 'ni') { self._wrongPeer(data.deviceId, pni.from, pni.x); return Promise.resolve(null); }
    }
    // Ronda 2764 (informe del dueño: lo que la tablet mandaba al S24 sonaba y avisaba en el Vivo): un paquete directo
    // lleva a quién va ('dn'); si no es para este teléfono no se procesa (ni aviso, ni ✓✓) y se le dice al otro ('ni')
    // para que corrija a quién tiene apuntada esta conexión
    if (raw.indexOf('"dn":"') >= 0) {
      var dnm = /"dn":"(nx[0-9a-z]{8})"/i.exec(raw), me0 = _normId(self.localNexoId);
      if (dnm && me0 && _normId(dnm[1]) !== me0) { self._notMine(data.deviceId, _normId(dnm[1])); return Promise.resolve(null); }
    }
    // 3288: canal rápido del Bluetooth para archivos medianos (l2_fast.js): control de una transferencia
    if (/"type":"l[qanx]"/.test(raw) && self.l2Fast) {
      var pl2 = null;
      try { pl2 = JSON.parse(raw); } catch (e) {}
      if (pl2 && self.l2Fast.handle(pl2, data.deviceId)) return Promise.resolve(null);
    }
    // B.2.10 (07-12): caminos nuevos (Wi-Fi Aware, punto de acceso local, Bluetooth clásico; caminos_nuevos.js): control de una transferencia
    if (/"type":"y[qankx]"/.test(raw) && self.caminos) {
      var pyc = null;
      try { pyc = JSON.parse(raw); } catch (e) {}
      if (pyc && self.caminos.handle(pyc, data.deviceId)) return Promise.resolve(null);
    }
    // E2 cambio de caminos (calidad_live.js): el otro me dice cómo ve un camino conmigo y qué caminos tiene
    if (raw.indexOf('"type":"cq"') >= 0 && self.calidad) {
      var pcq = null;
      try { pcq = JSON.parse(raw); } catch (e) {}
      if (pcq && pcq.type === 'cq') { try { self.calidad.onPeer(pcq, data.deviceId); } catch (e) {} return Promise.resolve(null); }
    }
    if (raw.indexOf('"type":"pv"') >= 0) { // D-10: escribiendo, en línea, última vez (sellado)
      var ppv = null;
      try { ppv = JSON.parse(raw); } catch (e) {}
      if (ppv && ppv.type === 'pv') { presenciaRecibe(ppv); return Promise.resolve(null); }
    }
    // Wi-Fi Direct: control de una transferencia (por Bluetooth)
    if (/"type":"w[qanfxsk]"/.test(raw) && self.wifiDirect) {
      var pw = null;
      try { pw = JSON.parse(raw); } catch (e) {}
      if (pw && self.wifiDirect.handle(pw, data.deviceId)) return Promise.resolve(null);
    }
    // Llamadas de voz (ronda 2758, calls.js): paquete de voz cifrado con la clave de la llamada
    if (/"type":"vf"/.test(raw) && (self.calls || self.gcall)) {
      var pv0 = null;
      try { pv0 = JSON.parse(raw); } catch (e) {}
      if (pv0 && pv0.type === 'vf') {
        // #128: primero a la llamada de GRUPO (onFrame devuelve true si el tramo es suyo); si no, a la 1-a-1
        if (self.gcall && self.gcall.onFrame(pv0, data.deviceId)) return Promise.resolve(null);
        if (self.calls) self.calls.onFrame(pv0, data.deviceId); // ronda 2768: y por dónde llegó
        if (self.calls2) self.calls2.onFrame(pv0, data.deviceId); // #220: la segunda llamada (cada una solo acepta los suyos, por id)
        return Promise.resolve(null);
      }
    }
    // Archivos grandes (ronda 2756, big_file.js): control de una transferencia
    if (/"type":"g[qanfr]"/.test(raw) && self.bigFiles) {
      var pg = null;
      try { pg = JSON.parse(raw); } catch (e) {}
      if (pg && self.bigFiles.handle(pg, data.deviceId)) return Promise.resolve(null);
    }
    // Dueño 13-11: puente a internet por un NEXO cercano (gw_link.js): lo de un teléfono sin internet o del que le presta el suyo
    if (raw.indexOf('"type":"ig"') >= 0 && self.net && self.net.gw) {
      var pgw = null;
      try { pgw = JSON.parse(raw); } catch (e) {}
      if (pgw && pgw.type === 'ig' && self.net.gw.handle(pgw, data.deviceId)) return Promise.resolve(null);
    }
    // Fénix: pingeo, borrado y petición de recuperación (directos, sin 'to'); 3148: registro de sucesión y veto ('fs'/'fv', ocultos);
    // fase 3 (06-12): aviso «recuperé mi cuenta» ('fa') y «No fue él» ('fn'). sealed = llegó en un sobre de Jump (no es «en persona»)
    // Seguridad 07-12: 'fe'/'fr'/'fk' = PIN de 1 guardián evaluado con su Keystore (fenix_oprf.js)
    // SEG-0 (22-12): faltaban 'fc'/'fy'/'fw' (pregunta «¿eres tú?», «sí» y llave del veto) y 'fz' (la fe «con PIN»): se perdían aquí
    if (/"type":"(f[poqdsvanerkcywzt]|fq[crnp])"/.test(raw) && self.fenix) { // (S7a: fqc/fqr/fqn, el código de la petición)
      var pf = null;
      try { pf = JSON.parse(raw); } catch (e) {}
      if (pf && !pf.to && self.fenix.handle(pf, data.deviceId, { sealed: !!data.sealed, hp: Number(pf.hp) || 0 })) return Promise.resolve(null);
    }
    // v6.11.1: un puente con una build anterior (sin 'sx') reenvía el sobre como texto suyo ({type:'chat', payload:
    // {text: sobre}}): se saca el sobre y se trata como si hubiera llegado tal cual (abrir si es para mí; si no, Jump)
    if (raw.indexOf('\\"type\\":\\"sx\\"') >= 0) {
      var pw2 = null;
      try { pw2 = JSON.parse(raw); } catch (e) {}
      var wt = pw2 && pw2.type === 'chat' && !pw2.to && pw2.payload && typeof pw2.payload.text === 'string' ? pw2.payload.text : '';
      var wrapped = null;
      if (wt.charAt(0) === '{') { try { wrapped = JSON.parse(wt); } catch (e) {} }
      if (wrapped && wrapped.type === 'sx' && /^nx[0-9a-z]{8}$/i.test(wrapped.to || '')) {
        return self._prePayload(Object.assign({}, data, { content: wt, data: wt }));
      }
    }
    // v6.11.0: sobre sellado para este teléfono (remitente oculto a los puentes): se abre y se procesa lo de dentro
    if (raw.indexOf('"type":"sx"') >= 0) {
      var ps = null;
      try { ps = JSON.parse(raw); } catch (e) {}
      if (ps && ps.type === 'sx' && _normId(ps.to) === _normId(self.localNexoId)) {
        // v6.12.0: el puente que lo trajo espera confirmación de este salto (no ve qué hay dentro: puede ser una
        // confirmación o un kx, que no se confirman por su id); sin ella lo guardaba y reintentaba sin fin
        if (Number(ps.hp) > 0 && self.relay && self.relay.pasoMarca) self.relay.pasoMarca(data.deviceId); // F-120
        else if (self.relay && self.relay.esPaso && self.relay.esPaso(data.deviceId)) ps.hp = 1; // directo, sin saber que era yo: se confirma igual, sellado
        if (Number(ps.hp) > 0 && ps.msgId && self.relay) self.relay._sendCustody(data.deviceId, ps.msgId);
        if (Number(ps.hp) > 0) self._creditBridge(data.deviceId, ''); // 3323
        return e2eOpenAnon(ps.c).then(function(inner) {
          var ip = null;
          try { ip = JSON.parse(inner); } catch (e) {}
          if (!ip || typeof ip !== 'object') return null;
          if (Number(ps.hp) > 0 && self.relay && self.relay.pasoLlega) self.relay.pasoLlega(data.deviceId, ip.msgId, ps.msgId); // F-120
          if (Number(ps.hp) > 0) ip.hp = Number(ps.hp); // saltos del sobre (la confirmación vuelve por las rutas)
          // F-254: el nativo solo conoce el id del sobre (al azar) y avisaría otra vez a los 4 s: con la app viva, el aviso es el del mensaje de dentro
          if (ps.sh && ps.q !== 1) self._dropNotif(ps.msgId, ip.from || (ip.payload && ip.payload.senderNexoId) || '', true);
          var txt = JSON.stringify(ip);
          return self._prePayload(Object.assign({}, data, { content: txt, data: txt, sealed: true }));
        }).catch(function(e) { console.warn('[JUMP] Sobre sellado ilegible: ' + (e && e.message)); return null; });
      }
    }
    // Ronda 2768 (revisión de llamadas, seguridad): un mensaje sin cifrar lo puede escribir cualquier teléfono cercano
    // diciendo ser otro (el servidor Bluetooth acepta escrituras de cualquiera): se mostraba como suyo, sonaban llamadas
    // falsas y la voz salía cifrada con una clave del intruso. Desde la 2702 todo lo de un contacto va cifrado: lo que
    // dice ser de un contacto (o de alguien cuya clave tenemos) y no lo está, se descarta
    // Concierto (nativo, propuesta A): la ubicación que manda el NATIVO del buscado con su app dormida; la abre concierto.ccNativeLoc
    // (cifrada con MI clave del modo: si no cuadra, no pasa nada). No es un mensaje: no sigue.
    if (raw.length < 700 && raw.indexOf('"type":"ccl"') >= 0) {
      var pl = null;
      try { pl = JSON.parse(raw); } catch (e) {}
      if (pl && pl.type === 'ccl' && _normId(pl.to) === _normId(self.localNexoId) && typeof window !== 'undefined' && typeof window.__nexoCCLoc === 'function') { try { window.__nexoCCLoc(pl.from, pl.ccl); } catch (e) {} }
      if (pl && pl.type === 'ccl') return Promise.resolve(null);
    }
    // 06-12 (seguridad): «cifrado» = el TEXTO tiene la forma del cifrado (lo comprueba e2eAnyEncrypted y luego se descifra), no que el
    // paquete lleve «E1:»/«E2:» en cualquier parte: un texto en claro con «E2:» dentro se saltaba esta comprobación (prueba e2efalso.js)
    if (raw.indexOf('"type":"chat"') >= 0) {
      var pc = null;
      try { pc = JSON.parse(raw); } catch (e) {}
      if (pc && pc.payload && typeof pc.payload.text === 'string' && e2eAnyEncrypted(pc.payload.text)) pc = null;
      var claimed = pc && pc.type === 'chat' && pc.payload ? _normId(pc.from || pc.payload.senderNexoId || '') : '';
      if (claimed && claimed === _normId(self.localNexoId)) { console.warn('[E2E] Mensaje sin cifrar que dice ser mío: descartado'); return Promise.resolve(null); } // D-2 // i18n-ok: registro
      // 06-12 (group_sobre.js): salvo el de dentro del sobre de un grupo, ya comprobado con la firma de quien lo manda
      if (claimed && self._isKnownSender(claimed) && !(data.grpSobre && data.source === 'net')) {
        console.warn('[E2E] Mensaje sin cifrar que dice ser de ' + claimed + ': descartado');
        return Promise.resolve(null);
      }
    }
    var jump = /"to":"nx/i.test(raw) || /"type":"r[tkqp]"/.test(raw);
    if (!jump && raw.indexOf('"type":"kx"') < 0 && raw.indexOf('"type":"nq"') < 0 && raw.indexOf('E1:') < 0 && raw.indexOf('E2:') < 0) return Promise.resolve(data);
    var p;
    try { p = JSON.parse(raw); } catch (e) { return Promise.resolve(data); }
    // Jump: rutas, custodia y paquetes de paso hacia otro teléfono
    if (jump && p && /^r[tqp]$/.test(p.type || '') && /^nx[0-9a-z]{8}$/i.test(p.from || '') && p.pa !== 1 && !(self.relay && self.relay.esPaso && self.relay.esPaso(data.deviceId))) self._kickPeer(data.deviceId, p.from); // F-120: un nombre de paso no dice de quién es el enlace
    if (jump && self.relay && self.relay.intercept(p, raw, data.deviceId)) return Promise.resolve(null);
    var viaRelay = !!(p && p.to && Number(p.hp) > 0);
    // 3323 (reciprocidad del puente): un paquete para mí que llegó con saltos por el enlace de otro NEXO = ese NEXO me hizo de puente
    if (viaRelay && _normId(p.to) === _normId(self.localNexoId)) self._creditBridge(data.deviceId, p.from || p.fromNexoId);
    if (p && p.type === 'kx') {
      if (viaRelay) {
        // Clave pedida por otro teléfono: solo se acepta si aún no hay ninguna (un puente no puede
        // cambiar una clave ya conocida)
        // Seguridad 07-12: con la firma del kx comprobada (una firma falsa no fija nada)
        var kxR = self._kxKeyStep(p, true).then(function() { if (p.from && p.b2) self._notePeerBundle(p.from, p.b2); });
        if (p.ss && p.from) self._noteSealPeer(p.from);
        if (p.from && p.pv === 1) presenciaSabe(p.from, true); // D-10: un puente enciende la marca, nunca la quita
        if (p.nt && p.from) self._noteNetPeer(p.from);
        if (p.from && p.bd) diagNotePeerBuild(p.from, p.bd); // 3020: su build, para el diagnóstico
        if (p.from) self._pqHave.set(_normId(p.from), Number(p.ph) || 0);
        if (p.rq) self._sendKxRouted(p.from, false);
        return kxR.then(function() { return null; }, function() { return null; });
      }
      // F-120: por un enlace de paso, un desconocido (una versión anterior) dice quién es sin que nadie se lo pregunte: el enlace sigue siendo de
      // paso y no se le contesta quién soy. A un contacto, a quien lo pregunta y a quien yo se lo pregunté, como siempre
      if (self.relay && self.relay.esPaso && (self.relay.esPaso(data.deviceId) || (self.relay.pasoCalla && self.relay.pasoCalla(data.deviceId)))) {
        // F-124: con internet prestado en marcha, pasoAbre se niega: a quien solo pregunta se le trata igual que si no hubiera preguntado; un
        // contacto sigue abajo, a que se compruebe que es él
        if (!((p.rq || _isBLEContact(p.from) || self.relay._agregando() || self.relay._preguntando(data.deviceId)) && self.relay.pasoAbre(data.deviceId)) && !_isBLEContact(p.from)) {
          if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && typeof self._noteKxPeer === 'function') { self._noteKxPeer(data.deviceId, p); if (self.relay.pasoDice) self.relay.pasoDice(data.deviceId, p.from); }
          return Promise.resolve(null);
        }
      }
      // Seguridad 07-12 (punto 1): la clave del kx, con su firma comprobada (proponer un cambio de clave exige un kx firmado y reciente)
      var kxKey0 = /^nx[0-9a-z]{8}$/i.test(p.from || '') ? self._contactKey(p.from) : null; // S4: la clave que YA tenía (antes de este kx)
      var kxSt = self._kxKeyStep(p, false).catch(function() { return 'bad'; }), kxKey = kxSt;
      if (p.from && p.pk && self.fenix && self.fenix.ent) self.fenix.ent.onKx(p.from, p.pk, data.deviceId); // 3148: llave vieja tras una sucesión
      if (p.from && !data.sealed && self.fenix && self.fenix.aviso) self.fenix.aviso.noteKx(p.from, data.deviceId, p.rd); // Fénix fase 3: qué teléfono es
      if (p.from && p.b2) kxKey = kxKey.then(function() { return self._notePeerBundle(p.from, p.b2); }).catch(function() {});
      // Ronda 2764: el kx dice quién está al otro lado de esta conexión: si la tenía apuntada como de otro, se corrige
      // (solo si su clave es la que conozco de él: un impostor no se lleva lo de otro)
      // S4 (seguridad 3341, N10/P-5): el kx solo DICE quién es (su clave pública la conoce cualquiera). Con clave ya conocida no se apunta
      // nada: el nativo lo prueba (lp firmado con la pareja) y lo apunta la vista del enlace (_linkProof). Sin clave (primer contacto o un
      // NEXO que no es contacto): como antes, pero solo con la firma comprobada (una firma falsa no apunta nada).
      if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && !kxKey0) kxSt.then(function(st) {
        if (st === 'bad') return;
        // Asociar la dirección (un teléfono que se conectó a nosotros y no es contacto no tenía mapeo)
        if (p.pk && self._linkClaim(data.deviceId, p.from, 'kx')) self._kickPeer(data.deviceId, p.from);
        // Ronda 2755: si era un NEXO anónimo (código rotativo), ya se sabe quién es
        if (self.relay && typeof self.relay.identify === 'function') self.relay.identify(data.deviceId, p.from);
      });
      else if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && p.pk && kxKey0 === p.pk) self._linkClaim(data.deviceId, p.from, 'kx');
      if (p.j && self.relay) self.relay.markCapable(p.from);
      // Ronda 2764: su nombre (el anuncio no lo trae: salía "Unknown"); solo si el que tengo es genérico
      if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && typeof p.nm === 'string' && p.nm.trim()) self._notePeerName(p.from, p.nm);
      // 3012: quién dijo ser (aunque «Agregar» esté cerrado ahora: al abrirlo sale sin esperar otro kx)
      if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && !_isBLEContact(p.from) && typeof self._noteKxPeer === 'function') self._noteKxPeer(data.deviceId, p);
      // Ronda 2764: con "Agregar" abierto, un NEXO cercano que no es contacto (se identificó con su kx) sale en la lista
      if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && !_isBLEContact(p.from) && Date.now() < (self._visibleUntil || 0) && !/^(lan|net)/i.test(String(data.deviceId)))
        self.onDeviceFound({ id: data.deviceId, name: typeof p.nm === 'string' ? p.nm.substring(0, 40) : '', rssi: -60, nexoId: String(p.from).toUpperCase(), kx: true }); // 3184: kx = dijo quién es (se dibuja al momento)
      if (p.from && p.rs) self._noteRestored(p.from, p.pk, p.rs, p.rsg);
      if (p.fx && p.from) self._noteFenixPeer(p.from, data.deviceId, Number(p.fx) || 1);
      if (p.fo && p.from && self.fenix && typeof self.fenix.notaOprf === 'function') self.fenix.notaOprf(p.from, p.fo);  // seguridad 07-12
      if (p.from && typeof self._noteMediaCaps === 'function') self._noteMediaCaps(p.from, Number(p.md) || 0); // M2: ¿muestra AVIF?
      if (p.ss && p.from) self._noteSealPeer(p.from);
      if (p.from && !p.nk) presenciaSabe(p.from, p.pv === 1); // D-10
      if (p.nt && p.from) self._noteNetPeer(p.from);
      if (p.from && p.bd) diagNotePeerBuild(p.from, p.bd); // 3020: su build, para el diagnóstico
      if (self.ackSystem && /^nx[0-9a-z]{8}$/i.test(p.from || '') && typeof self.ackSystem.markAckBatch === 'function') self.ackSystem.markAckBatch(p.from, p.ab === 1); // esperas eternas, punto 4
      if (self.ackSystem) self.ackSystem.markBin(data.deviceId, !p.bf); // ronda 2753: trozos binarios (una build anterior no los entiende)
      // (3012: un kx «ligero» —lt— o contestado por el nativo con la app dormida —nk— no dice nada de lo poscuántico: no se toca)
      if (/^nx[0-9a-z]{8}$/i.test(p.from || '') && !p.lt && !p.nk) self._pqHave.set(_normId(p.from), Number(p.ph) || 0);
      // v6.11.1: ¿este vecino reenvía sobres 'sx' bien? (las builds anteriores los envolvían como texto suyo)
      if (/^nx[0-9a-z]{8}$/i.test(p.from || '')) { if (p.ss) self._sxHops.add(_normId(p.from)); else self._sxHops.delete(_normId(p.from)); }
      if (p.wd && self.wifiDirect) { self.wifiDirect.markPeer(p.from); if (!p.nk && _normId(self._macToNexoId.get(_normMac(data.deviceId)) || '') === _normId(p.from)) { self.wifiDirect.notePeerWifi(p.from, !p.wo); if (!p.lt) self.wifiDirect.tarjeta.entiende(p.from, p.wp === 1); } } // 01-12: wo = su Wi-Fi apagado
      else if (self.wifiDirect) self.wifiDirect.unmarkPeer(p.from); // ya no lo anuncia (p.ej. sin permiso)
      if (self.bigFiles) { if (p.bg) self.bigFiles.markPeer(p.from); else self.bigFiles.unmarkPeer(p.from); self.bigFiles.markL2(p.from, !!p.l2); if (!p.nk) self.bigFiles.markPipe(p.from, !!p.bp); } if (self.l2Fast) self.l2Fast.markPeer(p.from, !!p.l2p); // archivos grandes (2756; L2CAP 2758)
      if (!p.nk) { self._suBanda = self._suBanda || new Map(); if (p.wb === 2 || p.wb === 5 || p.wb === 6) self._suBanda.set(_normId(p.from), p.wb); else self._suBanda.delete(_normId(p.from)); } // F-252
      if (self.caminos && !p.nk) self.caminos.onKx(p); // B.2.10: qué caminos nuevos tiene (aw / hs / rf); el del nativo con la app dormida (nk) no dice nada nuevo
      // Responder con el nuestro (cada lado sabe así que el otro entiende Jump; máx. 1 cada 15 s)
      // (3012: a «solo dime quién eres» —id— se contesta ligero; el completo va al agregar o al escribirse)
      // y a una RESPUESTA ligera (lt) o del nativo con la app dormida (nk) no se le contesta nada: ya se sabe lo que hacía falta
      // (03-12: ni a una respuesta completa, rp: con MTU 23 los dos se contestaban en bucle sin fin; ble_keys.js `_sendKx`)
      if (p.rq || (p.j && !p.lt && !p.nk && !p.rp)) self._sendKx(data.deviceId, false, !!p.rq, !!(p.rq && p.id), true);
      // Seguridad 07-12 (código rotativo v2): tras comprobar la clave (kx firmado), su llave si es contacto aceptado y, si no tiene
      // la mía de ahora, se le manda en un kx ligero (solo si no se le acaba de contestar arriba)
      var answered = !!(p.rq || (p.j && !p.lt && !p.nk && !p.rp)), devR = data.deviceId;
      return kxKey.then(function() {
        if (typeof self._ridNoteKx !== 'function') return null;
        return self._ridNoteKx(p).then(function(need) { if (need && p.r2 && !answered) self._sendKx(devR, false, false, true, true); return null; }, function() { return null; });
      });
    }
    // 3207: solicitud de contacto de cerca (o su respuesta): solo por un enlace directo, nunca de paso por otro teléfono
    if (p && p.type === 'nq') { if (!viaRelay && typeof self._onNearReq === 'function') self._onNearReq(data.deviceId, p); return Promise.resolve(null); }
    if (viaRelay) data = Object.assign({}, data, { viaRelay: true, relayOrigin: _normId(p.from) });
    if (p && p.v === 1 && p.type === 'chat' && p.payload && e2eAnyEncrypted(p.payload.text)) {
      var sender = p.from || p.payload.senderNexoId;
      // Ronda 2758: lo que llega al abrir la app (buzón de la app cerrada, eventos retenidos) puede llegar antes de
      // cargar el NEXO ID propio, que va en los datos autenticados: sin esperar, el descifrado fallaba y se perdía
      return self._whenLocalId().then(function(yo) {
        if (!yo) throw Object.assign(new Error('aún sin el Nexbeat ID propio'), { code: 'SIN_ID' }); // i18n-ok: registro
        return e2eOpenText(sender, p.payload.text, e2eOuterAd(sender, yo, p.msgId));
      }).then(function(r) {
        var v = self._checkSender(sender, r.senderKey, r.proto);
        if (v === 'drop') return null;
        if (p.ss && v === 'ok') self._noteSealPeer(sender); // v6.11.1: lo dice dentro de un mensaje que descifra bien
        if (p.nt && v === 'ok') self._noteNetPeer(sender);  // v6.13.0: idem, internet por relés
        // Del sobre se queda solo lo que hace falta; el contenido (adjuntos incluidos) es el de dentro del cifrado y el id, el suyo.
        // `e2e` es para quien lo lea después; la marca que vale es out.e2eOk, que no viaja por el aire
        p = { v: 1, type: 'chat', from: p.from, to: p.to, hp: p.hp, ts: p.ts, seq: p.seq, msgId: p.msgId, payload: { text: r.text, e2e: true, senderNexoId: p.payload.senderNexoId, senderName: p.payload.senderName }, nf: p.nf };
        // Auditoría 23-11 (G-F1): el mensaje es de quien lo cifró (la clave comprobada arriba es la de `sender`), no de quien diga
        // `payload.senderNexoId`: un contacto con su propia sesión ponía ahí el NEXO ID de OTRO y el mensaje se guardaba en el chat
        // de ese otro, a su nombre (y en grupos saltaba «solo admins escriben» y editaba/eliminaba lo ajeno). Se descarta.
        if (p.from && p.payload.senderNexoId && _normId(p.payload.senderNexoId) !== _normId(p.from)) {
          console.warn('[E2E] Mensaje de ' + p.from + ' que dice ser de ' + String(p.payload.senderNexoId).substring(0, 12) + ': descartado');
          return null;
        }
        if (p.from) p.payload.senderNexoId = p.from;
        var out = Object.assign({}, data);
        out.e2eSenderKey = r.senderKey; // si el remitente aún no es contacto, se guarda al crearlo
        out.e2eProto = r.proto;
        out.e2eOk = true; // 06-12 (seguridad): descifrado de verdad aquí. `payload.e2e` lo puede poner quien manda: no se mira
        out.content = out.data = JSON.stringify(p);
        // Clave distinta de la conocida: retenido (sin mostrar ni confirmar) hasta que el usuario decida
        if (v === 'hold') { self._quarantine(sender, function() { self._handlePayload(out); }, p.msgId, { t: 'm', a: [out], sk: r.senderKey }); return null; }
        return out;
      }).catch(function(e) {
        // Reintento de uno ya descifrado (tras reiniciar no queda el texto): confirmarlo si se guardó
        if (e && e.code === 'DUP') { var vuelta = viaRelay ? _normId(p.from) : null; if (isBlocked(_normId(sender))) { evidPerdido(sender, p.msgId, p.ts).catch(function() {}); self._ackIfStored(data.deviceId, sender, p.msgId, vuelta); return null; }
          // F-230: si no está guardado, esa copia ya no se abre: se le pide otra (antes, callado: el otro la reenviaba horas)
          rxSiLoTengo(self, sender, p.msgId, function(ok) { if (ok && p.msgId && self.ackSystem) self.ackSystem.sendAck(data.deviceId, p.msgId, vuelta); }); return null; }
        // F-ROTID2: sin mi ID no se puede abrir: no se da por visto (el buzón del teléfono lo conserva y el otro lo repite)
        if (e && e.code === 'SIN_ID') { console.warn('[E2E] ' + p.msgId + ' espera: ' + e.message); rxMarca(self, p.msgId, false, sender); return null; }
        console.warn('[E2E] No se pudo descifrar un mensaje de ' + (p.from || '?') + ': ' + (e && e.message));
        // 3069: desatasco (resync.js): se apunta para pedírselo otra vez; si era de una sesión ya hecha, puede ser un atasco
        if (typeof window.NEXO_resyncNote === 'function' && e && (e.code === 'DESYNC' || (e.code === 'BAD' && _e2Established(p.payload.text)))) window.NEXO_resyncNote(sender, p.msgId, e.code);
        return null;
      });
    }
    return Promise.resolve(data);
  },

  // El NEXO ID propio (se carga al arrancar); como mucho 20 s
  _whenLocalId() {
    var self = this;
    if (self.localNexoId) return Promise.resolve(self.localNexoId);
    return new Promise(function(resolve) {
      var n = 0;
      (function wait() { if (self.localNexoId || ++n > 400) resolve(self.localNexoId); else setTimeout(wait, 50); })();
    });
  },

  // Fase B/C (2969/2971), 3177: ¿es un PUNTERO a un archivo del buzón de relés (adjunto con payload 'ptr', 1-a-1 o DENTRO de un sobre de
  // GRUPO)? Entonces se baja, verifica y descifra ANTES de guardar/mostrar/confirmar (_blobPointerReceived) y devuelve true. Una sola
  // función para los dos caminos por los que llega un mensaje: los cortos (_handlePayload) y los textos largos por trozos
  // (ble_ack_resume._dispatchChunkedMessageComplete). 3177 (prueba de ciudad 17-11): el sobre de grupo con puntero es largo (~700 letras)
  // y por Bluetooth llega por trozos; ese camino no miraba el puntero y guardaba la foto rota (contenido 'ptr', 2 bytes) sin bajarla.
  // En el grupo el sobre se valida como un mensaje de grupo normal (miembro, grupo conocido); al completar se reinyecta el sobre con el
  // adjunto entero (el adjunto va como texto DENTRO del sobre: sus comillas llegan escapadas, por eso no se busca '"ptr"' literal).
  _routeBlobPointer(deviceId, senderUUID, messageId, content, ctrl, data, ackTo) {
    var self = this;
    if (!senderUUID || !messageId || typeof content !== 'string' || (data && data._blobResolved)) return false;
    var ptrAtt = blobPointerIn(content, ctrl);
    if (ptrAtt) { self._blobPointerReceived(deviceId, senderUUID, messageId, ptrAtt, data, ackTo); return true; }
    if (content.indexOf('"nexo_grp"') >= 0 && content.indexOf('ptr') >= 0) {
      var genvP = parseGroupEnvelope(content), gatt = genvP ? blobPointerIn(genvP.c) : null;
      if (gatt) {
        // 07-12: con la lista de grupos aún sin leer, se atiende al leerla (como en _handlePayload)
        if (self.groups && self.groups.loaded === false && typeof self.groups.whenLoaded === 'function') { self.groups.whenLoaded(rxClave(senderUUID, messageId), function() { self._routeBlobPointer(deviceId, senderUUID, messageId, content, ctrl, data, ackTo); }); return true; }
        var grpP = self.groups ? self.groups.receive(genvP, senderUUID, messageId) : null;
        if (!grpP && self.groups && self.groups.espera) { if (data && data._hecho) data._hecho(false); return true; } // F-220: su ✓✓, con el archivo bajado
        if (!grpP) { console.warn('[GROUP] Sobre de grupo con puntero descartado (de ' + senderUUID + ')'); if (data && data._hecho) data._hecho(true); return true; }
        self._blobPointerReceived(deviceId, senderUUID, messageId, gatt, data, ackTo, genvP);
        return true;
      }
    }
    return false;
  },

  _handlePayload(data) {
    var self = this;
    (function() {
      try {
        var deviceId = data.deviceId || '';
        if (!deviceId) return;
        self._heardAt.set(deviceId, Date.now());
        // paso 3: oírle por internet o por el Wi-Fi es evidencia de vida: si su Bluetooth estaba «congelado», deja de estarlo
        if (/^(lan|net)/i.test(deviceId)) { try { self._linkAlive(self._macToNexoId.get(_normMac(deviceId)) || String(deviceId).replace(/^(lan|net):?/i, '')); } catch (eAl) {} }
        try {
          var raw0 = (data.content || data.data || '').trim();
          if (raw0.charAt(0) === '{') {
            var p0 = JSON.parse(raw0);
            var from0 = p0.fr || p0.fromNexoId || p0.from || (p0.payload && p0.payload.senderNexoId) || '';
            // Jump: lo que llega por otro teléfono no es del dueño de esta dirección
            var passing = data.viaRelay || p0.dt || (p0.to && Number(p0.hp) > 0);
            // Ronda 2768 (seguridad): el primer trozo sin cifrar de un texto largo o un archivo que dice ser de un
            // contacto lo escribió otro (se descarta al juntarse): no apunta esta conexión como suya
            var plainChunk = (p0.t === 'c' || p0.t === 'f') && typeof p0.d === 'string' && !/^E[12]:/.test(p0.d) && self._isKnownSender(from0);
            if (!passing && !plainChunk && /^nx[0-9a-z]{8}$/i.test(from0) && !(self.relay && self.relay.esPaso && self.relay.esPaso(deviceId))) self._kickPeer(deviceId, from0);
          }
        } catch (kickErr) {}
        var source = data.source || 'unknown';
        if (source !== 'gatt_server' && source !== 'gatt_client' && source !== 'broadcast') source = 'gatt_client';
        var messageId = null, senderName = null, senderUUID = null, nomSello = '', suNombre = '';
        var content = data.content || data.data || data.message || '';
        var trimmedContent = (content || '').trim();
        // v6.9.1: paquete dañado (JSON roto o un trozo suelto de otro mensaje): se descarta. Antes se mostraba en
        // el chat como "mensaje de código" (lo que llega por Bluetooth es siempre JSON completo)
        var c0 = trimmedContent.charAt(0);
        if (c0 === '"' || (c0 === '{' && !_isProtocolShaped(trimmedContent))) {
          console.warn('[BLEInterface] Paquete dañado descartado (' + trimmedContent.length + ' car.)');
          return;
        }
        if (_isControlPacket(trimmedContent)) { // F-209: todo lo interno, de quien sea, acaba aquí
          if (self.ackSystem) {
            var fragmentHandled = self.ackSystem.processIncomingFragment({ deviceId: deviceId, content: trimmedContent, ts: data.timestamp, entero: data.entero === true, at: data.rxAt, medio: data.medio === true });
            if (fragmentHandled) return;
          }
          // (el ping/pong de la app ya no existe —paso 2 de la fase 2 de Bluetooth: la prueba de vida es del nativo—; uno que
          // llegue de una build anterior es protocolo y se descarta aquí, sin contestar)
          return;
        }
        if (self.ackSystem) {
          var fragmentHandled = self.ackSystem.processIncomingFragment({ deviceId: deviceId, content: content, ts: data.timestamp, entero: data.entero === true, at: data.rxAt, medio: data.medio === true });
          if (fragmentHandled) return;
        }
        var ctrl = null;
        try { if (content && content.charAt(0) === '{') ctrl = JSON.parse(content); } catch (e) { ctrl = null; }

        var isControl = false; // (lo interno ya salió arriba; una acción del chat lo pone abajo)
        var msgSeq = 0;
        if (content.charAt(0) === '{' || (data.data && data.data.charAt(0) === '{')) {
          try {
            var json = JSON.parse(data.data || content || '{}');
            if (json.msgId) messageId = json.msgId;
            if (json.messageId) messageId = json.messageId;
            // Auditoría 23-11 (I-X1): el id lo elige quien manda y acaba en atributos de la burbuja: solo letras, números y _ . : -
            if (messageId && !_msgIdOk(messageId)) { console.warn('[BLE_RECV] Mensaje con id no válido: descartado'); return; }
            if (typeof json.seq === 'number') msgSeq = json.seq;

            if (json.v === 1 && json.type === 'chat' && json.payload) {
              if (typeof json.payload.text === 'string') content = json.payload.text;
              if (json.payload.senderName) { senderName = json.payload.senderName; nomSello = json.nf; suNombre = json.payload.senderName; }
              if (json.payload.senderNexoId) senderUUID = json.payload.senderNexoId;
              if (!messageId && json.msgId) messageId = json.msgId;
            } else {
              if (json.payload) {
                if (json.payload.senderName) senderName = json.payload.senderName;
                if (json.payload.text) content = json.payload.text;
                if (json.payload.senderNexoId) senderUUID = json.payload.senderNexoId;
              }
              if (json.senderName) senderName = json.senderName;
              if (json.deviceName) senderName = json.deviceName;
              if (json.deviceUUID) senderUUID = json.deviceUUID;
              if (json.content) content = json.content;
              if (json.from && !senderUUID) senderUUID = json.from;
              if (!messageId && json.payload && json.payload.messageId) messageId = json.payload.messageId;
            }
          } catch (e) {}
        }
        if (!senderUUID) {
          var nd = _normMac(deviceId);
          senderUUID = self._macToNexoId.get(nd) || null;
        }
        if (!senderUUID) {
          var contactByDevice = _getContactByDeviceId(deviceId);
          if (contactByDevice) senderUUID = contactByDevice.nexoId || contactByDevice.deviceUUID;
        }
        // F-209: sin remitente comprobado no hay chat donde ponerlo: ni se ve, ni se guarda, ni avisa, ni cuenta (salía en el chat abierto)
        if (!_normId(senderUUID)) { console.warn('[BLE_RECV] Llega algo sin remitente: descartado (' + String(content || '').length + ' car.)'); return; } // i18n-ok: registro
        // D-2: nada de fuera es mío. Mi propio ID es el chat de mis notas: sin esto, cualquiera cerca podía escribir o borrar en ellas
        if (!isControl && senderUUID && _normId(senderUUID) === _normId(self.localNexoId)) { console.warn('[E2E] Llega algo que dice ser mío: descartado sin guardar'); return; } // i18n-ok: registro
        // Ronda 2768 (seguridad): un mensaje de un contacto que no llegó cifrado lo escribió otro (ver _prePayload): ni se
        // guarda, ni se muestra, ni cambia la dirección del contacto (antes la pasaba a la del intruso)
        // (06-12: o lo de dentro del sobre de un grupo, ya comprobado con la firma de quien lo manda: group_sobre.js)
        if (!isControl && senderUUID && self._isKnownSender(senderUUID) && data.e2eOk !== true && !(data.grpSobre && data.source === 'net')) {
          console.warn('[E2E] Mensaje sin cifrar atribuido a ' + _normId(senderUUID) + ': descartado (tipo ' + String((ctrl && (ctrl.type || ctrl.t)) || '?').substring(0, 20) + ', ' + String(content || '').length + ' car., por ' + (/^(lan|net)/i.test(String(deviceId)) ? String(deviceId).substring(0, 3) : 'BT …' + _normMac(deviceId).slice(-4)) + ')'); // 06-12: el diag. no decía qué era
          return;
        }
        if (!senderName || senderName === '') {
          var contact = _getContactByUUID(senderUUID);
          var cname = contact ? contact.name : null;
          senderName = cname || (self.connectedDevices.get(deviceId) && self.connectedDevices.get(deviceId).name) || (self.foundDevices.get(deviceId) && self.foundDevices.get(deviceId).name) || '';
        }
        // Bloqueo (dueño 24-11): lo de un contacto BLOQUEADO no entra (mensajes, llamadas, estados, foto, datos, acciones, solicitudes):
        // ni se guarda, ni avisa, ni se confirma (sin ✓✓: a él se le queda en ✓). Lo de un GRUPO sigue (en los grupos se le sigue viendo).
        // Lo que pasa por aquí ya es para mí: el puente para otros (Jump, puente a internet) va antes y no se toca.
        if (!isControl && senderUUID && isBlocked(_normId(senderUUID))) {
          var bAtt = ctrl && ctrl.payload && ctrl.payload.attachment;
          if (!(!bAtt && isGroupWire(content))) {
            if (!self._blockLogAt || Date.now() - self._blockLogAt > 60000) { self._blockLogAt = Date.now(); console.log('[BLOQUEO] Llega algo de ' + _normId(senderUUID) + ' (bloqueado): descartado sin ✓✓'); }
            if (!bAtt && data.e2eOk === true) evidLlega(senderUUID, messageId, content, data.timestamp, json && json.ts, senderName, data.e2eSenderKey); // F-91
            if (!bAtt && data.e2eOk === true) self._callMuda(senderUUID, parseCallSignal(content));
            return;
          }
          dejaId(messageId); // lo de un grupo sí se confirma
        }
        // Fénix fase 3 (06-12): el teléfono que recuperó la cuenta de este contacto y del que alguien dijo «No fue él» (fenix_rev.js)
        if (!isControl && senderUUID && fxRevoked(_normId(senderUUID), deviceId, { relayed: !!(data.viaRelay || data.sealed) })) {
          console.warn('[FENIX] Llega algo de ' + _normId(senderUUID) + ' por un teléfono en el que ya no se confía («No fue él»): descartado');
          return;
        }
        // Lo que mandó MIENTRAS lo tenía bloqueado y su teléfono reintenta tras desbloquearlo: tampoco entra (como WhatsApp). La hora es la
        // de cuando lo escribió (va en el id, «msg» + hora; si no, la del sobre, que es la del reenvío). Tampoco se confirma: nunca se vio (F-90).
        if (!isControl && senderUUID && messageId && json && msgWhileBlocked(_normId(senderUUID), messageId, json.ts) && !(!(ctrl && ctrl.payload && ctrl.payload.attachment) && isGroupWire(content))) {
          console.log('[BLOQUEO] ' + messageId + ' de ' + _normId(senderUUID) + ' es de cuando estaba bloqueado: descartado');
          return;
        }
        // F-209: lo interno DENTRO de un mensaje tampoco es un mensaje. A un contacto se le confirma (si no, lo repetiría sin fin)
        if (_isControlPacket(content) && !(ctrl && ctrl.payload && ctrl.payload.attachment)) {
          if (messageId && _isBLEContact(senderUUID)) { self._dropNotif(messageId, senderUUID); if (self.ackSystem) self.ackSystem.sendAck(deviceId, messageId, data.viaRelay ? data.relayOrigin : null); }
          return;
        }
        // Decisión del dueño 23-11 (7A, auditoría C-N5): el PRIMER mensaje de alguien que no es contacto ya no lo agrega solo (con el
        // nombre que él quisiera, saltándose la bandeja y el freno de solicitudes): va a Solicitudes («te escribió») y se retiene; al
        // aceptarlo se agrega y el mensaje aparece. Sin cifrar no hay clave que guardar: se descarta. Los paquetes de control no cuentan.
        // 08-12 (APK 3246 en rojo, ridsecreto.js): el descarte de lo SIN CIFRAR ya no exige que traiga id de mensaje. Un JSON sin id de
        // alguien conectado que no es contacto (el paquete «b2» suelto de un saludo que el reensamblado del nativo había mutilado) seguía
        // de largo: lo agregaba como contacto SIN clave —saltándose la bandeja— y lo mostraba como mensaje. Y con el contacto ya creado
        // sin clave, la solicitud de cerca no se la ponía: nada de lo que se escribían salía («Sin clave pública… queda pendiente»).
        // F-84: con la lista de grupos sin leer no se sabe si es de un miembro: lo de un grupo espera abajo, en disco, y vuelve a pasar por aquí al leerla
        var sinLista = !!(messageId && self.groups && self.groups.loaded === false && typeof self.groups.whenLoaded === 'function'), ajeno = !!senderUUID && !_isBLEContact(senderUUID) && _normId(senderUUID) !== _normId(self.localNexoId);
        // Al volver de la espera: si mientras tanto lo agregué, su clave se compara como en lo que llega en vivo (otra: retenido)
        var otraVez = function() {
          var va = function() { self._handlePayload(data); };
          if (ajeno && _isBLEContact(senderUUID)) {
            var v = data.e2eSenderKey ? self._checkSender(senderUUID, data.e2eSenderKey, 2) : 'drop'; // sin cifrar: nunca entra
            if (v === 'hold') self._quarantine(senderUUID, va, messageId);
            if (v !== 'ok') return;
          }
          va();
        };
        if (!isControl && ajeno && !(sinLista && pideGrupos(content))) {
          var snx = _normId(senderUUID);
          var pide = function() { nfVale(nomSello, data.e2eSenderKey, messageId, snx, self.localNexoId, senderName).then(function(n) { self._msgRequest(snx, n, data.e2eSenderKey, function() { self._handlePayload(data); }, messageId || null, data.viaRelay ? null : deviceId); }); }; // su nombre, solo si lo selló él
          if (sinLista && data.e2eSenderKey && String(content).indexOf('"nexo_act"') >= 0) { // un aviso 1 a 1: si es de un miembro, no abre una solicitud (soloAviso)
            if (self.groups.ready) rxTandaEspera(self, self.groups.ready.then(function() { return true; }));
            self.groups.whenLoaded(claveEspera(senderUUID, messageId, data.e2eSenderKey), otraVez);
            return;
          }
          // F-84: de un miembro de un grupo mío, para ese grupo y con SU clave: sigue al grupo (no es una solicitud ni entra en la libreta)
          var adm = messageId && !(ctrl && ctrl.payload && ctrl.payload.attachment) && self.groups && typeof self.groups.admite === 'function' ? self.groups.admite(snx, content, data.e2eOk === true ? data.e2eSenderKey : '', !!(data.grpSobre && data.source === 'net')) : false;
          if (adm && typeof adm.then === 'function') {
            adm.then(function(si) { if (si) self._handlePayload(data); else if (self.groups.soloAviso(snx, content)) return; else if (typeof self._msgRequest === 'function') pide(); });
            return;
          }
          if (adm !== true) {
          if (!data.e2eSenderKey) { console.warn('[BLE_RECV] Mensaje sin cifrar de ' + snx + ' (no es contacto): descartado' + (messageId ? '' : ' (sin id, ' + String(content || '').length + ' car.)')); return; }
          // Prueba destructiva 3247 (decisión A del dueño): CIFRADO y SIN id también va a Solicitudes. Antes exigía id y lo que no lo traía
          // seguía al auto-agregado de abajo (contacto nuevo con el nombre que él quisiera, saltándose la bandeja). Nunca se agrega solo.
          if (self.groups && typeof self.groups.soloAviso === 'function' && self.groups.soloAviso(snx, content)) return; // F-84
          if (data.e2eOk === true && self.groups && typeof self.groups.recienAjeno === 'function' && self.groups.recienAjeno(snx, content, data.e2eSenderKey, messageId)) return; // F-220
          if (typeof self._msgRequest === 'function') pide();
          return;
          }
        }
        if (senderUUID && senderName && senderName !== '') {
          // 12-12 (revisora): aquí solo llega un NO contacto con un paquete de CONTROL (lo demás va a Solicitudes arriba); antes lo
          // agregaba solo, saltándose la bandeja (7A). Nadie se agrega por un paquete de control.
          if (!_isBLEContact(senderUUID)) {
            if (isControl) console.log('[BLE_RECV] Control de ' + _normId(senderUUID) + ', que no es contacto: no se agrega');
          } else {
            var contacts2 = _getBLEContacts();
            var idx2 = contacts2.findIndex(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(senderUUID); });
            // S4 (P-6): «en línea» y su dirección solo si esta dirección ya es SUYA (probada); un paquete de control lo puede repetir otro
            if (idx2 >= 0 && !data.viaRelay && _normId(self._macToNexoId.get(_normMac(deviceId)) || '') === _normId(senderUUID)) { contacts2[idx2].online = true; contacts2[idx2].lastSeen = Date.now(); contacts2[idx2].deviceId = deviceId; _saveBLEContacts(contacts2); }
            if (suNombre && data.e2eOk === true && !isControl && !data.grpSobre) self._notePeerName(senderUUID, suNombre); // F-221: cómo se llama, dicho por él en un mensaje suyo
            _vaultGetOrCreateContact(senderUUID, senderName, self.connectedDevices.get(deviceId) && self.connectedDevices.get(deviceId).name);
          }
        }
        // 07-12 (pérdida de datos): con la lista de grupos aún sin leer (groups.js), un sobre de grupo no se puede validar ni guardar en su
        // grupo (antes se descartaba o rehacía el grupo de cero): se atiende al leerla, sin ✓✓ todavía (si tarda, quien lo manda reintenta)
        if (!isControl && sinLista && pideGrupos(content)) { // F-23b: también las acciones de grupo
          // Ya se abrió (su clave se gastó: el mismo paquete no se puede abrir otra vez), así que solo en memoria se perdía si la app moría antes de
          // leer la lista, sobre todo lo que el nativo ya confirmó. Queda en disco (keepLate, como los largos) y entonces sale su ✓✓.
          if (data.e2eOk === true && typeof self.groups.keepLate === 'function') {
            var enDisco = self.groups.keepLate(messageId, { s: senderUUID, t: content, d: deviceId, k: data.e2eSenderKey || '',
              m: { fr: senderUUID, f: senderName || '', nf: nomSello || undefined, msgId: messageId, seq: msgSeq || 0, hp: data.viaRelay ? 1 : 0, rxTs: data.timestamp || Date.now() } }, ajeno);
            // F-84: de quien no es contacto aún no se sabe si es un miembro con SU clave: en disco, pero sin ✓✓ hasta comprobarlo con la lista
            if (ajeno) { rxTandaListo(self, messageId, true); rxTandaEspera(self, enDisco); }
            else {
            rxApunta(self, messageId, enDisco, senderUUID);
            // el puntero de una foto o archivo: en disco, pero su ✓✓ sale cuando esté bajado (_blobComplete)
            var envG = parseGroupEnvelope(content), ackG = data.viaRelay ? data.relayOrigin : null;
            if (!envG || !blobPointerIn(envG.c)) rxTrasGuardar(self, messageId, function(ok) { if (ok && self.ackSystem) self.ackSystem.sendAck(deviceId, messageId, ackG); }, senderUUID);
            }
          } else if (self.groups.ready) rxTandaEspera(self, self.groups.ready.then(function() { return true; })); // el nativo lo conserva hasta atenderlo
          self.groups.whenLoaded(ajeno ? claveEspera(senderUUID, messageId, data.e2eSenderKey) : rxClave(senderUUID, messageId), otraVez);
          return;
        }
        // F-90: me escribe 1 a 1: me tiene
        if (!isControl && senderUUID && messageId && data.e2eOk === true && sinMi(senderUUID) && !isGroupWire(content) && !(self.groups && self.groups.deGrupo(content, messageId))) meEscribe(self, senderUUID, messageId);
        var ackTo = data.viaRelay ? data.relayOrigin : null;
        // Fase B (build 2969): PUNTERO a un archivo del buzón de relés (adjunto con payload 'ptr'): se baja, verifica y descifra
        // ANTES de guardar/mostrar/confirmar — el ✓✓ significa «el archivo YA está en este teléfono». Solo 1-a-1 (grupo/Jump: Fase C).
        if (!isControl && senderUUID && messageId && !data._blobResolved) {
          if (self._routeBlobPointer(deviceId, senderUUID, messageId, content, ctrl, data, ackTo)) return;
          // Fase D (2972): AVISO («cita») de un archivo > 5 MB que no cabe en el buzón de archivos: marcador en el chat, «ya estoy» al
          // emisor (+ toque FCM) y toque mutuo; el archivo llega por el flujo directo cuando coinciden
          var citaAtt = citaIn(content, ctrl);
          if (citaAtt) { self._citaReceived(deviceId, senderUUID, messageId, citaAtt, data, ackTo); return; }
          if (content.indexOf('"nexo_cita"') >= 0) {
            var citaSig = _chatKind(content);
            if (citaSig && citaSig.type === 'nexo_cita') { if (self.ackSystem) self.ackSystem.sendAck(deviceId, messageId, ackTo); self._onCitaReply(senderUUID, citaSig); return; }
          }
        }
        // P6 (dueño 01-11): este mensaje llegó ENTERO por este camino (internet/Jump/BLE corto). Si quedó un reensamblado
        // BLE a medias del mismo msgId (el emisor empezó por Bluetooth y acabó por otra vía), ciérralo: así no caduca a los
        // 120 s con un «Assembly timeout» ni un falso «fallo» de un mensaje que SÍ llegó.
        if (messageId && self.ackSystem && typeof self.ackSystem.dropAssembly === 'function') self.ackSystem.dropAssembly(messageId);
        // 3075: el ✓✓ de un adjunto que llegó por el buzón de archivos dice «ya lo bajé» (got): solo así el otro borra sus trozos
        var ackExtra = data && data._blobResolved ? { got: 1 } : null;
        var rxK = rxClave(senderUUID, messageId); // SEG-M5b: lo ya recibido va por autor
        if (messageId && self._receivedMessageIds.has(rxK) && !isControl && self.ackSystem && typeof self.ackSystem.syncBypassDedup === 'function') self.ackSystem.syncBypassDedup(messageId, senderUUID); // S1
        if (messageId && self._receivedMessageIds.has(rxK)) {
          // F-173: 'frozen' = la copia que guardó este mismo teléfono con la app congelada: no la repitió el otro, no cuenta como repetido
          // S-19: el repetido de algo que aún se está guardando espera al disco; si falló, no hay ✓✓ (el próximo reenvío lo guarda)
          var rxW = self._rxDurable && self._rxDurable.get(rxK);
          if (!isControl && self.ackSystem) { if (rxW) rxW.then(function(ok) { if (ok) self.ackSystem.sendAck(deviceId, messageId, ackTo, ackExtra); }); else self.ackSystem.sendAck(deviceId, messageId, ackTo, ackExtra); }
          if (!isControl && senderUUID && data.source !== 'frozen' && typeof window.NEXO_cuadreRx === 'function') { try { window.NEXO_cuadreRx(_normId(senderUUID), _rxVia(deviceId), true, false); } catch (eC) {} } // 01-12: cuadre (diag_cuadre.js)
          if (!isControl && senderUUID && data.source !== 'frozen' && typeof window.NEXO_anom === 'function') { try { window.NEXO_anom({ tipo: 'DUP', nx: _normId(senderUUID), id: messageId }); } catch (eD) {} } // D1: ANOM dup (tope 1 cada 5 min)
          return;
        }
        if (messageId) {
          self._receivedMessageIds.add(rxK);
          if (!isControl) self._noteSeen(messageId, senderUUID);   // 3008: el nativo ya no avisa de un reenvío de este mensaje con la app cerrada
          if (self._receivedMessageIds.size > self._maxMessageIds) {
            var first = self._receivedMessageIds.values().next().value;
            self._receivedMessageIds.delete(first);
          }
        }
        // S-19 (diag. 3600: «PÉRDIDA comprobada» de mensajes con ✓✓): el ✓✓ dice «lo tengo». Antes salía aquí, ANTES de guardar: con el
        // disco lento o fallando (Keystore en 2.º plano) el otro lo daba por entregado y Android, al matar la app, se lo llevaba.
        // Lo que se guarda en el chat da su ✓✓ cuando está en el disco (más abajo); lo que no se guarda (señales), ya.
        var ackSent = false, ackNow = function() { if (ackSent) return; ackSent = true; if (!isControl0 && messageId && self.ackSystem) { rxHecho(senderUUID, messageId); self.ackSystem.sendAck(deviceId, messageId, ackTo, ackExtra); } };
        var isControl0 = isControl;
        var attachmentData = null;
        if (ctrl && ctrl.payload && ctrl.payload.attachment) attachmentData = ctrl.payload.attachment;
        var msgContent = attachmentData ? JSON.stringify(attachmentData) : data._blobResolved ? content : sinLocales(content); // SEG-R 6
        // Ronda 2758: mensaje de grupo (sobre nexo_grp): va al chat del grupo; si no vale (no es miembro), fuera
        var grp = null, genv = !attachmentData ? parseGroupEnvelope(msgContent) : null;
        if (genv) {
          grp = senderUUID && self.groups ? self.groups.receive(genv, senderUUID, messageId) : null;
          if (!grp && self.groups && self.groups.espera) { ackSent = true; rxTrasGuardar(self, messageId, function(ok) { if (ok && self.ackSystem) self.ackSystem.sendAck(deviceId, messageId, ackTo, ackExtra); }, senderUUID); return; } // F-220
          if (!grp) { ackNow(); if (!(self.groups && self.groups.lastCtl)) console.warn('[GROUP] Sobre de grupo descartado (de ' + senderUUID + ')'); return; }
          msgContent = data._blobResolved ? grp.content : sinLocales(grp.content);
          attachmentData = groupAttachment(msgContent); // foto, audio, archivo… dentro del sobre (fase 2)
        }
        if (grp && !attachmentData && _isControlPacket(msgContent)) { ackNow(); self._dropNotif(messageId, senderUUID); return; } // F-209
        // Ronda 2758: señal de una llamada de voz (no es un mensaje: ni se guarda ni se muestra)
        var csig = !grp && !attachmentData ? parseCallSignal(msgContent) : null;
        // Ronda 2768: solo señales que llegaron cifradas de extremo a extremo (una sin cifrar la puede escribir cualquiera)
        if (csig) {
          ackNow();
          if (self.calls && senderUUID && data.e2eOk === true) self._callSignal(senderUUID, csig, messageId);
          else console.warn('[CALL] Señal sin cifrar descartada (de ' + senderUUID + ')');
          return;
        }
        // #128: señal de llamada de GRUPO (como la 1-a-1: solo si llegó cifrada E2E; ni se guarda ni se muestra)
        var gsig = !grp && !attachmentData ? parseGroupCallSignal(msgContent) : null;
        if (gsig) {
          ackNow();
          if (self.gcall && senderUUID && data.e2eOk === true) self.gcall.onSignal(senderUUID, gsig);
          else console.warn('[GCALL] Señal sin cifrar descartada (de ' + senderUUID + ')');
          return;
        }
        if (isGroupCallEnvelope(msgContent)) { ackNow(); console.warn('[GCALL] Sobre de llamada de grupo no válido descartado (de ' + senderUUID + ')'); return; } // P2·S2 c2: nunca al chat
        // Acción del chat (eliminar para todos): no es un mensaje; la aplica main.js
        var chatAct = _chatKind(msgContent);
        if (chatAct && (chatAct.type === 'nexo_act' || chatAct.type === 'nexo_diag')) isControl = true; // 2974: el diagnóstico automático es de protocolo (lo guarda autodiag.js, no el chat)
        if (isControl && chatAct && messageId) self._dropNotif(messageId, senderUUID); // 06-12: acción del chat sin la marca de callado (builds viejas): sin aviso
        // F-11a: lo que llega tarde (cola del emisor) va por su hora de escritura, en el almacén y en vivo, con la marca «llegó tarde»
        var rxNow = data.timestamp || Date.now(), rxLate = (!isControl && messageId) ? lateTs(messageId, rxNow) : 0;
        var rxPlace = rxLate ? { ts: rxLate, late: 1, rxTs: rxNow } : { ts: rxNow, late: undefined, rxTs: undefined };
        if (!isControl && senderUUID) {
          var vaultMsg = {
            messageId: messageId || ('recv_' + Date.now() + '_' + rndId(5)),
            content: msgContent, _own: false, status: 'delivered', timestamp: rxPlace.ts, late: rxPlace.late, rxTs: rxPlace.rxTs,
            senderName: senderName, senderNexoId: senderUUID, seq: msgSeq || 0,
            attachmentType: attachmentData ? attachmentData.attachmentType : null,
            attachmentPayload: attachmentData ? attachmentData.payload : null,
            attachmentMeta: attachmentData ? attachmentData.meta : null
          };
          if (grp) vaultMsg.directo = 1; // SEG-F: de su autor, por su canal
          if (grp && grp.gf && !attachmentData) vaultMsg.gf = grp.gf; // SEG-F: la firma de quien lo escribió
          var rxCid = grp ? grp.gid : senderUUID;
          if (messageId && !ackSent && !isControl0 && self.ackSystem) {
            ackSent = true;
            if (!self._rxDurable) self._rxDurable = new Map();
            var rxDone = _vaultAppendMessage(rxCid, vaultMsg, false).then(function(saved) {
              if (saved == null) { rxHecho(senderUUID, messageId); return true; } // rechazado a propósito (forma de protocolo) o sin almacén: se confirma como siempre
              return saved && typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(rxCid, saved.msgId || messageId) : !!saved;
            }).then(function(ok) { return ok === true; }, function() { return false; });
            self._rxDurable.set(rxK, rxDone);
            rxDone.then(function(ok) {
              if (self._rxDurable.get(rxK) === rxDone) self._rxDurable.delete(rxK);
              rxMarca(self, messageId, ok, senderUUID); // si no quedó en el disco: sin ✓✓, y el reenvío del emisor se trata como nuevo (se guarda otra vez)
              if (ok) self.ackSystem.sendAck(deviceId, messageId, ackTo, ackExtra);
            });
          } else _vaultAppendMessage(rxCid, vaultMsg, false);
          if (typeof window.NEXO_cuadreRx === 'function') { try { window.NEXO_cuadreRx(_normId(grp ? grp.gid : senderUUID), _rxVia(deviceId), false, !!attachmentData); } catch (eC) {} } // 01-12: cuadre (diag_cuadre.js)
          if (!grp) self._citaResolved(messageId); // Fase D: si era el archivo de una cita, el marcador se cumplió
        }
        ackNow();
        // v6.14.0: el contador de no leídos lo lleva notify.js (todas las vías: texto largo, fotos, archivos…)
        var pv = _messagePreview(content, attachmentData && attachmentData.attachmentType);
        if (grp) { var gpv = _messagePreview(msgContent, attachmentData && attachmentData.attachmentType); if (gpv !== null && !isControl && !vaultBorradoPorMi(grp.gid, messageId) && !vaultEarlyTombstoned(grp.gid, messageId, senderUUID)) self.groups.noteMessage(grp.gid, self.groups.memberName(senderUUID) + ': ' + gpv, data.timestamp || Date.now()); }
        else if (senderUUID && !isControl && pv !== null && !vaultEarlyTombstoned(senderUUID, messageId) && !vaultBorradoPorMi(senderUUID, messageId)) self.noteContactMessage(senderUUID, pv, data.timestamp || Date.now(), messageId); // 3183: con su id (un reenvío no lo sube); 3175: lo eliminado para todos antes de llegar no pone su texto en la lista
        _safeDispatchEvent('nexo:ble:messageReceived', {
          groupId: grp ? grp.gid : undefined, directo: grp ? 1 : undefined, gf: grp && !attachmentData ? grp.gf : undefined,
          deviceId: deviceId,
          deviceUUID: senderUUID,
          content: msgContent,
          messageId: messageId,
          senderName: senderName,
          senderNexoId: senderUUID, e2e: data.e2eOk === true, // descifrado aquí de verdad (como ble_ack_resume.js)
          seq: msgSeq || 0,
          timestamp: rxPlace.ts, late: rxPlace.late, rxTs: rxPlace.rxTs, // F-11a: en vivo también en su lugar
          attachmentType: attachmentData ? attachmentData.attachmentType : null,
          attachmentPayload: attachmentData ? attachmentData.payload : null,
          attachmentMeta: attachmentData ? attachmentData.meta : null
        });
      } catch (e) {
        console.warn('[BLEInterface] onPayloadReceived error:', e && e.message);
      }
    })();
  },
};
