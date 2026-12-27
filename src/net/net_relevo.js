// net_relevo.js — F-215: el relevo entre la app y la escucha del teléfono sin volver a bajar lo mismo. Al ocultarse, la app le da hasta dónde oyó
// CADA relé (netBgConfig: sb); al volver, él dice hasta dónde lo oyó (netBgDrain: oido, NetBgOido.kt) y sube la marca: solo se pide lo que falta.
// Métodos de NetLink (con los de F-25 de net_relays.js: _seenFrom, _seenUp).
import { _plugin } from './net_link_shared.js';
var OIDO_MS = 1500;
var GRUPOS_TOPE = 300; // GRP_BG_MAX de net_grp.js: con más, el teléfono no oye todas las etiquetas de grupo

export const netRelevo = {
  // Para la escucha nativa: hasta dónde oí cada relé (url → ms), menos el margen por relojes. También los que van en vivo: una conexión muerta
  // parece viva, y lo que no me dio es justo lo que hay que pedir (lo que ya abrí va en `vis`). Al que calla no le cuesta nada.
  _seenLag(since) {
    var m = (this.state && this.state.seenBy) || {}, out = {}, mg = this._sinceMarginS() * 1000, falta = this._unread;
    Object.keys(m).forEach(function(u) {
      var at = Number(m[u]) || 0, g = falta ? falta.get(u) : undefined;
      if (!(at > 0)) return;
      if (g > 0) at = Math.min(at, g); // aún le debía algo de antes
      at -= mg;
      if (at > 0 && at < since) out[u] = at;
    });
    return out;
  },
  // …y los sobres que ya abrí desde la marca más vieja (los 1000 más nuevos, 16 letras del id: NetBgSaved.VIS): al pedírselos otra vez a ese
  // relé, el nativo no los avisa como nuevos. Menos los que no se pudieron guardar (_bgSin): esos tienen que volver
  _seenIds(sb) {
    var ks = Object.keys(sb), l = [], sin = this._bgSin; if (!ks.length || !this._okAt) return l;
    var desde = Math.min.apply(null, ks.map(function(u) { return sb[u]; })) - 86400000; // un día más atrás: a un contacto con el reloj atrasado se le pide lo suyo desde antes (net_atraso.js)
    this._okAt.forEach(function(at, id) { if (at >= desde && !(sin && sin.has(id))) l.push([at, id]); });
    return l.sort(function(a, b) { return b[0] - a[0]; }).slice(0, 1000).map(function(x) { return x[1].slice(0, 16); });
  },
  // Lo que acompaña a las marcas: el margen (el mismo para él al reconectar), la hora y si falta algún contacto o grupo (entonces no da marcas)
  _relevoCfg(cfg, falta) {
    cfg.mg = this._sinceMarginS() * 1000; cfg.at = Date.now(); cfg.atr = this._atrCfg(cfg.contacts);
    if (falta || (cfg.gt && cfg.gt.length >= GRUPOS_TOPE)) cfg.inc = 1;
    return cfg;
  },
  // Al volver (y al arrancar), lo que se pide a un relé espera a que el teléfono diga hasta dónde lo oyó: es una lectura del propio teléfono y
  // la conexión se abre entretanto. Él sigue escuchando; si no contesta, OIDO_MS como mucho.
  _oidoIni() {
    var pl = _plugin(), self = this;
    if (!pl || typeof pl.netBgDrain !== 'function') return;
    if (this._oidoP) clearTimeout(this._oidoP.t); else this._oidoP = { rs: new Map() };
    this._oidoP.t = setTimeout(function() { self._oidoFin(); }, OIDO_MS);
  },
  _oidoEspera(r, fromMs, tagsOnly) {
    if (!this._oidoP || !r || r.gw || fromMs > 0) return false;
    var rs = this._oidoP.rs; rs.set(r, !!tagsOnly && rs.get(r) !== false);
    return true;
  },
  _oidoFin() {
    var p = this._oidoP, self = this; if (!p) return;
    this._oidoP = null; clearTimeout(p.t);
    p.rs.forEach(function(solo, r) { if (r.open && r.ws && self.relays.get(r.url) === r) self._subscribe(r, 0, solo); });
  },
  // Lo que él oyó de cada relé está ya en lo que da esta misma recogida: la marca sube, y no se le vuelve a pedir. Solo a los que ya tenían
  // marca: a uno nunca oído hay que pedirle los 7 días
  _bgOido(oido) {
    if (!oido || typeof oido !== 'object') return 0;
    var m = (this.state && this.state.seenBy) || {}, now = Date.now(), n = 0, falta = this._unread, self = this;
    Object.keys(oido).forEach(function(u) {
      var at = Math.min(Number(oido[u]) || 0, now), mk = Number(m[u]) || 0;
      if (!(at > 0) || !(mk > 0)) return;
      if (falta && at > falta.get(u)) falta.delete(u);
      // F-226: el relé que limitó mis identificaciones debe lo de su espera (F-33); él empezó a oírlo desde esa misma marca, así que ya no se le debe
      var r = self.relays.get(u); if (r && r.repFrom && at > r.repFrom) r.repFrom = at;
      if (at > mk) { m[u] = at; n++; }
      // La común también (_seenFrom pide desde la más vieja de las dos): su fecha es la de un sobre que él ya abrió y da en esta recogida
      if (at > (self.state.lastSeen || 0)) { self.state.lastSeen = at; n++; }
    });
    if (n) this._saveState();
    return n;
  }
};
