/**
 * fenix_pregunta.js — SEG-M2 parte 2 (dueño 23-12; diseño en el repo privado): la pregunta personal del dueño de la cuenta. Se mezcla en
 * Fenix.prototype, como fenix_oprf.js.
 *
 * Con pregunta puesta, un guardián no entrega su trozo A DISTANCIA (internet, Wi-Fi, Jump) hasta que el teléfono nuevo demuestra la respuesta,
 * además del código escrito. En persona (Bluetooth directo) no cambia nada. Sin pregunta, el camino de siempre.
 *   a2  = Argon2id(respuesta normalizada, sal)
 *   x_i = OPRF de la llave del Keystore del guardián i (Android 12+; fenix_oprf.js), con etiqueta y llave propias (alias …_p)
 *   v_i = HKDF(a2 ‖ pim_i ‖ x_i)            lo guarda el guardián i; pim_i (32 bytes al azar) la guardan los DEMÁS, él solo su huella
 *   prueba = HMAC(v_i, reto | petición | clave del teléfono nuevo | guardián | cuenta)
 * El guardián i no puede probar respuestas (le falta pim_i); quien tiene pim_i no tiene v_i ni su chip. Cada intento se cuenta ANTES de contestar
 * (esperas y tope del PIN). Mensajes 'fqp', siempre en sobre C1: p (la pregunta), r (quiero contestar), c (reto), a (prueba), n (no vale / espera).
 */
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fxPinKey, fxPinEspera, FX_PIN_A2, fxPinA2 } from './fenix_regla.js';
import { fxOprfCegar, fxOprfDescegar, fxOprfHuella, fxOprfPuede, fxOprfCuenta, fxOprfPuntoOk, fxOprfFalloLlave, FX_OPRF_MAX } from './fenix_oprf.js';
import { e2eSealControl, e2eOpenControl } from '../vault/e2e_proto.js';
import { ctlIs } from '../vault/e2e_ctl.js';
import { nexoIdMatchesPk } from '../ui/ble_helpers.js';
import { _nid, _isNx, _rand, _hex, _unhex } from './fenix_util.js';

export var PG_Q_MAX = 120, PG_VIVE_MS = 24 * 3600000; // lo que espera el guardián a la respuesta, con el código ya escrito
var PG_ALTA_MS = 3600000, PG_ALTA_CADA = 60000, PG_RESP_MS = 45000;
var H64 = /^[0-9a-f]{64}$/, H32 = /^[0-9a-f]{32}$/, H16 = /^[0-9a-f]{16}$/;
function _te(s) { return new TextEncoder().encode(s); }
function _cat() { var n = 0, i; for (i = 0; i < arguments.length; i++) n += arguments[i].length; var o = new Uint8Array(n), p = 0; for (i = 0; i < arguments.length; i++) { o.set(arguments[i], p); p += arguments[i].length; } return o; }
function _igual(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

// Mayúsculas, acentos, signos y espacios no cuentan
export function pgNorm(t) { return String(t == null ? '' : t).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ''); }
// '' = vale; si no, qué falla: 'pregunta' | 'corta' | 'dentro' (la respuesta está en la pregunta)
export function pgFalla(q, a) {
  var p = String(q || '').trim(), n = pgNorm(a), min = /[\u3040-\u30ff\u3400-\u9fff\u1100-\u11ff\uac00-\ud7af]/.test(n) ? 2 : 3;
  if (pgNorm(p).length < 3 || p.length > PG_Q_MAX) return 'pregunta';
  if (Array.from(n).length < min) return 'corta';
  return pgNorm(p).indexOf(n) >= 0 ? 'dentro' : '';
}
export async function pgA2(a, sal, i) { var n = pgNorm(a); return n ? fxPinKey('PREGUNTA|' + n, sal, i, { oprf: true }) : null; }
export function pgV(a2, pimHex, xHex, o, g) { return hkdf(sha256, _cat(a2, _unhex(pimHex), xHex ? _unhex(xHex) : new Uint8Array(0)), _te('NEXO-FX-PREG|v1'), _te(_nid(o) + '|' + _nid(g) + '|' + (xHex ? 1 : 0)), 32); }
export function pgPrueba(v, ch, rid, pk, g, o) { return _hex(hmac(sha256, v, _te(['NEXO-FX-PREG-OK', ch, rid, pk, _nid(g), _nid(o)].join('|')))); }
function _huella(pimHex) { return _hex(sha256(_unhex(pimHex))); }
function _pgOk(p) { return !!p && typeof p.q === 'string' && !!p.q && p.q.length <= PG_Q_MAX && H32.test(p.s || '') && !!fxPinA2(p.i) && H64.test(p.h || ''); }

// Guardián: lo que trae el depósito del dueño, limpio (o null)
export function pgDeposito(p) {
  if (!_pgOk(p) || !H64.test(p.v || '')) return null;
  var out = { q: p.q, s: p.s, i: Number(p.i), v: p.v, h: p.h, op: H16.test(p.op || '') ? p.op : '', p: {} };
  Object.keys(p.p || {}).slice(0, 40).forEach(function(g) { var x = p.p[g]; if (_isNx(g) && H64.test(String(x))) out.p[g] = String(x); });
  return out;
}
// Lo que da un guardián en persona: las pimientas de los DEMÁS (nunca su comprobador)
export function pgEnPersona(rec) { return rec && rec.pg ? rec.pg.p : undefined; }

export var fenixPreguntaMixin = {
  // ---------- dueño ----------
  notaPg(nx, n) {
    nx = _nid(nx); if (!_isNx(nx) || !(Number(n) >= 1)) return;
    (this.pgPeers = this.pgPeers || {})[nx] = 1; // lo que un guardián ya anunció no baja (también queda en el estado: _pgTick)
  },
  // → '' puesta | por qué no: 'no_activo' | 'pregunta' | 'corta' | 'dentro' | 'fallo'. El desbloqueo lo pide quien llama
  async setPregunta(q, a) {
    var s = this.state;
    if (!s || this.roto.state || s.pin) return 'no_activo';
    var mal = pgFalla(q, a); if (mal) return mal;
    var sal = _hex(_rand(16)), a2 = await pgA2(a, sal, FX_PIN_A2);
    if (!a2 || this.state !== s) return 'fallo';
    s.pg = { id: _hex(_rand(8)), q: String(q).trim(), s: sal, i: FX_PIN_A2, a2: _hex(a2) };
    s.pgx = {}; // el alta en el chip depende de la respuesta
    await this._saveState();
    console.log('[FENIX] Pregunta personal guardada');
    setTimeout(this.tick.bind(this), 500);
    return '';
  },
  async quitarPregunta() {
    var s = this.state; if (!s || !s.pg) return;
    delete s.pg; delete s.pgx;
    await this._saveState();
    setTimeout(this.tick.bind(this), 500);
  },
  _pgVivos(s) { return Object.keys(s.nodes || {}).filter(function(g) { return !s.nodes[g].lost; }).sort(); },
  // Para Ajustes: { puesta, q, activa, total, faltan: [los que no la entienden todavía] }
  preguntaEstado() {
    var s = this.state; if (!s || s.pin) return { posible: false, puesta: false };
    var gs = this._pgVivos(s), sabe = s.pgn || {}, falta = gs.filter(function(g) { return !sabe[g]; });
    return { posible: true, puesta: !!s.pg, q: (s.pg && s.pg.q) || '', total: gs.length, faltan: falta,
      activa: !!(s.pg && s.pgp && s.pgSig === this._pgSig(s, true) && gs.length && gs.every(function(g) { return s.nodes[g].ep === s.ep; })) };
  },
  // Con qué pregunta, guardianes y llaves tienen que ir los pedazos ('' = sin pregunta). ya: sin esperar a las altas pendientes
  _pgSig(s, ya) {
    if (!s.pg || s.pin) return '';
    var gs = this._pgVivos(s), sabe = s.pgn || {}, x = s.pgx || {}, now = Date.now(), self = this;
    if (!gs.length || !gs.every(function(g) { return sabe[g]; })) return ''; // un guardián en persona que no la entiende no daría las pimientas: el camino a distancia se cortaría
    if (!ya && gs.some(function(g) { return (self.opPeers.get(g) || 0) >= 2 && (!x[g] || (x[g].t && now - x[g].t < PG_ALTA_MS)); })) return s.pgSig || '';
    return s.pg.id + '|' + gs.map(function(g) { return g + ':' + ((x[g] && x[g].kid) || '-'); }).join(',');
  },
  async _pgTick(s) {
    var self = this, now = Date.now(), gs = self._pgVivos(s), nuevo = false;
    gs.forEach(function(g) { if (self.pgPeers && self.pgPeers[g] && !(s.pgn && s.pgn[g])) { (s.pgn = s.pgn || {})[g] = 1; nuevo = true; } });
    if (nuevo) await self._saveState();
    if (s.pg && !s.pin) {
      var x = s.pgx = s.pgx || {};
      for (var i = 0; i < gs.length; i++) {
        var g = gs[i], dev = self._readyDevice(g) || self._devArchivo(g);
        if (!(s.pgn && s.pgn[g]) || (self.opPeers.get(g) || 0) < 2 || (x[g] && (x[g].kid || x[g].no))) continue;
        if (!x[g]) { x[g] = { t: now }; await self._saveState(); }
        if (!dev || self._pgAlta || now - ((self._pgUlt = self._pgUlt || {})[g] || 0) < PG_ALTA_CADA) continue;
        self._pgUlt[g] = now; self._pgAlta = true;
        try { await self._pgDarAlta(s, g, dev); } finally { self._pgAlta = false; }
        break; // uno por vuelta
      }
    }
    if ((s.pgSig || '') !== self._pgSig(s) && !s.redo) s.redo = 'pregunta personal';
  },
  async _pgDarAlta(s, g, dev) {
    var pg = s.pg, cg = fxOprfCegar(_unhex(pg.a2), this.me() + '|pg'), n = _hex(_rand(8)) + '.' + fxOprfHuella(cg.B);
    var r = await this._opPedir(dev, { type: 'fe', en: 1, pg: 1, o: this.me(), B: cg.B, n: n }, 'n:' + n, true, g);
    if (this.state !== s || s.pg !== pg || !r || r.err === 'tiempo') return;
    var x = !r.err && H16.test(r.kid || '') ? fxOprfDescegar(r.x, cg.r) : null;
    s.pgx[g] = x ? { x: x, kid: r.kid } : { no: Date.now() }; // sin su chip: vale sin él (como el PIN con Argon2id solo)
    await this._saveState();
  },
  // Pingeo: el guardián dice qué llave tiene para mi pregunta; si no es la del alta (la gastaron, reinstaló), otra
  async _pgPong(p, from) {
    var s = this.state, x = s && s.pg && s.pgx && s.pgx[from];
    if (!x || !x.kid || typeof p.oqp !== 'string' || p.oqp === x.kid) return;
    delete s.pgx[from];
    await this._saveState();
  },
  // Pedazos nuevos (_resplit, con los guardianes ya elegidos): una pimienta por guardián
  _pgReparto(s) {
    s.pgSig = this._pgSig(s, true); s.pgp = null;
    if (s.pgSig) { s.pgp = {}; this._pgVivos(s).forEach(function(g) { s.pgp[g] = _hex(_rand(32)); }); }
  },
  // Lo que lleva el depósito del guardián nx (undefined = sin pregunta)
  _pgPut(nx) {
    var s = this.state, pims = s.pgp, pg = s.pg; if (!pims || !pims[nx] || !pg) return undefined;
    var x = s.pgx && s.pgx[nx], p = {};
    // (la llave con la que se firmó este reparto: un alta posterior va en el siguiente)
    var kid = (s.pgSig.split('|')[1] || '').split(',').filter(function(z) { return z.indexOf(nx + ':') === 0; }).map(function(z) { return z.split(':')[1]; })[0];
    var conX = !!(x && x.kid && x.kid === kid);
    if (kid && kid !== '-' && !conX) return undefined; // la llave cambió a medias: _pgSig pide otro reparto
    Object.keys(pims).forEach(function(g) { if (g !== nx) p[g] = pims[g]; });
    return { q: pg.q, s: pg.s, i: pg.i, v: _hex(pgV(_unhex(pg.a2), pims[nx], conX ? x.x : '', this.me(), nx)), h: _huella(pims[nx]), op: conX ? kid : '', p: p };
  },
  // Tras recuperar: si contestó, la pregunta sigue puesta (si no, hay que crearla otra vez: aquí no está la respuesta)
  _pgHeredar(s, r) { var b = r && r.pgA; if (b) { s.pg = { id: _hex(_rand(8)), q: b.q, s: b.s, i: b.i, a2: b.a2 }; s.pgx = {}; } },

  // ---------- los mensajes ----------
  async _pgManda(aQuien, pk, rid, obj, dev) {
    var d = await e2eSealControl('preg', this.me(), _nid(aQuien), pk, Object.assign({ rid: rid }, obj));
    if (dev) return this._ctl(dev, { type: 'fqp', rid: rid, d: d });
    var net = this.ble && this.ble.net;
    if (!net || typeof net.sendFenix !== 'function') throw new Error('sin internet');
    return net.sendFenix(aQuien, { k: 'fqp', rid: rid, d: d }, pk);
  },
  async _onPregunta(p, from, deviceId, info) {
    var rid = String((p && p.rid) || ''), g = _nid(from), net = !!(info && info.net), r = this.recovery;
    if (!p || typeof p.d !== 'string' || p.d.length > 8000 || !ctlIs(p.d)) return;
    if (r && r.rid === rid) {
      if (r.done || !(r.asked[g] || r.askedNet[g] || (r.askedDev && r.askedDev[g]))) return; // solo de a quien le pedí
      var b = await this._pgAbre(p.d, g, {}); if (b && b.obj.rid === rid && this.recovery === r) return this._pgDelGuardian(r, g, b, net ? '' : deviceId);
      return;
    }
    var req = this._fqFind(rid, net).filter(function(q) { return q.pgEsp && !q.pgOk && _nid(q.from) === g; })[0]; if (!req) return;
    var a = await this._pgAbre(p.d, g, { fromPub: req.pk });
    if (a && a.obj.rid === rid) return this._pgDelNuevo(req, a.obj, net ? '' : deviceId);
  },
  _pgAbre(d, from, o) { return e2eOpenControl('preg', from, this.me(), d, Object.assign({ noE1: true }, o)).catch(function(e) { console.warn('[FENIX] Pregunta personal: mensaje de ' + from + ' que no se abre (' + ((e && e.code) || '?') + ')'); return null; }); },

  // ---------- guardián ----------
  // Código ya escrito: ¿falta su respuesta? Entonces se la pide y NO se entrega (true). Lanza si no salió
  async _pgPide(req, rec) {
    if (!rec.pg || req.pgOk || (req.direct && !req.net)) return false;
    var g = rec.pg;
    req.pgEsp = true;
    await this._pgManda(req.from, req.pk, req.rid0, { k: 'p', o: req.o, q: g.q, s: g.s, i: g.i, h: g.h, op: g.op ? 1 : 0 }, req.net ? '' : req.deviceId);
    console.log('[FENIX] Código correcto: espero la respuesta a la pregunta personal de ' + req.o);
    return true;
  },
  _pgDelNuevo(req, m, dev) { // de uno en uno: dos intentos a la vez no se saltan la cuenta
    var self = this, run = function() { return self._pgDelNuevo1(req, m, dev); };
    return (self._pgq = (self._pgq || Promise.resolve()).then(run, run));
  },
  async _pgDelNuevo1(req, m, dev) {
    var self = this, o = req.o, rec = self.store.owners[o], g = rec && rec.pg, key = o + '_p';
    if (req.pgOk || !g) return;
    var di = function(x) { return self._pgManda(req.from, req.pk, req.rid0, x, dev).catch(function(e) { console.warn('[FENIX] Pregunta personal: no salió (' + (e && e.message) + ')'); }); };
    var c = await self._opCont(); if (!c) return di({ k: 'n', err: 'no' });
    if (m.k === 'a') {
      var ch = req.pgCh; req.pgCh = null; if (!ch) return; // un reto, una prueba
      if (!_igual(String(m.pr || ''), pgPrueba(_unhex(g.v), ch, req.rid0, req.pk, self.me(), o))) {
        console.warn('[FENIX] Pregunta personal: respuesta equivocada para ' + o);
        return di({ k: 'n', err: 'mal', until: (c[key] && c[key].until) || 0 });
      }
      req.pgOk = true;
      await self._opReset(key, 'contestó su pregunta');
      if (g.op) await self._opQuitar(key, 'ya se usó para recuperar');
      return self._fqEntrega(req);
    }
    if (m.k !== 'r') return;
    if (g.op && !fxOprfPuntoOk(m.B)) return di({ k: 'n', err: 'no' });
    // dañado o borrado con llave en el chip = bloqueado (P-24); sin chip, el contador empieza aquí
    if (!c[key]) { if (g.op) return di({ k: 'n', err: 'bloq' }); c[key] = { n: 0, until: 0 }; }
    var now = Date.now(), puede = fxOprfPuede(c[key], now);
    if (puede.bloq) return di({ k: 'n', err: 'bloq' });
    if (puede.espera) return di({ k: 'n', err: 'espera', until: now + puede.espera });
    fxOprfCuenta(c[key], now); // cuenta YA, y se guarda antes de contestar
    await self._opGuardar();
    var x;
    if (g.op) {
      try { x = (await self._opPl().fxOprfEvaluar({ alias: self._opAlias(key), punto: m.B })).x; } catch (e) {
        console.warn('[FENIX] Pregunta personal: el Keystore no evaluó (' + (e && e.message) + ')');
        if (fxOprfFalloLlave(e)) await self._opQuitar(key, 'el chip ya no la evalúa');
        return di({ k: 'n', err: 'no' });
      }
    }
    req.pgCh = _hex(_rand(16));
    console.log('[FENIX] Pregunta personal: intento ' + c[key].n + ' de ' + FX_OPRF_MAX + ' para ' + o + ' (el siguiente espera ' + Math.round(fxPinEspera(c[key].n) / 60000) + ' min)');
    return di({ k: 'c', ch: req.pgCh, x: x });
  },

  // ---------- teléfono nuevo ----------
  // Pimientas que da un guardián EN PERSONA
  _pgPimientas(r, o, p) {
    if (!p || typeof p !== 'object') return;
    var m = (r.pgPim = r.pgPim || {});
    Object.keys(p).slice(0, 40).forEach(function(g) { if (_isNx(g) && H64.test(String(p[g])) && Object.keys(m).length < 400) m[o + '|' + g + '|' + _huella(p[g])] = p[g]; });
    this._pgMira(r);
  },
  async _pgDelGuardian(r, g, b, dev) {
    var m = b.obj, qs = (r.pgQ = r.pgQ || {}), st = qs[g];
    if (m.k === 'p') {
      if (!_pgOk(m) || !_isNx(_nid(m.o)) || (st && (st.w || st.ok))) return;
      // La clave de quien pregunta: su NEXO ID sale de ella. (Un guardián con ID de los de antes no lo puede probar: vale igual)
      var idOk = await nexoIdMatchesPk(g, b.s);
      if (st && st.idOk && !idOk) return;
      qs[g] = { o: _nid(m.o), q: m.q, s: m.s, i: Number(m.i), h: m.h, op: !!m.op, pk: b.s, dev: dev, idOk: idOk };
      return this._pgMira(r);
    }
    if (!st || b.s !== st.pk || !st.w || (m.k !== 'c' && m.k !== 'n')) return;
    var w = st.w; st.w = null; clearTimeout(w.t); w.res(m);
  },
  _pgPendientes(r) { var qs = r.pgQ || {}, pim = r.pgPim || {}; return Object.keys(qs).filter(function(g) { var q = qs[g]; return !q.ok && !!pim[q.o + '|' + g + '|' + q.h]; }).sort(function(a, b) { return (qs[b].idOk ? 1 : 0) - (qs[a].idOk ? 1 : 0); }); },
  // ¿Hay a quién contestar? Con la respuesta ya dada y buena, sola; si no, se le pide a la persona
  _pgMira(r) {
    if (!r || r.done || r.pgYa) return;
    var ps = this._pgPendientes(r), qs = r.pgQ || {}; if (!ps.length) return;
    var a = r.pgA; if (a && ps.some(function(g) { return qs[g].s === a.s; })) { this._pgContesta(r, a).catch(function() {}); return; }
    this._recoveryEvent('need_pregunta', { q: qs[ps[0]].q });
  },
  // La respuesta escrita en el teléfono nuevo → 'ok' | 'mal' | 'espera' | 'bloq' | 'no' (y el evento con la hora)
  async recoveryPregunta(texto) {
    var r = this.recovery, ps = r && !r.done && !r.pgYa ? this._pgPendientes(r) : []; if (!ps.length) return 'no';
    var q = r.pgQ[ps[0]]; r.pgYa = true;
    var a2 = null; try { a2 = await pgA2(texto, q.s, q.i); } finally { r.pgYa = false; }
    if (!a2 || this.recovery !== r) return 'no';
    return this._pgContesta(r, { q: q.q, s: q.s, i: q.i, a2: _hex(a2) });
  },
  // De uno en uno: si la respuesta es mala, solo gasta un intento de UN guardián
  async _pgContesta(r, a) {
    var self = this, qs = r.pgQ, fin = 'no', until = 0, visto = {}, g;
    if (r.pgYa) return 'no'; r.pgYa = true;
    try {
      while ((g = self._pgPendientes(r).filter(function(x) { return qs[x].s === a.s && !visto[x]; })[0])) {
        visto[g] = 1;
        var m = await self._pgIntento(r, g, a);
        if (self.recovery !== r || r.done) return fin;
        if (m.k === 'ok') { r.pgA = a; if (fin !== 'ok') fin = 'ok'; continue; }
        if (fin !== 'ok') { fin = m.err; until = m.until || 0; }
        if (m.err === 'mal') break;
      }
    } finally { r.pgYa = false; }
    // al pasar la hora se vuelve a intentar (con la buena, sola) o a preguntar
    if (until > Date.now() && until - Date.now() < 0x7fffffff) { clearTimeout(r.pgT); r.pgT = setTimeout(function() { if (self.recovery === r) self._pgMira(r); }, until - Date.now() + 1000); }
    if (fin === 'ok') self._recoveryEvent('progress');
    else self._recoveryEvent(fin === 'mal' ? 'pregunta_mal' : fin === 'espera' ? 'pregunta_espera' : fin === 'bloq' ? 'pregunta_bloq' : 'pregunta_no', until ? { until: until } : null);
    return fin;
  },
  async _pgIntento(r, g, a) {
    var self = this, st = r.pgQ[g], pim = r.pgPim[st.o + '|' + g + '|' + st.h], a2 = _unhex(a.a2), cg = st.op ? fxOprfCegar(a2, st.o + '|pg') : null, m;
    var pide = function(x) {
      return new Promise(function(res) {
        var w = st.w = { res: res, t: setTimeout(function() { if (st.w === w) st.w = null; res({ err: 'tiempo' }); }, PG_RESP_MS) };
        self._pgManda(g, st.pk, r.rid, x, st.dev).catch(function() { if (st.w === w) { st.w = null; clearTimeout(w.t); res({ err: 'no' }); } });
      });
    };
    m = await pide({ k: 'r', B: cg ? cg.B : undefined });
    if (m.k !== 'c' || !H32.test(m.ch || '')) {
      if (m.err === 'tiempo') { delete r.pgQ[g]; delete r.fq[g + ':n']; if (r.askedNet[g] > 0) r.askedNet[g] = 0; } // reinició su app: se le vuelve a pedir
      return { err: /^(espera|bloq)$/.test(m.err || '') ? m.err : 'no', until: Number(m.until) || 0 };
    }
    var x = cg ? fxOprfDescegar(m.x, cg.r) : ''; if (x === null) return { err: 'no' };
    st.ok = true; // (con la buena no contesta: manda el trozo)
    m = await new Promise(function(res) {
      var w = st.w = { res: res, t: setTimeout(function() { if (st.w === w) st.w = null; res({ err: 'tiempo' }); }, PG_RESP_MS) };
      st.fin = function() { if (st.w === w) { st.w = null; clearTimeout(w.t); res({ k: 'ok' }); } };
      self._pgManda(g, st.pk, r.rid, { k: 'a', pr: pgPrueba(pgV(a2, pim, x, st.o, g), m.ch, r.rid, r.pk, g, st.o) }, st.dev).catch(function() { if (st.w === w) { st.w = null; clearTimeout(w.t); res({ err: 'no' }); } });
    });
    if (m.k === 'ok') return m;
    st.ok = false;
    return { err: m.err === 'mal' ? 'mal' : 'no', until: Number(m.until) || 0 };
  },
  // Llegó el trozo de ese guardián: la respuesta era buena
  _pgLlego(r, g) { var st = r.pgQ && r.pgQ[_nid(g)]; if (st && st.fin) st.fin(); },
};
