// F-150, quien PRESTA internet: lleva SU cuenta de cada persona. PORQUÉ: el recorte de quien pide (gw_recorte.js) corre en su teléfono y el
// código es público; aquí no lo puede cambiar. A quien no me ha ayudado (gw_helpers.js) le subo 50 KB al día; el sobre que cruza el tope
// sale y el siguiente espera, como en su propia cuenta. Va cifrado: no se distinguen textos de ✓✓, cuentan todos.
// La cuenta se guarda en el nativo (GwRecipCaja.sube), la misma del puente sin la app (GwServe.kt). Gemelo: GwServe.kt (GwServeTest).
import { _plugin } from './net_link_shared.js';
import { helped } from './gw_helpers.js';
import { GW_RECIP } from './gw_recip.js';

var GW_VECINO_MS = 600000; // cada cuánto le digo a un contacto cómo va mi compañía (GwServe.VECINO_MS)
var GENTE_MAX = 300, SUBIDOS_MAX = 60;

function _pide(op, extra) {
  var pl = _plugin();
  if (!pl || typeof pl.gwRecip !== 'function') return Promise.resolve(null);
  return Promise.resolve(pl.gwRecip(Object.assign({ op: op }, extra))).then(function(o) { if (o && typeof o.propio === 'string') _propio = o.propio; return o; }).catch(function(e) { console.warn('[GW] cuenta de lo que presto: ' + (e && e.message)); return null; }); // i18n-ok: registro
}

// ¿El del otro lado de ese enlace es de verdad quien dice el paquete? (el código es público: cualquiera puede poner el nombre de otro)
function _suyo(gw, from, dev) {
  var ble = gw && gw.ble(), rel = ble && ble.relay;
  if (!rel || gw._paso(dev) || typeof rel._duenoReal !== 'function' || rel._duenoReal(dev) !== from) return false;
  return !(ble._linkIdFail && ble._linkIdFail.get(String(dev).toLowerCase().replace(/[:-]/g, '')) === from); // esa dirección no pudo probar que es él
}
/** 3323: ¿me ayudó quien está al otro lado de ese enlace? */
export function ayudo(gw, from, dev) { return helped(from) && _suyo(gw, from, dev); }

/** Para el diagnóstico: si ESTE teléfono podría dar el comprobante y, si no, por qué (el nativo lo mira cada semana). Nada que lo identifique. */
var _propio = '';
export function comprobanteTexto() { return 'comprobante de app oficial: ' + (_propio || 'sin mirar aún') + '\n'; } // i18n-ok: diagnóstico

export function GwPresta() {
  this._m = new Map(); // persona o enlace → { dia, n: bytes subidos hoy }
}
GwPresta.prototype = {
  _de: function(k) {
    var dia = new Date().toDateString(), c = this._m.get(k);
    if (!c || c.dia !== dia) { c = { dia: dia, n: 0 }; this._m.delete(k); this._m.set(k, c); if (this._m.size > GENTE_MAX) this._m.delete(this._m.keys().next().value); }
    return c;
  },
  _anota: function(from, n, gw, dev) {
    var c = this._de(from), suyo = _suyo(gw, from, dev); c.n += n;
    return _pide('sube', { id: from, bytes: n, suyo: suyo }).then(function(o) {
      if (!o) return;
      if (o.sube > c.n) c.n = o.sube; // lo que subió con la app cerrada también cuenta
      c.ok = o.comprobado === true;
      if (o.ct && _suyo(gw, from, dev)) gw._tx(dev, { op: 'ct', d: o.ct });
    });
  },
  // Comprobante de app oficial (GwPrueba.kt): al contacto que prueba tenerla, en un Android sin modificar, no se le ponen los 50 KB: ya lo limita
  // su propia app. Se le pide cuando va por la mitad del día; quien no lo da sigue igual. A un desconocido no se le pide ni se le da
  reto: function(gw, from, dev, d) {
    if (typeof d !== 'string' || d.length > 400 || !Array.from(gw.socks.values()).some(function(s) { return s.br.nx === from && gw._sameLink(s.br.dev, dev); })) return; // solo a quien me presta ahora
    _pide('comprobante', { id: from, d: d }).then(function(o) { if (o && o.cp && !gw._paso(dev)) gw._tx(dev, { op: 'cp', d: o.cp }); });
  },
  comprueba: function(gw, from, dev, d) {
    var c = this._de(from); if (typeof d !== 'string' || d.length > 40000 || !_suyo(gw, from, dev)) return;
    _pide('comprueba', { id: from, d: d }).then(function(o) { if (o && o.comprobado === true) c.ok = true; });
  },
  // Me preguntó: se lee su cuenta para tenerla cuando suba algo
  pregunta: function(from) { this._anota(from, 0); },
  // Me pidió con algo que mandar y no tengo internet (pasado el margen de un cambio de red). Si podía o no, lo mira el nativo (GwCulpaHome)
  falla: function() { _pide('falla'); },
  // ¿Le subo este sobre? (y lo cuenta). Por persona y por enlace: decir otro nombre no da otros 50 KB
  sube: function(from, link, bytes, gw, dev) {
    if (ayudo(gw, from, dev) || (this._de(from).ok && _suyo(gw, from, dev))) return true;
    var l = this._de('l|' + link);
    if (this._de(from).n >= GW_RECIP.BYTES_DIA || l.n >= GW_RECIP.BYTES_DIA) { this._anota(from, 0, gw, dev); return false; } // (por si toca pedirle otra vez el comprobante)
    l.n += bytes; this._anota(from, bytes, gw, dev);
    return true;
  },
  // Subió por mí: el préstamo cuenta cuando el relé lo ACEPTA, no por abrir la sesión
  subido: function(s, id) {
    if (!id) return;
    s.subidos = s.subidos || new Set(); s.subidos.add(id);
    if (s.subidos.size > SUBIDOS_MAX) s.subidos.delete(s.subidos.values().next().value);
  },
  baja: function(s, d) {
    if (!s.subidos || !s.subidos.size || d.slice(0, 5) !== '["OK"') return;
    var o; try { o = JSON.parse(d); } catch (e) { return; }
    if (!s.subidos.delete(o[1]) || o[2] !== true) return;
    var dia = new Date().toDateString();
    if (s.prestoDia === dia) return; // una vez por sesión y día basta
    s.prestoDia = dia; _pide('presto', { id: s.from });
  },
  // Al preguntarse por internet, un contacto y yo nos decimos la compañía y si por los datos abre algún relé (GwVecinos.kt): dice si no
  // prestar es una caída o no. Lo cifra el nativo con la clave de la pareja; a un desconocido, nada. abre = tengo relés propios abiertos
  diceRed: function(gw, nx, dev, abre) {
    var self = this, d = this._dicho = this._dicho || new Map(), t = Date.now();
    if (gw._paso(dev) || t - (d.get(nx) || 0) < GW_VECINO_MS) return;
    d.delete(nx); d.set(nx, t); if (d.size > 50) d.delete(d.keys().next().value);
    _pide('red', { id: nx, abre: abre }).then(function(o) { if (o && o.red) { if (!gw._paso(dev)) gw._tx(dev, { op: 'r', d: o.red }); } else if (self._dicho.get(nx) === t) self._dicho.delete(nx); });
  },
  oyeRed: function(nx, dev, d) { if (typeof d === 'string' && d.length <= 400) _pide('oye', { id: nx, enlace: String(dev), red: d }); },
  // La hora de quien me presta, para contar los días sin fiarse de la fecha de este teléfono (GwHora.kt)
  oyeHora: function(min) { if (Number.isSafeInteger(min) && min > 0 && min < 1e9) _pide('hora', { ms: min * 60000 }); },
  // Tengo relés propios abiertos: el nativo apunta si es por los datos o por Wi-Fi
  rele: function(now) { if (now - (this._releAt || 0) < GW_VECINO_MS) return; this._releAt = now; _pide('rele'); },
  // Lo que me dieron por salto (Jump) salió por mi internet y llegó: también es prestar
  salto: function(from) { var dia = new Date().toDateString(); if (this._saltoDia !== dia) { this._saltoDia = dia; _pide('presto', { id: from }); } }
};
