// F-178, quien PIDE prestado: sus megas para fotos, audios y archivos pequeños por el internet de otro. La cuenta vive en el nativo (GwRecipCaja con
// la regla GwCuenta.kt, gemela de gw_cuenta.js), una para la app abierta y cerrada; aquí, lo último que dijo y las preguntas. Con internet propio,
// Bluetooth o Wi-Fi no se cuenta nada. Sin saldo el archivo espera (⏳): los textos siguen con lo suyo (gw_recorte.js).
// Sin importar net_link_shared.js (trae la criptografía): la hoja del puente y la guía cargan esto y no la necesitan
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

var LLENO_MS = 3600000; // F-182: el tope de un puente que se libera antes es el de la hora (gw_topes.js)
var REPASO_MS = 15000;
var PREGUNTA_MS = 600000;
var TROZO = 40 * 1024, SOBRE = 700; // lo que añade cada trozo al pasar: el sobre firmado del relé

/** Lo que pesará al pasar por el puente un archivo de b64len caracteres */
export function pesaAlPasar(b64len) { var raw = Math.floor(b64len * 3 / 4); return Math.ceil(raw * 4 / 3) + SOBRE * Math.max(1, Math.ceil(raw / TROZO)); }

export function GwMegas(net) {
  this.net = net;
  this.c = null;            // { tiene, prestado, usado, … }; null = el nativo aún no lo dijo o no lleva la cuenta
  this._ab = new Map();     // archivo → la promesa de su sitio
  this._llenos = new Map(); // F-182: puente → { at, dia }: dijo que no a un trozo y todavía no ha vuelto a decir si le caben
}
GwMegas.prototype = {
  // Toda respuesta del nativo trae la cuenta (también las de gw_recorte.js y gw_presta.js)
  oye: function(o) {
    if (!o || !o.cuenta || typeof o.cuenta.tiene !== 'number') return;
    var antes = this.c; this.c = o.cuenta;
    try { window.dispatchEvent(new CustomEvent('nexo:gwcuenta')); } catch (e) {}
    // Volvió a tener (prestó, o es otro mes): lo que esperaba se intenta ya, sin esperar a su turno
    if (antes && o.cuenta.tiene > antes.tiene + 1024 && !this._ab.size && this.net && this.net.gwOnly()) { try { this.net.ble._netOnline(); } catch (e2) {} }
  },
  pide: function(op, extra) {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.gwRecip !== 'function') return Promise.resolve(null);
    return Promise.resolve(pl.gwRecip(Object.assign({ op: op }, extra))).then(function(o) { self.oye(o); return o; }).catch(function(e) { console.warn('[GW] cuenta de archivos prestados: ' + (e && e.message)); return null; }); // i18n-ok: registro
  },
  // ¿Cabe ahora un archivo así? Sin cuenta (una versión del nativo sin ella) no se frena
  cabe: function(b64len) { return !this.c || pesaAlPasar(b64len) <= this.c.tiene; },
  // Aparta el archivo entero antes de empezar. Con otro a la vez, manda el nativo
  abre: function(id, bytes) {
    var self = this, p = this._ab.get(id);
    if (!p) { p = this.pide('archivoAbre', { id: id, bytes: bytes }).then(function(o) { var si = !o || o.ok !== false; if (!si) self._ab.delete(id); return si; }); this._ab.set(id, p); }
    return p;
  },
  paga: function(id, bytes) { if (this._ab.has(id)) this.pide('archivoUsa', { id: id, bytes: bytes }); },
  cierra: function(id) { if (this._ab.delete(id)) this.pide('archivoCierra', { id: id }); },
  // F-182: el puente dijo que un trozo no le cabe. Insistir gasta su Bluetooth y el mío para nada: por él no va ninguno hasta que cambie algo. Uno de
  // ahora lo dice (f:0 y, cuando le vuelve a caber, f:1); uno de antes sigue diciendo f:1 estando lleno, y con ese se espera una hora u otro día
  // F-186: si su aviso de que ya no caben se perdió, tampoco valdría el de que ya caben (parece uno de antes): al primer «no» se le pregunta
  noCabe: function(b) {
    if (!b || b.files === false) return;
    var nuevo = !this.lleno(b.nx);
    this._llenos.set(b.nx, { at: Date.now(), dia: new Date().toDateString() });
    if (nuevo) this._pregunta(b);
  }, // (el que ya avisó, avisará: un «no» que iba de camino no cuenta)
  lleno: function(nx) { var x = this._llenos.get(nx), va = x ? Date.now() - x.at : -1; return va >= 0 && va < LLENO_MS && x.dia === new Date().toDateString(); },
  // Lo que dice el puente b de si le caben archivos: al ofrecerse, al abrir (abre) o cuando cambia
  dice: function(b, si, abre) {
    var antes = b.files; b.files = si; b.dijoAt = Date.now();
    if (!si || antes === false) this._llenos.delete(b.nx);
    if (si && (antes === false || (abre && this.net.gw.bridges.size > 1))) this.reintenta();
  },
  _pregunta: function(b) { var gw = this.net && this.net.gw; b.dijoAt = Date.now(); if (gw && b.dev) gw._tx(b.dev, { op: 'q' }); },
  repasa: function() { var self = this, n = this._llenos.size; Array.from(this._llenos.keys()).forEach(function(nx) { if (!self.lleno(nx)) self._llenos.delete(nx); }); if (this._llenos.size < n) this.reintenta();
    // El aviso de que ya caben se manda una vez y se puede perder, y uno de antes no lo manda: de vez en cuando se le pregunta
    var gw = this.net && this.net.gw, now = Date.now(); if (gw) gw.bridges.forEach(function(b) { if ((b.files === false || self._llenos.has(b.nx)) && Math.abs(now - (b.dijoAt || 0)) >= PREGUNTA_MS) self._pregunta(b); });
  },
  // Lo que esperaba, ya; con un mínimo entre una vez y otra: un puente que cambiara de idea sin parar me haría repasar toda la bandeja cada vez
  // (y si después no pasa ningún trozo, cada vez más: hasta 2 min)
  paso: function() { this._rN = 0; },
  reintenta: function() {
    var self = this; if (this._rT) return;
    var falta = (this._rAt || 0) + REPASO_MS * Math.pow(2, Math.min(3, this._rN || 0)) - Date.now();
    this._rT = setTimeout(function() { self._rT = null; self._rAt = Date.now(); self._rN = (self._rN || 0) + 1; if (self.net && self.net.gwOnly()) { try { self.net.ble._netOnline(); } catch (e) {} } }, Math.max(800, Math.min(8 * REPASO_MS, falta)));
  },
  // Al arrancar no hay ninguno saliendo: lo apartado por la vez anterior vuelve
  arranca: function() { this.pide('archivoQuedan', { ids: [] }); }
};
