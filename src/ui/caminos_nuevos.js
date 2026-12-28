/**
 * caminos_nuevos.js (B.2.10 del contrato de los caminos, docs/CONTRATO_CAMINOS_28-11.md; dueño 03-12: «todos los caminos, no algunos»;
 * 07-12) — Fotos, notas de voz, vídeos y archivos MEDIANOS (lo que la app tiene en memoria, ya cifrado de punta a punta) por tres caminos
 * nuevos con el contacto al lado:
 *   aw  Wi-Fi Aware (NAN): 100–250 Mbps y sin montar un grupo. Si LOS DOS lo tienen va antes que Wi-Fi Direct y que el Bluetooth.
 *   hs  punto de acceso local de la app (LocalOnlyHotspot): quien recibe levanta una red solo para Nexbeat y quien envía entra (Android le
 *       pide confirmarlo con su aviso). Reserva de Wi-Fi Direct donde falla: entra si llega CLARO antes que el Bluetooth.
 *   rf  Bluetooth clásico (RFCOMM): 2–3× BLE; lo tienen hasta los teléfonos viejos/baratos sin Wi-Fi Direct, Aware ni canal rápido.
 * DÓNDE va cada uno lo decide elegir() (src/core/ruta/elegir.js, reglas 1f); aquí solo se ve si SE PUEDE con ese contacto (los dos lo
 * anuncian en el kx, hay enlace Bluetooth directo, no está castigado por un fallo) y se ejecuta. El Bluetooth es el canal de control:
 *   A → B  'yq' { k, id, tr, size, meta, pk }    ¿recibes por este camino?
 *   B → A  'yk' { k, id }                    recibida, montando mi lado (quien ofrece deja de esperar a ciegas)
 *   B → A  'ya' { k, id, c }                 c = credenciales CIFRADAS para A (servicio y contraseña / red, contraseña y puerto / UUID) + token
 *   B → A  'yn' { k, id, why, code }         no puede (código estable CNP_*)
 *   A      monta su lado y manda; B lo entrega como un archivo terminado y el byte de «recibido» (✓✓ de A) sale cuando lo DESCIFRÓ (T-E1)
 *   A → B  'yx' { k, id }                    A no pudo: B desmonta ya
 * Si algo falla, el archivo sigue por el siguiente camino de elegir() (Wi-Fi Direct, canal rápido, trozos): nunca se queda sin mandar.
 */
import { _deQuien } from '../core/id_autor.js';
import { e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { e2eAnyEncrypted, e2eSealControl, e2eOpenControl, e2ePeerC1 } from '../vault/e2e_proto.js'; // S2: credenciales en C1
import { elegir } from '../core/ruta/elegir.js';
import { AwareEnlace } from './aware_enlace.js'; // F-38 (apagado)
import { conTurno, cruce, cede, alAcabar } from './turno_cruce.js'; // F-89

// min/max en letras del contenido cifrado (base64). Aware: lo mismo que Wi-Fi Direct (~75 KB de archivo: montar cuesta ~3 s); punto de
// acceso: algo más (montar ~8 s; elegir() lo pone delante del Bluetooth solo si llega claro antes); RFCOMM: lo del canal rápido, hasta el
// tope de un archivo por Bluetooth (más grande va como «archivo grande», de disco a disco). setupMs = el tope para montar y unirse.
export var CAMINOS = Object.freeze({
  aw: { k: 'aw', c: 'aware', nombre: 'Wi-Fi Aware', tag: '[AWARE]', via: 'aware', cam: 'AW', min: 100000, max: 30000000, offerMs: 20000, setupMs: 35000, bpms: 5000, wifi: true },
  hs: { k: 'hs', c: 'hs', nombre: 'punto de acceso', tag: '[PUNTO-ACCESO]', via: 'hotspot', cam: 'HS', min: 150000, max: 30000000, offerMs: 20000, setupMs: 60000, bpms: 2500, wifi: true },
  rf: { k: 'rf', c: 'rf', nombre: 'Bluetooth clásico', tag: '[RFCOMM]', via: 'rfcomm', cam: 'RF', min: 60000, max: 3100000, offerMs: 8000, setupMs: 15000, bpms: 100, wifi: false }
});
export var OFFER_ACK_MS = 8000;   // sin 'yk'/'ya'/'yn' en esto, la oferta se perdió o el otro duerme: el siguiente camino ya
export var ACK_WAIT_MS = 20000;   // quien recibe tiene el socket abierto esperando a descifrarlo (nativo: PayloadNet.ACK_WAIT_MS)
var BACKSTOP_BPMS = 2;            // respaldo del plazo del envío a 2 KB/s (lo parado lo corta el nativo)
var HOST_BACKSTOP_MS = 90000;
var RACHA_MS = 30 * 60000, CASTIGO_MAX_MS = 10 * 60000;

// Castigo tras un fallo con ese contacto (n = n.º en la racha): lo que no va a cambiar, largo; lo pasajero, nada o corto; el resto, creciente.
export function castigoMs(code, n) {
  n = n > 0 ? n : 1;
  var crece = function(base) { return Math.min(CASTIGO_MAX_MS, base * Math.pow(3, Math.max(0, n - 1))); };
  if (code === 'CN_NO_KEY') return 0;                                                                  // S16 c1: sin clave del par aún no es fallo del camino: al llegarla (kx o D1) el siguiente archivo reofrece
  if (code === 'CN_BUSY' || code === 'CN_CEDIDO' || code === 'AW_BUSY' || code === 'HS_BUSY' || code === 'RF_BUSY') return 0;     // aquí ocupado: no es un fallo del camino
  if (code === 'CNP_BUSY') return 30000;                                                                // el otro recibe otra cosa
  if (code === 'CN_NO_ANSWER') return n === 1 ? 0 : crece(60000) / 3;                                    // un acuse perdido no castiga
  if (/_UNAVAILABLE$|^CNP_UNSUPPORTED$|^HS_(INCOMPATIBLE|DISALLOWED|NO_CHANNEL)$/.test(code || '')) return 60 * 60000; // no va a cambiar pronto
  if (code === 'HS_JOIN') return 30 * 60000;          // no se aceptó el aviso de Android (o no se pudo entrar): no insistir en cada archivo
  if (code === 'RF_CONNECT') return n === 1 ? CASTIGO_MAX_MS : 60 * 60000; // sin la dirección clásica del otro no hay forma (se mide)
  if (/_OFF$|^CNP_OFF$/.test(code || '')) return 2 * 60000;                // Wi-Fi o Aware apagados: vuelve a mirar pronto
  if (/_PERM$|^CNP_(PERM|NOT_CONTACT|NO_KEY|SIZE)$/.test(code || '')) return CASTIGO_MAX_MS;
  return crece(60000);                                                        // 1, 3, 9, 10 min
}
function _err(msg, code) { var e = new Error(msg); e.code = code; return e; }
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _token() { var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _velAny(via) { try { var f = typeof window !== 'undefined' && window.NEXO_recentSpeed; return typeof f === 'function' ? f(via, 'out') : null; } catch (e) { return null; } }
function _vel(via, nx) { try { var f = typeof window !== 'undefined' && window.NEXO_recentSpeed; return typeof f === 'function' ? f(via, 'out', nx) : null; } catch (e) { return null; } }
// El código del «no» del otro (lo que dijo su nativo o sus comprobaciones) visto desde aquí
var PEER = { BUSY: 'CNP_BUSY', UNAVAILABLE: 'CNP_UNSUPPORTED', PERM: 'CNP_PERM', OFF: 'CNP_OFF', WIFI_OFF: 'CNP_OFF' };
function _peerCode(c) { var m = /^(?:AW|HS|RF|CN)_([A-Z_]+)$/.exec(String(c || '')); return (m && PEER[m[1]]) || 'CNP_OTHER'; }

export class CaminoNuevo {
  constructor(ble, cfg) {
    this.ble = ble; this.cfg = cfg;
    this.ok = false;             // este teléfono puede (lo dice el nativo: caminosStatus)
    this.peers = new Set();      // NEXO ID que lo anuncian en el kx
    this.turno = null;           // { dir, id }: una transferencia a la vez por camino
    this.out = new Map();        // id → { deviceId, onAck, onCreds, onNo }
    this.incoming = new Map();   // id → { meta, deviceId, from, ts, timer }
    this.failUntil = {}; this._racha = {}; this._libres = [];
    this.stats = { sent: 0, failed: 0, received: 0 };
  }
  supported() { return this.ok; }
  markPeer(nx, on) { nx = _nid(nx); if (!nx) return; if (on) this.peers.add(nx); else this.peers.delete(nx); }
  _nexoOf(deviceId) { return _nid(this.ble && this.ble._macToNexoId && this.ble._macToNexoId.get(_mac(deviceId))); }
  _sameLink(a, b) { if (_mac(a) && _mac(a) === _mac(b)) return true; var na = this._nexoOf(a); return !!na && na === this._nexoOf(b); }
  // Solo con enlace Bluetooth DIRECTO (nunca «lan:»/«net:»): estos caminos son para el que está al lado
  _notDirect(deviceId) { var d = String(deviceId || '').toLowerCase(); return /^(lan|net):/.test(d) || /^(lan|net)nx[0-9a-z]{8}$/.test(d); }
  _directReady(deviceId) {
    if (!deviceId || this._notDirect(deviceId)) return false;
    var st = this.ble && typeof this.ble._getDeviceState === 'function' ? this.ble._getDeviceState(deviceId) : null;
    return !!(st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'));
  }
  _cooling(nx) { return (this.failUntil[nx] || 0) > Date.now(); }
  // Aware y el punto de acceso necesitan el Wi-Fi encendido en los dos (lo saben Wi-Fi Direct y el kx: «wo» / «ws»)
  _wifiOff(nx) {
    if (!this.cfg.wifi) return false;
    var wd = this.ble && this.ble.wifiDirect;
    try { return !!wd && ((wd.status && wd.status.wifiOn === false) || (typeof wd._peerOff === 'function' && wd._peerOff(nx))); } catch (e) { return false; }
  }
  // ¿Este archivo, a este enlace Bluetooth, puede ir por aquí ahora? (si VA PRIMERO lo decide elegir())
  eligible(deviceId, chars) {
    if (this.fijo && this.fijo()) return false; // F-38: una llamada o un archivo van por el enlace Aware
    if (!this.ok || this.turno || this.incoming.size || !(chars >= this.cfg.min) || chars > this.cfg.max || !this._directReady(deviceId)) return false;
    var nx = this._nexoOf(deviceId);
    return !!nx && this.peers.has(nx) && !this._cooling(nx) && !this._wifiOff(nx);
  }
  _ctl(deviceId, obj) { obj.v = 1; obj.k = this.cfg.k; obj.from = _nid(this.ble.localNexoId); return this.ble._sendMessageNative(deviceId, JSON.stringify(obj), null); }
  _tomar(dir, id, nx) { var t = this.turno; if (t && !(t.dir === dir && t.id === id)) return false; if (!t && this.alTomar && !this.alTomar()) return false; this.turno = { dir: dir, id: id, nx: _nid(nx) }; if (dir === 'in' && this._alEntrar) this._alEntrar(); return true; }
  _soltar(dir, id) { var t = this.turno; if (!t || t.dir !== dir || t.id !== id) return; this.turno = null; if (!this.incoming.size) { var l = this._libres; this._libres = []; l.forEach(function(f) { f(); }); } }
  // F-89: true cuando no hay turno ni recepción; false si vence `ms`
  _onLibre(ms) {
    var self = this;
    if (!self.turno && !self.incoming.size) return Promise.resolve(true);
    return new Promise(function(res) {
      var f = function() { clearTimeout(t); res(true); }, t = setTimeout(function() { self._libres = self._libres.filter(function(x) { return x !== f; }); res(false); }, ms);
      self._libres.push(f);
    });
  }
  _cruce(deviceId, from, tr) { return cruce(this, deviceId, from, this.ble.localNexoId, tr); } // la oferta del otro se cruzó con la nuestra (turno_cruce.js)
  // F-140: Aware no salió: la tarjeta del chat solo si Wi-Fi Direct, que va detrás, tampoco puede (si puede, dirá él lo suyo)
  _tarjeta(nx, code, deviceId) {
    var wd = this.ble && this.ble.wifiDirect;
    if (!wd || !wd.tarjeta || (wd.supported() && wd.peers.has(nx) && !wd._cooling(nx) && wd._directReady(deviceId))) return;
    if (code === 'CN_NO_ANSWER') wd.tarjeta.noPudo(nx, 'mudo');
    else if (code === 'CNP_PERM') wd.tarjeta.noPudo(nx, 'permiso_otro');
    else if (/_PERM$/.test(code)) wd.tarjeta.noPudo(nx, 'permiso');
    else if (/_OFF$/.test(code) && this._wifiOff(nx)) wd.tarjeta.noPudo(nx, wd.status && wd.status.wifiOn === false ? 'yo' : 'otro');
  }
  perdona(nx) { delete this.failUntil[nx]; delete this._racha[nx]; }
  noteFail(nx, code) {
    nx = _nid(nx); if (!nx) return;
    var now = Date.now(), r0 = this._racha[nx], n = r0 && now - r0.at < RACHA_MS ? r0.n + 1 : 1;
    this._racha[nx] = { n: n, at: now };
    var ms = castigoMs(code, n);
    if (ms) this.failUntil[nx] = Math.max(this.failUntil[nx] || 0, now + ms);
    console.warn(this.cfg.tag + ' Con ' + nx + ' falló (' + code + (n > 1 ? ', n.º ' + n : '') + ')' + (ms ? ': sin ' + this.cfg.nombre + ' con él ' + (ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min') : ': sin castigo')); // i18n-ok: registro
  }

  // Envío: resuelve cuando el otro confirma que lo tiene (lo descifró); rechaza (con e.code) si hay que ir por el siguiente camino
  send(deviceId, fileId, data, meta) {
    var self = this;
    return conTurno(self, fileId, { deviceId: deviceId, cedido: 'CN_CEDIDO', ocupado: 'CN_BUSY', parOcupado: 'CNP_BUSY', bpms: self.cfg.bpms }, function(tr, callado) { return self._sendUna(deviceId, fileId, data, meta, tr, callado); });
  }
  _sendUna(deviceId, fileId, data, meta, tr, callado) {
    var self = this, cfg = self.cfg, peer = self._nexoOf(deviceId), t0 = Date.now(), offered = false;
    if (!(self.ble.ackSystem && self.ble.ackSystem._peerKey(deviceId, peer))) return Promise.reject(_err('sin clave guardada de ' + peer, 'CN_NO_KEY')); // i18n-ok // S16 c1: sin clave del par no se ofrece: siguiente camino al instante
    if (!self._tomar('out', fileId, peer)) return Promise.reject(_err(cfg.nombre + ' ocupado', 'CN_BUSY'));
    var turno = self.turno; turno.tr = !!tr;
    return new Promise(function(resolve, reject) {
      var st = { deviceId: deviceId, acked: false };
      var fail = function(e) { clearTimeout(offerTimer); clearTimeout(ackTimer); self.out.delete(fileId); reject(e); };
      var offerTimer = setTimeout(function() { fail(_err('sin respuesta', 'CN_NO_ANSWER')); }, cfg.offerMs);
      var ackTimer = setTimeout(function() { if (!st.acked) { console.warn(cfg.tag + ' ' + fileId + ': la oferta no tuvo acuse en ' + OFFER_ACK_MS / 1000 + ' s → siguiente camino'); fail(_err('sin respuesta', 'CN_NO_ANSWER')); } }, OFFER_ACK_MS); // i18n-ok: registro
      st.onNo = function(why, code) { offered = false; fail(_err('el otro no puede (' + (why || '?') + ')', /^CNP_[A-Z_]+$/.test(code || '') ? code : 'CNP_OTHER')); } // i18n-ok: código interno (CNP_*), no se muestra
      st.ceder = function(sinOferta) { fail(Object.assign(_err('cedo el turno', 'CN_CEDIDO'), { sinOferta: sinOferta })); }; // i18n-ok: registro
      st.onCreds = function(c) {
        clearTimeout(offerTimer); clearTimeout(ackTimer); turno.fija = true; st.ceder = null;   // `out` sigue con él hasta acabar: el reenvío de pendientes lo ve en vuelo
        var tCreds = Date.now(), sendTimer = null;
        var pkPar = (self.ble.ackSystem && self.ble.ackSystem._peerKey(deviceId, peer)) || null;
        if (!pkPar) { fail(_err('sin clave guardada de ' + peer, 'CN_NO_KEY')); return; } // S16 (R-5): sin ella el control valía de cualquier emisor; se sigue por el siguiente camino // i18n-ok
        e2eOpenControl('ya', peer, _nid(self.ble.localNexoId), c, { fromPub: pkPar, id: fileId, c1: e2ePeerC1(peer) }).then(function(r) { // S2: C1 del par guardado, para esta transferencia
          var cr = r.obj, args = Object.assign({}, cr, { k: cfg.k, deviceId: deviceId, transferId: fileId, data: data, token: typeof cr.t === 'string' ? cr.t : '' });
          delete args.t;
          return Promise.race([
            _plugin().caminoSend(args),
            new Promise(function(res, rej) { sendTimer = setTimeout(function() { rej(_err('envío sin terminar', 'CN_SEND_STUCK')); }, cfg.setupMs + ACK_WAIT_MS + Math.round(data.length / BACKSTOP_BPMS)); })
          ]);
        }).then(function(res) {
          clearTimeout(sendTimer);
          console.log(cfg.tag + ' ' + fileId + ': el otro montó su lado en ' + Math.round((tCreds - t0) / 100) / 10 + ' s; montar y unirse ' + Math.round(((res && res.setupMs) || 0) / 100) / 10 + ' s, envío ' + Math.round(((res && res.xferMs) || 0) / 100) / 10 + ' s'); // i18n-ok: registro
          resolve(res);
        }, function(e) { clearTimeout(sendTimer); reject(e); });
      };
      st.onAck = function() { st.acked = true; };
      self.out.set(fileId, st);
      var wire = Object.assign({}, meta);
      if (wire.xs) { delete wire.caption; delete wire.once; } delete wire.rp; // 4A (23-11): con el sello, el comentario y «ver una vez» no van en claro
      offered = true; turno.ofrecida = true;
      self._ctl(deviceId, { type: 'yq', id: fileId, tr: tr ? 1 : 0, size: data.length, meta: wire, pk: e2eMyPublicKey() }).catch(function(e) { offered = false; fail(e); });
    }).then(function(res) {
      self.out.delete(fileId); self._soltar('out', fileId);
      self.stats.sent++; if (peer) delete self._racha[peer];
      var ms = Date.now() - t0;
      console.log(cfg.tag + ' ' + fileId + ' entregado por ' + cfg.nombre + ': ' + Math.round(data.length / 1024) + ' KB en ' + Math.round(ms / 100) / 10 + ' s'); // i18n-ok: registro
      try { if (typeof window.NEXO_noteSpeed === 'function') window.NEXO_noteSpeed(cfg.via, 'out', Math.round(data.length * 3 / 4), ms, peer || deviceId); } catch (e) {}
      try { if (res && res.setupMs >= 0 && typeof window.NEXO_noteConnect === 'function') window.NEXO_noteConnect(cfg.via, Date.now() - t0 - (res.xferMs || 0)); } catch (e) {}
      return res;
    }, function(e) {
      self.out.delete(fileId); self._soltar('out', fileId);
      if (offered) self._ctl(deviceId, { type: 'yx', id: fileId }).catch(function() {});
      if (callado(e)) { console.log(cfg.tag + ' ' + fileId + ': ' + (e.code === 'CN_CEDIDO' ? 'el otro ofreció uno a la vez y va primero el suyo; luego sale este' : 'el otro aún cierra lo anterior; se le vuelve a ofrecer')); throw e; } // i18n-ok: registro (F-89: no es un fallo)
      self.stats.failed++;
      var code = (e && e.code) || 'CN_OTHER';
      console.warn(cfg.tag + ' ' + fileId + ': ' + (e && e.message) + ' (' + code + ') → siguiente camino'); // i18n-ok: registro
      if (peer) { self.noteFail(peer, code); if (cfg.k === 'aw') self._tarjeta(peer, code, deviceId); }
      throw e;
    });
  }

  // Paquetes de control (llegan por Bluetooth, ya repartidos por `k`). true si era de aquí.
  handle(p, deviceId) {
    var self = this, cfg = self.cfg, id = String(p.id || '');
    if (!id) return true;
    var st = self.out.get(id);
    if (/^y[akn]$/.test(p.type) && st && !self._sameLink(st.deviceId, deviceId)) { console.warn(cfg.tag + ' ' + id + ': respuesta por otro enlace: ignorada'); return true; }
    if (p.type === 'yk') { if (st && st.onAck) st.onAck(); return true; }
    if (p.type === 'ya') { if (st && st.onCreds) { st.onAck(); st.onCreds(p.c); } return true; }
    if (p.type === 'yn') { if (st && st.onNo) { st.onAck(); if (p.tu === 1 && st.ceder && self.turno && self.turno.id === id) cede(self, true); else st.onNo(p.why, p.code); } return true; } // F-89: tu = «voy yo primero»
    if (p.type === 'yx') {
      var inc0 = self.incoming.get(id);
      if (inc0 && inc0.deviceId === deviceId) { console.log(cfg.tag + ' ' + id + ': quien envía canceló: desmonto'); self._nativeCancel(id); self._free(id); }
      else if (self._hosting && self._hosting.id === id && self._hosting.deviceId === deviceId) self._hosting.cancelled = true;
      return true;
    }
    if (p.type !== 'yq') return true;
    // 'yq': nos ofrecen un archivo por este camino
    var from = _nid(p.from);
    var no = function(why, code) { console.warn(cfg.tag + ' No recibo ' + id + ': ' + why); self._ctl(deviceId, { type: 'yn', id: id, why: why, code: code }).catch(function() {}); }; // i18n-ok: registro
    if (self._notDirect(deviceId)) { no('sin enlace directo', 'CNP_OTHER'); return true; }
    if (!self.ok) { no('no soportado', 'CNP_UNSUPPORTED'); return true; }
    var cr0 = self.turno ? self._cruce(deviceId, from, p.tr === 1) : null; // F-89: ofertas cruzadas entre los mismos dos
    if (cr0 === 'acaba') { alAcabar(self, p, deviceId); return true; }
    if (cr0 === 'espera') { self._ctl(deviceId, { type: 'yn', id: id, why: 'ocupado', code: 'CNP_BUSY', tu: 1 }).catch(function() {}); return true; }
    if ((self.turno && !cr0) || self.incoming.size) { no('ocupado', 'CNP_BUSY'); return true; }
    if (!(p.size > 0) || p.size > cfg.max) { no('tamaño', 'CNP_SIZE'); return true; }
    if (!from || self._nexoOf(deviceId) !== from) { no('enlace', 'CNP_OTHER'); return true; }
    // Las credenciales abren una red o un canal de este teléfono: solo para un CONTACTO con su clave guardada, y cifradas para él
    var key = self.ble.ackSystem && self.ble.ackSystem._peerKey(deviceId, from);
    if (!key || !(typeof self.ble._contactKey === 'function' && self.ble._contactKey(from))) { no('no es contacto', 'CNP_NOT_CONTACT'); return true; }
    if (cr0 === 'cedo') cede(self);
    if (!self._tomar('in', id, from)) { no('ocupado', 'CNP_BUSY'); return true; }
    self.turno.bytes = p.size;
    self._ctl(deviceId, { type: 'yk', id: id }).catch(function() {});
    self._hosting = { id: id, deviceId: deviceId };
    var tk = _token(), tH = Date.now();
    _plugin().caminoHost({ k: cfg.k, transferId: id, size: p.size, token: tk }).then(function(cr) {
      var h = self._hosting; self._hosting = null;
      if (h && h.cancelled) { self._nativeCancel(id); throw Object.assign(new Error('cancelado por quien envía'), { cancelled: true }); }
      var timer = setTimeout(function() { if (self.incoming.has(id)) { console.warn(cfg.tag + ' ' + id + ': sin aviso de fin del nativo: libero'); self._nativeCancel(id); self._free(id); } }, HOST_BACKSTOP_MS + Math.round(p.size / BACKSTOP_BPMS)); // i18n-ok: registro
      self.incoming.set(id, { meta: p.meta || {}, deviceId: deviceId, from: from, ts: Date.now(), timer: timer });
      console.log(cfg.tag + ' Recibo ' + id + ' de ' + from + ': mi lado listo en ' + Math.round((Date.now() - tH) / 100) / 10 + ' s'); // i18n-ok: registro
      return e2eSealControl('ya', _nid(self.ble.localNexoId), from, key, Object.assign({}, cr, { t: tk }), { id: id });
    }).then(function(c) { return self._ctl(deviceId, { type: 'ya', id: id, c: c }); }).catch(function(e) {
      self._hosting = null;
      if (!self.incoming.has(id)) self._soltar('in', id); else { self._nativeCancel(id); self._free(id); }
      if (e && e.cancelled) return;
      no((e && e.message) || 'error', _peerCode(e && e.code));
    });
    return true;
  }
  _nativeCancel(id) { var pl = _plugin(); if (pl && typeof pl.caminoCancel === 'function') { try { pl.caminoCancel({ k: this.cfg.k, transferId: id }).catch(function() {}); } catch (e) {} } }
  _nativeAck(id, ok) { var pl = _plugin(); if (pl && typeof pl.caminoCancel === 'function') { try { pl.caminoCancel({ k: this.cfg.k, transferId: id, ack: ok ? 1 : 0 }).catch(function() {}); } catch (e) {} } }
  _free(id) { var inc = this.incoming.get(id); if (inc && inc.timer) clearTimeout(inc.timer); this.incoming.delete(id); this._soltar('in', id); }

  // Lo recibido (aviso del nativo «onCaminoReceived»): se entrega como un archivo terminado; ✓✓ al otro solo si se pudo descifrar
  _onReceived(ev) {
    var self = this, cfg = self.cfg, id = ev && ev.transferId, inc = id && self.incoming.get(id);
    if (!inc) return;
    self._free(id);
    if (ev.error || !ev.data || !e2eAnyEncrypted(ev.data)) {
      if (!ev.error) self._nativeAck(id, false);
      console.warn(cfg.tag + ' Recepción de ' + id + ' fallida: ' + (ev.error || 'contenido no válido') + ' (quien envía sigue por otro camino)'); // i18n-ok: registro
      return;
    }
    self.stats.received++;
    console.log(cfg.tag + ' Recibido ' + id + ' por ' + cfg.nombre + ' (' + Math.round(ev.data.length / 1024) + ' KB' + (ev.readMs ? ', lectura ' + Math.round(ev.readMs / 100) / 10 + ' s' : '') + ')'); // i18n-ok: registro
    try { if (typeof window.NEXO_noteSpeed === 'function' && ev.readMs > 0) window.NEXO_noteSpeed(cfg.via, 'in', Math.round(ev.data.length * 3 / 4), ev.readMs, inc.from || inc.deviceId); } catch (e) {}
    var ack = self.ble.ackSystem;
    if (!ack) { self._nativeAck(id, false); return; }
    var m = Object.assign({}, inc.meta, { fr: inc.meta.fr || inc.from, senderNexoId: inc.meta.fr || inc.from, fromNexoId: inc.meta.fr || inc.from });
    var called = false;
    ack._dispatchFileComplete(id, ev.data, m, function(ok) {
      if (called) return; called = true;
      if (ok && ack.completedMessages) ack.completedMessages.set(id, { total: 1, de: _deQuien(m), expireAt: Date.now() + 600000 }); // si llega también por otro camino, se descarta
      if (!ok) console.warn(cfg.tag + ' ' + id + ': llegó pero no se pudo descifrar: sin confirmar (quien envía sigue por otro camino)'); // i18n-ok: registro
      self._nativeAck(id, ok);
    });
  }
}

// Los tres juntos: estado del nativo, anuncio en el kx, reparto de los paquetes «y?» y los HECHOS de este archivo para elegir()
export class CaminosNuevos {
  constructor(ble) {
    this.ble = ble;
    this.aw = new CaminoNuevo(ble, CAMINOS.aw); this.hs = new CaminoNuevo(ble, CAMINOS.hs); this.rf = new CaminoNuevo(ble, CAMINOS.rf);
    this.status = null;
    var enlace = this.enlace = new AwareEnlace(ble, this.aw, castigoMs); // F-38
    this.aw.alTomar = function() { return enlace.cede(); }; this.aw.fijo = this.hs.fijo = function() { return enlace.fijo(); };
    var self = this, pl = _plugin();
    if (pl && typeof pl.addListener === 'function' && typeof pl.caminosStatus === 'function') {
      try { pl.addListener('onCaminoReceived', function(ev) { var c = self.porK(ev && ev.k); if (c) c._onReceived(ev); }); } catch (e) {}
    }
  }
  todos() { return [this.aw, this.hs, this.rf]; }
  porK(k) { return k === 'aw' ? this.aw : k === 'hs' ? this.hs : k === 'rf' ? this.rf : null; }
  porCamino(c) { return c === 'aware' ? this.aw : c === 'hs' ? this.hs : c === 'rf' ? this.rf : null; }
  // Lo que tiene este teléfono (Aware y el punto de acceso, con el permiso de «Dispositivos cercanos»). true si cambió algo.
  init() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.caminosStatus !== 'function') return Promise.resolve(false);
    return pl.caminosStatus().then(function(st) {
      st = st || {}; self.status = st;
      var a = st.aware || {}, h = st.hotspot || {}, r = st.rfcomm || {}, antes = [self.aw.ok, self.hs.ok, self.rf.ok].join();
      self.aw.ok = !!(a.has && a.available && a.granted); self.hs.ok = !!(h.has && h.granted); self.rf.ok = !!r.has;
      console.log('[CAMINOS] Wi-Fi Aware ' + (a.has ? (a.available ? 'sí' : 'apagado ahora') + (a.granted ? '' : ' (falta permiso)') + (a.maxNdp ? ', enlaces ' + a.maxNdp : '') : 'no') +
        ' · punto de acceso ' + (h.has ? (h.granted ? 'sí' : 'falta permiso') : 'no') + ' · Bluetooth clásico ' + (r.has ? 'sí' : 'no')); // i18n-ok: registro
      return antes !== [self.aw.ok, self.hs.ok, self.rf.ok].join();
    }).catch(function() { return false; });
  }
  // F-255: el Wi-Fi se encendió con la app abierta: lo que hay ahora y, si cambió, un kx nuevo a los conectados
  alDia() { var b = this.ble; return this.init().then(function(cambio) { if (cambio && b && typeof b._kxATodos === 'function') b._kxATodos(); }); }
  kx(pkt) { if (this.enlace.directoAqui()) pkt.we = 1; if (this.aw.ok) pkt.aw = this.enlace.on() ? 2 : 1; if (this.hs.ok) pkt.hs = 1; if (this.rf.ok) pkt.rf = 1; return pkt; }
  onKx(p) { if (!p || !p.from) return; this.aw.markPeer(p.from, !!p.aw); this.enlace.markPeer(p.from, p.aw === 2, p.we === 1); this.hs.markPeer(p.from, !!p.hs); this.rf.markPeer(p.from, !!p.rf); }
  handle(p, deviceId) {
    if (!p || !/^y[qankx]$/.test(p.type || '')) return false;
    if (p.k === 'ae') return this.enlace.handle(p, deviceId); // F-38
    var c = this.porK(p.k);
    return c ? c.handle(p, deviceId) : true;
  }
  enVuelo(id) { return this.todos().some(function(c) { return c.out.has(id); }); }
  // 3261 para Aware (como wifi_direct.planFor): el contacto en línea por internet Y al lado por Bluetooth: ¿este archivo llega CLARO antes
  // por Wi-Fi Aware? (elegir(), regla 1f, con la velocidad de internet de este momento y P3). { use, dev } o null si Aware no se puede.
  planInternet(nexoId, chars) {
    var nx = _nid(nexoId), b = this.ble, dev = b && typeof b._bleReadyFor === 'function' ? b._bleReadyFor(nx) : null;
    if (!dev || !this.aw.eligible(dev, chars)) return null;
    var h = { net: true, aware: true, tiempo: { bytes: chars, netKbps: _velAny('internet') }, vel: { aware: _vel('aware', nx) } };
    try { var cal = b.calidad; if (cal) h.est = { mio: cal.miEst(), suyo: cal.estDe(nx) }; } catch (e) {}
    try { var nt = b.net; h.elPrestado = !!(nt && typeof nt.elPrestado === 'function' && nt.elPrestado(nx)); } catch (e) {}
    var e = elegir(h, 'file'), use = e.orden[0] === 'aware';
    console.log('[AWARE] ' + nx + ' en línea por internet y al lado: ' + Math.round(chars / 1024) + ' KB → ' + (use ? 'Wi-Fi Aware' : 'internet') + (e.motivo ? ' (' + e.motivo + ')' : '')); // i18n-ok: registro
    return { use: use, dev: dev, via: 'aware' };
  }
  // Los HECHOS de este archivo a este enlace para elegir(): qué caminos nuevos se pueden (salvo los ya probados) y lo medido hoy con él.
  // o = { l2: el canal rápido se puede con este archivo, wd: Wi-Fi Direct se puede, net/netKbps: internet a él, sin: Set de caminos ya probados }
  hechos(deviceId, chars, o) {
    o = o || {};
    var sin = o.sin || new Set(), nx = this.aw._nexoOf(deviceId), self = this;
    var h = { ble: true, l2: !!o.l2, wd: !!o.wd, net: !!o.net, tiempo: { bytes: chars, netKbps: o.netKbps || null },
      vel: { l2: _vel('l2', nx), wd: _vel('wifi-direct', nx), aware: _vel('aware', nx), hs: _vel('hotspot', nx), rf: _vel('rfcomm', nx), ble: _vel('bluetooth', nx) } };
    ['aware', 'hs', 'rf'].forEach(function(c) { h[c] = !sin.has(c) && self.porCamino(c).eligible(deviceId, chars); });
    try { var cal = this.ble && this.ble.calidad; if (cal && nx) h.est = { mio: cal.miEst(), suyo: cal.estDe(nx) }; } catch (e) {}
    return h;
  }
  // El primero que pone elegir() para este archivo, solo si es uno de `kinds` (p. ej. ['aware'] o ['hs', 'rf']); si no, null
  primero(deviceId, chars, o, kinds) {
    if (!this.todos().some(function(c) { return c.ok; })) return null;
    var h = this.hechos(deviceId, chars, o);
    if (!h.aware && !h.hs && !h.rf) return null;
    var e = elegir(h, 'file'), c0 = e.orden[0];
    if (kinds.indexOf(c0) < 0) return null;
    console.log('[CAMINOS] ' + (this.aw._nexoOf(deviceId) || deviceId) + ': ' + Math.round(chars / 1024) + ' KB → ' + this.porCamino(c0).cfg.nombre + ' (orden ' + e.orden.join(' > ') + (e.motivo ? '; ' + e.motivo : '') + ')'); // i18n-ok: registro
    return c0;
  }
}

export function createCaminosNuevos(ble) { return new CaminosNuevos(ble); }
