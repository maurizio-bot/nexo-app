/**
 * wd_listo.js — F-30 (dueño 25-11 y 22-12: «Wi-Fi Direct listo al abrir el chat cuando no hay otro camino»).
 * El grupo de Wi-Fi Direct lo monta quien RECIBE, y se montaba al llegar la oferta: el primer archivo esperaba ese montaje entero.
 * Ahora, al abrir el chat (o «adjuntar») con alguien que está cerca por Bluetooth y con quien no hay Wi-Fi local ni internet, se le pide por
 * ese Bluetooth que lo deje montado. Va dentro del aviso «ws» de siempre (una build anterior solo lee que mi Wi-Fi está encendido):
 *   { type:'ws', on:1, pr:1 } prepáralo · { on:1, pr:0 } ya no hace falta · { on:1, rd:ms } listo durante ms (0 = ya no)
 * Las credenciales no viajan aquí: van cifradas en la respuesta a la oferta, como siempre. Batería: solo un contacto con clave, un grupo a la vez,
 * tiempo corto, nunca con batería baja ni encima del Wi-Fi normal, y si lo piden y no lo usan se deja de montar un rato.
 */
import { readPower, powerNow } from './call_power.js';
import { isBlocked } from './bloqueo.js';

export var LISTO_MS = 45000;          // WdWarm.IDLE_TTL_MS: lo que aguanta montado sin usarse
var MARGEN_MS = 3000;                 // quien pide lo deja de dar por listo antes de que el otro lo baje
var REPETIR_MS = 8000;                // entre un pedido y el siguiente al mismo contacto (abrir y cerrar el chat seguido)
var CRUCE_MS = 5000;                  // los dos abren el chat a la vez: monta uno solo
var MONTAR_MS = 10000;                // respaldo: el nativo contesta siempre antes (WdWarm.ARM_WATCH_MS)
export var SIN_USO_MAX = 8, SIN_USO_MS = 30 * 60000; // montajes sin usar por contacto; pasado el tope, a esperar

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _note(o) { try { if (typeof window !== 'undefined' && typeof window.NEXO_noteWd === 'function') window.NEXO_noteWd('listo', o); } catch (e) {} }
function _ttl() { return (typeof window !== 'undefined' && Number(window.NEXO_WD_LISTO_MS)) || LISTO_MS; }

export class WdListo {
  constructor(wd) {
    this.wd = wd;
    this.chat = '';        // contacto del chat abierto
    this.pedido = null;    // { nx, dev, at }: lo que he pedido
    this.mio = null;       // { nx, dev, t0, p0, timer }: el grupo que tengo montado para un contacto
    this.ultimo = {};      // nexoId → cuándo se lo pedí por última vez
    this.conListo = false; // el envío en curso salió con el grupo del otro ya montado (no vale como medida del montaje)
    this.gastado = '';     // contacto del grupo que había cuando empezó la transferencia en curso
    this.sinUso = {};      // nexoId → [cuándo se montó para él sin que lo usara]
    var self = this;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    window.addEventListener('nexo:ble:openChat', function(e) {
      var d = (e && e.detail) || {}, c = d.contact || {}, nx = _nid(d.contactId || c.nexoId || c.deviceUUID);
      if (self.chat && self.chat !== nx) self.cerrar();
      self.chat = nx; self.pedir(nx);
    });
    window.addEventListener('nexo:ble:closeChat', function() { self.cerrar(); });
    // el Bluetooth con él se puso listo con el chat ya abierto
    window.addEventListener('nexo:ble:peerReady', function(e) { if (self.chat && _nid(e && e.detail && e.detail.nexoId) === self.chat) self.pedir(self.chat); });
    // F-38 (dueño 27-12): en una llamada la radio es de la llamada: lo preparado se baja y no se prepara nada hasta colgar (un archivo que se
    // mande lo monta él, como siempre)
    ['nexo:call', 'nexo:call2', 'nexo:gcall'].forEach(function(n) { window.addEventListener(n, function() {
      if (!self._enLlamada()) return;
      if (self.mio) self.bajar('empezó una llamada'); // i18n-ok: registro
      if (self.pedido) { var c = self.chat; self.cerrar(); self.chat = c; }
    }); });
    window.addEventListener('nexo:adjuntar', function() { if (self.chat) self.pedir(self.chat, true); });
  }

  _enLlamada() { var b = this.wd.ble; try { return !!(b && typeof b._llamadaViva === 'function' && b._llamadaViva()); } catch (e) { return false; } }
  // ¿Hay otro camino rápido con él? (Wi-Fi local o internet)
  _otroCamino(nx) {
    var b = this.wd.ble || {};
    try { if (b.lan && typeof b.lan.canReach === 'function' && b.lan.canReach(nx)) return true; } catch (e) {}
    // _netLlego: el internet de quien solo tiene el mío por Bluetooth es ese mismo Bluetooth: no cuenta
    try { if (b.net && typeof b.net.canReach === 'function' && (typeof b._netLlego === 'function' ? b._netLlego(nx) : b.net.canReach(nx))) return true; } catch (e) {}
    return false;
  }
  _bateriaOk() {
    var r = this.wd.ble && this.wd.ble.relay;
    return !(r && typeof r.canRelay === 'function') || r.canRelay();
  }

  // ----- quien va a enviar -----
  pedir(nx, ya) {
    var wd = this.wd, now = Date.now();
    if (!nx || wd.busy || this._enLlamada() || (this.mio && !ya) || !(wd.status && wd.status.granted) || !this._bateriaOk()) return false;
    if (!wd._shouldPrepareWD(nx) || this._otroCamino(nx)) return false;
    var falta = REPETIR_MS - (now - (this.ultimo[nx] || 0)), self = this;
    if (falta > 0) {
      clearTimeout(this._luego);
      this._luego = setTimeout(function() { if (self.chat === nx) self.pedir(nx, ya); }, falta);
      return false;
    }
    if (this.mio) this.bajar('voy a enviar yo'); // i18n-ok: registro
    var dev = wd._btDev(nx);
    this.pedido = { nx: nx, dev: dev, at: now }; this.ultimo[nx] = now;
    this._ws(dev, { pr: 1 });
    return true;
  }
  cerrar() {
    var p = this.pedido;
    this.chat = ''; this.pedido = null;
    if (!p) return;
    this.wd._dropWdReady(p.nx);
    if (this.wd.enCurso(p.nx)) return;   // ya se está usando
    this._ws(p.dev, { pr: 0 });
  }
  // El «ws» dice además cómo está mi Wi-Fi: siempre lo de verdad
  _ws(dev, o) { var s = this.wd.status; return this.wd._ctl(dev, Object.assign({ type: 'ws', on: s && s.wifiOn === false ? 0 : 1 }, o)).catch(function() {}); }

  // ----- quien va a recibir -----
  // Lo que trae un «ws» sobre el grupo preparado. nx = el contacto del ENLACE por el que llegó, no el que diga el paquete
  recibe(p, deviceId, nx) {
    nx = _nid(nx);
    if (!nx) return;
    if (p.rd > 0) {
      var pe = this.pedido;
      if (pe && pe.nx === nx && this.wd._sameLink(pe.dev, deviceId) && !this.wd.busy) this.wd._setWdReady(nx, Math.max(1, Math.min(Number(p.rd), LISTO_MS) - MARGEN_MS));
    } else if (p.rd === 0) this.wd._dropWdReady(nx);
    else if (p.pr === 1) this._montar(nx, deviceId);
    else if (p.pr === 0 && this.mio && this.mio.nx === nx) this.bajar('cerró el chat', true); // i18n-ok: registro
  }
  _puedo(nx, deviceId) {
    var wd = this.wd, b = wd.ble, now = Date.now();
    if (this.mio || wd.busy || this._enLlamada() || wd.incoming.size || !wd.supported() || !wd.status.granted || wd.status.wifiOn === false) return false;
    if (wd._notDirect(deviceId) || !(typeof b._contactKey === 'function' && b._contactKey(nx)) || isBlocked(nx)) return false;
    if (!this._bateriaOk() || this._otroCamino(nx)) return false;
    // los dos lo pedimos a la vez: monta el del NEXO ID mayor (el menor se queda con su pedido; la misma cuenta en los dos)
    if (this.pedido && this.pedido.nx === nx && now - this.pedido.at < CRUCE_MS && _nid(b.localNexoId) < nx) return false;
    var l = this.sinUso[nx] = (this.sinUso[nx] || []).filter(function(t) { return now - t < SIN_USO_MS; });
    return l.length < SIN_USO_MAX;
  }
  _montar(nx, deviceId) {
    var self = this, pl = _plugin(), ttl = _ttl();
    if (!pl || typeof pl.wifiDirectPrepare !== 'function' || !self._puedo(nx, deviceId)) return;
    var m = self.mio = { nx: nx, dev: deviceId, t0: 0, p0: null, timer: null };
    self.sinUso[nx].push(Date.now());   // cuenta el intento: pedir y arrepentirse también gasta batería
    m.timer = setTimeout(function() { if (self.mio === m) self.mio = null; }, MONTAR_MS);
    Promise.resolve(pl.wifiDirectPrepare({ nx: nx, ttl: ttl })).then(function() {
      if (self.mio !== m) return;        // se usó o se bajó mientras se montaba
      m.t0 = Date.now();
      clearTimeout(m.timer);
      m.timer = setTimeout(function() { if (self.mio === m) self._fin('sin usar'); }, ttl);   // el nativo lo baja por su cuenta al vencer
      readPower().then(function(x) { m.p0 = x; }).catch(function() {});
      console.log('[WIFI-DIRECT] Grupo preparado para ' + nx + ' (abrió el chat y no hay otro camino)'); // i18n-ok: registro
      self._ws(deviceId, { rd: ttl });
    }).catch(function(e) {
      clearTimeout(m.timer);
      if (self.mio === m) self.mio = null;
      console.log('[WIFI-DIRECT] Sin preparar para ' + nx + ': ' + (e && (e.code || e.message))); // i18n-ok: registro
    });
  }
  bajar(por, loPidio) {
    var m = this.mio;
    if (!m) return;
    this._fin(por);
    if (!loPidio) this._yaNo(m);
    this._off(m.nx);
  }
  _off(nx) {
    var pl = _plugin();
    if (pl && typeof pl.wifiDirectPrepare === 'function') { try { pl.wifiDirectPrepare({ nx: nx, off: true }).catch(function() {}); } catch (e) {} }
  }
  _yaNo(m) { if (m.t0) this._ws(m.dev, { rd: 0 }); }
  // Deja de contar como montado y apunta cuánto estuvo y si sirvió
  _fin(por, usado) {
    var m = this.mio;
    this.mio = null;
    if (!m) return;
    clearTimeout(m.timer);
    if (usado) this.sinUso[m.nx] = [];
    if (!m.t0) return;
    var ms = Date.now() - m.t0;
    _note({ ms: ms, usado: !!usado });
    readPower().then(function(p1) { console.log('[WIFI-DIRECT] Grupo preparado ' + Math.round(ms / 1000) + ' s, ' + por + ': ' + powerNow(m.p0) + ' → ' + powerNow(p1)); }).catch(function() {}); // i18n-ok: registro
  }

  // Empieza una transferencia (wifi_direct._tomar): lo preparado se gasta. El nativo usa o baja el grupo por su cuenta
  gasta(dir, nx) {
    nx = _nid(nx);
    this.conListo = dir === 'out' && this.wd._isWdReady(nx);
    if (dir === 'out') { this.wd._dropWdReady(nx); if (this.pedido && this.pedido.nx === nx) this.pedido = null; }
    var m = this.mio;
    this.gastado = m ? m.nx : '';
    if (m) { var sirve = dir === 'in' && m.nx === nx; if (!sirve) this._yaNo(m); this._fin(sirve ? 'usado' : 'lo quitó otra transferencia', sirve); } // i18n-ok: registro
  }
  // Acabó la transferencia (wifi_direct._soltar): si no llegó a usar el grupo que había (oferta rechazada, sin permiso…), se baja ya
  suelta() { var nx = this.gastado; this.gastado = ''; if (nx) this._off(nx); }
}
