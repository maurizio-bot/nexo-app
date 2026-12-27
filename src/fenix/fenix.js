/**
 * fenix.js v2.0 — Protocolo Fénix, fase 1: la cuenta; fase 2: los mensajes (docs/FENIX.md).
 *
 * Fase 2 (mensajes de texto): los mensajes nuevos se juntan en segmentos (≤ CFG.segBytes) cifrados con la misma
 * clave maestra K; cada segmento se guarda en 2 contactos distintos con Fénix 2 (kx fx:2): "dualidad de piezas".
 * El pingeo diario pide también prueba de los segmentos ('fp' con sg → 'fo' con sp); si falta, se reenvía; si el
 * contacto se pierde, el segmento pasa a otro. Tras recuperar la cuenta, el teléfono pide los segmentos a cada
 * contacto que se conecta ('fq' con m:1; las builds anteriores lo ignoran) y rehace el historial. Los nodos no
 * pueden leerlos (les falta K).
 *
 * Fase 3 (ronda 2757, plan del dueño punto 9: fotos, notas de voz, previas de vídeo y archivos de hasta ~1 MB): cada
 * uno es un "segmento de medio" (id 'd…', cifrado con K) guardado en 2 contactos con Fénix 3 (kx fx:3), en un archivo
 * aparte (no dentro del JSON). Los de más de medBleMax solo se entregan por el mismo Wi-Fi (por Bluetooth tardarían
 * minutos). El pingeo los prueba igual que los de texto. Al recuperar, vuelven con los mensajes y cada contenido vuelve
 * a su mensaje (vaultReplaceAttachment). No van: el vídeo HD ni los archivos grandes (big_file.js). Límites: medMax
 * del dueño, nodeMedCap por contacto en quien guarda.
 *
 * Dueño: al tener CFG.min contactos con Fénix (kx con fx:1 y protocolo 2), crea la clave maestra K, cifra la
 * cuenta (NEXO ID, claves y contactos) con AES-256-GCM y parte K con Shamir (CFG.t de CFG.n). Cada contacto
 * recibe su trozo de K + la copia cifrada (archivo meta.type 'fenix', fx 'put', cifrado de extremo a extremo).
 * Con CFG.mirror contactos, cada trozo en 2 contactos. Pingeo diario ('fp' → 'fo': prueba de que lo sigue
 * teniendo); sin prueba en CFG.lostMs se da por perdido y su trozo pasa a otro contacto ('fd': bórralo).
 * Nodo: guarda lo recibido (no puede leerlo: le falta K) y responde al pingeo.
 * Recuperación: un teléfono nuevo pide ('fq'); cada contacto confirma en pantalla quién es y le envía su trozo
 * cifrado para ese teléfono (fx 'rec'). Con CFG.t trozos se recompone K, se descifra la cuenta, se escriben
 * NEXO ID, identidad, claves y contactos y la app se reinicia como el usuario de siempre.
 */
import { ShardCrypto } from './shard_crypto.js';
import { kwReparto } from './copia_cripto.js'; // S #6/S-2: W repartida t-de-n entre los guardianes para el candado de Google
import { fctlSign, fctlOk } from './fenix_ctl.js'; // 6A (23-11)
import { vaultLoadFile, vaultReplaceAttachment } from '../vault/vault_manager.js'; import { vaultUneMensajes } from '../vault/vault_quita.js';
import { fenixPurgaMixin, _pares, _nPrueba } from './fenix_purga.js'; // S7b · P-22/P-18
import { createFenixEntorno } from './fenix_entorno.js'; // 3148: Fénix Entorno (oculto, interruptor de desarrollo)
import { fxRule, fxXor, fxPinKey, fxPinOk, fxPinTrivial, fxPinAdivinable, fxRosBody, fxPinA2, fxDirect, FX_RULE, FX_PIN_A2, fxKbGuardian } from './fenix_regla.js'; // fase 3 (06-12); PIN con Argon2id (07-12)
import { fxLeerJson, fenixArchivoMixin, KEYS_FILE } from './fenix_archivo.js'; // 07-12 (A3): «no existe» ≠ «no se pudo leer»; copia de cada archivo
import { fenixOprfMixin, fxOprfVk } from './fenix_oprf.js'; // seguridad 07-12: PIN de 1 guardián con su Keystore (OPRF)
import { fenixRecMixin } from './fenix_rec.js'; import { fenixPreguntaMixin } from './fenix_pregunta.js'; import { fenixFirmaMixin } from './fenix_firma.js'; import { fenixGuardaMixin } from './fenix_guarda.js'; import { isBlocked } from '../ui/bloqueo.js'; import { kwGuardar } from './copia_kw.js'; // S #6
import { fenixCarrilMixin, _claseCarril, fxPutExtras, fxPutMismaEp } from './fenix_carril.js'; // 3448: carril de archivo por clase, enfriamiento y puertas al recibir       // fase 3: la recuperación (teléfono nuevo y guardián), aparte por tamaño
import { createFenixAviso } from './fenix_aviso.js';   // fase 3 punto 5: aviso 24/48 h y «No fue él»
import { e2eSign } from '../vault/e2e_crypto.js';
import { cuentaLeer } from './cuenta_datos.js'; // 06-12: el formato de la cuenta, una sola fuente con la copia

var STATE_FILE = 'nexo_fenix.json';        // dueño: K, trozos, copia y nodos
var STORE_FILE = 'nexo_fenix_store.json';  // nodo: lo que guarda de otros
var MSGS_FILE = 'nexo_fenix_msgs.json';    // dueño: segmentos de mensajes (cifrados) y quién los guarda
var PIN_FILE = 'nexo_fenix_pin.json';      // fase 3: PIN de Fénix (regla de 1 contacto): sal, perfil (i, kdf) y la llave derivada (nunca el PIN)
var CLOSE_FILE = 'nexo_fenix_close.json';  // 3137: días con Bluetooth con cada contacto (para elegir los guardianes; nadie lo elige a mano)
var DAY = 86400000;
// Fase 3 (dueño 06-12, APROBADO; fenix_regla.js): la regla se ajusta a los contactos válidos (4+ → 4 confirmaciones, 3 → 3, 2 → 2,
// 1 → 1 + PIN), siempre con UNA en persona por Bluetooth (K_bt). Antes (02-12): «3 de 4», «4 de 6», «6 de 10», todo en persona.
// Seguridad 07-12 (B): cambió el candado de lo de Google (PIN o K_bt): que la copia de la cuenta se refresque (copia_cuenta.js)
function _copiaCambio() { try { window.dispatchEvent(new CustomEvent('nexo:copia:cambio', { detail: { fenix: 1 } })); } catch (e) {} }
function _tier(el) { return fxRule(Math.max(1, el)); }
var CFG = { n: 10, t: 6, min: 1, mirror: 20, pingMs: DAY, lostMs: 7 * DAY, tickMs: 60000, rebuildMs: 600000,
  maxOwners: 50, maxBlob: 400000, resetMs: 7 * DAY,
  // Fase 2: segmento con ≥ segMin mensajes nuevos o con alguno de hace > segMaxMs; tamaño y límites
  segMin: 20, segMaxMs: DAY, segBytes: 48000, msgsMax: 2000000, nodeSegCap: 2500000, segCopies: 2,
  // Fase 3: un medio de hasta medItemMax (base64), entre todos medMax; quien guarda, hasta nodeMedCap por contacto
  medItemMax: 1500000, medMax: 30000000, nodeMedCap: 20000000, medBleMax: 300000,
  // Anti-abuso / anti-IA (07-11): tope de peticiones de recuperación MOSTRADAS por ventana (además del «una a la vez»)
  recMax: 5, recWinMs: 3600000,
  // Lentitud en Bluetooth (#dueño 07-11): si una entrega de respaldo a un custodio falla (enlace atascado), no se le vuelve a
  // mandar por este rato (la redundancia en otros custodios cubre el respaldo; no se martilla la radio ni se retrasan los chats)
  segColdMs: 300000,
  // 3137 (dueño 15-11: «los guardianes los tiene que elegir la aplicación… en base a la forma en la que me conecto»): un contacto con
  // Bluetooth en closeMinDays días distintos (de los últimos closeWinDays) es CERCANO; cuántos cambios de guardián por día, como mucho
  closeMinDays: 3, closeWinDays: 60, closeKeepDays: 90, swapsPerDay: 2 };

import { _fxLlamada, _fenixSkipHolder, _fenixFgPaused, _recWindowOk, _fenixNoteBt, _fenixBtDays, _fenixRank } from './fenix_pure.js';
export { _fenixSkipHolder, _fenixFgPaused, _recWindowOk, _fenixNoteBt, _fenixBtDays, _fenixRank };
var MED_TYPES = { image: 1, video: 1, audio: 1, file: 1 };
import { _medFile, _nodeMedFile, _del, _plugin, _nid, _isNx, _subtle, _rand, _hex, _unhex, _b64, _unb64, _utf8, _jsonB64, _b64Json, _sha, _aad, _load, _save } from './fenix_util.js';

export class Fenix {
  constructor(ble) {
    this.ble = ble;
    this.cfg = Object.assign({}, CFG, (typeof window !== 'undefined' && window.NEXO_FENIX_TEST) || {});
    this.state = null;             // dueño
    this.store = { owners: {} };   // nodo
    this.peers = new Set();        // nexoIds que anunciaron fx:1 (en esta sesión)
    this.pings = new Map();        // nonce → { nx, idx, at }
    this.inflight = new Set();     // nexoIds con una entrega en curso
    this._segCold = {};            // #dueño 07-11: nexoId → hasta cuándo saltarlo (entrega de respaldo falló: enlace atascado)
    this.requests = new Map();     // rid → petición de recuperación recibida (nodo)
    this.recovery = null;          // recuperación en curso (teléfono nuevo)
    this.msgs = null;              // fase 2, dueño: { lastTs, recent, segs: [{ id, ts, n, blob, bh, holders }] }
    this.levels = new Map();       // nexoId → nivel de Fénix que anunció (fx del kx)
    this.askedSegs = {};           // tras recuperar: a quién ya se le pidieron los segmentos
    this.close = {};               // 3137: nexoId → días con Bluetooth (CLOSE_FILE)
    this.ent = createFenixEntorno(ble, this); // 3148: sucesión de llave y veto (sin efecto con el interruptor apagado)
    this.aviso = createFenixAviso(ble, this); // fase 3 punto 5: aviso tras recuperar y «No fue él»
    this.pz = null;                // fase 3: PIN de Fénix del dueño { s, i, kdf, v, kp } (sin kdf: PBKDF2 de antes del 07-12)
    this.opPeers = new Map();      // seguridad 07-12: nexoId → fo del kx (1 entiende 'fe'/'fr'/'fk' y 'fd' con hasta; 2 además OPRF)
    this.opNivel = 1;              // lo mío (2 = Keystore con PURPOSE_AGREE_KEY: puedo ser guardián con OPRF)
    this.roto = {};                // 07-12 (A3): archivo → 'fallo' (no se pudo leer: congelado, se reintenta) | 'roto' (estado dañado sin copia)
    this._fxFiles = { state: STATE_FILE, store: STORE_FILE, msgs: MSGS_FILE, pz: PIN_FILE };
    this._busy = false;
    this._timer = null;
    this.ready = null;
  }

  init() {
    var self = this;
    if (self.ready) return self.ready;
    // 07-12 (A3): antes un archivo ilegible o roto contaba como «no existe» (el dueño empezaba de cero); fenix_archivo.js los distingue
    self.ready = Promise.all([fxLeerJson(STATE_FILE), fxLeerJson(STORE_FILE), fxLeerJson(MSGS_FILE), _load(CLOSE_FILE), fxLeerJson(PIN_FILE), fxLeerJson(KEYS_FILE), self.aviso.init(), self._opProbar()]).then(function(r) {
      self._fxCargar({ state: r[0], store: r[1], msgs: r[2], pz: r[4], keys: r[5] }, self._fxFiles);
      try { if (r[3]) self.close = JSON.parse(r[3]) || {}; } catch (e) {}
      if (!self.store || typeof self.store !== 'object') self.store = { owners: {} };
      if (!self.store.owners) self.store.owners = {};
      if (!self.store.segs) self.store.segs = {}; // fase 2, nodo: dueño → { id: { blob, bh, ts } }
      self._kwMigrar(); // S #6 (o1′): una cuenta de antes recibe su W y la reparte en el primer arranque
      if (self.state) console.log('[FENIX] Activo: copia v' + self.state.ep + ', ' + Object.keys(self.state.nodes || {}).length + ' nodos');
      var n = Object.keys(self.store.owners).length;
      if (n) console.log('[FENIX] Guardo fragmentos de ' + n + ' contacto(s)');
      if (!self._timer) self._timer = setInterval(function() { self.tick(); }, self.cfg.tickMs);
      setTimeout(function() { self.tick(); }, 5000);
    });
    return self.ready;
  }

  me() { return _nid(this.ble && this.ble.localNexoId); }
  _contacts() { return (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : []; }
  // `tipo` 'archivo' SOLO para lo que sale con sendFile (put, segmentos): kx, fd, fp, rec y _ctl siguen por el Bluetooth listo (revisora 03:45 (4))
  _readyDevice(nx, tipo) {
    var ble = this.ble;
    if (!ble || typeof ble._resolveDeviceIdForNexoId !== 'function') return null;
    if (tipo !== 'archivo') { var d0 = null; try { d0 = ble._resolveDeviceIdForNexoId(nx); } catch (e) { d0 = null; } var s0 = d0 && !/^(lan|net|wd|gw)/i.test(String(d0)) && ble._getDeviceState(d0); if (s0 && (s0.state === 'ready_to_chat' || s0.state === 'notifications_ready')) return d0; try { return (typeof ble._bleReadyFor === 'function' && ble._bleReadyFor(nx)) || null; } catch (e) { return null; } } // S-15c: con Wi-Fi o internet el resolvedor no da el Bluetooth aunque esté listo
    // 3448 (diag 17:55): con el tipo del envío ('archivo': segmentos y fragmentos son archivos), como lo demás; un Wi-Fi local o internet
    // LISTO con él (_caminoListo) vale igual que el Bluetooth (el envío va sellado E2E antes de elegir camino: ble_ack.sendFile).
    // Antes se preguntaba sin tipo y solo valía un enlace Bluetooth: un custodio con BT sin confirmar se martillaba aunque hubiera Wi-Fi.
    var dev = null;
    try { dev = ble._resolveDeviceIdForNexoId(nx, false, 'archivo'); } catch (e) { dev = null; }
    var cam = /^lan/i.test(String(dev || '')) ? 'lan' : /^net/i.test(String(dev || '')) ? 'net' : '';
    if (cam && typeof ble._caminoListo === 'function' && ble._caminoListo(nx, cam)) return dev;
    if (cam || !dev) { try { dev = ble._resolveDeviceIdForNexoId(nx); } catch (e) { dev = null; } }
    var st = dev && !/^(lan|net)/i.test(String(dev)) && ble._getDeviceState(dev);
    return (st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready')) ? dev : null;
  }
  // 06-12: guardián con enlace listo pero sin kx suyo en esta sesión (p.ej. enlace heredado al arrancar: su kx salió hace < 15 s y
  // no contesta el mío) → nunca entraba en peers y su pedazo nuevo no salía. Se le pide el kx (con rq contesta siempre), cada 20 s.
  _askKx(nx, dev) {
    this._kxAsk = this._kxAsk || {};
    // 06-12 (fusión): el camino elegido para lo grande suele ser internet (net:) aunque haya Bluetooth listo; el kx va por Bluetooth: se
    // pide por el enlace Bluetooth listo con él (antes se rendía y el pedazo de ese guardián no salía nunca: fenix3 F1b).
    if (/^(lan|net)/i.test(String(dev))) { try { dev = typeof this.ble._bleReadyFor === 'function' ? this.ble._bleReadyFor(nx) : null; } catch (e) { dev = null; } }
    if (!dev || Date.now() - (this._kxAsk[nx] || 0) < 20000 || typeof this.ble._sendKx !== 'function') return;
    this._kxAsk[nx] = Date.now();
    this.ble._sendKx(dev, true, true);
  }
  _ctl(dev, obj) {
    obj.v = 1;
    obj.from = this.me();
    return this.ble._sendMessageNative(dev, JSON.stringify(obj), null).catch(function() {});
  }
  // 6A (23-11): fd/fp firmados con mi identidad (fenix_ctl.js)
  _ctlSigned(dev, nx, obj) { var self = this; return fctlSign(obj, self.me(), _nid(nx)).then(function(o) { if (o) return self._ctl(dev, o); }).catch(function() {}); }
  _ctlOk(p, from) { return fctlOk(p, from, this.me()); }
  _saveState() { return this._fxGuardar('state'); } // 07-12 (A3): con su copia, y nunca encima de un archivo que no se pudo leer
  _saveStore() { return this._fxGuardar('store'); }
  _saveMsgs() { return this._fxGuardar('msgs'); }
  _saveClose() { return _save(CLOSE_FILE, JSON.stringify(this.close)); }
  _savePin() { return this._fxGuardar('pz'); }

  // Fase 3: el PIN de Fénix (solo lo usa la regla de 1 contacto). Se guarda la llave derivada, nunca el PIN; cambiarlo rehace los pedazos
  // (el viejo deja de servir). Dueño 07-12: de 8 a 12 cifras y con Argon2id (perfil FX_PIN_A2 en i). true si quedó puesto
  async setPin(pin, o) {
    if (!fxPinOk(pin) || fxPinTrivial(pin) || !(await this.puertaPin())) return false; // SEG-M2: con pregunta o firma, antes la puerta. S12 (P-21): un PIN nuevo trivial no se acepta (recuperar con el de antes sí: fxPinOk)
    if (fxPinAdivinable(pin) && !(o && o.ok === true)) return false; // fecha/lista: solo si la persona dijo «usar de todos modos» (FOCO 0)
    var t0 = Date.now(), salt = _hex(_rand(16)), kp = await fxPinKey(pin, salt, FX_PIN_A2);
    if (!kp) return false;
    this.pz = { s: salt, i: FX_PIN_A2, kdf: 'argon2id', v: 2, kp: _hex(kp) };
    delete this.roto.pz; // un PIN nuevo sustituye al que no se pudo leer
    await this._savePin();
    if (this.state && this.state.pin) { this.state.redo = 'PIN nuevo'; await this._saveState(); }
    _copiaCambio();
    console.log('[FENIX] PIN de Fénix puesto (Argon2id: ' + (Date.now() - t0) + ' ms en este teléfono)'); // (lo que tarda cada intento: va al diagnóstico)
    setTimeout(this.tick.bind(this), 500);
    return true;
  }

  // Para el kx: 'rs' durante unos días tras recuperar (los contactos empiezan sesiones nuevas del protocolo 2)
  resetMark() { var s = this.state; return (s && s.restoredAt && Date.now() - s.restoredAt < this.cfg.resetMs) ? s.restoredAt : 0; }

  // kx con fx:1 de un teléfono conectado
  markPeer(nexoId, deviceId, level) {
    var self = this, nx = _nid(nexoId);
    if (!_isNx(nx)) return;
    self.peers.add(nx);
    self.levels.set(nx, Number(level) || 1);
    // 3137: conexión por Bluetooth (no por internet ni Wi-Fi) → un día más de cercanía con este contacto
    if (deviceId && !/^(lan|net)/i.test(String(deviceId)) && _fenixNoteBt(self.close, nx, Date.now(), self.cfg.closeKeepDays)) self._saveClose();
    if (self.recovery) self._askForRecovery(nx, deviceId, true); // #41 c1: kx = enlace recién hecho → reenvío ya (aunque sea el mismo MAC)
    if (self.ent) self.ent.onPeer(nx, deviceId); // 3148
    if (self.aviso) self.aviso.onPeer(nx, deviceId); // fase 3: el aviso «recuperé mi cuenta» y los «No fue él» pendientes
    // Cuenta recién recuperada: pedirle los segmentos de mensajes que guarde (una vez por contacto)
    if (self.resetMark() && (Number(level) || 1) >= 2 && !self.askedSegs[nx] && deviceId) {
      self.askedSegs[nx] = Date.now();
      self._ctl(deviceId, { type: 'fq', m: 1 });
      console.log('[FENIX] Pido a ' + nx + ' los mensajes que guarde');
    }
    setTimeout(function() { self.tick(); }, 1500);
  }

  // ---------- dueño ----------
  _eligible() {
    var list = this._contacts().filter(function(c) {
      return c && c.publicKey && !c.pendingKey && !c.netHold && c.proto === 2 && c.fx && _isNx(_nid(c.nexoId || c.deviceUUID));
    });
    return _fenixRank(this._gdElige(list), this.close, Date.now(), this.cfg); // 3137: cercanos (Bluetooth) primero
  }

  // 3137: cada guardián sabe si es «cercano» (se recupera en persona) o «por internet»; un cercano sin fragmento reemplaza a uno por
  // internet (como mucho swapsPerDay al día: el que deja de serlo borra el suyo al volver a verse, como un perdido). true si cambió.
  _rebalance(el) {
    var s = this.state, now = Date.now(), via = {}, changed = false, self = this;
    el.forEach(function(c) { via[_nid(c.nexoId || c.deviceUUID)] = c._fxVia; });
    Object.keys(s.nodes).forEach(function(nx) {
      var n = s.nodes[nx], v = via[nx] || 'net';
      if (n.lost || n.via === v) return;
      var was = n.via; n.via = v; changed = true;
      if (v === 'net' || was === 'net') n.ep = -1; // el guardián tiene que saber si puede contestar por internet: se le entrega de nuevo
    });
    var day = Math.floor(now / DAY);
    if (!s.swaps || s.swaps.day !== day) s.swaps = { day: day, n: 0 };
    var held = {};
    Object.keys(s.nodes).forEach(function(nx) { if (!s.nodes[nx].lost) held[nx] = true; });
    var newClose = el.filter(function(c) { var nx = _nid(c.nexoId || c.deviceUUID); return c._fxVia === 'bt' && !held[nx] && !s.nodes[nx]; });
    var order = el.map(function(c) { return _nid(c.nexoId || c.deviceUUID); });
    var far = Object.keys(held).filter(function(nx) { return s.nodes[nx].via === 'net'; })
      .sort(function(a, b) { return order.indexOf(a) - order.indexOf(b); }); // el último = el contacto menos reciente
    while (newClose.length && far.length && s.swaps.n < (self.cfg.swapsPerDay || 2)) {
      var drop = far.pop(), n = s.nodes[drop], inn = newClose.shift();
      n.lost = true; n.lostAt = now; n.why = 'cercano'; s.swaps.n++; changed = true; self._swapped = true;
      console.log('[FENIX] ' + _nid(inn.nexoId || inn.deviceUUID) + ' es cercano (Bluetooth ' + inn._btDays + ' días): toma el fragmento ' + n.idx + ' de ' + drop + ' (por internet)');
    }
    return changed;
  }

  status() {
    var s = this.state, el = this._eligible().length, tr = this._tierFor(el);
    var avisos = this.aviso ? this.aviso.list() : [];
    // 07-12: roto (Fénix en pausa por un archivo que no se lee) y pinOld (PIN de antes, con PBKDF2: conviene cambiarlo por uno de 8 cifras)
    var roto = this.roto.state || null, pinOld = !!(this.pz && !fxPinA2(this.pz.i)), pzOk = this.roto.pz !== 'fallo';
    if (!s) return { active: false, eligible: el, min: this.cfg.min, needPin: !!(pzOk && !roto && tr && tr.pin && !this.pz), pinSet: !!this.pz, avisos: avisos, roto: roto };
    var nodes = Object.keys(s.nodes || {}).map(function(k) { return s.nodes[k]; });
    var segs = (this.msgs && this.msgs.segs) || [];
    var copies = this.cfg.segCopies;
    return { active: true, eligible: el, ep: s.ep, n: s.n, t: s.t, rule: s.r || 1, pin: !!s.pin, pinSet: !!this.pz, avisos: avisos, roto: roto, pinOld: pinOld,
      needPin: !!(pzOk && ((s.redo && tr && tr.pin) || s.pin) && !this.pz),
      copies: el >= this.cfg.mirror ? 2 : 1,
      delivered: nodes.filter(function(x) { return !x.lost && x.ep === s.ep; }).length,
      lost: nodes.filter(function(x) { return x.lost; }).length,
      near: nodes.filter(function(x) { return !x.lost && x.via === 'bt'; }).length, // 3137: guardianes cercanos (en persona)
      far: nodes.filter(function(x) { return !x.lost && x.via !== 'bt'; }).length,  // 3137: por internet o Wi-Fi
      guarding: Object.keys(this.store.owners).length + Object.keys(this.store.segs || {}).filter(function(o) { return !this.store.owners[o]; }, this).length,
      msgs: segs.reduce(function(a, g) { return a + (g.n || 0); }, 0), segs: segs.length,
      segsSafe: segs.filter(function(g) { return Object.keys(g.holders || {}).filter(function(h) { return g.holders[h].ok; }).length >= copies; }).length };
  }

  tick() {
    var self = this;
    if (self._busy || !self.me()) return Promise.resolve();
    self._busy = true;
    return self.init().then(function() { return self._fxReintentar(); }).then(function() { return self._ownerTick(); })
      .catch(function(e) { console.warn('[FENIX] ' + (e && e.message)); })
      .then(function() { return self._pgSuma(); }).catch(function() {}).then(function() { self._busy = false; });
  }

  async _ownerTick() {
    // #dueño 04-11: las conversaciones/transferencias del usuario tienen SIEMPRE prioridad sobre Fénix. Si el usuario
    // está mandando o recibiendo algo que espera (foto, vídeo, archivo), Fénix NO mete sus copias en la radio: se queda
    // quieto y reanuda en el siguiente tick, cuando el usuario quede libre. Evita el atasco/caída de «archivo grande del
    // usuario + copias de Fénix a la vez», sobre todo en un enlace malo (MTU 23). _transferActive() ya ignora las propias
    // transferencias Fénix (type:'fenix'), así que esto pausa solo por la actividad real del usuario, no por sí mismo.
    try { if (_fxLlamada(this.ble)) return; // F-210
      if (this.ble && typeof this.ble._transferActive === 'function' && this.ble._transferActive()) {
        console.log('[FENIX] En pausa: el usuario está transfiriendo; reanudo cuando quede libre');
        return;
      }
    } catch (e) {}
    // 07-12 (A3): el estado no se pudo leer (o está dañado y sin copia): Fénix en pausa; NUNCA se empieza de cero encima
    if (this.roto.state) { if (!this._rotoWarn) { this._rotoWarn = 1; console.warn('[FENIX] En pausa: el estado no se pudo leer (' + this.roto.state + ')'); } return; }
    await this._gdMira(); var el = this._eligible(); if (this._gdPara(el)) return this._gdVuelta(el); // SEG-M2 (fenix_guarda.js): el respaldo espera, sigue como estaba
    if (!this.state) {
      if (el.length < this.cfg.min) return;
      await this._start(el.length);
      if (!this.state) return; // 1 contacto sin PIN de Fénix: espera al PIN
    }
    var s = this.state, now = Date.now(), changed = false;
    var elSet = {};
    el.forEach(function(c) { elSet[_nid(c.nexoId || c.deviceUUID)] = true; });
    // Perdidos: sin prueba en lostMs, o ya no son contactos válidos
    var self = this;
    Object.keys(s.nodes).forEach(function(nx) {
      var n = s.nodes[nx];
      if (n.lost) return;
      var last = Math.max(n.lastProof || 0, n.assignedAt || 0);
      if (!elSet[nx] || now - last > self.cfg.lostMs) {
        n.lost = true; n.lostAt = now; changed = true;
        console.warn('[FENIX] Nodo ' + nx + ' perdido (' + (!elSet[nx] ? 'ya no es contacto válido' : 'sin pingeo') + '): su fragmento ' + n.idx + ' pasa a otro contacto');
      }
    });
    this._swapped = false;
    if (this._rebalance(el)) changed = true; // 3137 (cambiar de vía no rehace nada; cambiar un guardián por uno cercano, sí)
    var swapped = this._swapped;
    // Dueño 02-12: si un guardián se pierde (7 días sin responder) o se cambia por uno cercano, se rehacen TODOS los pedazos con una llave
    // nueva: el que tenía el viejo deja de servir. También al crecer de escalón (4 → 6 → 10 guardianes).
    var lostNow = Object.keys(s.nodes).some(function(nx) { return s.nodes[nx].lost && s.nodes[nx].lostAt === now; });
    var tr = this._tierFor(el.length), grow = tr && tr.n > s.n;
    await this._opTick(s, tr, el); await this._pgTick(s); // seguridad 07-12: alta del PIN con el guardián (migración: se rehacen los pedazos)
    // Fase 3 (06-12): también al pasar a la regla nueva (trozos de la regla vieja, sin la parte en persona) o al cambiar si hace falta PIN
    if (lostNow || swapped || grow) s.redo = grow ? 'más contactos' : 'guardián perdido o cambiado';
    else if (tr && s.r !== FX_RULE) s.redo = s.redo || 'regla nueva (1 en persona + el resto por cualquier camino)';
    else if (tr && !!tr.pin !== !!s.pin) s.redo = s.redo || (tr.pin ? 'queda 1 contacto: con PIN' : 'ya no hace falta el PIN');
    if (s.redo && tr && (!tr.pin || this.pz)) { var why = s.redo; s.redo = null; await this._resplit(el, why); changed = true; }
    else if (s.redo && tr && tr.pin && !this._pinWarned) { this._pinWarned = true; console.warn('[FENIX] Queda 1 contacto: hace falta un PIN de Fénix para rehacer los pedazos'); }
    if (this._assign(el)) changed = true;
    if (this._vuelven(el)) changed = true;
    if (await this._maybeBackup()) changed = true; // SEG-M2: después de repartir, con la lista de los guardianes de AHORA (antes, la primera copia salía con la lista vacía)
    if (changed) await this._saveState();
    if (s.segPend && !this.roto.msgs) await this._segRecifrar(); // S7b · P-18: tras rotar, los segmentos a la llave vigente
    if (!this.roto.msgs) { await this._segRehacer(); await this._fxSoltar(); await this._msgTick(el); } // (los segmentos que no se pudieron leer, intactos hasta poder leerlos)
    // Entregas, pingeos y aviso a los perdidos que vuelven
    var list = Object.keys(s.nodes);
    for (var i = 0; i < list.length; i++) {
      var nx = list[i], node = s.nodes[nx], devF = this._devArchivo(nx), dev = this._readyDevice(nx); // devF: el fragmento (archivo); dev: fd/fp (BT)
      if ((devF || dev) && !this._esPar(nx, devF, dev)) { this._askKx(nx, devF || dev); continue; }
      if (!devF && !dev) continue;
      if (node.lost) {
        if (!dev || isBlocked(nx)) continue; // (al bloqueado no se le manda nada: lo notaría)
        // P1 S1 e1 (validador 20-12): un guardián que solo estuvo ausente conserva su trozo hasta que la época vigente ya está en t guardianes
        // (borrarlo antes deja la cuenta irrecuperable); y el fd lleva `hasta` = la época de ese trozo: si el guardián ya tiene una más nueva
        // (repetido o tardío), _onDelete lo ignora. Sin t confirmados: ni fd ni se quita el nodo (se reintenta en el siguiente ciclo).
        var dados = Object.keys(s.nodes).filter(function(g) { return !s.nodes[g].lost && s.nodes[g].ep === s.ep; }).length;
        if (dados < (s.t || 1)) continue;
        var fdn = node.ep > 0 && this.opPeers && this.opPeers.has(nx) ? { n: 'hasta:' + node.ep } : {}; // app de antes no entiende `hasta`: va sin él (ya no es guardián)
        this._ctlSigned(dev, nx, Object.assign({ type: 'fd', o: this.me() }, fdn));
        delete s.nodes[nx];
        console.log('[FENIX] ' + nx + ' volvió tras darse por perdido: le pido que borre su fragmento');
        await this._saveState();
      } else if (node.ep !== s.ep) {
        if (devF) await this._put(nx, devF, node);
      } else if (this._tocaPrueba(node, dev, now)) { // S-15c: también por Wi-Fi o internet: solo por Bluetooth, sin enlace se le daba por perdido a los 7 días y se le mandaba todo otra vez
        this._ping(nx, dev || devF, node);
      }
    }
    await this._fdViejos(s);
  }

  // Seguridad 07-12 (C): al rotar de época, TODOS los guardianes de la época vieja reciben 'fd' con `hasta` (borra lo tuyo de la
  // versión ≤ hasta), no solo los dados por perdidos. Para no dejar un hueco sin nada recuperable: a quien sigue de guardián, cuando
  // ya tiene la época nueva (borra restos); a quien ya no lo es, cuando la nueva ya está en t guardianes. Límite: un guardián
  // malicioso (o con la app modificada) puede no borrar; eso no lo impide nada en el teléfono del dueño.
  async _fdViejos(s) {
    var vj = s.viejos, self = this, changed = false;
    if (!vj) return;
    var dados = Object.keys(s.nodes).filter(function(g) { return !s.nodes[g].lost && s.nodes[g].ep === s.ep; }).length;
    Object.keys(vj).forEach(function(nx) {
      var cur = s.nodes[nx] && !s.nodes[nx].lost ? s.nodes[nx] : null;
      if (cur ? cur.ep !== s.ep : dados < s.t) return;
      // una app de antes no entiende `hasta` y borraría también lo nuevo: a ésa solo si ya no es guardián (borrar todo es lo correcto)
      if (cur && !(self.opPeers && self.opPeers.has(nx))) { delete vj[nx]; changed = true; return; }
      var dev = self._readyDevice(nx);
      if (!dev || isBlocked(nx)) return;
      self._ctlSigned(dev, nx, { type: 'fd', o: self.me(), n: 'hasta:' + vj[nx] }); // (en n: va dentro de lo firmado)
      console.log('[FENIX] ' + nx + ': le pido borrar lo de la época vieja (hasta la copia v' + vj[nx] + ')' + (cur ? '; ya tiene la nueva' : ''));
      delete vj[nx]; changed = true;
    });
    if (!Object.keys(vj).length) { delete s.viejos; changed = true; }
    if (changed) await this._saveState();
  }

  // Fase 3: K (la llave de la copia) = K_bt ⊕ K_sh ⊕ K_pin; se parte K_sh (t de n). K_bt va entera a cada guardián (fenix_regla.js)
  _split(n, t, pin) {
    var sc = new ShardCrypto();
    sc.n = n; sc.k = t;
    var K = _rand(32), kb = _rand(32), ksh = fxXor(K, kb, pin && this.pz ? this._kpinEf() : null); // seguridad 07-12: con el guardián (OPRF) si hay alta
    var W = _hex(_rand(32)); // o2′: W NUEVA en cada partición (la AAD es pública: con W repetida las partes de la época vieja abrirían la nueva)
    return { k: _hex(K), kb: _hex(kb), kw: W, kws: kwReparto(W, n, t).map(function(x) { return x.v; }), shares: sc.splitSecret(ksh).map(function(x) { return String(x.value).toLowerCase(); }) }; // ya en hexadecimal
  }

  async _start(nEl) { // nEl: los guardianes posibles (ya contados en _ownerTick)
    var tr = this._tierFor(nEl);
    if (!tr || (tr.pin && !this.pz)) { if (tr && !this._pinWarned) { this._pinWarned = true; console.log('[FENIX] 1 contacto: Fénix se activa cuando pongas un PIN de Fénix'); } return; }
    var sp = this._split(tr.n, tr.t, tr.pin);
    this.state = { v: 1, r: FX_RULE, k: sp.k, kb: sp.kb, kw: sp.kw, kws: sp.kws, kwEp: 1, pin: !!tr.pin, n: tr.n, t: tr.t, shares: sp.shares, ep: 0, nodes: {}, startedAt: Date.now() };
    if (tr.pin && this.pz && this.pz.op) this.state.op = this.pz.op.kid;
    if (this._ks && this._ks.length) { this.state.oldKs = this._ks.slice(0, 8); this.state.segPend = true; this.state.oldAt = Date.now(); } // 07-12: las llaves de antes (su archivo) siguen abriendo sus segmentos; S7b: hasta re-cifrarlos
    console.log('[FENIX] Activado: clave maestra creada y partida en ' + tr.n + ' fragmentos (' + tr.t + ' para recuperar)');
    await this._saveState();
    _copiaCambio();
  }
  // El escalón según los guardianes posibles; con cfg.n/cfg.t cambiados a mano (pruebas) mandan ésos
  _tierFor(el) { return (this.cfg.n !== CFG.n || this.cfg.t !== CFG.t) ? { n: this.cfg.n, t: this.cfg.t, pin: false, r: FX_RULE } : el > 0 ? _tier(el) : null; }

  // Llave nueva y pedazos nuevos para todos: la copia se rehace con ella (época nueva) y cada guardián recibe su pedazo nuevo
  async _resplit(el, why) {
    var s = this.state, now = Date.now(), vj = s.viejos = s.viejos || {};
    // S7b · P-22: sin guardianes (borré al único) la llave rota igual con el escalón que tenía; los pedazos esperan a uno nuevo. Con PIN y
    // sin él (no se pudo leer) se queda pendiente de rehacer (redo): _put no entrega nada con pin sin PIN
    var tr = this._tierFor(el.length) || { n: s.n || 1, t: s.t || 1, pin: !!s.pin, r: FX_RULE }, sp = this._split(tr.n, tr.t, tr.pin);
    Object.keys(s.nodes).forEach(function(nx) {
      if (s.ep > 0) vj[nx] = Math.max(vj[nx] || 0, s.ep); // seguridad 07-12 (C): todos los de la época vieja borrarán lo suyo (_fdViejos)
      var nd = s.nodes[nx];
      if (!nd.lost && nd.idx > tr.n) { nd.lost = true; nd.lostAt = now; nd.why = 'menos pedazos'; } // se le pide borrar (abajo, al verlo)
      if (!nd.lost) nd.ep = -1;
    });
    // S7b · P-18: solo la llave anterior (las más viejas, solo mientras quede un segmento cifrado con ellas: segPend → _segRecifrar)
    if (s.k) { s.oldKs = [s.k].concat(s.segPend ? (s.oldKs || []) : await this._fxNecesarias(s.oldKs)).filter(function(k, i, a) { return a.indexOf(k) === i; }).slice(0, 8); s.oldAt = now; }
    if (this.roto.msgs || (this.msgs && this.msgs.segs && this.msgs.segs.length)) s.segPend = true;
    s.op = (tr.pin && this.pz && this.pz.op && this.pz.op.kid) || null; // seguridad 07-12: con qué alta del guardián va K_pin
    if (tr.pin && !this.pz) s.redo = 'falta el PIN de Fénix';
    s.k = sp.k; s.kb = sp.kb; s.kw = sp.kw; s.kws = sp.kws; s.kwEp = (s.kwEp || 0) + 1; s.r = FX_RULE; s.pin = !!tr.pin; s.shares = sp.shares; s.n = tr.n; s.t = tr.t; s.blob = null; s.accHash = null; s.backupAt = 0; s.ros = null;
    console.log('[FENIX] Pedazos rehechos con llave nueva (' + why + '): ' + tr.t + ' de ' + tr.n + '; los anteriores ya no sirven');
    _copiaCambio();
    this._gdHecho(s); this._assign(el); this._pgReparto(s);
    await this._maybeBackup();
  }

  // Elige contactos para cada fragmento: 1 copia; con cfg.mirror contactos, 2 (gemelos en contactos distintos)
  _assign(el) {
    var s = this.state, copies = el.length >= this.cfg.mirror ? 2 : 1, changed = false, now = Date.now();
    var used = {};
    Object.keys(s.nodes).forEach(function(nx) { used[nx] = true; });
    var free = el.map(function(c) { return _nid(c.nexoId || c.deviceUUID); }).filter(function(nx) { return !used[nx]; });
    var via = {}; el.forEach(function(c) { via[_nid(c.nexoId || c.deviceUUID)] = c._fxVia || 'net'; }); // 3137
    for (var idx = 1; idx <= s.n; idx++) {
      var holders = Object.keys(s.nodes).filter(function(nx) { return s.nodes[nx].idx === idx && !s.nodes[nx].lost; }).length;
      while (holders < copies && free.length) {
        var nx = free.shift();
        s.nodes[nx] = { idx: idx, assignedAt: now, ep: -1, lastPing: 0, lastProof: 0, via: via[nx] || 'net' };
        holders++; changed = true;
        console.log('[FENIX] Fragmento ' + idx + ' → ' + nx + (copies > 1 ? ' (copia ' + holders + ')' : ''));
      }
    }
    return changed;
  }

  // La forma de la cuenta vive en cuenta_datos.js (una sola fuente con la copia del teléfono)
  async _account() { return cuentaLeer(this.ble, this._contacts()); }

  // Rehace la copia si la cuenta cambió (contactos, claves). true si hay versión nueva
  async _maybeBackup() {
    var s = this.state, now = Date.now();
    var li = this._listaCopia(), misma = li && li.misma; if (!li) return false; // SEG-M2 (fenix_purga.js): los guardianes que irán en la lista firmada
    if (s.blob && misma && now - (s.backupAt || 0) < this.cfg.rebuildMs) return false;
    var acc = await this._account();
    if (!acc.identity) return false;
    var h = await _sha(JSON.stringify(acc)); if (h === s.accHash && s.blob && misma) return false;
    acc.nodes = li.nodes; acc.n = s.n; acc.t = s.t; acc.ts = now;
    s.accKs = (s.oldKs || []).length; if (s.accKs) acc.ks = s.oldKs; // fase 3: llaves anteriores (los segmentos de mensajes hechos con ellas se recuperan igual)
    if (this.ent) await this.ent.decorateAccount(acc); if (li.firma && !acc.ros) return false; // 3148: sin llaves privadas y con la lista de guardianes firmada
    var ep = (s.ep || 0) + 1;
    var key = await _subtle().importKey('raw', _unhex(s.k), 'AES-GCM', false, ['encrypt']);
    var iv = _rand(12);
    var ct = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: _aad(this.me(), ep) }, key, _utf8(JSON.stringify(acc))));
    var blob = new Uint8Array(12 + ct.length); blob.set(iv); blob.set(ct, 12);
    s.blob = _b64(blob); s.bh = await _sha(s.blob); s.ep = ep; s.accHash = h; s.backupAt = now; s.gs = li.gs;
    console.log('[FENIX] Copia de la cuenta v' + ep + ' (' + Math.round(blob.length / 1024) + ' KB, ' + acc.contacts.length + ' contactos)');
    await this._saveState();
    return true;
  }

  async _put(nx, dev, node) {
    var self = this, s = self.state, pg = s.r === FX_RULE ? self._pgPut(nx) : undefined; if (pg === null || !self._fmLista(nx)) return; // SEG-M2: fuera de este reparto de la pregunta o la firma, espera al siguiente
    if (self.inflight.has(nx) || !self.ble.ackSystem || !s.blob) return;
    if (_fenixFgPaused(self.ble && self.ble._foreground) || _fxLlamada(self.ble)) return; // regla del dueño: app en primer plano → el respaldo espera (el usuario primero)
    if (s.pin && !self.pz) return; // 07-12: sin el PIN (no se pudo leer) un pedazo saldría sin su sal y la cuenta no se abriría: espera
    self.inflight.add(nx);
    var ep = s.ep;
    var payload = { v: 1, k: 'put', o: self.me(), name: self.ble.localDeviceName || '', ep: ep, n: s.n, t: s.t, idx: node.idx,
      share: s.shares[node.idx - 1], blob: s.blob, bh: s.bh, rv: node.via === 'net' ? 'net' : 'bt' }; // 3137: cercano o por internet
    // Fase 3: la parte en persona (K_bt), la lista de guardianes (para pedirles por internet) y la lista firmada (para el «No fue él»)
    if (s.r === FX_RULE && s.kb) {
      payload.r = FX_RULE; payload.kb = (await fxKbGuardian(s.kb, self.me(), node.idx, payload.share)) || s.kb; // S7b · P-25: una kb por guardián
      if (s.kws && s.kws[node.idx - 1]) payload.kw = { i: node.idx, v: s.kws[node.idx - 1], ep: s.kwEp | 0 }; // S #6: su parte de W (solo se entrega de cerca)
      payload.gs = Object.keys(s.nodes).filter(function(g) { return !s.nodes[g].lost; });
      if (s.pin && self.pz) payload.pz = { s: self.pz.s, i: self.pz.i, kdf: fxPinA2(self.pz.i) ? 'argon2id' : 'pbkdf2' }; // (una app vieja solo guarda s e i)
      // Seguridad 07-12: K_pin pasa por el Keystore del guardián (op = su llave) y vk para que compruebe la prueba de éxito (vk no da K)
      if (payload.pz && s.op) { payload.pz.op = s.op; payload.vk = _hex(fxOprfVk(_unhex(s.k))); }
      var ros = await self._ros();
      if (ros) payload.ros = ros; if (pg) payload.pg = pg; var fr = s.fmr; payload.fm = await self._fmPut(nx, ep); if (s.fmr !== fr || s.ep !== ep) { self.inflight.delete(nx); return; } // SEG-M2: la pregunta personal y la firma
    }
    var id = 'fx_' + Date.now() + '_' + _hex(_rand(3));
    try {
      await self.ble.ackSystem.sendFile(dev, id, _jsonB64(payload), { type: 'fenix', fx: 'put' });
      if (s.nodes[nx] === node) { node.ep = ep; node.kwEp = payload.kw ? payload.kw.ep : 0; node.lastProof = node.lastPing = Date.now(); if (fxDirect(dev)) node.lastPingBt = node.lastPing; }
      console.log('[FENIX] Fragmento ' + node.idx + ' (copia v' + ep + ') entregado a ' + nx);
      await self._saveState();
    } catch (e) {
      console.warn('[FENIX] Entrega a ' + nx + ' fallida: ' + (e && e.message));
    } finally { self.inflight.delete(nx); }
  }

  // Fase 3: lista de guardianes (con su clave) y de mis contactos, firmada con mi identidad; una por versión de la copia
  async _ros() {
    var s = this.state;
    if (s.ros && s.ros.ep === s.ep) return s.ros.r;
    try {
      var cs = this._contacts(), key = {};
      cs.forEach(function(c) { key[_nid(c.nexoId || c.deviceUUID)] = c.publicKey; });
      var r = { nx: this.me(), ts: Date.now(),
        g: Object.keys(s.nodes).filter(function(g) { return !s.nodes[g].lost && key[g]; }).slice(0, 20).map(function(g) { return [g, key[g]]; }),
        cs: Object.keys(key).filter(_isNx).sort().slice(0, 300) };
      var sig = await e2eSign(_utf8(fxRosBody(r)));
      if (!sig) return null;
      r.sig = _b64(sig);
      s.ros = { ep: s.ep, r: r };
      return r;
    } catch (e) { return null; }
  }

  _ping(nx, dev, node) {
    var nonce = _nPrueba(dev);
    var hs = this._segsPrueba(nx), sg = hs.map(function(g) { return g.id; }); if (fxDirect(dev)) node.lastPingBt = Date.now();
    this.pings.set(nonce, { nx: nx, idx: node.idx, at: node.lastPing = Date.now(), sgs: _pares(hs) });
    var pkt = { type: 'fp', n: nonce };
    if (sg.length) pkt.sgs = sg; // fase 2: prueba también de estos segmentos (sgs: «sg» es ahora la firma)
    this._ctlSigned(dev, nx, pkt);
  }

  // ---------- paquetes de control ('fp', 'fo', 'fq', 'fd'). true si era de Fénix ----------
  // info (fase 3): { sealed } si llegó en un sobre de Jump (no es Bluetooth directo aunque el enlace lo sea)
  handle(p, deviceId, info) {
    var self = this;
    if (p && /^f[svcywt]$/.test(p.type || '') && self.ent) return self.ent.handle(p, deviceId); // 3148; fase 2 (07-12): 'fc' 'fy' 'fw'
    if (p && (p.type === 'fa' || p.type === 'fn') && self.aviso) return self.aviso.handle(p, deviceId, info); // fase 3 punto 5
    if (!p || !/^(f[poqdekrz]|fq[crnp])$/.test(p.type || '')) return false; // S7a: fqc/fqr/fqn = el código de la petición (fenix_rec.js)
    var from = _nid(p.from);
    if (!_isNx(from)) return true;
    self.init().then(function() {
      if (p.type === 'fp' || p.type === 'fd') return self._ctlOk(p, from).then(function(ok) {
        if (!ok) { console.warn('[FENIX] «' + p.type + '» de ' + from + ' sin su firma: ignorado'); return; }
        return p.type === 'fp' ? self._onPing(p, from, deviceId) : self._onDelete(from, p);
      });
      if (p.type === 'fo') return self._onPong(p, from, fxDirect(deviceId));
      if (p.type === 'fe') return self._onOprfEval(p, from, deviceId, info); // seguridad 07-12: PIN con el guardián (fenix_oprf.js)
      if (p.type === 'fr') return self._onOprfResp(p, deviceId);
      if (p.type === 'fk') return self._onOprfProof(p, deviceId);
      if (p.type === 'fz') return self._onPinAtt(p, deviceId);
      if (p.type === 'fq' && p.m) return self._onSegsRequest(from, deviceId);
      if (p.type === 'fq') return self._onRecoveryRequest(p, from, deviceId, info);
      if (p.type === 'fqc') return self._onRecoveryCommit(p, from, deviceId, info);
      if (p.type === 'fqr') return self._onRecoveryCommitReply(p, from, deviceId, info);
      if (p.type === 'fqn') return self._onRecoveryNonce(p, from, info);
      if (p.type === 'fqp') return self._onPregunta(p, from, deviceId, info);
    }).catch(function(e) { console.warn('[FENIX] ' + (e && e.message)); });
    return true;
  }

  async _onPing(p, from, deviceId) {
    var rec = this.store.owners[from];
    var out = { type: 'fo', n: String(p.n || '') };
    if (!rec) out.miss = 1;
    else {
      rec.lastPing = Date.now();
      out.pr = await _sha(String(p.n || '') + '|' + rec.share + '|' + rec.bh);
      out.ep = rec.ep;
      // Seguridad 07-12: qué llave del PIN tengo para esa cuenta (si borré datos, el dueño la da de alta otra vez) y, si el dueño está
      // conmigo EN PERSONA (pingeo firmado por Bluetooth directo), los intentos de PIN de su cuenta vuelven a cero (también el bloqueo)
      // (14-12: solo una llave con límite de usos en el chip; fenix_oprf.js _opPing)
      var enP = fxDirect(deviceId) && !/^red:/.test(p.n || ''); if (rec.pg || rec.fm) out.oqp = await this._pgPing(from, enP);
      if (this.oprfNivel() >= 2) out.oq = await this._opPing(from, enP); // (red: hecha para la red y repetida por Bluetooth: no vale como en persona; por la red solo dice qué llave tiene)
    }
    // Fase 2: prueba de los segmentos que el dueño cree que guardo (y cuáles me faltan)
    if (Array.isArray(p.sgs) && p.sgs.length) {
      var mine = this.store.segs[from] || {}, have = [], miss = [];
      p.sgs.slice(0, 500).forEach(function(id) { if (mine[id]) have.push(mine[id].bh); else miss.push(String(id)); });
      out.sp = await _sha(String(p.n || '') + '|' + have.join('|'));
      if (miss.length) out.sm = miss;
    }
    this._ctl(deviceId, out);
    this._saveStore();
  }

  async _onPong(p, from, directo) {
    var s = this.state, ping = this.pings.get(p.n);
    if (!s || !ping || ping.nx !== from) return;
    this.pings.delete(p.n);
    await this._onSegProof(p, from, ping);
    if (ping.segOnly) return;
    await this._opPong(p, from, directo && !/^red:/.test(p.n));
    var node = s.nodes[from]; if (!node) return;
    // 07-12 (A3): el guardián tiene una copia MÁS NUEVA que la mía (mi estado volvió atrás: su copia de respaldo, o rehecho desde cero):
    // rechazaría para siempre lo que le mando. Salto por encima de su versión y se rehace la copia para todos
    var gep = Number(p.ep) || 0;
    var expect = await _sha(p.n + '|' + s.shares[node.idx - 1] + '|' + s.bh); // S-15c: o la MISMA versión con otro contenido (el estado rehecho llegó justo a su número): lo ignoraba para siempre
    if ((gep > 0 && gep === s.ep && !p.miss && typeof p.pr === 'string' && p.pr !== expect) || (gep > (s.ep || 0) && gep < (s.ep || 0) + 1000000)) {
      console.warn('[FENIX] ' + from + ' tiene la copia v' + gep + ' y yo voy por la v' + s.ep + ': salto a una versión nueva');
      s.ep = gep; s.blob = null; s.accHash = null; node.ep = -1;
      await this._saveState();
      return;
    }
    if (!p.miss && p.pr === expect) {
      await this._pgPong(p, from, directo && !/^red:/.test(p.n));
      node.lastProof = Date.now();
      console.log('[FENIX] Pingeo: ' + from + ' conserva el fragmento ' + node.idx);
    } else {
      if (p.miss) await this._pgMiss(from); node.ep = -1; // no lo tiene (o es de otra versión): se le vuelve a entregar
      console.warn('[FENIX] Pingeo: ' + from + ' no tiene el fragmento ' + node.idx + ': se reenvía');
    }
    await this._saveState();
  }

  async _onDelete(from, p) {
    // (solo el fragmento de la cuenta: los segmentos de mensajes se quedan; el dueño los reparte aparte)
    var mh = /^hasta:(\d{1,12})$/.exec(String((p && p.n) || '')), rec = this.store.owners[from], hasta = mh ? Number(mh[1]) : 0;
    if (!rec) return;
    // Seguridad 07-12 (C): `hasta` = borra lo de la época ≤ hasta; si ya tengo una más nueva, esa se queda (lo viejo ya no está)
    if (hasta > 0 && rec.ep > hasta) { console.log('[FENIX] ' + from + ' rotó de época: ya tengo la v' + rec.ep + ', nada viejo que borrar'); return; }
    if (this._opBorrar) { await this._opBorrar(from); await this._pgBorrar(from); } // y la llave del PIN de esa cuenta (Keystore): sin ella lo viejo no sirve con PIN
    if (this.roto.store === 'fallo') (this._delPend = this._delPend || {})[from] = this.store.owners[from].ep || 0; // al poder leer, también del disco
    delete this.store.owners[from];
    console.log('[FENIX] ' + from + ' me pidió borrar su fragmento');
    await this._saveStore();
  }

  // ---------- archivos de Fénix (ya descifrados por ble_ack) ----------
  onFile(fileId, b64, meta, fromId, auth) {
    var self = this;
    var from = _nid(fromId);
    return self.init().then(function() { // (F-82: termina con lo recibido ya guardado)
      var p = _b64Json(b64);
      if (p && (p.k === 'put' || p.k === 'seg')) { var no = self._guardaOk(from, auth, p); if (no) { console.warn('[FENIX] ' + (p.k === 'put' ? 'Fragmento' : 'Segmento') + ' de ' + from + ' descartado sin guardar (' + no + ')'); return; } }
      // El tipo va dentro del contenido cifrado (la cabecera del flujo solo lleva campos conocidos)
      if (p && p.k === 'put') return self._onPut(p, from);
      // S2: el trozo por Bluetooth llega como { c1: sobre C1 } (antes en el protocolo 1, forjable); uno sin sobre se descarta
      if (p && typeof p.c1 === 'string') return self._openRec(p.c1, from).then(function(r) { return r && r.obj && r.obj.k === 'rec' && self._onRecoveryPiece(r.obj, from, { s: r.s }); });
      if (p && p.k === 'rec') { console.warn('[FENIX] Trozo de ' + from + ' sin sobre C1: descartado'); return; }
      if (p && p.k === 'seg') return self._onSeg(p, from, fileId);
      if (p && p.k === 'segs') return self._onSegsBack(p, from);
    }).catch(function(e) { console.warn('[FENIX] Archivo no válido: ' + (e && e.message)); });
  }

  async _onPut(p, from) {
    var cur = this.store.owners[from];
    // Solo el propio dueño entrega lo suyo; trozo de 32 bytes; copia de tamaño razonable
    if (!p || _nid(p.o) !== from || !/^[0-9a-f]{64}$/.test(p.share || '') || typeof p.blob !== 'string' || p.blob.length > this.cfg.maxBlob || !(p.ep > 0)) {
      console.warn('[FENIX] Fragmento de ' + from + ' rechazado (no válido)');
      return;
    }
    if (cur && cur.ep > p.ep) return;
    // P1 S1 e2 / S-1 (validador 20-12 08:25 (3)): sin bajada en NINGUNA época: pz.i nunca menor que el guardado y argon2id nunca a pbkdf2
    // (el put entero se rechaza: lo guardado sigue sirviendo). Con la MISMA época, lo ya guardado no cambia; solo se rellena lo que faltaba.
    if (cur && cur.pz && (!p.pz || Number(p.pz.i) < cur.pz.i || ((cur.pz.kdf === 'argon2id' || fxPinA2(cur.pz.i)) && (p.pz.kdf !== 'argon2id' || !fxPinA2(p.pz.i))))) {
      console.warn('[FENIX] Fragmento de ' + from + ' rechazado (bajaría la protección del PIN)'); return;
    }
    if (cur && cur.ep === p.ep) return fxPutMismaEp(this, cur, p, from);
    if (cur && cur.ep < p.ep) console.log('[FENIX] ' + from + ': época nueva (v' + p.ep + '): borro lo de la v' + cur.ep); // (y su copia, al guardar)
    if (!cur && Object.keys(this.store.owners).length >= this.cfg.maxOwners) { console.warn('[FENIX] Límite de contactos guardados'); return; }
    this.store.owners[from] = { idx: p.idx, share: p.share, blob: p.blob, bh: p.bh, ep: p.ep, n: p.n, t: p.t,
      // S18 r1 (validador 16-12 06:45): el nombre lo fija el PRIMER depósito; ninguno posterior (época nueva, o pk nueva tras recuperar) lo cambia
      name: cur ? (cur.name || '') : String(p.name || '').substring(0, 40), ts: Date.now(), lastPing: Date.now(), rv: p.rv === 'net' ? 'net' : 'bt' }; // 3137
    fxPutExtras(this.store.owners[from], p); var kwG = kwGuardar(cur, p); if (kwG) this.store.owners[from].kw = kwG; // S #6: su parte de W, nunca a una época menor
    console.log('[FENIX] Guardo el fragmento ' + p.idx + ' de ' + from + ' (copia v' + p.ep + '; no puedo leerlo)');
    await this._saveStore();
  }

  // ---------- fase 2: mensajes (dueño) ----------
  _segsOf(nx) { return ((this.msgs && this.msgs.segs) || []).filter(function(g) { return g.holders && g.holders[nx]; }); }

  // Lo de un mensaje que se respalda: texto y datos del chat; de un adjunto solo tipo y nombre (no el contenido)
  _slim(m) {
    var o = { msgId: m.msgId, content: m.content || m.text || '', timestamp: m.timestamp || 0, seq: m.seq || 0, _own: !!m._own,
      senderNexoId: m.senderNexoId || '', senderName: m.senderName || '', status: m.status || '', type: m.type || 'text' };
    if (m.attachmentType) {
      o.attachmentType = m.attachmentType;
      var meta = m.attachmentMeta || {};
      o.attachmentMeta = { name: meta.name || '', mime: meta.mime || '', size: meta.size || 0 };
    }
    // 3195: también editTs (la hora de la última edición: gana la más nueva)
    ['replyTo', 'replyText', 'forwarded', 'deleted', 'edited', 'editTs', 'hist', 'histBy', 'histOk'].forEach(function(k) { if (m[k] != null && typeof m[k] !== 'object') o[k] = m[k]; });
    return o;
  }

  async _msgTick(el) {
    var cfg = this.cfg, now = Date.now(), self = this;
    if (!this.msgs) this.msgs = { v: 1, lastTs: 0, recent: [], segs: [], lastSegAt: now };
    var M = this.msgs, changed = false;
    // 1. Mensajes nuevos desde el último segmento (margen de 10 min para los que llegan con hora anterior)
    if (now - (M.checkedAt || 0) >= cfg.rebuildMs && typeof window.vaultLoadMessages === 'function') {
      M.checkedAt = now;
      var since = Math.max(0, (M.lastTs || 0) - 600000), recent = {};
      (M.recent || []).forEach(function(id) { recent[id] = true; });
      var fresh = [], medFresh = [];
      var contacts = this._contacts().concat({ nexoId: this.me() }); // D-2: y mis notas
      for (var i = 0; i < contacts.length; i++) {
        var cnx = _nid(contacts[i].nexoId || contacts[i].deviceUUID);
        if (!_isNx(cnx)) continue;
        var list = await window.vaultLoadMessages(cnx);
        list.forEach(function(m) {
          var ts = m.timestamp || 0;
          // Fase 3: el contenido (foto, voz, previa de vídeo, archivo pequeño) va aparte de los textos: cada uno una vez
          // (medDone), de los últimos 30 días; si aún no está en disco, se mira en la próxima vuelta
          if (m.msgId && MED_TYPES[m.attachmentType] && !(m.attachmentMeta && m.attachmentMeta.big) && (m.attachmentRef || m.attachmentPayload) &&
            !(M.medDone && M.medDone[m.msgId]) && (ts > now - 30 * DAY || (M.rehMed && M.rehMed[m.msgId]))) medFresh.push({ c: cnx, m: m });
          if (!m.msgId || ts <= since || recent[m.msgId] || (!m.content && !m.text && !m.attachmentType)) return;
          fresh.push({ c: cnx, m: self._slim(m) });
        });
      }
      if (fresh.length && (fresh.length >= cfg.segMin || now - (M.lastSegAt || 0) > cfg.segMaxMs)) {
        fresh.sort(function(a, b) { return a.m.timestamp - b.m.timestamp; });
        while (fresh.length) {
          var part = [], size = 2;
          while (fresh.length && (size + JSON.stringify(fresh[0]).length < cfg.segBytes || !part.length)) { var f = fresh.shift(); size += JSON.stringify(f).length + 1; part.push(f); }
          await this._newSeg(part);
        }
        changed = true;
      }
      for (var mi = 0; mi < medFresh.length; mi++) {
        if (await this._newMed(medFresh[mi].c, medFresh[mi].m)) changed = true;
      }
    }
    // 2. Quién guarda cada segmento: segCopies contactos distintos con Fénix 2, que no se hayan perdido
    var el2 = el.filter(function(c) { return (c.fx || 0) >= 2; }).map(function(c) { return _nid(c.nexoId || c.deviceUUID); });
    var el3 = el.filter(function(c) { return (c.fx || 0) >= 3; }).map(function(c) { return _nid(c.nexoId || c.deviceUUID); });
    var load = {};
    el2.forEach(function(nx) { load[nx] = self._segsOf(nx).length; });
    M.segs.forEach(function(g) {
      var pool = g.med ? el3 : el2;
      Object.keys(g.holders).forEach(function(nx) {
        var h = g.holders[nx], last = Math.max(h.proofAt || 0, h.at || 0);
        if (pool.indexOf(nx) < 0 || now - last > cfg.lostMs) { delete g.holders[nx]; changed = true; console.warn('[FENIX] Segmento ' + g.id + ': ' + nx + ' perdido, pasa a otro contacto'); }
      });
      while (Object.keys(g.holders).length < cfg.segCopies) {
        var cand = pool.filter(function(nx) { return !g.holders[nx] && (!g.med || self._medCabe(nx, g)); }).sort(function(a, b) { return (load[a] || 0) - (load[b] || 0); })[0];
        if (!cand) break;
        g.holders[cand] = { at: now, ok: false };
        load[cand]++; changed = true;
      }
    });
    if (this._medSobran(el3) || changed) await this._saveMsgs();
    // 3. Entregas y pingeo de los que solo guardan segmentos (los del fragmento de la cuenta ya tienen pingeo)
    var nodes = (this.state && this.state.nodes) || {};
    for (var j = 0; j < el2.length; j++) {
      var nx = el2[j], dev = this._devArchivo(nx);
      if (!dev || !this._esPar(nx, dev) || (this.levels.get(nx) || 1) < 2) continue;
      // Lentitud en Bluetooth (#dueño 07-11): NO le mando segmentos de respaldo a un custodio con el enlace atascado (ni uno
      // que falló hace poco, ni un Bluetooth muerto sin internet) — un envío Fénix atascado muele la radio minutos y retrasa
      // tus chats. Lo salto esta vuelta; la redundancia (segCopies en otros custodios) cubre el respaldo.
      // 3448: el enfriamiento es del CAMINO que falló: si ahora sale por otro (Wi-Fi local, internet), no aplica
      if (_fenixSkipHolder(now, self._segFrio(nx, dev), dev, !!(self.ble._bleCongested && self.ble._bleCongested(dev)))) continue;
      // Fase 3: un medio grande solo por el mismo Wi-Fi: si ahora no hay, primero lo demás
      var lanOk = !!(this.ble.lan && this.ble.lan.canReach(nx));
      var pend = this._segsOf(nx).filter(function(g) { return !g.holders[nx].ok && (!g.med || (g.size || 0) <= cfg.medBleMax || lanOk) && (!g.med || (self.levels.get(nx) || 1) >= 3); });
      if (pend.length) { await this._putSeg(nx, pend[0].med && (pend[0].size || 0) > cfg.medBleMax ? 'lan:' + nx : dev, pend[0]); continue; }
      var hs = this._segsOf(nx);
      if (hs.length && !nodes[nx] && now - Math.max.apply(null, hs.map(function(g) { return g.holders[nx].pingAt || 0; })) > cfg.pingMs) {
        hs.forEach(function(g) { g.holders[nx].pingAt = now; });
        var nonce = _nPrueba(dev); hs = this._segsPrueba(nx);
        this.pings.set(nonce, { nx: nx, idx: 0, at: now, segOnly: true, sgs: _pares(hs) });
        this._ctlSigned(dev, nx, { type: 'fp', n: nonce, sgs: hs.map(function(g) { return g.id; }) });
      }
    }
  }

  async _newSeg(part, ts) { // ts (S-15c): la hora de lo que lleva, si es de antes (_segRehacer)
    var M = this.msgs, now = Date.now();
    var id = 's' + now.toString(36) + _hex(_rand(3));
    var plain = { v: 1, o: this.me(), id: id, ts: now, items: part };
    var key = await _subtle().importKey('raw', _unhex(this.state.k), 'AES-GCM', false, ['encrypt']);
    var iv = _rand(12);
    var ct = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: _aad(this.me(), 'seg:' + id) }, key, _utf8(JSON.stringify(plain))));
    var blob = new Uint8Array(12 + ct.length); blob.set(iv); blob.set(ct, 12);
    var b64 = _b64(blob);
    M.segs.push({ id: id, ts: ts || now, n: part.length, blob: b64, bh: await _sha(b64), holders: {} }); if (ts) M.segs.sort(function(a, b) { return a.ts - b.ts; });
    var maxTs = Math.max.apply(null, part.map(function(x) { return x.m.timestamp || 0; }));
    M.lastTs = Math.max(M.lastTs || 0, maxTs);
    M.recent = part.filter(function(x) { return (x.m.timestamp || 0) > M.lastTs - 600000; }).map(function(x) { return x.m.msgId; }).concat(M.recent || []).slice(0, 500);
    M.lastSegAt = now;
    // Límite: los más antiguos salen (los nodos también tienen el suyo)
    // (solo los de texto: los medios tienen su propio límite, medMax)
    var texts = M.segs.filter(function(g) { return !g.med; });
    var total = texts.reduce(function(a, g) { return a + g.blob.length; }, 0);
    while (total > this.cfg.msgsMax && texts.length > 1) { var old = texts.shift(); total -= old.blob.length; M.segs.splice(M.segs.indexOf(old), 1); }
    console.log('[FENIX] Segmento de mensajes ' + id + ': ' + part.length + ' mensaje(s), ' + Math.round(blob.length / 1024) + ' KB');
  }

  // Fase 3: el contenido de un mensaje (cifrado con K) como segmento de medio, en un archivo propio
  async _newMed(c, m) {
    var M = this.msgs, cfg = this.cfg, now = Date.now();
    M.medDone = M.medDone || {};
    if (M.medDone[m.msgId]) return false;
    var payload = m.attachmentPayload || (m.attachmentRef ? await vaultLoadFile(m.attachmentRef) : null);
    if (!payload || typeof payload !== 'string' || payload.length <= 4) return false; // aún no está (o es un archivo grande)
    M.medDone[m.msgId] = now; if (M.rehMed) delete M.rehMed[m.msgId];
    var ids = Object.keys(M.medDone);
    if (ids.length > 6000) ids.sort(function(a, b) { return M.medDone[a] - M.medDone[b]; }).slice(0, ids.length - 5000).forEach(function(k) { delete M.medDone[k]; });
    if (payload.length > cfg.medItemMax) { console.log('[FENIX] ' + m.msgId + ': demasiado grande para respaldarlo (' + Math.round(payload.length / 1024) + ' KB)'); return true; }
    var meta = m.attachmentMeta || {}, keep = {};
    ['name', 'mime', 'size', 'type', 'format', 'width', 'height', 'duration', 'pages', 'thumb'].forEach(function(k) { if (meta[k] != null && (k !== 'thumb' || String(meta[k]).length < 60000)) keep[k] = meta[k]; });
    var id = 'd' + now.toString(36) + _hex(_rand(3));
    var plain = { v: 1, kind: 'med', o: this.me(), id: id, c: c, msgId: m.msgId, type: m.attachmentType, meta: keep, payload: payload };
    var key = await _subtle().importKey('raw', _unhex(this.state.k), 'AES-GCM', false, ['encrypt']);
    var iv = _rand(12);
    var ct = new Uint8Array(await _subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: _aad(this.me(), 'seg:' + id) }, key, _utf8(JSON.stringify(plain))));
    var blob = new Uint8Array(12 + ct.length); blob.set(iv); blob.set(ct, 12);
    var b64 = _b64(blob);
    await _save(_medFile(id), b64);
    M.segs.push({ id: id, ts: now, n: 1, med: 1, ref: _medFile(id), size: b64.length, bh: await _sha(b64), holders: {} });
    // Límite: fuera los medios más antiguos
    var meds = M.segs.filter(function(g) { return g.med; }), total = meds.reduce(function(a, g) { return a + (g.size || 0); }, 0);
    while (total > cfg.medMax && meds.length > 1) { var old = meds.shift(); total -= old.size || 0; M.segs.splice(M.segs.indexOf(old), 1); _del(old.ref); }
    console.log('[FENIX] Medio ' + id + ' (' + m.attachmentType + '): ' + Math.round(b64.length / 1024) + ' KB');
    return true;
  }

  async _putSeg(nx, dev, g) {
    var self = this;
    if (self.inflight.has(nx) || !self.ble.ackSystem) return;
    if (_fenixFgPaused(self.ble && self.ble._foreground) || _fxLlamada(self.ble)) return; // regla del dueño: app en primer plano → el respaldo espera (el usuario primero)
    var blob = g.med ? await _load(g.ref) : g.blob;
    if (_fenixFgPaused(self.ble && self.ble._foreground) || _fxLlamada(self.ble)) return; // #dueño 09-11 (diagnóstico S24 12:15): la lectura del disco se cruzó con la vuelta al frente y un segmento salió 90 ms después de «App de vuelta en primer plano»
    if (!blob) { console.warn('[FENIX] ' + g.id + ': ya no está en este teléfono'); return; }
    self.inflight.add(nx);
    var payload = { v: 1, k: 'seg', o: self.me(), id: g.id, ts: g.ts, blob: blob, bh: g.bh };
    if (g.med) payload.med = 1;
    try {
      await self.ble.ackSystem.sendFile(dev, await self._idEnvio(nx, g), _jsonB64(payload), { type: 'fenix', fx: 'put' });
      if (g.holders[nx]) { delete g.holders[nx].fid; g.holders[nx].proofAt = Date.now(); if (g.bh === payload.bh) g.holders[nx].ok = true; } // (S-15c: re-cifrado a mitad del envío: le falta el nuevo)
      if (self._cede) delete self._cede[nx]; if (self._segCold[nx]) delete self._segCold[nx]; // funcionó: el custodio ya no está atascado
      console.log('[FENIX] Segmento ' + g.id + ' entregado a ' + nx);
      await self._saveMsgs();
    } catch (e) { if (e && e.cede === 'frente') { console.log('[FENIX] ' + g.id + ' a ' + nx + ': cede a la persona; sigue al dejar la app'); var cd = self._cede || (self._cede = {}), x = cd[nx], ya = Date.now(); cd[nx] = x && ya - x.at < 600000 ? { n: x.n + 1, at: ya } : { n: 1, at: ya }; if (cd[nx].n < 3) return; delete cd[nx]; } // F-170: el contacto no falló (el finally suelta inflight); al tercero seguido, descansa: repetía el mismo envío en cada vuelta a la app
      // Lentitud en Bluetooth (#dueño 07-11): falló (enlace atascado) → no reintentar a este custodio por segColdMs (la
      // redundancia cubre el respaldo; no se martilla la radio ni se retrasan los chats).
      self._segCold[nx] = Date.now() + self.cfg.segColdMs; (self._segColdCarril || (self._segColdCarril = {}))[nx] = _claseCarril(dev); // 3448: qué clase de carril falló
      console.warn('[FENIX] Entrega del segmento a ' + nx + ' fallida: ' + (e && e.message) + ' (lo salto ' + Math.round(self.cfg.segColdMs / 1000) + ' s)');
    } finally { self.inflight.delete(nx); }
  }

  // Respuesta del pingeo con prueba de segmentos
  async _onSegProof(p, from, ping) {
    if (!ping || ping.nx !== from) return;
    var pares = ping.sgs || _pares(this._segsOf(from)), de = {}; if (!pares.length) return; // (S-15c: lo que se preguntó y como estaba entonces: si algo cambió mientras, los demás siguen probados)
    var miss = Array.isArray(p.sm) ? p.sm.map(String) : [];
    var have = pares.filter(function(x) { return miss.indexOf(x.id) < 0; }); pares.forEach(function(x) { de[x.id] = x.bh; });
    var ok = typeof p.sp === 'string' && p.sp === await _sha(p.n + '|' + have.map(function(x) { return x.bh; }).join('|'));
    var now = Date.now(), hs = this._segsOf(from).filter(function(g) { return de[g.id] === g.bh; });
    hs.forEach(function(g) {
      var h = g.holders[from]; if (!h) return;
      if (ok && miss.indexOf(g.id) < 0) { h.proofAt = now; h.ok = true; } // (probó que tiene el de ahora)
      else h.ok = false; // le falta (o no lo prueba): se le vuelve a entregar
    });
    if (typeof p.sp === 'string') console.log('[FENIX] Pingeo: ' + from + ' conserva ' + (ok ? have.length : 0) + ' de ' + pares.length + ' segmentos de mensajes');
    await this._saveMsgs();
  }

  // ---------- fase 2: mensajes (nodo) ----------
  async _onSeg(p, from, fid) { // fid (F-82): con qué envío llegó (tieneEnvio)
    var med = p && p.med === 1;
    var okId = med ? /^d[0-9a-z]{6,20}$/ : /^s[0-9a-z]{6,20}$/;
    var maxLen = med ? Math.ceil(this.cfg.medItemMax * 1.5) + 4096 : this.cfg.segBytes * 3;
    if (!p || _nid(p.o) !== from || !okId.test(String(p.id || '')) || typeof p.blob !== 'string' || p.blob.length > maxLen) {
      console.warn('[FENIX] Segmento de ' + from + ' rechazado (no válido)');
      return;
    }
    var segs = this.store.segs;
    if (!segs[from] && Object.keys(segs).length >= this.cfg.maxOwners) { console.warn('[FENIX] Límite de contactos guardados'); return; }
    var mine = segs[from] = segs[from] || {};
    if (med) {
      // Fase 3: el medio en un archivo propio; en el JSON solo su huella
      var ref = _nodeMedFile(from, p.id);
      await _save(ref, p.blob);
      mine[p.id] = { ref: ref, size: p.blob.length, bh: await _sha(p.blob), ts: Number(p.ts) || Date.now() };
    } else mine[p.id] = { blob: p.blob, bh: await _sha(p.blob), ts: Number(p.ts) || Date.now() };
    if (fid) mine[p.id].f = String(fid); // Límite por contacto (textos y medios por separado): fuera los más antiguos
    var ids = Object.keys(mine).filter(function(id) { return !!mine[id].ref === med; }).sort(function(a, b) { return mine[a].ts - mine[b].ts; });
    var sz = function(id) { return med ? (mine[id].size || 0) : mine[id].blob.length; };
    var total = ids.reduce(function(a, id) { return a + sz(id); }, 0), cap = med ? this.cfg.nodeMedCap : this.cfg.nodeSegCap;
    while (total > cap && ids.length > 1) { var old = ids.shift(); total -= sz(old); if (mine[old].ref) _del(mine[old].ref); delete mine[old]; }
    console.log('[FENIX] Guardo el ' + (med ? 'medio ' : 'segmento ') + p.id + ' de ' + from + ' (' + (med ? Math.round(p.blob.length / 1024) + ' KB, ' : '') + 'cifrado; no puedo leerlo)');
    await this._saveStore();
  }

  // El dueño (con la cuenta recuperada en otro teléfono) pide sus segmentos: se le envían cifrados para él
  async _onSegsRequest(from, deviceId) {
    var mine = this.store.segs[from];
    if (!mine || !this.ble.ackSystem) return;
    var ids = Object.keys(mine).sort(function(a, b) { return mine[a].ts - mine[b].ts; });
    if (!ids.length) return;
    // En lotes de ~300 KB (cada lote, un archivo cifrado para el dueño)
    var batches = [], cur = [], size = 0, sent = 0;
    for (var k = 0; k < ids.length; k++) {
      var g = mine[ids[k]], blob = g.ref ? await _load(g.ref) : g.blob;
      if (!blob) continue;
      if (cur.length && size + blob.length > 300000) { batches.push(cur); cur = []; size = 0; }
      cur.push({ id: ids[k], blob: blob, ts: g.ts }); size += blob.length;
    }
    if (cur.length) batches.push(cur);
    for (var i = 0; i < batches.length; i++) {
      try {
        await this.ble.ackSystem.sendFile(deviceId, 'fxm_' + Date.now() + '_' + _hex(_rand(2)), _jsonB64({ v: 1, k: 'segs', o: from, list: batches[i] }), { type: 'fenix', fx: 'rec' });
        sent += batches[i].length;
      } catch (e) { console.warn('[FENIX] Envío de segmentos a ' + from + ' fallido: ' + (e && e.message)); return; }
    }
    console.log('[FENIX] ' + from + ' recuperó su cuenta: le devuelvo ' + sent + ' segmento(s) de mensajes');
  }

  // ---------- fase 2: el dueño recibe sus segmentos tras recuperar ----------
  async _onSegsBack(p, from) {
    if (!this.state || !this.state.k || _nid(p.o) !== this.me() || !Array.isArray(p.list)) return;
    var keys = await this._segKeys();
    if (!this.msgs) this.msgs = { v: 1, lastTs: 0, recent: [], segs: [], lastSegAt: Date.now() };
    var M = this.msgs, byChat = {}, nSegs = 0, meds = [];
    for (var i = 0; i < p.list.length; i++) {
      var it = p.list[i];
      if (!it || typeof it.blob !== 'string' || !/^[sd][0-9a-z]{6,20}$/.test(String(it.id || ''))) continue;
      var plain = null;
      try {
        plain = await this._segOpen(keys, it.blob, it.id);
      } catch (e) { console.warn('[FENIX] Segmento ' + it.id + ' de ' + from + ' no se descifra: descartado'); continue; }
      if (plain && plain.id === it.id && plain.kind === 'med' && it.id.charAt(0) === 'd') {
        // Fase 3: el contenido de un mensaje; vuelve a su mensaje cuando los textos ya estén
        meds.push(plain);
        var gm = M.segs.filter(function(s) { return s.id === it.id; })[0];
        if (!gm) { await _save(_medFile(it.id), it.blob); gm = { id: it.id, ts: Number(it.ts) || Date.now(), n: 1, med: 1, ref: _medFile(it.id), size: it.blob.length, bh: await _sha(it.blob), holders: {} }; M.segs.push(gm); }
        this._segVuelve(gm, from, await _sha(it.blob));
        (M.medDone = M.medDone || {})[plain.msgId] = gm.ts; // (la hora de su segmento: _segMuertos)
        continue;
      }
      if (!plain || plain.id !== it.id || !Array.isArray(plain.items)) continue;
      nSegs++;
      plain.items.forEach(function(x) { if (x && _isNx(_nid(x.c)) && x.m && x.m.msgId) (byChat[_nid(x.c)] = byChat[_nid(x.c)] || []).push(x.m); });
      // Se sigue cuidando: el que lo devolvió lo tiene
      var g = M.segs.filter(function(s) { return s.id === it.id; })[0];
      if (!g) { g = { id: it.id, ts: Number(it.ts) || Date.now(), n: plain.items.length, blob: it.blob, bh: await _sha(it.blob), holders: {} }; M.segs.push(g); }
      this._segVuelve(g, from, await _sha(it.blob));
      M.lastTs = Math.max(M.lastTs || 0, Math.max.apply(null, plain.items.map(function(x) { return (x.m && x.m.timestamp) || 0; })));
    }
    M.segs.sort(function(a, b) { return a.ts - b.ts; });
    var added = 0;
    var chats = Object.keys(byChat);
    for (var c = 0; c < chats.length; c++) {
      var cur = await window.vaultLoadMessages(chats[c]), have = {}, falta = function(m) { if (have[m.msgId]) return false; have[m.msgId] = true; return true; };
      cur.forEach(function(m) { have[m.msgId] = true; });
      var add = byChat[chats[c]].filter(falta);
      if (!add.length) continue;
      add.forEach(function(m) { m.messageId = m.msgId; m.text = m.content; m.fenix = 1; delete m.attVisto; }); // D-13: lo que vuelve, aquí no se ha visto
      await vaultUneMensajes(chats[c], function(ya) { // (con la lista de ahora, no la de antes: no se pierde lo apuntado entretanto)
        have = {}; ya.forEach(function(m) { have[m.msgId] = true; });
        return ya.concat(add.filter(falta)).sort(function(a, b) { return (a.timestamp || 0) - (b.timestamp || 0); });
      });
      added += add.length;
    }
    // Fase 3: cada contenido a su mensaje (si el mensaje aún no está, se guarda para cuando llegue)
    M.pendMed = (M.pendMed || []).concat(meds.map(function(x) { return { c: x.c, msgId: x.msgId, id: x.id }; }));
    var medsOk = await this._applyMeds();
    await this._saveMsgs();
    if (nSegs || meds.length) { this.state.segPend = true; await this._saveState(); } // S7b · P-18: pueden venir con la llave anterior
    console.log('[FENIX] ' + from + ' me devolvió ' + nSegs + ' segmento(s): ' + added + ' mensaje(s) recuperados' + (meds.length ? ', ' + meds.length + ' foto(s)/archivo(s)' : '') + (medsOk ? ' (' + medsOk + ' en su mensaje)' : ''));
    if (added || medsOk) try { window.dispatchEvent(new CustomEvent('nexo:fenix:messages', { detail: { added: added, media: medsOk, chats: chats.length } })); } catch (e) {}
  }

  // Fase 3 (06-12): la llave de ahora y las anteriores (al rehacer los pedazos cambia la llave; los segmentos ya repartidos no)
  async _segKeys() {
    var ks = [this.state.k].concat(this.state.oldKs || []).filter(function(k) { return /^[0-9a-f]{64}$/.test(k || ''); }), out = [];
    for (var i = 0; i < ks.length; i++) out.push(await _subtle().importKey('raw', _unhex(ks[i]), 'AES-GCM', false, ['decrypt']));
    return out;
  }
  async _segOpen(keys, blob, id) {
    var raw = _unb64(blob), last = null;
    for (var i = 0; i < keys.length; i++) {
      try { return JSON.parse(new TextDecoder().decode(new Uint8Array(await _subtle().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: _aad(this.me(), 'seg:' + id) }, keys[i], raw.subarray(12))))); } catch (e) { last = e; }
    }
    throw last || new Error('sin llave');
  }

  // Fase 3: pone el contenido recuperado en su mensaje (los que aún no tienen mensaje esperan)
  async _applyMeds() {
    var M = this.msgs, left = [], done = 0;
    if (!M || !M.pendMed || !M.pendMed.length) return 0;
    var keys = await this._segKeys();
    for (var i = 0; i < M.pendMed.length; i++) {
      var x = M.pendMed[i], g = M.segs.filter(function(s) { return s.id === x.id; })[0], blob = g && await _load(g.ref);
      if (!blob) { console.warn('[FENIX] Medio ' + x.id + ': no está guardado'); continue; }
      var plain = null;
      try {
        plain = await this._segOpen(keys, blob, x.id);
      } catch (e) { console.warn('[FENIX] Medio ' + x.id + ': no se descifra'); continue; }
      if (!plain || !plain.payload || !_isNx(_nid(plain.c))) continue;
      if (await vaultReplaceAttachment(plain.c, plain.msgId, plain.payload, plain.meta || {})) done++;
      else {
        console.log('[FENIX] Medio ' + x.id + ': su mensaje aún no ha vuelto (espera)');
        if (Date.now() - (x.at || (x.at = Date.now())) < 7 * DAY) left.push(x);
      }
    }
    M.pendMed = left;
    return done;
  }
}

Object.assign(Fenix.prototype, fenixCarrilMixin); // 3448 (fenix_carril.js)
// Recuperación, pregunta y firma (SEG-M2), PIN con el guardián, y leer y guardar sin perder la protección (A3): cada una en su archivo
Object.assign(Fenix.prototype, fenixRecMixin, fenixPreguntaMixin, fenixFirmaMixin, fenixGuardaMixin, fenixOprfMixin, fenixArchivoMixin);
Object.assign(Fenix.prototype, fenixPurgaMixin); // S7b: borrar un contacto purga su papel (P-22) y re-cifrado de segmentos (P-18)

export function createFenix(ble) { return new Fenix(ble); }
