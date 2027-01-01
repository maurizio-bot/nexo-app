import { smDe } from './sello_marcas.js'; import { rtDe } from './sello_oculto.js';
import { _getBLEContacts, _normMac, _normId, _loadPinnedFromVault, _loadSeqCounter, _saveSeqCounter, _loadDeviceUUID, _generateUUID, _lanId, _netId, _getContactByUUID, _safeDispatchEvent, _getOrCreateNexoId, _hasNativeMethod, _safeNativeCall, _isBLEContact, BLE_STATES } from './ble_helpers.js';
import { retVuelve } from './rx_retenidos.js';
import { e2eAckKey } from '../vault/e2e_crypto.js';
import { nexoIdNotice, nexoIdNoticeDone, _vaultLoadMessages, _isResendable, _pendMaybe } from './ble_helpers.js';
import { _showInfoToast } from './toast.js';
import { isBlocked } from './bloqueo.js';
import { pushAvisosSiCambio } from './chat_hide_preview.js';
import { t } from './i18n.js';
import { elegir, internetCuenta } from '../core/ruta/elegir.js'; // M11c (06-12): el único que decide por qué camino
import * as dv2 from '../core/ruta/diag_v2.js'; // diagnóstico v2: línea CAMB
import { nuevo as rutaNuevo, puedeCambiar, anotarCambio, RUTA } from '../core/ruta/contacto_ruta.js'; // F5 e3 o1: anti-oscilación de la bajada por calidad
import { arranqueFalla } from './arranque_red.js'; // F-156
import { corteDe } from './ble_corte.js'; // F-259
import { parseLinks } from './ble_link_view.js'; // Grande 14 E2: `proven` de S4 por enlace
// Diagnóstico v2 (evento ENL+/ENL-, D1b resto): un camino directo con el contacto que sube o baja, de los mismos hechos de elegir().
// Función suelta (no método): _rutaElegir también se usa prestado sobre otros objetos (pruebas de calidad)
function _rutaEnl(self, nx, h) {
  var m = self._rutaEnlUlt || (self._rutaEnlUlt = new Map()), r = dv2.cambiosEnlace(nx, m.get(nx), h.netGracia ? Object.assign({}, h, h.yoPrestado ? { gw: true } : { net: true }) : h, h.now);
  m.set(nx, r.estado); if (m.size > 400) m.delete(m.keys().next().value);
  r.lineas.forEach(function(l) { console.log(l); }); // i18n-ok: registro
  // D1 (13-12): el enlace que sube y baja (≥ 4 veces en 2 min) es un ANOM bucle, con tope 1 por contacto y camino cada 5 min
  r.lineas.forEach(function(l) { var c = / cam=(\S+)/.exec(l); _anom({ tipo: 'ENL', nx: nx, cam: c ? c[1] : '', up: / ENL\+ /.test(l), ms: h.now }); });
  _huecoVigila(self, nx, !Object.keys(r.estado).length, h.now);
}
// D1 (13-12): ANOM hueco = > 20 s sin NINGÚN camino con el contacto (ni Bluetooth, Wi-Fi, internet, puente de internet ni Jump) y algo suyo
// en cola. Desde los mismos hechos de elegir(): al quedar sin camino se anota desde cuándo y se mira otra vez a los 20 s (una espera por
// contacto); al volver un camino se olvida. La cola es la de verdad (lo pendiente en el almacén).
// F-211: después de mirar, la siguiente es a los 5 min (el tope que ya tiene el aviso). ANTES, relayHop() volvía a entrar aquí por _rutaElegir y
// se armaba otra vez a 1 s: con 24 contactos lejos y algo pendiente, miles de lecturas de historial por minuto con la app quieta.
function _huecoVigila(self, nx, sinCamino, ahora) {
  var m = self._huecoSin || (self._huecoSin = new Map()), e = m.get(nx);
  if (!sinCamino) { if (e) { clearTimeout(e.timer); m.delete(nx); } return; }
  if (!e) { e = { desde: typeof ahora === 'number' ? ahora : Date.now(), timer: null }; m.set(nx, e); if (m.size > 400) { var k0 = m.keys().next().value; clearTimeout(m.get(k0).timer); m.delete(k0); } }
  if (e.timer) return;
  var arma = function(ms) { clearTimeout(e.timer); e.timer = setTimeout(mira, ms); };
  var mira = function() {
    if (m.get(nx) !== e) return;
    arma(dv2.ANOM_TOPE_MS + 500); // antes de mirar la ruta: con reloj puesto, volver a entrar no arma otro
    try {
      var hh = self._rutaHechos(nx);
      if (hh.ble || hh.lan || hh.net || hh.gw) { clearTimeout(e.timer); m.delete(nx); return; }
      if (self.relay && typeof self.relay.relayHop === 'function' && self.relay.relayHop(nx)) return;
      // lo pendiente, como lo carga la vuelta de reenvío (ble_messages._resendPendingMessages)
      _pendMaybe(nx).then(function(tiene) { // F-191: con cada contacto lejos y cada 20 s se leía su historial entero solo para esta línea
        if (!tiene) return null;
        return typeof window !== 'undefined' && typeof window.vaultGetPendingMessages === 'function' ? window.vaultGetPendingMessages(nx)
          : _vaultLoadMessages(nx).then(function(ms) { return (ms || []).filter(function(x) { return _isResendable(x, nx); }); });
      }).then(function(p) {
        if (m.get(nx) !== e || !p || !p.length) return;
        _anom({ tipo: 'HUECO', nx: nx, sinCaminoMs: Date.now() - e.desde, cola: p.length });
        arma(dv2.ANOM_TOPE_MS + 500); // desde el aviso, no desde que se empezó a leer: si no, el tope se comería el siguiente
      }).catch(function() {});
    } catch (er) {}
  };
  arma(Math.max(1000, e.desde + dv2.ANOM_HUECO_MS + 500 - Date.now()));
}
// D1 (13-12, DIAGNOSTICO.md §2.3): las anomalías que la app marca sola salen al registro como línea v2 ANOM (diag_v2.anomalias, con su
// tope); el diagnóstico las lleva en la capa de eventos con ±20 líneas del crudo alrededor (compose.js). window.NEXO_anom para los demás.
var _anomSt = {};
function _anom(ev) {
  try { dv2.anomalias(_anomSt, ev, Date.now()).forEach(function(l) { console.log(l); }); } catch (e) {} // i18n-ok: registro
}
// D1: un flujo T cerrado (diag_v2.flujoT) al registro; su ANOM lento con el mismo tope que las demás (1 por flujo cada 5 min)
var _lentoUlt = {};
function _flujo(flujo, id, etapas, fin) {
  try {
    var now = Date.now();
    dv2.flujoT(flujo, id, etapas, now, fin).lineas.forEach(function(l) {
      if (/ ANOM /.test(l)) { if (_lentoUlt[flujo] && now - _lentoUlt[flujo] < dv2.ANOM_TOPE_MS) return; _lentoUlt[flujo] = now; }
      console.log(l); // i18n-ok: registro
    });
  } catch (e) {}
}
// D1: el envío de un texto (ble_ack: pendingAcks) como flujo T: cola → cifrar → salir → ack (fin= la etapa que faltó si se rinde)
function _tEnvio(entry, id, rinde) {
  if (!entry || !entry.t0 || entry.raw || entry.quiet) return;
  var et = [['cola', entry.t0], ['cifrar', entry.t0 + (entry.seal || 0)]];
  if (entry.firstOut) et.push(['salir', entry.firstOut]);
  if (!rinde) et.push(['ack', Date.now()]);
  _flujo('envio', id, et, rinde ? (entry.firstOut ? 'ack' : 'salir') : undefined);
}
// D1: un texto que SALIÓ (el camino lo aceptó) y sigue sin confirmación (ble_ack._onAckTimeout) → ANOM noack (> 30 s, diag_v2.anomalias)
function _noAck(entry, id, nx) {
  if (!entry || entry.raw || entry.quiet || !entry.firstOut) return;
  _anom({ tipo: 'NOACK', nx: nx || '', id: id, esperaMs: Date.now() - entry.firstOut, camino: dv2.camDeDispositivo(entry.deviceId) });
}
// D1: el enlace Bluetooth como flujo T (de _setDeviceState): conectar → servicios → listo; caído antes de estar listo = fin=<lo que faltó>
var _CONN_ETAPA = { connecting: 'conectar', discovering_services: 'servicios', notifications_ready: 'listo', ready_to_chat: 'listo' };
function _tConn(self, mac, estado) {
  var m = self._connFlujo || (self._connFlujo = new Map()), f = m.get(mac), et = _CONN_ETAPA[estado];
  if (estado === 'connecting') { if (!f) { m.set(mac, [['conectar', Date.now()]]); if (m.size > 64) m.delete(m.keys().next().value); } return; }
  if (!f) return;
  if (et === 'servicios') { if (f[f.length - 1][0] !== 'servicios') f.push(['servicios', Date.now()]); return; }
  m.delete(mac); var id = String(mac).replace(/[^0-9a-z]/gi, '').slice(-4); // como ctc=: solo los 4 últimos (el crudo no lleva IDs enteros)
  if (et === 'listo') { f.push(['listo', Date.now()]); _flujo('conn', id, f); }
  else if (estado === 'disconnected' || estado === 'error') _flujo('conn', id, f, f[f.length - 1][0] === 'servicios' ? 'listo' : 'servicios');
}
if (typeof window !== 'undefined') { window.NEXO_anom = _anom; window.NEXO_flujoT = _flujo; window.NEXO_tEnvio = _tEnvio; window.NEXO_noAck = _noAck; window.NEXO_tConn = _tConn; }
// 06-12 (auditoría, hallazgo 15): un fallo en una decisión de enrutado ya no se traga en silencio: al registro con [RUTA-ERR] y contado
// para el diagnóstico (window.NEXO_rutaErr = { total, por: { etiqueta: n } }).
export function _rutaErr(owner, tag, e) {
  try {
    var c = (typeof window !== 'undefined') ? (window.NEXO_rutaErr = window.NEXO_rutaErr || { total: 0, por: {} }) : { total: 0, por: {} };
    c.total++; c.por[tag] = (c.por[tag] || 0) + 1;
    if (c.por[tag] <= 5 || c.por[tag] % 50 === 0) console.warn('[RUTA-ERR] ' + tag + ': ' + ((e && e.message) || e) + (c.por[tag] > 1 ? ' (×' + c.por[tag] + ')' : '')); // i18n-ok: registro
  } catch (x) {}
}

// Diag. 3232: una solicitud de cerca vale para firmar la prueba de vida del enlace mientras está en curso (como _nearReadyHook)
const ADD_KEYS_MS = 600000;
const KEYS_NOW_MAX_MS = 1500; // 14-12: tope de espera de las llaves al nativo antes de aceptar
// Métodos de BLEInterface: ARRANQUE y vuelta de la app: contactos, NEXO ID, estados viejos, a qué enlace va cada contacto, MTU, primer plano / segundo plano.
// Reestructuración 15-11: movidos TAL CUAL desde ble_interface.js, que los une a la clase (como métodos normales).
export const bleStartup = {


  _loadContactsAndInit() {
    var self = this;
    var contacts = _getBLEContacts();
    if (contacts && contacts.length > 0) {
      contacts.forEach(function(c) {
        if (c.deviceId && (c.nexoId || c.deviceUUID)) {
          var nd = _normMac(c.deviceId);
          var nx = _normId(c.nexoId || c.deviceUUID);
          if (nd && nx) { self._nexoIdToMac.set(nx, nd); self._macToNexoId.set(nd, nx); }
        }
      });
    }
    _loadPinnedFromVault().then(function() { self._continueInit(); }).catch(function() { self._continueInit(); }).catch(function(e) { console.error('[BLEInterface] No se pudo montar la lista:', e); arranqueFalla('lista', e); }); // F-156
  },

  _continueInit() {
    var self = this;
    var selfSeq = this;
    // 07-12: gana el mayor (lo usado antes de leerlo, o lo leído tarde si la lectura falló: ble_helpers._loadSeqCounter)
    selfSeq._seqCounterLoaded = false;
    var seqMax = function(seq) { var cur = selfSeq._localSeqCounter || 0; selfSeq._localSeqCounter = Math.max(seq >>> 0, cur) >>> 0; if (selfSeq._localSeqCounter !== seq) _saveSeqCounter(selfSeq._localSeqCounter); };
    _loadSeqCounter(seqMax).then(function(seq) { seqMax(seq); selfSeq._seqCounterLoaded = true; }).catch(function() { selfSeq._seqCounterLoaded = true; });
    if (this.isDummyMode) { this.updateStatus('OFFLINE (Dummy)'); }
    else {
      this.updateStatus();
      this._setupNativeScanListeners();
      this._setupNativeConnectionListeners();
      this._setupNativePayloadListener();
      this._setupNativeStateListeners();
      this._setupNativeServerReadyListener();
      this._setupLinkView();
      setTimeout(function() { self._linkSnapshotLoad(); }, 300); // paso 1: la foto del nativo (antes: «recuperar conexiones»)
      this._loadLocalDeviceInfo();
      this._initVisibility();
      this._initNexoId();
      this._autoStartAdvertising();
    }
    _loadDeviceUUID().then(function(uuid) { self.localDeviceUUID = uuid; }).catch(function() { self.localDeviceUUID = _generateUUID(); });
    this._startConnectionSupervisor();
    this._setupAppStateListener();
    // M9b paso 3 (06-12): los fallos tipificados del Bluetooth van al que decide el camino (ble_links._rutaError)
    try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:ruta:error', function(ev) { try { self._rutaError(ev && ev.detail); } catch (e) {} }); } catch (eR) {}
    setTimeout(function() { self._pushAckKeys(); }, 4000); // C1 (2777): dar pronto a la parte nativa las claves de firma del ✓✓
    // 14-12 (diag. 3323): por el hecho, cada vez que se guardan los contactos (ver _pushAckKeysIfChanged)
    try { window.addEventListener('nexo:ble:contactsSaved', function() { try { self._pushAckKeysIfChanged(); } catch (e) {} }); } catch (eK) {}
    try { self._outboxInit(); } catch (eO) {} // 3268 (fase 3): bandeja de salida nativa (los textos pendientes salen aunque la app se duerma)
    this.elements.panel.classList.remove('active');
    this.elements.overlay.classList.remove('active');
    this.renderContactsList();
    // escalón 3 (dueño 30-11): abrir la app NO es buscar a nadie (gastaba un cupo de los 5/30 s); solo se reanudan los
    // calendarios de quien sigue en falla (abajo, a los 7 s)
    setTimeout(function() { self._flushAllPendingMessages(); }, 3000);
    // v6.1.7: antes un solo escaneo de 6 s al abrir; si no veía al otro, nadie volvía a buscar
    setTimeout(function() { if (!self.isDummyMode && self.nativePlugin) self._startPresenceSearch(120000); }, 7000);
    setTimeout(function() { self._backfillLastMessageAt(); }, 1500);
  },

  /**
   * v6.1.1: Resolución robusta de deviceId.
   * Prioridad: mapeo actualizado → contact.deviceId → connectedDevices → foundDevices.
   */
  _resolveDeviceIdForNexoId(nexoId, preferNet, kind, opts) {
    var nx = _normId(nexoId);
    if (!nx) return null;

    // Caminos LISTOS en el orden de siempre:
    //  - v6.10.0: misma red Wi-Fi (enlace comprobado): lo más rápido.
    //  - Escalón 3 (DECISIONES_30-11 §4.2, dueño: «texto por Bluetooth desde ya»): CERCA, un TEXTO sale por el enlace Bluetooth LISTO
    //    (identificado y no marcado muerto) antes que por internet. PORQUÉ: si solo uno tiene Wi-Fi, internet le cobra datos al otro;
    //    cerca conviene lo directo. Si el Bluetooth no confirma, el envío pasa a internet (_markBleDead / 3346).
    //  - v6.13.0 / 3079 (dueño 14-11: «el Bluetooth es la emergencia… siempre el más rápido»): internet ANTES que un Bluetooth listo
    //    para todo lo demás (archivos, fotos), también con datos móviles. canReach ya excluye el internet que llega solo por un PUENTE si
    //    con ese contacto hay Bluetooth directo (net_link.canReach). (#dueño 06-11 preferNet: lo cubre este mismo orden.)
    //  - v6.1.6 / ronda 2760: un enlace Bluetooth YA LISTO con ese NEXO ID, el de MTU más alto (_bleReadyFor).
    // E3 del cambio de caminos (CAMBIO_CAMINOS_PLAN §4; calidad_live.js): un camino en rango MALO (medido por mí o dicho por él) se
    // salta mientras haya otro listo que no esté malo; si todos están malos, el de siempre.
    // M11c (06-12): el ORDEN lo decide `elegir()` (src/core/ruta/elegir.js), el único decisor; aquí solo se dan los hechos (_rutaHechos)
    // y se traduce su carril al enlace. tests/sim/mando.js compara caso por caso con el orden que vivía aquí.
    var ru = this._rutaElegir(nx, kind, opts);
    if (ru.id) return ru.id;
    return this._resolveFallback(nx);
  },

  // Sin camino LISTO: la dirección Bluetooth conocida de ese contacto (para encolar y pedir el enlace; no es elegir camino)
  _resolveFallback(nx) {
    // 1. Mapeo vivo
    // (ronda 2764: no una dirección que consta como de otro contacto)
    var mappedMac = this._nexoIdToMac.get(nx);
    if (mappedMac && !this._macOfOther(mappedMac, nx)) return mappedMac;

    // 2. Contacto en vault
    var contact = _getContactByUUID(nx);
    if (contact && contact.deviceId) {
      var nd = _normMac(contact.deviceId);
      if (nd && !this._macOfOther(nd, nx)) {
        this._nexoIdToMac.set(nx, nd);
        this._macToNexoId.set(nd, nx);
        return nd;
      }
    }

    // 3. Dispositivos conectados
    var found = null;
    this.connectedDevices.forEach(function(d) {
      if (!found && _normId(d.deviceUUID) === nx) found = d.id;
    });
    if (found) return found;

    // 4. Dispositivos encontrados en scan
    this.foundDevices.forEach(function(d) {
      if (!found && _normId(d.deviceUUID) === nx) found = d.id;
    });
    return found;
  },

  // M11c (06-12): los HECHOS de ahora con un contacto para `elegir()` (adaptadores de lo de hoy: cada camino lleva su estado; aquí solo
  // se leen). opts.sin: un camino que no cuenta en esta pregunta.
  // 14 E6b (cond. 10 del validador): ¿cuenta el internet como camino a él? Era la política de net_link.canReach; ahora es un hecho aquí
  // (reglas en elegir.internetCuenta). Solo la política: «llego» sigue siendo net.canReach. Ningún camino se cierra: si no cuenta, es
  // porque ese «internet» es el mismo Bluetooth con él.
  _internetCuenta(nx) {
    var net = this.net;
    if (!net) return true;
    var gwO = typeof net.gwOnly === 'function' && !!net.gwOnly(), sirvo = !!(net.gw && typeof net.gw.servingBt === 'function' && net.gw.servingBt(nx));
    if (!gwO && !sirvo) return true;
    var btL = !!(typeof this._bleReadyFor === 'function' && this._bleReadyFor(nx)), est = null;
    if (sirvo && btL) { try { est = this.calidad && typeof this.calidad.estDe === 'function' ? this.calidad.estDe(nx) : null; } catch (e) {} }
    return internetCuenta({ gwOnly: gwO, bleListo: btL, sirvoPorBt: sirvo, suInternet: est && est.i });
  },
  // 14 E6b: «el internet llega Y cuenta» para los llamadores que antes usaban net.canReach suelto (se unirá a _caminoListo de E6a1)
  _netLlego(nx) {
    try { return !!(this.net && this.net.canReach(nx)) && this._internetCuenta(nx); } catch (e) { _rutaErr(this, 'netLlego', e); return false; }
  },
  _rutaHechos(nx, opts) {
    var self = this, h = { lan: false, ble: false, net: false, gw: false, malo: {}, now: Date.now(), sin: opts && opts.sin }, inet = false;
    // Grande 14 E6a1: del Wi-Fi solo hechos (lan.llego + lan.estado); recheck/gracia → «en prueba», degradado → MALO. Sin llego (dobles
    // viejos de las pruebas): canReach como antes.
    var lst = null;
    try {
      if (this.lan && typeof this.lan.llego === 'function') { h.lan = !!this.lan.llego(nx); lst = h.lan && typeof this.lan.estado === 'function' ? this.lan.estado(nx) : null; }
      else h.lan = !!(this.lan && this.lan.canReach(nx));
    try { var mo = this.lan && typeof this.lan.motivoCorte === 'function' ? this.lan.motivoCorte(nx) : ''; if (mo) h.motivo = { lan: mo }; } catch (e) {} // F8: el último motivo de corte del Wi-Fi local, para ENL-
    } catch (e) { _rutaErr(this, 'lan.canReach', e); }
    var gracia = false; try { inet = !!(this.net && this.net.canReach(nx)); if (!inet && this.net && typeof this.net.enGracia === 'function' && this.net.enGracia(nx)) inet = gracia = true; } catch (e) { _rutaErr(this, 'net.canReach', e); } // (a)(5): la gracia de «Sin relés» no suelta NET
    h.internetCuenta = inet ? this._internetCuenta(nx) : true; // 14 E6b: hecho nuevo; si no cuenta, internet no es camino a él
    if (!h.internetCuenta) inet = false;
    var bt = null; try { bt = this._bleReadyFor(nx); } catch (e) { _rutaErr(this, 'bleReadyFor', e); }
    h.ble = !!bt; h._bt = bt;
    if (bt && this._bleCorte) this._bleCorte.delete(nx); // hay enlace: el motivo del corte anterior ya no cuenta (F-252)
    if (!bt) { var cb = corteDe(this, nx); if (cb) { h.motivo = Object.assign({}, h.motivo, { ble: cb.mot }); h.habla = { ble: cb.habla }; } } // F-259: para ENL-
    if (bt) { var st = this._deviceStates && this._deviceStates.get(_normMac(bt)); h.bleDesde = (st && st.since) || 0; }
    // Grande 14 E2 (cond. 5 del validador): con clave del contacto, un enlace Bluetooth que aún no PROBÓ ser suyo (sin `proven` de S4 en
    // la foto del nativo) es «visto», no «listo»: elegir() lo pone detrás. Sin clave (primer contacto) o sin foto: como hoy.
    if (bt) {
      try {
        var lv = this._linkView && this._linkView.get(nx), nd = _normMac(bt);
        // cond. 7 del validador (ad4e595): con clave y SIN foto todavía (arranque, antes del primer linkView) también «sin probar»: lo
        // seguro es no darlo por suyo hasta que el nativo lo pruebe
        if (typeof this._contactKey === 'function' && this._contactKey(nx)) {
          var en = lv ? parseLinks(lv.all).filter(function(e) { return e.mac === nd; })[0] : null;
          if (!en || !en.proven) h.sinProbar = { ble: true };
        }
      } catch (e) { _rutaErr(this, 'sinProbar', e); }
    }
    // 07-12 (C1): el PUENTE es un camino de elegir(): con mi internet solo prestado por otro teléfono, el internet a él es 'gw', no 'net'
    try { h.yoPrestado = !!(this.net && typeof this.net.gwOnly === 'function' && this.net.gwOnly()); } catch (e) {}
    // (u2) validador 01:40: la gracia de «Sin relés» es para no SOLTAR lo que ya iba por internet, no para atraer envíos nuevos: con
    // otro carril LISTO (Wi-Fi local o Bluetooth) internet en gracia no cuenta aquí; solo, sí (no hay a dónde moverse).
    // btonoff 3082 (CI rev/ed1058a, B4 21,4 s > 20): tampoco SOLO. Con la app del otro cerrada (Bluetooth sin enlace LISTO todavía) el
    // texto nuevo se elegía a internet sin relés y esperaba la gracia entera aunque el Bluetooth lo llevaba. La gracia queda como hecho
    // APARTE (h.netGracia) que solo miran quienes deciden SOLTAR lo que ya iba (diag ENL-, _caminoListo: acuses, recibos, reanudar);
    // elegir() de lo nuevo ve internet como está (relés reales).
    if (gracia) { h.netGracia = inet && !(h.lan || h.ble); inet = false; } // (u2): con otro carril listo, ni para soltar
    if (h.yoPrestado) h.gw = inet && !(opts && opts.sinGw); else h.net = inet;
    // Grande 14 E2 (cond. 4): internet propio por datos de PAGO (lo mide el sistema: NOT_METERED; net_link._metered) → «gratis primero»
    try { if (this.net && typeof this.net._metered === 'boolean') h.costo = { net: this.net._metered ? 1 : 0 }; } catch (e) {}
    // Grande 14 E2, CAMBIOS (1) a38bf0a: cuánto lleva el Bluetooth SIN ✓ de lo que salió por él (lo pendiente más viejo de ese enlace):
    // con datos de pago, pasado sinAckMs elegir() sube a internet (que llegue manda sobre el ahorro). Sin esto nunca subía.
    if (bt && !(opts && opts.ligero)) { // E6a1 (CAMBIOS 7b3c49d del validador, 2): _caminoListo no recorre lo pendiente
      try { var sav = this._bleSinAvanceMs(bt); if (sav != null) h.sinAvance = { ble: sav }; } catch (e) { _rutaErr(this, 'sinAvance', e); }
    }
    var cal = this.calidad;
    if (cal && typeof cal.malo === 'function') ['lan', 'ble', 'net', 'gw'].forEach(function(c) { if (h[c]) { try { h.malo[c] = !!cal.malo(nx, c === 'gw' ? 'net' : c, { sinPrueba: true }); } catch (e) { _rutaErr(self, 'calidad.malo', e); } } });
    // RADIOLLAMADA Z z2/u10: con la pausa «dormido» vigente su Bluetooth cuenta como MALO: otro camino listo (internet, Wi-Fi) sale ya;
    // si es el único, el de siempre (y la vuelta de pendientes espera la prueba)
    try { if (h.ble && typeof this._dormidoActivo === 'function' && this._dormidoActivo(nx)) h.malo.ble = true; } catch (e) {}
    // F5 e3: «intermedio sostenido» (mi medida) por camino; solo vale para soltarlo si hay una alternativa BUENA y gratis (Wi-Fi o Bluetooth)
    if (cal && typeof cal.interSostenido === 'function') { h.inter = {}; ['lan', 'ble', 'net'].forEach(function(c) { if (h[c]) { try { h.inter[c] = !!cal.interSostenido(nx, c, Date.now()); } catch (e) {} } }); }
    // F5 e3 (APR a0b36db): la alternativa cuenta como «buena» solo con MI rango 'b' medido (sin medida o 'i' reciente no basta)
    if (cal && typeof cal.rangoDe === 'function') { h.bueno = {}; ['lan', 'ble'].forEach(function(c) { if (h[c]) { try { h.bueno[c] = cal.rangoDe(nx, c) === 'b'; } catch (e) {} } }); }
    if (h.ble && cal && typeof cal._enPruebaBle === 'function') { try { h.prueba = { ble: !!cal._enPruebaBle(nx) }; } catch (e) {} } // diag 3302
    if (lst && (lst.recheck || lst.gracia)) { h.prueba = h.prueba || {}; h.prueba.lan = true; }
    if (lst && lst.degradado) h.malo.lan = true;
    var fl = this._btFallos && this._btFallos.get(nx); if (fl && fl.length) h.btErr = fl[fl.length - 1];
    // AREAS 🔴 3 (07-12): él solo con internet PRESTADO (su g:1 por internet o lo que dijo en su «est»): internet con él es doble salto
    try { h.elPrestado = !!(this.net && typeof this.net.elPrestado === 'function' && this.net.elPrestado(nx)); } catch (e) {}
    if (!h.elPrestado && cal && typeof cal.estDe === 'function') { try { var e1 = cal.estDe(nx); h.elPrestado = !!(e1 && e1.i === 'p'); } catch (e) {} }
    if (opts) { h.jump = !!opts.jump; h.buzon = !!opts.buzon; h.jumpBt = !!opts.jumpBt; if (opts.netArchivo === false) h.netArchivo = false; }
    // P4·F4: «me voy» del contacto con token del toque o buzón: no es camino VIVO (h.net sigue = canReach) pero el buzón de relés le entrega: h.buzon
    // (no quita ningún camino; elegir() ya sabe qué hacer con buzón)
    try { if (!h.buzon && !(opts && opts.sinGw) && this.net && typeof this.net.alcanza === 'function' && !this.net.canReach(nx) && this.net.alcanza(nx)) h.buzon = true; } catch (e) { _rutaErr(this, 'alcanza', e); }
    return h;
  },
  // Grande 14 E6a1 (cond. 2 de la revisora, 9 del validador): EL decisor de «¿este camino sirve ya para lo nuevo?» para todos los llamadores,
  // con los mismos hechos que elegir(). Sí si «llego» y no está en prueba (recheck/margen de un corte: cede a CUALQUIER otro camino listo,
  // como 3069/3022) ni MALO (cede solo a otro que no esté MALO, regla E3 de elegir y lanmalo.js); si es el ÚNICO camino, sí siempre
  // (nunca cerrar caminos). «No llego» (p. ej. Wi-Fi `up` sin comprobar) es no aunque sea el único.
  // E6a1 (CAMBIOS c166ab7): compatibilidad para los llamadores de hoy: la regla vieja exacta de lan.canReach (barata: sin _rutaHechos).
  // Vive junto a _caminoListo (y _netLlego de E6b); E6a2 pasa los llamadores a _caminoListo, medido.
  _lanLlego(nx) { try { return !!(this.lan && this.lan.canReach(nx)); } catch (e) { _rutaErr(this, 'lanLlego', e); return false; } },
  _caminoViejo(nx, camino) {
    try {
      if (camino === 'lan') return this._lanLlego(nx);
      if (camino === 'ble') return !!this._bleReadyFor(nx);
      // 'net' es internet, propio o prestado por un puente (como net.canReach de siempre); 'gw' solo el prestado
      var g = camino === 'net' || !!(this.net && typeof this.net.gwOnly === 'function' && this.net.gwOnly());
      return g && this._netLlego(nx); // validador cond. 10: con la política de internet (_internetCuenta), como _rutaHechos
    } catch (e) { _rutaErr(this, 'caminoViejo', e); return false; }
  },
  _caminoListo(nx, camino) {
    // E6a1 cond. 2 (0d50cf8): si los hechos fallan, la regla vieja de cada camino (nunca `false` a ciegas: el Wi-Fi puede ser el único)
    var h; try { h = this._rutaHechos(nx, { ligero: true }); } catch (e) { _rutaErr(this, 'caminoListo', e); return this._caminoViejo(nx, camino); }
    // ae756b7 (c): con mi internet prestado _rutaHechos da h.gw (no h.net): quien pregunta por 'net' (acuses, recibos, reanudar) pregunta
    // por internet y el puente lo es; sin esto se cerraba ese camino
    if (camino === 'net' && !h.net && h.gw) camino = 'gw';
    if (!h[camino] && !(h.netGracia && (camino === 'net' || camino === 'gw'))) return false; // gracia: no se suelta lo que iba por internet
    // E6a2 (validador 7b3c49d, 3): un Bluetooth con clave que aún no PROBÓ ser suyo (sinProbar, E2 cond. 5) no es «otro camino listo»
    var sp = h.sinProbar || {};
    var otros = ['lan', 'ble', 'net', 'gw'].filter(function(c) { return c !== camino && h[c] && !sp[c]; }), malo = h.malo || {}, pr = h.prueba || {};
    if (!otros.length) return true;
    // F8 v3 (validador 22:28): la VUELTA de lan tras un corte (marca de _lanDown) es un cambio voluntario por calidad: pasa por `puedeCambiar`
    // (60 s de permanencia, ≤4 voluntarios en 10 min con ese contacto) para que un Wi-Fi que cae y vuelve cada ~10 s no haga bailar la ruta.
    // Mientras se retiene sale por el otro (Bluetooth) sin cerrar nada; si Bluetooth no sirve (malo) o lan es el único, vuelve al instante.
    if (camino === 'lan' && this._rutaCr) {
      var cr3 = this._rutaCr.get(nx), s3 = cr3 && cr3.e3;
      if (s3 && s3.lanRet) {
        var ble3 = otros.indexOf('ble') >= 0 && !(h.malo && h.malo.ble), t3 = Date.now();
        if (!ble3) s3.lanRet = false;
        else {
          var nv3 = cr3.cambios.filter(function(c) { return c.voluntario && t3 - c.at < RUTA.FRENO_VENTANA_MS; }).length;
          if (!puedeCambiar(cr3, 'texto', 'CALIDAD', t3).ok || nv3 >= RUTA.FRENO_MAX) return false;
          anotarCambio(cr3, 'texto', 'otro', 'lan', 'CALIDAD', t3); s3.lanRet = false;
        }
      }
    }
    if (pr[camino] && camino === 'lan') return false;
    if (malo[camino] && otros.some(function(c) { return !malo[c]; })) return false;
    // F5 e3: intermedio sostenido (mío) + alternativa Wi-Fi/Bluetooth buena (ni mala ni intermedia): se suelta ANTES del rojo
    var it = h.inter || {}, bu = h.bueno || {};
    var raw = !!(it[camino] && otros.some(function(c) { return (c === 'lan' || c === 'ble') && !malo[c] && !it[c] && bu[c] === true; }));
    // validador F5 e3 o1: soltar y volver son cambios voluntarios por calidad: pasan por `puedeCambiar` (60 s de permanencia, ≤4 cambios
    // en 10 min con ese contacto) para que un camino que oscila i/b cada 10 s no haga bailar la ruta ni el aviso «Conexión lenta». Si la
    // alternativa ya no sirve (mala o sin medida) se vuelve al instante (causa CAIDA: forzosa, nunca retenida).
    var mapa = this._rutaCr || (this._rutaCr = new Map()), cr = mapa.get(nx);
    if (!cr) { cr = rutaNuevo(nx); mapa.set(nx, cr); if (mapa.size > 400) mapa.delete(mapa.keys().next().value); }
    var st = cr.e3 || (cr.e3 = {}), ahora = Date.now(), suelto = !!st[camino];
    if (raw !== suelto) {
      var sirve = otros.some(function(c) { return (c === 'lan' || c === 'ble') && !malo[c] && bu[c] === true; });
      if (suelto && !sirve) { anotarCambio(cr, 'texto', 'otro', camino, 'CAIDA', ahora); st[camino] = suelto = false; }
      else {
        var nv = cr.cambios.filter(function(c) { return c.voluntario && ahora - c.at < RUTA.FRENO_VENTANA_MS; }).length;
        if (puedeCambiar(cr, 'texto', 'CALIDAD', ahora).ok && nv < RUTA.FRENO_MAX) { anotarCambio(cr, 'texto', suelto ? 'otro' : camino, suelto ? camino : 'otro', 'CALIDAD', ahora); st[camino] = suelto = raw; }
      }
    }
    if (suelto) return false;
    return true;
  },
  // F8 v3: lan cayó (lo llama _lanDown): la caída es forzosa (CAIDA, nunca retenida) y deja la marca `lanRet` para que la vuelta pase por puedeCambiar
  _lanCaidoNota(nx) {
    try {
      var mapa = this._rutaCr || (this._rutaCr = new Map()), cr = mapa.get(nx);
      if (!cr) { cr = rutaNuevo(nx); mapa.set(nx, cr); if (mapa.size > 400) mapa.delete(mapa.keys().next().value); }
      var st = cr.e3 || (cr.e3 = {});
      if (!st.lanRet) anotarCambio(cr, 'texto', 'lan', 'otro', 'CAIDA', Date.now());
      st.lanRet = true;
    } catch (e) { _rutaErr(this, 'lanCaidoNota', e); }
  },
  // Cuánto lleva el Bluetooth `bt` SIN ✓ de lo que salió por él (lo pendiente más viejo de ese enlace); null si no hay nada pendiente.
  // F5 e4: lo usan _rutaHechos (sinAvance) y calidad_live (mi medida: «b» sin acuse en sinAckMs = intermedio, diag 3224).
  _bleSinAvanceMs(bt) {
    var ak = this.ackSystem, pa = ak && ak.pendingAcks, os = ak && ak.outgoingStreams, viejo = 0, ndb = _normMac(bt);
    var mas = function(t) { if (t > 0 && (!viejo || t < viejo)) viejo = t; };
    // textos sin ✓ (no las copias con `dst`, que van por él hacia otro: puente o grupo)
    if (pa && typeof pa.forEach === 'function') pa.forEach(function(e) { if (e && !e.raw && !e.dst && _normMac(e.deviceId) === ndb) mas(e.sentAt); });
    // CAMBIOS (1) 88b604c: archivos y textos largos van por outgoingStreams: desde su último ACK (o su arranque), el criterio de
    // ble_ack.js hasActiveTransferOn
    if (os && typeof os.forEach === 'function') os.forEach(function(st) { var md = st && st.meta; if (st && !st.aborted && !st.dst && !(md && (md.dst || md.fwd || md.type === 'fenix')) && _normMac(st.deviceId) === ndb) mas(st.lastAckAt || st.startTime); }); // no las copias para otro (dst/fwd) ni el respaldo Fénix (cond. 3 de 4eb2f59: mismo criterio que ble_ack _peerResumes/_isFenixTx)
    return viejo ? Math.max(0, Date.now() - viejo) : null;
  },
  // La decisión de `elegir()` y el enlace de su carril ({ e, h, id }). Deja en el registro el salto por calidad (como antes) y la línea
  // CAMB del diagnóstico v2 cuando la decisión con ese contacto cambia.
  _rutaElegir(nx, kind, opts) {
    // una pregunta con un camino quitado (sin) o sobre UN archivo (netArchivo) no es «la decisión con él»: no deja CAMB ni cambia el registro
    var h = this._rutaHechos(nx, opts), e = elegir(h, kind), c = e.orden[0], id = null, solo = !!(opts && (opts.sin || opts.sinGw || opts.netArchivo === false));
    if (c === 'lan') id = _lanId(nx); else if (c === 'net' || c === 'gw') id = _netId(nx); else if (c === 'ble') id = h._bt;
    if (/MALO: sale por/.test(e.motivo)) {
      var k = e.motivo, q = nx + (kind === 'text' ? '|text' : kind === 'call' ? '|llamada' : '|archivo'); this._calSkip = this._calSkip || {}; // F-284: textos y archivos salen por sitios distintos; juntos parecía un vaivén
      if (this._calSkip[q] !== k) { this._calSkip[q] = k; console.log('[CALIDAD] ' + nx + ' (' + q.split('|')[1] + '): ' + e.motivo.replace(' MALO: sale por ', ' en MALO, sale por ')); } // i18n-ok: registro
    } else if (this._calSkip && !solo) ['|text', '|llamada', '|archivo'].forEach(function(x) { delete this[nx + x]; }, this._calSkip);
    if (!solo) { this._rutaCamb(nx, kind, e, h); _rutaEnl(this, nx, h); }
    return { e: e, h: h, id: id };
  },
  // Diagnóstico v2 (DIAGNOSTICO.md §2.2, evento CAMB): una línea por CAMBIO de la decisión con un contacto (no por consulta). Lo primero
  // que se decide con él no cuenta como cambio.
  _rutaCamb(nx, kind, e, h) {
    var m = this._rutaUlt || (this._rutaUlt = new Map()), key = nx + '|' + (kind || 'gen'), antes = m.get(key);
    if (antes === e.carril) return;
    m.set(key, e.carril);
    if (m.size > 400) m.delete(m.keys().next().value);
    if (antes === undefined) return;
    console.log(dv2.linea('CAMB', { ctc: dv2.ctc(nx), cam: dv2.cam(e.carril, h.yoPrestado), de: dv2.cam(antes, h.yoPrestado), tipo: kind || 'gen',
      causa: dv2.causaCambio(e.motivo, antes, e.orden), sit: e.sit })); // i18n-ok: registro
  },

  getMtu(deviceId) {
    var m = this._mtuByDevice.get(_normMac(deviceId));
    if (m) return m;
    var nx = this._macToNexoId.get(_normMac(deviceId));
    var mapped = nx ? this._nexoIdToMac.get(nx) : null;
    return (mapped && this._mtuByDevice.get(mapped)) || 0;
  },


  // v6.1.6: el nativo puede tener conexiones abiertas desde antes de que el JS escuchara (app recién
  // abierta): sus eventos onDeviceConnected se perdieron. Se consultan y se dan por listas.

  // v6.1.6: cualquier paquete del otro prueba que su app está viva: reenviar lo pendiente ya
  // (antes se esperaba a timeouts o a la siguiente reconexión). Máx. una vez cada 4 s por contacto.


  // v6.1.7: re-búsqueda sin rendirse mientras haya algo que entregar. Antes: máx. 40 intentos (10 min)
  // y nada con la app oculta; si el otro volvía después, nadie reconectaba.
  //  - visible: cada 15 s los 2 primeros minutos, luego cada 60 s
  //  - oculta: cada 60 s con escaneo filtrado (sin filtro Android no da resultados con pantalla apagada)
  //  - pasados 30 min solo sigue (cada 5 min) si quedan mensajes pendientes para un contacto perdido
  //  - además, al abrir/volver a la app se busca 2 min a todo contacto no conectado (puede tener
  //    mensajes para nosotros)

  // v6.1.13: al empezar una transferencia de archivo se corta el escaneo automático en curso
  // (comparte la radio); un escaneo del usuario (panel Gente) no se toca




  // v6.1.7: al abrir la app o volver a ella, buscar un rato a los contactos no conectados

  // ===== v6.10.0: Wi-Fi normal (lan.js) =====
  // Enlace Wi-Fi comprobado: un dispositivo más, listo para chatear; lo pendiente sale por él
  // Se cayó: lo que iba por Wi-Fi sigue por Bluetooth (o Jump, o queda en espera) sin perderse
  // ¿Hay enlace Bluetooth directo y listo con este contacto? (sin contar el Wi-Fi)
  // Señal Wi-Fi mala (on) o buena otra vez (off). Con mala señal y Bluetooth listo, lo nuevo va por Bluetooth y lo
  // que estaba saliendo por Wi-Fi sigue por Bluetooth; al mejorar, lo nuevo vuelve al Wi-Fi solo.
  // Lo que llega por Wi-Fi entra por el mismo camino que lo de Bluetooth
  // ===== v6.13.0: internet por relés públicos (net_link.js) =====
  // El contacto entiende internet por relés (kx nt:1)
  // (si aún no es contacto, p. ej. su primer mensaje crea el contacto justo después, se recuerda y se aplica luego)
  // Contactos creados después de saber que tienen internet (ver _noteNetPeer)
  // Texto al buzón de internet (el contacto no está en línea por ningún camino): ✓ al guardarlo un relé, ✓✓ cuando
  // lo recoja y confirme

  // Por dónde va ahora un contacto (para la interfaz y el diagnóstico)

  // textorehace.js (rojo de rev/a6ef06e, eliminargrupo H2): un enlace listo que no probó de quién es no tiene dueño en el mapa, así que
  // _processPendingMessages no ve lo escrito mientras se rehacía: quedaba «en vuelo» sin salir hasta el reintento de los 30 s. Vuelve a pasar por
  // sendChatMessage, con las MISMAS reglas que un texto escrito ahora (sellado para el contacto, bloqueos, camino); no se apunta ningún dueño.
  _colaSinDueno(nd, nx) {
    var self = this, k = 'nx:' + nx, q = self._pendingMessageQueue.get(k);
    if (!q || !q.length || self._macToNexoId.get(nd) || self._callUsesBle()) return;
    self._pendingMessageQueue.delete(k);
    q.forEach(function(it) { self.sendChatMessage(nx, it.content, it.messageId, it.seq).then(it.resolve || function() {}, it.reject || function() {}); });
  },

  _notifyPeerReady(deviceId, nexoId) {
    if (!deviceId || !nexoId) return;
    this._lostPeers.delete(_normId(nexoId));
    try { if (typeof this._p2Upgrade === 'function') this._p2Upgrade(nexoId, deviceId); } catch (eP) {} // SEG-4: ¿sigue en el protocolo 1?
    // (paso 3: la racha de «sin servicio» y la pausa de Bluetooth las lleva el nativo: LinkMemory)
    var ndPeer = _normMac(deviceId);
    if (!this._macToNexoId.get(ndPeer)) this._macToNexoId.set(ndPeer, _normId(nexoId));
    // 03-12 (diag. automático Marcos 3211 10:46, Roberto «ninguno→net→ninguno→ble»): el enlace viejo soltó un mensaje (MTU 23) y quedó
    // «muerto» 20 s; 9 s después se rehízo un enlace NUEVO por la misma dirección (MTU 517, listo) pero seguía saltándose por esa marca y
    // Roberto estuvo ~10 s sin camino con un Bluetooth listo. Un enlace recién listo (no el aviso repetido del mismo) borra la marca.
    var keyNew = ndPeer + ':' + _normId(nexoId);
    if (!this._notifiedPeers.has(keyNew) && typeof this._clearBleDead === 'function') {
      this._clearBleDead(deviceId);
      this._bleReadyAt = this._bleReadyAt || new Map(); this._bleReadyAt.set(ndPeer, Date.now()); // 06-12: las soltadas del enlace anterior no cuentan
      if (this._bleReadyAt.size > 200) this._bleReadyAt.delete(this._bleReadyAt.keys().next().value);
    }
    this._sendKx(deviceId, false);
    // 24-11 (diagnóstico S24 22:52): el Vivo dormido se identificó por el nativo (sin kx por la app): su conexión «de paso» seguía
    // apuntada como anónima y a los 60 s se cerraba «sin uso» con mensajes para él. Al estar listo, ya se sabe quién es.
    if (this.relay && typeof this.relay.identify === 'function') { try { this.relay.identify(deviceId, nexoId); } catch (e) {} }
    if (this.relay) this.relay.onLinkChange();
    try { if (typeof this._dormidoVida === 'function') this._dormidoVida(_normId(nexoId), 'peer_ready'); this._suAppVuelve(_normId(nexoId), 'enlace Bluetooth', false); } catch (e) {} // Z dormido d5: su app saludó; F-217: también saluda su nativa: una prueba
    this._resendRelayedDirect(nexoId, deviceId);
    this._processPendingMessages(deviceId);
    this._colaSinDueno(ndPeer, _normId(nexoId));
    var key = _normMac(deviceId) + ':' + _normId(nexoId);
    if (this._notifiedPeers.has(key)) { console.log('[BLEInterface] Peer ready dup ignorado:', nexoId); return; }
    this._notifiedPeers.add(key);
    console.log('[BLEInterface] Peer ready:', nexoId);
    _safeDispatchEvent('nexo:ble:peerReady', { deviceId: deviceId, nexoId: nexoId });
  },


  _initNexoId() {
    var self = this;
    // 3215: la promesa queda a mano para quien necesite el NEXO ID propio antes de que esté (las confirmaciones al arrancar)
    self._nexoIdP = _getOrCreateNexoId().then(function(nexoId) {
      self.localNexoId = nexoId;
      console.log('[BLEInterface] NEXO ID:', nexoId);
      try { window.dispatchEvent(new CustomEvent('nexo:me')); } catch (e) {} // 3218: la cabecera (mi círculo va con el color de mi ID)
      // Ronda 2755: el anuncio (NEXO ID visible o código rotativo) lo decide ble_privacy.js
      self._startPrivacy();
      retVuelve(self); // F-73b: los mensajes retenidos por cambio de clave
      // 07-12: el NEXO ID guardado y su copia estaban dañados y se creó otro: se le dice CLARO al usuario y queda en el diagnóstico
      var nn = nexoIdNotice();
      if (nn) setTimeout(function() {
        console.warn('[BLEInterface] AVISO: NEXO ID nuevo ' + nn.nx + ' (' + nn.why + ')'); // i18n-ok: registro
        try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'nexoid_nuevo', info: nn.nx + ' ' + nn.why } })); } catch (e) {}
        try { _showInfoToast(t('nexoid_new_damaged', 'No se pudo leer tu Nexbeat ID (estaba dañado) y se creó uno nuevo: tus contactos te verán como alguien nuevo. Si tenías copia de tu cuenta, puedes recuperarla.'), 12000); } catch (e) {}
        nexoIdNoticeDone();
      }, 4000);
      return nexoId;
    });
  },

  // C1 (2777): da a la parte nativa, por contacto, la clave con la que firmar la confirmación (✓✓) del modo cerrado.
  // La clave se deriva del secreto de la pareja (misma que usa el emisor para comprobarla). Se queda en memoria del
  // proceso nativo (sobrevive con la app cerrada, como la config de internet); no se guarda en disco.
  _pushAckKeys() {
    var self = this, pl = self.nativePlugin;
    if (!pl || !_hasNativeMethod(pl, 'setAckKeys')) return Promise.resolve();
    var cs = _getBLEContacts(), jobs = [], keys = [], sig = self._ackKeysSig(cs);
    cs.forEach(function(c) {
      var nx = _normId(c.nexoId || c.deviceUUID);
      // 01-12 (diag. tablet 11:46–12:07: «Confirmación sin firma válida» del vivo 20 min, reenvío sin fin y «no te tiene como contacto»): con una clave NUEVA pendiente el nativo firma sus ✓✓ y la prueba de enlace con la ACEPTADA (5A, como el cifrado); antes no se firmaba y el otro rechazaba todo
      if (!/^nx[0-9a-z]{8}$/.test(nx) || !c.publicKey) return;
      jobs.push(e2eAckKey(c.publicKey).then(function(k) { if (k) keys.push(Object.assign({ nx: nx, key: k }, smDe(c) ? { d: smDe(c) } : {}, rtDe(c) ? { r: 1 } : {})); }).catch(function() {}));
    });
    // Las de los miembros de mis grupos que no son contactos, aparte y solo para comprobar los sellos de lo del grupo (SobreOculto.kt)
    var mios = [], gl = !!(self.groups && self.groups.loaded); // sin leer aún los grupos no se dicen: se quedan las guardadas
    self._miembrosSello().forEach(function(m) { jobs.push(e2eAckKey(m.pk).then(function(k) { if (k) mios.push({ nx: m.nx, key: k, g: m.g }); }).catch(function() {})); });
    return Promise.all(jobs).then(function() {
      // 14-12 (diag. 3323, hermano de «no probó»): sin contactos con clave también se avisa si antes se dio alguna. PORQUÉ: al borrar el
      // ÚLTIMO contacto el nativo se quedaba con su llave para siempre (seguía firmando y aceptando su prueba de vida).
      if (keys.length || mios.length || self._ackKeysPushed) return _safeNativeCall(pl, 'setAckKeys', gl ? { keys: keys, miembros: mios } : { keys: keys }).then(function() { self._ackKeysPushed = sig; }).catch(function() {});
      self._ackKeysPushed = sig;
    }).catch(function() {});
  },

  // 16b (diagnóstico 20-11 11:09, S24↔VICK recién agregado): las claves solo se daban al nativo 4 s tras arrancar y al pasar a segundo
  // plano. Con un contacto agregado (o una clave aceptada) DESPUÉS, si el sistema congelaba o cerraba la app sin dar tiempo a ese
  // último aviso, el nativo confirmaba SIN firma y el otro teléfono lo ignoraba («Confirmación sin firma válida»): el mensaje seguía
  // dando vueltas hasta reabrir la app. Ahora, en cada repaso del supervisor (6 s), si cambió el conjunto contacto+clave se vuelven a dar.
  // Huella barata (sin cifrado): NEXO ID + clave pública de los contactos con clave firme.
  _ackKeysSig(cs) {
    var out = [];
    (cs || _getBLEContacts() || []).forEach(function(c) {
      var nx = _normId(c.nexoId || c.deviceUUID);
      if (/^nx[0-9a-z]{8}$/.test(nx) && c.publicKey) out.push(nx + ':' + c.publicKey + (smDe(c) ? ':' + smDe(c) : '') + (rtDe(c) ? ':r' : '')); // 01-12: también con clave pendiente (firma con la aceptada)
    });
    if (this.groups && this.groups.loaded) out.push('m:');
    this._miembrosSello().forEach(function(m) { out.push('m:' + m.nx + ':' + m.pk + ':' + m.g.join()); });
    return out.sort().join('|');
  },
  // Miembros de mis grupos que no son contactos ni están bloqueados, con su clave y los grupos en que estamos los dos
  _miembrosSello() {
    var gs = this.groups;
    if (!gs || typeof gs.miembros !== 'function') return [];
    return gs.miembros().map(function(m) { var nx = _normId(m.nexoId); return { nx: nx, pk: m.publicKey, g: gs._enComun(nx) }; }).filter(function(m) { return /^nx[0-9a-z]{8}$/.test(m.nx) && !isBlocked(m.nx); });
  },
  // 14-12 (diag. 3323, S24 ↔ Vivo: volver a agregar dejaba el enlace «no probó ser de ese contacto»): las llaves llegaban al nativo en el
  // repaso (≤ 6 s) y en ese hueco el nativo contestaba la prueba de vida sin firma. Ahora van POR EL HECHO: cada vez que se guardan los
  // contactos (alta, clave, borrado; ver _saveBLEContacts) y, antes de mandar una aceptación, se espera a que el nativo las tenga
  // (_pushKeysNow). El repaso queda solo de red de seguridad.
  _pushAckKeysIfChanged() {
    pushAvisosSiCambio(); // D-8
    var sig = this._ackKeysSig();
    if (!this._ackKeysBusy && sig === (this._ackKeysPushed || '')) { this._pushAddKeysIfChanged(); return false; }
    if (this._ackKeysQueued) return false; // la que espera en fila relee los contactos al correr
    this._pushKeysNow();
    return true;
  },
  // Da las llaves al nativo ya (en fila tras la que vaya: nunca una vieja pisa a una nueva). La promesa se cumple cuando el nativo las
  // tiene, o a los KEYS_NOW_MAX_MS: una aceptación no se queda colgada si el nativo no contesta.
  _pushKeysNow() {
    var self = this;
    self._ackKeysBusy = (self._ackKeysBusy || 0) + 1; self._ackKeysQueued = true;
    var run = function() { self._ackKeysQueued = false; return self._pushAckKeys(); };
    // (las de un agregado en curso, DESPUÉS: al pasar a contacto su clave entra antes en ackKeys de lo que sale de la lista aparte)
    var p = (self._keysChain || Promise.resolve()).then(run, run).then(function() { self._ackKeysBusy--; self._pushAddKeysIfChanged(); }, function() { self._ackKeysBusy--; });
    self._keysChain = p;
    return Promise.race([p, new Promise(function(r) { setTimeout(r, KEYS_NOW_MAX_MS); })]);
  },

  // Diag. 3232 (Vivo ↔ S24, 05-12 23:50, agregar de cerca 29,5 s): mientras dos teléfonos se agregan de cerca, uno ya tiene al otro como
  // contacto (firma la prueba de vida del enlace) y el otro aún no (su aceptación no le llegó): éste contestaba sin firma y el primero
  // lo leía como «no probó ser él» → enlace sin dueño → otra llamada por otra dirección (MTU 23, ble→ninguno). Ahora, con una solicitud
  // DE CERCA en curso (mía o suya, ≤ 10 min) y su llave dicha de cerca, el nativo puede firmar y comprobar la prueba de vida con esa
  // pareja. SOLO eso: no la hace contacto (no entra en ackKeys: ni ✓✓, ni recibir con la app cerrada, ni «tengo claves»). No revela nada
  // nuevo: solo contesta firmado a quien prueba tener la otra mitad del secreto, el teléfono con el que ya me estoy agregando.
  _addKeysList() {
    var self = this, out = [], seen = {}, now = Date.now();
    var put = function(x, inbound) {
      var nx = _normId(x && x.id);
      if (!/^nx[0-9a-z]{8}$/.test(nx) || seen[nx] || !x.near || now - (Number(x.at) || 0) > ADD_KEYS_MS || _isBLEContact(nx)) return;
      var kxp = self._kxPeers && self._kxPeers.get(nx);
      if (kxp && kxp.cf) return; // dos teléfonos dicen ser él: nada
      var pk = x.pk || x.accPk || (kxp && kxp.pk) || '';
      // la llave tiene que ser la misma que dijo de cerca (si la dijo): si no, no se firma con ella
      if (!pk || (kxp && kxp.pk && kxp.pk !== pk) || (inbound && x.msg)) return;
      seen[nx] = 1; out.push({ nx: nx, pk: pk });
    };
    (self._reqStore ? self._reqStore('nexo_req_out') : []).forEach(function(x) { put(x, false); });
    (self._reqStore ? self._reqStore('nexo_req_in') : []).forEach(function(x) { put(x, true); });
    // recién pasado a contacto: su solicitud ya se borró, pero su clave aún no está en las del nativo (ackKeys, se dan en el siguiente
    // repaso): se mantiene hasta entonces. PORQUÉ (btcopias.js, MTU 23): quitarla antes dejaba un hueco sin clave → «no probó ser él».
    var pushed = '|' + (self._ackKeysPushed || '') + '|';
    (self._addKeysLast || []).forEach(function(k) {
      if (seen[k.nx] || !_isBLEContact(k.nx) || pushed.indexOf('|' + k.nx + ':') >= 0 || pushed.indexOf('|' + k.nx.toUpperCase() + ':') >= 0) return;
      seen[k.nx] = 1; out.push(k);
    });
    return out;
  },
  _pushAddKeysIfChanged() {
    var self = this, pl = self.nativePlugin;
    if (!pl || !_hasNativeMethod(pl, 'setAddKeys') || self._addKeysBusy) return;
    var list = self._addKeysList(), sig = list.map(function(k) { return k.nx + ':' + k.pk; }).sort().join('|') + (list.length ? '#' + Math.floor(Date.now() / 600000) : ''); // S24 (P-33a): con agregados en curso se re-da cada 10 min (el nativo las caduca a los 30)
    if (sig === (self._addKeysPushed || '')) return;
    self._addKeysBusy = true;
    Promise.all(list.map(function(k) { return e2eAckKey(k.pk).then(function(key) { return key ? { nx: k.nx, key: key } : null; }, function() { return null; }); })).then(function(keys) {
      return _safeNativeCall(pl, 'setAddKeys', { keys: keys.filter(Boolean) }).then(function() { self._addKeysPushed = sig; self._addKeysLast = list; });
    }).catch(function() {}).then(function() { self._addKeysBusy = false; });
  },

  _setupAppStateListener() {
    var self = this;
    // 2976 (primer diagnóstico AUTOMÁTICO del dueño): al ARRANCAR en frío, _foreground quedaba undefined hasta el primer cambio
    // de estado (el nativo solo avisa en las transiciones) → el resume de Fénix salía al toque con el usuario en pantalla
    // (dos respaldos sobre Bluetooth a MTU 23 nada más abrir la app). En el teléfono real el WebView de Android sabe si está
    // visible desde el principio; se reconoce por el puente nativo que inyecta Capacitor (window.androidBridge; el simulador no
    // lo tiene —isNativePlatform() ahí también da true por CapacitorCustomPlatform— y queda como estaba: undefined → corre).
    // Perilla de prueba: window.NEXO_SIM_ANDROID_BRIDGE.
    try {
      if ((window.androidBridge || window.NEXO_SIM_ANDROID_BRIDGE) && typeof document !== 'undefined' && document.visibilityState) self._foreground = (document.visibilityState === 'visible');
    } catch (e) {}
    // v6.1.7: @capacitor/app no está instalado: el bloque de abajo nunca se activaba y al volver a la app
    // no se reconectaba ni se vaciaba la cola. Ahora avisan el nativo (onAppStateChange) y el WebView
    // (visibilitychange); se usa el primero que llegue.
    if (self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'addListener')) {
      self.nativePlugin.addListener('onAppStateChange', function(st) {
        self._foreground = !!(st && st.isActive); // regla del dueño (07-11): el usuario es la prioridad; con la app en PRIMER PLANO, Fénix y los procesos de fondo no usan la radio
        if (st && st.isActive) self._onAppResumed('nativo');
      });
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function() {
        self._foreground = (document.visibilityState === 'visible'); // regla del dueño (07-11): primer plano → Fénix/fondo en pausa; segundo plano → reanudan
        if (document.visibilityState === 'visible') self._onAppResumed('visibilidad');
        else self._pushAckKeys(); // C1 (2777): antes de irse a segundo plano, dar a la parte nativa las claves para firmar el ✓✓ del modo cerrado
      });
    }
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
      var appPlugin = window.Capacitor.Plugins.App;
      if (_hasNativeMethod(appPlugin, 'addListener')) {
        appPlugin.addListener('appStateChange', function(state) {
          try {
            self._foreground = !!(state && state.isActive); // regla del dueño (07-11): usuario primero; primer plano → Fénix/fondo en pausa
            if (state && state.isActive === true) {
              self.renderContactsList();
              // escalón 3: volver a primer plano no es buscar a nadie; los calendarios en falla siguen solos
              setTimeout(function() { try { self._calArm(false); } catch (e) {} }, 500);
              if (!self.isAdvertising && self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'startAdvertising')) {
                _safeNativeCall(self.nativePlugin, 'startAdvertising', {}).then(function() { self.isAdvertising = true; self.updateVisibilityButton(); }).catch(function() {});
              }
              setTimeout(function() { self._flushAllPendingMessages(); }, 2000);
            }
          } catch (e) {}
        });
      }
    }
  },

  _onAppResumed(source) {
    var self = this;
    var now = Date.now();
    if (now - (self._lastResumeAt || 0) < 2000) return;
    self._lastResumeAt = now;
    if (self.isDummyMode || !self.nativePlugin) return;
    console.log('[BLEInterface] App de vuelta en primer plano (' + source + ')');
    try { self.renderContactsList(); } catch (e) {}
    // paso 1: ni se borran los estados «viejos» ni se «recuperan»: se pide la foto al nativo y lo que él tiene listo sigue listo
    self._linkSnapshotLoad();
    // Conexiones que siguieron vivas: reenviar lo nuestro. La comparación («ss») NO sale de aquí (M3b, 03-12): la hace
    // chat_nav._syncAllOnResume con todos los caminos y la calma de 2 min si la última salió igual (antes salían las dos)
    self._deviceStates.forEach(function(st, key) {
      if (st.state !== BLE_STATES.READY_TO_CHAT && st.state !== BLE_STATES.NOTIFICATIONS_READY) return;
      var nx = self._macToNexoId.get(key);
      if (!nx) return;
      try { self._avisar(nx, 'arranque'); } catch (e) {}
    });
    try { if (typeof window.__nexoSyncAllOnResume === 'function') window.__nexoSyncAllOnResume(); } catch (e) {}
    self._startPresenceSearch(120000, true);
    setTimeout(function() { self._flushAllPendingMessages(); }, 1500);
  },
};
