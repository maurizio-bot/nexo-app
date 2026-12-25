// F-150 (regla cerrada con el dueño, 24-12 10:03–10:41 UTC): el internet prestado es RECÍPROCO. A quien le piden tres días distintos en
// siete y nunca presta (con señal y pudiendo) se le recorta una semana lo que él pide: 50 KB al día de textos suyos y ningún archivo. En
// cuanto presta, se levanta todo; si reincide sin prestar, 2, 4 y hasta 8 semanas. También es falla pedir, apagar el Bluetooth y dejarlo
// apagado hasta la siguiente vez que lo usa. Si nadie le pide y no hace eso, nunca pasa nada.
//
// Una cuenta NUEVA (creada en este teléfono, no recuperada) empieza con los mismos 50 KB al día, entre todos los que le presten, hasta su
// primer préstamo o siete días: si no, borrar los datos y crear otra devolvía el internet sin tope. Quien ya tenía cuenta no es nuevo.
//
// Solo la REGLA: sin red, disco ni reloj (quien llama pasa el día LOCAL como número, y guarda `texto()`). Gemelo en Kotlin: GwRecip.kt,
// con los mismos vectores (tests/vectores/gw_recip.json). Qué es una falla (señal, modo avión, batería, tope) lo decide quien llama.
export var GW_RECIP = { FALLAS: 3, VENTANA_DIAS: 7, SEMANAS_MAX: 8, BYTES_DIA: 50 * 1024, LEVANTA_DIAS: 30, NUEVA_DIAS: 7 };
var ID_MAX = 16; // del id del sobre basta el principio: solo distingue los de un mismo día

function _n(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? Math.floor(x) : 0; }

export function GwRecip(texto) {
  var d = null;
  try { d = JSON.parse(texto); } catch (e) {}
  if (!d || typeof d !== 'object') d = {};
  this.f = Array.isArray(d.f) ? d.f.map(_n).filter(Boolean) : []; // días con falla
  this.u = _n(d.u);                                   // último día en que prestó
  this.h = _n(d.h);                                   // recortado hasta este día (sin incluirlo)
  this.s = Math.min(_n(d.s), GW_RECIP.SEMANAS_MAX);   // semanas del último recorte (0 = ninguno desde que prestó)
  this.gd = _n(d.gd); this.gb = _n(d.gb);             // gasto: día y bytes
  this.gi = Array.isArray(d.gi) ? d.gi.map(String) : []; // sobres ya contados ese día
  this.b = d.b === 1 || d.b === 0 ? d.b : -1;         // Bluetooth: 1 encendido, 0 apagado, -1 no se sabe
  this.p = _n(d.p);                                   // día en que pidió en esta vuelta
  this.a = d.a === 1 ? 1 : 0;                         // recorte sin decir todavía a la persona
  this.l = {}; if (d.l && typeof d.l === 'object') for (var k in d.l) if (_n(d.l[k])) this.l[k] = _n(d.l[k]); // a quién le presté para quitar un recorte, y qué día
  this.q = _n(d.q);                                   // pidió ese día y luego lo apagó: pendiente de ver si sigue así
  this.n = _n(d.n); this.ni = typeof d.ni === 'string' ? d.ni : ''; // cuenta creada aquí: qué día y cuál
  this.nc = d.nc === 1 ? 1 : 0;                       // y si ese día está sin comprobar
}
GwRecip.prototype = {
  texto: function() { return JSON.stringify({ f: this.f, u: this.u, h: this.h, s: this.s, gd: this.gd, gb: this.gb, gi: this.gi, b: this.b, p: this.p, q: this.q, a: this.a, l: this.l, n: this.n, ni: this.ni, nc: this.nc }); },
  semanas: function() { return this.s; },
  recortado: function(hoy) {
    // Si el reloj estaba adelantado y vuelve a su hora, el recorte no puede durar más de lo suyo.
    if (this.h > hoy + 7 * this.s) this.h = hoy + 7 * this.s;
    return hoy < this.h;
  },
  // segura = false: la hora de hoy no está comprobada (la fecha del teléfono se mueve). Es nueva hasta que lo esté, y ese día empiezan sus siete
  fija: function(hoy) { if (!this.nc) return; this.nc = 0; this.n = hoy; },
  nace: function(hoy, id, segura) { this.n = hoy; this.nc = segura === false ? 1 : 0; this.ni = String(id || ''); this.gd = 0; this.gb = 0; this.gi = []; },
  soy: function(id) { if (id && this.n && id !== this.ni) { this.n = 0; this.nc = 0; this.ni = ''; } }, // recuperada o traída de otro teléfono: no es nueva
  nueva: function(hoy) {
    if (this.nc) return true;
    if (this.n > hoy + 1) this.n = hoy; // la fecha estaba adelantada
    return this.n > 0 && this.u < this.n && hoy < this.n + GW_RECIP.NUEVA_DIAS;
  },
  limitado: function(hoy) { return this.recortado(hoy) || this.nueva(hoy); },
  // Me pidieron y no presté pudiendo. dia = el de la falla; hoy = el de ahora. Devuelve si empieza un recorte.
  falla: function(dia, hoy) {
    if (this.recortado(hoy)) return false; // el recorte dura lo suyo y se quita solo: lo de dentro no cuenta para el siguiente
    // hoy + 1: al viajar hacia el oeste, el día puede retroceder uno.
    this.f = this.f.filter(function(x) { return x > hoy - GW_RECIP.VENTANA_DIAS && x <= hoy + 1; });
    if (dia === this.u || dia <= hoy - GW_RECIP.VENTANA_DIAS || this.f.indexOf(dia) >= 0) return false;
    this.f.push(dia);
    if (this.f.length < GW_RECIP.FALLAS) return false;
    this.f = [];
    this.s = this.s ? Math.min(this.s * 2, GW_RECIP.SEMANAS_MAX) : 1;
    this.h = hoy + 7 * this.s;
    if (!this.nueva(hoy)) { this.gd = 0; this.gb = 0; this.gi = []; } // la nueva ya gastaba: no se le devuelve
    this.a = 1;
    return true;
  },
  // La misma persona (de) solo quita un recorte una vez al mes: con un segundo teléfono propio bastaba prestarse a uno mismo. Si no lo quita,
  // tampoco cuenta como préstamo. Fuera de un recorte, prestar vale siempre.
  presto: function(dia, de) {
    if (de && this.recortado(dia)) {
      var l = this.l; Object.keys(l).forEach(function(k) { if (l[k] <= dia - GW_RECIP.LEVANTA_DIAS || l[k] > dia + 1) delete l[k]; });
      if (l[de]) return;
      l[de] = dia;
    }
    if (this.nc) { this.n = 0; this.nc = 0; this.ni = ''; }
    this.f = []; this.u = dia; this.h = 0; this.s = 0; this.gd = 0; this.gb = 0; this.gi = []; this.p = 0; this.q = 0; this.a = 0;
  },
  aviso: function(hoy) { return this.a === 1 && this.recortado(hoy); },
  visto: function() { this.a = 0; },
  // La vuelta del Bluetooth. `queda pendiente` (q) se resuelve la siguiente vez que lo usa: al abrir la app o al volver a pedir.
  _vuelta: function(hoy) { var q = this.q; this.q = 0; return q ? this.falla(q, hoy) : false; },
  pidio: function(hoy) { var r = this._vuelta(hoy); if (this.b !== 0) this.p = hoy; return r; },
  bt: function(encendido, baja, aLaVista) {
    var v = encendido ? 1 : 0;
    if (v === this.b) return;
    this.b = v;
    if (!v) { if (this.p && !baja) this.q = this.p; this.p = 0; }
    else if (aLaVista && this.q) { this.p = this.q; this.q = 0; } // apagar y encender sin salir de la app: sigue la misma vuelta
  },
  abre: function(hoy) { return this._vuelta(hoy); },
  // Bytes que le quedan hoy para textos suyos por internet prestado; -1 = sin recorte ni cuenta nueva, sin tope.
  queda: function(hoy) { if (!this.limitado(hoy)) return -1; return this.gd === hoy ? Math.max(0, GW_RECIP.BYTES_DIA - this.gb) : GW_RECIP.BYTES_DIA; },
  gasta: function(hoy, id, bytes) {
    if (!this.limitado(hoy)) return -1;
    if (this.gd !== hoy) { this.gd = hoy; this.gb = 0; this.gi = []; }
    var k = String(id).slice(0, ID_MAX);
    if (this.gi.indexOf(k) < 0) { this.gi.push(k); this.gb += _n(bytes); }
    return this.queda(hoy);
  }
};
