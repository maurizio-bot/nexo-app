// net_relevo.js — F-215: el relevo entre la app y la escucha del teléfono sin volver a bajar lo mismo. Al ocultarse, la app le da hasta dónde oyó
// CADA relé (netBgConfig: sb); al volver, él dice hasta dónde lo oyó (netBgDrain: oido, NetBgOido.kt) y sube la marca: solo se pide lo que falta.
// Métodos de NetLink (con los de F-25 de net_relays.js: _seenFrom, _seenUp).
import { _plugin, _rnd, RELAY_PROBE_ID } from './net_link_shared.js';
import { medOida } from './net_medida.js';
import { bytesToHex } from '@noble/hashes/utils.js';
var OIDO_MS = 1500, CORTO_MS = 10000, VALE_MS = 4000;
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
    cfg.co = this._cortos(cfg.sb);
    if (falta || (cfg.gt && cfg.gt.length >= GRUPOS_TOPE)) cfg.inc = 1;
    return cfg;
  },
  // F-266 (30-12: 5,2 MB en 2.943 sobres que la app ya tenía): el margen es por lo que pudo entrar con nadie escuchando, pero al ocultarse la app sigue
  // viva y oyendo. Al relé que va en vivo, él le pide solo desde lo último que oí yo (co); los 2 min enteros (sb), si no le demuestro enseguida que
  // mi conexión seguía viva cuando él ya oía (_valeMira → netBgEscucha: vale). Muerta, congelada o cerrada la app, no hay quien lo diga y los pide.
  _cortos(sb) {
    var self = this, out = {}, m = (this.state && this.state.seenBy) || {}, falta = this._unread; this._corto = null;
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden' || (this._bgSin && this._bgSin.size)) return out; // los que no se pudieron guardar tienen que volver
    var ws = new Map();
    Object.keys(sb || {}).forEach(function(u) {
      var r = self.relays.get(u), at = (Number(m[u]) || 0) - CORTO_MS;
      if (!self._valeVivo(r) || (falta && falta.has(u)) || !(at > sb[u])) return;
      out[u] = at; ws.set(u, r.ws);
    });
    if (ws.size) this._corto = { ws: ws, co: out, ya: new Set((this._okAt || new Map()).keys()) };
    return out;
  },
  _valeVivo(r) { return !!r && r.open && !!r.ws && !r.ws.presta && !r.gw && !r.lado && !!r.sub && r.liveSub === r.sub && !!r.markOk && !r.repFrom && !this._enEspera(r); },
  // Él ya oye estos relés (x.urls): a cada uno, una pregunta mínima por MI conexión; si contesta, todo lo de antes me llegó a mí
  _valeMira(x) {
    var self = this, c = this._corto; if (!c || !x || x.corre !== true || !Array.isArray(x.urls)) return;
    x.urls.forEach(function(u) {
      var ws = c.ws.get(u), r = self.relays.get(u); if (!ws) return;
      c.ws.delete(u); if (!self._valeVivo(r) || r.ws !== ws) return;
      var sub = 'pb' + bytesToHex(_rnd(4)), t0 = Date.now(); if (!self._send(r, ['REQ', sub, { ids: [RELAY_PROBE_ID], limit: 1 }])) return;
      (function mira() {
        if (self._corto !== c || r.ws !== ws || !r.open) return;
        if (r._salioT && r._salioT.has(sub)) { if (Date.now() - t0 < VALE_MS) setTimeout(mira, 50); return; }
        self._send(r, ['CLOSE', sub]);
        // Uno con fecha de antes de lo que él pidió, llegado entretanto: lo tengo yo, pero el aviso lo da él, así que lo tiene que pedir
        var tarde = false; if (self._okAt) self._okAt.forEach(function(at, id) { if (at < c.co[u] && !c.ya.has(id)) tarde = true; });
        var pl = _plugin(); if (!tarde && pl && typeof pl.netBgEscucha === 'function') { medOida('vale'); Promise.resolve(pl.netBgEscucha({ vale: [u] })).catch(function() {}); }
      })();
    });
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
