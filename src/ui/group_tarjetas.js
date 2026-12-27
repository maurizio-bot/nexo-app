/**
 * group_tarjetas.js — LAS TARJETAS DE MIEMBROS (NEXO ID, nombre y clave) que llegan por otra persona. Se mezcla en Groups.prototype.
 * Los cambios firmados que ya guardo de mis grupos dicen con qué clave firmó cada quien: una tarjeta que no concuerda con ellos no entra.
 * Una clave que ya tengo no la cambia ninguna tarjeta. Sin cambios suyos guardados, como siempre (un NEXO ID de los de antes no sale de su
 * clave: eso solo no es motivo para no tomarla). De un administrador se toma igual: puede traer la clave de una cuenta recuperada.
 */
import { gsVerify } from './group_state.js';
import { rxClave } from '../core/id_autor.js';
import { rxApunta, rxTrasGuardar } from './rx_disco.js';
import { _netId } from './ble_helpers.js';

function _nid(x) { return (x || '').toString().toLowerCase().trim(); }

export var groupTarjetasMethods = {
  // Lo que dicen los cambios guardados: 1 = `nx` firmó con esta clave; -1 = firmó, pero con otra; 0 = no hay ninguno suyo
  firmoCon(nx, k) {
    var r = 0; nx = _nid(nx);
    this._vivos().forEach(function(g) { (g.sl || []).forEach(function(s) { if (r < 1 && s.by === nx) r = gsVerify(s, k) ? 1 : -1; }); });
    return r;
  },
  // ¿Se toma la clave `k` de `nx` que manda `por`?
  tarjetaVale(nx, k, por) {
    var self = this; por = _nid(por);
    return this.firmoCon(nx, k) >= 0 || this._vivos().some(function(g) { return self._isMember(g, nx) && self.isAdminOf(g.id, por); });
  }
};

/**
 * F-220 (vivía en group_recien.js; aquí para no pasar del tope de módulos al abrir): lo que escribe al grupo alguien recién agregado puede llegar ANTES que el cambio firmado que lo mete (van por separado y
 * por caminos distintos). Se tiraba callado y ya confirmado: a ese teléfono no le llegaba nunca. Aquí espera, en el disco, y entra por el camino de
 * siempre cuando el cambio llega; sin él no se enseña jamás. Se mezcla en Groups.prototype.
 */
var KEY = 'nexo_groups_recien', PLAZO_MS = 3 * 24 * 3600000; // el mismo plazo con que se reintenta un texto (late_ts.js VENCE_MS)
var MAX = 100, MAX_QUIEN = 20, MAX_LETRAS = 200000, MAX_TODO = 4000000; // cuántos en total, de cada quien, y cuánto ocupa cada uno y todos
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _lee() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function _pon(a) { try { if (a.length) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch (e) {} }
function _file(k) { return 'nexo_grpw_r-' + k.replace(/[^0-9A-Za-z_-]/g, '').substring(0, 110) + '.json'; }

export var groupRecienMethods = {
  // ¿Es un mensaje para un grupo mío de alguien que no está en mi lista, pero que dice conocer un cambio que yo aún no tengo?
  _recien(env, from) {
    var g = env && this.list[_nid(env.g)], v = g && g.s ? g.s.v : 0, sv = Number(env && env.sv) || 0, c = null;
    if (!g || g.left || g.kicked || env.q || env.nk || this._isMember(g, from)) return false;
    if (!(sv > v || (v && sv === v && typeof env.sh === 'string' && env.sh !== this._headId(g)))) return false;
    try { c = JSON.parse(env.c); } catch (e) {}
    return !(c && (c.gs || c.gl || c.type === 'nexo_act' || c.type === 'nexo_diag'));
  },
  // Lo deja en el disco → promesa de true si quedó. Lleno, no: sin ✓✓, y quien lo manda lo reenvía. key: la clave que lo abrió, si no es mi contacto
  _recienGuarda(env, from, mid, key) {
    var self = this, nx = _nid(from), gid = _nid(env.g), k = rxClave(nx, mid), pl = _pl(), t = JSON.stringify(env), g = this.list[gid];
    this._recienLimpia();
    var l = _lee(), ya = l.filter(function(x) { return x.i === k; })[0], desde = ya ? ya.at : Date.now(); // repetido: el plazo no empieza otra vez
    l = l.filter(function(x) { return x.i !== k; });
    var cabe = !!pl && typeof pl.saveToFile === 'function' && t.length <= MAX_LETRAS && l.length < MAX && l.filter(function(x) { return x.f === nx; }).length < MAX_QUIEN &&
      l.reduce(function(n, x) { return n + (x.n || 0); }, t.length) <= MAX_TODO;
    var jefe = g.s && (g.s.cr || g.s.by), a = jefe && jefe !== this._me() ? jefe : (g.members || []).filter(function(x) { return x !== self._me(); })[0];
    if (a) this._askState(gid, a); // por si el cambio se perdió
    if (!cabe) { console.warn('[GROUP] ' + mid + ' de ' + nx + ' en ' + gid + ': aún no me consta que esté en el grupo y no cabe a la espera; no se confirma'); return Promise.resolve(false); } // i18n-ok: registro
    l.push({ i: k, m: mid, g: gid, f: nx, v: Number(env.sv) || 0, at: desde, n: t.length }); _pon(l);
    return Promise.resolve(pl.saveToFile({ filename: _file(k), content: JSON.stringify({ t: t, k: key || '' }) })).then(function(r) {
      if (r && r.frozen) throw new Error('congelado'); // i18n-ok: registro
      console.log('[GROUP] ' + mid + ' de ' + nx + ' en ' + gid + ': espera el cambio que lo mete (v' + (Number(env.sv) || 0) + ')');
      self._recienMira(gid); // pudo llegar mientras se guardaba
      return true;
    }).catch(function(e) { self._recienQuita(k); console.warn('[GROUP] ' + mid + ' sin guardar a la espera: ' + ((e && e.message) || e)); return false; });
  },
  // De alguien que no es mi contacto (ble_receive y ble_ack_resume, antes de abrir una solicitud): true si queda aquí. Sin ✓✓: aún no se sabe si es su clave
  recienAjeno(nx, content, key, mid) {
    if (!this.loaded || !mid || typeof key !== 'string' || !key || typeof content !== 'string' || content.indexOf('"nexo_grp"') < 0) return false;
    var env = null; try { env = JSON.parse(content); } catch (e) {}
    if (!env || env.type !== 'nexo_grp' || typeof env.c !== 'string' || !Array.isArray(env.m) || !this._recien(env, _nid(nx))) return false;
    this._recienGuarda(env, nx, mid, key);
    return true;
  },
  // Dentro de receive (groups.js): lo descartado que en realidad debe esperar
  _recienRecibe(env, from, mid) {
    if (!mid || !this.loaded || !this._recien(env, _nid(from))) return null;
    var p = this._recienGuarda(env, from, mid, '');
    if (this.ble) rxApunta(this.ble, mid, p, _nid(from)); // su ✓✓, cuando esté en el disco
    return p;
  },
  _recienQuita(k) {
    var pl = _pl(); _pon(_lee().filter(function(x) { return x.i !== k; }));
    if (pl && typeof pl.deleteFile === 'function') Promise.resolve(pl.deleteFile({ filename: _file(k) })).catch(function() {});
  },
  _recienLimpia() {
    var self = this, now = Date.now();
    _lee().forEach(function(x) {
      var g = self.list[x.g];
      if (now - x.at > PLAZO_MS || !g || g.left || g.kicked) { console.log('[GROUP] ' + x.m + ' de ' + x.f + ' en ' + x.g + ': el cambio que lo metía no llegó; se olvida'); self._recienQuita(x.i); } // i18n-ok: registro
    });
  },
  // Cambió la lista de un grupo (o se acaba de leer: sin gid, todos): entra lo de quien ya está, en el orden en que llegó
  _recienMira(gid) {
    var self = this, pl = _pl(), ack = this.ble && this.ble.ackSystem, van = this._recienVan || (this._recienVan = new Set());
    if (!this.loaded || !_lee().length) return;
    if (!this._me() || !ack || typeof ack._deNoContacto !== 'function') { setTimeout(function() { self._recienMira(gid); }, 500); return; }
    this._recienLimpia();
    this._recienCola = _lee().filter(function(x) { return (!gid || x.g === gid) && !van.has(x.i); }).reduce(function(p, x) {
      var g = self.list[x.g];
      if (!self._isMember(g, x.f)) {
        // mi estado ya llega al que decía tener, y no está: no era verdad (o lo sacaron)
        if (gid && g.s && g.s.v >= x.v) { console.log('[GROUP] ' + x.m + ' de ' + x.f + ' en ' + x.g + ': el cambio llegó y no lo mete; descartado'); self._recienQuita(x.i); } // i18n-ok: registro
        return p;
      }
      if (g.inv) return p; // al aceptar
      van.add(x.i);
      return p.then(function() { return pl.loadFromFile({ filename: _file(x.i) }); }).then(function(r) {
        var e = null; try { e = JSON.parse(r.content); } catch (y) {}
        if (!e) { if (r && r.exists === false) self._recienQuita(x.i); return; }
        console.log('[GROUP] ' + x.m + ' de ' + x.f + ' en ' + x.g + ': ya me consta que está en el grupo; entra'); // i18n-ok: registro
        var meta = { fr: x.f, f: self.memberName(x.f), msgId: x.m, rxTs: x.at };
        var va = function() { ack._dispatchChunkedMessageComplete(x.f, e.t, meta, _netId(x.f), x.m, null, true); };
        // de quien no es contacto, solo con SU clave (admite); si no lo es, se queda en Solicitudes como siempre
        return Promise.resolve(e.k ? ack._deNoContacto(x.f, e.t, null, e.k, '', x.m, va) : (va(), true)).then(function(si) {
          if (si !== true) { self._recienQuita(x.i); return; }
          return new Promise(function(fin) { setTimeout(function() { fin(); rxTrasGuardar(self.ble, x.m, function(ok) { if (ok) self._recienQuita(x.i); }, x.f); }, 300); });
        });
      }).catch(function(y) { console.warn('[GROUP] ' + x.m + ' a la espera: ' + ((y && y.message) || y)); }).then(function() { van.delete(x.i); });
    }, this._recienCola || Promise.resolve());
  }
};
