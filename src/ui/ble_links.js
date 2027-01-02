/**
 * NEXO — Enlaces Wi-Fi e internet (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752, sin cambios):
 * el contacto aparece o desaparece por Wi-Fi (lan:) o internet (net:), paquetes que llegan por ahí, buzón de
 * internet y por dónde va cada contacto (linkOf).
 */
import { desperto } from './ble_aviso_otra.js'; // F-208
import { usoPaquete } from '../core/diag/uso_datos.js';
import { t } from './i18n.js';
import { valeAlContacto } from '../core/senal/vale.js'; import { valeFalta, valePende } from './senal_vale.js'; // F-104
import { BLE_STATES, _getBLEContacts, _lanId, _lanNx, _netId, _netNx, _normId, _normMac, _safeDispatchEvent, _saveBLEContacts, _vNx } from './ble_helpers.js';
import { myProfile, maskPhone, maskEmail } from './profile_data.js'; // #dueño 04-11 (perfil 2b): datos enmascarados en la solicitud
import { takeInviteCode, inviteCodeOk, inviteExtra, inviteEntry, inviteSecretHash } from './invite.js'; // 3129: enlace de invitación
import { isBlocked, unblockAskText } from './bloqueo.js'; // bloquear contacto (24-11)
import { solicitudCaducada, solicitudOlvidada, vistaCaducada } from '../core/solicitud_dias.js'; // F-176
import { isRemoved, removedLoaded, removedReady } from './eliminados.js'; // F-90
import { avisaFuera, llegaFuera, meTiene, traeSuClave } from './sin_mi.js'; import { cancelada, cancelaOlvida, llegaCancela, retirada } from './req_cancela.js'; // F-90; dueño 27-12
import { btFalla } from './bt_fallos.js'; import { rxClave } from '../core/id_autor.js'; // SEG-M5b
import { cuentaVieja } from './cuenta_vieja.js'; import { fichaDe } from '../net/net_req.js'; // F-79; F-222
import { miraAviso } from '../net/gw_texto.js'; import { hayNet } from '../net/net_oida.js';
import { podarBandeja } from './req_poda.js'; import { BANDEJA_MAX } from './req_cola.js'; // S23 (E-11 bandeja)
import { buscaAcepta, buscaNoAhora } from './busca_puerto.js'; import { rxTandaRed } from './rx_disco.js'; import { rxTelefono } from '../core/late_ts.js'; // F-73, F-168; F-201
import { _rutaErr } from './ble_startup.js'; // 06-12 (auditoría, hallazgo 15)
import { causaCambio as dv2c } from '../core/ruta/diag_v2.js'; // Grande 17 E1: causa corta (error:<tipo>) para la línea CAMB ej=relink
// S8 (seguridad, P-16): ¿el secreto (is) que trae la solicitud es el de MI enlace con ese código? Comparación en tiempo constante.
function _secretOk(code, is) {
  var e = inviteEntry(code), s = e && typeof e.sh === 'string' ? e.sh : '', g = typeof is === 'string' && /^\d{39}$/.test(is) ? inviteSecretHash(code, is) : ''; // S19: se guarda solo el hash
  if (!s || g.length !== s.length) return false;
  var d = 0; for (var i = 0; i < s.length; i++) d |= s.charCodeAt(i) ^ g.charCodeAt(i);
  return d === 0;
}

// #dueño 04-11 (regla de caminos): cuando el Bluetooth SUELTA un mensaje (enlace muerto/atascado, p. ej. MTU 23), ese
// enlace se considera muerto este rato y NO se elige para enviar → el resolvedor cae a internet/Wi-Fi («internet antes
// que un Bluetooth muerto»). Vuelve a estar disponible al expirar o al recibir algo por él (prueba de vida).
var BLE_DEAD_TTL_MS = 20000;
// 03-12 (diag. S24 14:36, enlace BT a medias con el S23: mis escrituras se soltaban pero las suyas llegaban): cada mensaje que me llegaba
// borraba la marca de «muerto» y volvía a elegir ese Bluetooth sin comprobarlo (vaivén ble→net→ble cada ~20 s). Con la 2.ª soltada en
// < 3 min, recibir ya no basta (lo que falla es MI escritura) y la espera crece 20 → 60 → 180 s; solo un enlace NUEVO la borra.
var BLE_DEAD_STRIKE_MS = 180000, BLE_DEAD_TTL_MAX_MS = 180000;
var BLE_DROP_OLD_MS = 5000; // una soltada que llega antes de esto tras quedar listo un enlace es de una escritura anterior a él (el nativo suelta a los ~6 s)

export const BLE_LINK_METHODS = {
  _lanUp(nexoId) {
    var nx = _normId(nexoId), id = _lanId(nx), nd = _normMac(id);
    this._deviceStates.set(nd, { state: BLE_STATES.READY_TO_CHAT, since: Date.now(), lan: true });
    this._macToNexoId.set(nd, nx);
    this._lostPeers.delete(nx);
    if (this.relay) this.relay.onLinkChange();
    this._processPendingMessages(id); if (this._copiaDirecta) this._copiaDirecta(nx, id); // F-195
    if (this._suAppVuelve) this._suAppVuelve(nx, 'Wi-Fi local', false); this._avisar(nx, 'enlace_nuevo'); // F-217
    if (this.ackSystem && typeof this.ackSystem.repiteLeidos === 'function') this.ackSystem.repiteLeidos(nx); // F-113
    try { if (this.ackSystem && typeof this.ackSystem.upgradeLinks === 'function') this.ackSystem.upgradeLinks(nx, 'Wi-Fi comprobado'); } catch (e) { _rutaErr(this, 'upgradeLinks.lan', e); } // 3080
    _safeDispatchEvent('nexo:ble:linkChange', { nexoId: nx, via: 'wifi' });
  },

  // 3022: corte de Wi-Fi en su margen con otro camino listo: los TEXTOS en vuelo pasan a ese camino; los archivos se quedan
  // esperando el margen (regla del dueño 23-10: «una foto a medias no cambia de camino por un pico»). lan.canReach ya no da el
  // Wi-Fi para lo nuevo mientras esté caído.
  // 06-12 (auditoría, hallazgo 5): lo que iba por `from` sigue, CADA COSA con el orden de su tipo (elegir.js): los textos por donde
  // saldría un texto nuevo y los archivos por donde saldría un archivo nuevo. Antes todo iba con el orden de los archivos (internet antes
  // que Bluetooth) y un texto en vuelo acababa por internet mientras el siguiente salía por Bluetooth. `vale(id)` filtra destinos.
  _relinkPorTipo(from, nx, opts, vale) {
    var ack = this.ackSystem, o = opts || {}, conAck = !!(ack && typeof ack.relink === 'function');
    var ok = typeof vale === 'function' ? vale : function(d) { return !!d; };
    // Fusión 06-12: el destino lo decide elegir() (vía _rutaElegir: solo caminos LISTOS, nunca la dirección vieja de _resolveFallback);
    // o.sin = un camino que no cuenta (el que se está dejando).
    var q = o.sin ? { sin: o.sin } : undefined;
    var tN = this._rutaElegir(nx, 'text', q).id, fN = o.textsOnly ? null : this._rutaElegir(nx, null, q).id;
    if (!ok(tN)) tN = null;
    if (!ok(fN)) fN = null;
    if (o.sin || o.nadaSinCamino) { o = Object.assign({}, o); delete o.sin; }
    var nada = !!o.nadaSinCamino; delete o.nadaSinCamino;
    // nadaSinCamino: sin destino, lo suyo se queda donde va. Sin el sistema de acuses (al arrancar) no hay nada en vuelo que mover, pero los
    // destinos se devuelven igual: quien llama sabe si hay camino directo (07-12, A1: antes daba «ninguno» y se le buscaba como perdido)
    var go = function(d, oo) { if (conAck && (d || !nada)) ack.relink(from, d, oo); };
    if (o.textsOnly) { go(tN, o); return { text: tN, file: null }; }
    if (_normMac(tN || '') === _normMac(fN || '')) { go(fN, o); return { text: tN, file: fN }; }
    go(tN, Object.assign({}, o, { textsOnly: true }));
    go(fN, o);
    return { text: tN, file: fN };
  },

  _lanSoftDown(nexoId) {
    var nx = _normId(nexoId), next = this._rutaElegir(nx, 'text', { sin: 'lan' }).id; // 06-12 (hallazgo 5): los textos, con el orden de los textos (elegir())
    if (!next || /^lan/i.test(String(next))) return;
    console.log('[WIFI] Corte con ' + nx + ': los textos en vuelo siguen por ' + (_netNx(next) ? 'internet' : 'Bluetooth') + ' mientras se espera al Wi-Fi');
    if (this.ackSystem && typeof this.ackSystem.relink === 'function') this.ackSystem.relink(_lanId(nx), next, { textsOnly: true, causa: 'wl_corte' });
  },

  _lanDown(nexoId) {
    var self = this, nx = _normId(nexoId), nd = _normMac(_lanId(nx));
    self._deviceStates.delete(nd);
    if (typeof self._lanCaidoNota === 'function') self._lanCaidoNota(nx); // F8 v3
    // Un destino vale si es un Bluetooth listo o internet con él (no un enlace de la lista vieja sin comprobar)
    var vale = function(d) {
      if (!d) return false;
      var st = self._getDeviceState(d);
      if (!_vNx(d) && (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY)) return true;
      return !!(_netNx(d) && self.net && (typeof self._netLlego === 'function' ? self._netLlego(nx) : self.net.canReach(nx))); // sigue por internet
    };
    // Textos esperando confirmación y envíos por trozos siguen, cada uno con el orden de su tipo (06-12, hallazgo 5)
    var dst = self._relinkPorTipo(_lanId(nx), nx, { causa: 'wl_caido' }, vale);
    var direct = !!(dst.text || dst.file);
    if (!direct) self._markPeerLost(nx);
    if (self.relay) self.relay.onLinkChange();
    _safeDispatchEvent('nexo:ble:linkChange', { nexoId: nx, via: direct ? 'bluetooth' : 'none' });
  },

  // Ronda 2760: con varios enlaces listos con el mismo contacto (Android usa direcciones distintas), el de MTU más alto
  // (en los teléfonos del dueño convivían uno de 23 y otro de 512: la foto salía por el de 23, ~20 veces más lento)
  _bleReadyFor(nexoId) {
    var self = this, nx = _normId(nexoId), found = null, best = -1, now = Date.now();
    this._deviceStates.forEach(function(st, key) {
      if (/^(lan|net)nx/.test(key) || (st.state !== BLE_STATES.READY_TO_CHAT && st.state !== BLE_STATES.NOTIFICATIONS_READY)) return;
      if (_normId(self._macToNexoId.get(key)) !== nx) return;
      // #dueño 04-11: un enlace BT que acaba de soltar un mensaje (muerto/atascado) NO se elige → el resolvedor cae a
      // internet. Se re-habilita al expirar el cooldown o al recibir algo por él (_clearBleDead).
      if (self._bleDeadUntil && (self._bleDeadUntil.get(key) || 0) > now) return;
      var mtu = (self._mtuByDevice && self._mtuByDevice.get(key)) || 185; // sin medir: entre el mínimo y el bueno
      if (mtu > best) { best = mtu; found = key; }
    });
    return found;
  },

  // #dueño 04-11: el Bluetooth soltó un mensaje (enlace muerto/atascado ~los 6 s del nativo). En vez de seguir martillando
  // el BT, lo marco muerto un rato y MUEVO lo que iba por ahí al mejor camino de AHORA (internet/Wi-Fi) con relink, si lo
  // hay. Cumple «internet antes que un Bluetooth muerto» y baja la espera. Si no hay otro camino, no cambia nada (sigue el
  // flujo normal del BT: reintento/pendiente). El cooldown evita volver a elegir el mismo enlace muerto al toque.
  // 06-12 (auditoría, hallazgo 4): info.alive = el nativo vio llegar lo del otro por ese enlace mientras lo mío no salía: es CONTRAPRESIÓN
  // (la radio no da abasto, p. ej. la ráfaga de saludos y suscripciones del puente al arrancar), no un enlace muerto. La 1.ª soltada así no
  // lo marca ni mueve nada (el mensaje se reintenta); una 2.ª seguida (< 3 min) sí: un enlace a medias (me llega lo suyo, lo mío nunca sale)
  // no se queda colgado. Reemplaza la excepción por identidad del vecino-puente (24-11), que tapaba también un puente muerto de verdad.
  _markBleDead(mac, info) {
    var self = this, nd = _normMac(mac);
    if (!nd || !this._bleDeadUntil) return;
    var now = Date.now();
    // 06-12 (diag. automático S24 3232 11:25, Vivo): el enlace de MTU 23 soltó un mensaje; 5 s después quedó listo uno NUEVO (517) y,
    // 0,9 s más tarde, llegó la soltada de OTRA escritura del enlace viejo (el nativo suelta a los ~6 s de empezarla): contaba como
    // 2.ª de la racha y marcaba muertas TODAS las direcciones del contacto 60 s → el Bluetooth listo sin usarse hasta las 11:26:58.
    // Una escritura soltada tarda ≥ 6 s desde que empieza: la que llega < 5 s después de quedar listo un enlace empezó ANTES que él.
    var fresh = this._bleReadyAt || new Map();
    if (now - (fresh.get(nd) || 0) < BLE_DROP_OLD_MS) { console.log('[BLEInterface] Soltada de un enlace anterior por ' + nd.slice(-4) + ' (el de ahora quedó listo hace ' + (now - fresh.get(nd)) + ' ms): no cuenta'); return; }
    if (!this._bleDeadStrikes) this._bleDeadStrikes = new Map();
    var st0 = this._bleDeadStrikes.get(nd), n = st0 && now - st0.at < BLE_DEAD_STRIKE_MS ? st0.n + 1 : 1;
    var ttl = Math.min(BLE_DEAD_TTL_MAX_MS, BLE_DEAD_TTL_MS * Math.pow(3, n - 1));
    var until = now + ttl;
    this._bleDeadUntil.set(nd, until);
    var nx = _normId(this._macToNexoId.get(nd));
    this._bleDeadStrikes.set(nd, { n: n, at: now });
    if (info && info.alive === true && n === 1) {
      this._bleDeadUntil.delete(nd); // la racha (n) queda anotada: una 2.ª soltada seguida sí lo marca
      console.log('[BLEInterface] BT de ' + (nx || nd) + ' soltó un mensaje pero sigue vivo (lo suyo llegó hace ' + Math.round((info.rxAgoMs || 0) / 100) / 10 + ' s): contrapresión, no lo doy por muerto'); // i18n-ok: registro
      return;
    }
    if (!nx) return;
    try { btFalla(this, nx, 'escritura_soltada'); } catch (e) {} // M9b: SIN_AVANCE
    // Android usa VARIAS direcciones BT para el mismo NEXO (anunciar vs conectar); con MTU 23 suelen estar todas igual de
    // mal. Marco muertas TODAS las de este contacto → el resolvedor cae a internet de una, sin ir dirección por dirección.
    this._deviceStates.forEach(function (st, key) {
      if (/^(lan|net)nx/.test(key)) return;
      if (key !== nd && now - (fresh.get(key) || 0) < BLE_DROP_OLD_MS) return; // un enlace recién listo no carga con la soltada de otro
      if (_normId(self._macToNexoId.get(key)) === nx) { self._bleDeadUntil.set(key, until); self._bleDeadStrikes.set(key, { n: n, at: now }); }
    });
    if (this.l2Fast) this.l2Fast.sinEnlace(); // F-6
    // CAMINOS §6 (apuntado 4, 07-12; btotroenlace.js): el destino lo decide elegir() con el orden de cada tipo (_relinkPorTipo), entre
    // los caminos LISTOS que no estén marcados: internet, Wi-Fi u OTRO enlace Bluetooth del contacto recién listo (antes solo
    // internet/Wi-Fi: lo del enlace muerto quedaba colgado de él con un Bluetooth bueno al lado). Sin otro camino, no se mueve nada.
    var dead = this._bleDeadUntil;
    var vale = function(d) { var k = _normMac(d); return !!d && k !== nd && !((dead.get(k) || 0) > now); };
    var dst = this._relinkPorTipo(nd, nx, { nadaSinCamino: true, causa: 'bt_muerto' }, vale);
    var next = dst.text || dst.file;
    if (next) {
      console.warn('[BLEInterface] BT de ' + nx + ' soltó un mensaje (muerto): re-ruteo a ' + next + ' (lo salto ' + Math.round(ttl / 1000) + ' s' + (n > 1 ? ', soltada n.º ' + n : '') + ')');
      if (typeof this._avisar === 'function') this._avisar(nx, 'bt_solto');
    }
  },
  // M9b paso 3 / M11c (06-12): un fallo TIPIFICADO del Bluetooth (bt_fallos → `nexo:ruta:error`) se le pasa al que decide. Si elegir()
  // dice CAMBIAR (RADIO_APAGADA, SIN_PERMISO: el Bluetooth ya no puede), lo que iba por el Bluetooth pasa ya a su elección y se reenvía lo
  // pendiente; si dice ESPERAR (APP_CALLA, MTU_MINIMA, OCUPADO) no se mueve nada (otro camino no lo arregla). Lo demás (SIN_AVANCE,
  // ENLACE_CAIDO) lo lleva el estado del enlace (_markBleDead, enlace caído).
  _rutaError(d) {
    var nx = _normId(d && d.nx);
    if (!nx || !d || d.camino !== 'ble') return;
    var ru = this._rutaElegir(nx, null), bt = ru.h && ru.h._bt;
    if (/: espera$/.test(ru.e.motivo)) { console.log('[RUTA] ' + nx + ': ' + ru.e.motivo + ' (sigue por ' + (ru.e.orden[0] || 'ninguno') + ')'); return; } // i18n-ok: registro
    if (!/: cambia$/.test(ru.e.motivo) || !bt || !ru.id || ru.id === bt) return;
    console.log('[RUTA] ' + nx + ': ' + ru.e.motivo + ' → lo que iba por el Bluetooth sale por ' + ru.e.orden[0]); // i18n-ok: registro
    if (this.ackSystem && typeof this.ackSystem.relink === 'function') this.ackSystem.relink(bt, ru.id, { causa: dv2c(ru.e.motivo) });
    if (typeof this._avisar === 'function') this._avisar(nx, 'ruta_cambia');
  },
  // Enlace nuevo listo (o prueba explícita): borra la marca y la racha.
  _clearBleDead(mac) { var nd = _normMac(mac); if (nd && this._bleDeadUntil) this._bleDeadUntil.delete(nd); if (nd && this._bleDeadStrikes) this._bleDeadStrikes.delete(nd); },
  // Me llegó algo por ese enlace: prueba de vida solo si soltó UNA vez; con racha (2.ª soltada en < 3 min) lo que falla es mi escritura.
  _clearBleDeadOnRecv(mac) {
    var nd = _normMac(mac); if (!nd || !this._bleDeadUntil) return;
    var st = this._bleDeadStrikes && this._bleDeadStrikes.get(nd);
    if (st && st.n >= 2 && Date.now() - st.at < BLE_DEAD_STRIKE_MS) return;
    this._bleDeadUntil.delete(nd);
  },
  // Lentitud en Bluetooth (#dueño 07-11): ¿este enlace está marcado muerto/atascado AHORA (el nativo soltó un mensaje por él)?
  // Lo usa Fénix para NO mandar respaldos por un Bluetooth atascado (congestiona la radio y retrasa los chats del usuario).
  _bleCongested(deviceId) { var nd = _normMac(deviceId); return !!(nd && this._bleDeadUntil && (this._bleDeadUntil.get(nd) || 0) > Date.now()); },

  _lanDegraded(nexoId, on) {
    var nx = _normId(nexoId);
    if (on) {
      // Ronda 2760 / 3079 / escalón 3: lo que iba por el Wi-Fi malo sale por donde lo mandaría elegir() sin el Wi-Fi, CADA COSA con el
      // orden de su tipo (06-12, auditoría hallazgo 5: textos Bluetooth antes que internet; archivos internet antes que Bluetooth); elegir()
      // tampoco manda a un camino en MALO si hay otro bien. 2975: lo grande sigue por el Wi-Fi (degradado ≠ caído). Sin otro camino, nada se mueve.
      this._relinkPorTipo(_lanId(nx), nx, { keepTooBig: true, nadaSinCamino: true, sin: 'lan', causa: 'wl_degradado' });
    }
    _safeDispatchEvent('nexo:ble:linkChange', { nexoId: nx, via: this.linkOf(nx) });
  },

  _onLanPayload(nexoId, content) {
    var self = this;
    var data = { deviceId: _lanId(nexoId), content: content, data: content, source: 'lan', timestamp: Date.now(), reassembled: true };
    self._enCola(data, ' (Wi-Fi)');
  },

  _netUp(nexoId) {
    var nx = _normId(nexoId), id = _netId(nx), nd = _normMac(id);
    this._deviceStates.set(nd, { state: BLE_STATES.READY_TO_CHAT, since: Date.now(), net: true });
    this._macToNexoId.set(nd, nx);
    this._lostPeers.delete(nx);
    if (this.relay) this.relay.onLinkChange();
    this._processPendingMessages(id); if (this._copiaDirecta) this._copiaDirecta(nx, id); // F-195
    if (this._suAppVuelve) this._suAppVuelve(nx, 'en línea por internet', true); this._avisar(nx, 'enlace_nuevo'); // F-217
    desperto(this, nx); if (this.ackSystem && typeof this.ackSystem._reofAvisos === 'function') this.ackSystem._reofAvisos(nx); // F-208
    if (this.ackSystem && typeof this.ackSystem.repiteLeidos === 'function') this.ackSystem.repiteLeidos(nx); // F-113
    try { if (typeof this._p2Upgrade === 'function') this._p2Upgrade(nx, id); } catch (eP) {} // SEG-4: ¿sigue en el protocolo 1? se le pide el 2
    try { if (this.ackSystem && typeof this.ackSystem.upgradeLinks === 'function') this.ackSystem.upgradeLinks(nx, 'en línea por internet'); } catch (e) { _rutaErr(this, 'upgradeLinks.net', e); } // 3080
    _safeDispatchEvent('nexo:ble:linkChange', { nexoId: nx, via: this.linkOf(nx) });
  },

  _netDown(nexoId) {
    var self = this, nx = _normId(nexoId), nd = _normMac(_netId(nx));
    self._deviceStates.delete(nd);
    // Auditoría de caminos (07-12, hallazgo A1; tests/sim/auditcaminos.js): lo que iba por internet sigue por el camino LISTO que elige
    // elegir(), cada cosa con el orden de su tipo (como _lanDown). Antes solo valía un Bluetooth listo: con el Wi-Fi local comprobado (p. ej.
    // degradado, por eso iba por internet) lo que iba por internet quedaba pendiente y se le buscaba por Bluetooth como «perdido».
    var vale = function(d) {
      if (!d) return false;
      if (_lanNx(d)) return !!(self.lan && self.lan.canReach(nx));
      if (_vNx(d)) return false; // internet: es el que se acaba de ir
      var st = self._getDeviceState(d);
      return st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY;
    };
    var dst = self._relinkPorTipo(_netId(nx), nx, { causa: 'net_caido' }, vale);
    var direct = !!(dst.text || dst.file);
    if (!direct) self._markPeerLost(nx);
    if (self.relay) self.relay.onLinkChange();
    _safeDispatchEvent('nexo:ble:linkChange', { nexoId: nx, via: self.linkOf(nx) });
  },

  // Ronda 2780 (pedido del dueño): al VOLVER el internet (los relés se reconectan), reactivar las fotos/archivos y
  // textos propios que quedaron pendientes o fallidos — aunque el otro no esté en línea, van al buzón de los relés.
  // net_link lo llama cuando se abre la primera conexión a un relé. Complementa a _netUp (que ya reactiva cuando el
  // contacto pasa a Wi-Fi) para el caso de que sea MI internet el que faltaba al mandar.
  _netOnline() {
    var self = this;
    try { if (typeof self._blobRetryNow === 'function') self._blobRetryNow(); } catch (e) { _rutaErr(self, 'netOnline.blob', e); } // Fase B (2969): bajadas del buzón de archivos que esperaban internet
    try { if (self.ackSystem && typeof self.ackSystem.resumeOutgoingTransfers === 'function') self.ackSystem.resumeOutgoingTransfers(); } catch (e) { _rutaErr(self, 'netOnline.resume', e); }
    var cs = (self.net && typeof self.net._netContacts === 'function') ? self.net._netContacts() : [];
    if (self.groups && typeof self.groups.miembros === 'function') { self.groups.miembros().forEach(function(m) { self.groups.reenvia(m.nexoId); }); self.groups.pideClavesPronto(); } // F-84
    cs.forEach(function(c) {
      var nx = _normId(c.nexoId || c.deviceUUID);
      if (nx && typeof self._avisar === 'function') { try { self._avisar(nx, 'net_en_linea'); } catch (e) { _rutaErr(self, 'netOnline.resend', e); } }
    });
  },

  // F-201: tn.rx = cuándo lo recibió el TELÉFONO con la app detrás; es la hora de llegada, no la de abrir la app
  // grp (06-12, group_sobre.js): llegó dentro del sobre de un grupo, con la firma de quien lo manda ya comprobada (va sin cifrar por pareja)
  // tn (F-168) = { at: cuándo lo mandó el otro, y si sale de una tanda del nativo, t y ev }. Sus trozos esperan a que esté entera y vuelven a entrar
  // aquí con tz = { guardado, at, ts }
  _onNetPayload(nexoId, content, grp, tn, tz) {
    var self = this;
    if (!tz && rxTandaRed(self, tn, nexoId, content)) return;
    var data = { deviceId: _netId(nexoId), content: content, data: content, source: 'net', timestamp: (tz && tz.ts) || rxTelefono(tn) || Date.now(), reassembled: true };
    if (tz) { data.entero = tz.guardado; data.medio = !tz.guardado; }
    if (tz || tn) data.rxAt = (tz || tn).at;
    if (grp === true) data.grpSobre = true; else usoPaquete(content); // F-82
    self._enCola(data, ' (internet)');
  },

  _noteNetPeer(nexoId) {
    var nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) { this._ntKnown = this._ntKnown || new Set(); this._ntKnown.add(nx); return; }
    if (!c.nt) { c.nt = 1; _saveBLEContacts(contacts); if (this.net) this.net.tick(); }
  },

  // 3020: el contacto se acaba de crear y ya había dicho que tiene internet (su kx nt:1 llegó antes de ser contacto): se
  // aplica y se guarda YA. Antes solo se aplicaba en el siguiente ciclo de internet (segundos después); si la app se cerraba
  // antes, se perdía: al volver no se leía el buzón de internet de ese contacto (ni sus textos ni sus archivos pendientes).
  _applyNtNow(nexoId) {
    var nx = _normId(nexoId);
    if (!nx || !this._ntKnown || !this._ntKnown.has(nx)) return;
    this._applyNtKnown();
    if (this.net) this.net.tick();
  },

  _applyNtKnown() {
    if (!this._ntKnown || !this._ntKnown.size) return;
    var self = this, contacts = _getBLEContacts(), changed = false;
    contacts.forEach(function(c) { var nx = _normId(c.nexoId || c.deviceUUID); if (self._ntKnown.has(nx) && !c.nt) { c.nt = 1; changed = true; self._ntKnown.delete(nx); } });
    if (changed) _saveBLEContacts(contacts);
  },

  // ---------- Alta por ID (ronda 2779): solicitudes de contacto por internet (sin estar cerca) ----------
  // El amigo te pasa su NEXO ID (p. ej. por WhatsApp); lo pegas y le mandas una solicitud. Él la acepta o la elimina
  // (anti-spam). La clave que llega así entra "sin verificar" (el banner del chat pide comparar el número de seguridad).
  // S8 (revisora, condición 3): la bandeja tiene tope (60, _reqSave) y caducidad: una solicitud de más de 30 días se va sola
  // F-176 (dueño 25-12): la solicitud, a los 3 días de mandada; «aceptó» y «te escribió», a los 3 días de verlas (x.v, req_vistas.js); sin verlas no se quitan
  _reqStore(key) {
    try {
      var a = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(key)) || '[]') || [];
      if (key === 'nexo_req_in' && Array.isArray(a)) { var lim = Date.now() - 30 * 86400000; a = a.filter(function(x) { return !x || !x.at || (x.acc || x.msg ? !vistaCaducada(x.v, Date.now()) : x.at > lim && !solicitudCaducada((x.sk && x.sk.ts) || x.at, Date.now())); }); }
      if (key === 'nexo_req_out' && Array.isArray(a)) a = a.filter(function(x) { return !x || !solicitudOlvidada(x.at, Date.now()); });
      return a;
    } catch (e) { return []; }
  },
  _reqSave(key, arr) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(key === 'nexo_req_in' ? podarBandeja(arr, BANDEJA_MAX) : (arr || []).slice(0, 60))); } catch (e) {} },

  // Anti-automatización / anti-IA (07-11): ¿se procesa esta solicitud entrante, o es parte de una INUNDACIÓN? Hasta hoy
  // no había NINGÚN freno: una IA/bot que conozca NEXO IDs (son semi-públicos) podía llenar el buzón de solicitudes y
  // spamear avisos a velocidad de máquina. Dos topes, muy por encima del uso real (unas pocas al día) y muy por debajo
  // de un flood: (1) por ORIGEN, no más de una cada REQ_MIN_MS; (2) GLOBAL, no más de REQ_MAX por ventana REQ_WIN_MS.
  // Una 'acc' que responde a una solicitud MÍA saliente queda EXENTA del tope global (la inicié yo), pero sí se throttlea
  // por origen. Solo DESCARTA el exceso: no toca claves, ni cifrado, ni el envío. Umbrales configurables para la prueba.
  // F-104: el «sí» a una solicitud que mandé DESPUÉS de lo último suyo (pedida) no es repetición: pasa una vez (al entrar queda visto).
  // F-216: si se cruzaron, lo decide _onNetRequest (pedida = Infinity)
  _reqFlood(nx, exemptGlobal, pedida) {
    var cfg = (typeof window !== 'undefined' && window.NEXO_REQ_FLOOD) || {};
    var MIN = cfg.min != null ? cfg.min : 30000;        // 30 s entre solicitudes del mismo origen
    var WIN = cfg.win != null ? cfg.win : 3600000;      // ventana de 1 h para el tope global
    var MAX = cfg.max != null ? cfg.max : 500;          // máx. solicitudes nuevas por ventana (dueño 2-01: 500 por hora; se ven de 10 en 10, req_cola.js)
    var now = Date.now();
    this._reqSeen = this._reqSeen || new Map();
    this._reqWin = (this._reqWin || []).filter(function(t) { return now - t < WIN; });
    var visto = this._reqSeen.get(nx) || 0;
    if (now - visto < MIN && !(pedida >= visto)) return false;     // mismo origen martillando → descartar
    if (!exemptGlobal && this._reqWin.length >= MAX) return false;  // inundación global → descartar
    this._reqSeen.set(nx, now);                                     // solo se registra lo ACEPTADO (el flood ni llega aquí)
    if (!exemptGlobal) this._reqWin.push(now);
    if (this._reqSeen.size > 512) { var cut = now - WIN, m = this._reqSeen; m.forEach(function(t, k) { if (t < cut) m.delete(k); }); }
    return true;
  },

  /** Por qué no se puede agregar ese ID (un Error con su texto), o null. */
  addNoVale(id, nombre) {
    var nx = _normId(id);
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return new Error(t('add_err_badid', 'Ese no parece un Nexbeat ID (empieza por NX y 8 más)'));
    if (nx === _normId(this.localNexoId)) return new Error(t('add_err_self', 'Ese es tu propio ID'));
    if (_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; })) return new Error(t('add_err_dup', 'Ya tienes a ese contacto'));
    if (isBlocked(nx)) { var eB = new Error(unblockAskText(nx, nombre)); eB.bloqueado = nx; return eB; } // F-104: no sale; quien llama ofrece desbloquear
    return this.net ? null : new Error(t('add_err_nonet', 'Esta versión no tiene internet'));
  },

  // Mandar una solicitud de contacto a un NEXO ID. Devuelve una promesa (error legible si falla): true, o con una cuenta vieja
  // { cerca: 'falta' } = hay que acercarse (F-79)
  // Seguridad 07-12 (punto 2): x = «cifras de su clave.cifras del secreto» de un enlace nuevo (parseInvite): la solicitud va SELLADA con su
  // clave, lleva el secreto y queda apuntado que solo vale su «sí» con ESA clave (_onNetRequest)
  // F-94: nombre = el que se conoce de esa persona (el de su enlace, la ficha del grupo): solo para la fila «esperando que acepte»
  addByNexoId(id, inviteCode, x, nombre) {
    var self = this, nx = _normId(id), no = self.addNoVale(nx, nombre); if (no) return Promise.reject(no);
    var fi = fichaDe(nx); if (fi && !nombre) nombre = fi.nombre; // F-222: ya contestó quién es
    var _mp = myProfile(); // perfil 2b: mando mis datos ENMASCARADOS (los completos van al aceptar, por E2E)
    var extra = { ph: maskPhone(_mp.phone), em: maskEmail(_mp.email) };
    if (inviteCodeOk(inviteCode)) extra.ic = inviteCode; // 3129: viene de su enlace de invitación (en su bandeja: «aceptó tu invitación»)
    var xs = extra.ic ? inviteExtra(x) : null;
    if (xs) { extra.is = xs.s; extra.sealTo = xs.pk; } else if (fi) extra.sealTo = fi.pk;
    // F-90: apuntada ANTES de salir: quien aún me tiene contesta al momento y su «sí» llegaba antes que el apunte (parecía una solicitud suya)
    var antes = self._reqStore('nexo_req_out').find(function(o) { return o.id === nx; });
    var out = self._reqStore('nexo_req_out').filter(function(o) { return o.id !== nx; });
    var ent = extra.ic ? { id: nx, at: Date.now(), ic: extra.ic } : { id: nx, at: Date.now() }; // DOC2 #3: con su código (su «sí» viene con él)
    if (nombre) ent.name = String(nombre).replace(/[<>]/g, '').slice(0, 30);
    if (xs) { ent.k = xs.pk; ent.is = xs.s; } // seguridad 07-12: la clave de su enlace (solo vale su «sí» con esta); is, el secreto, para mandarla otra vez igual (F-176)
    else if (fi) ent.k = fi.pk; // la clave que dijo su teléfono, y de la que sale su ID
    out.unshift(ent); cancelaOlvida(nx);
    self._reqSave('nexo_req_out', out);
    return self.net.sendRequest(nx, 'req', self.localDeviceName || '', extra).catch(function(e) { // no salió: como estaba
      var sin = self._reqStore('nexo_req_out').filter(function(o) { return o.id !== nx; });
      if (antes && !cancelada(nx)) sin.unshift(antes);
      self._reqSave('nexo_req_out', sin);
      throw e;
    }).then(function() {
      _safeDispatchEvent('nexo:ble:reqSent', { id: nx });
      if (!fi && typeof self.net.fichaPide === 'function') self.net.fichaPide(nx).catch(function() {}); // F-222: cuando conteste, la fila dice quién es
      // F-79: con una cuenta vieja el otro no puede comprobarla y la descarta: se dice, y si su teléfono se ve ahora, sale de cerca
      return cuentaVieja(self.localNexoId).then(function(vieja) {
        if (!vieja || isBlocked(nx)) return true;
        var dev = self.foundDevices && self.foundDevices.get(nx);
        if (dev && Date.now() - (dev.lastSeen || 0) < 60000) self._cercaPendiente(nx.toUpperCase(), dev);
        return { cerca: 'falta' };
      });
    });
  },

  // F-176: mi solicitud caducó sin respuesta: la misma otra vez (su enlace se conserva entero: sigue siendo «aceptó tu invitación» y solo vale su «sí» con esa clave)
  reqOtraVez(id) {
    var self = this, nx = _normId(id), o = self._reqStore('nexo_req_out').find(function(x) { return x.id === nx; });
    if (!o || !self.net) return Promise.reject(new Error(t('add_err_nonet', 'Esta versión no tiene internet')));
    var mp = myProfile(), extra = { ph: maskPhone(mp.phone), em: maskEmail(mp.email) };
    if (o.ic) extra.ic = o.ic;
    if (o.k) { extra.sealTo = o.k; if (o.is) extra.is = o.is; }
    var pon = function(e) { self._reqSave('nexo_req_out', [e].concat(self._reqStore('nexo_req_out').filter(function(x) { return x.id !== nx; }))); };
    cancelaOlvida(nx); pon(Object.assign({}, o, { at: Date.now() })); // apuntada ANTES de salir, como la primera (F-90)
    return self.net.sendRequest(nx, 'req', self.localDeviceName || '', extra).then(function() { _safeDispatchEvent('nexo:ble:reqSent', { id: nx }); }, function(e) { if (!cancelada(nx)) pon(o); throw e; });
  },

  // Llega algo a mi buzón de solicitudes (lo descifró net_link). req = me quieren agregar; acc = aceptaron mi solicitud.
  _onNetRequest(info) {
    var self = this, nx = _normId(info && info.id), pk = info && info.pk, name = (info && info.name) || '';
    if (!/^nx[0-9a-z]{8}$/.test(nx) || typeof pk !== 'string') return;
    // S8 (seguridad, E-7): el ID sale de su clave (cuenta nueva) y la firma no vale (o no viene): reenviada/redirigida o forjada → fuera.
    // «Sin firma» en la bandeja queda solo para las cuentas viejas (ID al azar: no hay nada que comprobar)
    if (info.idk && !info.sgOk && !info.near) { console.warn('[REQ] ' + nx + ': su ID sale de su clave y la firma no vale' + (info.fr ? ' (fuera de 7 d o ts a futuro: reloj o replay viejo)' : '') + ': descartada'); return; } // S21: el descarte por reloj queda dicho en el registro
    var cur = _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; });
    if (info.kind === 'gone') { if (info.sgK) llegaFuera(nx, pk, info.ts); return; } // F-90 (nunca abre una solicitud)
    if (info.kind === 'off') { if (info.sgK) llegaCancela(self, nx, pk, info.ts); return; } // dueño 27-12: retira la solicitud que me mandó
    if (info.kind === 'req' && retirada(nx, pk, info.near ? info.rt : info.ts)) { console.log('[REQ] ' + nx + ' ya había retirado esta solicitud: no entra'); return; } // i18n-ok: registro
    if (cur) { // ya es contacto
      if (info.va) self._guardaVale(nx, info.va); // F-104 (bloqueado también: no sale nada, y si lo desbloqueo ya no volvería a llegar)
      // F-90: firmado con la clave que tengo suya: me tiene, o quiere agregarme otra vez. Yo lo conservo: eso es mi «sí» (de cerca ya era así)
      if (cur.publicKey && pk === cur.publicKey && info.sgK) {
        if (info.kind === 'req' && !info.bc && !isBlocked(nx) && !info.near && self.net && self._reqFlood(nx, true)) self.net.sendRequest(nx, 'acc', self.localDeviceName || '', { sealTo: pk }).catch(function() {});
        var debo = info.kind === 'acc' && self._reqStore('nexo_req_out').some(function(x) { return x.id === nx && !x.cv; }); // antes de meTiene, que la quita
        meTiene(self, nx, pk, info.ts, info.kind === 'req');
        if (debo) valePende(self, nx, true); // F-104: lo agregué por otro lado antes de su «sí»
        return;
      }
      if (!cur.publicKey && traeSuClave(self, nx, pk, info)) return; // F-229: me lo compartieron sin su clave
      // Seguridad 07-12 (punto 2e): con OTRA clave nunca se sustituye: va al flujo de «clave cambiada» de siempre, y solo si la solicitud
      // viene FIRMADA con esa clave (prueba de que la tiene) y es posterior a la última clave aceptada; si no, se ignora
      if (cur.publicKey && pk !== cur.publicKey && pk !== cur.rejectedKey) {
        if (info.sgOk && Number(info.ts) > (cur.keyAcceptedAt || cur.addedAt || 0) && Number(info.ts) < Date.now() + 600000 && typeof self._noteSenderKey === 'function') { if (self._reqFlood(nx, false)) self._noteSenderKey(nx, pk); }
        else console.warn('[REQ] ' + nx + ' (ya es contacto) con otra clave y sin firma válida: ignorada');
      }
      return;
    }
    if (isBlocked(nx)) { console.log('[BLOQUEO] Solicitud de ' + nx + ' (bloqueado): descartada'); return; } // bloqueo (24-11)
    var out = self._reqStore('nexo_req_out');
    var isMyAcc = info.kind === 'acc' && out.some(function(x) { return x.id === nx; });
    // dueño 27-12: aceptó una que cancelé: no se agrega sola por ningún camino; entra en la bandeja y se pregunta
    var canc = info.kind === 'acc' && !isMyAcc ? cancelada(nx) : null;
    if (canc && canc.k && canc.k !== pk) { console.warn('[REQ] ' + nx + ' acepta una cancelada con otra clave: descartada'); return; } // i18n-ok: registro
    // F-104: una aceptación que no espero y trae vale es solo para dármelo (senal_vale.js): al «sí» que tengo por confirmar, o a nadie
    if (info.kind === 'acc' && info.va && !isMyAcc && !canc) {
      var lv = self._reqStore('nexo_req_in'), ev = lv.find(function(x) { return x.id === nx && x.pk === pk && !x.va; });
      if (ev) { ev.va = info.va; ev.n4 = 1; self._reqSave('nexo_req_in', lv); }
      return;
    }
    // S8 (validador, condición 3): sin firma válida (o de una cuenta vieja: ID al azar, que no sale de la clave) el ID no prueba nada: un
    // impostor pone el ID de otro con SU clave. Solo entra si ya tengo ese ID con ESA MISMA clave (una solicitud previa en la bandeja o
    // la clave que me dio su enlace / de cerca en mi solicitud saliente); si no, se descarta. De cerca (near) va por su propio flujo.
    if (!info.near && !info.sgOk) {
      var _o3 = out.find(function(x) { return x.id === nx; }), _p3 = self._reqStore('nexo_req_in').find(function(x) { return x.id === nx; });
      if (!((_p3 && _p3.pk === pk) || (_o3 && (_o3.k === pk || _o3.pk === pk)))) { console.warn('[REQ] ' + nx + ' sin firma válida y sin esa clave guardada: descartada'); return; }
    }
    // Anti-IA: frenar una inundación de solicitudes antes de tocar nada (buzón, avisos). El exceso se descarta en silencio.
    // SEG-E: la firmada entera (n3) que corrige una copia sin esa firma de la MISMA solicitud no cuenta para el freno (pasa una vez)
    var _p0 = self._reqStore('nexo_req_in').find(function(x) { return x.id === nx; }), corrige = !!(((info.n3 && _p0 && !_p0.n3) || (info.n4 && _p0 && !_p0.n4)) && info.sgOk && _p0.pk === pk && _p0.sk && Number(_p0.sk.ts) === Number(info.ts));
    // (frenada: solo queda por ver si trae el nombre firmado que le falta a la copia de la bandeja; si no, vista, para que no vuelva tras rechazarla)
    // F-216: las dos solicitudes se cruzaron (la suya llegó con la mía ya salida): su «sí», comprobado, tampoco es repetición. Uno por solicitud mía
    var mia = isMyAcc ? out.find(function(x) { return x.id === nx; }) : canc && { at: canc.sal, k: canc.k }, paso = self._reqSi || (self._reqSi = new Map());
    var suSi = !!mia && (info.sgOk || mia.k === pk || mia.pk === pk) && paso.get(nx) !== mia.at;
    if (!corrige && !self._reqFlood(nx, isMyAcc || !!canc, suSi ? Infinity : mia ? Number(mia.at) : undefined)) {
      // dueño 27-12: la canceló y la mandó otra vez enseguida: la de la bandeja cuenta como la nueva, y el aviso de la anterior, si llega después, no la quita
      if (_p0 && info.kind === 'req' && info.sgOk && _p0.pk === pk && Number(info.ts) > (_p0.rt || 0)) { _p0.rt = Number(info.ts); self._reqSave('nexo_req_in', self._reqStore('nexo_req_in').map(function(x) { return x.id === nx ? _p0 : x; })); }
      return _p0 && !_p0.near && ((info.n3 && !_p0.n3) || (info.n4 && !_p0.n4)) && _p0.pk === pk ? false : undefined;
    }
    if (suSi) paso.set(nx, mia.at);
    // 3207: aceptó por internet una solicitud que le mandé DE CERCA, con la misma llave que me dijo de cerca → agregado (dueño 17-11)
    var outE = out.find(function(x) { return x.id === nx; });
    if (isMyAcc && outE && outE.near && outE.pk && outE.pk === pk && typeof self._nearAddContact === 'function') {
      self._nearAddContact(nx, name || outE.name || '', pk, null, info.sgOk === true); // la llave se dijo de cerca (outE.pk = kx directo); SEG-M4: y la aceptación viene firmada con ella
      self._guardaVale(nx, info.va); // F-104
      _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: name || outE.name || '' });
      return;
    }
    // SEC-2 (07-11): una 'acc' que acepta MI solicitud saliente ya NO agrega la clave EN SILENCIO. Un impostor que conozca
    // tu NEXO ID y el del destino (ambos semi-públicos) podía forjar una 'acc' con SU clave mientras tuvieras una solicitud
    // saliente pendiente, y se colaba como «ese contacto» sin que te enteraras (hombre en el medio). Ahora TODA 'acc'/'req'
    // va a la BANDEJA para confirmarla a conciencia; al confirmar se agrega «sin verificar» y conviene comparar el número de
    // seguridad. La 'acc' a una solicitud mía se marca (acc:true) para mostrarla como «aceptó tu solicitud».
    // CI 3298 (solicitudcerca N5): una 'acc' con OTRA llave que la que ese teléfono me dijo de cerca NO consume mi solicitud
    // saliente (antes la borraba y, cuando llegaba la aceptación buena, ya no se reconocía: se quedaba sin agregar)
    // Seguridad 07-12 (punto 2a): mi solicitud salió de un enlace nuevo (con su clave): solo vale un «sí» con ESA clave; otro se descarta
    // (no consume mi solicitud: la buena sigue esperándose)
    if (isMyAcc && outE && outE.k && outE.k !== pk) { console.warn('[INVITE] Aceptación de ' + nx + ' con una clave que NO es la de su enlace: descartada'); return; }
    var kxE = self._kxPeers && self._kxPeers.get(nx), wantPk = (outE && outE.pk) || (kxE && kxE.pk) || '';
    var wrongKey = !!(outE && outE.near && wantPk && wantPk !== pk);
    // 06-12 (CI 3228, solicitudcerca N5; también con la 3226): si mi solicitud fue DE CERCA y aún no sé su llave (su kx no llegó), una
    // 'acc' cualquiera la consumía: la aceptación buena llegaba después, ya no se reconocía, y quedábamos a medias (él con mi llave, yo
    // sin la suya; su enlace «no probó ser él» y lo suyo no salía). La regla: una solicitud de cerca solo la cierra una aceptación con
    // la llave dicha de cerca (arriba: agregado) o el propio usuario (aceptar/rechazar en la bandeja); lo demás va a la bandeja y ella sigue.
    if (isMyAcc && !wrongKey && !info.keepOut && !(outE && outE.near)) self._reqSave('nexo_req_out', out.filter(function(x) { return x.id !== nx; })); // ya respondió: fuera de salientes
    // DOC2 #3 (dueño 29-11: «picar el link y entrar a través de un amigo cuenta como su sí»): (a) una 'acc' a MI solicitud que
    // llevaba el código de SU invitación y lo devuelve igual → agregado sin confirmar (el código solo lo tenemos él y yo: un impostor
    // que forje la 'acc' no lo sabe, así que SEC-2 sigue cubierto); (b) una 'req' con el código de una invitación MÍA vigente y sin
    // usar → la acepto sola (el enlace lo hice yo: es mi «sí») y le devuelvo el código en la 'acc'.
    // Prueba destructiva 3247 (zona 3): además, la clave tiene que estar probada: o es la de SU enlace (outE.k, la trajo el enlace mismo:
    // quien forje la 'acc' con ella no puede leer nada) o la 'acc' viene FIRMADA por esa clave con un ID que sale de ella (info.sgOk,
    // net_link). El código de la invitación viajó por un canal que no es nuestro (WhatsApp…): sin eso va a la bandeja (a mano).
    if (isMyAcc && !wrongKey && outE && outE.ic && info.ic === outE.ic && ((outE.k && outE.k === pk) || info.sgOk)) {
      self.addSharedContacts([{ nexoId: nx, name: name || '', publicKey: pk, nt: 1 }], null);
      self._guardaVale(nx, info.va); if (!outE.cv) valePende(self, nx, true); // F-104
      self._reqSave('nexo_req_in', self._reqStore('nexo_req_in').filter(function(x) { return x.id !== nx; }));
      if (self.net) self.net.greet();
      console.log('[INVITE] ' + nx + ' aceptó con el código de su invitación: agregado');
      _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: name || '', invite: true });
      return;
    }
    // DUEÑO 2-01 (escrito, avisado del riesgo): quien recibe un enlace solo lo acepta o no; quien lo mandó ya dijo que sí → se acepta solo (abajo, porEnlace),
    // y se le avisa. Solo el PRIMERO que llega sellado, con el secreto del enlace y firmado; los demás, y los enlaces sin secreto, a mano.
    // Prueba destructiva 3248 (decisión C del dueño, 08-12; cambiada el 2-01): quien entra con MI enlace ya NO se agrega solo: el enlace es un pase al
    // portador (quien lo tenga, reenviado o robado, entraba con su propia clave y el nombre que quisiera). Va a la bandeja como «aceptó tu
    // invitación» y se acepta a mano; al aceptar le devuelvo el código y él me agrega solo (lo pidió él al tocar mi enlace). Antes
    // (seguridad 07-12, puntos 2c/2d): el enlace nuevo con su secreto agregaba solo con aviso para deshacer.
    var all = self._reqStore('nexo_req_in'), prev = all.find(function(x) { return x.id === nx; });
    // 3129: trae el código de una invitación MÍA vigente → «aceptó tu invitación» (un uso). Se acepta a mano (SEC-2).
    // S8 (seguridad, P-16): el código se MIRA al llegar (no se gasta: si no, cualquiera que lo viera lo quemaba con una solicitud cualquiera)
    // y cuenta solo si llegó SELLADA a mi clave con el secreto (is) del enlace; se gasta al aceptarla (acceptRequest)
    // S8 (validador, condición 2): «aceptó tu invitación» de antes solo se hereda con la MISMA clave
    var conCodigo = !isMyAcc && info.kind === 'req' && !!(info && info.ic) && !!info.sealed && _secretOk(info.ic, info.is) && takeInviteCode(info.ic, false), inv = !!(prev && prev.inv && prev.pk === pk) || conCodigo;
    var porEnlace = conCodigo && !canc && info.sgOk === true && !info.near && !(prev && prev.pk !== pk) && !window.NEXO_INV_A_MANO; // NEXO_INV_A_MANO: pruebas
    var inbox = all.filter(function(x) { return x.id !== nx; });
    // 3248 (decisión C): con su firma comprobada (sg) o sin ella (la tarjeta lo dice), y si sabe abrir lo sellado (sl)
    // SEG-E: el nombre y los datos que ya vinieron firmados no los cambia una copia sin esa firma
    var n3 = info && info.n3 ? 1 : 0, ph = (info && info.ph) || '', em = (info && info.em) || '';
    if (!n3 && !(info && info.near) && prev && prev.n3 && prev.pk === pk) { n3 = 1; name = prev.name; ph = prev.ph; em = prev.em; }
    var n4 = info && info.n4 ? 1 : 0, va = (n4 && info.va) || null; // F-104: ni el vale
    var mc = (n4 && info.mc) || (prev && prev.pk === pk && prev.mc) || null, sd = (n4 && info.sd) || (prev && prev.pk === pk && prev.sd) || null;
    if (!va && prev && prev.va && prev.pk === pk) { n4 = 1; va = prev.va; }
    // la copia por internet de una que llegó de cerca no le quita esa marca (aceptarla sigue siendo «de cerca»)
    if (!(info && info.near) && prev && prev.near && prev.pk === pk) info = Object.assign({}, info, { near: 1, pf: prev.pf, dev: prev.dev });
    inbox.unshift({ id: nx, pk: pk, name: name, n3: n3, n4: n4, va: va, mc: mc, sd: sd, sv: (isMyAcc && outE && !outE.cv) || canc || (prev && prev.pk === pk && prev.sv) ? 1 : 0, ph: ph, em: em, at: Date.now(), v: (isMyAcc && prev && prev.acc && prev.pk === pk && prev.v) || 0, acc: isMyAcc || !!canc, rt: Number(info.near && info.rt !== undefined ? info.rt : info.ts) || 0, inv: inv, bc: info && info.sgOk && (info.bc === 'correo' || info.bc === 'numero') ? info.bc : (prev && prev.pk === pk && prev.bc) || '', near: info && info.near ? 1 : 0, pf: info && info.near && info.pf === 1 ? 1 : 0, dev: (info && info.near && info.dev) || '', // 3207: near = llegó de cerca
      sg: info && info.sgOk ? 1 : 0, sl: info && info.sl ? 1 : 0, ic: inv && info.ic ? info.ic : ((prev && prev.ic) || ''),
      // S8: si llegó sellada y lo firmado, para volver a comprobarlo al aceptar (reqSigCheck)
      sealed: info && info.sealed ? 1 : 0, sgv: info && info.sgOk && typeof info.sgv === 'string' ? info.sgv : '',
      sk: info && info.sgOk ? { t: info.kind === 'acc' ? 'acc' : 'req', ts: Number(info.ts) || 0, ic: typeof info.sic === 'string' ? info.sic : (info.ic || ''), is: typeof info.sis === 'string' ? info.sis : (info.is || '') } : null });
    self._reqSave('nexo_req_in', inbox);
    _safeDispatchEvent('nexo:ble:reqIncoming', { id: nx, name: name, count: inbox.length, acc: isMyAcc || !!canc, enlace: porEnlace });
    if (porEnlace) self.acceptRequest(nx).then(function() { console.log('[INVITE] ' + nx + ' aceptó mi enlace: agregado'); _safeDispatchEvent('nexo:ble:entroConEnlace', { id: nx, name: name }); }).catch(function(e) { console.warn('[INVITE] ' + nx + ' se queda en la bandeja: ' + ((e && e.message) || e)); }); // i18n-ok: registro
    if (info && info.near && typeof self._pushAddKeysIfChanged === 'function') self._pushAddKeysIfChanged(); // diag. 3232
  },

  // 7A (23-11): alguien que no es contacto me escribe: a Solicitudes («te escribió»), con el mismo freno anti-inundación, y su mensaje
  // queda retenido (en memoria: si la app se cierra antes de aceptar, el otro lo vuelve a mandar porque no recibió ✓✓)
  _msgRequest(nx, name, pk, release, msgId, dev) {
    var self = this;
    if (typeof pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(pk)) return;
    // F-90: a quien eliminé, lo que escriba no le abre una solicitud ni se guarda, y sin ✓✓ (para volver, que me agregue)
    if (!removedLoaded()) { removedReady().then(function() { self._msgRequest(nx, name, pk, release, msgId, dev); }); return; }
    if (isRemoved(nx)) { console.log('[ADD] Llega algo de ' + nx + ', eliminado de mis contactos: descartado sin ✓✓'); avisaFuera(self, nx, pk, dev, true); return; } // i18n-ok: registro
    if (isBlocked(nx)) return; // F-104: lo bloqueé mientras se miraba esto
    var all = self._reqStore('nexo_req_in'), prev = all.find(function(x) { return x.id === nx; });
    if (!prev && !self._reqFlood(nx, false)) return;
    if (prev && prev.pk && prev.pk !== pk) { console.warn('[REQ] ' + nx + ' escribe con otra clave que su solicitud: retenido sin cambiarla'); return; }
    self._held = self._held || [];
    if (!(msgId && self._held.some(function(h) { return h.id === msgId && h.nx === nx; }))) {
      self._held.push({ nx: nx, release: release, id: msgId || null, ts: Date.now(), req: 1 });
      if (self._held.length > 50) (self._heldFuera || (self._heldFuera = new Set())).add((function(h) { return rxClave(h.nx, h.id); })(self._held.shift())); // S-29: sin ✓✓
    }
    if (prev && prev.msg && !prev.name && name) { prev.name = String(name).replace(/[<>]/g, '').substring(0, 40); self._reqSave('nexo_req_in', all); _safeDispatchEvent('nexo:ble:reqIncoming', { count: all.length }); }
    if (!prev) {
      all.unshift({ id: nx, pk: pk, name: String(name || '').replace(/[<>]/g, '').substring(0, 40), ph: '', em: '', at: Date.now(), acc: false, inv: false, near: 0, dev: '', msg: 1 });
      self._reqSave('nexo_req_in', all);
      console.log('[REQ] ' + nx + ' (no es contacto) me escribió: a Solicitudes');
      _safeDispatchEvent('nexo:ble:reqIncoming', { id: nx, name: name || '', count: all.length, msg: true });
    }
  },

  pendingRequests() { return this._reqStore('nexo_req_in'); },

  // Aceptar una solicitud entrante: agrego su clave (sin verificar), le aviso (acc) y el canal se enciende
  acceptRequest(id) {
    var self = this, nx = _normId(id);
    var req0 = self._reqStore('nexo_req_in').find(function(x) { return x.id === nx; });
    // F-165: me encontró por mi correo o mi número: mi sí vuelve por ahí, y se guarda ANTES de agregar. Si ahora no se puede, la solicitud se queda
    if (req0 && req0.bc && !req0.acc && !req0.sgv && !req0.near) return buscaAcepta(self, req0.pk).then(function(como) {
      if (como === 'ok') return self._acceptRequestNow(nx, true);
      if (como === 'no está') { self.rejectRequest(nx); throw new Error(t('add_err_gone', 'Esa solicitud ya no está')); }
      buscaNoAhora(); throw new Error('bg_no_ahora');
    });
    // S8 (seguridad): lo firmado que guardó la bandeja se vuelve a comprobar antes de agregar (una entrada cambiada o mal guardada no entra)
    if (req0 && req0.sgv && req0.sk && self.net && typeof self.net.reqSigCheck === 'function') {
      return self.net.reqSigCheck({ id: nx, pk: req0.pk, t: req0.sk.t, ts: req0.sk.ts, ic: req0.sk.ic, is: req0.sk.is, sg: req0.sgv }).then(function(ok) {
        if (ok) return self._acceptRequestNow(nx);
        console.warn('[REQ] ' + nx + ': la firma guardada ya no vale: no se agrega');
        self._reqSave('nexo_req_in', self._reqStore('nexo_req_in').filter(function(x) { return x.id !== nx; }));
        _safeDispatchEvent('nexo:ble:reqIncoming', { count: self._reqStore('nexo_req_in').length });
        throw new Error(t('add_err_gone', 'Esa solicitud ya no está'));
      });
    }
    return self._acceptRequestNow(nx);
  },
  _acceptRequestNow(id, porBusca) {
    var e = this._reqStore('nexo_req_in').find(function(x) { return x.id === _normId(id); }) || {}, debo = !!e.sv || valeFalta(this, id), p = this._acceptRequestYa(id, porBusca);
    this._guardaVale(id, e.va);
    if (debo) valePende(this, id, !!(e.acc || e.msg || porBusca)); // F-104: si no, lo lleva la aceptación que sale ahora
    return p;
  },
  // F-104: el vale de su solicitud se queda con el contacto
  _guardaVale(id, va) { var cs = va ? _getBLEContacts() : null; if (cs && valeAlContacto(cs, id, va)) _saveBLEContacts(cs); },
  _acceptRequestYa(id, porBusca) {
    var self = this, nx = _normId(id);
    var inbox = self._reqStore('nexo_req_in'), req = inbox.find(function(x) { return x.id === nx; });
    if (!req || !req.pk) return Promise.reject(new Error(t('add_err_gone', 'Esa solicitud ya no está')));
    // S8 (P-16): el código del enlace se gasta AQUÍ (un uso). Si otra solicitud ya lo gastó, esta sigue como una normal (sin devolverlo)
    if (req.inv && req.ic && !takeInviteCode(req.ic, true)) req = Object.assign({}, req, { inv: false, ic: '' });
    // 7A (23-11): «te escribió»: se agrega (la clave vino de él mismo, cifrando su mensaje) y aparece lo que mandó
    if (req.msg) {
      self.addSharedContacts([{ nexoId: nx, name: req.name || '', publicKey: req.pk }], null);
      self._reqSave('nexo_req_in', inbox.filter(function(x) { return x.id !== nx; }));
      var heldM = (self._held || []).filter(function(h) { return h.nx === nx; });
      self._held = (self._held || []).filter(function(h) { return h.nx !== nx; });
      heldM.forEach(function(h) { try { h.release(); } catch (e) {} });
      _safeDispatchEvent('nexo:ble:reqIncoming', { count: self._reqStore('nexo_req_in').length });
      return Promise.resolve();
    }
    // 3207: llegó de CERCA: se agrega como un teléfono cercano (su dirección y su paquete del kx) y se le contesta por el enlace
    // directo; también por internet si hay (allí, con la misma llave, también queda agregado)
    if (req.near && typeof self._nearAddContact === 'function') {
      var keysP = Promise.resolve(self._nearAddContact(nx, req.name || '', req.pk, req.dev || null, req.pf === 1)); // S-6: solo con prueba de posesión (pf, ble_near_req) apaga el aviso; sin ella, sigue
      _safeDispatchEvent('nexo:ble:reqIncoming', { count: self._reqStore('nexo_req_in').length });
      if (req.acc) { _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: req.name || '' }); return Promise.resolve(); }
      // 14-12 (diag. 3323): guardar → nativo con su llave → aceptar (ver _nearAddContact)
      return keysP.then(function() {
        self._sendNear(nx, 'acc', req.dev || null);
        if (!self.net || isBlocked(nx)) return; // F-104: lo bloqueé mientras se guardaba su llave
        var _mpn = myProfile();
        return self.net.sendRequest(nx, 'acc', self.localDeviceName || '', { ph: maskPhone(_mpn.phone), em: maskEmail(_mpn.email) }).catch(function() {});
      });
    }
    self.addSharedContacts([{ nexoId: nx, name: req.name || '', publicKey: req.pk, nt: 1 }], null);
    self._reqSave('nexo_req_in', inbox.filter(function(x) { return x.id !== nx; }));
    self._reqSave('nexo_req_out', self._reqStore('nexo_req_out').filter(function(x) { return x.id !== nx; })); // ya agregado: su solicitud saliente, cerrada
    if (self.net) self.net.greet();
    _safeDispatchEvent('nexo:ble:reqIncoming', { count: self._reqStore('nexo_req_in').length });
    // SEC-2: si esto CONFIRMA la aceptación de MI solicitud (req.acc), el otro ya me agregó al aceptar: no hace falta
    // devolverle otra 'acc' (evita un ida y vuelta infinito). El canal seguro se enciende con el saludo/greet de arriba.
    if (req.acc) { _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: req.name || '' }); return Promise.resolve(); }
    if (porBusca) return Promise.resolve(typeof self._keysNow === 'function' ? self._keysNow() : null).catch(function() {}); // F-165: su sí ya va por donde me buscó
    var _mp = myProfile(); // perfil 2b: al aceptar también mando mis datos enmascarados en la respuesta
    var accX = { ph: maskPhone(_mp.phone), em: maskEmail(_mp.email) };
    // 3248 (decisión C): entró con mi enlace y lo acepté a mano → le devuelvo el código (me agrega solo: lo pidió él) y, si sabe abrir lo
    // sellado, mi «sí» va sellado con su clave
    if (req.inv && req.ic) accX.ic = req.ic;
    accX.sealTo = req.pk; // S8 (validador, condición 1): mi «sí» va SELLADO a la clave de la solicitud (ya re-verificada si venía firmada)
    // 14-12 (diag. 3323): la aceptación sale cuando el nativo ya tiene su llave (guardar → nativo → aceptar)
    return Promise.resolve(typeof self._keysNow === 'function' ? self._keysNow() : null).then(function() {
      return self.net && !isBlocked(nx) ? self.net.sendRequest(nx, 'acc', self.localDeviceName || '', accX) : null;
    }).catch(function() {});
  },

  // Rechazar una solicitud entrante (no se agrega nada)
  rejectRequest(id) {
    var self = this, nx = _normId(id);
    self._held = (self._held || []).filter(function(h) { return !(h.nx === nx && h.req); }); // 7A: lo que escribió se tira
    self._reqSave('nexo_req_in', self._reqStore('nexo_req_in').filter(function(x) { return x.id !== nx; }));
    _safeDispatchEvent('nexo:ble:reqIncoming', { count: self._reqStore('nexo_req_in').length });
  },

  _sendViaNetMailbox(nexoId, content, msgId, seq) {
    var nx = _normId(nexoId);
    if (!this.net || !this.net.mailboxOk(nx) || !this.ackSystem) {
      // P4·F4 r2: con internet PROPIO pero sin buzón para este contacto (solo le queda el token del toque FCM, que despierta pero no entrega),
      // «le llega por buzón/FCM» no se cree (net.alcanza false) hasta que llegue algo real suyo. Sin internet propio no es falla de su buzón.
      try { if (this.net && this.ackSystem && hayNet(this.net) && typeof this.net.alcFalla === 'function') this.net.alcFalla(nx); } catch (x) {}
      return Promise.reject(Object.assign(new Error('Sin internet'), { code: 'PEER_ABSENT' }));
    }
    miraAviso(this, msgId, content); // F-178
    console.log('[NET] ' + msgId + ' al buzón de internet de ' + nx);
    var self = this;
    // P4·F4: si el buzón falla o no acusa en su plazo, «le llega por buzón/FCM» ya no se cree (net.alcanza false) hasta que llegue algo real suyo
    return this.ackSystem.sendWithRetry(_netId(nx), content, msgId, seq).catch(function(e) { try { if (self.net && typeof self.net.alcFalla === 'function') self.net.alcFalla(nx); } catch (x) {} throw e; });
  },

  // vista = true: SOLO la cabecera del chat (main.js). Con el contacto «ido» por su «me voy» pero alcanzable por buzón/FCM (net.alcanza),
  // el ícono de internet sigue (camino alcanzable). El resto de llamadores (despertar, diagnósticos, estados) siguen con «none»: ahí
  // «internet» significa enlace VIVO (2976).
  // #3489: linkOf/viasOf llaman a _linkOf por BLE_LINK_METHODS (no por this): quien toma prestado linkOf (lanhechos E6c, el llamador real) no trae _linkOf.
  linkOf(nexoId, vista) {
    var via = BLE_LINK_METHODS._linkOf.call(this, nexoId, vista === true ? 'text' : undefined); // F-268: lo que se ve, el camino de un texto, como el aro de la lista (sin tipo, el orden es el de los archivos: internet antes que Bluetooth)
    if (vista === true && via === 'none') { try { if (this.net && typeof this.net.alcanza === 'function' && this.net.alcanza(_normId(nexoId))) return 'internet'; } catch (e) {} }
    return via;
  },

  // Caminos por los que le llego (lista de contactos): el enlace de linkOf y, si alcanza, internet (buzón/FCM); sin repetir
  viasOf(nexoId) {
    var nx = _normId(nexoId), out = [], v = BLE_LINK_METHODS._linkOf.call(this, nx, 'text');
    if (v && v !== 'none') out.push(v === 'gw' ? 'internet' : v);
    try { if (out.indexOf('internet') < 0 && this.net && typeof this.net.alcanza === 'function' && this.net.alcanza(nx)) out.push('internet'); } catch (e) {}
    return out;
  },

  _linkOf(nexoId, tipo) {
    var nx = _normId(nexoId);
    if (this.lan && this.lan.canReach(nx)) return 'wifi';
    var dev = tipo ? this._resolveDeviceIdForNexoId(nx, false, tipo) : this._resolveDeviceIdForNexoId(nx);
    if (_netNx(dev)) {
      // 2976 (primer diagnóstico AUTOMÁTICO del dueño, 09-11 16:01, «pendiente viejo… enlace internet»): un contacto cuyo
      // identificador guardado es «net:…» (agregado por ID / solo internet) daba «internet» aunque estuviera APAGADO. Con eso
      // _wakeSleepingPeer no lo tocaba al abrir el chat («ya hay enlace vivo») y el bucle de toques por pendientes lo daba por
      // «ya alcanzable» y lo BORRABA: un texto llevaba 25 h ⏳ sin un solo toque FCM. «internet» = EN LÍNEA por internet
      // (canReach, lo que ya usa _linkUp); si no lo está, sigue (puente Jump o nada).
      if (this.net && typeof this.net.canReach === 'function' && (typeof this._netLlego === 'function' ? this._netLlego(nx) : this.net.canReach(nx))) return 'internet';
    } else {
      var st = dev ? this._getDeviceState(dev).state : null;
      if (st === BLE_STATES.READY_TO_CHAT || st === BLE_STATES.NOTIFICATIONS_READY) return 'bluetooth';
    }
    if (this.relay && this.relay.relayHop(nx)) return 'jump';
    return 'none';
  },

  // P2 (dueño 01-11): al ABRIR el chat con un contacto DORMIDO (sin enlace directo vivo), pedir el «toque» FCM por
  // internet para que despierte ANTES de que el usuario escriba — así el 1er mensaje no espera ni se pierde, el enlace se
  // forma antes y aparece el tipo de conexión. Si ya hay enlace (Wi-Fi/Bluetooth/internet), no hace nada. El propio _wake
  // tiene throttle por par, así que abrir el chat varias veces no spamea. Devuelve 'waking' si lanzó el toque, o el via.
  // 3073 (dueño 14-11: «con un texto no hay problema, pero con un audio o un archivo se tarda en despertar el otro… manda un
  // despertador cuando uno entra al chat»): con `why` (al abrir el chat, al abrir «adjuntar» o al empezar a grabar un audio) se
  // despierta AUNQUE haya enlace Bluetooth o el otro parezca en línea por internet: eso lo sostiene su parte nativa con la app
  // dormida (los textos pasan, pero un audio o un archivo necesitan su app despierta para bajarlo y confirmar los trozos). Solo
  // el Wi-Fi comprobado garantiza su app despierta. El toque tiene su freno por contacto (8 s) en net_link.
  _wakeSleepingPeer(nexoId, why) {
    var nx = _normId(nexoId);
    var via = this.linkOf(nx);
    // Wi-Fi comprobado: su app contestó, está despierta; salvo que lo avale solo su teléfono o su app haya callado (F-169)
    if (via === 'wifi' && !(why && this.lan && typeof this.lan.sinApp === 'function' && this.lan.sinApp(nx))) return via;
    if (!why && (via === 'bluetooth' || via === 'internet')) return via; // ya hay enlace vivo: nada que despertar
    var woke = !!(this.net && typeof this.net.wakeFor === 'function' && this.net.wakeFor(nx, why));
    if (woke) this._wakingPeer = { nx: nx, t: Date.now() };
    return woke ? 'waking' : via;
  },

  // F-161: al abrir el chat, sin haber escrito nada: se toca si no hay enlace vivo o si le queda algo mío sin confirmar. Con Bluetooth o internet
  // vivos y nada pendiente no hay nada que entregar (al adjuntar o grabar, y con cada mensaje, se toca igual), y Google baja la prioridad de los
  // toques que no acaban en un aviso.
  _wakeAlAbrir(nexoId) {
    var self = this, via = self.linkOf(_normId(nexoId)), why = 'al abrir el chat'; // i18n-ok: registro
    if (via !== 'bluetooth' && via !== 'internet') { self._wakeSleepingPeer(nexoId, why); return Promise.resolve(); }
    return Promise.resolve(self._wakeStuckPending(_normId(nexoId))).then(function(p) { if (p) self._wakeSleepingPeer(nexoId, why); });
  },

  // P2: ¿estamos esperando que ESTE contacto despierte (toque lanzado hace poco y aún sin enlace)? La interfaz lo usa para
  // mostrar «Conectando…» en el subtítulo mientras llega la presencia del otro; al formarse el enlace, el via real manda.
  isWaking(nexoId) {
    var w = this._wakingPeer;
    return !!(w && w.nx === _normId(nexoId) && (Date.now() - w.t) < 30000);
  }
};
