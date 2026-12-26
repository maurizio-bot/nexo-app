/**
 * fenix_firma.js — SEG-M2 parte 3 (dueño 23-12; diseño en el repo privado): la firma con el dedo, opcional, como una prueba MÁS al recuperar la cuenta a
 * distancia y al pasarla. Nunca basta sola. Se mezcla en Fenix.prototype, como fenix_pregunta.js; quien compara es firma_trazo.js.
 *
 * Tres muestras, cifradas (AES-256-GCM, AAD dueño | guardián | época), una copia por guardián y cada una con su llave:
 *   fk_g = HKDF(K_g ‖ w_g)      K_g: 32 bytes al azar que guardan los DEMÁS guardianes (él, solo su huella)
 *   w_g  = HKDF(a2 ‖ pim_g ‖ x_g) si hay pregunta, con etiqueta propia: lleva el chip del guardián, como v_g (con a2 a secas, dos guardianes juntos
 *          tendrían en la copia cifrada con qué probar respuestas sin gastar usos del chip)
 * Así el guardián no la abre por su cuenta. Orden a distancia: código escrito → pregunta → firma → sale el trozo. El teléfono nuevo manda fk_g y la firma
 * recién hecha; el guardián la abre solo en memoria y contesta sí o no, sin la puntuación. 3 intentos por petición y 10 en total, contados y guardados ANTES
 * de comparar; el dueño en persona los pone a cero. Que hay firma lo dice lo que guarda el guardián, no el teléfono nuevo. En persona no se pide.
 * Mensajes, dentro de 'fqp' (sobre C1): f (hay firma: fírmala), g (la firma, o «sin firma»), n con err 'firma' (no la reconozco, quedan q).
 */
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { nexoIdMatchesPk } from '../ui/ble_helpers.js';
import { fxOprfPuede, fxOprfCuenta } from './fenix_oprf.js';
import { fxPinEspera } from './fenix_regla.js';
import { firmaMuestra, firmaPerfil, firmaCompara, firmaEmpaca, firmaDesempaca, FIRMA_MUESTRAS } from './firma_trazo.js';
import { _nid, _isNx, _rand, _hex, _unhex, _b64, _unb64 } from './fenix_util.js';

// APAGADA (dueño 25-12): ni se guarda, ni se reparte, ni se pide. Solo la encienden las pruebas del motor (firmaguardian.js, firmatrazo.js)
export var FIRMA = { activa: false };
export function fmHay(s) { return !!(FIRMA.activa && s && s.fm); }
export var FM_PETICION = 3, FM_TOTAL = 10;
var FM_RESP_MS = 45000, H64 = /^[0-9a-f]{64}$/, H16 = /^[0-9a-f]{16}$/, B64 = /^[A-Za-z0-9+/]+={0,2}$/;
function _te(s) { return new TextEncoder().encode(s); }
function _junta() { var l = [].slice.call(arguments), o = new Uint8Array(l.reduce(function(n, x) { return n + x.length; }, 0)), p = 0; l.forEach(function(x) { o.set(x, p); p += x.length; }); return o; }
export function fmHuella(k) { return _hex(sha256(_unhex(k))); }
/** La parte de la pregunta (hex): la saca quien sabe la respuesta y habló con el chip de ese guardián */
export function fmW(a2, pimHex, xHex, o, g) { return _hex(hkdf(sha256, _junta(a2, _unhex(pimHex), xHex ? _unhex(xHex) : new Uint8Array(0)), _te('NEXO-FX-FIRMA-W|v1'), _te(_nid(o) + '|' + _nid(g) + '|' + (xHex ? 1 : 0)), 32)); }
export function fmLlave(kHex, wHex, o, g) { return _hex(hkdf(sha256, _junta(_unhex(kHex), wHex ? _unhex(wHex) : new Uint8Array(0)), _te('NEXO-FX-FIRMA|v1'), _te(_nid(o) + '|' + _nid(g) + '|' + (wHex ? 1 : 0)), 32)); }
function _aadF(o, g, ep) { return _te(['NEXO-FX-FIRMA-D', 1, _nid(o), _nid(g), Number(ep)].join('|')); }
export async function fmCifra(ms, fk, o, g, ep) {
  var S = globalThis.crypto.subtle, iv = _rand(12), key = await S.importKey('raw', _unhex(fk), 'AES-GCM', false, ['encrypt']);
  return _b64(_junta(iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: iv, additionalData: _aadF(o, g, ep) }, key, firmaEmpaca(ms)))));
}
// → las muestras | null (otra llave, otro guardián, otra época o tocada)
export async function fmAbre(d, fk, o, g, ep) {
  try {
    var S = globalThis.crypto.subtle, u = _unb64(d), key = await S.importKey('raw', _unhex(fk), 'AES-GCM', false, ['decrypt']);
    return firmaDesempaca(new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: _aadF(o, g, ep) }, key, u.slice(12))), FIRMA_MUESTRAS);
  } catch (e) { return null; }
}
// Guardián: lo que trae el depósito, limpio (o null)
export function fmDeposito(f) {
  if (!FIRMA.activa || !f || typeof f.d !== 'string' || f.d.length > 2400 || !B64.test(f.d) || !H64.test(f.h || '')) return null;
  var out = { d: f.d, h: f.h, w: f.w === 1 ? 1 : 0, p: {} };
  Object.keys(f.p || {}).slice(0, 40).forEach(function(g) { if (_isNx(g) && H64.test(String(f.p[g]))) out.p[g] = String(f.p[g]); });
  return out;
}

export var fenixFirmaMixin = {
  // ---------- dueño ----------
  // Tres firmas (trazos de la pantalla) → '' guardada | 'no_activo' | 'puerta' | 'simple' | 'distintas' | 'fallo'
  async setFirma(tres) {
    var s = this.state; if (!FIRMA.activa || !s || this.roto.state || s.pin) return 'no_activo';
    if (!this._pasePuesto()) return 'puerta';
    var ms = (Array.isArray(tres) ? tres : []).map(firmaMuestra), p = firmaPerfil(ms); if (p.err) return p.err;
    this._pase = null; var antes = s.fm; s.fm = { id: _hex(_rand(8)), d: _b64(firmaEmpaca(ms)), at: Date.now() };
    if ((await this._saveState()) === false) { s.fm = antes; return 'fallo'; }
    delete s.fmHubo; delete s.fml; await this._saveState();
    console.log('[FENIX] Firma guardada'); setTimeout(this.tick.bind(this), 500); return '';
  },
  async quitarFirma() {
    var s = this.state; if (!s || !s.fm) return ''; if (!this._pasePuesto()) return 'puerta';
    this._pase = null; var f = s.fm; delete s.fm; if ((await this._saveState()) === false) { s.fm = f; return 'fallo'; } delete s.fml; if (!s.pg) { delete s.pgHer; delete s.pgHerT; } setTimeout(this.tick.bind(this), 500); return '';
  },
  // Para Ajustes. hubo: la cuenta recuperada tenía una y aquí no están las muestras: se propone guardarla otra vez
  firmaEstado() {
    var s = this.state; if (!FIRMA.activa || !s || s.pin) return { posible: false, puesta: false }; var gs = this._pgVivos(s);
    return { posible: true, puesta: !!s.fm, hubo: !!s.fmHubo && !s.fm, total: gs.length, activa: !!(s.fm && s.fmr && s.fmr.id === s.fm.id && !s.redo && gs.length && gs.every(function(g) { return s.nodes[g].ep === s.ep; })) };
  },
  // La puerta: firmar en este teléfono. (Con pregunta, en este teléfono manda ella: con la respuesta se puede quitar la firma; pantalla 12.) Los 3 primeros fallos, seguidos; luego, las esperas y el tope de la pregunta. Se cuenta y se guarda ANTES de comparar
  puertaFirma(trazos) { var self = this, run = function() { return self._puertaF1(trazos); }; return (self._puq = (self._puq || Promise.resolve()).then(run, run)); },
  async _puertaF1(trazos) {
    var s = this.state, f = s && s.fm, now = Date.now(), p; if (!f || this.roto.state) return { err: 'no' };
    var m = firmaMuestra(trazos); if (!m) return { err: 'simple' }; // un toque o una raya no gasta intento
    if (s.fml && s.fml.seen > now + 60000) { s.fml.seen = now; s.fml.until = now + fxPinEspera(s.fml.n); await this._saveState(); } // (como pgReloj)
    if (s.fml && s.fml.n >= FM_PETICION) { p = fxOprfPuede(s.fml, now); if (p.bloq) return { err: 'bloq' }; if (p.espera) return { err: 'espera', until: now + p.espera }; }
    s.fml = fxOprfCuenta(s.fml, now); if ((await this._saveState()) === false) return { err: 'no' };
    var ms = firmaDesempaca(_unb64(f.d), FIRMA_MUESTRAS); if (this.state !== s || s.fm !== f || !ms) return { err: 'no' };
    if (!firmaCompara(ms, m).ok) { console.warn('[FENIX] Firma: no la reconozco en este teléfono (' + s.fml.n + ')'); return s.fml.n >= FM_TOTAL ? { err: 'bloq' } : s.fml.n >= FM_PETICION ? { err: 'mal', quedan: 0, until: s.fml.until } : { err: 'mal', quedan: FM_PETICION - s.fml.n }; }
    delete s.fml; await this._saveState();
    if (!this.state.pg) { this._gdBien(); await this._saveState(); } var v = this._pase; this._pase = { pg: (v && v.pg) || '', fm: f.id, at: v && v.pg ? v.at : Date.now() }; return { ok: true };
  },
  // Con qué firma y guardianes van los pedazos ('' = sin firma): cuando todos la entienden (las apps que entienden la pregunta traen también la firma)
  _fmSig(s) { var gs = this._pgVivos(s), sabe = s.pgn || {}; return fmHay(s) && !s.pin && gs.length && gs.every(function(g) { return sabe[g]; }) ? s.fm.id + '|' + gs.join(',') : ''; },
  _fmReparto(s) {
    s.fmSig = this._fmSig(s); delete s.fmr; if (!s.fmSig) return;
    var r = s.fmr = { id: s.fm.id, d: s.fm.d, p: {} }; this._pgVivos(s).forEach(function(g) { r.p[g] = _hex(_rand(32)); });
  },
  // ¿Se le puede depositar ya? No, si hay firma repartida y él no está en ese reparto
  _fmLista(nx) { var r = this.state.fmr; return !FIRMA.activa || !r || !!r.p[nx]; },
  async _fmPut(nx, ep) {
    var r = this.state.fmr, q = this.state.pgr; if (!FIRMA.activa || !r || !r.p[nx]) return undefined;
    var x = q && q.x[nx], w = q && q.p[nx] ? fmW(_unhex(q.pg.a2), q.p[nx], x ? x.x : '', this.me(), nx) : '', p = {};
    Object.keys(r.p).forEach(function(g) { if (g !== nx) p[g] = r.p[g]; });
    return { d: await fmCifra(firmaDesempaca(_unb64(r.d), FIRMA_MUESTRAS), fmLlave(r.p[nx], w, this.me(), nx), this.me(), nx, ep), h: fmHuella(r.p[nx]), w: w ? 1 : 0, p: p };
  },

  // ---------- guardián ----------
  // Código escrito y pregunta contestada: ¿falta su firma? Se le pide y NO se entrega ('firma'). Lanza si no salió
  async _fmPide(req, rec) {
    var f = rec && rec.fm; if (!FIRMA.activa || !f || req.fmOk || (req.direct && !req.net)) return false;
    var c = await this._opCont(), n = (c && c[req.o + '_f'] && c[req.o + '_f'].n) || 0; req.pgEsp = req.fmEsp = true;
    await this._pgManda(req.from, req.pk, req.rid0, { k: 'f', o: req.o, h: f.h, w: f.w, c: req.pgC, q: Math.max(0, Math.min(FM_PETICION - (req.fmN || 0), FM_TOTAL - n)) }, req.net ? '' : req.deviceId);
    console.log('[FENIX] Espero la firma de ' + req.o); return 'firma';
  },
  _fmAviso(req, como) { try { window.dispatchEvent(new CustomEvent('nexo:fenix:firma', { detail: { rid: req.key, o: req.o, como: como } })); } catch (e) {} },
  async _fmDelNuevo(req, m, dev) {
    var self = this, o = req.o, rec = self.store.owners[o], f = rec && rec.fm, key = o + '_f';
    if (!FIRMA.activa || !f || req.pgNo || !req.fmEsp || (rec.pg && !req.pgOk)) return; // primero, la pregunta
    if (req.fmOk) return self._pgEntrega(req);
    if (m.no) { if (!req.fmSin) { req.fmSin = true; self._fmAviso(req, 'sin'); } return; }
    var a = String(m.a || ''); if (!H16.test(a)) return;
    var di = function(x) { req.fmA = a; req.fmUlt = x; return self._pgManda(req.from, req.pk, req.rid0, x, dev).catch(function(e) { console.warn('[FENIX] Firma: no salió (' + (e && e.message) + ')'); }); };
    if (req.fmA === a && req.fmUlt) return di(req.fmUlt); // la misma otra vez: no le llegó lo mío; no gasta
    var c = await self._opCont(), e = c && (c[key] = c[key] || { n: 0, until: 0 }), no = function(q) { return di({ k: 'n', err: 'firma', a: a, q: q }); };
    if (!c) return; // no se pudo leer la cuenta: se calla, y él lo repite
    if ((req.fmN || 0) >= FM_PETICION || e.n >= FM_TOTAL) return no(0);
    e.n = (Number(e.n) || 0) + 1; req.fmN = (req.fmN || 0) + 1; // cuenta YA, y se guarda antes de comparar
    if ((await self._opGuardar()) === false) { e.n--; req.fmN--; console.warn('[FENIX] Firma: no pude guardar el intento; no la comparo'); return; } // (él lo repite)
    var fk = H64.test(m.f || '') ? m.f : '', una = null, ms = fk ? await fmAbre(f.d, fk, o, self.me(), rec.ep) : null;
    try { una = typeof m.m === 'string' && m.m.length < 600 ? (firmaDesempaca(_unb64(m.m), 1) || [])[0] : null; } catch (x) {}
    if (ms && una && firmaCompara(ms, una).ok) {
      ms = null; req.fmOk = true; e.n = Math.max(0, e.n - 1); await self._opGuardar(); // (acertar no borra los fallos de antes: eso, el dueño en persona)
      console.log('[FENIX] Firma reconocida para ' + o); return self._pgEntrega(req);
    }
    var q = Math.min(FM_PETICION - req.fmN, FM_TOTAL - e.n); console.warn('[FENIX] Firma no reconocida para ' + o + ' (' + e.n + ' de ' + FM_TOTAL + ')');
    if (q <= 0) self._fmAviso(req, 'mal');
    return no(Math.max(0, q));
  },

  // ---------- teléfono nuevo ----------
  // r.fmQ[g] = { o, h, w, pk, dev, idOk, q: intentos que quedan } y, mandada: a, ult, res; ok | fin
  async _fmDelGuardian(r, g, b, dev) {
    if (!FIRMA.activa) return; // nadie la pide: no se enseña nada
    var m = b.obj, qs = (r.fmQ = r.fmQ || {}), st = qs[g], q = Math.max(0, Math.min(FM_PETICION, Number(m.q) || 0));
    if (m.k === 'n') {
      if (!st || st.pk !== b.s || !st.a || m.a !== st.a) return;
      if (st.f1) r.fmB = null; // la que otro dio por buena, este no: que firme otra vez
      st.q = q; st.fin = q === 0; return this._fmSale(r, g, { err: 'mal' });
    }
    if (!_isNx(_nid(m.o)) || !H64.test(m.h || '')) return;
    var idOk = await nexoIdMatchesPk(g, b.s), p = (r.pgQ || {})[g], pims = r.pgPim || {}, conPim = function(o, h) { return !!pims[_nid(o) + '|' + g + '|' + h]; }; st = qs[g]; if (this.recovery !== r || r.done) return;
    if ((p && p.pk !== b.s) || (st && st.ok) || (st && st.pk !== b.s && (st.idOk || (!idOk && (conPim(st.o, st.h) || !conPim(m.o, m.h)))))) return; // otro que habla en su nombre
    if (m.c) this._pgLlego(r, g, b.s, m.c); // y su confirmación: la respuesta a la pregunta era buena
    if (m.w === 1 && !(p && p.ok && p.w)) return;
    if (st && st.a && st.h === m.h) return this._pgManda(g, st.pk, r.rid, st.ult, st.dev).catch(function() {}); // no le llegó: la MISMA
    if (st) { clearTimeout(st.t); if (st.res) st.res({ err: 'tarda' }); st.res = null; } // cambió su depósito a mitad: otra vez
    qs[g] = { o: _nid(m.o), h: m.h, w: m.w === 1 ? p.w : '', pk: b.s, dev: dev, idOk: idOk, q: q, fin: q === 0 };
    this._fmMira(r);
  },
  _fmPendientes(r) { var qs = r.fmQ || {}, pim = r.pgPim || {}; return Object.keys(qs).filter(function(g) { var s = qs[g]; return !s.ok && !s.fin && !s.a && !!pim[s.o + '|' + g + '|' + s.h]; }).sort(function(a, b) { return (qs[b].idOk ? 1 : 0) - (qs[a].idOk ? 1 : 0); }); },
  _fmQuedan(r) { var qs = r.fmQ || {}; return this._fmPendientes(r).reduce(function(n, g) { return n + qs[g].q; }, 0); },
  _fmMira(r) {
    var self = this; if (!r || r.done || self.recovery !== r) return; var qs = r.fmQ || {}, ps = self._fmPendientes(r);
    if (!ps.length) { if (Object.keys(qs).length && Object.keys(qs).every(function(g) { return qs[g].fin; }) && !r.fmFin) { r.fmFin = true; self._recoveryEvent('firma_mal', { quedan: 0 }); } return; }
    r.fmFin = false;
    if (r.fmSin) { ps.forEach(function(g) { if (!qs[g].no) { qs[g].no = 1; self._pgManda(g, qs[g].pk, r.rid, { k: 'g', no: 1 }, qs[g].dev).catch(function() { qs[g].no = 0; }); } }); return; }
    var solas = r.fmB ? ps.filter(function(g) { return !qs[g].f1; }) : []; // la que un guardián dio por buena sirve para los demás, una vez con cada uno
    if (solas.length) { solas.forEach(function(g) { qs[g].f1 = true; self._fmEnvia(r, g, r.fmB); }); return; }
    if (!Object.keys(qs).some(function(g) { return qs[g].a && !qs[g].tarde; })) self._recoveryEvent('need_firma', { quedan: self._fmQuedan(r) });
  },
  // La firma hecha en el teléfono nuevo → 'ok' | 'mal' | 'simple' (no es una firma: no gasta) | 'tarda' (sigue sola) | 'no'. Con UN guardián: si es mala, solo gasta uno
  async recoveryFirma(trazos) {
    var r = this.recovery; if (!r || r.done) return 'no'; var m = firmaMuestra(trazos); if (!m) return 'simple';
    r.fmSin = false; var g = this._fmPendientes(r)[0]; if (!g) return 'no'; r.fmQ[g].no = 0; r.fmQ[g].f1 = false;
    var x = await this._fmEnvia(r, g, _b64(firmaEmpaca([m]))); return x.k === 'ok' ? 'ok' : x.err;
  },
  // «Seguir sin firma»: cada guardián lo ve y solo podrá confirmar en persona. Se puede firmar después
  recoverySinFirma() { var r = this.recovery; if (!r || r.done) return; r.fmSin = true; this._fmMira(r); },
  _fmEnvia(r, g, m) {
    var self = this, st = r.fmQ[g]; st.a = _hex(_rand(8)); st.m = m; st.tarde = false;
    st.ult = { k: 'g', a: st.a, f: fmLlave(r.pgPim[st.o + '|' + g + '|' + st.h], st.w, st.o, g), m: m };
    return new Promise(function(res) { st.res = res; self._fmTarda(r, g, st); self._pgManda(g, st.pk, r.rid, st.ult, st.dev).catch(function() {}); });
  },
  _fmTarda(r, g, st) { // como _pgTarda: se le repite la petición y él dice por dónde iba
    var self = this; clearTimeout(st.t);
    st.t = setTimeout(function() {
      if (self.recovery !== r || r.done || r.fmQ[g] !== st || !st.a) return;
      st.tarde = true; if (r.fq) { delete r.fq[g + ':n']; delete r.fq[g]; } if (r.askedNet[g] > 0) r.askedNet[g] = 0;
      var f = st.res; st.res = null; if (f) { f({ err: 'tarda' }); self._recoveryEvent('firma_tarda', {}); }
      self._fmTarda(r, g, st);
    }, FM_RESP_MS);
  },
  _fmSale(r, g, x) {
    var st = r.fmQ[g], f = st.res; clearTimeout(st.t); st.res = null; st.a = ''; st.ult = null; st.tarde = false;
    if (x.k === 'ok') { st.ok = true; if (st.m) r.fmB = st.m; } st.m = null;
    if (x.k !== 'ok') { r.fmFin = this._fmQuedan(r) === 0; this._recoveryEvent('firma_mal', { quedan: this._fmQuedan(r) }); }
    if (f) f(x); if (x.k === 'ok') this._fmMira(r);
  },
  // Llegó el trozo de ese guardián, sellado con la clave con que la pidió: la firma le valió (o confirmó en persona)
  _fmLlego(r, g, sk, net) { g = _nid(g); var st = r.fmQ && r.fmQ[g]; if (st && !st.ok && sk === st.pk) { if (!net) st.m = null; this._fmSale(r, g, { k: 'ok' }); } }, // (en persona no la comprobó: no se da por buena para los demás)
};
