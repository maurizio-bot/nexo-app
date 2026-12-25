// F-124: el internet prestado entre desconocidos. Por un enlace que no es de un contacto, ni quien lo pide ni quien lo presta dice quién es: van
// nombres al azar que duran lo que el enlace (pasoGw, ble_relay_paso.js), y por ahí solo pasan textos. Métodos de GwLink (Object.assign al prototipo).
var GW_REPITE_MS = 60000; // lo que preguntó un contacto sin identificar vale este rato
function _isNx(x) { return /^nx[0-9a-z]{8}$/.test(x); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }

// Lo que va al buzón de solicitudes de otro (sale de su NEXO ID) no sale por el internet de un desconocido: espera otro camino. La marca es
// del evento, no de la conexión: quien lo arma no necesita más que esto.
var _sinPaso = new WeakSet();
export function aSuBuzon(ev) { _sinPaso.add(ev); return ev; }
export function sinPaso(ev) { return _sinPaso.has(ev); }

export var GW_PASO = {
  // F-124: el enlace es con un desconocido (ble_relay_paso.js): { n: su nombre aquí, y: el mío para él } o null. Por ahí nadie dice quién es.
  // Quién es contacto y quién no lo decide solo pasoGw (ble_relay_paso.js); a un contacto, null: mi NEXO ID, como siempre.
  _paso(dev) { var rel = this.ble() && this.ble().relay; return (rel && typeof rel.pasoGw === 'function' && rel.pasoGw(dev)) || null; },
  // Los nombres con los que se abrió el puente o la sesión de ese enlace (b.paso, s.paso)
  _fijo(dev) {
    var m = _mac(dev), z = null, ve = function(x) { if (x.paso && _mac(x.dev) === m) z = x.paso; };
    this.bridges.forEach(ve); this.sess.forEach(ve);
    return z;
  },
  // ¿Va internet de paso por ese enlace, o me lo presta alguien por cualquier otro? (pasoCalla) Dos teléfonos pueden tener dos enlaces a la vez
  // y no se sabe que son el mismo. Quien presta solo mira ese enlace: puede prestar horas y se le tiene que poder agregar.
  pasoEnMarcha(dev) {
    var self = this, z = this._fijo(dev), si = !!z && this._paso(dev) === z;
    if (!si) this.bridges.forEach(function(b) { if (b.paso && self._paso(b.dev) === b.paso) si = true; });
    return si;
  },
  // Lo de paso vale mientras dure el enlace en que se abrió. PORQUÉ: tras un corte breve la dirección es la misma pero los nombres ya no, y lo
  // que quedaba abierto seguía hablando con mi NEXO ID. Si cambió, se suelta todo lo de ese enlace SIN mandar nada; true = se soltó (nada
  // de lo de antes puede salir).
  _pasoRoto(dev) {
    var z = this._fijo(dev);
    if (!z || this._paso(dev) === z) return false;
    var self = this, m = _mac(dev), pedia = false, rel = this.ble() && this.ble().relay;
    if (rel && !this._paso(dev)) { // el mismo enlace resultó ser de un contacto: lo que le presto sigue; lo que me presta se rehace con él
      this.sess.forEach(function(s) { if (s.paso === z) { s.paso = null; s.from = rel._duenoReal(dev) || s.from; } });
      this.bridges.forEach(function(b) { if (b.paso === z) { b.paso = null; pedia = true; self.offers.delete(b.nx); self._drop(b, 'es un contacto: se lo pido a su nombre'); } });
      if (pedia) setTimeout(function() { if (!self._realOpen()) self.tick(); }, 50);
      return false;
    }
    this.txq.forEach(function(q, d) { if (_mac(d) === m) { q.items = q.items.filter(function(it) { return it.inFlight; }); self.txq.delete(d); } });
    if (this._held) this._held.forEach(function(h, k) { if (_mac(h.dev) === m) self._held.delete(k); });
    this.sess.forEach(function(s, k) { if (s.paso && _mac(s.dev) === m) self._srvClose(k, 'ya no es el mismo enlace', true); });
    this.bridges.forEach(function(b, nx) {
      if (!b.paso || _mac(b.dev) !== m) return;
      pedia = true; self.bridges.delete(nx); self.offers.delete(nx); self.asked.delete(nx);
      self.socks.forEach(function(vs) { if (vs.br === b) vs._end(); });
      self.net.relays.delete(b.key);
      console.log('[GW] Suelto el puente ' + nx + ' (ya no es el mismo enlace)');
    });
    if (pedia) setTimeout(function() { if (!self._realOpen()) self.tick(); }, 50);
    return true;
  },
  // Ya se sabe de quién es el enlace (_pasoEs)
  identificado(dev) {
    var m = _mac(dev), q = this._porSaber && this._porSaber.get(m), rel = this.ble() && this.ble().relay;
    this._pasoRoto(dev);
    if (!q || !rel) return;
    this._porSaber.delete(m);
    if (Date.now() - q.at < GW_REPITE_MS && !this._paso(dev) && rel._duenoReal(dev) === q.from) this._srvAsk(q.from, dev, q.n);
  },
  // Con qué nombre se recuerda a quién ya se preguntó: el suyo si se sabe (el de paso cambia con cada enlace)
  _quien(nx, dev) { var rel = this.ble() && this.ble().relay, o = this._paso(dev) && typeof rel._duenoReal === 'function' ? rel._duenoReal(dev) : ''; return _isNx(o) ? o : nx; },
  _pasoRepasa() {
    var self = this, l = [], ve = function(x) { if (x.paso) l.push(x.dev); };
    this.bridges.forEach(ve); this.sess.forEach(ve);
    l.forEach(function(d) { self._pasoRoto(d); });
    // con «Agregar» abierto no se marcó al abrir: al cerrarlo, sí
    ve = function(x) { if (x.paso && self._paso(x.dev) === x.paso) self.ble().relay.pasoPon(x.dev, x.paso); };
    this.bridges.forEach(ve); this.sess.forEach(ve);
  },
  // El paquete ya firmado con el nombre que toca en ese enlace, o null si no puede salir
  _firma(dev, o) {
    if (this._pasoRoto(dev)) return null;
    var z = this._paso(dev);
    return Object.assign({ v: 1, type: 'ig', from: z ? z.y : this.me() }, z ? { pa: 1 } : null, o);
  },
  // Busco internet: los enlaces listos sin dueño conocido también sirven
  _pasoMarca() {
    var ble = this.ble(), rel = ble && ble.relay;
    if (rel && typeof rel.pasoMarcaGw === 'function' && ble._deviceStates) ble._deviceStates.forEach(function(s, dev) { rel.pasoMarcaGw(dev); });
  },
  // F-124: cómo tiene Jump apuntada la conexión de este vecino
  _pasoClave(nx) { var rel = this.ble() && this.ble().relay; return (rel && typeof rel.pasoHueco === 'function' && rel.pasoHueco(nx)) || nx; },
  // Se abre algo por ese enlace: si es de paso, lo es para todo (Jump, quién soy) mientras dure
  _pasoUsa(dev) { var z = this._paso(dev); if (z) { this.ble().relay.pasoSirvio(dev); this.ble().relay.pasoPon(dev, z); } return z; }
};
