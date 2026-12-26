// F-191: con los anuncios de rutas por internet espaciados (ble_relay_rutas.js) hay menos sobres que digan «sigo aquí». Métodos de NetLink.
// CHARLA: la marca «visto hasta» de cada relé (F-25) sube solo con lo que ESE relé entrega. Los anuncios de cada 30 s la empujaban más allá de lo
// recién hablado; sin ellos, una reconexión volvía a bajar la charla entera (3212). Mientras se habla y CHARLA_MS después salen como siempre; con
// eso la marca pasa del último mensaje más el margen, y ya callados pueden espaciarse. Desde dónde se pide al volver NO cambia.
export var CHARLA_MS = 5 * 60000;
var CALLADO_MS = 112000, SIN_RED_MAX_MS = 10 * 60000;
// Salen solos y no son charla: rutas, «¿estás?», la puesta al día de cada rato (ss y sr: si falta algo, lo que falta sí cuenta), calidad y llaves
var SOLOS_RE = /"(type|t)":"(rt|pv|ss|sr|cq|kx)"/;
function _solo(p) { return typeof p !== 'string' || !p || SOLOS_RE.test(p.slice(0, 80)); }

export const netCallado = {
  _charlaPon(nx, p) {
    if (Array.isArray(p) ? p.every(function(x) { return _solo(x && x.p); }) : _solo(p)) return; // varios en un sobre: basta uno que lo sea
    (this._charla || (this._charla = new Map())).set(nx, Date.now());
  },
  /** ¿Se ha hablado con él hace poco (un paquete suyo o mío que no salió solo)? Con el reloj atrasado de golpe, sí */
  charlaCon(nx) { var at = this._charla && this._charla.get(nx); return !!at && Date.now() - at < CHARLA_MS; },
  // «En línea» depende ahora de un solo aviso de su app (cada ~100 s): si se pierde uno, se le pregunta UNA vez antes de darlo por ido. Solo si lo
  // último fue de su APP: su parte nativa contesta siempre, y preguntarle a ella lo dejaría «en línea» sin fin
  _preguntaCallado(nx, p, sil, up) {
    if (!up || !p.up || p.torUp || sil < CALLADO_MS || p.preguntado === p.lastRx || !(p.appAt && p.lastRx - p.appAt < CALLADO_MS) || !this.online()) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    p.preguntado = p.lastRx; this._hello(nx, true);
  },
  // Sin red en el teléfono con los relés aún «abiertos» (nada mandado que lo descubra): ese rato el sordo soy yo (a0). Se apunta aparte para que
  // mientras dure nadie siga «en línea», y se descuenta al volver. Con un puente abierto sí se oye
  _sinRed() { if (!this._sinRedAt && !Array.from(this.relays.values()).some(function(r) { return r.gw && r.open; })) this._sinRedAt = Date.now(); },
  _sinRedFin() {
    var a = this._sinRedAt; this._sinRedAt = 0;
    if (!a || Date.now() - a > SIN_RED_MAX_MS) return; // tanto rato: nadie sigue «en línea» hasta oírlo
    if (!this._deafAt || a < this._deafAt) this._deafAt = a;
    this._deafEnd(Date.now());
  }
};
