// F-162 (resto; coordinación 25-12). Con TODOS los relés a los que puede ir un texto en pausa por ritmo, el texto esperaba la pausa entera y,
// al acabar, a que algo lo volviera a mandar (medido: medianas de 25-56 s). Ahora:
//  1) UN texto de prueba en total (no uno por relé), a los 5 s de la pausa y otro a los 10 s, al relé probado menos veces y en pausa desde antes.
//     Lo acepta → los textos siguen por ese relé y lo pesado espera; no lo acepta → la pausa sigue igual, sin alargarla. Ninguna prueba a un
//     relé que pide ir más despacio, que dice cuánto esperar o que enseña su tope por minuto, ni con castigo o política.
//  2) al tocar la prueba, y al acabar la pausa, sale UN texto de los que esperan; los demás, cuando un relé acepta ese.
import { esperaPedida, topeDeRitmo } from '../core/ruta/politica_reles.js';
import { _relayHost } from './net_link_shared.js';
export var SONDA_MS = 5000, SONDA_N = 2;
var FRENA_MAX_MS = 900000, OTROS_MS = 300;
var nid = function(nx) { return String(nx || '').toLowerCase(); };
// ¿Se puede probar con un texto a un relé que dijo este «no»?
export function admiteSonda(msg) { return !esperaPedida(msg) && !topeDeRitmo(msg) && !/slow(er)? ?down|too fast|despacio/i.test(String(msg || '')); }

export var netSonda = {
  // r.sonda de una pausa que empezó con el «no» a algo ligero (lig): igual que la de lo pesado (net_publish), pero con turno
  _sondaLig(r, msg, now) { return admiteSonda(msg) ? { hasta: r.coolUntil, id: '', ok: false, lig: 1, n: 0, de: now } : null; },
  _sondaCuando(s) { // cuándo toca la siguiente prueba por este relé (Infinity: ninguna en esta pausa)
    var t = (this._sondaT || []).filter(function(x) { return x >= s.de; });
    return t.length >= SONDA_N ? Infinity : Math.max(s.de, t.length ? t[t.length - 1] : 0) + SONDA_MS;
  },
  _sondaToca(r, now) { var s = r && r.sonda; return !(s && s.lig) || now >= this._sondaCuando(s); },
  // De los relés en pausa por los que podría salir la prueba: los de lo pesado, como siempre; si no hay, UNO de los otros
  _sondaElige(list) {
    var a = list.filter(function(r) { return !(r.sonda && r.sonda.lig); });
    return a.length ? a : list.slice().sort(function(x, y) { return x.sonda.n - y.sonda.n || x.sonda.de - y.sonda.de; }).slice(0, 1);
  },
  _sondaSale(r, id, now) { r.sonda.id = id; if (r.sonda.lig) { r.sonda.n++; (this._sondaT || (this._sondaT = [])).push(now); if (this._sondaT.length > 20) this._sondaT.shift(); } },
  // Un texto a nx no pudo salir por la pausa: se recuerda para despertarlo
  _frenaPon(nx) {
    nx = nid(nx); if (!nx) return;
    var m = this._frenados || (this._frenados = new Map()); if (!m.has(nx)) m.set(nx, Date.now());
    this._frenaArma();
  },
  _frenaArma(min) { // min: el texto que se acaba de despertar tarda un momento en salir
    var self = this, now = Date.now(), at = Infinity;
    if (this._frenaT) { clearTimeout(this._frenaT); this._frenaT = null; }
    if (!this._frenados || !this._frenados.size) return;
    this.relays.forEach(function(r) {
      if (!r.open || !r.ws || r.gw || !(r.coolUntil > now)) return;
      at = Math.min(at, r.coolUntil + 100);
      var s = r.sonda; if (s && s.lig && !s.id && !s.ok && s.hasta === r.coolUntil) at = Math.min(at, Math.max(now + 100, self._sondaCuando(s) + 20));
    });
    if (at < Infinity) this._frenaT = setTimeout(function() { self._frenaT = null; self._frenaSale(false); }, Math.max(at - now, min || 0));
  },
  // todos = un relé acaba de aceptar un texto: sale lo de los demás, de uno en uno; si no, solo el que lleva más esperando
  _frenaSale(todos) {
    var self = this, m = this._frenados, ble = this.ble, now = Date.now(); if (!m || !m.size) return;
    m.forEach(function(t, nx) { if (now - t > FRENA_MAX_MS) m.delete(nx); });
    var l = Array.from(m.keys()); if (!todos) l = l.slice(0, 1);
    l.forEach(function(nx, i) {
      if (todos) m.delete(nx); else { m.delete(nx); m.set(nx, now); } // al final de la cola: la próxima vez, otro
      setTimeout(function() {
        var bo = ble && ble._resendBackoff && ble._resendBackoff.get(nx); if (bo && !bo.dormido) { if (bo.timer) { clearTimeout(bo.timer); bo.timer = null; } bo.until = 0; }
        console.log('[NET] ' + nx + ': un texto esperaba la pausa de los relés: ' + (todos ? 'ya hay uno que acepta' : 'se prueba ahora')); // i18n-ok: registro
        try { if (ble && typeof ble._avisar === 'function') ble._avisar(nx, 'pausa_reles'); } catch (e) {}
      }, i * OTROS_MS);
    });
    if (!todos) this._frenaArma(1000);
  },
  _sondaNo(r, url) { // el relé tampoco aceptó el texto de prueba
    var s = r.sonda; s.id = ''; s.ok = false;
    console.log('[NET] ' + _relayHost(url) + ' tampoco acepta el mensaje de prueba: sigue en pausa ' + Math.round((r.coolUntil - Date.now()) / 1000) + ' s'); // i18n-ok: registro
    this._frenaArma();
  },
};
