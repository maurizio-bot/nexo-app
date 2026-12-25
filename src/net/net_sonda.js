// F-162 (resto; coordinación 25-12). Con TODOS los relés a los que puede ir un texto en pausa por ritmo, el texto esperaba la pausa entera y,
// al acabar, a que algo lo volviera a mandar (medido: medianas de 25-56 s). Ahora:
//  1) UN texto de prueba en total (no uno por relé), a los 5 s de la pausa y otro a los 10 s, al relé probado menos veces y en pausa desde antes.
//     Lo acepta → los textos siguen por ese relé y lo pesado espera; no lo acepta → la pausa sigue igual, sin alargarla. Ninguna prueba a un
//     relé que pide ir más despacio, que dice cuánto esperar o que enseña su tope por minuto, ni con castigo o política.
//     Las pausas de varios relés que se pisan cuentan como UNA (this._sondaEp): dos pruebas entre todos.
//  2) al tocar la prueba, al aceptarla un relé y al acabar la pausa, sale lo que esperaba, un contacto cada vez; quien no tiene ya nada que mandar
//     sale de la lista y se sigue con el siguiente. Cada uno espera SUS relés (los que lo frenaron), no cualquiera.
import { esperaPedida, topeDeRitmo } from '../core/ruta/politica_reles.js';
import { _relayHost } from './net_link_shared.js';
export var SONDA_MS = 5000, SONDA_N = 2;
var PASO_MS = 500, TURNO_MS = 1000, DESPIERTA_MAX = 8;
var nid = function(nx) { return String(nx || '').toLowerCase(); };
// ¿Se puede probar con un texto a un relé que dijo este «no»?
export function admiteSonda(msg) { return !esperaPedida(msg) && !topeDeRitmo(msg) && !/slow(er)? ?down|too fast|despacio/i.test(String(msg || '')); }

export var netSonda = {
  // r.sonda de una pausa que empezó con el «no» a algo ligero (lig): igual que la de lo pesado (net_publish), pero con turno. ya = pruebas ya gastadas
  _sondaLig(r, msg, now, ya) {
    var e = this._sondaEp, otra = false; this.relays.forEach(function(x) { if (x !== r && x.sonda && x.coolUntil > now) otra = true; });
    if (!e || !otra) e = this._sondaEp = { n: 0, ult: 0, desp: 0 };
    e.n = Math.max(e.n, ya || 0);
    return admiteSonda(msg) ? { hasta: r.coolUntil, id: '', ok: false, lig: 1, n: 0, de: now } : null;
  },
  _sondaCuando(s) { var e = this._sondaEp; return !e || e.n >= SONDA_N ? Infinity : Math.max(s.de, e.ult) + SONDA_MS; }, // cuándo toca (Infinity: ninguna ya en esta pausa)
  _sondaToca(r, now) { var s = r && r.sonda; return !(s && s.lig) || now >= this._sondaCuando(s); },
  // De los relés en pausa por los que podría salir la prueba: los de lo pesado, como siempre; si no hay, UNO de los otros
  _sondaElige(list) {
    var a = list.filter(function(r) { return !(r.sonda && r.sonda.lig); });
    return a.length ? a : list.slice().sort(function(x, y) { return x.sonda.n - y.sonda.n || x.sonda.de - y.sonda.de; }).slice(0, 1);
  },
  _sondaSale(r, id, now) { var s = r.sonda; s.id = id; if (s.lig) { s.n++; this._sondaEp.n++; this._sondaEp.ult = now; } },
  // «No» de ritmo a algo ligero con el relé ya en pausa por lo ligero: ni la dobla ni la alarga (salvo lo que pida el relé). true = atendido
  _sondaNo(r, url, msg, id, now) {
    var s = r.sonda, suya = s.ok || s.id === id;
    if (suya) { s.id = ''; s.ok = false; this._limCuenta('prueba_no'); console.log('[NET] ' + _relayHost(url) + ' tampoco acepta el mensaje de prueba: sigue en pausa ' + Math.round((r.coolUntil - now) / 1000) + ' s'); } // i18n-ok: registro
    if (!admiteSonda(msg)) {
      if (topeDeRitmo(msg)) this._relayLearnCap(url, r, now);
      r.sonda = null; r.coolUntil = Math.max(r.coolUntil, now + esperaPedida(msg));
    }
    this._frenaArma();
  },
  // Un texto a nx no pudo salir por la pausa de esos relés: se recuerda para despertarlo
  _frenaPon(nx, urls) {
    nx = nid(nx); if (!nx) return;
    var m = this._frenados || (this._frenados = new Map()), x = m.get(nx);
    if (x) x.urls = urls; else m.set(nx, { urls: urls });
    this._frenaArma();
  },
  // De los relés que frenaron a nx: cuándo puede salir algo suyo. 0 = ya; prueba = por una prueba; Infinity = no se sabe (cerrados)
  _frenaCuando(x, now) {
    var self = this, o = { at: Infinity, prueba: false }, e = this._sondaEp;
    x.urls.forEach(function(u) {
      var r = self.relays.get(u); if (!r || !r.open || !r.ws || r.gw) return;
      if (!self.relayCooling(r, now)) { o.at = 0; o.prueba = false; return; }
      if (r.coolUntil + 100 < o.at) { o.at = r.coolUntil + 100; o.prueba = false; }
      var s = r.sonda; if (!(s && s.lig && !s.id && s.hasta === r.coolUntil) || !e || e.desp >= DESPIERTA_MAX) return;
      var t = Math.max(now, self._sondaCuando(s)); if (t < o.at) { o.at = t; o.prueba = true; }
    });
    return o;
  },
  _frenaArma(min) {
    var self = this, now = Date.now(), at = Infinity;
    if (this._frenaT) { clearTimeout(this._frenaT); this._frenaT = null; }
    if (!this._frenados) return;
    this._frenados.forEach(function(x) { at = Math.min(at, self._frenaCuando(x, now).at); });
    if (at < Infinity) this._frenaT = setTimeout(function() { self._frenaT = null; self._frenaSale(); }, Math.max(at - now + 20, min || 0, (this._frenaHasta || 0) - now, 20));
  },
  _frenaSale() {
    var self = this, now = Date.now(), nx = '', prueba = false;
    this._frenados.forEach(function(x, k) { if (nx) return; var c = self._frenaCuando(x, now); if (c.at <= now) { nx = k; prueba = c.prueba; } });
    if (nx) {
      this._frenados.delete(nx); // si lo vuelven a frenar, entra al final
      if (prueba) this._sondaEp.desp++;
      var ble = this.ble, bo = ble && ble._resendBackoff && ble._resendBackoff.get(nx);
      if (bo && !bo.dormido) { if (bo.timer) { clearTimeout(bo.timer); bo.timer = null; } bo.until = 0; }
      console.log('[NET] ' + nx + ': un texto esperaba la pausa de los relés: ' + (prueba ? 'se prueba ahora' : 'ya puede salir')); // i18n-ok: registro
      try { if (ble && typeof ble._avisar === 'function') ble._avisar(nx, 'pausa_reles'); } catch (e) {}
      this._frenaHasta = now + (prueba ? TURNO_MS : PASO_MS); // lo despertado tarda un momento en salir
    }
    this._frenaArma();
  },
};
