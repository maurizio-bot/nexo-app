/**
 * fenix_archivo.js — leer y guardar los archivos de Fénix sin perder la protección (07-12, verificación del análisis externo, A3).
 *
 * PORQUÉ: un archivo que no se podía leer (Keystore aún no listo, error del disco) o con el JSON roto contaba como «no existe». Con el
 * estado del dueño eso era empezar de cero: llave nueva con versión 0, que los guardianes rechazan por ser más vieja que la suya
 * (reenvío sin fin), y se perdían las llaves anteriores (los segmentos de mensajes ya repartidos no se abrían tras recuperar). Lo mismo
 * con lo que guarda un guardián, los segmentos y el PIN.
 * Ahora: «no existe» ≠ «no se pudo leer» ≠ «dañado»; cada archivo tiene su copia (<nombre>_copia.json) y se usa si el principal no
 * sirve; lo que no se pudo leer queda CONGELADO (no se escribe encima ni se empieza de cero) y se reintenta solo; el estado dañado sin
 * copia se aparta (<nombre>_roto.json) y se avisa (Ajustes → Fénix). Las llaves (la de ahora y las anteriores) van además en su propio
 * archivo (KEYS_FILE): si el estado se pierde, los segmentos hechos con ellas se siguen abriendo.
 * Se mezcla en Fenix.prototype (fenix.js) como fenix_rec.js.
 */
import { _plugin } from './fenix_util.js';

var BAK_MS = 600000; // la copia se refresca al cambiar lo importante (llave, versión, guardianes…) o, si no, como mucho cada 10 min
export var KEYS_FILE = 'nexo_fenix_llaves.json';

export function fxCopiaDe(name) { return String(name).replace(/\.json$/, '') + '_copia.json'; }
function _rotoDe(name) { return String(name).replace(/\.json$/, '') + '_roto.json'; }

// { ok: true, content: texto | null (no existe) } o { ok: false } si la lectura FALLÓ
export function fxLeer(name) {
  var pl = _plugin();
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve({ ok: true, content: null });
  return pl.loadFromFile({ filename: name }).then(function(r) { return { ok: true, content: (r && r.exists && r.content) ? r.content : null }; },
    function(e) { return { ok: false, err: String((e && e.message) || e) }; });
}
function _escribir(name, txt) {
  var pl = _plugin();
  if (!pl || typeof pl.saveToFile !== 'function') return Promise.resolve(false);
  return pl.saveToFile({ filename: name, content: txt }).then(function() { return true; }, function() { return false; });
}
function _json(txt) { try { var v = JSON.parse(txt); return v && typeof v === 'object' ? v : undefined; } catch (e) { return undefined; } }

// Lee un JSON con su copia → { v, st }: 'ok' (el principal), 'copia' (el principal no servía; de: por qué), 'nuevo' (no hay ninguno),
// 'fallo' (no se pudo leer: no tocar nada, se reintenta), 'roto' (dañado y sin copia que sirva; raw: lo que había)
export async function fxLeerJson(name) {
  var a = await fxLeer(name), v = a.ok && a.content != null ? _json(a.content) : undefined;
  if (v) return { v: v, st: 'ok' };
  var b = await fxLeer(fxCopiaDe(name)), w = b.ok && b.content != null ? _json(b.content) : undefined;
  if (w) return { v: w, st: 'copia', de: !a.ok ? 'no se pudo leer' : a.content == null ? 'no está' : 'dañado' };
  if (!a.ok || !b.ok) return { v: null, st: 'fallo' };
  if (a.content == null && b.content == null) return { v: null, st: 'nuevo' };
  return { v: null, st: 'roto', raw: a.content != null ? a.content : b.content };
}

// Guarda el principal y, si salió bien y cambió lo importante (firma) o pasaron BAK_MS, también la copia. true si se guardó
var _bak = {};
export async function fxGuardarJson(name, obj, firma) {
  var txt = JSON.stringify(obj), now = Date.now();
  if (!(await _escribir(name, txt))) return false;
  var b = _bak[name];
  if (!b || b.f !== firma || now - b.at >= BAK_MS) { _bak[name] = { f: firma, at: now }; await _escribir(fxCopiaDe(name), txt); }
  return true;
}

// Lo importante de cada archivo (si cambia, la copia se refresca al momento)
function _firma(campo, o) {
  if (!o) return '';
  if (campo === 'state') return [o.k, o.ep, o.kb, o.n, o.t, o.pin, o.r, (o.oldKs || []).length, Object.keys(o.nodes || {}).sort().join(',')].join('|');
  if (campo === 'store') return Object.keys(o.owners || {}).sort().map(function(x) { return x + ':' + o.owners[x].ep; }).join(',') + '|' +
    Object.keys(o.segs || {}).sort().map(function(x) { return x + ':' + Object.keys(o.segs[x] || {}).length; }).join(',');
  if (campo === 'msgs') return (o.segs || []).map(function(g) { return g.id + ':' + Object.keys(g.holders || {}).length; }).join(',') + '|' + o.lastTs;
  return JSON.stringify(o);
}

export var fenixArchivoMixin = {
  // Aplica lo leído al arrancar (o al reintentar). r: { state, store, msgs, pz, keys } con lo que devolvió fxLeerJson
  _fxCargar(r, files) {
    var self = this, roto = self.roto = self.roto || {};
    if (r.keys && r.keys.v && Array.isArray(r.keys.v.ks)) self._ks = r.keys.v.ks.filter(function(k) { return /^[0-9a-f]{64}$/.test(k || ''); });
    ['state', 'store', 'msgs', 'pz'].forEach(function(c) {
      var x = r[c];
      if (!x) return;
      if (x.st === 'ok' || x.st === 'copia') {
        if (x.st === 'copia') console.warn('[FENIX] ' + files[c] + ' ' + x.de + ': uso su copia');
        if (roto[c] === 'fallo' && c === 'store') self._fxMezclarStore(x.v);
        else if (!(c === 'pz' && self.pz)) self[c] = x.v; // (un PIN puesto mientras estaba congelado gana)
        if (roto[c]) console.log('[FENIX] ' + files[c] + ' ya se lee: sigo');
        delete roto[c];
        if (x.st === 'copia') self._fxGuardar(c); // el principal vuelve a quedar bien
        return;
      }
      if (x.st === 'nuevo') { delete roto[c]; return; }
      if (x.st === 'fallo') { roto[c] = 'fallo'; console.warn('[FENIX] No se pudo leer ' + files[c] + ': ' + (c === 'state' ? 'Fénix en pausa' : 'no lo toco') + ' y lo reintento (no empiezo de cero)'); return; }
      // Dañado y sin copia: se aparta. El estado del dueño queda congelado y se avisa; lo demás se rehace sin perder nada que importe
      // (lo de un guardián se lo vuelven a entregar sus dueños; de los segmentos, solo se respaldan los mensajes nuevos)
      _escribir(_rotoDe(files[c]), x.raw || '');
      console.warn('[FENIX] ' + files[c] + ' dañado y sin copia que sirva: lo aparto' + (c === 'state' ? ' y Fénix queda en pausa (Ajustes → Fénix)' : ''));
      if (c === 'state') roto.state = 'roto';
      else if (c === 'msgs') { delete roto.msgs; self.msgs = { v: 1, lastTs: Date.now(), recent: [], segs: [], lastSegAt: Date.now() }; }
      else delete roto[c];
    });
    if (self.state && self._ks) {
      var cur = self.state.k;
      self.state.oldKs = (self.state.oldKs || []).concat(self._ks).filter(function(k, i, a) { return k !== cur && a.indexOf(k) === i; }).slice(0, 8);
    }
  },

  // Guardar sin pisar lo que no se pudo leer. Antes de un estado con llave nueva, la llave va a su archivo
  async _fxGuardar(c) {
    if (this.roto && this.roto[c]) { if (!this._rotoLog) { this._rotoLog = 1; console.warn('[FENIX] ' + c + ' congelado: no se guarda (no se pisa el archivo que no se pudo leer)'); } return false; }
    var o = c === 'pz' ? this.pz : this[c];
    if (c === 'state' && o && o.k) await this._fxLlaves(o);
    return fxGuardarJson(this._fxFiles[c], o, _firma(c, o));
  },
  async _fxLlaves(s) {
    var ks = [s.k].concat(s.oldKs || [], this._ks || []).filter(function(k, i, a) { return /^[0-9a-f]{64}$/.test(k || '') && a.indexOf(k) === i; }).slice(0, 16);
    if (this._ks && ks.join() === this._ks.join()) return;
    this._ks = ks;
    await fxGuardarJson(KEYS_FILE, { v: 1, ks: ks, at: Date.now() }, ks.join());
  },

  // Reintento (cada vuelta) de lo que no se pudo leer
  async _fxReintentar() {
    var roto = this.roto || {}, self = this, c = Object.keys(roto).filter(function(k) { return roto[k] === 'fallo'; });
    if (!c.length) return;
    var r = {};
    for (var i = 0; i < c.length; i++) r[c[i]] = await fxLeerJson(self._fxFiles[c[i]]);
    self._fxCargar(r, self._fxFiles);
    if (roto.store !== 'fallo' && c.indexOf('store') >= 0) await self._fxGuardar('store');
  },

  // Guardián: lo que llegó mientras el archivo no se leía se junta con lo del disco (gana la versión más nueva de cada dueño)
  _fxMezclarStore(disk) {
    var mem = this.store || { owners: {}, segs: {} }, del = this._delPend || {};
    disk.owners = disk.owners || {}; disk.segs = disk.segs || {};
    Object.keys(mem.owners || {}).forEach(function(o) { if (!disk.owners[o] || (disk.owners[o].ep || 0) <= (mem.owners[o].ep || 0)) disk.owners[o] = mem.owners[o]; });
    Object.keys(mem.segs || {}).forEach(function(o) { disk.segs[o] = Object.assign(disk.segs[o] || {}, mem.segs[o]); });
    Object.keys(del).forEach(function(o) { if (disk.owners[o] && (disk.owners[o].ep || 0) <= del[o]) delete disk.owners[o]; });
    this._delPend = {};
    this.store = disk;
  },

  // Ajustes → Fénix, con el estado dañado y sin copia: volver a proteger la cuenta (llave nueva; las anteriores se conservan)
  fenixRehacer() {
    if (!this.roto || this.roto.state !== 'roto') return false;
    delete this.roto.state;
    this.state = null;
    console.warn('[FENIX] Rehaciendo la protección desde cero (a petición del usuario); las llaves anteriores se conservan');
    setTimeout(this.tick.bind(this), 300);
    return true;
  },
};
