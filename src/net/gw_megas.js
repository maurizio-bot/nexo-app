// F-178, quien PIDE prestado: sus megas para fotos, audios y archivos pequeños por el internet de otro. La cuenta vive en el nativo (GwRecipCaja con
// la regla GwCuenta.kt, gemela de gw_cuenta.js), una para la app abierta y cerrada; aquí, lo último que dijo y las preguntas. Con internet propio,
// Bluetooth o Wi-Fi no se cuenta nada. Sin saldo el archivo espera (⏳): los textos siguen con lo suyo (gw_recorte.js).
// Sin importar net_link_shared.js (trae la criptografía): la hoja del puente y la guía cargan esto y no la necesitan
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

var TROZO = 40 * 1024, SOBRE = 700; // lo que añade cada trozo al pasar: el sobre firmado del relé

/** Lo que pesará al pasar por el puente un archivo de b64len caracteres */
export function pesaAlPasar(b64len) { var raw = Math.floor(b64len * 3 / 4); return Math.ceil(raw * 4 / 3) + SOBRE * Math.max(1, Math.ceil(raw / TROZO)); }

export function GwMegas(net) {
  this.net = net;
  this.c = null;            // { tiene, prestado, usado, … }; null = el nativo aún no lo dijo o no lleva la cuenta
  this._ab = new Map();     // archivo → la promesa de su sitio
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
  // Al arrancar no hay ninguno saliendo: lo apartado por la vez anterior vuelve
  arranca: function() { this.pide('archivoQuedan', { ids: [] }); }
};
