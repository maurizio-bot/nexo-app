// F-120: el puente entre desconocidos. Un enlace con un NEXO del que no sé quién es (código rotativo) sirve de camino con un nombre de paso: uno
// al azar por enlace para él y otro para mí, que duran lo que el enlace y no salen de aquí. No se le pregunta quién es ni se le dice quién soy.
// Métodos de BleRelay (Object.assign al prototipo). Por un enlace así solo sale lo mío en sobre sellado ('sx').
import { DISCOVER_WAIT_MS, PASO_AJENAS_H, PASO_AJENAS_ENLACE_H } from './ble_relay_conf.js';
import { passDone } from './ble_relay_pass.js';

var VUELTA_MS = 10 * 60000, VUELTA_MAX = 500, LISTO_MS = 600, OTRA_VEZ_MS = 3500, CUSTODIA_MS = 8000;
var SALTO = ['rk', 'rp', 'ack', 'acks', 'read_receipt', 'ping', 'pong', 'ni', 'ig']; // avisos entre los dos extremos del enlace: van con el nombre de paso
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _radio(d) { return !!d && !/^(lan|net|gw)/i.test(String(d)); }
function _azar(n) { var a = new Uint8Array(n), s = ''; crypto.getRandomValues(a); a.forEach(function(b) { s += '0123456789abcdefghijklmnopqrstuvwxyz'.charAt(b % 36); }); return s; }
function _nombres(d) { return { n: 'nx' + _azar(8), y: 'nx' + _azar(8), dev: d }; }
function _pon(map, k, v, max) { map.delete(k); map.set(k, v); while (map.size > max) map.delete(map.keys().next().value); }

export var PASO = {
  // Quién es de verdad el del otro lado, si se sabe (la app o el nativo)
  _duenoReal(deviceId) { var m = this.ble && this.ble._macToNexoId; return _nid((m && m.get(_mac(deviceId))) || this._nativeOwner(deviceId)); },
  // El enlace es de paso: { n: su nombre aquí, y: el mío para él } o null. Lo sigue siendo aunque el otro diga quién es sin que se le pregunte (una
  // versión anterior): deja de serlo si es de un contacto, o si alguno de los dos abrió «Agregar» y se dijeron quiénes son
  esPaso(deviceId) {
    var z = this._paso && this._paso.get(_mac(deviceId)), nx = z && !z.abierto && this._duenoReal(deviceId);
    return !z || z.abierto || (nx && (this._isContact(nx) || this._agregando())) ? null : z;
  },
  // Mi NEXO ID está a la vista de todos: «Agregar» abierto, o aún sin contactos
  _agregando() { var b = this.ble; return !!b && (typeof b._isVisible === 'function' ? b._isVisible() : Date.now() < (b._visibleUntil || 0)); },
  // Le estoy preguntando quién es por este enlace (Fénix, «Agregar»): su respuesta vale y la pregunta sale
  _preguntando(deviceId) {
    var b = this.ble || {}, m = _mac(deviceId), now = Date.now(), w = b._whoAsked && b._whoAsked.get(m);
    return now - ((b._idWant && b._idWant.get(m)) || 0) < 30000 || now - ((w && w.ts) || 0) < 30000;
  },
  // F-124: con internet prestado en marcha, que un desconocido pregunte quién soy no basta: solo «Agregar» o si se lo pregunté yo
  pasoCalla(deviceId) {
    var gw = this.ble && this.ble.net && this.ble.net.gw;
    return !!(gw && typeof gw.pasoEnMarcha === 'function' && gw.pasoEnMarcha(deviceId) && this.pasoGw(deviceId) && !this._agregando() && !this._preguntando(deviceId));
  },
  pasoAbre(deviceId) {
    var z = this._paso && this._paso.get(_mac(deviceId));
    if (!z || this.pasoCalla(deviceId)) return false;
    z.abierto = true;
    return true;
  },
  _pasoN(deviceId) { var z = this.esPaso(deviceId); return z ? z.n : ''; },
  _dueno(deviceId) { return this._pasoN(deviceId) || this._duenoReal(deviceId); },
  _esAlias(nx) { return !!(this._pasoAl && this._pasoAl.has(nx)); },
  pasoMarca(deviceId) {
    if (!_radio(deviceId) || !this._isReady(deviceId)) return null;
    if (this._paso && this._paso.has(_mac(deviceId))) return this.esPaso(deviceId);
    if (this._duenoReal(deviceId) || Date.now() - ((this.ble._whoIsAt && this.ble._whoIsAt.get(_mac(deviceId))) || 0) < 26000) return null; // _askWhoIs: puede ser un contacto, se está identificando
    this._paso = this._paso || new Map(); this._pasoAl = this._pasoAl || new Set();
    var z = (this._pasoDe && this._pasoDe.get(_mac(deviceId))) || _nombres(deviceId); this._paso.set(_mac(deviceId), z); this._pasoAl.add(z.n); this.capable.add(z.n);
    return z;
  },
  // F-124: con qué nombres se pide o se presta internet por este enlace; null = es de un contacto: mi NEXO ID. Un desconocido lo sigue siendo
  // aunque ya se sepa su ID o esté abierto «Agregar», y sus nombres no cambian a mitad. Sin enlace, unos que no se guardan: con ellos no sigue
  // nada de lo que hubiera abierto.
  pasoGw(deviceId) {
    var m = _mac(deviceId), nx = this._duenoReal(deviceId);
    if (!_radio(deviceId) || (nx && this._isContact(nx))) return null;
    this._pasoDe = this._pasoDe || new Map();
    if (!this._pasoDe.has(m)) {
      var z = (this._paso && this._paso.get(m)) || _nombres(deviceId);
      if (!this._isReady(deviceId)) return z;
      this._pasoDe.set(m, z);
    }
    return this._pasoDe.get(m);
  },
  // Quien está al otro lado DICE ser nx, sin probarlo (_linkClaim, kx). PORQUÉ: quien me eliminó sigue siendo mi contacto y ya no puede probarme
  // quién es; al buscar internet prestado su enlace se tomaba por el de un desconocido y lo mío para él dejaba de salir. Vale mientras dure el
  // enlace y no prueba nada: solo evita marcarlo de paso por buscar o preguntar. Si llega a prestarse internet por él, se marca (pasoPon).
  pasoDice(deviceId, nx) { if (_radio(deviceId)) _pon(this._dice = this._dice || new Map(), _mac(deviceId), { nx: _nid(nx), dev: deviceId, at: Date.now(), listo: this._isReady(deviceId) }, 200); },
  _diceSer(deviceId) { var d = this._dice && this._dice.get(_mac(deviceId)); return d ? d.nx : ''; },
  // Marcar de paso por buscar o prestar internet (gw_link.js)
  pasoMarcaGw(deviceId) { var nx = this._diceSer(deviceId); return nx && this._isContact(nx) ? null : this.pasoMarca(deviceId); },
  // Dijeron ser un contacto y en 26 s no lo probaron: también se les puede pedir internet, con otro nombre
  pasoDichos() {
    var self = this, l = [];
    if (self._dice) self._dice.forEach(function(d) { if (Date.now() - d.at > 26000 && self._isReady(d.dev) && !self._duenoReal(d.dev) && self._isContact(d.nx)) l.push(d.dev); });
    return l;
  },
  // Este enlace sirvió (contestó por él, me presta o le presto internet): el intento que lo abrió salió bien. PORQUÉ: un desconocido nunca dice
  // quién es, que era lo único que cerraba la cuenta (passDone), y al cortarse un momento se tomaba por fallido: 1, 2, 4… min sin volver a llamarlo.
  // El que conecta y no contesta nada sigue contando.
  pasoSirvio(deviceId) {
    var self = this, nx = this._duenoReal(deviceId);
    if (!this._isReady(deviceId)) return;
    _pon(this._pasoSi = this._pasoSi || new Map(), _mac(deviceId), Date.now(), 200); // F-160: sirvió ahora (passTry)
    if (!this._passFail) return;
    passDone(this, deviceId, nx);
    if (nx) this._passFail.forEach(function(f, k) { if (f.dev && self._duenoReal(f.dev) === nx) self._passFail.delete(k); }); // la misma persona por su otra dirección
  },
  // Por este enlace ya va internet prestado: queda marcado de paso, aunque se supiera su ID (Jump lo tenía apuntado con él)
  pasoPon(deviceId, z) {
    var m = _mac(deviceId), nx = this._duenoReal(deviceId), t = nx && this.transient.get(nx);
    if (this.esPaso(deviceId) === z || z.abierto || this._agregando() || !this._isReady(deviceId)) return;
    this._paso = this._paso || new Map(); this._pasoAl = this._pasoAl || new Set();
    this._paso.set(m, z); this._pasoAl.add(z.n); this.capable.add(z.n);
    if (t && _mac(t.deviceId) === m) { this.transient.delete(nx); this.transient.set('anon:' + m, t); z.hueco = 'anon:' + m; }
    if (nx) this.routes.forEach(function(r) { if (r.via === nx) r.via = z.n; });
    this.neighbors = this._computeNeighbors();
  },
  // Cómo está apuntada la conexión de quien aquí se llama `n` ('' si no es de paso)
  pasoHueco(n) {
    var self = this, k = '';
    [this._pasoDe, this._paso].forEach(function(l) { if (l) l.forEach(function(z, m) { if (z.n === n) { k = 'anon:' + m; if (!self.transient.has(k)) k = self._duenoReal(m) || k; } }); });
    return k;
  },
  // Con qué nombre contesto a quien preguntó de paso
  _pasoYo(deviceId) { var z = this._paso && this._paso.get(_mac(deviceId)); return z ? z.y : 'nx' + _azar(8); },
  // El enlace cayó: sus nombres no se usan nunca más
  _pasoLimpia() {
    var self = this;
    if (self._paso) self._paso.forEach(function(z, m) { if (!self._isReady(z.dev)) { if (z.hueco) self.transient.delete(z.hueco); self._paso.delete(m); self._pasoAl.delete(z.n); self.capable.delete(z.n); } });
    if (self._dice) self._dice.forEach(function(d, m) { if (self._isReady(d.dev)) d.listo = true; else if (d.listo || Date.now() - d.at > 30000) self._dice.delete(m); }); // pudo decirlo antes de quedar listo
    if (self._pasoDe) self._pasoDe.forEach(function(z, m) { if (!self._isReady(z.dev)) self._pasoDe.delete(m); });
    if (self._pista) self._pista.forEach(function(p, d) { if (!self._isReady(p.dev) && Date.now() - p.ts > DISCOVER_WAIT_MS) self._pista.delete(d); });
  },
  // Dijo quién es: lo que iba por su nombre de paso sigue por él
  _pasoEs(deviceId, nx) {
    var m = _mac(deviceId), z = this._paso && this._paso.get(m), gw = this.ble && this.ble.net && this.ble.net.gw;
    if (gw && typeof gw.identificado === 'function') setTimeout(function() { gw.identificado(deviceId); }, 0); // F-124: cuando ya esté apuntado de quién es
    if (!z || !(z.abierto || this._agregando() || this._isContact(nx))) return;
    this._paso.delete(m); this._pasoAl.delete(z.n); this.capable.delete(z.n); this.capable.add(nx);
    this.routes.forEach(function(r) { if (r.via === z.n) r.via = nx; });
    [this.discoveries, this.rpSeen].forEach(function(l) { if (l) l.forEach(function(d) { if (d.sent && d.sent.has(z.n)) d.sent.add(nx); }); });
    this.neighbors = this._computeNeighbors();
  },
  _vivas() { var l = [], now = Date.now(); this.discoveries.forEach(function(d, id) { if (now - d.ts <= DISCOVER_WAIT_MS) l.push([id, d]); }); return l; },
  // Solo con una búsqueda viva (mía o de otro): los enlaces listos sin dueño pasan a ser camino. Sin nada que buscar no se les manda nada.
  _pasoMarcaTodos() {
    var self = this, st = self.ble && self.ble._deviceStates;
    if (!st || !self._vivas().length) return;
    st.forEach(function(s, dev) { self.pasoMarca(dev); });
  },
  // Un enlace quedó listo: el otro tarda un poco en poder recibir
  _pasoLuego() {
    var self = this;
    if (self._pasoT || !self._vivas().length) return;
    self._pasoT = setTimeout(function() {
      self._pasoT = null; self._pasoMarcaTodos(); self.neighbors = self._computeNeighbors();
      self._vivas().forEach(function(e) { self.neighbors.forEach(function(dev, nx) { if (self._esAlias(nx)) self._sendRq(e[0], e[1], nx, dev); }); });
    }, LISTO_MS);
  },
  _pasoRq(id, disc, dev, z, miTag) {
    var self = this, de = self.rqFrom.get(id), now = Date.now();
    if (de && _mac(de.deviceId) === _mac(dev)) return;
    if (de) { // cupo de lo ajeno: en una multitud nadie gasta la radio de este teléfono sin fin
      if (disc.cupo === undefined) { // cuenta la búsqueda, no cada vecino; y cada enlace tiene el suyo, dentro del total
        var om = _mac(de.deviceId), aj = self._pasoAj = (self._pasoAj || []).filter(function(x) { return now - x.t < 3600000; });
        disc.cupo = aj.length < PASO_AJENAS_H && aj.filter(function(x) { return x.m === om; }).length < PASO_AJENAS_ENLACE_H;
        if (disc.cupo) aj.push({ t: now, m: om });
      }
      if (!disc.cupo) return;
    }
    disc.sent.add(z.n);
    self._touch(dev);
    // la huella de mi NEXO ID en el camino la podría comprobar quien ya me conoce: aquí va una al azar
    var pkt = { v: 1, type: 'rq', id: id, from: z.y, dst: disc.dst, ttl: disc.ttl, path: disc.path.map(function(h) { return h === miTag ? 'h' + _azar(6) : h; }), pa: 1 };
    if (disc.dk) pkt.dk = disc.dk;
    var s = JSON.stringify(pkt), va = function() { self.ble._sendMessageNative(dev, s, null).catch(function() {}); };
    va();
    setTimeout(function() { if (self.discoveries.get(id) === disc && !(disc.got && disc.got.has(z.n)) && self.esPaso(dev) === z) va(); }, OTRA_VEZ_MS);
  },
  // El enlace que se abrió para llegar a `d` (sus códigos coincidieron) sirve para darle lo suyo. Solo eso: no lo identifica para nada más.
  _pasoPista(d, deviceId) {
    if (!_radio(deviceId) || this._isContact(d)) return;
    this._pista = this._pista || new Map();
    _pon(this._pista, d, { dev: deviceId, ts: Date.now() }, 100);
  },
  _pasoDirecto(d) {
    var p = this._pista && this._pista.get(d);
    if (!p || !this._isReady(p.dev) || this._isContact(d)) return null;
    var f = this._hopFail && this._hopFail.get(d + '|' + _mac(p.dev));
    if (f && Date.now() < f.until && f.n > 1) return null; // no entrega: a lo mejor no era él
    return this.pasoMarca(p.dev) ? { deviceId: p.dev, direct: true, paso: true, hops: 1, via: d } : null;
  },
  _pasoPistaLista() { var self = this, si = false; if (self._pista) self.queue.forEach(function(q) { if (!si && self._pista.has(q.dst) && self._pasoDirecto(q.dst)) si = true; }); return si; },
  _pasoToca(deviceId) { var m = _mac(deviceId), now = Date.now(); this.transient.forEach(function(t) { if (t && _mac(t.deviceId) === m) t.lastUse = now; }); },

  // ---------- la vuelta: la confirmación regresa por donde vino el sobre, sin buscar otra vez ----------
  // El primero que lo trajo se queda con la vuelta mientras siga ahí (otro con el mismo id no se la lleva)
  _pasoTrajo(id, deviceId) {
    var v = this._vuelta && this._vuelta.get(String(id));
    if (id && !(v && this._isReady(v.dev) && Date.now() - v.ts < VUELTA_MS) && this.pasoMarca(deviceId)) _pon(this._vuelta = this._vuelta || new Map(), String(id), { dev: deviceId, ts: Date.now() }, VUELTA_MAX);
  },
  _pasoVuelta(item) {
    var v = item.re && this._vuelta && this._vuelta.get(item.re);
    return v && Date.now() - v.ts < VUELTA_MS && this.esPaso(v.dev) && this._isReady(v.dev) ? { deviceId: v.dev, direct: true, hops: 1 } : null;
  },
  // Me llegó algo de paso: lo de dentro (msgId) vino en el sobre `sobre`
  pasoLlega(deviceId, msgId, sobre) { this.pasoSirvio(deviceId); if (msgId && sobre && this.pasoMarca(deviceId)) _pon(this._pasoRe = this._pasoRe || new Map(), String(msgId), String(sobre), VUELTA_MAX); },
  // Mi confirmación: por ese mismo enlace. true = se encarga; si el puente no dice que sabe devolverla, `cola()` (buscar camino, como siempre)
  pasoResponde(deviceId, sobre, msgId, cola) {
    var self = this, z = self.esPaso(deviceId), re = self._pasoRe && self._pasoRe.get(String(msgId));
    if (!z || !sobre || sobre.type !== 'sx' || !self._isReady(deviceId) || self.nextHop(sobre.to)) return false;
    if (re) sobre.re = re;
    var c = self._pasoCust = self._pasoCust || new Map(), fin = function() { if (c.delete(sobre.msgId)) cola(); };
    c.set(sobre.msgId, setTimeout(fin, CUSTODIA_MS));
    self.ble._sendMessageNative(deviceId, JSON.stringify(sobre), null).catch(function() {});
    return true;
  },
  _pasoCustodia(p) { var c = this._pasoCust, t = c && p.re === 1 && c.get(p.msgId); if (t) { clearTimeout(t); c.delete(p.msgId); } },

  // ---------- lo que sale por un enlace de paso ----------
  // Último control, con el paquete ya hecho: nada mío con mi NEXO ID a la vista. null = no puede salir por aquí.
  pasoSale(deviceId, out) {
    var z = this.esPaso(deviceId) || (this.pasoCalla(deviceId) ? this.pasoGw(deviceId) : null), me = this.me(), p = null; // con internet prestado en marcha, aunque no esté marcado
    if (!z || !me || String(out).toLowerCase().indexOf(me) < 0) return out;
    try { p = JSON.parse(out); } catch (e) { return out; }
    if (!p || typeof p !== 'object' || p.type === 'sx') return out;
    if (p.type === 'kx') return this._agregando() || this._preguntando(deviceId) ? out : null; // decir quién soy: solo con «Agregar»
    var de = _nid(p.from || p.fr || p.fromNexoId || (p.payload && p.payload.senderNexoId));
    // Mi solicitud, mi «sí» o mi «ya no te tengo», firmados y para quien está ahí, que ya me conoce: sale, salvo con internet prestado en marcha
    if (p.type === 'nq' && _nid(p.to) && (this._duenoReal(deviceId) || this._diceSer(deviceId)) === _nid(p.to) && !this.pasoCalla(deviceId)) return out;
    if (p.t || ((p.type === 'chat' || p.to) && de === me)) return null; // un flujo o un mensaje mío sin sellar no sale por aquí
    if (de === me && SALTO.indexOf(p.type) < 0) return null; // cualquier otro aviso mío (la calidad del enlace, rutas…) diría quién soy
    if (SALTO.indexOf(p.type) < 0) return out;
    ['from', 'fr', 'fromNexoId'].forEach(function(k) { if (_nid(p[k]) === me) p[k] = z.y; });
    return JSON.stringify(p);
  },
  // Lo mío que esperaba en la cola sin sellar (no había camino cuando se guardó) se sella antes de salir por aquí. true = todavía no sale
  _pasoSella(item, hop) {
    var self = this;
    if (item.prev || item.kind !== 'pkt' || !self.esPaso(hop.deviceId) || item.data.indexOf('"type":"sx"') >= 0) return false;
    if (item._sella || !self.ble || typeof self.ble._sealString !== 'function') return true;
    item._sella = true;
    self.ble._sealString(item.dst, item.data, null).then(function(s) {
      item._sella = false;
      if (String(s).indexOf('"type":"sx"') < 0) return; // sin su clave no hay sobre: espera otro camino
      item.data = s; self._saveQueue(); self._trySend(item);
    }).catch(function() { item._sella = false; });
    return true;
  }
};
