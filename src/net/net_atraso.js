// net_atraso.js — F-215 (dueño 26-12): un contacto con el RELOJ ATRASADO. Prueba: relojatras.js.
// HECHO: a cada relé se le pide «desde» la fecha de lo último abierto (menos 2 min) y el relé aplica ese «desde» también a lo que entrega EN VIVO. Lo que
// escribe quien lleva la hora 10 min atrás quedaba fuera, también con los dos delante, hasta que su hora pasaba de la marca. Un margen mayor para todos
// volvía a bajar lo de todos. Ahora:
//  1. Cada petición lleva además un filtro sin ese límite (un día) que no trae lo guardado (limit 1: lo más nuevo, ya visto): lo suyo llega en vivo.
//  2. Lo que dejó con nadie escuchando: al oírle en vivo algo atrasado (basta su saludo) se pide a los relés SOLO lo suyo, desde lo último que se le oyó
//     en vivo, en SU reloj (state.atr: nx → [ms, atraso, cuándo fue de verdad]). No depende de cuánto va atrasado y, si no se perdió nada, trae ese mismo sobre y ya.
//  3. De quien ya se sabe que va atrasado (dos veces, con más de 1 min entre ellas, o con la app despierta desde antes: lo que esperó en una conexión
//     mientras el teléfono dormía parece atrasado y no lo es), cada petición lleva además lo suyo con ese atraso de más.
// La escucha del teléfono hace lo mismo (NetBgAtraso.kt) y las dos se pasan esas fechas (netBgConfig y netBgDrain: atr).
import { KIND, _rnd } from './net_link_shared.js';
import { _pageAwakeSince, _esperoDetras } from './net_relays.js';
import { bytesToHex } from '@noble/hashes/utils.js';
var ATRASO_MS = 115000, PARECE_MS = 60000, DIA_MS = 86400000, PIDE_TOPE = 200, GUARDA_MS = 7 * DIA_MS;

export const netAtraso = {
  // Las etiquetas de hoy de esta petición (las de ayer y las del buzón de días pasados ya van con su propio «desde», mucho más atrás)
  _vivoFiltro(ps) {
    var ay = this.tagAyer, vj = this.reqViejas, l = ps.filter(function(t) { return !(ay && ay.has(t)) && !(vj && vj.has(t)); });
    return l.length ? { kinds: [KIND], '#p': l, since: Math.floor((Date.now() - DIA_MS) / 1000), limit: 1 } : null;
  },
  // Los dos filtros, en una petición que se va a mandar
  _atrMas(r, req, ps, since) {
    if (r.gw || !ps.length) return; // un puente solo deja pasar peticiones de un filtro
    this._atrCorte(r, since);
    [this._vivoFiltro(ps), this._atrFiltro(ps, since)].forEach(function(f) { if (f) req.push(f); });
  },
  // Una petición nueva a un relé pudo dejar un rato sin escuchar: lo de los atrasados se mira otra vez
  _atrCorte(r, since) { this._atrN = (this._atrN || 0) + 1; if (r) r.atrDesde = r.atrDesde ? Math.min(r.atrDesde, since) : since; },
  // Lo de los que se sabe que van atrasados: desde el mismo sitio menos su atraso (el mayor, en un solo filtro)
  _atrFiltro(ps, since) {
    var m = this.state && this.state.atr, mias = new Set(), lag = 0, self = this;
    if (m) Object.keys(m).forEach(function(nx) { var l = Number(m[nx] && m[nx][1]) || 0; if (l > 0) { lag = Math.max(lag, l); self._atrTags(nx, mias); } });
    var l = mias.size ? ps.filter(function(t) { return mias.has(t); }) : [];
    return l.length ? { kinds: [KIND], '#p': l, since: Math.max(Math.floor((Date.now() - GUARDA_MS) / 1000), since - Math.ceil(lag / 1000) - 60), limit: PIDE_TOPE } : null;
  },
  _atrTags(nx, a) {
    this.inTags.forEach(function(x, t) { if (x === nx) a.add(t); });
    if (this.grpTagFrom) this.grpTagFrom.forEach(function(x, t) { if (x === nx) a.add(t); });
    return a;
  },
  // Llegó en vivo: se apunta al llegar (al abrirlo, un rato después, el relé ya pudo decir que acabó lo guardado)
  _atrLlega(r, ev) { if (r.liveSub === r.sub) (this._atrVivos || (this._atrVivos = new WeakSet())).add(ev); },
  // Un sobre de nx que se abrió bien. src: el relé, si vino por su petición de siempre
  _atrOye(nx, ev, src) {
    var at = (Number(ev && ev.created_at) || 0) * 1000, now = Date.now(), lag = now - at;
    if (!nx || !this.state || !(at > 0) || !src || !this._atrVivos || !this._atrVivos.has(ev)) return;
    if (lag <= ATRASO_MS || lag >= DIA_MS) { this._atrSube(nx, Math.min(at, now), 0); return; }
    if (_esperoDetras(at)) return; // F-287: mientras, lo de los atrasados lo lleva el teléfono; si lo va, lo dirá su siguiente mensaje
    var v = this._atrVio || (this._atrVio = new Map()), x = v.get(nx); if (!x || Math.abs(x.lag - lag) > PARECE_MS) v.set(nx, x = { lag: lag, t: now, n: x ? x.n : -1 });
    var sabe = now - x.t >= PARECE_MS || _pageAwakeSince(at) ? lag : -1;
    if (x.n === (this._atrN || 0)) { this._atrSube(nx, at, sabe); return; } // ya se pidió lo suyo desde la última petición a un relé
    x.n = this._atrN || 0;
    // Si cambió la hora de su teléfono entretanto: cuándo se le oyó de verdad (x[2]), en su reloj de ahora
    var u = this._atr()[nx] || [0], desde = u[0] > 0 ? Math.min(u[0], u[2] - lag - 30000) : (src.atrDesde || Math.floor(now / 1000)) * 1000 - lag;
    this._atrPide(nx, Math.max(desde, now - GUARDA_MS), at, sabe);
  },
  _atr() { return this.state.atr || (this.state.atr = {}); },
  // lag: 0 = va en hora; -1 = no se sabe (se queda lo que hubiera)
  _atrSube(nx, at, lag, vez) {
    vez = vez || Date.now();
    var m = this._atr(), x = m[nx], l = lag >= 0 ? Math.round(lag) : (x && x[1]) || 0;
    if (x && at <= x[0]) { x[1] = l; if (lag > 0) { x[0] = at; x[2] = vez; } return false; } // más atrás que antes y atrasado: cambió su hora
    m[nx] = [at, l, vez]; return true; // se guarda con la marca del relé, que sube con lo que llega
  },
  _atrPide(nx, desde, at, lag) {
    var self = this, mias = this._atrTags(nx, new Set()), n = 0;
    this.relays.forEach(function(r) {
      var ps = r.open && r.ws && r.sub && r.subPs ? r.subPs.filter(function(t) { return mias.has(t); }) : [];
      if (!ps.length) return;
      var id = 'at' + bytesToHex(_rnd(6)); (r.atrSubs || (r.atrSubs = new Map())).set(id, { nx: nx, at: at, lag: lag, vez: Date.now() }); n++;
      self._send(r, ['REQ', id, { kinds: [KIND], '#p': ps, since: Math.floor(desde / 1000), limit: PIDE_TOPE }]);
    });
    if (n) console.log('[NET] ' + nx + ' tiene el reloj atrasado: se pide lo suyo a ' + n + ' relé(s) desde lo último que se le oyó'); // i18n-ok: registro
  },
  // La respuesta a esa petición. true = era suya
  _atrMsg(r, m) {
    if (typeof m[1] !== 'string' || m[1].indexOf('at') !== 0 || (m[0] !== 'EVENT' && m[0] !== 'EOSE' && m[0] !== 'CLOSED')) return false;
    var p = r.atrSubs && r.atrSubs.get(m[1]);
    if (m[0] === 'EVENT') { if (p && m[2]) this._onEvent(m[2]); return true; } // sin relé: no sube marcas
    if (r.atrSubs) r.atrSubs.delete(m[1]);
    if (m[0] === 'EOSE') { this._send(r, ['CLOSE', m[1]]); if (p && this._atrSube(p.nx, p.at, p.lag, p.vez)) this._saveState(); }
    return true;
  },
  // Lo que se pasan la app y el teléfono. Del que ya no es contacto (ni miembro) no se guarda
  _atrCfg(list) {
    var m = this._atr(), min = Date.now() - GUARDA_MS, vale = new Set(list.map(function(c) { return c.nx; }));
    Object.keys(m).forEach(function(nx) { if (!vale.has(nx) || !Array.isArray(m[nx]) || !(m[nx][0] > min)) delete m[nx]; });
    return m;
  },
  _atrDe(atr) {
    var self = this;
    if (atr && typeof atr === 'object') Object.keys(atr).forEach(function(nx) { var x = atr[nx]; if (Array.isArray(x) && x[0] > 0 && x[2] <= Date.now() && !(x[2] <= (self._atr()[nx] || [])[2])) self._atr()[nx] = [Math.min(Number(x[0]), x[2]), Math.min(DIA_MS, Math.max(0, Number(x[1]) || 0)), x[2]]; });
  }
};
