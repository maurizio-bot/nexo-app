// ble_relay_copias.js — F-159 (dueño 25-12, aprobado: textos, 4 copias, 30 minutos, 200 ajenos): un texto mío que no tiene camino se deja, cerrado,
// a quien se cruza conmigo, y ese se lo da al destinatario si se lo encuentra. Diseño de seguridad: nexo-private.
// Por el aire, solo entre los dos extremos de un enlace de radio y sin decir quién es nadie:
// Van como 'rp' (respuesta de camino) con `cp`: una versión anterior lo descarta callada; un tipo nuevo lo pintaría como mensaje.
//   { type:'rp', cp:'tengo', l:[[id, resumen, 1 si puede dejar copia]] } · { cp:'dame', l:[id] } (la llevo) · { cp:'mio', l:[[id, código]] } (es para mí)
//   { cp:'copia', id, n, m, d:[códigos del destinatario], v, x:{ c, i, sh } } · { cp:'listo', id, p } (ya la abrió: p lo prueba y la copia se borra)
// Métodos de BleRelay (Object.assign al prototipo). Lo ajeno va en su propia lista y su propio archivo: nunca quita sitio a la cola ni a lo mío.
import { NEARBY_TTL_MS, MAX_TRANSIENT } from './ble_relay_conf.js';
import { ridIsToken, ridEpoch, ridEpochSeconds, ridKeysOf, ridToken } from './ble_rid.js';
import { e2eOpenAnon } from '../vault/e2e_crypto.js';

export var CP_COPIAS = 4, CP_CADUCA_MS = 30 * 60000, CP_AJENAS = 200;   // topes aprobados por el dueño: no se cambian sin él
var ARCHIVO = 'nexo_relay_copias.json', POR_VEZ = 20, OFRECE_MAX = 60, X_MAX = 8000, PEDIDA_MS = 60000, LISTO_MS = 900;
var BUSCA_MIO_MS = 60000, BUSCA_AJENO_MS = 120000, OTRA_VEZ_MS = 10 * 60000, LLAMA_MS = 2 * 60000;
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _radio(d) { return !!d && !/^(lan|net|gw)/i.test(String(d)); }
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _azar() { return Array.from(crypto.getRandomValues(new Uint8Array(8))).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _sha(s) { return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function(h) { return Array.from(new Uint8Array(h)).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }); }
function _resumen(id, cod) { return _sha(id + '|' + cod).then(function(h) { return h.slice(0, 12); }); }
function _prueba(dentro) { return _sha('f159|' + dentro); }
function _esId(s) { return typeof s === 'string' && /^[0-9a-f]{16}$/.test(s); }
function _hex64(s) { return typeof s === 'string' && /^[0-9a-f]{64}$/.test(s); }
// Un texto de los que escribe la persona (tal cual o con cita): ni adjuntos ni acciones ni lo oculto
function _esTexto(m) {
  if (!m || m._own !== true || m.hidden || m.deleted || m.attachmentType || !/^(pending|sending)$/.test(m.status) || typeof m.content !== 'string' || !m.content) return false;
  if (m.content.charAt(0) !== '{') return true;
  try { var o = JSON.parse(m.content); return !o || !o.type || o.type === 'nexo_txt'; } catch (e) { return true; }
}

export const COPIAS = {
  _cp() {
    if (!this._cpE) this._cpE = { l: new Map(), dadas: new Map(), dicho: new Map(), ofreci: new Map(), pedi: new Map(), cruce: new Map(), n: { dadas: 0, llevadas: 0, entregadas: 0, recibidas: 0 } };
    return this._cpE;
  },
  copiasCarga() {
    var self = this, e = self._cp(), pl = _pl();
    if (e.carga) return e.carga;
    e.carga = Promise.resolve(pl && typeof pl.loadFromFile === 'function' ? pl.loadFromFile({ filename: ARCHIVO }) : null).then(function(r) {
      var o = r && r.exists && r.content ? JSON.parse(r.content) : null, now = Date.now();
      (o && Array.isArray(o.l) ? o.l : []).forEach(function(c) { if (c && _esId(c.id) && c.ex > now && c.ex <= now + CP_CADUCA_MS && !e.l.has(c.id)) e.l.set(c.id, c); });
    }).catch(function() {});
    return e.carga;
  },
  _cpGuarda() {
    var e = this._cp(), pl = _pl();
    if (e.guarda || !pl || typeof pl.saveToFile !== 'function') return;
    e.guarda = setTimeout(function() { // las de un mismo encuentro, en una sola escritura
      e.guarda = null;
      e.carga.then(function() { return pl.saveToFile({ filename: ARCHIVO, content: JSON.stringify({ v: 1, l: Array.from(e.l.values()) }) }); }).catch(function() {});
    }, 1500);
  },
  _cpCaduca() {
    var e = this._cp(), now = Date.now(), n = e.l.size;
    e.l.forEach(function(c, id) { if (now >= c.ex || c.ex > now + CP_CADUCA_MS) e.l.delete(id); }); // (la hora del teléfono se atrasó: fuera)
    e.dadas.forEach(function(d, id) { if (now >= d.ex) e.dadas.delete(id); });
    [e.ofreci, e.pedi].forEach(function(m) { m.forEach(function(t, k) { if (now - t.at > PEDIDA_MS) m.delete(k); }); });
    e.cruce.forEach(function(t, k) { if (now - t > OTRA_VEZ_MS) e.cruce.delete(k); });
    e.dicho.forEach(function(f, k) { if (!f.dev || !this._isReady(f.dev)) e.dicho.delete(k); }, this);
    if (e.l.size !== n) this._cpGuarda();
  },
  _cpCalla() { var b = this.ble; return !b || !this.me() || (typeof b._callUsesBle === 'function' && b._callUsesBle()) || !!b._cameraBlePaused; }, // en llamada por Bluetooth la radio es de la llamada
  _cpDi(dev, o) { return this.ble._sendMessageNative(dev, JSON.stringify(Object.assign({ v: 1, type: 'rp' }, o)), null); },

  // Mis códigos: la época anterior, la de ahora y la siguiente
  _cpMios() {
    var b = this.ble, ep = ridEpoch();
    if (!b || typeof b._ridAdvKey !== 'function') return Promise.resolve([]);
    var e = this._cp();
    return b._ridAdvKey().then(function(k) {
      if (!k) return [];
      if (e.mios && e.mios.ep === ep && e.mios.k === k) return e.mios.l;
      return Promise.all([-1, 0, 1].map(function(d) { return ridToken(k, ep + d); })).then(function(l) { e.mios = { ep: ep, k: k, l: l }; return l; });
    });
  },
  // Los del destinatario mientras valga la copia
  _cpCodigos(nx) {
    var c = (this.ble.getBLEContacts() || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; }), ep = ridEpoch(), n = Math.ceil(CP_CADUCA_MS / 1000 / ridEpochSeconds());
    if (!c || !c.publicKey) return Promise.resolve([]);
    return ridKeysOf(c).then(function(ks) { var p = []; ks.slice(0, 2).forEach(function(k) { for (var d = 0; d <= Math.min(n, 2); d++) p.push(ridToken(k, ep + d)); }); return Promise.all(p); });
  },

  // Mis textos sin camino: se cierran una vez, y la copia propia se quita cuando ya no hace falta
  _cpPrepara() {
    var e = this._cp(), b = this.ble; // una a la vez: dos juntas cerrarían el mismo texto con dos ids y saldrían 8 copias
    if (typeof window.vaultLoadMessages !== 'function' || typeof b._outboxItem !== 'function' || typeof b._lostPeersWithPending !== 'function') return Promise.resolve();
    if (!e.prep) { var self = this, fin = function() { e.prep = null; }; e.prep = b._lostPeersWithPending().then(function(l) { return self._cpCierra(l); }); e.prep.then(fin, fin); }
    return e.prep;
  },
  _cpCierra(lista) { // lista: con algo pendiente y sin camino (por el índice: no se lee el historial de los demás)
    var self = this, e = self._cp(), b = self.ble, now = Date.now(), nxs = new Set(lista.map(_nid));
    e.l.forEach(function(c) { if (c.nx) nxs.add(c.nx); });
    return Array.from(nxs).reduce(function(p, nx) {
      return p.then(function() { return window.vaultLoadMessages(nx); }).then(function(l) {
        var vivos = {}; (l || []).forEach(function(m) { var ts = Number(m.timestamp) || 0; if (_esTexto(m) && now - ts < CP_CADUCA_MS && ts <= now + 60000) vivos[m.msgId || m.messageId] = m; });
        e.l.forEach(function(c, id) { if (c.nx === nx && !vivos[c.mid]) { e.l.delete(id); self._cpGuarda(); } }); // llegó, se borró o salió por otro lado
        if (self.nextHop(nx) || !b._sealKeyFor(nx)) return;
        var ya = {}; e.l.forEach(function(c) { if (c.nx) ya[c.mid] = 1; });
        return Object.keys(vivos).filter(function(id) { return !ya[id]; }).slice(0, POR_VEZ).reduce(function(q, mid) {
          var m = vivos[mid];
          return q.then(function() { return typeof b._outboxItem === 'function' && b._outboxItem(nx, mid, m.content, m.seq, m.timestamp, null); }).then(function(it) {
            if (!it || !it.p) return;
            return Promise.all([b._sealString(nx, it.p, mid), self._cpCodigos(nx), _prueba(it.p).then(_sha)]).then(function(r) {
              var s = null; try { s = JSON.parse(r[0]); } catch (x) {}
              if (!s || s.type !== 'sx' || !s.c || s.c.length > X_MAX || !r[1].length) return;
              var id = _azar();
              e.l.set(id, { id: id, nx: nx, mid: mid, n: CP_COPIAS + 1, ex: Math.min(now, Number(m.timestamp) || now) + CP_CADUCA_MS, d: r[1], v: r[2], x: { c: s.c, i: s.msgId, sh: s.sh || '' } });
              self._cpGuarda();
            });
          });
        }, Promise.resolve());
      }).catch(function(x) { console.warn('[COPIAS] ' + (x && x.message)); });
    }, Promise.resolve());
  },

  // Un enlace quedó listo, o el repaso de cada 30 s: a cada vecino por radio, lo que tengo y él no ha oído
  copiasMira() {
    var self = this, e = self._cp();
    if (e.t) return;
    e.t = setTimeout(function() {
      e.t = null; self._cpCaduca();
      var st = self.ble && self.ble._deviceStates, devs = [];
      if (!st || self._cpCalla()) return;
      st.forEach(function(s, dev) { if (_radio(dev) && self._isReady(dev)) devs.push(dev); });
      if (!devs.length) return;
      self.copiasCarga().then(function() { return self._cpPrepara(); }).then(function() { return Promise.all(devs.map(function(d) { return self._cpOfrece(d); })); }).catch(function(x) { console.warn('[COPIAS] ' + (x && x.message)); });
    }, LISTO_MS);
  },
  _cpOfrece(dev) {
    var self = this, e = self._cp(), k = _mac(dev), yo = _nid(self._duenoReal(dev)), ya = (e.dicho.get(k) || {}).ids || {}, ep = ridEpoch();
    var tok = (self.anon.get(k) || {}).tok, va = function(c) { return c.nx ? 0 : tok && c.d.indexOf(tok) >= 0 ? 1 : 2; };
    // lo mío antes que lo ajeno, y lo que es para él antes que el resto: con 200 ajenas, lo mío quedaba detrás de tres tandas y el encuentro acababa
    var l = Array.from(e.l.values()).filter(function(c) { return !c.fin && ya[c.id] !== ep && c.de !== k && c.nx !== yo; }).sort(function(a, b) { return va(a) - va(b); }).slice(0, OFRECE_MAX);
    if (!l.length) return Promise.resolve();
    if (!yo) self.pasoMarca(dev);
    // un resumen por cada código que puede estar usando ahora: quien no sabe el código no aprende nada
    return Promise.all(l.map(function(c) { return Promise.all(c.d.map(function(d) { return _resumen(c.id, d); })).then(function(r) { return [c.id, r.join(''), c.n >= 2 ? 1 : 0]; }); })).then(function(filas) {
      if (!self._isReady(dev)) return;
      var ids = Object.assign({}, ya); l.forEach(function(c) { ids[c.id] = ep; e.ofreci.set(k + '|' + c.id, { at: Date.now() }); });
      e.dicho.set(k, { dev: dev, ids: ids });
      return self._cpDi(dev, { cp: 'tengo', l: filas });
    }).catch(function(x) { console.warn('[COPIAS] ' + (x && x.message)); e.dicho.delete(k); });
  },

  // Lo que llega de un enlace
  copiasLlega(p, dev) {
    var self = this;
    if (!_radio(dev) || !p) return;
    self.copiasCarga().then(function() { self._cpCaduca(); return self['_cp_' + String(p.cp)] && /^(tengo|dame|mio|copia|listo)$/.test(p.cp) ? self['_cp_' + p.cp](p, dev, _mac(dev)) : null; }).catch(function(e) { console.warn('[COPIAS] ' + (e && e.message)); });
  },
  _cp_tengo(p, dev, k) {
    var self = this, e = self._cp(), now = Date.now(), filas = (Array.isArray(p.l) ? p.l : []).slice(0, OFRECE_MAX).filter(function(f) { return Array.isArray(f) && _esId(f[0]) && typeof f[1] === 'string' && /^([0-9a-f]{12}){1,6}$/.test(f[1]); });
    return self._cpMios().then(function(mios) {
      return Promise.all(filas.map(function(f) {
        return Promise.all(mios.map(function(c) { return _resumen(f[0], c); })).then(function(r) { var i = r.findIndex(function(h) { return f[1].match(/.{12}/g).indexOf(h) >= 0; }); return { id: f[0], cod: i < 0 ? '' : mios[i], deja: f[2] === 1 }; });
      }));
    }).then(function(l) {
      var mio = [], dame = [], listas = [], ajenas = 0; e.l.forEach(function(c) { if (!c.nx) ajenas++; });
      l.forEach(function(x) {
        var d = e.dadas.get(x.id);
        if (d) { listas.push([x.id, d.p]); return; } // ya se entregó: que la suelte
        if (x.cod) { if (mio.length < POR_VEZ) mio.push([x.id, x.cod]); return; }
        if (x.deja && dame.length < POR_VEZ && !e.l.has(x.id) && self.canRelay() && (ajenas + dame.length < CP_AJENAS || self._cpSobra(k))) dame.push(x.id);
      });
      listas.forEach(function(x) { self._cpDi(dev, { cp: 'listo', id: x[0], p: x[1] }).catch(function() {}); });
      mio.forEach(function(x) { e.pedi.set(k + '|' + x[0], { at: now, mio: true }); });
      dame.forEach(function(id) { e.pedi.set(k + '|' + id, { at: now }); });
      if (mio.length) self._cpDi(dev, { cp: 'mio', l: mio }).catch(function() {});
      if (dame.length) self._cpDi(dev, { cp: 'dame', l: dame }).catch(function() {});
    });
  },
  // Llena: cuál se quita para que entre una de este enlace. Solo del enlace que más ocupa, y si ocupa más que este (quien llena se estorba a sí mismo)
  _cpSobra(k) {
    var por = {}, max = ''; this._cp().l.forEach(function(c) { if (!c.nx) por[c.de] = (por[c.de] || 0) + 1; });
    Object.keys(por).forEach(function(d) { if (!max || por[d] > por[max]) max = d; });
    if (!max || max === k || por[max] <= (por[k] || 0) + 1) return null;
    var v = null; this._cp().l.forEach(function(c) { if (!c.nx && c.de === max && (!v || c.ex < v.ex)) v = c; });
    return v;
  },
  _cpManda(c, dev, n) {
    var self = this;
    return self._cpDi(dev, { cp: 'copia', id: c.id, n: n, m: Math.max(1, Math.floor((c.ex - Date.now()) / 60000)), d: c.d, h: c.v, x: c.x }).then(function() { return true; }, function() { return false; });
  },
  _cp_dame(p, dev, k) {
    var self = this, e = self._cp();
    (Array.isArray(p.l) ? p.l : []).slice(0, POR_VEZ).forEach(function(id) {
      var c = _esId(id) && e.l.get(id);
      if (!c || c.n < 2 || !e.ofreci.delete(k + '|' + id)) return; // solo lo que le ofrecí, y una vez
      var h = c.n >> 1; c.n -= h; e.n.dadas++;
      self._cpManda(c, dev, h).then(function(ok) { if (!ok) c.n += h; self._cpGuarda(); });
    });
  },
  _cp_mio(p, dev, k) {
    var self = this, e = self._cp();
    (Array.isArray(p.l) ? p.l : []).slice(0, POR_VEZ).forEach(function(x) {
      var c = Array.isArray(x) && _esId(x[0]) && e.l.get(x[0]);
      if (c && c.d.indexOf(x[1]) >= 0 && e.ofreci.delete(k + '|' + c.id)) self._cpManda(c, dev, 0); // sabe el código; se borra cuando pruebe que la abrió
    });
  },
  _cp_copia(p, dev, k) {
    var self = this, e = self._cp(), x = p.x || {}, q = _esId(p.id) && e.pedi.get(k + '|' + p.id), now = Date.now();
    if (!q) return; // no la pedí
    e.pedi.delete(k + '|' + p.id);
    if (!_hex64(p.h) || typeof x.c !== 'string' || !x.c || x.c.length > X_MAX || !/^sx[0-9a-f]{18}$/.test(String(x.i)) || String(x.sh || '').length > 200) return;
    if (q.mio) {
      return e2eOpenAnon(x.c).then(function(dentro) {
        return _prueba(dentro).then(function(pr) { return _sha(pr).then(function(v) {
          if (v !== p.h) return;
          var s = { v: 1, type: 'sx', to: self.me(), msgId: x.i, c: x.c, hp: 1 }, o = {}; if (x.sh) s.sh = x.sh;
          try { o = JSON.parse(dentro) || {}; } catch (er) {}
          var txt = JSON.stringify(s), de = _nid(o.from || (o.payload && o.payload.senderNexoId)), data = { deviceId: dev, content: txt, data: txt, source: 'copia' };
          return self.ble._prePayload(data).then(function(d2) { if (d2) self.ble._handlePayload(d2); return self._cpEnDisco(de, o.msgId, 0); }).then(function(si) {
            if (!si) return; // no quedó guardado: quien la trae la conserva
            e.dadas.set(p.id, { p: pr, ex: now + CP_CADUCA_MS }); e.n.recibidas++;
            console.log('[COPIAS] Me llega un texto que traía otro teléfono');
            return self._cpDi(dev, { cp: 'listo', id: p.id, p: pr });
          });
        }); });
      });
    }
    var d = (Array.isArray(p.d) ? p.d : []).filter(ridIsToken).slice(0, 6), min = Math.floor(Number(p.m)), ajenas = 0;
    e.l.forEach(function(c) { if (!c.nx) ajenas++; });
    if (!d.length || !(min >= 1) || e.l.has(p.id) || !self.canRelay()) return;
    if (ajenas >= CP_AJENAS) { var v = self._cpSobra(k); if (!v) return; e.l.delete(v.id); }
    e.l.set(p.id, { id: p.id, de: k, n: Math.max(1, Math.min(CP_COPIAS >> 1, Math.floor(Number(p.n)) || 1)), ex: now + Math.min(CP_CADUCA_MS, min * 60000), d: d, v: p.h, x: { c: x.c, i: x.i, sh: x.sh || '' } });
    e.n.llevadas++; self._cpGuarda();
    self.copiasMira(); // puede que el destinatario ya esté aquí
  },
  // ¿Quedó en el chat y en el disco? (se guarda en segundos; a los ~8 s se deja)
  _cpEnDisco(de, mid, n) {
    var self = this;
    if (!mid || typeof window.vaultMessagesDurable !== 'function') return Promise.resolve(false);
    return new Promise(function(r) { setTimeout(r, 300 << n); }).then(function() { return window.vaultLoadMessages(de); }).then(function(l) {
      return (l || []).some(function(m) { return !m._own && (m.msgId || m.messageId) === mid; }) ? window.vaultMessagesDurable(de, mid) : false;
    }).then(function(si) { return si === true || n >= 4 ? si === true : self._cpEnDisco(de, mid, n + 1); });
  },
  _cp_listo(p, dev, k) {
    var self = this, e = self._cp(), c = _esId(p.id) && e.l.get(p.id);
    if (!c || !_hex64(p.p)) return;
    return _sha(p.p).then(function(v) {
      if (v !== c.v || !e.l.has(c.id)) return; // no la abrió: se queda
      e.dadas.set(c.id, { p: p.p, ex: c.ex });
      if (c.nx) { c.fin = 1; c.n = 0; c.x = {}; } else e.l.delete(c.id); // la mía queda apuntada hasta que caduque: sin ✓✓ aún, se volvía a cerrar y salían otras 4
      e.n.entregadas++; self._cpGuarda();
      console.log('[COPIAS] Entregada una copia' + (c.nx ? ' mía' : ' de otro teléfono'));
    });
  },

  // Se ve por el aire un NEXO: ¿es el de una copia que llevo? (código desconocido, o un contacto mío)
  copiasVe(dev, tok, nx) {
    var self = this, e = self._cp(), book = self.ble && self.ble._ridBook, hay = false;
    if (!e.l.size || self._cpCalla()) return;
    e.l.forEach(function(c) { if (!hay && !c.fin && c.nx !== nx && c.d.some(function(d) { return tok ? d === tok : !!(book && _nid(book.lookup(d)) === nx); })) hay = true; });
    // quien no la recoge (versión anterior, app cerrada) seguiría a la vista: no se le llama en cada anuncio
    var q = 'v|' + (tok || nx), now = Date.now();
    if (!hay || now - (e.cruce.get(q) || 0) < LLAMA_MS) return;
    if (nx) { self._connectNearby(nx); e.cruce.set(q, now); } else if (self._connectAnon(dev, true)) e.cruce.set(q, now);
  },
  // Cada 30 s. Con un texto mío sin camino se busca a quien dárselo; con copias de otros, a su destinatario (la mitad de veces). Sin nada, nada.
  copiasRepasa() {
    var self = this, e = self._cp(), now = Date.now(), mias = 0, ajenas = 0;
    if (self._cpCalla()) return;
    self.copiasCarga().then(function() { return self._cpPrepara(); }).then(function() {
      self._cpCaduca();
      // F-210: con una llamada viva, por el camino que sea, buscar para lo viejo y para otros espera a colgar; lo escrito en la llamada, no
      var b = self.ble, espera = function(nx, ajeno) { return typeof b._frenoPara === 'function' && b._frenoPara(nx, ajeno); };
      e.l.forEach(function(c) { if (!c.nx) { if (!espera('', true)) ajenas++; } else if (c.n >= 2 && !self.nextHop(c.nx) && !espera(c.nx, false)) mias++; });
      if (!mias && !ajenas) return;
      self.copiasMira();
      if (!mias && !self.canRelay()) return;
      // cualquier escaneo reciente vale, lo pidiera quien lo pidiera
      return (now - self._lastScanAt < (mias ? BUSCA_MIO_MS : BUSCA_AJENO_MS) ? Promise.resolve() : self._scan()).then(function() {
        if (!mias) return;
        var l = []; self.anon.forEach(function(a) { if (now - a.ts <= NEARBY_TTL_MS && !e.cruce.has(a.tok) && !self._isReady(a.deviceId) && self._passOk(a.deviceId, a.rssi)) l.push(a); });
        l.sort(function(a, b) { return b.rssi - a.rssi; });
        self._unoPorCodigo(l).slice(0, Math.max(0, MAX_TRANSIENT - self.transient.size)).forEach(function(a) { if (self._connectAnon(a.deviceId, true)) e.cruce.set(a.tok, now); });
      });
    }).catch(function(x) { console.warn('[COPIAS] ' + (x && x.message)); });
  },
  /** Para el diagnóstico */
  copiasTexto() {
    var e = this._cp(), a = 0, m = 0; e.l.forEach(function(c) { if (c.nx) m += c.fin ? 0 : 1; else a++; });
    return a || m || e.n.llevadas || e.n.dadas || e.n.recibidas ? 'copias: mías ' + m + ', de otros ' + a + '; dejadas ' + e.n.dadas + ', recogidas ' + e.n.llevadas + ', entregadas ' + e.n.entregadas + ', recibidas ' + e.n.recibidas : ''; // i18n-ok: diagnóstico
  }
};
