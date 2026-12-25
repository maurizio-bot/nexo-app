// F-178 (dueño 25-12): el internet prestado PAREJO en fotos, audios y archivos pequeños: «lo que prestas es lo que te prestan». Cada teléfono lleva
// SOLO su cuenta y se limita él mismo: un regalo al mes para todos más lo que él haya prestado a cualquiera. Nadie apunta a quién ni cuándo. Los
// textos no cuentan aquí (gw_recip.js). Lo recibido tampoco: si no, cualquiera me la vaciaba mandándome fotos.
//   · Se gasta primero el regalo, que es lo que caduca; lo prestado sin usar pasa al mes siguiente, hasta FAVOR_MAX.
//   · Antes de empezar un archivo se aparta entero (`abre`), y paga solo lo que de verdad salió: dos fotos a la vez no gastan los mismos megas, y
//     reintentar no cuesta más que el tamaño del archivo.
//   · El mes no se renueva con una hora sin comprobar. Si la comprobada dice un mes anterior al guardado (la fecha estuvo adelantada), se adopta ese
//     mes sin tocar las sumas: mover la fecha no regala nada, y tampoco deja la cuenta clavada en 2030.
//
// Solo la REGLA: sin red, disco ni reloj (quien llama pasa el mes como año×12+mes y el día como número, y guarda `texto()`). Gemelo en Kotlin:
// GwCuenta.kt, con los mismos vectores (tests/vectores/gw_cuenta.json). Los topes, en un solo sitio cada uno:
var MB = 1048576;
export var GW_CUENTA = Object.freeze({
  REGALO: 25 * MB,       // al mes, para todos (dueño 25-12)
  FAVOR_MAX: 75 * MB,    // lo prestado que se guarda como mucho
  DATOS_MES: 100 * MB,   // de MIS datos móviles para archivos de otros, subida y bajada, al mes
  BOLSA_DIA: 10 * MB,    // archivos al día entre todos los que no han dado el comprobante de app oficial
  ABIERTOS: 40           // archivos a medio salir que se recuerdan
});

function _n(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? Math.floor(x) : 0; }

export function GwCuenta(texto) {
  var d = null, self = this;
  try { d = JSON.parse(texto); } catch (e) {}
  if (!d || typeof d !== 'object') d = {};
  this.m = _n(d.m);                                    // mes de las sumas (0 = aún ninguno)
  this.g = Math.min(_n(d.g), GW_CUENTA.REGALO);        // del regalo, lo gastado este mes
  this.f = Math.min(_n(d.f), GW_CUENTA.FAVOR_MAX);     // a favor: prestado y sin usar
  this.p = _n(d.p); this.t = _n(d.t);                  // este mes: he prestado, me han prestado
  this.d = _n(d.d);                                    // este mes: datos móviles míos para otros
  this.b = _n(d.b); this.bn = _n(d.bn);                // la bolsa: día y bytes
  this.v = _n(d.v);                                    // mes en que se le dijo que se le acabó
  this.a = [];                                         // a medio salir: [id, tamaño, ya pagado]
  (Array.isArray(d.a) ? d.a : []).forEach(function(x) { if (Array.isArray(x) && typeof x[0] === 'string' && _n(x[1])) self.a.push([x[0], _n(x[1]), Math.min(_n(x[2]), _n(x[1]))]); });
}
GwCuenta.prototype = {
  texto: function() { return JSON.stringify({ m: this.m, g: this.g, f: this.f, p: this.p, t: this.t, d: this.d, b: this.b, bn: this.bn, v: this.v, a: this.a }); },
  // El mes de ahora. seguro = la hora está comprobada (un relé, la red o quien me presta)
  mes: function(m, seguro) {
    if (this.m && (!seguro || m === this.m)) return;
    if (!this.m || m < this.m) { this.m = m; return; }
    this.m = m; this.g = 0; this.p = 0; this.t = 0; this.d = 0;
  },
  _aparte: function() { return this.a.reduce(function(s, x) { return s + x[1] - x[2]; }, 0); },
  // Lo que tengo para cuando lo necesite
  tiene: function() { return Math.max(0, GW_CUENTA.REGALO - this.g + this.f - this._aparte()); },
  prestado: function() { return this.p; },
  usado: function() { return this.t; },
  datosMes: function() { return this.d; },
  bolsaHoy: function(dia) { return dia > this.b ? 0 : this.bn; },
  _de: function(id) { return this.a.filter(function(x) { return x[0] === id; })[0]; },
  // ¿Puede empezar a salir este archivo por el internet de otro? Si cabe, queda apartado
  abre: function(id, bytes) {
    if (this._de(id)) return true;
    if (!_n(bytes) || bytes > this.tiene() || this.a.length >= GW_CUENTA.ABIERTOS) return false;
    this.a.push([id, _n(bytes), 0]);
    return true;
  },
  // Un trozo que el relé aceptó por el internet de otro. Devuelve lo que pagó
  usa: function(id, bytes) {
    var x = this._de(id); if (!x) return 0;
    var n = Math.min(_n(bytes), x[1] - x[2]), g = Math.min(n, GW_CUENTA.REGALO - this.g);
    x[2] += n; this.t += n; this.g += g; this.f = Math.max(0, this.f - (n - g));
    return n;
  },
  // Terminó, se canceló o siguió por otro camino: lo que no salió vuelve
  cierra: function(id) { this.a = this.a.filter(function(x) { return x[0] !== id; }); },
  // Al arrancar: solo siguen apartados los que aún están saliendo
  quedan: function(ids) { this.a = this.a.filter(function(x) { return ids.indexOf(x[0]) >= 0; }); },
  // Un trozo de otro que un relé aceptó por mi internet
  presta: function(bytes) { this.p += _n(bytes); this.f = Math.min(GW_CUENTA.FAVOR_MAX, this.f + _n(bytes)); },
  // Quien presta: ¿cabe en mis datos móviles de este mes? Si cabe, los gasta
  datos: function(bytes) { if (this.d + _n(bytes) > GW_CUENTA.DATOS_MES) return false; this.d += _n(bytes); return true; },
  // Quien presta: ¿cabe hoy en la bolsa de los que no han dado el comprobante? El día no vuelve atrás
  bolsa: function(dia, bytes) {
    if (dia > this.b) { this.b = dia; this.bn = 0; }
    if (this.bn + _n(bytes) > GW_CUENTA.BOLSA_DIA) return false;
    this.bn += _n(bytes); return true;
  },
  // ¿Se le dice ahora que se le acabó? Una vez al mes
  aviso: function() { if (!this.m || this.v === this.m) return false; this.v = this.m; return true; }
};
