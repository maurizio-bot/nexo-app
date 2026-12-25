// F-150, quien PIDE prestado: estando recortado (gw_recip.js; la cuenta vive en el nativo, GwRecipHome.kt), por el internet de otro teléfono
// salen 50 KB al día de textos SUYOS y ningún archivo. Lo que no cabe se queda esperando (⏳) otro camino o el día siguiente. No gastan ni se
// frenan los ✓✓, la sincronía, las acciones calladas, las llamadas ni lo que lleva de otros. Por lo propio, el Wi-Fi o el Bluetooth, todo normal.
//
// Se mira el PAQUETE (net.send) y no quién lo pidió: así vale igual para el envío, los reintentos y los saltos (Jump). Un texto que ya empezó a
// salir termina de salir (sus trozos y sus reintentos), aunque cruce el tope.
import { _plugin } from './net_link_shared.js';

var LEE_MS = 30000;   // cada cuánto se vuelve a leer la cuenta mientras uso internet prestado (cambio de día, recorte cumplido, préstamo)
var IDS_MAX = 500;

function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
function _tope(s) { while (s.size > IDS_MAX) s.delete(s.keys().next().value); }

export function GwRecorte(net) {
  this.net = net;
  this.recortado = false;
  this.nueva = false;       // recortado por ser cuenta nueva, no por no prestar
  this.corte = false;       // recortado por no prestar: tampoco archivos (la cuenta nueva sí: F-178)
  this.queda = -1;          // bytes de textos míos que quedan hoy (-1 = sin tope)
  this._at = 0; this._vuelo = 0;
  this._ev = new WeakMap(); // sobre → { ids: [mis textos], archivo }
  this._mios = new Map();   // id de un texto troceado → true si es mío (lo dice su primer trozo)
  this._empezo = new Set(); // textos que ya salieron por un puente
  this._salio = new Set();  // sobres ya contados
}
GwRecorte.prototype = {
  _pide: function(op, extra) {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.gwRecip !== 'function') return Promise.resolve();
    this._vuelo++;
    return Promise.resolve(pl.gwRecip(Object.assign({ op: op }, extra))).then(function(o) {
      self._vuelo--;
      if (!o || self._vuelo) return; // con otra en camino, vale la última (la de antes no sabe lo que aquella gasta)
      var libre = self.recortado && !o.recortado;
      self.recortado = o.recortado === true;
      self.queda = self.recortado && typeof o.queda === 'number' ? o.queda : -1;
      self.nueva = o.nueva === true;
      self.corte = typeof o.sinArchivos === 'boolean' ? o.sinArchivos : self.recortado && !self.nueva;
      if (self.net.gw && self.net.gw.mb) self.net.gw.mb.oye(o);
      if (o.aviso === true && !self._dicho) { self._dicho = true; try { window.dispatchEvent(new CustomEvent('nexo:gwlimite')); } catch (e) {} } // la hoja: gw_aviso.js
      if (!o.aviso) self._dicho = false;
      if (libre) console.log('[GW] El internet prestado vuelve a estar completo'); // i18n-ok: registro
    }, function(e) { self._vuelo--; console.warn('[GW] cuenta del internet prestado: ' + (e && e.message)); }); // i18n-ok: registro
  },
  sinArchivos: function() { return this.corte; },
  visto: function() { this._pide('visto'); },
  // Del latido de gw_link.js, solo mientras no tengo internet propio
  repasa: function(now) {
    if (this._at && now - this._at < LEE_MS) return;
    this._at = now; this._pide('');
  },
  // Lo callado no gasta, salvo que lleve texto de la persona (gw_texto.js)
  _conTexto: function(id) { var t = this.net.ble && this.net.ble._textoOut; return !!t && t.has(id); },
  _callado: function(id) { var ble = this.net.ble || {}; return !this._conTexto(id) && ['_quietOut', '_callOut', '_estadoOut', '_syncOut'].some(function(k) { return !!(ble[k] && ble[k].has(id)); }); },
  // El aviso de un archivo del buzón va con el archivo, no con los textos (gw_texto.js)
  _aviso: function(id) { var a = this.net.ble && this.net.ble._avisoOut; return !!a && a.has(id); },
  // El id de un texto MÍO y visible en este paquete ('' si es otra cosa)
  _textoMio: function(p) {
    if (typeof p !== 'string' || p.charAt(0) !== '{') return '';
    var me = _nid(this.net.me()), o;
    if (/^\{"v":\d+,"t":"c"/.test(p.slice(0, 24))) {
      try { o = JSON.parse(p); } catch (e) { return ''; }
      if (!o.m) return '';
      if (o.i === 0) { this._mios.set(o.m, _nid(o.fr) === me && (this._conTexto(o.m) || !(o.q || o.cl || o.cs || o.ce || this._callado(o.m)))); _tope(this._mios); }
      return this._mios.get(o.m) ? o.m : '';
    }
    if (p.slice(0, 400).indexOf('"type":"chat"') < 0) return '';
    try { o = JSON.parse(p); } catch (e2) { return ''; }
    return o.type === 'chat' && o.msgId && _nid(o.from) === me && (this._conTexto(o.msgId) || !(o.q || o.cl || o.cs || o.ce || this._callado(o.msgId))) ? o.msgId : '';
  },
  _archivo: function(p) { return typeof p === 'string' && /^\{"v":\d+,"t":"f"/.test(p.slice(0, 24)); },
  // ¿Va solo en su sobre? Recortado, un texto mío no se junta con los ✓✓: frenarlo no puede frenarlos a ellos
  solo: function(p) { return this.recortado && !!this._textoMio(p); },
  marca: function(ev, paquetes) {
    var self = this, ids = [], arch = false;
    paquetes.forEach(function(p) { var id = self._textoMio(p), av = !!id && self._aviso(id); if (id && !av) ids.push(id); if (av || self._archivo(p)) arch = true; });
    if (ids.length || arch) this._ev.set(ev, { ids: ids, archivo: arch });
  },
  // ¿Puede salir este sobre por el internet de otro?
  deja: function(ev) {
    var m = this.recortado && this._ev.get(ev), self = this;
    if (!m) return true;
    if (m.archivo) return !this.corte;
    return this.queda > 0 || m.ids.every(function(id) { return self._empezo.has(id); });
  },
  // ¿Este mensaje no cabe ya hoy por el internet de otro? (quien elige el camino lo quita y busca otro: Jump)
  agotado: function() { return this.recortado && this.queda <= 0 && !this.net._realOpenCount(); },
  // Un salto que acaba en el internet de otro también es internet prestado: ni archivos ni, agotado, textos
  sinSalto: function(archivo) { return this.agotado() || !!(archivo && this.corte && !this.net._realOpenCount()); },
  salto: function(id, n) {
    if (this.net._realOpenCount() || this._empezo.has(id) || this._callado(id) || this._aviso(id)) return;
    this._empezo.add(id); _tope(this._empezo);
    if (this.recortado) this.queda = Math.max(0, this.queda - n);
    this._pide('pidio'); this._pide('gasta', { id: id, bytes: n });
  },
  frena: function(id) { if (this._aviso(id)) return this.corte && !this.net._realOpenCount(); return this.agotado() && !this._empezo.has(id) && !this._callado(id); },
  // Salió por un puente: una vez por sobre, aunque vaya por tres puentes o se vuelva a publicar
  salio: function(ev) {
    var m = this._ev.get(ev), self = this;
    if (!m || this._salio.has(ev.id)) return;
    this._salio.add(ev.id); _tope(this._salio);
    this._pide('pidio');
    if (!m.ids.length) return;
    m.ids.forEach(function(id) { self._empezo.add(id); }); _tope(this._empezo);
    var n = JSON.stringify(['EVENT', ev]).length;
    if (this.recortado) this.queda = Math.max(0, this.queda - n);
    this._pide('gasta', { id: ev.id, bytes: n });
  }
};
