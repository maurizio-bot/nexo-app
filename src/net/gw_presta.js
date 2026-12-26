// F-150, quien PRESTA internet: lleva SU cuenta de cada persona. PORQUÉ: el recorte de quien pide (gw_recorte.js) corre en su teléfono y el
// código es público; aquí no lo puede cambiar. A quien no me ha ayudado (gw_helpers.js) le subo 50 KB al día; el sobre que cruza el tope
// sale y el siguiente espera, como en su propia cuenta. Va cifrado: no se distinguen textos de ✓✓, cuentan todos.
// La cuenta se guarda en el nativo (GwRecipCaja.sube), la misma del puente sin la app (GwServe.kt). Gemelo: GwServe.kt (GwServeTest).
import { _plugin } from './net_link_shared.js';
import { helped } from './gw_helpers.js';
import { GW_RECIP } from './gw_recip.js';
import { GW_CUENTA } from './gw_cuenta.js';

var GW_VECINO_MS = 600000; // cada cuánto le digo a un contacto cómo va mi compañía (GwServe.VECINO_MS)
var OFICIAL_MS = 6 * 3600000; // el nativo guarda el comprobante 30 días; aquí, este rato desde la última vez que lo dijo
var GENTE_MAX = 300, SUBIDOS_MAX = 60;
var SIN_MARCA = 'sin'; // F-192: la cuenta común de quien está de paso y no da marca (GwRecipCaja.SIN_MARCA)
var MIRA_MS = 300000;
var TROZO_MAX = 70000; // lo más que ocupa un trozo al subir (SRV_UP_MAX de gw_link.js)

function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
export function _pide(op, extra) {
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

// F-184: lo que dice el nativo que ya se prestó. u = [cuándo empezó la hora, bytes de esa hora, bytes de hoy]; sin llave, el total de hoy (día UTC,
// como _blobSpend). Nunca baja lo de aquí: puede haber algo recién gastado que el nativo aún no ha apuntado
function _topeOye(gw, k, u, hoy) {
  var day = new Date().toISOString().substring(0, 10), now = Date.now();
  if (k === null) { var td = gw.totals.get('blob'); if (hoy && u > (td && td.day === day ? td.n : 0)) gw.totals.set('blob', { day: day, n: u }); return; }
  if (!Array.isArray(u) || (!u[1] && !u[2])) return;
  var b = gw.blobBytes.get(k);
  if (!b) { b = { h0: now, h: 0, day: day, d: 0 }; gw.blobBytes.set(k, b); }
  if (b.day !== day) { b.day = day; b.d = 0; }
  if (now - b.h0 >= 3600000 || now < b.h0) { b.h0 = now; b.h = 0; }
  if (u[1] && u[1] >= b.h) { b.h0 = u[0]; b.h = u[1]; }
  if (hoy && u[2] > b.d) b.d = u[2];
}

/** Para el diagnóstico: si ESTE teléfono podría dar el comprobante y, si no, por qué (el nativo lo mira cada semana). Nada que lo identifique. */
var _propio = '';
export function comprobanteTexto() { return 'comprobante de app oficial: ' + (_propio || 'sin mirar aún') + '\n'; } // i18n-ok: diagnóstico

export function GwPresta() {
  this._m = new Map(); // persona o enlace → { dia, n: bytes subidos hoy }
  this._cta = { datos: 0, bolsa: 0 }; // F-178: mis datos móviles de este mes para otros y la bolsa de hoy, según el nativo
  this._ofi = new Map(); // quién probó llevar la app oficial → hasta cuándo se le cree sin volver a preguntar al nativo
  this._mar = new Map(); // F-192: enlace de paso → { k: 'm|' y la marca de su teléfono, z: ese enlace, dia }
  this._ya = new Set();  // trozos ya contados como prestados
}
GwPresta.prototype = {
  _de: function(k) {
    var dia = new Date().toDateString(), c = this._m.get(k);
    if (!c || c.dia !== dia) { c = { dia: dia, n: 0 }; this._m.delete(k); this._m.set(k, c); if (this._m.size > GENTE_MAX) { var it = this._m.keys(), v = it.next().value; this._m.delete(v === SIN_MARCA ? it.next().value : v); } }
    return c;
  },
  _anota: function(from, n, gw, dev, ya) {
    var c = this._de(from), suyo = _suyo(gw, from, dev); c.n += n;
    var self = this; return _pide('sube', { id: from, bytes: n, suyo: suyo, archivo: !!ya }).then(function(o) {
      if (!o) return;
      if (o.sube > c.n) c.n = o.sube; // lo que subió con la app cerrada también cuenta
      c.ok = o.comprobado === true; self._cree(from, c.ok); self._oyeCta(o);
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
    var self = this, c = this._de(from); if (typeof d !== 'string' || d.length > 40000 || !_suyo(gw, from, dev)) return;
    _pide('comprueba', { id: from, d: d }).then(function(o) { if (!o || o.comprobado !== true) return; var nuevo = !c.ok; c.ok = true; self._cree(from, true); if (nuevo) gw._srvAsk(from, dev); }); // y se lo digo con otra oferta
  },
  // Me preguntó: se lee su cuenta para tenerla cuando suba algo
  pregunta: function(from, gw, dev) { return this._anota(gw && gw._paso(dev) ? this.marca(gw, dev) || SIN_MARCA : from, 0); },
  // F-192: quien está de paso se cuenta por la marca de su teléfono, que dura el día (GwMarca.kt), y no por conexión. El saludo lo lleva el nativo,
  // en un solo sitio: un mensaje puede entrar por aquí y el siguiente por el puente sin la app
  marca: function(gw, dev) { var c = this._mar.get(_mac(dev)); return c && c.z === gw._paso(dev) && c.dia === new Date().toDateString() ? c.k : ''; },
  ofreceMarca: function(gw, dev, e, a) {
    if (typeof e !== 'string' || e.length > 200) { gw._tx(dev, a); return; }
    var z = gw._paso(dev);
    _pide('marcaOfrece', { enlace: String(dev), e: e }).then(function(o) {
      if (gw._paso(dev) !== z) return; // ya no es el mismo enlace: volverá a preguntar
      if (o && o.e && o.t) { a.e = o.e; a.t = o.t; }
      gw._tx(dev, a);
    });
  },
  // Con la sesión abierta aquí, el saludo de hoy pudo atenderlo el puente sin la app
  miraMarca: function(gw, dev) { if (!this.marca(gw, dev)) this.oyeMarca(gw, dev); },
  // d = la suya, sellada; sin d, la que ya recibió el nativo
  oyeMarca: function(gw, dev, d) {
    var self = this, z = gw._paso(dev); if (!z || (d !== undefined && (typeof d !== 'string' || d.length > 200))) return;
    _pide(d === undefined ? 'marcaDe' : 'marcaOye', { enlace: String(dev), d: d }).then(function(o) {
      if (!o || !/^[0-9a-f]{32}$/.test(o.marca) || gw._paso(dev) !== z) return;
      var m = _mac(dev), k = 'm|' + o.marca; self._mar.delete(m); self._mar.set(m, { k: k, z: z, dia: new Date().toDateString() });
      if (self._mar.size > 100) self._mar.delete(self._mar.keys().next().value);
      self._anota(k, 0); // lo que ya gastó hoy
    });
  },
  // Me pidió con algo que mandar y no tengo internet (pasado el margen de un cambio de red). Si podía o no, lo mira el nativo (GwCulpaHome)
  falla: function() { _pide('falla'); },
  // ¿Le subo este sobre? (y lo cuenta). Por persona y por enlace: decir otro nombre no da otros 50 KB
  sube: function(from, link, bytes, gw, dev) {
    if (gw._paso(dev)) {
      this.miraMarca(gw, dev); var k = this.marca(gw, dev) || SIN_MARCA, si = this._de(k).n < GW_RECIP.BYTES_DIA;
      this._anota(k, si ? bytes : 0, gw, dev); return si;
    }
    if (ayudo(gw, from, dev) || (this._de(from).ok && _suyo(gw, from, dev))) return true;
    var l = this._de('l|' + link);
    if (this._de(from).n >= GW_RECIP.BYTES_DIA || l.n >= GW_RECIP.BYTES_DIA) { this._anota(from, 0, gw, dev); return false; } // (por si toca pedirle otra vez el comprobante)
    l.n += bytes; this._anota(from, bytes, gw, dev);
    return true;
  },
  // (no por día, como los textos: a medianoche un archivo a medias se cortaba)
  _cree: function(from, si) { this._ofi.delete(from); if (si) { this._ofi.set(from, Date.now() + OFICIAL_MS); if (this._ofi.size > GENTE_MAX) this._ofi.delete(this._ofi.keys().next().value); } },
  // F-178 (dueño 25-12: todos con todos). ¿Le paso n bytes más de archivos? A quien probó que lleva la app oficial, con los topes de siempre
  // (_blobSpend): ya se limita él. A los demás (un desconocido, o un teléfono que no puede probarlo), de una bolsa pequeña entre todos ellos: así una
  // app modificada saca de cada teléfono, como mucho, eso. Y con mis datos móviles, hasta un tope al mes.
  _oficial: function(gw, from, dev) { return (this._ofi.get(from) || 0) > Date.now() && _suyo(gw, from, dev); },
  _conDatos: function(gw) { return !(gw.net && gw.net.wifi && !gw.net._datos); },
  pasa: function(gw, from, dev, n) {
    if (this._conDatos(gw) && this._cta.datos + n > GW_CUENTA.DATOS_MES) return false;
    if (this._oficial(gw, from, dev)) return true;
    return this._cta.bolsa + n <= GW_CUENTA.BOLSA_DIA; // entera para un enlace si nadie más la usa: un archivo de 5 MB cabe, como dice la hoja
  },
  // F-182: ¿le cabe un trozo más, con TODOS los topes? Es lo que se le dice (f:1 / f:0): sin los de por hora y día insistía sin parar
  quepa: function(gw, from, dev) { return this.pasa(gw, from, dev, TROZO_MAX) && gw._blobSpend(from, TROZO_MAX, dev, true); },
  dice: function(gw, s) { s.cabe = this.quepa(gw, s.from, s.dev); return s.cabe ? 1 : 0; },
  // Lo mismo en una oferta: queda apuntado en su sesión, para que ni se repita ni se calle si cambia
  ofrece: function(gw, from, dev) { var c = this.quepa(gw, from, dev); gw.sess.forEach(function(s) { if (s.from === from && gw._sameLink(s.dev, dev)) s.cabe = c; }); return c ? 1 : 0; },
  // Con la sesión abierta, si cambió se le dice con otra oferta. Mientras no quepa se vuelve a leer la cuenta del nativo: la bolsa se vacía al cambiar el día
  avisa: function(gw, s) { if (!s.open || gw._canShare() !== 'ok') return; if (this.quepa(gw, s.from, s.dev) !== !!s.cabe) { gw._srvAsk(s.from, s.dev); return; }
    var now = Date.now(); if (!s.cabe && Math.abs(now - (s.miraAt || 0)) >= MIRA_MS) { s.miraAt = now; this._anota(s.from, 0, gw, s.dev); }
  },
  _oyeCta: function(o) { if (o && o.cuenta) this._cta = { datos: o.cuenta.datos || 0, bolsa: o.cuenta.bolsa || 0 }; },
  gasta: function(gw, from, dev, n) {
    var self = this, oye = function(o) { self._oyeCta(o); };
    if (this._conDatos(gw)) { this._cta.datos += n; _pide('archivoDatos', { bytes: n }).then(oye); }
    if (this._oficial(gw, from, dev)) return;
    this._cta.bolsa += n;
    _pide('archivoBolsa', { bytes: n }).then(oye);
  },
  // F-184: los topes por hora y por día (por persona, por enlace y en total) son UNA cuenta con la del puente sin la app, guardada en el nativo
  // (GwTopes.kt). PORQUÉ: cada lado llevaba la suya en memoria, y al cerrar o abrir la app se podía prestar otra vez el día entero. Aquí se
  // decide con lo que se sabe, al momento, y lo que diga el nativo lo pone al día (n = 0: solo preguntar)
  tope: function(gw, from, dev, n) {
    var lk = gw._topeKey(dev);
    _pide('tope', { id: from, enlace: lk, bytes: n }).then(function(o) {
      if (!o || !o.tope) return;
      var hoy = o.tope.dia === Math.floor(Date.now() / 86400000); // una respuesta de antes de la medianoche no es gasto de hoy
      _topeOye(gw, from, o.tope.de, hoy); _topeOye(gw, 'link|' + lk, o.tope.enlace, hoy); _topeOye(gw, null, o.tope.t, hoy);
    });
  },
  // Al abrirle la sesión, y no a los 25 KB: su primer archivo ya se reconoce. A un desconocido no se le pide (los certificados lo distinguirían)
  pideComprobante: function(gw, from, dev) { if (!this._oficial(gw, from, dev)) this._anota(from, 0, gw, dev, true); },
  // Subió por mí: el préstamo cuenta cuando el relé lo ACEPTA, no por abrir la sesión
  // bytes = es un trozo de archivo: suma a lo que he prestado (F-178)
  subido: function(s, id, bytes) {
    if (!id) return;
    s.subidos = s.subidos || new Map(); s.subidos.set(id, bytes || 0);
    if (s.subidos.size > SUBIDOS_MAX) s.subidos.delete(s.subidos.keys().next().value);
  },
  baja: function(s, d) {
    if (!s.subidos || !s.subidos.size || d.slice(0, 5) !== '["OK"') return;
    var o; try { o = JSON.parse(d); } catch (e) { return; }
    var n = s.subidos.get(o[1]); if (!s.subidos.delete(o[1]) || o[2] !== true) return;
    if (n && !this._ya.has(o[1])) { this._ya.add(o[1]); if (this._ya.size > 2000) this._ya.delete(this._ya.values().next().value); _pide('archivoPresta', { bytes: n }); }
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
  salto: function(from, bytes) { if (bytes) _pide('archivoPresta', { bytes: bytes }); var dia = new Date().toDateString(); if (this._saltoDia !== dia) { this._saltoDia = dia; _pide('presto', { id: from }); } }
};
