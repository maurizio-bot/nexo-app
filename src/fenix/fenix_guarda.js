/**
 * fenix_guarda.js — SEG-M2 (dueño 25-12; diseño en el repo privado): quién guarda el respaldo, con pregunta o firma puesta. Borrar y bloquear son
 * inmediatos siempre; lo que espera es el respaldo. Se mezcla en Fenix.prototype, como fenix_pregunta.js.
 *  1. Quien se agrega después espera 7 días para guardar una parte, y los agregados así nunca bastan entre ellos.
 *  2. Las personas necesarias no bajan de 3 al momento: a 2 o a 1, a los 7 días. Si no queda nadie de antes, hasta contestar.
 *  3. Mientras un cambio espera, el respaldo entero sigue como estaba: ni copia ni reparto nuevos, ni se pide a nadie que borre. Si unos recibieran
 *     copia nueva y el apartado no, las partes no juntarían y nadie podría recuperar.
 * Contestar lo hace todo al momento. Sin pregunta ni firma, como siempre.
 * s.gd = { a: { nexoId: huella de su clave } de antes; nu: { nexoId: { k, z } } nuevos, con su plazo; ap: { nexoId: { z } } apartados, cada uno con el
 *          suyo; b: { z } desde que lo pendiente está pendiente; ya: { z } contestada, falta hacerlo }. Los plazos, los de fenix_plazo.js.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { _nid, _isNx, _hex, _utf8 } from './fenix_util.js';
import { fmHay } from './fenix_firma.js';
import { fxMarca, fxFalta } from './fenix_plazo.js';
import { isBlocked } from '../ui/bloqueo.js';

export var GD_MS = 7 * 24 * 3600000, GD_PISO = 3, GD_NUEVOS = 2, GD_YA_MS = 600000;
var GD_GUARDA_MS = 3600000;
function _id(c) { return _nid(c.nexoId || c.deviceUUID); }
function _k(c) { return c && c.publicKey && !c.pendingKey && !c.netHold ? _hex(sha256(_utf8(String(c.publicKey)))).slice(0, 16) : ''; }
function _cumplido(o) { return !!o && !!o.z && o.z.ms >= GD_MS; }

export var fenixGuardaMixin = {
  _gdHay() { var s = this.state; return !!s && !!(s.pg || fmHay(s)); },
  // Los de ahora, todos «de antes»: al poner la pregunta (o al llegar esta versión) y al contestarla
  _gdTodos() {
    var a = {};
    this._contacts().forEach(function(c) { var nx = _id(c), k = _k(c); if (_isNx(nx) && k && !isBlocked(nx)) a[nx] = k; });
    return { a: a, nu: {}, ap: {} };
  },
  // Contestada: vale todo lo que hay, y lo pendiente se hace en la siguiente vuelta. Quien llama guarda
  _gdBien() { if (this._gdHay()) { this.state.gd = this._gdTodos(); this.state.gd.ya = {}; setTimeout(this.tick.bind(this), 500); } },

  // Quiénes pueden guardar una parte: sin los bloqueados y, con pregunta o firma, los de antes más los nuevos que ya cumplieron, con su tope
  _gdElige(list) {
    var self = this, l = list.filter(function(c) { return !isBlocked(_id(c)); });
    if (!self._gdHay()) return self._pgElige(l);
    var g = self.state.gd || (self._gdSin = self.state.gd = self._gdTodos()), nodes = self.state.nodes || {};
    var antes = function(c) { return g.a[_id(c)] === _k(c); };
    l = l.filter(function(c) { var n = g.nu[_id(c)]; return antes(c) || (n && n.k === _k(c) && _cumplido(n)); });
    var tope = function(x) { // los nuevos, hasta 2 y solo con 2 o más de antes: siempre faltan 2 de antes para llegar a los necesarios
      var ds = x.filter(antes), hay = function(c) { var n = nodes[_id(c)]; return n && !n.lost ? 0 : 1; };
      var ns = ds.length < 2 ? [] : x.filter(function(c) { return !antes(c); }).sort(function(p, q) { return hay(p) - hay(q) || (_id(p) < _id(q) ? -1 : 1); }).slice(0, GD_NUEVOS);
      return x.filter(function(c) { return ds.indexOf(c) >= 0 || ns.indexOf(c) >= 0; });
    };
    var e = tope(self._pgElige(l)); return e.some(antes) ? e : tope(l);
  },

  // Al día con los contactos de ahora, y los plazos sumados. Antes de decidir nada
  async _gdMira() {
    var s = this.state, self = this; if (!s || (this.roto && this.roto.state)) return;
    if (!this._gdHay()) { if (s.gd) { delete s.gd; await this._saveState(); } return; }
    var g = s.gd, nuevo = !g || this._gdSin === g; this._gdSin = null; // (_gdElige los puede poner antes, y no guarda)
    if (!g) g = s.gd = this._gdTodos();
    var m = await fxMarca(), cs = {}, falta = false; if (this.state !== s || s.gd !== g) return;
    this._contacts().forEach(function(c) { var nx = _id(c); if (_isNx(nx)) cs[nx] = c; });
    var mal = function(nx) { var c = cs[nx], k = _k(c), n = g.nu[nx]; return !k || isBlocked(nx) || !(g.a[nx] === k || (n && n.k === k)); };
    Object.keys(cs).forEach(function(nx) { // nuevo: no estaba, o viene con otra clave
      var k = _k(cs[nx]); if (!k || g.a[nx] === k || isBlocked(nx)) { if (g.nu[nx] && !(cs[nx].pendingKey || cs[nx].netHold)) { delete g.nu[nx]; nuevo = true; } return; }
      if (!g.nu[nx] || g.nu[nx].k !== k) { g.nu[nx] = { k: k }; nuevo = true; }
    });
    Object.keys(g.nu).forEach(function(nx) { if (!cs[nx]) { delete g.nu[nx]; nuevo = true; } });
    Object.keys(Object.assign({}, g.a, s.nodes)).forEach(function(nx) {
      var mio = g.a[nx] || (s.nodes[nx] && !s.nodes[nx].lost), va = !!mio && mal(nx);
      if (va && !g.ap[nx]) { g.ap[nx] = {}; nuevo = true; } else if (!va && g.ap[nx]) { delete g.ap[nx]; nuevo = true; }
    });
    var suma = function(o) { if (!_cumplido(o) && !fxFalta(o, m, GD_MS)) nuevo = true; if (!_cumplido(o)) falta = true; };
    Object.keys(g.nu).forEach(function(nx) { suma(g.nu[nx]); }); Object.keys(g.ap).forEach(function(nx) { suma(g.ap[nx]); }); if (g.b) suma(g.b);
    var el = this._eligible(); // contestada con uno solo y sin poner el PIN: no hay reparto que hacer, y vale un rato, no para siempre
    if (g.ya) { if (!g.ya.z) nuevo = true; if (!fxFalta(g.ya, m, GD_YA_MS) && el.length < 2) { delete g.ya; nuevo = true; } }
    if (this._gdBaja(el)) { if (!g.b) { g.b = {}; fxFalta(g.b, m, GD_MS); nuevo = true; } } else if (g.b || g.ya) { delete g.b; delete g.ya; nuevo = true; }
    // (a disco cada hora como mucho, si no hay más que contar: un reinicio pierde lo contado desde la última)
    var u = self._gdM; if (falta && m && !(u && u.b === m.b && m.e >= u.e && m.e - u.e < GD_GUARDA_MS)) nuevo = true;
    if (nuevo) { self._gdM = m; await self._saveState(); }
  },
  // ¿Con estos harían falta menos personas de las que no se pueden bajar al momento, o no queda nadie de antes?
  _gdBaja(el) {
    var s = this.state, g = s && s.gd; if (!g || !this._gdHay()) return false;
    var tr = this._tierFor(el.length);
    return !tr || tr.t < Math.min(GD_PISO, s.t || 1) || this._gdNadie(el);
  },
  _gdNadie(el) { var g = this.state.gd; return !el.some(function(c) { return g.a[_id(c)] === _k(c); }); },
  // ¿El respaldo tiene que seguir como estaba?
  _gdPara(el) {
    if (!this._gdBaja(el)) return false;
    var g = this.state.gd; if (g.ya) return false;
    return this._gdNadie(el) || !_cumplido(g.b) || Object.keys(g.ap).some(function(nx) { return !_cumplido(g.ap[nx]); });
  },
  // Borrado, pero su parte aún hace falta: no se le dice que ya no lo tengo hasta que deje de hacerla. Si me borrara a su vez, su app la tiraría
  _gdFalta(nx) {
    if ((this.ready && !this._timer) || (this.roto && this.roto.state)) return true; // (sin saberlo todavía)
    var s = this.state, n = s && s.nodes && s.nodes[_nid(nx)]; return !!n && !n.lost && this._gdPara(this._eligible());
  },
  // Lo que se enseña: { dias: los que faltan | 0, nadie: no queda nadie de antes, le: nx guardaba una parte y espera, fue: la guardó, aunque se diera por perdido, nuevos: los que podrían guardarla,
  // corto: con las partes que quedan durante la espera no se podría recuperar }
  gdResumen(nx) {
    var s = this.state, g = s && s.gd, r = { dias: 0, nadie: false, le: false, fue: false, nuevos: 0, corto: false }; if (!g || !this._gdHay()) return r;
    var el = this._eligible(), nodes = s.nodes || {}, para = this._gdPara(el), falta = function(o) { return GD_MS - ((o && o.z && o.z.ms) || 0); };
    r.nadie = para && this._gdNadie(el); nx = _nid(nx); r.fue = !!(g.ap[nx] && nodes[nx]); r.le = r.fue && !nodes[nx].lost;
    if (para && !r.nadie) r.dias = Math.max(1, Math.min(7, Math.ceil(Object.keys(g.ap).reduce(function(a, k) { return Math.max(a, falta(g.ap[k])); }, falta(g.b)) / 86400000)));
    r.corto = r.dias > 0 && this._gdQuedan(el) < (s.t || 1);
    r.nuevos = this._contacts().filter(function(c) { var i = _id(c), n = nodes[i]; return g.nu[i] && _k(c) && c.proto === 2 && c.fx && !isBlocked(i) && !(n && !n.lost); }).length;
    return r;
  },
  // Partes distintas de la copia de ahora con las que se puede contar: las de quien la tiene y ha aparecido en los últimos 7 días, y las de quien está conectado y la recibe ya
  _gdQuedan(el) {
    var s = this.state, g = s.gd, self = this, now = Date.now(), hay = {};
    Object.keys(s.nodes || {}).forEach(function(nx) {
      var n = s.nodes[nx], c = self._gdDe(nx), mio = !!c && g.a[nx] === _k(c); if (n.lost || (c && !mio && !el.some(function(x) { return _id(x) === nx; }))) return;
      var aqui = mio && !!(self._devArchivo(nx) || self._readyDevice(nx));
      if (aqui || (n.ep === s.ep && now - Math.max(n.lastProof || 0, n.assignedAt || 0) <= self.cfg.lostMs)) hay[n.idx] = 1;
    });
    return Object.keys(hay).length;
  },
  async gdEstado(nx) { await this._gdMira(); return this.gdResumen(nx); },
  // Queda uno y ya pasaron los 7 días: se deja poner el PIN del respaldo sin contestar (si no, quien olvidó la respuesta quedaría atado al apartado)
  _gdPinLibre() { if (this.pz || !this._gdHay()) return false; var el = this._eligible(); return el.length === 1 && this._gdBaja(el) && !this._gdPara(el); },
  _gdDe(nx) { return this._contacts().filter(function(c) { return _id(c) === nx; })[0]; },
  _gdHecho(s) { if (s.gd) { delete s.gd.b; delete s.gd.ya; } }, // reparto nuevo: lo pendiente ya está
  // La vuelta de un respaldo que espera: los mensajes, y la copia de AHORA y los pingeos a quien no está apartado
  async _gdVuelta(el) {
    var s = this.state, g = s.gd, now = Date.now(), list = Object.keys(s.nodes);
    // Uno de antes que se daba por perdido y vuelve: su parte de la copia que espera
    if (this._vuelven(el.filter(function(c) { return g.a[_id(c)] === _k(c); }))) await this._saveState();
    if (!s.blob && await this._maybeBackup()) await this._saveState(); // (rehecho justo antes y sin copia todavía)
    if (!this.roto.msgs) { if (s.segPend) await this._segRecifrar(); await this._segRehacer(); await this._fxSoltar(); await this._msgTick(el); }
    for (var i = 0; i < list.length; i++) {
      var nx = list[i], n = s.nodes[nx]; if (n.lost) continue;
      // Con otra clave es alguien nuevo aunque traiga el mismo ID: nada mientras no le toque (ni pingeo: contestaría que no la tiene)
      if (g.a[nx] !== _k(this._gdDe(nx)) && !el.some(function(c) { return _id(c) === nx; })) continue;
      // Al bloqueado no se le manda nada, salvo la parte de la copia que espera si aún le falta: sin ella no se juntaría (no lo nota: ya guardaba una)
      if ((g.ap[nx] || isBlocked(nx)) && (n.ep === s.ep || !isBlocked(nx) || g.a[nx] !== _k(this._gdDe(nx)))) continue;
      var devF = this._devArchivo(nx), dev = this._readyDevice(nx); if (!devF && !dev) continue;
      if (!this._esPar(nx, devF, dev)) { this._askKx(nx, devF || dev); continue; }
      if (n.ep !== s.ep) { if (devF) await this._put(nx, devF, n); } else if (this._tocaPrueba(n, dev, now)) this._ping(nx, dev || devF, n);
    }
  },
};
