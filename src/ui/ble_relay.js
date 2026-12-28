/**
 * ble_relay.js v2.2 — Jump: mensajes de varios saltos (A → B → C) por cualquier teléfono NEXO a alcance.
 *
 * v2.0 (bajo demanda, cualquier teléfono NEXO): cada teléfono anota los NEXO que ve al escanear
 * (contactos o no). Si un mensaje no tiene camino, pregunta a los cercanos ('rq': ¿quién llega a X?,
 * máx. MAX_HOPS saltos); quien lo ha visto hace poco o tiene ruta contesta ('rp') y la ruta queda puesta
 * por el camino de vuelta. Con desconocidos solo se conecta cuando hace falta (máx. MAX_TRANSIENT a la
 * vez) y se desconecta tras TRANSIENT_IDLE_MS sin uso; no se agregan como contacto ni se muestran.
 * Batería: con menos de LOW_BATTERY_PCT % sin cargar o en ahorro de energía, el teléfono no hace de
 * puente (no contesta 'rq', retira sus rutas y no da custodia); sus propios mensajes sí salen.
 *
 * Rutas (vector de distancias): cada teléfono anuncia a sus vecinos conectados ('rt') a quién alcanza y
 * en cuántos saltos (máx. MAX_HOPS); no devuelve a un vecino las rutas aprendidas de él. Las rutas se
 * renuevan cada AD_INTERVAL_MS y caducan si no (ROUTE_TTL_MS) o si cae el enlace con el vecino.
 * Entrega: lo que va a otro teléfono lleva su destino ('to' en paquetes, 'dt' en trozos de flujo) y el
 * número de saltos ('hp'). El puente confirma que lo guarda (custodia: 'rk' o el ack final del flujo),
 * lo apunta en una cola persistente y lo reenvía hacia el destino; si no hay ruta, espera (hasta 24 h).
 * El destino confirma de extremo a extremo con un ack dirigido al origen, que vuelve por las rutas.
 * v2.3: un vecino conectado por Bluetooth o Wi-Fi local se usa antes que por internet, y los archivos de Jump no van
 * por internet si este no admite archivos (datos móviles): se quedaban en "enviando" aunque el puente estaba al lado.
 * El contenido va cifrado para el destino (e2e_crypto). v2.1: con remitente sellado ('sx', ble_interface) los puentes
 * solo ven a quién va y los ids, no quién lo manda; el camino de una búsqueda lleva huellas, no NEXO IDs. El primer
 * puente sí sabe qué vecino le entregó el paquete (inevitable en una red de saltos).
 * v2.4 (ronda 2755, ble_rid.js): los teléfonos no anuncian su NEXO ID sino un código que solo sus contactos reconocen. Quien busca camino hacia
 * un contacto manda en el 'rq' sus códigos de ahora ('dk', 15 min): un puente que no lo conoce lo reconoce al escanear. Con un desconocido
 * ("anónimo") el enlace sirve de camino con un nombre de paso, sin decirse quién es cada uno (F-120, ble_relay_paso.js).
 */
import { MAX_HOPS, AD_INTERVAL_MS, ROUTE_TTL_MS, ROUTE_NET_TTL_MS, QUEUE_MAX_AGE_MS, QUEUE_MAX, HOP_MAX_PAR, HOP_MAX_FILES, QUEUE_MAX_BYTES, SEEN_TTL_MS, SEEN_MAX, QUEUE_PER_SOURCE, QUEUE_BYTES_PER_SOURCE, NEARBY_TTL_MS, NEARBY_FRESH_MS, DISCOVER_THROTTLE_MS, DISCOVER_WAIT_MS, SCAN_FRESH_MS, SCAN_MS, MAX_TRANSIENT, MAX_TRANSIENT_ADD, BLE_LINKS_BUDGET, ANON_NO_ANSWER_MS, ANON_KNOWN_HOLD_MS, TRANSIENT_IDLE_MS, CONNECT_DEDUP_MS, DEFAULT_HOP_BPS, _hopFailWaitMs } from './ble_relay_conf.js';
import { anonIdentified, anonAlreadyKnown, anonPut, noteProbe, otherReadyLink } from './ble_relay_anon.js';
import { passOk, passTry, passCortes, passEnCurso } from './ble_relay_pass.js'; import { juntaLinea } from '../core/diag/junta_linea.js';
import { FRENO, URGE_MS } from './ble_relay_freno.js'; import { BATERIA } from './ble_relay_bateria.js'; import { ESPERA } from './ble_relay_espera.js'; // F-210
import { PASO } from './ble_relay_paso.js'; import { SALTO_GW } from './ble_relay_gw.js'; import { COPIAS } from './ble_relay_copias.js'; // F-120, F-150, F-159
import { saveQueue, loadQueue, loadData, saveData } from './ble_relay_store.js';
import { _netArchivo } from './ble_ack_shared.js'; // 07-12 (C1)
import { pktFp, streamFp, sameSlot, yieldVariant, hopAckOk, dadoA, confirmaTarde, textosPrimero, aTirar, tirar, hacerSitio } from './ble_relay_seen.js'; // 07-12 (seguridad): huella del contenido
import { RUTAS_CASTIGO } from './ble_relay_rutas.js'; import { rxMarca } from './rx_disco.js';
import { RQ_FRENO, setTope, esContacto, NEARBY_MAX, DISC_MAX, RQFROM_MAX, MAPAS_MAX, setAddTope, llenoProtegido, connFresco } from './ble_relay_rq.js'; // seguridad 07-12 (rqvisto): freno y «ya visto» de las búsquedas // seguridad 07-12 (hueco 5): rutas que no entregan
export { _hopFailWaitMs, HOP_MAX_PAR };
var RT_MAX_IDS = 128; // seguridad 07-12 (hueco 5): destinos que se aceptan de un anuncio de rutas

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _isNetDev(d) { return /^net/.test(_mac(d)); }
function _isNx(id) { return /^nx[0-9a-z]{8}$/.test(_nid(id)); }
// v2.1: el camino de una búsqueda ('rq') no lleva NEXO IDs sino huellas con sal (el id de la búsqueda): sirve para
// no volver a preguntar a quien ya está en él, sin decir a toda la cadena quién busca. Builds anteriores ponían el
// NEXO ID: se aceptan los dos.
function _pathTag(id, nx) {
  var s = String(id) + '|' + _nid(nx), h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'h' + h.toString(36);
}
function _inPath(path, id, nx) { return path.indexOf(_nid(nx)) >= 0 || path.indexOf(_pathTag(id, nx)) >= 0; }
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

export class BleRelay {
  constructor(ble) {
    this.ble = ble;
    this.routes = new Map();     // destino → { via, hops, ts }
    this.direct = new Map();     // 3217: vecino → { s: Set de SUS vecinos por Bluetooth/Wi-Fi que son contactos suyos con clave, ts }
    this.neighbors = new Map();  // nexoId vecino → deviceId (enlace listo)
    this.queue = [];             // { id, kind: 'pkt'|'chat'|'file', dst, origin, data|ref, meta, prev, ts, tries }
    this.seen = new Map();       // id → ts (no reenviar dos veces lo mismo)
    this.capable = new Set();    // vecinos que entienden Jump (kx con j:1 o ya mandaron 'rt')
    this.nearby = new Map();     // nexoId → { deviceId, ts, rssi } (visto al escanear)
    this.transient = new Map();  // nexoId → { deviceId, since, lastUse } (conexiones de paso, no contactos)
    this._connecting = new Map();// #D1: nexoId → ts del último connect disparado (dedup de connect en vuelo, contactos incl.)
    this.discoveries = new Map();// id → { dst, ts, sent: Set } (búsquedas propias)
    this._discoverAt = new Map();// dst → { ts: último rq, wait: espera actual (crece mientras no aparezca camino) } (S26-mapas: UN solo mapa, no se desalinean)
    this.rqFrom = new Map();     // id → { deviceId, ts } (por dónde volver con la respuesta)
    this.anon = new Map();       // dirección → { deviceId, tok, ts, rssi } (NEXO con código rotativo que no reconozco)
    this.anonKnown = new Map();  // 3303: dirección → { nx, ts } de un anónimo que ya dijo quién es (ble_relay_anon.js)
    this.wantTok = new Map();    // código → { nx, ts } (códigos de un destino buscado, llegados en un 'rq')
    this.power = { level: 100, charging: true, powerSave: false, ts: 0 };
    this.hopBps = DEFAULT_HOP_BPS;
    this._lastScanAt = 0;
    this._withdrawn = false;
    this._sending = new Set();
    this._loaded = false;
    this._adTimer = null;
    this._tick = null;
  }

  me() { return _nid(this.ble && this.ble.localNexoId); }

  start() {
    var self = this;
    if (self._tick) return;
    self._loadQueue();
    self._refreshPower();
    self._tick = setInterval(function() { self._periodic(); }, AD_INTERVAL_MS);
  }

  // ---------- vecinos y rutas ----------
  _isReady(deviceId) {
    var ble = this.ble;
    if (!deviceId || !ble || typeof ble._getDeviceState !== 'function') return false;
    var st = ble._getDeviceState(deviceId);
    return st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready');
  }

  _computeNeighbors() {
    var rel = this, ble = this.ble, me = this.me(), out = new Map();
    if (!ble || !ble._deviceStates) return out;
    ble._deviceStates.forEach(function(st, key) {
      if (st.state !== 'ready_to_chat' && st.state !== 'notifications_ready') return;
      var nx = rel._pasoN(key) || _nid(ble._macToNexoId && ble._macToNexoId.get(_mac(key))); // F-120
      // 3248 (F2-V2/V3/V4): una dirección que NO probó ser de ese contacto (pregunta de vida firmada, reto nuevo cada vez) no es su vecino
      // para la malla: si no, un impostor con un kx repetido quedaba como él y sus 'rt'/'rp' y lo que se le daba de paso valían como suyos
      if (_isNx(nx) && ble._linkIdFail && _nid(ble._linkIdFail.get(_mac(key))) === nx) return;
      // Por internet solo si no hay otro enlace listo con ese vecino
      if (_isNx(nx) && nx !== me && (!out.has(nx) || (_isNetDev(out.get(nx)) && !_isNetDev(key)))) { out.set(nx, key); if (!rel.neighbors.has(nx)) rel._enlazo(nx); }
    });
    return out;
  }

  // Llamar cuando un enlace queda listo o cae
  onLinkChange() {
    var self = this, prev = self.neighbors;
    passCortes(self); self._pasoLimpia(); self._pasoLuego(); self.copiasMira(); // F-164 · F-120 · F-159
    self.neighbors = self._computeNeighbors();
    var changed = prev.size !== self.neighbors.size, otro = false; // otro: el mismo vecino por otro camino
    // Un enlace de paso que cae deja de contar (si no, no se volvía a conectar)
    prev.forEach(function(dev, nx) { if (!self.neighbors.has(nx)) { changed = true; self.transient.delete(nx); if (self._adNet) self._adNet.delete(nx); if (!self.routes.has(nx)) self._rtQuita(nx); } }); // F-191: era vecino; si otro lo ofrece, por ahí
    self.neighbors.forEach(function(dev, nx) {
      if (prev.has(nx)) { if (prev.get(nx) !== dev) otro = true; return; }
      changed = true;
      // Vecino (de nuevo) conectado que entiende Jump: preguntarle por las búsquedas pendientes
      if (self._entiende(nx)) self.discoveries.forEach(function(d, id) { self._sendRq(id, d, nx, dev); });
    });
    // Rutas por un vecino que ya no está
    self.routes.forEach(function(r, d) { if (!self.neighbors.has(r.via)) { self._rtQuita(d); changed = true; } });
    if (changed) {
      self._scheduleAdvertise(300);
      self._onReachChanged();
    } else if (self._pasoPistaLista() || otro) self._flushQueue(); // F-120: ya hay enlace con quien esperaba lo suyo
  }

  markCapable(nexoId) {
    var self = this;
    var nx = _nid(nexoId);
    if (!_isNx(nx) || self.capable.has(nx)) return;
    setAddTope(self.capable, nx, MAPAS_MAX.capable, esContacto, self);
    self._scheduleAdvertise(300);
    // Búsquedas pendientes: preguntarle también a este vecino nuevo
    var dev = self._computeNeighbors().get(nx);
    if (dev) self.discoveries.forEach(function(d, id) { self._sendRq(id, d, nx, dev); });
  }

  _scheduleAdvertise(ms) {
    var self = this;
    if (self._adTimer) return;
    self._adTimer = setTimeout(function() { self._adTimer = null; self._advertise(); }, ms || 1000);
  }

  _advertise() {
    var self = this, me = self.me();
    if (!me || !self.ble || typeof self.ble._sendMessageNative !== 'function') return;
    var relayOk = self.canRelay(), keyed = self._keyedContacts();
    self.neighbors.forEach(function(devX, x) {
      if (self._esAlias(x) || !self._entiende(x)) return; // F-120: por un enlace de paso no se dice quién soy ni con quién estoy
      var r = {};
      // Batería baja: no se ofrece como puente (anuncio vacío: los vecinos retiran las rutas por aquí)
      if (!relayOk) {
        if (self._adToca(x, devX, _isNetDev(devX), r)) self._adManda(x, devX, { v: 1, type: 'rt', from: me, r: r, ts: Date.now() });
        return;
      }
      self.neighbors.forEach(function(dev, y) { if (y !== x && !self._esAlias(y)) r[y] = 1; });
      var dl = []; self.neighbors.forEach(function(dev, y) { if (y !== x && !_isNetDev(dev) && keyed.has(y)) dl.push(y); }); // 3217
      self.routes.forEach(function(rt, d) {
        if (d === x || rt.via === x || self.neighbors.has(d) || rt.hops >= MAX_HOPS) return;
        if (!r[d] || rt.hops < r[d]) r[d] = rt.hops;
      });
      var rr = self._sinRoaming(r), pn = self._porNet(r); // i (F-150): a cuáles llego por mi internet
      if (self._adToca(x, devX, _isNetDev(devX), rr, dl, pn)) self._adManda(x, devX, { v: 1, type: 'rt', from: me, r: rr, d: dl, i: pn, ts: Date.now() });
    });
  }

  _handleRouteAd(p, deviceId) {
    var self = this, me = self.me(), x = _nid(p.from), now = Date.now();
    if (!_isNx(x) || x === me) return;
    setAddTope(this.capable, x, MAPAS_MAX.capable, esContacto, this);
    // Solo de un vecino con enlace listo con esa dirección
    if (_nid(self.ble._macToNexoId && self.ble._macToNexoId.get(_mac(deviceId))) !== x) return;
    if (!self.neighbors.has(x)) self.neighbors = self._computeNeighbors();
    if (!self.neighbors.has(x) || self._adViejo(x, p, _isNetDev(deviceId))) return; var ttl = self._adOye(x, p) && _isNetDev(deviceId) ? ROUTE_NET_TTL_MS : ROUTE_TTL_MS; // F-191
    var r0 = (p.r && typeof p.r === 'object') ? p.r : {}, r = {}; // seguridad 07-12: tope de destinos por anuncio (los más cercanos primero)
    Object.keys(r0).filter(function(k) { return _isNx(_nid(k)) && Number(r0[k]) >= 1; }).sort(function(a, b) { return Number(r0[a]) - Number(r0[b]); }).slice(0, RT_MAX_IDS).forEach(function(k) { r[k] = r0[k]; });
    // 3217: con quién tiene él enlace DIRECTO y clave (para «Unir»: si dos de mis llamadas se alcanzan entre ellas, malla; si no, puente)
    setTope(self.direct, x, { s: new Set((Array.isArray(p.d) ? p.d : []).slice(0, 64).map(_nid).filter(_isNx)), ts: now, ttl: ttl }, MAPAS_MAX.direct, esContacto, self); // S26-mapas
    var changed = false, added = [];
    self._rtYaNo(x, r); self.routes.forEach(function(rt, d) { if (rt.via === x && !Object.prototype.hasOwnProperty.call(r, d)) { self._rtQuita(d); changed = true; } });
    Object.keys(r).forEach(function(d0) {
      var d = _nid(d0), h = Number(r[d0]) + 1;
      if (!_isNx(d) || d === me || d === x || !(h >= 2) || h > MAX_HOPS) return;
      var cur = self.routes.get(d);
      var net = Array.isArray(p.i) && p.i.indexOf(d0) >= 0; self._rtOffer(d, x, h, now, ttl, net);
      if (!cur || h < cur.hops || cur.via === x || now - cur.ts > (cur.ttl || ROUTE_TTL_MS)) {
        if (!cur || cur.via !== x || cur.hops !== h || !!cur.net !== net) { changed = true; added.push(d); }
        setTope(self.routes, d, { via: x, hops: h, ts: now, net: net, ttl: ttl }, MAPAS_MAX.routes, esContacto, self); // S26-mapas: el contacto no se expulsa
      }
    });
    if (changed) {
      console.log('[JUMP] Rutas: ' + self.describe());
      self._scheduleAdvertise(1000);
      self._onReachChanged(added);
    }
  }

  // 3217 («Unir»): ¿A y B se alcanzan por Bluetooth o el mismo Wi-Fi y se tienen como contactos (con clave)? Lo dicen los dos en sus
  // anuncios de rutas (frescos). Sin eso (versiones viejas, Jump apagado, lejos), no se sabe: «Unir» usa mi teléfono de puente.
  mutualDirect(a, b) {
    var ea = this.direct.get(_nid(a)), eb = this.direct.get(_nid(b)), now = Date.now();
    return !!(ea && eb && now - ea.ts < (ea.ttl || ROUTE_TTL_MS) && now - eb.ts < (eb.ttl || ROUTE_TTL_MS) && ea.s.has(_nid(b)) && eb.s.has(_nid(a)));
  }
  _keyedContacts() {
    var cs = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [], out = new Set();
    (cs || []).forEach(function(c) { if (c && c.publicKey) out.add(_nid(c.nexoId || c.deviceUUID)); });
    return out;
  }

  describe() {
    var parts = [];
    this.routes.forEach(function(r, d) { parts.push(d + ' por ' + r.via + ' (' + r.hops + ')'); });
    return parts.join(', ') || 'ninguna';
  }

  // Siguiente salto hacia un destino: enlace directo si existe; si no, el vecino de la ruta
  // opts.files: es un archivo; por internet solo si los dos están en Wi-Fi (net.filesOk), si no por Bluetooth
  nextHop(dst, opts) {
    var d = _nid(dst);
    if (!d) return null;
    var ble = this.ble, files = !!(opts && opts.files), sinGw = !!(opts && opts.sinGw); // F-150: sin contar el internet de otro
    var self = this;
    var usable = function(dev, nx) {
      if (!dev || !self._isReady(dev)) return null;
      if (!files || !_isNetDev(dev) || (ble && _netArchivo(ble.net, nx, { soloEnLinea: true }))) return dev; // 07-12 (C1): lo decide elegir.js
      var b = ble && typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null;
      return b && self._isReady(b) ? b : null;
    };
    // 08-12 (CI 3250): un vecino por internet solo es PUENTE si internet lo alcanza ya (canReach); tras caerse el mío sigue «listo» 5 s y Jump
    // reintentaba 5 veces por ese camino muerto (~9 s) antes de ir por Bluetooth. El directo lo decide _resolveDeviceIdForNexoId
    var usableVia = function(dev, nx) { if (sinGw && _isNetDev(dev)) return null; var v = usable(dev, nx); return v && _isNetDev(v) && ble && ble.net && typeof ble.net.canReach === 'function' && !(typeof ble._netLlego === 'function' ? ble._netLlego(nx) : ble.net.canReach(nx)) ? null : v; };
    var direct = usable(ble && typeof ble._resolveDeviceIdForNexoId === 'function' ? ble._resolveDeviceIdForNexoId(d, false, undefined, files ? { netArchivo: _netArchivo(ble.net, d, { soloEnLinea: true }), sinGw: sinGw } : sinGw ? { sinGw: true } : undefined) : null, d); // C1: el archivo, hecho de elegir()
    if (direct) return { deviceId: direct, direct: true, hops: 1 };
    var pz = this._pasoDirecto(d); if (pz) return pz; // F-120
    var rt = this.routes.get(d);
    if (!rt || Date.now() - rt.ts > (rt.ttl || ROUTE_TTL_MS)) return null;
    if (rt.nearby || (sinGw && rt.net)) return null; // a la vista pero sin conectar: _connectNearby
    var cerca = !!(opts && opts.cerca); // F-253: solo quien llega a él sin internet
    if (this._rtPenal(d, rt.via) || (cerca && rt.net)) return this._rtAlt(d, rt.via, usableVia, files, cerca); // seguridad 07-12: ruta castigada → otra ofrecida o difusión (ble_relay_rutas.js)
    // 3021: un puente que no confirmó ni un trozo de un archivo queda fuera para ARCHIVOS un rato (bridgeStalled)
    if (files && this._stalledVia && (this._stalledVia.get(_nid(rt.via)) || 0) > Date.now()) return null;
    var dev = usableVia(this.neighbors.get(rt.via), rt.via);
    if (!dev) return null;
    return { deviceId: dev, direct: false, via: rt.via, hops: rt.hops, net: !!rt.net };
  }

  // 3021: un ARCHIVO por este puente no avanzó ni un trozo (app del puente dormida, enlace rehecho a medias): no se le vuelven a
  // mandar archivos durante `ms` (los textos siguen con su custodia de siempre). Se olvida al expirar.
  isBridgeStalled(via) { var v = _nid(via); return !!(v && this._stalledVia && (this._stalledVia.get(v) || 0) > Date.now()); }
  bridgeStalled(via, ms) {
    var v = _nid(via); if (!v) return;
    this._stalledVia = this._stalledVia || new Map();
    this._stalledVia.set(v, Date.now() + (ms || 300000));
    if (this._stalledVia.size > 50) this._stalledVia.delete(this._stalledVia.keys().next().value);
  }

  // Ruta por otro teléfono (null si hay enlace directo o no hay ruta)
  relayHop(dst, opts) {
    var gw = this.ble && this.ble.net && this.ble.net.gw; if (!(opts && opts.files) && this._miBuzonLlega(dst)) opts = Object.assign({ cerca: true }, opts); // F-253
    var h = this.nextHop(dst, gw && gw.rec && gw.rec.sinSalto(opts && opts.files) ? Object.assign({ sinGw: true }, opts) : opts); // F-150: agotado, el internet de otro no es «directo»
    if (!h || (h.direct && !h.paso)) return null;
    return this.esPaso(h.deviceId) && !(this.ble._sealKeyFor && this.ble._sealKeyFor(_nid(dst))) ? null : h; // F-120: por un desconocido, solo sellado
  }

  _periodic() {
    var self = this, now = Date.now();
    self._refreshPower();
    self.neighbors = self._computeNeighbors();
    self.nearby.forEach(function(n, nx) { if (now - n.ts > NEARBY_TTL_MS) self.nearby.delete(nx); });
    self.discoveries.forEach(function(d, id) { if (now - d.ts > DISCOVER_WAIT_MS) self.discoveries.delete(id); });
    self.rqFrom.forEach(function(r, id) { if (now - r.ts > DISCOVER_WAIT_MS) self.rqFrom.delete(id); });
    self._pasoLimpia(); self._closeIdleTransient();
    // Mensajes propios esperando sin camino: volver a buscar (con la espera creciente de discover)
    if (self.ble && typeof self.ble._lostPeersWithPending === 'function') {
      self.ble._lostPeersWithPending().then(function(list) { list.concat(self.ble._brPorBuscar ? self.ble._brPorBuscar() : []).forEach(function(nx) { self.discover(nx); }); }).catch(function() {});
    }
    self.routes.forEach(function(r, d) { if (now - r.ts > (r.ttl || ROUTE_TTL_MS) || !self.neighbors.has(r.via)) self._rtQuita(d); }); self._rtVuelve(now);
    self.direct.forEach(function(e, x) { if (now - e.ts > (e.ttl || ROUTE_TTL_MS) || !self.neighbors.has(x)) self.direct.delete(x); }); // 3217
    self.seen.forEach(function(ts, id) { if (now - ts > SEEN_TTL_MS) self.seen.delete(id); });
    if (self.neighbors.size) self._advertise();
    self._flushQueue(); self.copiasRepasa(); // F-159
  }

  _onReachChanged(dests) {
    var self = this;
    self._flushQueue();
    // Lo pendiente propio para esos destinos sale ahora por la ruta nueva
    var list = dests || Array.from(self.routes.keys());
    list.forEach(function(d) {
      if (self.ble && typeof self.ble._flushPendingViaRelay === 'function') self.ble._flushPendingViaRelay(d);
    });
  }

  // T-J1: `seen` con tope (Map en orden de llegada: sale el más viejo)
  _seenAdd(key) {
    this.seen.set(key, Date.now());
    while (this.seen.size > SEEN_MAX) this.seen.delete(this.seen.keys().next().value);
  }
  // T-J1: el mismo enlace (la misma dirección o, si el Bluetooth lo ve por el otro lado de la conexión, el mismo NEXO)
  _sameLink(a, b) {
    if (_mac(a) && _mac(a) === _mac(b)) return true;
    var m = this.ble && this.ble._macToNexoId, na = m && _nid(m.get(_mac(a)));
    return !!na && na === _nid(m.get(_mac(b)));
  }
  // ---------- recepción ----------
  // Devuelve true si el paquete era de jump y ya se atendió aquí (no sigue al resto de la app)
  intercept(p, raw, deviceId) {
    var self = this, me = self.me();
    if (!p || typeof p !== 'object') return false;
    if (p.type === 'rt') { self._handleRouteAd(p, deviceId); return true; }
    if (p.type === 'rp' && p.cp) { self.copiasLlega(p, deviceId); return true; } // F-159
    if (p.type === 'rk') {
      // T-J1: la custodia ('rk', «lo guardo yo») solo vale del teléfono al que se le dio ese salto; antes cualquiera cerca podía
      // decir «lo tengo» por un msgId visto en el aire y el emisor dejaba de reintentarlo por el puente bueno
      var rkId = (self.ble && typeof self.ble.sxInnerId === 'function' && self.ble.sxInnerId(p.msgId)) || p.msgId; // seguridad 07-12: alias del sobre → id de dentro
      var ackS = self.ble.ackSystem, pe = ackS && ackS.pendingAcks && ackS.pendingAcks.get(rkId);
      if (pe && self._sameLink(pe.deviceId, deviceId)) ackS.handleCustody(rkId);
      else if (confirmaTarde(self, p.msgId, deviceId) || confirmaTarde(self, rkId, deviceId) || !pe) self._pasoCustodia(p); // F-194; F-120
      else console.warn('[JUMP] Custodia de ' + p.msgId + ' por otro enlace: ignorada');
      return true;
    }
    if (p.type === 'rq') { self._handleRq(p, deviceId); return true; }
    if (p.type === 'rp') { self._handleRp(p, deviceId); return true; }
    var to = _nid(p.to);
    if (!to || to === me || !_isNx(to)) return false; if (!me) { rxMarca(self.ble, p.msgId || p.type, false, p.from); return true; } // F-ROTID2: aún sin mi ID, no sé si es para mí: ni lo guardo ni lo confirmo (se vuelve a dar)
    self._touch(deviceId);
    // Batería baja: no hace de puente para mensajes nuevos (sin custodia: el emisor buscará otro camino)
    var isMsg = p.type === 'chat' || p.type === 'sx'; // 'sx': sobre sellado (remitente oculto)
    if (isMsg && !self.canRelay()) { console.warn('[JUMP] ' + self._relayStopReason() + ': no hago de puente para ' + p.msgId); return true; }
    if (isMsg || _nid(p.from) === me) { var mio = self._mioDePaso(p.msgId, p.from, to, deviceId); if (mio) { if (isMsg && mio.sigo) self._sendCustody(deviceId, p.msgId); return true; } } // F-210
    // Paquete para otro teléfono: hacer de puente (T-J1: hp ≥ 0; uno negativo daba saltos sin fin)
    var hp = Math.max(0, Number(p.hp) || 0) + 1;
    var id = p.msgId || (p.type + ':' + (p.from || '') + ':' + (p.ts || ''));
    // Un ack que pasa por aquí también confirma el salto que este teléfono hizo, pero solo si llega por el enlace al que se le dio (seguridad 07-12)
    if (p.type === 'ack' && hopAckOk(self, p.msgId, deviceId)) self.ble.ackSystem.resolveHopQuiet(p.msgId);
    if (hp > MAX_HOPS) { console.warn('[JUMP] Descartado (demasiados saltos): ' + id); return true; }
    var isChat = isMsg;
    var h = pktFp(p), key = p.type + ':' + id + ':' + to + ':' + h; // seguridad 07-12: destino + huella del contenido (ble_relay_seen.js)
    // 07-12 (verificación): la custodia ('rk') sale cuando la cola con el mensaje ya está en disco; antes salía antes de guardar y,
    // si el puente se apagaba o la escritura fallaba, el origen quedaba en ✓ sin reintentar. Un repetido espera a esa misma escritura
    if (self.seen.has(key)) { if (isChat) self._custodyWhenSaved(deviceId, p.msgId, self._queued('pkt', id, to, h)); return true; }
    self._seenAdd(key);
    p.hp = hp; if (p.type === 'sx') self._pasoTrajo(id, deviceId); // F-120
    var item = { id: id, kind: 'pkt', reliable: isChat, dst: to, origin: _nid(p.from), data: JSON.stringify(p), h: h, prev: _mac(deviceId), prevNx: self._dueno(deviceId) || undefined, re: typeof p.re === 'string' ? p.re : undefined, ts: Date.now(), tries: 0 };
    console.log('[JUMP] Puente: ' + p.type + ' ' + id + (item.origin ? ' de ' + item.origin : '') + ' para ' + to + ' (salto ' + hp + ')');
    self._enqueue(item);
    if (isChat) self._custodyWhenSaved(deviceId, p.msgId, item, key);
    return true;
  }

  // La custodia de un mensaje sale cuando su escritura en disco terminó bien. Si falla: sin custodia (el origen sigue reintentando) y se
  // olvida que se vio (su reintento entra de nuevo y se vuelve a guardar). Sin entrada en la cola (ya reenviado): como siempre
  _custodyWhenSaved(deviceId, msgId, item, key) {
    var self = this;
    Promise.resolve(item ? item._saved : true).then(function(ok) {
      if (ok) { self._sendCustody(deviceId, msgId); return; }
      if (key) self.seen.delete(key);
      console.warn('[JUMP] ' + msgId + ' no quedó guardado en este puente: sin custodia (quien lo manda lo reintenta)');
    });
  }
  _queued(kind, id, dst, h) { return this.queue.find(function(q) { return q.kind === kind && q.id === id && q.dst === dst && (q.h || '') === (h || ''); }) || null; }

  _sendCustody(deviceId, msgId) {
    if (!msgId || !this.ble) return;
    var pkt = JSON.stringify({ v: 1, type: 'rk', msgId: msgId, from: this.me(), re: 1 }); // re: sé devolver la confirmación (F-120)
    this.ble._sendMessageNative(deviceId, pkt, null).catch(function() {});
  }

  // Flujo (texto largo o archivo) completo que va para otro teléfono. true si se atendió aquí; entonces done(ok) dice si confirmarlo
  // (ack final = custodia). 07-12 (verificación): ok solo cuando el archivo y la cola ya están en disco (antes se confirmaba al recibirlo)
  onStreamComplete(kind, msgId, data, meta, deviceId, done) {
    var self = this, me = self.me(), fin = typeof done === 'function' ? done : function() {};
    var to = _nid(meta && meta.dst);
    if (to && to === me && Number(meta.hp) > 0) self.pasoLlega(deviceId, msgId, msgId); // F-120
    if (!to || to === me) return false; if (!me) { fin(false); return true; } // F-ROTID2
    var mio = self._mioDePaso(msgId, meta.fr, to, deviceId); if (mio) { fin(mio.sigo); return true; } // F-210
    self._pasoTrajo(msgId, deviceId);
    var hp = Math.max(0, Number(meta.hp) || 0) + 1; // T-J1: hp ≥ 0
    if (hp > MAX_HOPS) { console.warn('[JUMP] Descartado (demasiados saltos): ' + msgId); fin(true); return true; }
    var m = {};
    // 3163: también 'once' («ver una vez», foto o vídeo): sin ella el puente lo entregaba como un medio NORMAL (fallo de privacidad)
    // CI 3298: y 'xs' (4A, 23-11: comentario y «ver una vez» SELLADOS); sin él, por el puente el vídeo llegaba sin la marca «una vez»
    ['f', 'fr', 'ts', 'type', 'name', 'mime', 'size', 'format', 'width', 'height', 'hdFor', 'preview', 'once', 'thumb', 'pages', 'caption', 'xs', 'so'].forEach(function(k) {
      if (meta[k] !== undefined && meta[k] !== null) m[k] = meta[k];
    });
    m.dst = to;
    var h = streamFp(m, data), key = kind + ':' + msgId + ':' + to + ':' + h; // seguridad 07-12: un falso con el mismo msgId no tapa al real
    if (self.seen.has(key)) { var prevIt = self._queued(kind, msgId, to, h); Promise.resolve(prevIt ? prevIt._saved : true).then(fin); return true; }
    self._seenAdd(key);
    m.hp = hp;
    var sealed = String(meta.fr || '').indexOf('sx:') === 0;
    var item = { id: msgId, kind: kind, dst: to, origin: sealed ? '' : _nid(meta.fr), meta: m, h: h, ref: 'nexo_relay_' + String(msgId).replace(/[^A-Za-z0-9_]/g, '') + '_' + h.slice(0, 12) + '.dat', prev: _mac(deviceId), prevNx: self._dueno(deviceId) || undefined, ts: Date.now(), tries: 0 };
    console.log('[JUMP] Puente: ' + kind + ' ' + msgId + ' (' + Math.round(data.length / 1024) + ' KB)' + (item.origin ? ' de ' + item.origin : '') + ' para ' + to + ' (salto ' + hp + ')');
    item._data = data;
    item.size = data.length;
    var datP = saveData(item, data);
    self._enqueue(item);
    item._saved = Promise.all([datP, item._saved]).then(function(r) { return !!(r[0] && r[1]); });
    item._saved.then(function(ok) {
      if (!ok) { self.seen.delete(key); console.warn('[JUMP] ' + msgId + ' no quedó guardado en este puente: sin confirmar (quien lo manda lo reintenta)'); }
      fin(ok);
    });
    return true;
  }

  // ---------- envío dirigido (ack/kx de extremo a extremo) ----------
  sendRouted(obj) {
    var to = _nid(obj.to);
    if (!to) return;
    obj.to = to;
    var id = obj.msgId || (obj.type + ':' + Date.now());
    this._enqueue({ id: id, kind: 'pkt', reliable: false, dst: to, origin: this.me(), data: JSON.stringify(obj), prev: '', ts: Date.now(), tries: 0 });
  }

  // ---------- cola persistente ----------
  _enqueue(item) {
    var self = this;
    self.queue = self.queue.filter(function(q) { if (!sameSlot(q, item)) return true; if (q.ref && q.ref !== item.ref) self._drop(q); return false; }); // seguridad 07-12: un falso no sustituye al real
    // T-J1: cuota por vecino que lo trajo y por origen (solo lo de paso: lo propio no cuenta). Si se pasa, sale lo MÁS VIEJO de
    // ese mismo vecino/origen: quien llena la cola se estorba a sí mismo, no a los demás
    if (item.prev) {
      ['prev', 'origin'].forEach(function(f) {
        if (!item[f]) return;
        var mine = self.queue.filter(function(q) { return q.prev && q[f] === item[f]; });
        var bytes = mine.reduce(function(n, q) { return n + (q.size || 0); }, 0) + (item.size || 0);
        while (mine.length && (mine.length + 1 > QUEUE_PER_SOURCE || bytes > QUEUE_BYTES_PER_SOURCE)) {
          var old = mine.shift();
          bytes -= old.size || 0;
          console.warn('[JUMP] Cuota de puente de ' + (f === 'prev' ? 'un vecino' : 'un origen') + ' llena: se descarta ' + old.id);
          tirar(self, old); // F-114
        }
      });
    }
    self.queue.push(item);
    if (!hacerSitio(self, item, QUEUE_MAX)) { item._saved = Promise.resolve(false); return; } // F-114: no cabe: sin custodia, quien lo manda sigue con él
    var bytes = 0;
    self.queue.forEach(function(q) { bytes += q.size || 0; });
    while (bytes > QUEUE_MAX_BYTES) {
      var old = aTirar(self.queue.filter(function(q) { return q.size; }), item);
      if (!old || old === item) break;
      console.warn('[JUMP] Cola de puente llena: se descarta ' + old.id);
      bytes -= old.size;
      tirar(self, old);
    }
    item._saved = self._saveQueue(); // 07-12: true cuando la cola con él ya está en disco (de eso depende la custodia)
    self._trySend(item);
  }

  _drop(item) {
    if (!item) return;
    if (item.ref) { var pl = _plugin(); if (pl && typeof pl.deleteFile === 'function') pl.deleteFile({ filename: item.ref }).catch(function() {}); }
  }

  _remove(item) {
    this.queue = this.queue.filter(function(q) { return q !== item; });
    this._drop(item);
    this._saveQueue();
  }

  _flushQueue() {
    var self = this, now = Date.now();
    textosPrimero(self.queue).forEach(function(item) { // F-41
      if (now - item.ts > QUEUE_MAX_AGE_MS) { console.warn('[JUMP] Caducado sin entregar: ' + item.id); self._remove(item); return; }
      self._trySend(item);
    });
  }

  _trySend(item) {
    var self = this;
    var ack = self.ble && self.ble.ackSystem;
    var sk = item.kind + ':' + item.id + ':' + item.dst;
    if (self._sending.has(sk) || !ack) return;
    var hop = self.nextHop(item.dst, { files: item.kind === 'file' }) || self._pasoVuelta(item);
    // Sin camino: si está a la vista, conectar; si no, buscarlo (con espera creciente) y reintentar
    if (!hop) {
      if (self._frena(item.origin === self.me() ? 'buscar' : 'ajeno', item.dst)) return; // F-210
      if (self._seenRecently(item.dst)) self._connectNearby(item.dst);
      else if (item.origin === self.me() || self.canRelay()) self.discover(item.dst, false, item.origin !== self.me());
      return;
    }
    if (self._vuelveAtras(item, hop)) return; // evita bucles con rutas viejas
    hop = self._saltoHop(item, hop); if (!hop || self._pasoSella(item, hop)) return; // F-150, F-120
    var btHop = !/^(lan|net)/i.test(String(hop.deviceId));
    // 3058 (diagnóstico del dueño 13-11 07:28): en llamada, lo que este teléfono guarda para otro (custodia) no sale por Bluetooth
    // hasta colgar (la radio es de la llamada; al colgar ble_messages._afterCallRadio vacía la cola)
    if (btHop && self.ble && (typeof self.ble._callUsesBle === 'function' ? self.ble._callUsesBle() : (typeof self.ble._callBusy === 'function' && self.ble._callBusy()))) { // 3097: solo si la llamada va por Bluetooth
      if (!self._callHoldSaid) { self._callHoldSaid = true; console.log('[JUMP] En llamada: lo guardado para otros espera a colgar para salir por Bluetooth'); }
      return;
    }
    self._callHoldSaid = false;
    // 3058: el vivo le reenviaba a la tablet (app dormida, lejos) lo guardado cada 15–30 s, 5 intentos cada vez. Tras un fallo por
    // ese mismo camino (destino + siguiente teléfono) se espera 15 s, 30, 60… hasta 2 min; un camino nuevo se prueba al momento
    var fk = item.dst + '|' + _mac(hop.deviceId), fw = self._hopFail && self._hopFail.get(fk);
    if (self._frenaCola(item, hop, fw)) return; // F-210
    var turno = self._turno(item, hop); if (turno === 'no') return; // la espera de este mensaje, además de la del camino (ble_relay_espera.js)
    if (fw && fw.at > Date.now()) { clearTimeout(fw.timer); self._hopFail.delete(fk); fw = null; } // la hora del teléfono se atrasó
    if (turno !== 'ya' && fw && Date.now() < fw.until) {
      if (!fw.timer) fw.timer = setTimeout(function() { fw.timer = null; self._flushQueue(); }, fw.until - Date.now() + 50);
      return;
    }
    // 3239 (diagnóstico del dueño 18-11 11:43: 50 paquetes de respaldo a la vez hacia el mismo siguiente teléfono, sin confirmar y repetidos cada
    // ~2 s: la radio saturada): van como mucho HOP_MAX_PAR a la vez; el resto espera su turno
    // F-41: los archivos por Bluetooth, HOP_MAX_FILES a la vez (con 25 saliendo juntos, un texto esperaba 9 s y las ventanas caducaban)
    var bk = _mac(hop.deviceId), arch = item.kind === 'file' && btHop, tope = arch ? HOP_MAX_FILES : (item.kind === 'pkt' && item.reliable ? HOP_MAX_PAR : 0), hk = bk + (arch ? '|f' : '');
    self._hopBusy = self._hopBusy || new Map();
    if (tope && (self._hopBusy.get(hk) || 0) >= tope) return;
    if (tope) self._hopBusy.set(hk, (self._hopBusy.get(hk) || 0) + 1);
    var release = function() {
      if (!tope) return;
      var n = (self._hopBusy.get(hk) || 1) - 1; if (n > 0) self._hopBusy.set(hk, n); else self._hopBusy.delete(hk);
      setTimeout(function() { self._flushQueue(); }, 0); // el siguiente de la cola
    };
    self._touch(hop.deviceId);
    self._sending.add(sk);
    item.tries++; dadoA(item, hop.deviceId); var t0 = Date.now(); // 09-12: cuándo salió (los que ya iban en vuelo cuando otro falló no suben la espera)
    var p;
    if (item.kind === 'pkt') {
      // 3354: por internet el relé ya guarda el paquete: UN envío y se espera la confirmación 8 s; por Bluetooth/Wi-Fi, 1 reintento a los
      // 3 s. Si no confirma, el calendario del puente (_hopFail: 15 s, 30 s… hasta 10 min) decide cuándo otra vez (antes: 5 seguidos)
      p = item.reliable ? ack.sendRawWithRetry(hop.deviceId, item.data, item.id, _isNetDev(hop.deviceId) ? { maxRetries: 0, ackWaitMs: 8000 } : { maxRetries: 1, ackWaitMs: 3000 })
        : self.ble._sendMessageNative(hop.deviceId, item.data, null);
    } else {
      p = self._loadData(item).then(function(data) {
        if (!data) throw new Error('datos perdidos');
        return ack.forwardStream(hop.deviceId, item.id, data, item.meta, item.kind);
      });
    }
    p.then(function() {
      release();
      self._sending.delete(sk);
      if (self._hopFail && self._hopFail.size) { var lib = 0; self._hopFail.forEach(function(w, k) { if (k === fk || k.slice(k.lastIndexOf('|') + 1) === bk) { clearTimeout(w.timer); self._hopFail.delete(k); if (k !== fk) lib++; } }); if (lib) setTimeout(function() { self._flushQueue(); }, 0); } // 09-12: entregar por este teléfono libera sus esperas (todo destino)
      if (!hop.direct && hop.via) self.routeOk(item.dst, hop.via); self._saltoPresto(item); // seguridad 07-12; F-150
      console.log('[JUMP] Reenviado ' + item.kind + ' ' + item.id + ' hacia ' + item.dst + (hop.direct ? ' (directo)' : ' por ' + hop.via));
      self._remove(item);
    }).catch(function(e) {
      release();
      self._sending.delete(sk);
      if (e && e.message === 'datos perdidos') { self._remove(item); return; }
      yieldVariant(self.queue, item); // seguridad 07-12: otra variante del mismo msgId (p. ej. la real tras una falsa) va primero
      var f = null, suya = 0;
      if (item.kind !== 'pkt' || item.reliable) {
        suya = self._turnoFalla(item, hop);
        self._hopFail = self._hopFail || new Map();
        f = self._hopFail.get(fk) || { n: 0, until: 0, timer: null, at: 0 };
        // 09-12: los que iban en vuelo y fallan juntos (radio saturada) son UN fallo; antes cada uno subía la espera (15 → 30 → 60 s)
        if (!(f.at && t0 < f.at)) { f.n++; f.until = Date.now() + _hopFailWaitMs(f.n); f.at = Date.now(); } // diag. 3290: at = última SUBIDA (tandas intercaladas no la subían)
        self._hopFail.set(fk, f);
        if (self._hopFail.size > 200) self._hopFail.delete(self._hopFail.keys().next().value);
        if (!hop.direct && hop.via) self.routeFailed(item.dst, hop.via); // seguridad 07-12: ruta que no entrega → otra / difusión
      }
      console.warn('[JUMP] No se pudo reenviar ' + item.id + ': ' + (e && e.message) + ' (queda en espera' + (f ? '; por este camino otra vez en ' + Math.round(Math.max(f.until - Date.now(), suya) / 1000) + ' s' : '') + ')');
    });
  }

  // ---------- vecindario (escaneo, sin conectarse) ----------
  noteSeen(nexoId, deviceId, rssi) {
    var nx = _nid(nexoId);
    if (!_isNx(nx) || nx === this.me() || !deviceId) return;
    var had = this.nearby.has(nx);
    setTope(this.nearby, nx, { deviceId: deviceId, ts: Date.now(), rssi: typeof rssi === 'number' ? rssi : -100 }, NEARBY_MAX, esContacto, this); // S13 P-11: tope global
    // ¿Alguien esperaba camino hacia este teléfono?
    if (!had) { this._connectNearbyIfWanted(nx); this.copiasVe(deviceId, '', nx); }
  }

  // Ronda 2755: NEXO con código rotativo que no es de un contacto. Si es el de un destino buscado ('dk'), es él.
  noteAnon(deviceId, tok, rssi) {
    if (!deviceId || !tok) return;
    var now = Date.now(), m = _mac(deviceId);
    if (anonAlreadyKnown(this, m, deviceId, rssi)) return; // 3303: ya dijo quién es: sin volver a sondearlo
    anonPut(this, m, { deviceId: deviceId, tok: tok, ts: now, rssi: typeof rssi === 'number' ? rssi : -100 }, now); // EDC: con tope
    var w = this.wantTok.get(tok);
    if (w && now - w.ts < DISCOVER_WAIT_MS * 2) this.noteSeen(w.nx, deviceId, rssi); else this.copiasVe(deviceId, tok, '');
  }

  // Al conectar (kx) se sabe quién era un anónimo
  identify(deviceId, nexoId) {
    var nx = _nid(nexoId), m = _mac(deviceId);
    if (!_isNx(nx) || !m) return;
    this._pasoEs(deviceId, nx); // F-120
    var a = this.anon.get(m);
    var t = this.transient.get('anon:' + m);
    if (t) { this.transient.delete('anon:' + m); t.idAt = Date.now(); if (!this._isContact(nx)) this.transient.set(nx, t); }
    if (a) { this.anon.delete(m); this.noteSeen(nx, deviceId, a.rssi); }
    anonIdentified(this, deviceId, nx, !!t); // 3303
  }

  // 3012: cuántas conexiones de paso a la vez (más con «Agregar» abierto)
  _transientCap() {
    var self = this, ble = self.ble;
    if (!(ble && Date.now() < (ble._visibleUntil || 0))) return MAX_TRANSIENT;
    // Los teléfonos aguantan pocas conexiones Bluetooth a la vez (~7): las de paso extra salen de lo que dejan libres las
    // conexiones con los contactos (con muchos contactos conectados queda como antes, 3)
    var own = 0, tdev = new Set(), now = Date.now();
    self.transient.forEach(function(t) { if (t && t.deviceId) tdev.add(_mac(t.deviceId)); });
    if (ble._deviceStates && typeof ble._deviceStates.forEach === 'function') ble._deviceStates.forEach(function(v, dev) {
      if (/^(lan|net)/i.test(String(dev)) || !(v && (v.state === 'ready_to_chat' || v.state === 'notifications_ready'))) return;
      // (una de paso que se acaba de cerrar sigue «lista» un instante mientras se desconecta: no es de un contacto)
      if (!tdev.has(_mac(dev)) && !(self._closedT && now - (self._closedT.get(_mac(dev)) || 0) < 3000)) own++;
    });
    return Math.max(MAX_TRANSIENT, Math.min(MAX_TRANSIENT_ADD, BLE_LINKS_BUDGET - own));
  }
  // 3012: se le preguntó «quién eres» a un anónimo por esta conexión (para soltarlo si no contesta: _closeIdleTransient)
  noteAsked(deviceId) {
    var t = this.transient.get('anon:' + _mac(deviceId));
    if (t && !t.asked) t.asked = Date.now();
  }

  // 3024: ¿se puede intentar una conexión «de paso» ahora? / se va a intentar (espera por fallos): ble_relay_pass.js
  _passOk(deviceId, rssi, nx) { return passOk(this, deviceId, rssi, nx); }
  _passTry(deviceId, nx) { return passTry(this, deviceId, nx); }

  // forJump (3024): la conexión es para buscar un puente Jump → se aplican el umbral de señal y la espera por fallos. «Agregar»
  // (ble_privacy) NO los usa: regla del dueño 11-11, todo NEXO cercano sale al instante.
  _connectAnon(deviceId, forJump) {
    var self = this, ble = self.ble, key = 'anon:' + _mac(deviceId);
    if (!deviceId || !ble || !ble.nativePlugin || self._isReady(deviceId)) return false;
    var t = self.transient.get(key);
    if (passEnCurso(self, t)) return true;
    var aRec = self.anon.get(_mac(deviceId));
    if (forJump && (!self._passOk(deviceId, aRec && aRec.rssi) || self._repetido(aRec))) return false; // 3024, F-210
    if (t) self.transient.delete(key);
    var cap = self._transientCap();
    if (self.transient.size >= cap) self._closeIdleTransient(true);
    if (self.transient.size >= cap || (forJump && !self._passTry(deviceId))) return false; // F-31: el intento se apunta solo si de verdad se pide (antes, un tope lleno lo contaba)
    self.transient.set(key, { deviceId: deviceId, tok: aRec && aRec.tok, since: Date.now(), lastUse: Date.now() });
    noteProbe(self, _mac(deviceId)); // 3332
    console.log('[JUMP] Conectando con un NEXO anónimo (de paso) para saber quién es');
    ble._linkPassWant(deviceId, !forJump); // paso 3: se PIDE la conexión de paso; la abre el nativo (si cabe y nadie con prisa espera)
    return true;
  }

  // Códigos de ahora de un contacto (para el 'rq'); [] si no lo es o no hay clave
  _dstTokens(d) {
    var ble = this.ble, book = ble && ble._ridBook;
    var c = (ble && typeof ble.getBLEContacts === 'function' ? ble.getBLEContacts() : []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === d; });
    if (!book || !c || !c.publicKey) return Promise.resolve([]);
    return book.tokensFor(c).catch(function() { return []; });
  }

  _seenRecently(nx, maxAge) {
    var n = this.nearby.get(_nid(nx));
    return (n && Date.now() - n.ts < (maxAge || NEARBY_TTL_MS)) ? n : null;
  }

  _isContact(nx) {
    var cs = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [];
    nx = _nid(nx);
    return cs.some(function(c) { return _nid(c.nexoId || c.deviceUUID) === nx; });
  }

  // Escaneo corto (filtrado a NEXO con la pantalla apagada). Resuelve al terminar.
  _scan() {
    var self = this, ble = self.ble;
    if (Date.now() - self._lastScanAt < SCAN_FRESH_MS) return Promise.resolve(false);
    self._lastScanAt = Date.now();
    if (!ble || typeof ble._autoScanForKnownContacts !== 'function') return Promise.resolve(false);
    ble._relayScan = true;
    ble._autoScanForKnownContacts({ filtered: true, who: 'puente' }); // M1c paso B: lo pide como «puente» (ScanPlan: 4 s, como mucho 1 cada 30 s)
    return new Promise(function(r) { setTimeout(function() { ble._relayScan = false; r(true); }, SCAN_MS); });
  }

  // ---------- conexiones de paso (teléfonos que no son contactos) ----------
  _connect(nx, deviceId) {
    var self = this, ble = self.ble;
    if (!deviceId || !ble || !ble.nativePlugin) return false;
    self._pasoPista(nx, deviceId); // F-120
    // 08-12 (CI 3250): «ya enlazado» = por radio; su enlace por internet (que sigue «listo» 5 s tras caerse el mío) no es una conexión
    if (self._isReady(deviceId) || (self.neighbors.has(nx) && !_isNetDev(self.neighbors.get(nx)))) return true;
    // #dueño 02-11 (D1): ¿ya hay un connect a este nx en vuelo (dentro de la ventana)? No repetir (evita la tormenta de
    // connectToDevice en cada tick de re-búsqueda). Pasada la ventana, si sigue sin conectar, se reintenta.
    var cAt = self._connecting.get(nx);
    if (cAt && Date.now() - cAt < CONNECT_DEDUP_MS) return true;
    if (llenoProtegido(self._connecting, nx, MAPAS_MAX.conn, connFresco)) return false; // S26-mapas: 100 connects frescos: no se echa uno en vuelo (sin doble conexión); se reintenta
    var isContact = self._isContact(nx);
    // 3033: un contacto con el Bluetooth en pausa (GATT roto, no_service repetido) tampoco se reconecta por aquí
    if (isContact && typeof ble.btPaused === 'function' && ble.btPaused(nx)) return false;
    if (!isContact) {
      var t = self.transient.get(nx);
      if (passEnCurso(self, t)) return true; // conectando (F-31: el nativo tarda hasta 24 s)
      var nRec = self.nearby.get(nx);
      if (!self._passOk(deviceId, nRec && nRec.rssi, nx)) return false; // 3024
      if (t) self.transient.delete(nx);
      if (self.transient.size >= MAX_TRANSIENT) self._closeIdleTransient(true);
      if (self.transient.size >= MAX_TRANSIENT) return false; // (el tope general de enlaces lo aplica el nativo: paso 3)
      // 3072: el intento se apunta solo si de verdad se conecta (antes, sin hueco, contaba igual y a la siguiente vuelta ese
      // teléfono quedaba castigado 1 min: el puente en cadena no llegaba al candidato bueno)
      if (!self._passTry(deviceId, nx)) return false;
      self.transient.set(nx, { deviceId: deviceId, since: Date.now(), lastUse: Date.now() });
    }
    setTope(self._connecting, nx, Date.now(), MAPAS_MAX.conn, connFresco); // S26-mapas // #D1: marcar connect en vuelo (dedup); se reintenta pasada la ventana
    console.log('[JUMP] Conectando con ' + nx + (isContact ? '' : ' (no es contacto, de paso)'));
    // paso 3: un contacto se pide por su NEXO ID (el nativo lo llama si está cerca); quien no lo es, como conexión de paso por dirección
    if (isContact) ble._wantLink(nx, { why: 'puente' }); else ble._linkPassWant(deviceId);
    return true;
  }

  _touch(deviceId) {
    var nx = _nid(this.ble && this.ble._macToNexoId && this.ble._macToNexoId.get(_mac(deviceId)));
    var t = nx && this.transient.get(nx);
    if (t) t.lastUse = Date.now(); else this._pasoToca(deviceId); // F-120
  }

  _closeIdleTransient(force) {
    var self = this, now = Date.now();
    var list = Array.from(self.transient.entries()).sort(function(a, b) { return a[1].lastUse - b[1].lastUse; });
    var cap = self._transientCap(), addOpen = !!(self.ble && now < (self.ble._visibleUntil || 0));
    list.forEach(function(e) {
      var nx = e[0], t = e[1];
      // 3012: un anónimo al que ya se le preguntó quién es y no contestó (su app duerme): suelta el hueco para el siguiente
      var mute = force && self.transient.size >= cap && nx.indexOf('anon:') === 0 && t.asked && now - t.asked > ANON_NO_ANSWER_MS;
      // 3012: uno que se agregó como contacto después de identificarse ya no es «de paso»: su conexión no se cierra por aquí
      if (nx.indexOf('anon:') !== 0 && self._isContact(nx)) { self.transient.delete(nx); return; }
      // 24-11: un «anónimo» cuya dirección ya es de un contacto (se identificó sin pasar por identify) tampoco es de paso
      if (nx.indexOf('anon:') === 0) {
        // ESPERAS ETERNAS (diag. S24 04-12 19:13/21:04/22:10: «el JS corta enlaces ? que el nativo tenía vivos», ×5/×2/×2 al VOLVER):
        // la marca «de paso» es de la app; quién es de verdad esa dirección lo sabe el NATIVO (la prueba de vida firmada la identifica
        // aunque la app esté dormida y no llegue a leer su kx). Con la app dormida esta vuelta no corría y al volver soltaba de golpe,
        // «sin uso», enlaces que ya eran de contactos. Se mira primero la foto del nativo.
        var mapped = _nid((self.ble && self.ble._macToNexoId && self.ble._macToNexoId.get(_mac(t.deviceId))) || self._nativeOwner(t.deviceId));
        if (_isNx(mapped) && self._isContact(mapped)) {
          self.transient.delete(nx);
          // 3332: si ese contacto ya tiene otro enlace listo, esta conexión de paso sobra: se cierra (antes quedaba como repetido)
          if (otherReadyLink(self, mapped, _mac(t.deviceId))) anonIdentified(self, t.deviceId, mapped, true);
          return;
        }
      }
      // Si algo de la cola va por él, se mantiene
      var busy = self.queue.some(function(q) { var r = self.routes.get(q.dst); return q.dst === nx || (r && (r.via === nx || r.via === self._pasoN(t.deviceId))); });
      // 13-11 (puente a internet, parte 2): un NEXO de paso que nos presta su internet tampoco se cierra
      try { var gw = self.ble && self.ble.net && self.ble.net.gw; if (!busy && gw && typeof gw.isBridge === 'function' && gw.isBridge(nx)) busy = true; } catch (e) {}
      // 3012 (regla del dueño: todo NEXO cercano sale al instante, también con MUCHOS cerca): con «Agregar» abierto y sin hueco,
      // uno que YA dijo quién es (está en la lista con su nombre) suelta su conexión para el siguiente; al tocar «+» se reconecta
      var known = force && addOpen && !busy && self.transient.size >= cap && t.idAt && now - t.idAt > ANON_KNOWN_HOLD_MS;
      if (!mute && !known && now - t.lastUse < TRANSIENT_IDLE_MS && !(force && self.transient.size >= cap && now - t.lastUse > 10000)) return;
      if (busy && !force) return;
      self.transient.delete(nx);
      self._closedT = self._closedT || new Map();
      self._closedT.set(_mac(t.deviceId), now); if (self._closedT.size > 100) self._closedT.delete(self._closedT.keys().next().value);
      console.log('[JUMP] Cierro conexión de paso con ' + nx + ' (sin uso)');
      if (self.ble) self.ble._linkPassDrop(t.deviceId, 'sin_uso');
    });
  }

  // De quién es esa dirección según la foto del nativo (LinkHost): '' si para él sigue sin dueño
  _nativeOwner(deviceId) {
    var ble = this.ble;
    try { return (ble && typeof ble._linkMacOwner === 'function' && ble._linkMacOwner(deviceId)) || ''; } catch (e) { return ''; }
  }

  // 3072 (puente en cadena): suelta la conexión de paso con un NEXO que no contestó (dormido) para que el hueco lo use el siguiente
  // candidato; no si algo de la cola va por él o si ya hace de puente
  releaseTransient(nx, why) {
    var self = this, t = self.transient.get(nx);
    if (!t) return false;
    // un «anónimo» que el nativo ya identificó como contacto no es de paso: es SU enlace (no se suelta por aquí)
    var own = nx.indexOf('anon:') === 0 ? _nid(self._nativeOwner(t.deviceId)) : '';
    if (_isNx(own) && self._isContact(own)) { self.transient.delete(nx); return false; }
    var busy = self.queue.some(function(q) { var r = self.routes.get(q.dst); return q.dst === nx || (r && (r.via === nx || r.via === self._pasoN(t.deviceId))); });
    try { var gw = self.ble && self.ble.net && self.ble.net.gw; if (gw && typeof gw.isBridge === 'function' && gw.isBridge(nx)) busy = true; } catch (e) {}
    if (busy) return false;
    self.transient.delete(nx);
    self._closedT = self._closedT || new Map();
    self._closedT.set(_mac(t.deviceId), Date.now()); if (self._closedT.size > 100) self._closedT.delete(self._closedT.keys().next().value);
    console.log('[JUMP] Cierro conexión de paso con ' + nx + (why ? ' (' + why + ')' : ''));
    if (self.ble) self.ble._linkPassDrop(t.deviceId, why || 'sin_uso');
    return true;
  }

  _connectNearby(dst) {
    var nx = _nid(dst);
    var n = this._seenRecently(nx);
    if (n) this._connect(nx, n.deviceId);
  }

  _connectNearbyIfWanted(nx) {
    var self = this;
    var wanted = self.queue.some(function(q) { return q.dst === nx; });
    self.discoveries.forEach(function(d) { if (d.dst === nx) wanted = true; });
    if (wanted && !self._frenaPara(nx)) self._connectNearby(nx);
  }

  // ---------- búsqueda de camino bajo demanda ----------
  // Llamar cuando un mensaje propio no tiene enlace directo ni ruta
  // notMine: se busca para un paquete ajeno que llevo (Jump), no para uno mío
  discover(dst, force, notMine) {
    var self = this, d = _nid(dst), now = Date.now();
    if (!_isNx(d) || d === self.me()) return;
    if (self.nextHop(d) || self._frena(notMine ? 'ajeno' : 'buscar', d)) return; // F-210: en llamada, lo viejo y lo de otros espera a colgar
    if (!notMine) self.needAt = now; // puente a internet (gw_link): hay algo mío sin camino → buscar puente también entre desconocidos
    // Visto hace nada: lo más cercano es ir directo; si en 8 s no hay enlace, se busca puente
    if (!force && self._seenRecently(d, NEARBY_FRESH_MS)) {
      self._connectNearby(d);
      if (!self._directTry) self._directTry = {};
      if (!self._directTry[d]) {
        self._directTry[d] = setTimeout(function() { delete self._directTry[d]; if (!self.nextHop(d)) self.discover(d, true); }, 8000);
      }
      return;
    }
    var dEnt = self._discoverAt.get(d) || {}, urge = !notMine && self._urge(d), wait = urge ? URGE_MS : (dEnt.wait || DISCOVER_THROTTLE_MS); // F-210
    if (now - (dEnt.ts || 0) < wait) return;
    var nwait = urge ? DISCOVER_THROTTLE_MS : Math.min(600000, wait * 2); // espera creciente sin camino (45 s…10 min)
    if (!self._discoverAt.has(d) && self._discoverAt.size >= MAPAS_MAX.disc) { var _full = true, _mx = DISCOVER_THROTTLE_MS; self._discoverAt.forEach(function(v) { if (now - v.ts >= v.wait) _full = false; if (v.wait > _mx) _mx = v.wait; }); if (_full) nwait = Math.min(600000, _mx); } // S26-mapas m1: mapa lleno y todo en espera: se busca UNA vez (lo propio nunca se salta) y entra con la espera más larga vista
    setTope(self._discoverAt, d, { ts: now, wait: nwait }, MAPAS_MAX.disc, function(k, v) { return now - v.ts < v.wait; }); // S26-mapas: expulsada = se olvida el freno y se busca de nuevo (sin ruta), nunca a medias
    var id = 'q' + now.toString(36) + Math.random().toString(36).substr(2, 5);
    var disc = { dst: d, ts: now, sent: new Set(), ttl: MAX_HOPS - 1, path: [_pathTag(id, self.me())] };
    setTope(self.discoveries, id, disc, DISC_MAX); // S13 P-11
    self._rqSeenAdd(id);
    juntaLinea('[JUMP] Buscando camino hacia ', d);
    // Ronda 2755: con sus códigos de ahora ('dk') un puente que no lo conoce lo reconoce al escanear
    self._dstTokens(d).then(function(dk) {
      if (dk.length) { disc.dk = dk; dk.forEach(function(t) { setTope(self.wantTok, t, { nx: d, ts: Date.now() }, MAPAS_MAX.want); }); }
      self._scan().then(function() { self._spreadRq(id, disc); });
      // Vecinos ya conectados: sin esperar al escaneo
      self._spreadRq(id, disc, true);
    });
  }

  // Pregunta a vecinos conectados que entienden Jump y, si hace falta, conecta con cercanos
  _spreadRq(id, disc, connectedOnly) {
    var self = this;
    if (!self.discoveries.has(id) && !self.rqFrom.has(id)) return;
    // ¿El destino está a la vista? Conectar directo (no hace falta puente). F-210: en llamada, solo a los ya conectados
    if (self._frena(self.rqFrom.has(id) ? 'ajeno' : 'buscar', disc.dst)) connectedOnly = true; else if (self._seenRecently(disc.dst)) { self._connectNearby(disc.dst); }
    self._pasoMarcaTodos(); self.neighbors = self._computeNeighbors(); // F-120
    self.neighbors.forEach(function(dev, nx) { if (!_inPath(disc.path, id, nx)) self._sendRq(id, disc, nx, dev); });
    if (connectedOnly) return;
    var cands = [];
    self.nearby.forEach(function(n, nx) {
      if (nx === disc.dst || _inPath(disc.path, id, nx) || self.neighbors.has(nx) || Date.now() - n.ts > NEARBY_TTL_MS) return;
      if (!self._passOk(n.deviceId, n.rssi, nx)) return; // 3024: ni lejísimos ni en espera por fallos (conocidos también)
      cands.push({ nx: nx, n: n });
    });
    cands.sort(function(a, b) { return b.n.rssi - a.n.rssi; });
    cands.slice(0, MAX_TRANSIENT).forEach(function(c) { self._connect(c.nx, c.n.deviceId); });
    // Ronda 2755: NEXO anónimos (código rotativo): de paso, para saber quién es y preguntarle
    var anon = [];
    self.anon.forEach(function(a) { if (Date.now() - a.ts <= NEARBY_TTL_MS && !self._isReady(a.deviceId) && self._passOk(a.deviceId, a.rssi)) anon.push(a); });
    anon.sort(function(a, b) { return b.rssi - a.rssi; });
    self._unoPorCodigo(anon).slice(0, Math.max(0, MAX_TRANSIENT - cands.length)).forEach(function(a) { self._connectAnon(a.deviceId, true); });
  }

  _sendRq(id, disc, nx, dev) {
    var self = this;
    if (!self._entiende(nx) || disc.sent.has(nx) || nx === disc.dst || _inPath(disc.path, id, nx)) return;
    var z = self.esPaso(dev); if (z) { self._pasoRq(id, disc, dev, z, _pathTag(id, self.me())); return; } // F-120
    disc.sent.add(nx);
    self._touch(dev);
    var pkt = { v: 1, type: 'rq', id: id, from: self.me(), dst: disc.dst, ttl: disc.ttl, path: disc.path };
    if (disc.dk) pkt.dk = disc.dk;
    self.ble._sendMessageNative(dev, JSON.stringify(pkt), null).catch(function() {});
  }

  _handleRq(p, deviceId) {
    var self = this, me = self.me(), now = Date.now();
    var id = String(p.id || ''), d = _nid(p.dst), from = _nid(p.from);
    if (!id || !_isNx(d) || self._rqSeenHas(id)) return;
    if (!self._rqRateOk(deviceId)) { if (!self._rqRateSaid || now - self._rqRateSaid > 60000) { self._rqRateSaid = now; console.warn('[JUMP] Demasiadas búsquedas desde un mismo enlace: se ignoran este minuto'); } return; } // T-J1
    self._rqSeenAdd(id);
    self._touch(deviceId);
    var pa = p.pa === 1; if (pa) self.pasoMarca(deviceId); // F-120: no sabe quién soy ni me lo pregunta
    if (from && !pa) setAddTope(self.capable, from, MAPAS_MAX.capable, esContacto, self);
    if (d !== me && !self.canRelay()) return; // batería baja: no hago de puente
    setTope(self.rqFrom, id, { deviceId: deviceId, ts: now, pa: pa }, RQFROM_MAX); // S13 P-11
    // Ronda 2755: códigos del destino ('dk'): ¿alguno de los anónimos que veo es él?
    var dk = Array.isArray(p.dk) ? p.dk.filter(function(t) { return typeof t === 'string' && /^R[a-z2-7]{9}$/.test(t); }).slice(0, 3) : [];
    dk.forEach(function(t) {
      setTope(self.wantTok, t, { nx: d, ts: now }, MAPAS_MAX.want);
      self.anon.forEach(function(a) { if (a.tok === t && now - a.ts <= NEARBY_FRESH_MS) self.noteSeen(d, a.deviceId, a.rssi); });
    });
    self.wantTok.forEach(function(w, t) { if (now - w.ts > DISCOVER_WAIT_MS * 2) self.wantTok.delete(t); });
    var pasados = (Array.isArray(p.path) ? p.path : []).map(_nid).concat(from, _nid(self._dueno(deviceId))), hops = d === me && (pa || self.esPaso(deviceId)) ? 1 : self._distanceTo(d, id, pasados); // F-120: a quien no me conoce, «llego a él», no «soy yo»
    if (hops !== null) { self._sendRp(id, d, hops, deviceId, pa); return; }
    var ttl = Math.min(Number(p.ttl) || 0, MAX_HOPS - 1); // T-J1: un ttl enorme no hace búsquedas sin fin
    if (ttl <= 1) return;
    var path = pasados.slice(0, -2).concat([_pathTag(id, me)]).slice(0, MAX_HOPS + 1);
    var disc = { dst: d, ts: now, sent: new Set(), ttl: ttl - 1, path: path };
    if (dk.length) disc.dk = dk;
    // Escanear (si hace falta) por si el destino está cerca de aquí; si no, preguntar más allá
    (self._frenaPara(d, true) ? Promise.resolve() : self._scan()).then(function() {
      var h = self._distanceTo(d, id, pasados);
      if (h !== null) { self._sendRp(id, d, h, deviceId, pa); return; }
      setTope(self.discoveries, id, disc, DISC_MAX);
      self._spreadRq(id, disc);
    });
    setTope(self.discoveries, id, disc, DISC_MAX);
    self._spreadRq(id, disc, true);
  }

  // Saltos desde aquí hasta d (null si no se sabe, o si el camino vuelve por quien pregunta: me mandaría lo que solo puedo devolverle)
  _distanceTo(d, id, pasados) {
    var me = this.me();
    if (d === me) return 0;
    var h = this.nextHop(d);
    if (h && !(pasados && h.via && _inPath(pasados, id, h.via)) && this._sinRoaming({ [d]: 1 })[d]) return h.hops; // F-150
    if (this._seenRecently(d, NEARBY_FRESH_MS) && !this._frenaPara(d, true)) {
      // A la vista hace nada: ruta "cercana" (se conecta al usarla)
      setTope(this.routes, d, { via: d, hops: 1, ts: Date.now(), nearby: true }, MAPAS_MAX.routes, esContacto, this);
      return 1;
    }
    return null;
  }

  _sendRp(id, d, hops, deviceId, pa) {
    var pkt = { v: 1, type: 'rp', id: id, from: pa ? this._pasoYo(deviceId) : this.me(), dst: d, hops: hops, pa: pa ? 1 : undefined, i: this._porNet({ [d]: 1 }).length ? 1 : undefined };
    this._touch(deviceId);
    this.ble._sendMessageNative(deviceId, JSON.stringify(pkt), null).catch(function() {});
  }

  _handleRp(p, deviceId) {
    var self = this, now = Date.now();
    var id = String(p.id || ''), d = _nid(p.dst), via = _nid(p.from), hops = (Number(p.hops) || 0) + 1;
    via = self._pasoN(deviceId) || (p.pa === 1 && self._dueno(deviceId)) || via; // F-120: contestado de paso: cuenta el enlace, no lo que diga
    if (!id || !_isNx(d) || !_isNx(via) || hops > MAX_HOPS) return;
    if (self._dueno(deviceId) !== via) return; // seguridad 07-12: «from» en claro: del enlace de ese vecino (como «rt»)
    self._touch(deviceId); self.pasoSirvio(deviceId); // contestó: el enlace sirve
    setAddTope(self.capable, via, MAPAS_MAX.capable, esContacto, self);
    self.neighbors = self._computeNeighbors();
    if (!self.neighbors.has(via)) return;
    if (self.esPaso(deviceId) && !self.rqFrom.has(id) && !self.ble._sealKeyFor(d)) return; // F-120: sin con qué sellar no sirve, y taparía otra
    if (!self._rpPendiente(id, d, via, now)) return; // S13 (P-4, d1): rp solo como respuesta a un rq pendiente (ble_relay_rutas.js)
    var cur = self.routes.get(d);
    self._rtOffer(d, via, hops, now, undefined, p.i === 1); var pz = self._rtPlazo(cur && cur.via === via ? cur : null, now); // seguridad 07-12: alternativa si la ruta de ahora no entrega
    if (!cur || (cur.nearby && !self._seenRecently(d, NEARBY_FRESH_MS)) || hops < cur.hops || now - cur.ts > (cur.ttl || ROUTE_TTL_MS) || self._rtPenal(d, cur.via)) setTope(self.routes, d, { via: via, hops: hops, ts: pz.ts, net: p.i === 1, ttl: pz.ttl }, MAPAS_MAX.routes, esContacto, self);
    var back = self.rqFrom.get(id);
    if (self.discoveries.has(id) && !back) {
      console.log('[JUMP] Camino hacia ' + d + ': por ' + via + ' (' + hops + ' saltos)');
      if (self._discoverAt.has(d)) self._discoverAt.get(d).wait = 0; self.discoveries.delete(id);
      self._scheduleAdvertise(300);
      self._onReachChanged([d]);
      return;
    }
    self.discoveries.delete(id);
    if (back) { self.rqFrom.delete(id); self._sendRp(id, d, hops, back.deviceId, back.pa); }
  }

  // ---------- selector de camino ----------
  // Reglas del dueño: lo más cercano primero (menos exposición a terceros), con sentido común por
  // velocidad. Textos: directo → Jump. Archivos: directo → (Wi-Fi Direct / Wi-Fi, futuros) → Jump. Datos
  // móviles, último recurso (cuestan dinero). Devuelve { via: 'direct'|'jump'|'none', hops, etaS }.
  plan(dst, kind, bytes) {
    var h = this.nextHop(dst);
    if (h && h.direct) return { via: 'direct', hops: 1, etaS: Math.round((bytes || 0) / this.hopBps) };
    if (h) {
      var eta = Math.round((bytes || 0) / this.hopBps * h.hops);
      if (kind !== 'text' && eta > 120) console.log('[JUMP] ' + kind + ' por Jump (' + h.hops + ' saltos): ~' + Math.round(eta / 60) + ' min (no hay otro camino)');
      return { via: 'jump', hops: h.hops, etaS: eta };
    }
    return { via: 'none', hops: 0, etaS: null };
  }

  // Velocidad medida de un flujo terminado (bytes por segundo en un salto)
  noteSpeed(bytes, ms) {
    if (!(bytes > 20000) || !(ms > 0)) return;
    var bps = bytes * 1000 / ms;
    this.hopBps = Math.round(this.hopBps * 0.7 + bps * 0.3);
  }

  _loadData(item) { return loadData(item); }
  _saveQueue() { return saveQueue(this); } // → Promise<boolean> (ble_relay_store.js)
  _loadQueue() { loadQueue(this); }
}

Object.assign(BleRelay.prototype, RUTAS_CASTIGO, RQ_FRENO, PASO, SALTO_GW, COPIAS, BATERIA, FRENO, ESPERA);
export function createRelay(ble) { return new BleRelay(ble); }
