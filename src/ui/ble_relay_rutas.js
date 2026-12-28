// Seguridad 07-12 (hueco 5, plan de ataque): rutas anunciadas que NO entregan (agujero negro). Se parte de ble_relay.js (tope de
// líneas). Métodos de BleRelay (Object.assign al prototipo): se recuerdan unos pocos vecinos que ofrecieron camino a cada destino y,
// si el de ahora no da custodia, se castiga un rato (15 s, 30 s…) y se usa otro o se busca camino. Nunca se cierra un camino.
import { ROUTE_TTL_MS, ROUTE_NET_TTL_MS, AD_NET_MS, AD_INTERVAL_MS, _hopFailWaitMs } from './ble_relay_conf.js';
import { setTope, setAddTope, esContacto, MAPAS_MAX } from './ble_relay_rq.js';

var RT_ALT_PER_DEST = 6, RT_ALT_DESTS = 512, RT_ESPERA_MS = 5000;
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _isNx(id) { return /^nx[0-9a-z]{8}$/.test(_nid(id)); }

export var RUTAS_CASTIGO = {
  // S13 (P-4, aprobado 19:14 con d1): un «rp» solo vale como respuesta a un «rq» PENDIENTE de este teléfono (el mío o uno que reenvié: también
  // los intermedios), para ese mismo destino y de un vecino al que se le preguntó, una vez por vecino. Si no, se descarta SIN guardar ruta.
  // La búsqueda contestada pasa a `rpSeen` (el segundo vecino consultado sigue sirviendo de alternativa, ningún camino se cierra).
  _rpPendiente: function(id, d, via, now) {
    var rs = this.rpSeen = this.rpSeen || new Map();
    rs.forEach(function(r, k) { if (now - r.ts > 60000) rs.delete(k); });
    var pend = this.discoveries.get(id) || rs.get(id);
    if (!pend || pend.dst !== d || !pend.sent || !pend.sent.has(via) || (pend.got && pend.got.has(via))) { console.warn('[JUMP] rp sin búsqueda pendiente (o de quien no se preguntó): ignorado'); return false; }
    (pend.got = pend.got || new Set()).add(via);
    if (!rs.has(id)) rs.set(id, pend);
    return true;
  },
  // Cada vecino que ofreció camino hacia d (anuncio 'rt' o respuesta 'rp'): se guardan unos pocos por destino para tener alternativa
  _rtOffer: function(d, via, hops, now, ttl, net) {
    this._rtAlts = this._rtAlts || new Map();
    var m = this._rtAlts.get(d);
    if (!m) { m = new Map(); this._rtAlts.set(d, m); if (this._rtAlts.size > RT_ALT_DESTS) this._rtAlts.delete(this._rtAlts.keys().next().value); }
    var pz = this._rtPlazo(m.get(via), now || Date.now(), ttl);
    m.delete(via); m.set(via, { hops: hops, ts: pz.ts, ttl: pz.ttl, net: !!net });
    if (m.size > RT_ALT_PER_DEST) m.delete(m.keys().next().value);
  },
  // Una respuesta ('rp', plazo corto) no recorta lo que ese mismo vecino ya había anunciado para más rato
  _rtPlazo: function(prev, now, ttl) { return prev && prev.ts + (prev.ttl || ROUTE_TTL_MS) > now + (ttl || ROUTE_TTL_MS) ? { ts: prev.ts, ttl: prev.ttl } : { ts: now, ttl: ttl }; },
  // Se va la ruta hacia d: si otro vecino la había ofrecido y sigue valiendo, queda la suya (su anuncio puede tardar 5 min en repetirse). Una más
  // larga que la que se fue puede venir de esa misma: al momento no se toma (varios se la pasarían en círculo); si en la vuelta siguiente su
  // vecino no la ha retirado, sí (_rtVuelve). La de quien lo tiene al lado (2 saltos) no viene de nadie
  _rtQuita: function(d, todas) {
    var self = this, m = self._rtAlts && self._rtAlts.get(d), via = null, best = null, now = Date.now(), r = self.routes.get(d), max = todas ? Infinity : Math.max(2, r ? r.hops : 0);
    self.routes.delete(d); if (!m || self.neighbors.has(d)) return;
    m.forEach(function(o, v) { if (now - o.ts <= (o.ttl || ROUTE_TTL_MS) && self.neighbors.has(v) && !self._rtPenal(d, v) && (!best || o.hops < best.hops)) { best = o; via = v; } });
    if (best && best.hops > max) { setTope(self._rtEspera || (self._rtEspera = new Map()), d, now, MAPAS_MAX.routes, esContacto, self); return; }
    if (best) setTope(self.routes, d, { via: via, hops: best.hops, ts: best.ts, net: best.net, ttl: best.ttl }, MAPAS_MAX.routes, esContacto, self);
  },
  _rtVuelve: function(now) {
    var self = this, van = [];
    if (self._rtEspera) self._rtEspera.forEach(function(at, d) {
      if (now - at >= 0 && now - at < RT_ESPERA_MS) return;
      self._rtEspera.delete(d); if (self.routes.has(d)) return;
      self._rtQuita(d, true); if (self.routes.has(d)) van.push(d);
    });
    if (van.length) self._onReachChanged(van);
  },
  // ¿Entiende Jump? Lo dijo en esta sesión o lo dice su contacto (fx: nunca lo tuvo una app sin Jump). Al reabrir la app aún no se ha oído a nadie, y
  // esperar a su anuncio sería esperar 5 min
  _entiende: function(x) {
    if (this.capable.has(x)) return true;
    var cs = this.ble && typeof this.ble.getBLEContacts === 'function' ? this.ble.getBLEContacts() : [];
    if (!(cs || []).some(function(c) { return c && Number(c.fx) > 0 && _nid(c.nexoId || c.deviceUUID) === x; })) return false;
    setAddTope(this.capable, x, MAPAS_MAX.capable, esContacto, this); return true;
  },
  // Lo que ese vecino ya no trae en su anuncio deja de ser alternativa
  _rtYaNo: function(x, r) { if (this._rtAlts) this._rtAlts.forEach(function(m, d) { if (m.has(x) && !Object.prototype.hasOwnProperty.call(r, d)) m.delete(x); }); },
  // F-191: ¿toca mandarle este anuncio? Por internet, solo si cambió, si es otro enlace o si ya pasó AD_NET_MS; y solo a quien dijo (l:1) que
  // las rutas de internet le duran más: a los demás, cada vez, como siempre. También como siempre mientras se habla con él (net_callado.js), y lo que
  // cambió sale otra vez en la vuelta siguiente: si el primero se pierde, no quedan 5 min con una ruta de menos o de más
  _adToca: function(x, dev, red, r, d, i) {
    var m = this._adNet || (this._adNet = new Map()), now = Date.now(), a;
    m.forEach(function(_, y) { if (!this.neighbors.has(y)) m.delete(y); }, this); a = m.get(x); // al volver el enlace, otra vez
    if (!red || !this._adLargo || !this._adLargo.has(x)) { m.delete(x); return true; }
    var sig = JSON.stringify([Object.keys(r).sort().map(function(k) { return [k, r[k]]; }), (d || []).slice().sort(), (i || []).slice().sort()]);
    var igual = !!a && a.dev === dev && a.sig === sig, van = a ? now - a.at : 0, net = this.ble && this.ble.net;
    // F-212: escucha solo el teléfono: repetir lo mismo no vale reabrir las conexiones. Que no tengo a nadie cerca, nada; con alguien, cada 5 min
    if (igual && net && net._oida) return sig !== '[[],[],[]]' && van >= AD_NET_MS;
    if (igual && van >= 0 && van < (a.otra || (net && typeof net.charlaCon === 'function' && net.charlaCon(x)) ? AD_INTERVAL_MS - 5000 : AD_NET_MS)) return false;
    m.set(x, { dev: dev, sig: sig, at: now, n: !a, otra: !igual }); // n: el primero desde que está
    return true;
  },
  // l: 1 = las rutas que me den por internet me duran más; s = esta vez que se abrió la app; n: 1 = acabo de verte (quizá borré lo tuyo): repíteme
  _adManda: function(x, dev, pkt) {
    var self = this, e = self._adNet && self._adNet.get(x); if (e && e.n) { pkt.n = 1; e.n = false; } pkt.l = 1; pkt.ts = self._adHora = Math.max(pkt.ts, (self._adHora || 0) + 1); // aunque atrase mi reloj, el último es el más nuevo
    pkt.s = self._adSes || (self._adSes = 1 + Math.floor(Math.random() * 1e9));
    self.ble._sendMessageNative(dev, JSON.stringify(pkt), null).catch(function() { if (self._adNet) self._adNet.delete(x); }); // no salió: en la vuelta siguiente
  },
  // Llegó su anuncio: ¿aguanta el plazo largo? Si es nuevo o volvió a abrir su app, no sabe nada de lo mío: se le dice ya
  _adOye: function(x, p) {
    var m = this._adLargo || (this._adLargo = new Map());
    if (p.l !== 1) { m.delete(x); return false; }
    if (m.get(x) !== p.s) { setTope(m, x, p.s, MAPAS_MAX.capable, esContacto, this); if (this._adNet) this._adNet.delete(x); this._scheduleAdvertise(300); }
    else if (p.n === 1) { var a = this._adNet && this._adNet.get(x); if (a) { a.at = 0; this._scheduleAdvertise(300); } } // una vez y sin marca: no rebota
    return true;
  },
  // Los relés dan lo guardado del más nuevo al más viejo: un anuncio anterior al último que ya oí de él no manda (pondría una ruta que ya no está).
  // Solo por internet y de una app que lleva la hora siempre hacia delante (l:1): lo demás llega en orden
  _adViejo: function(x, p, red) {
    if (!red || p.l !== 1) return false;
    var m = this._adTs || (this._adTs = new Map()), t = Number(p.ts) || 0, u = m.get(x) || 0;
    if (t && t < u && u - t < ROUTE_NET_TTL_MS) return true; // más atrás que eso: atrasó su reloj
    if (t) setTope(m, x, t, MAPAS_MAX.capable, esContacto, this);
    return false;
  },
  _rtPenal: function(d, via) { var b = this._rtBad && this._rtBad.get(d + '|' + _nid(via)); return !!(b && Date.now() < b.until); },
  // La mejor otra ruta ofrecida (menos saltos, fresca, sin castigo y con su vecino listo)
  // F-253 (dueño 28-12, prueba real: a un contacto sin conexión, con internet propio, por «2 saltos» de un vecino de internet, y no llegó): si lo mío
  // llega a su buzón, un vecino que también va por internet lo deja en los mismos relés: no aporta nada. El que llega a él de cerca, sí
  _miBuzonLlega: function(dst) {
    var n = this.ble && this.ble.net;
    return !!(n && typeof n.mailboxOk === 'function' && typeof n.gwOnly === 'function' && n.online() && !n.gwOnly() && n.mailboxOk(_nid(dst)));
  },
  _rtAlt: function(d, badVia, usable, files, cerca) {
    var self = this, m = self._rtAlts && self._rtAlts.get(d), best = null, now = Date.now();
    if (!m) return null;
    m.forEach(function(o, via) {
      if (via === _nid(badVia) || (cerca && o.net) || now - o.ts > (o.ttl || ROUTE_TTL_MS) || self._rtPenal(d, via)) return;
      if (files && self._stalledVia && (self._stalledVia.get(via) || 0) > now) return;
      var dev = usable(self.neighbors.get(via), via);
      if (dev && (!best || o.hops < best.hops)) best = { deviceId: dev, direct: false, via: via, hops: o.hops };
    });
    return best;
  },
  // Lo que salió por `via` hacia d no tuvo custodia: castigo creciente (como _hopFail: 15 s, 30 s… hasta el tope) y otra ruta / difusión
  routeFailed: function(dst, via) {
    var d = _nid(dst), v = _nid(via);
    if (!_isNx(d) || !_isNx(v)) return;
    this._rtBad = this._rtBad || new Map();
    var k = d + '|' + v, b = this._rtBad.get(k) || { n: 0, until: 0, timer: null };
    b.n++; b.until = Date.now() + _hopFailWaitMs(b.n);
    this._rtBad.delete(k); this._rtBad.set(k, b);
    if (this._rtBad.size > 300) { var o = this._rtBad.get(this._rtBad.keys().next().value); if (o) clearTimeout(o.timer); this._rtBad.delete(this._rtBad.keys().next().value); }
    console.warn('[JUMP] La ruta hacia ' + d + ' por ' + v + ' no entregó (' + b.n + '): se prueba otra o se busca camino durante ' + Math.round((b.until - Date.now()) / 1000) + ' s');
    var self = this;
    // con otra ruta, lo pendiente sale ya por ella; sin ninguna, se busca camino (difusión). Al acabar el castigo, se vuelve a probar todo
    if (self._rtAlt(d, v, function(dev) { return dev && self._isReady(dev) ? dev : null; }, false)) setTimeout(function() { self._onReachChanged([d]); }, 300);
    else self.discover(d, true);
    clearTimeout(b.timer); b.timer = setTimeout(function() { b.timer = null; self._onReachChanged([d]); }, b.until - Date.now() + 100);
  },
  routeOk: function(dst, via) { var k = _nid(dst) + '|' + _nid(via), b = this._rtBad && this._rtBad.get(k); if (b) { clearTimeout(b.timer); this._rtBad.delete(k); } }
};
