import { _plugin, _nid, _relayHost, NO_NET_EVERY_MS } from './net_link_shared.js';
import { medOida } from './net_medida.js';

// ---------- Decisión 13A del dueño (23-11, T-X1): «Usar Tor siempre» = TODO lo de internet por Tor ----------
// Los WebSocket a los relés (y con ellos las bajadas del buzón de archivos) y el «toque» salen por Tor cuando el usuario lo activó
// en Ajustes (state.tor === true; de fábrica apagado: con él apagado NADA cambia). El WebView no sabe usar un SOCKS, así que cada
// relé se abre por la parte nativa (PluginTor: torConnect{url, ws} / torSend{ws} / torDrop{ws}, avisos onTorWs). Si Tor aún no está
// listo, se ESPERA (el relé queda sin abrir y se reintenta a los pocos segundos): nunca se sale directo. Si un relé no acepta
// conexiones desde Tor, se cae como cualquier relé caído y se usan los demás (y los de reserva).
var NO_ABREN = 3, _torWsSeq = 0, TEL_MIN = 4; // TEL_MIN: como NetBgDescansa.MINIMO
var CARO_KEY = 'nexo_rele_caro', CARO_MS = 7 * 86400000; // relés que piden varias firmas: se recuerdan 7 días para saberlo al abrir la app desde cerrada
// F-86: datos = true → por la red de datos móviles (Wi-Fi sin internet), no por Tor
function TorWs(net, url, datos) {
  this.net = net; this.url = url; this.id = 'tw' + (++_torWsSeq) + '_' + Math.random().toString(36).slice(2, 8);
  this.readyState = 0; this.onopen = null; this.onmessage = null; this.onclose = null; this.onerror = null;
  net._torWs.set(this.id, this);
  var self = this, pl = _plugin();
  pl.torConnect(datos ? { url: url, ws: this.id, datos: true } : { url: url, ws: this.id }).catch(function() { self._end(); });
}
TorWs.prototype.send = function(str) {
  if (this.readyState !== 1) throw new Error('cerrado');
  var self = this;
  _plugin().torSend({ ws: this.id, content: String(str) }).catch(function() { self._end(); });
};
TorWs.prototype.close = function() { if (this.readyState === 3) return; try { _plugin().torDrop({ ws: this.id }).catch(function() {}); } catch (e) {} this._end(); };
// Un fallo aquí no se decía en ningún sitio: con «Usar Tor siempre», abrir un relé fallaba desde el 09-12 y nada lo mostraba
function _dice(e) { console.error('[NET] Fallo al atender un relé por Tor: ' + (e && e.message)); } // i18n-ok: registro
TorWs.prototype._end = function() {
  if (this.readyState === 3) return;
  this.readyState = 3; this.net._torWs.delete(this.id);
  var fn = this.onclose; if (typeof fn === 'function') { try { fn.call(this, { code: 1006 }); } catch (e) { _dice(e); } }
};
TorWs.prototype._ev = function(ev) {
  if (ev.ev === 'open') { if (this.readyState !== 0) return; this.readyState = 1; var fo = this.onopen; if (typeof fo === 'function') { try { fo.call(this); } catch (e) { _dice(e); } } }
  else if (ev.ev === 'msg') { var fm = this.onmessage; if (this.readyState === 1 && typeof fm === 'function') { try { fm.call(this, { data: ev.data }); } catch (e) { _dice(e); } } }
  else if (ev.ev === 'close') this._end();
};
// F-240: la conexión que el teléfono ya tiene en ese relé, identificada con mis etiquetas (NetBgDescansa.kt), sin abrir otra ni firmar nada: lo que
// mando sale por ella y me llega lo de mis peticiones. Si no la hay, no contesta o le sobra una etiqueta (SEG-3), abre la suya, como siempre.
var PRESTA_MS = 1000, SIGO_MS = 60000; // SIGO_MS: el teléfono sabe así que la app sigue usándola (OLVIDA_MS)
function TelWs(net, r) {
  this.net = net; this.url = r.url; this.id = 'tp' + (++_torWsSeq) + '_' + Math.random().toString(36).slice(2, 8); this.presta = true;
  this.readyState = 0; this.onopen = null; this.onmessage = null; this.onclose = null; this.onerror = null; this.suyo = null;
  var self = this, t; net._torWs.set(this.id, this);
  var pide = _plugin().torConnect({ url: r.url, ws: this.id, presta: true }).catch(function() { return null; });
  pide.then(function(x) { if (x && x.presta === true && (self.readyState !== 0 || !self.presta)) _suelta1(self.id, true); }); // contestó tarde: ya tengo la mía
  Promise.race([pide, new Promise(function(ok) { t = setTimeout(ok, PRESTA_MS); })]).then(function(x) {
    clearTimeout(t); if (self.readyState !== 0) return;
    if (x && x.presta === true && r.ws === self && net._telVale(r, self, x)) { medOida('presta'); self.late = setInterval(function() { self.send(''); }, SIGO_MS); if (self.late.unref) self.late.unref(); self._ev({ ev: 'open' }); if (r.ws === self) net._auth(r.url, r, x.reto); return; }
    if (r.authWs === self) { r.authWs = null; r.authCh = null; r.challenge = null; r.authed = false; r.authP = new Set(); r.authIn = new Set(); r.authOk = new Set(); } // eran de la suya
    self._propia();
  });
}
TelWs.prototype = Object.create(TorWs.prototype);
TelWs.prototype._end = function() {
  clearInterval(this.late); if (this.presta && this.readyState === 1) _suelta1(this.id, false); // no salió un envío, o ya la cerró él (entonces no hace nada)
  TorWs.prototype._end.call(this);
};
/** No se pudo: la mía. */
TelWs.prototype._propia = function() {
  var self = this, w = null; this.presta = false; this.net._torWs.delete(this.id);
  _suelta1(this.id, true); // también si contesta tarde
  try { w = this.net._newSocket(this.url); } catch (e) {}
  if (!w) { this._end(); return; }
  this.suyo = w;
  w.onopen = function() { self._ev({ ev: 'open' }); }; w.onmessage = function(ev) { self._ev({ ev: 'msg', data: ev.data }); }; w.onclose = function() { self._end(); };
};
function _suelta1(id, deja) { try { _plugin().torDrop({ ws: id, deja: deja }).catch(function() {}); } catch (e) {} }
TelWs.prototype.send = function(str) { if (!this.suyo) TorWs.prototype.send.call(this, str); else this.suyo.send(str); };
TelWs.prototype.close = function() { this._cierra(false); };
/** La app ya no la necesita y el teléfono sigue con ella: sin cortarla. Cualquier otro cierre la corta de verdad (muerta, otra red, SEG-3). */
TelWs.prototype.deja = function() { this._cierra(true); };
TelWs.prototype._cierra = function(deja) {
  if (this.readyState === 3) return;
  if (this.suyo) { try { this.suyo.close(); } catch (e) {} } else if (this.presta) { _suelta1(this.id, deja || this.readyState === 0); this.presta = false; }
  this._end();
};
Object.defineProperty(TelWs.prototype, 'bufferedAmount', { get: function() { return this.suyo ? this.suyo.bufferedAmount || 0 : 0; } });
export { TorWs, TelWs };
// Métodos de NetLink: TOR: cuándo usarlo, encenderlo y el camino directo por Tor.
// Reestructuración 15-11: movidos TAL CUAL desde net_link.js, que los une a la clase (como métodos normales).
export const netTor = {
  // 13A: ¿todo lo de internet por Tor? (solo si el usuario lo activó a mano)
  torAlways() { return !!(this.state && this.state.tor === true); },
  /** F-240: pedírsela al teléfono solo donde ahorra: un relé que ya me hizo firmar varias. null = como siempre. */
  _telSocket(r) {
    var pl = _plugin(); if (r.gw || r.factory || r.fetchOnly || !(r.authOk ? r.authOk.size >= TEL_MIN : this._esCaro(r.url)) || this.torAlways() || this._porDatos()) return null;
    if (!pl || typeof pl.torConnect !== 'function' || typeof pl.netBgEscucha !== 'function') return null;
    if (!this._torWs) this._torWs = new Map();
    return new TelWs(this, r);
  },
  // Al abrir la app desde cerrada aún no ha firmado en ninguno, y el teléfono puede llevar rato identificado en ese relé
  _caros() { if (!this._caro) { try { this._caro = JSON.parse(localStorage.getItem(CARO_KEY) || '{}') || {}; } catch (e) { this._caro = {}; } } return this._caro; },
  _esCaro(url) { var t = this._caros()[url], d = Date.now() - t; return d >= 0 && d < CARO_MS; },
  _caroNota(r) {
    if (r.gw || r.factory || !r.url) return; var m = this._caros(), now = Date.now(), si = r.authOk.size >= TEL_MIN && !this._unaId(r);
    if (si ? now - m[r.url] >= 0 && now - m[r.url] < 86400000 : !m[r.url]) return; // una escritura al día por relé
    if (si) m[r.url] = now; else delete m[r.url];
    Object.keys(m).forEach(function(u) { if (!(now - m[u] < CARO_MS)) delete m[u]; });
    try { localStorage.setItem(CARO_KEY, JSON.stringify(m)); } catch (e) {}
  },
  /** ¿Vale la que presta? Queda apuntado lo que el teléfono ya firmó en ella, como si lo hubiera firmado la app; si alguna sobra aquí (SEG-3), no. */
  _telVale(r, ws, x) {
    var ps = Array.isArray(x.pubs) ? x.pubs : [], self = this; if (!x.reto || !ps.length) return false;
    this._authSuelta(r); r.loteMas = false; r.loteAt = 0; r.challenge = x.reto; r.authWs = ws; r.authCh = x.reto;
    r.authP = new Set(ps); r.authIn = new Set(ps); r.authOk = new Set(ps); r.authNo = new Set(); r.subOk = null; r.unaN = 0; r.authed = true;
    var on = this._tagsOn(r).p; return !ps.some(function(p) { return on.indexOf(p) < 0 && !(self._reqMias && self._reqMias.has(p)); });
  },
  // 13A: el WebSocket para un relé: directo como siempre; con «Usar Tor siempre», por Tor (null = Tor aún no está: esperar)
  _newSocket(url) {
    if (!this.torAlways()) {
      if (!this._porDatos()) return new WebSocket(url);
      if (!this._torWs) this._torWs = new Map();
      return new TorWs(this, url, true);
    }
    var pl = _plugin();
    if (!this.tor.ready || !pl || typeof pl.torConnect !== 'function') {
      if (!this._torWaitSaid || Date.now() - this._torWaitSaid > 60000) { this._torWaitSaid = Date.now(); console.log('[NET] Usar Tor siempre: Tor aún no está listo; los relés esperan (no salgo directo)'); } // i18n-ok: registro
      this._torTick();
      return null;
    }
    if (!this._torWs) this._torWs = new Map();
    console.log('[NET] Relé ' + _relayHost(url) + ' por Tor (Usar Tor siempre)'); // i18n-ok: registro
    return new TorWs(this, url);
  },
  // F-86 (dueño 23-12): Wi-Fi conectado sin internet → lo de internet va por datos móviles. Lo decide el nativo (NetDatos.kt: manda lo que
  // dice Android, y una comprobación propia si dice que hay internet y nada sale) y avisa con onNetDatos {on, type}; lanStatus.datos lo
  // repite en cada latido. El WebView no puede elegir red: esos relés los abre el nativo, como los de Tor. El Wi-Fi local no cambia.
  // (primero si toca: sin datos de reserva no se consulta el nativo, y el toque y los relés salen como siempre aunque no lo haya)
  _porDatos() { if (this._datos !== true || this.torAlways()) return false; var pl = _plugin(); return !!pl && typeof pl.torConnect === 'function'; },
  // F-88: sigue = la red de internet es la misma de antes (entró un Wi-Fi y se espera a que esté estable, o se fue): las conexiones valen, no se toca nada
  // solapa (F-88): el Wi-Fi ya está estable y los datos de antes siguen puestos SOLAPA_MS: se abre lo nuevo antes de soltar lo de antes (_relevo)
  _onNetDatos(on, type, sigue, solapa) {
    on = on === true;
    if (!on && solapa === true && !(this._solapaHasta > Date.now())) this._solapaHasta = Date.now() + 14000;
    if (on === (this._datos === true)) return;
    this._datos = on;
    if (sigue) { console.log('[NET] ' + (on ? 'Entró un Wi-Fi: los relés siguen por datos móviles hasta que esté estable' : 'El Wi-Fi se fue: los relés siguen por datos móviles')); return; } // i18n-ok: registro
    if (this.torAlways()) return; // Tor va por la red que use el teléfono: nada que reabrir
    console.log('[NET] ' + (on ? 'Wi-Fi sin internet: los relés van por datos móviles' : 'Los relés dejan los datos móviles de reserva')); // i18n-ok: registro
    if (on || type) this._onNetChange({ prev: on ? 'wifi' : 'cell', type: on ? 'cell' : type }); // sin tipo: lo dirá el aviso de cambio de red
  },
  // F-277: el repaso va cada 15 s y con el Wi-Fi sin salida los relés fallan en el acto: se esperaba al segundo repaso. Si ya fallaron NO_ABREN y no hay
  // ninguno abierto, se dice ya (como mucho cada NO_NET_EVERY_MS). No decide nada: el teléfono prueba los relés por ese Wi-Fi antes de pasar a datos
  _noAbreNinguno() {
    if (this.wifi !== true || this._datos === true || this.online() || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    var n = 0, now = Date.now(), st = this._noNetSt || (this._noNetSt = {});
    this.relays.forEach(function(r) { if (!r.gw && !r.ws && r.fails > 0) n++; });
    if (n < NO_ABREN || (st.saidAt && now - st.saidAt < NO_NET_EVERY_MS)) return;
    st.saidAt = now; this._sospechaWifi('reles');
  },
  // F-86: con Wi-Fi, ningún relé abre o un envío se quedó sin respuesta → Android lo comprueba y el nativo hace su comprobación corta
  _sospechaWifi(why) {
    var pl = _plugin();
    if (this.wifi !== true || this._datos === true || !pl || typeof pl.reportNoInternet !== 'function') return;
    pl.reportNoInternet({ why: why, urls: this.relayUrls() }).then(function(r) { if (r && r.reported) console.log('[NET] Wi-Fi sin internet (' + (why === 'mensaje' ? 'un envío sin respuesta' : 'ningún relé abre') + '): aviso al teléfono para que lo compruebe y pase a datos móviles'); }).catch(function() {}); // i18n-ok: registro
  },
  _onTorWs(ev) { var w = ev && this._torWs && this._torWs.get(ev.ws); if (w) w._ev(ev); },
  // 13A: el «toque» por Tor (para wakePost(url, token, fetchFn)): sin Tor siempre, undefined (fetch normal). Con Tor siempre, espera a
  // Tor como mucho 2 min; si no llega, el toque no sale (nunca directo)
  wakeFetch() {
    var self = this;
    if (!this.torAlways()) {
      if (!this._porDatos()) return undefined;
      return function(url, init) { return _plugin().torConnect({ post: url, body: String((init && init.body) || ''), datos: true }).then(function(r) { return { status: (r && r.status) || 0 }; }); };
    }
    return function(url, init) {
      var t0 = Date.now();
      return new Promise(function(resolve, reject) {
        var go = function() {
          var pl = _plugin();
          if (self.tor.ready && pl && typeof pl.torConnect === 'function') {
            pl.torConnect({ post: url, body: String((init && init.body) || '') }).then(function(r) { resolve({ status: (r && r.status) || 0 }); }, reject);
          } else if (Date.now() - t0 > 120000) reject(new Error('Tor no listo'));
          else { self._torTick(); setTimeout(go, 2000); }
        };
        go();
      });
    };
  },
  // 13A: Tor ya está → los relés que esperaban se abren ya
  _torRelaysNow() {
    if (!this.torAlways()) return;
    var self = this;
    this.relays.forEach(function(r, u) { if (!r.gw && !r.ws) { r.retryAt = 0; r.backoff = 2000; r.torWait = false; } });
    setTimeout(function() { try { self.tick(); } catch (e) {} }, 0);
    // el saludo con mi .onion (el de _onTorReady salió sin relés abiertos: esperaban a Tor): en cuanto abra el primero por Tor, otra vez,
    // para que los contactos se conecten por Tor directo ya (si no, hasta el saludo periódico)
    var t0 = Date.now(), iv = setInterval(function() {
      if (self._realOpenCount() > 0) { clearInterval(iv); try { self._helloAll(true); } catch (e) {} }
      else if (Date.now() - t0 > 30000) clearInterval(iv);
    }, 250);
  },
  // Tor es MÁS LENTO que los relés: por defecto NO corre (pedido del dueño 01-11: «no quiero Tor por defecto siendo más
  // lento»). Se enciende de dos formas: (1) el usuario lo activa a mano en Ajustes para ocultar su IP siempre
  // (state.tor === true); (2) BAJO DEMANDA (_torNeeded) cuando una videollamada o un archivo grande van por internet, que
  // solo pueden ir por Tor directo (los relés no pueden). Si state.tor === false, el usuario lo apagó aposta: ni a demanda.
  torWanted() { return this.state.tor === true || (this.state.tor !== false && !!this._torNeeded); },
  setTor(on) {
    this.state.tor = !!on; this._saveState();
    var pl = _plugin();
    if (!on && pl && typeof pl.torStop === 'function') { this._torNeeded = false; pl.torStop().catch(function() {}); this.tor.ready = false; this.tor.onion = ''; this.peers.forEach(function(p) { p.torUp = p.torOk = false; }); }
    else {
      this.tor.triedAt = 0;
      // SEG-L: con Tor ya en marcha (lo pidió una llamada o un archivo) el teléfono no se enteraba de «siempre»: su escucha y el actualizador salían directos
      if (on && (this.tor.ready || this.tor.starting) && pl && typeof pl.torStart === 'function') Promise.resolve(pl.torStart({ nexoId: this.me(), always: true })).catch(function() {});
      this.tick();
    }
    // 13A: al cambiar «Usar Tor siempre», las conexiones a los relés se rehacen por el camino que toca (Tor o directo)
    var self = this;
    this.relays.forEach(function(r, u) { self._ladoFin(r, true); if (!r.gw && r.ws) { try { self._dropDead(u, r, 'cambio de camino (Tor)'); } catch (e) {} } });
  },
  // 3046 (diagnóstico S24 APK 3033 13-11: videollamada por internet sin imagen y ni una línea de Tor en el registro): estado
  // de Tor en palabras, para el diagnóstico (cabecera ESTADO y línea de la llamada)
  torState() {
    var t = this.tor || {};
    if (this.state && this.state.tor === false) return 'APAGADO en Ajustes';
    if (t.ready) return 'listo';
    if (t.starting) return 'arrancando';
    if (t.error) return 'falló (' + String(t.error).slice(0, 60) + ')';
    return this.torWanted() ? 'pedido' : 'sin usar';
  },
  // Pide Tor para ESTA sesión (vídeo/archivo grande por internet). No hace nada si el usuario lo apagó a mano. Devuelve si
  // ya está listo; si no, lo intenta arrancar (tarda unos segundos la 1ª vez) y los caminos que lo necesitan esperan a via==='tor'.
  ensureTor() { if (this.state.tor === false) return false; this._torNeeded = true; this.tick(); return this.tor.ready; },
  // ¿El usuario encendió Tor A MANO (privacidad siempre)? El interruptor de Ajustes refleja ESTO, no el arranque bajo
  // demanda (_torNeeded), para que la casilla no se «palomee» sola por una videollamada. Por defecto apagado (#dueño 01-11).
  torManual() { return this.state.tor === true; },
  // ¿Preferir Tor para ESTE envío? Solo si el usuario lo encendió a mano (privacidad siempre), si no hay relés (offline,
  // Tor es el único camino) o si el que llama lo pide (opts.tor: vídeo/archivo grande por internet, que los relés no
  // pueden). Lo NORMAL online → false → relés (rápido). Extraído para poder probarlo. #dueño 01-11.
  _preferTor(opts) { return (this.state.tor === true) || (!this.online() && !this._oida) || !!(opts && opts.tor); },
  // #dueño 06-11: un ARCHIVO GRANDE por internet prefiere Tor DIRECTO (sin relés: los relés no aguantan ~25 MB). El que
  // ENVÍA marca al contacto con preferTorFor al arrancar el envío (y arranca Tor a demanda); el que RECIBE arranca Tor
  // (ensureTor) al recibir bloques de un archivo grande. Así, con los dos despiertos (latido 2930/2931), se forma el Tor
  // directo y el archivo viaja por ahí. Dura un rato (TTL): mientras dura el envío. No hace nada si el usuario apagó Tor
  // (ensureTor respeta state.tor===false). send() lee _torPreferred para preferir Tor para ese contacto.
  preferTorFor(nexoId, ttlMs) {
    try {
      var nx = _nid(nexoId); if (!nx) return;
      if (!this._torPref) this._torPref = new Map();
      this._torPref.set(nx, Date.now() + (ttlMs || 600000)); // 10 min por defecto (lo que suele durar un envío grande)
      this.ensureTor();
    } catch (e) {}
  },
  _torPreferred(nexoId) { try { var t = this._torPref && this._torPref.get(_nid(nexoId)); return !!t && t > Date.now(); } catch (e) { return false; } },
  _torTick() {
    var pl = _plugin(), now = Date.now();
    if (!pl || typeof pl.torStart !== 'function' || !this.torWanted() || this.tor.ready || this.tor.starting) return;
    // Con Wi-Fi para la privacidad automática (arrancar Tor gasta datos); pero BAJO DEMANDA (_torNeeded: el usuario
    // arrancó un vídeo/archivo grande por internet) se permite también con datos, porque lo pidió él. Siempre hace falta
    // tener contactos con los que usarlo; reintento cada 10 min.
    // 13A: con «Usar Tor siempre» se arranca también con datos móviles y sin contactos (TODO lo de internet espera a Tor), y si falla se
    // reintenta al minuto (no a los 10: mientras tanto no hay internet)
    var always = this.torAlways();
    if (!always && ((!this.wifi && !this._torNeeded) || !this.inTags.size)) return;
    if (now - (this.tor.triedAt || 0) < (always ? 60000 : 600000)) return;
    this.tor.starting = true; this.tor.triedAt = now;
    console.log('[NET] Arrancando Tor…');
    var self = this;
    pl.torStart({ nexoId: this.me(), always: always }).catch(function(e) { self.tor.starting = false; self.tor.error = (e && e.message) || 'error'; });
  },
  _onTorReady(ev) {
    this.tor.starting = false;
    if (!ev || ev.error || !ev.onion) { this.tor.error = (ev && ev.error) || 'error'; console.warn('[NET] Tor no disponible: ' + this.tor.error); return; }
    this.tor.ready = true; this.tor.onion = ev.onion; this.tor.port = Number(ev.port) || 0; this.tor.error = '';
    console.log('[NET] Tor listo (dirección .onion propia)' + (this.torAlways() ? ': los relés y el toque salen por Tor' : ''));
    this._torRelaysNow();
    this._helloAll(true); // los contactos reciben la dirección y se conectan
    var self = this;
    this.peers.forEach(function(p, nx) { self._torDial(nx); });
  },
  _torDial(nx) {
    var p = this._peer(nx), pl = _plugin(), now = Date.now();
    if (!this.tor.ready || !p.onion || p.torUp || now - (p.torDialAt || 0) < 60000 || !pl || typeof pl.torConnect !== 'function') return;
    p.torDialAt = now;
    pl.torConnect({ host: p.onion, port: p.torPort || this.tor.port }).catch(function() {});
  },
  async _onTorMessage(ev) {
    var nx = _nid(ev && ev.nx), p = this._peer(nx);
    var o = await this._open(nx, ev && ev.content);
    if (!o) {
      // No es de ese contacto (o no tenemos su clave): fuera
      console.warn('[NET] Conexión Tor de "' + nx + '" que no se puede comprobar: se cierra');
      var pl = _plugin(); if (pl && typeof pl.torDrop === 'function') pl.torDrop({ nx: nx }).catch(function() {});
      p.torUp = false; p.torOk = false;
      return;
    }
    if (!p.torOk) {
      p.torOk = true; console.log('[NET] ' + nx + ' conectado por Tor (directo, sin relés)');
      // 13-12 (archivos grandes por relés): lo grande que esperaba Tor directo con él sale YA por aquí (no al siguiente repaso)
      var bl = this.ble; if (bl && typeof bl._resendPendingMessages === 'function') { if (typeof bl._avisar === 'function') bl._avisar(nx, 'tor_caido', 0); else setTimeout(function() { try { bl._resendPendingMessages(nx); } catch (e) {} }, 0); }
    }
    this._deliver(nx, o);
  },
};
