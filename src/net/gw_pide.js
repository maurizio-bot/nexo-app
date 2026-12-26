// F-192, quien PIDE prestado a un desconocido: le da la marca de este teléfono para él y para hoy (GwMarca.kt; el saludo lo lleva el nativo), así
// reconectar no le cuesta de más ni lo que gasten otros le quita a él, y reparte lo que pide entre quienes prestan. Si algo falla, o el otro lleva
// una versión anterior, todo va como antes: sin marca. A un contacto no se le manda nada nuevo.
import { _pide } from './gw_presta.js';
import { _plugin } from './net_link_shared.js';
import { GW_RECIP } from './gw_recip.js';
import { GW_TEXT_MAX } from './gw_helpers.js';

var KEY = 'nexo_gw_pedido', GENTE_MAX = 100;
var REPITE_MS = 10000, REPITE = 8, LUEGO_MS = 600000; // cambió el día y aún no me da la suya de hoy: cada cuánto se le vuelve a pedir
var ESPERA_MS = 3000;  // lo que un texto espera a esa renovación
var OYE_MS = 300;      // y lo que se le da a quien presta para abrir la marca antes del texto
var NO_MS = 120000;    // al que ya dio lo suyo no se le vuelve a preguntar en este rato

function _hoy(ms) { return new Date(ms).toDateString(); }
function _corto(x) { return typeof x === 'string' && !!x && x.length <= 200; }

export function GwPide() {
  this._g = null;           // lo pedido hoy: { dia, n: { quién: bytes } }. Quién = la marca de hoy del otro, que mañana es otra, o mi contacto
  this._turno = new Map();  // enlace → cuántas ofertas han llegado: vale la última
}
GwPide.prototype = {
  // ---------- la marca ----------
  pregunta: function(gw, dev, o) {
    var z = gw._paso(dev);
    if (!z || !_plugin()) { gw._tx(dev, o); return; }
    _pide('marcaPide', { enlace: String(dev) }).then(function(r) {
      var y = gw._paso(dev); if (y && y !== z) return; // ya no es el mismo enlace
      if (y && r && _corto(r.e)) o.e = r.e;
      gw._tx(dev, o);
    });
  },
  // Una oferta. Si trae lo de la marca, se prepara la mía antes de contarla
  oferta: function(gw, from, dev, p) {
    var self = this, z = gw._paso(dev), k = String(dev), n = (this._turno.get(k) || 0) + 1;
    this._turno.delete(k); this._turno.set(k, n); if (this._turno.size > 100) this._turno.delete(this._turno.keys().next().value);
    if (!z || !_corto(p.e) || !_corto(p.t)) { gw._cliOffer(from, dev, p); return; }
    _pide('marcaResponde', { enlace: k, e: p.e, d: p.t }).then(function(r) {
      if (gw._paso(dev) !== z || self._turno.get(k) !== n) return;
      var b = gw.bridges.get(from), m = r && /^[0-9a-f]{32}$/.test(r.quien) && _corto(r.d) ? { quien: r.quien, d: r.d, dia: self._suDia(p.h) } : null;
      gw._cliOffer(from, dev, p, m);
      if (b && b.paso && gw.bridges.get(from) === b) self._pon(gw, b, m);
    });
  },
  // Qué día es para quien presta: su hora viene en minutos, sin los segundos; se cuenta el minuto entero, y si es pronto se le pregunta otra vez
  _suDia: function(h) { var d = Number.isSafeInteger(h) && h > 0 && h < 1e9 ? h * 60000 + 59999 - Date.now() : 0; return { d: d, dia: _hoy(Date.now() + d) }; },
  // Se la mando: antes de abrir la sesión, o en un puente en uso al cambiar el día
  _pon: function(gw, b, m) {
    var iba = !!(b.mar && b.mar.vuelo);
    if (m) {
      gw._tx(b.dev, { op: 'm', d: m.d });
      if (!b.mar || b.mar.quien !== m.quien) b.mar = { quien: m.quien, dia: m.dia.dia, d: m.dia.d, n: 0, sig: 0 };
      b.quien = this.quien(b, b.nx);
    }
    if (iba) { b.mar.vuelo = false; if (!b.espera) b.espera = []; this._suelta(b, m ? OYE_MS : 0); }
  },
  abre: function(gw, b, of) { if (b.paso && of.mar) this._pon(gw, b, of.mar); },
  // PORQUÉ: la marca vale un día y a un puente en uso no se le vuelve a preguntar; a medianoche pasaba a la cuenta común de los que no la dan
  renueva: function(gw, b, now) {
    var m = b.mar; if (!b.paso || !m || _hoy(now + m.d) === m.dia || now < m.sig) return;
    m.n++; m.sig = now + (m.n <= REPITE ? REPITE_MS : LUEGO_MS); m.vuelo = true;
    var self = this; clearTimeout(b.esperaT); b.esperaT = setTimeout(function() { m.vuelo = false; self._suelta(b, 0); }, ESPERA_MS);
    this.pregunta(gw, b.dev, { op: 'q' });
  },
  _suelta: function(b, ms) {
    clearTimeout(b.esperaT);
    b.esperaT = setTimeout(function() { var l = b.espera || []; b.espera = null; l.forEach(function(x) { if (!x.vs._closed) x.vs._sale(x.s); }); }, ms);
  },
  // Algo mío va a salir por ese puente. true = espera a que se renueve la marca
  sale: function(gw, vs, s) {
    var b = vs.br, texto = s.length <= GW_TEXT_MAX && s.slice(0, 8) === '["EVENT"' && s.indexOf('"kind":1059') > 0;
    if (!texto) return false;
    this._anota(b.quien, s.length);
    this.renueva(gw, b, Date.now());
    if (!b.espera && !(b.mar && b.mar.vuelo)) return false;
    (b.espera || (b.espera = [])).push({ vs: vs, s: s });
    return true;
  },
  // ---------- a quién ----------
  _de: function() {
    var dia = _hoy(Date.now());
    if (!this._g) { try { this._g = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} }
    if (!this._g || this._g.dia !== dia || !this._g.n || typeof this._g.n !== 'object') this._g = { dia: dia, n: {} };
    return this._g.n;
  },
  _anota: function(k, bytes) {
    var n = this._de(), ks = Object.keys(n); if (!k) return;
    if (!n[k] && ks.length >= GENTE_MAX) delete n[ks[0]];
    n[k] = (n[k] || 0) + bytes;
    try { localStorage.setItem(KEY, JSON.stringify(this._g)); } catch (e) {}
  },
  // Con qué nombre se lleva lo pedido: la marca de hoy del otro, mi contacto, o (versión anterior) el nombre de ese enlace
  quien: function(b, nx) { return b.mar ? 'm|' + b.mar.quien : nx; },
  _lleno: function(b) { return !!b.paso && (this._de()[b.quien] || 0) >= GW_RECIP.BYTES_DIA; },
  // Las ofertas que valen: antes los contactos, como siempre, y luego la de quien menos me ha dado hoy. Un desconocido que ya dio lo suyo, solo si no hay otro; un contacto lleva su
  // propia cuenta conmigo y no se aparta
  orden: function(gw, vale) {
    var self = this, n = this._de(), l = [], hay = false;
    gw.offers.forEach(function(o, nx) { if (vale(o, nx)) l.push({ nx: nx, o: o, g: n[self.quien(o, nx)] || 0, paso: !!gw._paso(o.dev) }); });
    l.sort(function(a, b) { return a.paso - b.paso || a.g - b.g; });
    gw.bridges.forEach(function(b) { if (!self._lleno(b)) hay = true; });
    return l.filter(function(x) {
      if (!x.paso || x.g < GW_RECIP.BYTES_DIA) { hay = true; return true; }
      if (!hay && !gw.bridges.size) { hay = true; return true; }
      gw.asked.set(gw._quien(x.nx, x.o.dev), Date.now() + NO_MS); return false;
    });
  },
  // Del latido: renueva lo de ayer y suelta al que ya dio lo suyo si otro está listo para lo mismo
  repasa: function(gw, now, max) {
    var self = this, l = Array.from(gw.bridges.values()), sitio = l.length < max || !this.sinNadie(gw);
    l.forEach(function(b) {
      self.renueva(gw, b, now);
      if (!self._lleno(b)) return;
      if (!sitio) sitio = true; // todos llenos y ni un sitio para preguntar a otro: el primero lo deja
      else if (!l.some(function(x) { return x !== b && !self._lleno(x) && x.sock && x.sock._opened && (x.files || !b.files); })) return;
      gw.asked.set(gw._quien(b.nx, b.dev), now + NO_MS); gw.offers.delete(b.nx); gw._drop(b, 'ya me prestó lo de hoy y hay otro');
    });
  },
  // Sin nadie que me pueda prestar más
  sinNadie: function(gw) { var self = this, si = true; gw.bridges.forEach(function(b) { if (!self._lleno(b)) si = false; }); return si; }
};
