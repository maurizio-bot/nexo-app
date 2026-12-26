/**
 * fenix_pregunta.js — SEG-M2 parte 2 (dueño 23-12; diseño en el repo privado): la pregunta personal del dueño de la cuenta. Se mezcla en
 * Fenix.prototype, como fenix_oprf.js.
 *
 * Con pregunta puesta, un guardián no entrega su trozo A DISTANCIA (internet, Wi-Fi, Jump) hasta que el teléfono nuevo demuestra la respuesta,
 * además del código escrito. En persona (Bluetooth directo) no cambia nada. Sin pregunta, el camino de siempre.
 *   a2  = Argon2id(respuesta normalizada, sal)
 *   x_i = OPRF de la llave del Keystore del guardián i (Android 12+; fenix_oprf.js), con etiqueta y llave propias (alias …_p)
 *   v_i = HKDF(a2 ‖ pim_i ‖ x_i)            lo guarda el guardián i; pim_i (32 bytes al azar) la guardan los DEMÁS, él solo su huella
 * La prueba es un CPace (intercambio de clave con contraseña, borrador CFRG) con v_i de contraseña: G' = hash_to_curve(v_i | sesión); cada uno manda y·G' y
 * el nuevo confirma con HMAC(K). Lectura en frío: con un HMAC directo de v_i, quien fingiera ser guardián con una pimienta SUYA se llevaba con qué
 * probar respuestas sin límite; así, cada conversación solo le deja probar UNA. El guardián i de verdad tampoco puede con lo que guarda (le falta
 * pim_i) y quien tiene pim_i no tiene v_i ni su chip. Cada intento se cuenta ANTES de contestar (esperas y tope del PIN).
 * Mensajes 'fqp', siempre en sobre C1: p (la pregunta), r (quiero contestar), c (reto), a (prueba), n (no vale / espera).
 * El chip: dos huecos (_p y _q) que se turnan, para que cambiar la pregunta no gaste los usos de la llave en vigor; los intentos, aparte (_n).
 */
import { p256, p256_hasher } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fxPinKey, fxPinEspera, FX_PIN_A2, fxPinA2 } from './fenix_regla.js';
import { fxOprfCegar, fxOprfDescegar, fxOprfHuella, fxOprfPuede, fxOprfCuenta, fxOprfPuntoOk, fxOprfFalloLlave, fxOprfKid, FX_OPRF_MAX } from './fenix_oprf.js';
import { e2eSealControl, e2eOpenControl } from '../vault/e2e_proto.js';
import { ctlIs } from '../vault/e2e_ctl.js';
import { nexoIdMatchesPk } from '../ui/ble_helpers.js';
import { _nid, _isNx, _rand, _hex, _unhex } from './fenix_util.js';
import { fmW, fmHay } from './fenix_firma.js';
import { FX_REABRE_MS, fxMarca, fxFalta } from './fenix_plazo.js';

export var PG_Q_MAX = 120, PG_VIVE_MS = 24 * 3600000; // lo que espera el guardián a la respuesta, con el código ya escrito
var PG_NO_MS = 24 * 3600000, PG_ALTA_MS = 3600000, PG_ALTA_CADA = 60000, PG_RESP_MS = 45000, PG_SOLA_G = 2, PG_SOLA = 24, PG_OTRA_MS = 15000, PG_RETEN_MS = 24 * 3600000, PG_PASE_MS = 5 * 60000, PG_CUENTA_MS = 3600000;
// Los diez intentos vuelven a los 7 días, y sin el dueño nadie puede dar otra llave al chip: la suya aguanta nueve tandas (noventa intentos; FenixOprf.kt no admite más de 100 usos); después, solo en persona
var PG_USOS = 9 * FX_OPRF_MAX + 1;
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
export function pgSid(ch, rid, pk, g, o) { return ['NEXO-FX-PREG-SID', ch, rid, pk, _nid(g), _nid(o)].join('|'); }
var Fn = p256.Point.Fn;
// Un lado del CPace: { y (secreto), Y (lo que se manda) }
export function pgLado(v, sid) {
  var G = p256_hasher.hashToCurve(_cat(v, _te('|' + sid)), { DST: 'NEXO-FX-PREG-V01-P256_XMD:SHA-256_SSWU_RO_' }), y = 0n;
  while (y === 0n) y = BigInt('0x' + _hex(globalThis.crypto.getRandomValues(new Uint8Array(48)))) % Fn.ORDER;
  return { y: y, Y: G.multiply(y).toHex(false) };
}
// La clave de los dos (null si lo del otro no es un punto de la curva)
export function pgClave(l, Yo, sid) {
  if (!l || !fxOprfPuntoOk(Yo)) return null;
  return sha256(_te(['NEXO-FX-PREG-K', sid, [l.Y, Yo].sort().join('|'), p256.Point.fromHex(Yo).multiply(l.y).toHex(true)].join('|')));
}
export function pgConf(K) { return _hex(hmac(sha256, K, _te('NEXO-FX-PREG-CONF'))); }
export function pgConfG(K) { return _hex(hmac(sha256, K, _te('NEXO-FX-PREG-CONF-G'))); } // la del guardián, dentro del trozo: sin ella el nuevo no da su respuesta por buena
// Un fallo contado con el reloj adelantado: al corregirlo, la espera empieza otra vez desde ahora (si no, se quedaba parada hasta esa fecha). true si cambió
export function pgReloj(c, now) { if (!c || !(c.seen > now + 60000)) return false; c.seen = now; c.until = now + fxPinEspera(c.n); return true; }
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
    nx = _nid(nx); if (!_isNx(nx)) return; var ps = this.pgPeers = this.pgPeers || {};
    if (Number(n) >= 1) ps[nx] = 1; else if (!ps[nx]) ps[nx] = 0; // lo que un guardián ya anunció no baja (queda en el estado, _pgTick, y en el contacto); 0 = se presentó y no lo dijo: su app es de antes
  },
  // ¿Entiende la pregunta? 1 sí | 0 no | undefined: aún no se sabe (no se ha presentado desde que abrí la app)
  _pgDice(g) {
    var p = (this.pgPeers || {})[g]; if (p === 1) return 1;
    return (this._contacts() || []).some(function(c) { return c && c.pg === 1 && _nid(c.nexoId || c.deviceUUID) === g; }) ? 1 : p;
  },
  // → '' puesta | por qué no: 'no_activo' | 'pregunta' | 'corta' | 'dentro' | 'fallo'. El desbloqueo lo pide quien llama
  async setPregunta(q, a) {
    var s = this.state;
    if (!s || this.roto.state || s.pin) return 'no_activo';
    if (!this._pasePuesto()) return 'puerta';
    var mal = pgFalla(q, a); if (mal) return mal;
    var sal = _hex(_rand(16)), a2 = await pgA2(a, sal, FX_PIN_A2);
    if (!a2 || this.state !== s || !this._pasePuesto()) return 'fallo'; this._pase = null; var antes = Object.assign({}, s);
    s.pg = { id: _hex(_rand(8)), q: String(q).trim(), s: sal, i: FX_PIN_A2, a2: _hex(a2) };
    s.pgx = {}; // el alta en el chip depende de la respuesta (los depósitos siguen con la anterior, s.pgr, hasta el próximo reparto)
    if ((await this._saveState()) === false) { s.pg = antes.pg; s.pgx = antes.pgx; return 'fallo'; }
    console.log('[FENIX] Pregunta personal guardada');
    setTimeout(this.tick.bind(this), 500);
    return '';
  },
  async quitarPregunta() {
    var s = this.state; if (!s || !s.pg) return '';
    if (!this._pasePuesto()) return 'puerta'; this._pase = null; var antes = Object.assign({}, s);
    delete s.pgl; delete s.pg; delete s.pgx; if (!fmHay(s)) { delete s.pgHer; delete s.pgHerT; } delete s.pgPrisa; // (con firma, la espera a saber si uno nuevo la entiende sigue)
    if ((await this._saveState()) === false) { ['pgl', 'pg', 'pgx', 'pgHer', 'pgHerT', 'pgPrisa'].forEach(function(k) { if (antes[k] !== undefined) s[k] = antes[k]; }); return 'fallo'; }
    setTimeout(this.tick.bind(this), 500);
    return '';
  },
  // ---------- la puerta (parte 3): con pregunta puesta, el desbloqueo del teléfono no basta para cambiarla, quitarla ni pasar la cuenta ----------
  // → { pide, q, firma } | { pide, roto }: no se pudo leer el estado de Fénix, así que no se sabe si hay pregunta: no se sigue
  async puertaEstado() {
    try { await this.init(); } catch (e) {}
    if (this.roto.state) return { pide: true, roto: true };
    var s = this.state; return s && (s.pg || fmHay(s)) ? { pide: true, q: s.pg ? s.pg.q : '', firma: fmHay(s) } : { pide: false };
  },
  // La respuesta de ahora → { ok } (deja hacer UNA cosa, unos minutos) | { err: 'mal' | 'espera' | 'bloq' | 'no', until }. Se cuenta y se guarda ANTES de comprobar
  puertaPregunta(texto) { // de uno en uno: dos a la vez no se saltan la cuenta
    var self = this, run = function() { return self._puerta1(texto); };
    return (self._puq = (self._puq || Promise.resolve()).then(run, run));
  },
  async _puerta1(texto) {
    var s = this.state, pg = s && s.pg, now = Date.now(); this._pase = null;
    if (!pg || this.roto.state || !pgNorm(texto)) return { err: 'no' };
    var falta = await this._pgReabre(s.pgl); if (falta) { await this._saveState(); return { err: 'bloq', until: now + falta }; }
    if (pgReloj(s.pgl, now)) await this._saveState(); var p = fxOprfPuede(s.pgl, now); if (p.espera) return { err: 'espera', until: now + p.espera };
    s.pgl = fxOprfCuenta(s.pgl, now); falta = await this._pgReabre(s.pgl);
    if ((await this._saveState()) === false) return { err: 'no' };
    var a2 = await pgA2(texto, pg.s, pg.i); if (!a2 || this.state !== s || s.pg !== pg) return { err: 'no' };
    if (!_igual(_hex(a2), pg.a2)) { console.warn('[FENIX] Pregunta personal: respuesta equivocada en este teléfono (' + s.pgl.n + ')'); return falta ? { err: 'bloq', until: now + falta } : { err: 'mal', until: s.pgl.until }; }
    delete s.pgl; this._gdBien(); await this._saveState(); this._pase = { pg: pg.id, at: Date.now() };
    return { ok: true };
  },
  // Agotados los diez: 7 días contados por el nativo (fenix_plazo.js) y vuelven otros diez. → lo que falta (0 = se puede). Quien llama guarda
  async _pgReabre(c) {
    if (!c || !(c.n >= FX_OPRF_MAX)) return 0;
    var f = fxFalta(c, await fxMarca(), FX_REABRE_MS); if (f) return f;
    c.n = 0; c.until = 0; delete c.z; console.log('[FENIX] Pregunta personal: pasaron los 7 días; otros ' + FX_OPRF_MAX + ' intentos');
    return 0;
  },
  // Cada tanto se suma lo pasado (en mi puerta y en las cuentas que guardo): si no, un reinicio perdía los días de antes
  async _pgSuma() {
    var s = this.roto.state ? null : this.state, c = await this._opCont(), mio = s && s.pgl && s.pgl.n >= FX_OPRF_MAX ? s.pgl : null;
    var ks = Object.keys(c || {}).filter(function(k) { return /_n$/.test(k) && c[k] && c[k].n >= FX_OPRF_MAX; }); if (!mio && !ks.length) return;
    var m = await fxMarca(), u = this._pgSumaM; if (!m || (u && u.b === m.b && m.e >= u.e && m.e - u.e < PG_CUENTA_MS)) return;
    this._pgSumaM = m; ks.forEach(function(k) { fxFalta(c[k], m, FX_REABRE_MS); }); if (ks.length) await this._opGuardar();
    if (mio) { fxFalta(mio, m, FX_REABRE_MS); await this._saveState(); }
  },
  // Cambiar o quitar una de las dos: con la pregunta contestada (sin pregunta, con la firma). todo (pasar la cuenta): las que haya puestas
  _pasePuesto(todo) {
    var p = this._pase, s = this.state, t = p ? Date.now() - p.at : -1; if (!s) return false; if (!s.pg && !fmHay(s)) return true;
    return t >= 0 && t < PG_PASE_MS && (!s.pg || p.pg === s.pg.id) && (!fmHay(s) || (!todo && !!s.pg) || p.fm === s.fm.id);
  },
  // ¿Se puede pasar la cuenta? Gasta el permiso
  async puertaPasar() { var e = await this.puertaEstado(); if (!e.pide) return true; if (e.roto || !this._pasePuesto(true)) return false; this._pase = null; return true; },
  // El PIN de Fénix deja recuperar la cuenta con UN contacto en persona, y abre la copia de Google: cambiar de una protección a otra pide la puerta
  async puertaPin() { var s = this.state; if (this.roto && this.roto.state) return false; if (!s || (!s.pg && !fmHay(s)) || this._gdPinLibre()) return true; if (!this._pasePuesto()) return false; this._pase = null; return true; },
  // Contactos que pueden ser guardianes. Con pregunta o firma, uno NUEVO cuya app no la entiende (o no se sabe) no entra mientras haya dos que sí: la quitaría para todos
  _pgElige(list) {
    var self = this, s = this.state; if (!s || (!s.pg && !fmHay(s)) || s.pin) return list;
    var l = list.filter(function(c) { var g = _nid(c.nexoId || c.deviceUUID), n = s.nodes && s.nodes[g]; return (n && !n.lost) || self._pgDice(g) === 1; });
    return l.length >= 2 ? l : list;
  },
  _pgVivos(s) { return Object.keys(s.nodes || {}).filter(function(g) { return !s.nodes[g].lost; }).sort(); },
  // Para Ajustes: { puesta, q, activa, total, faltan: [los que no la entienden todavía] }
  preguntaEstado() {
    var s = this.state; if (!s || s.pin) return { posible: false, puesta: false };
    var gs = this._pgVivos(s), sabe = s.pgn || {}, falta = gs.filter(function(g) { return !sabe[g]; });
    return { posible: true, puesta: !!s.pg, q: (s.pg && s.pg.q) || '', total: gs.length, faltan: falta,
      activa: !!(s.pg && s.pgr && s.pgr.pg.id === s.pg.id && !s.redo && gs.length && gs.every(function(g) { return s.nodes[g].ep === s.ep; })) };
  },
  // Con qué pregunta, guardianes y llaves tienen que ir los pedazos ('' = sin pregunta). ya: sin esperar a las altas pendientes
  _pgSig(s, ya) {
    if (!s.pg || s.pin) return '';
    var gs = this._pgVivos(s), sabe = s.pgn || {}, x = s.pgx || {}, now = Date.now(), self = this;
    if (!gs.length || !gs.every(function(g) { return sabe[g]; })) return ''; // un guardián en persona que no la entiende no daría las pimientas: el camino a distancia se cortaría
    if (!ya && !s.pgPrisa && gs.some(function(g) { return (self.opPeers.get(g) || 0) >= 2 && (!x[g] || (x[g].t && now - x[g].t < PG_ALTA_MS)); })) return s.pgSig || '';
    return s.pg.id + '|' + gs.map(function(g) { return g + ':' + ((x[g] && x[g].kid) || '-'); }).join(',');
  },
  _pgSaben(s) { // lo que anunciaron, al estado. → true si hay algo nuevo
    var self = this, nuevo = false;
    self._pgVivos(s).forEach(function(g) { if (!(s.pgn && s.pgn[g]) && self._pgDice(g) === 1) { (s.pgn = s.pgn || {})[g] = 1; nuevo = true; } });
    return nuevo;
  },
  async _pgTick(s) {
    var self = this, now = Date.now(), gs = self._pgVivos(s), nuevo = self._pgSaben(s);
    Object.keys(s.pgx || {}).forEach(function(g) { if (gs.indexOf(g) < 0) { delete s.pgx[g]; nuevo = true; } }); // al volver, borra su llave: el alta de antes no vale
    if (s.pgHerT > now) { s.pgHerT = now; nuevo = true; } // (el reloj estaba adelantado)
    if (s.pgHer && s.pgHerT && (now - s.pgHerT >= PG_RETEN_MS || gs.some(function(g) { return !(s.pgn && s.pgn[g]) && self._pgDice(g) === 0; }))) { delete s.pgHer; delete s.pgHerT; nuevo = true; console.warn('[FENIX] Pregunta personal: un guardián no la entiende (o no se ha sabido en un día); se deposita sin ella'); }
    if (nuevo) await self._saveState();
    if (s.pg && !s.pin) {
      var x = s.pgx = s.pgx || {};
      for (var i = 0; i < gs.length; i++) {
        var g = gs[i], dev = self._readyDevice(g) || self._devArchivo(g);
        if (!(s.pgn && s.pgn[g]) || (self.opPeers.get(g) || 0) < 2 || (x[g] && (x[g].kid || now - (x[g].no || 0) < PG_NO_MS))) continue;
        if (!x[g]) { x[g] = { t: now }; await self._saveState(); }
        if (!dev || self._pgAlta || now - ((self._pgUlt = self._pgUlt || {})[g] || 0) < PG_ALTA_CADA) continue;
        self._pgUlt[g] = now; self._pgAlta = true;
        try { await self._pgDarAlta(s, g, dev); } finally { self._pgAlta = false; }
        break; // uno por vuelta
      }
    }
    // (si cambió quién guarda, sin esperar a las altas: al que no está en el reparto no se le deposita nada: _pgPut)
    var otros = !!s.pgr && Object.keys(s.pgr.p).sort().join() !== self._pgVivos(s).join();
    if ((s.pgSig || '') !== self._pgSig(s, otros) && !s.redo) s.redo = 'pregunta personal';
    if ((s.fmSig || '') !== self._fmSig(s) && !s.redo) s.redo = 'firma';
  },
  async _pgDarAlta(s, g, dev) {
    var pg = s.pg, cg = fxOprfCegar(_unhex(pg.a2), this.me() + '|pg'), n = _hex(_rand(8)) + '.' + fxOprfHuella(cg.B) + '.pg'; // (n va firmada: así la marca también)
    var r = await this._opPedir(dev, { type: 'fe', en: 1, o: this.me(), B: cg.B, n: n }, 'n:' + n, true, g);
    if (this.state !== s || s.pg !== pg || !r || r.err === 'tiempo') return;
    var x = !r.err && H16.test(r.kid || '') ? fxOprfDescegar(r.x, cg.r) : null;
    s.pgx[g] = x ? { x: x, kid: r.kid, at: Date.now() } : { no: Date.now() }; // sin su chip: vale sin él (como el PIN con Argon2id solo)
    await this._saveState();
  },
  // Pingeo EN PERSONA, ya comprobado: qué llaves tiene para mi pregunta; si no está la del alta (la gastaron, reinstaló), otra
  async _pgPong(p, from, enPersona) {
    var s = this.state, x = s && s.pg && s.pgx && s.pgx[from];
    if (!enPersona || !x || !x.kid || typeof p.oqp !== 'string' || p.oqp.split(',').indexOf(x.kid) >= 0) return;
    delete s.pgx[from];
    await this._saveState();
  },
  // Dice que no tiene mi depósito (borró y volvió a agregarme): su llave se fue con él. Recién dada de alta, no: aún no le había llegado
  async _pgMiss(g) {
    var s = this.state, x = s && s.pgx && s.pgx[g];
    if (!x || !x.kid || Date.now() - (x.at || 0) < PG_NO_MS) return;
    delete s.pgx[g]; await this._saveState();
  },
  // Entró un guardián del que no se sabe si la entiende: se espera a saberlo (al verlo lo dice) antes de repartir sin ella, un día como mucho. Lo que
  // los demás ya tienen, con la pregunta, sigue valiendo
  _pgRetiene(s, now) {
    var self = this, sabe = s.pgn || {}, no = this._pgVivos(s).filter(function(g) { return !sabe[g]; });
    return !!(s.pg || fmHay(s)) && !s.pin && no.length > 0 && now - (s.pgHerT || now) < PG_RETEN_MS && no.every(function(g) { return self._pgDice(g) === undefined; });
  },
  // Pedazos nuevos (_resplit, con los guardianes ya elegidos): una pimienta por guardián y copia de la pregunta y las altas con que van
  _pgReparto(s) {
    this._pgSaben(s); // también el guardián que acaba de entrar: si no, este reparto salía sin la pregunta para todos
    var habia = !!(s.pgr || s.pgHer || s.fmr), now = Date.now();
    s.pgSig = this._pgSig(s, true); delete s.pgr; delete s.pgPrisa; this._fmReparto(s);
    if (!s.pgSig && !s.fmSig && habia && this._pgRetiene(s, now)) { s.pgHer = 1; s.pgHerT = s.pgHerT || now; } else { delete s.pgHer; delete s.pgHerT; }
    if (!s.pgSig) { if (s.pg && !s.pin) s.pgPrisa = 1; return; } // en cuanto se pueda, otra vez con ella, sin esperar a las altas
    var r = s.pgr = { pg: Object.assign({}, s.pg), x: {}, p: {} };
    this._pgVivos(s).forEach(function(g) { r.p[g] = _hex(_rand(32)); var x = s.pgx && s.pgx[g]; if (x && x.kid) r.x[g] = { x: x.x, kid: x.kid }; });
  },
  // Lo que lleva el depósito del guardián nx: undefined = sin pregunta; null = no está en este reparto (esperar al siguiente, nunca depositar sin ella)
  _pgPut(nx) {
    var r = this.state.pgr; if (!r) return this.state.pgHer ? null : undefined; // recuperada, o sin saber aún si el nuevo la entiende: lo que ya tienen lleva la pregunta; no se cambia por uno sin ella
    if (!r.p[nx]) return null;
    var pg = r.pg, x = r.x[nx], p = {};
    Object.keys(r.p).forEach(function(g) { if (g !== nx) p[g] = r.p[g]; });
    return { q: pg.q, s: pg.s, i: pg.i, v: _hex(pgV(_unhex(pg.a2), r.p[nx], x ? x.x : '', this.me(), nx)), h: _huella(r.p[nx]), op: x ? x.kid : '', p: p };
  },
  // Tras recuperar: si contestó, la pregunta sigue puesta (si no, hay que crearla otra vez: aquí no está la respuesta)
  _pgHeredar(s, r) { if (r && (r.fmHubo || r.fmQ)) s.fmHubo = 1; var b = r && r.pgA; if (b) { s.pg = { id: _hex(_rand(8)), q: b.q, s: b.s, i: b.i, a2: b.a2 }; s.pgx = {}; s.pgn = {}; Object.keys(s.nodes || {}).forEach(function(g) { s.pgn[g] = 1; }); if (!s.pin) s.pgHer = s.pgPrisa = 1; } }, // (si había pregunta, todos la entendían)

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
    var req = this._fqFind(rid, net).filter(function(q) { return q.pgEsp && !q.pgNo && _nid(q.from) === g; })[0]; if (!req) return;
    var a = await this._pgAbre(p.d, g, { fromPub: req.pk });
    if (a && a.obj.rid === rid) return this._pgDelNuevo(req, a.obj, net ? '' : deviceId);
  },
  _pgAbre(d, from, o) { return e2eOpenControl('preg', from, this.me(), d, Object.assign({ noE1: true }, o)).catch(function(e) { console.warn('[FENIX] Pregunta personal: mensaje de ' + from + ' que no se abre (' + ((e && e.code) || '?') + ')'); return null; }); },

  // ---------- guardián ----------
  // Las llaves del chip de esa cuenta: { kid: hueco }
  _pgHuecos(c, o) { var m = {}; ['_p', '_q'].forEach(function(h) { var e = c[o + h]; if (e && e.kid && e.lim === true) m[e.kid] = o + h; }); return m; },
  // Alta del dueño (fenix_oprf.js ya comprobó su firma): llave NUEVA en el hueco que no está en vigor. → { x, kid } o lanza
  async _pgAltaChip(o, B) {
    var pl = this._opPl(), c = await this._opCont(), rec = this.store.owners[o], viva = rec && rec.pg && rec.pg.op, h = viva && this._pgHuecos(c, o)[viva] === o + '_p' ? o + '_q' : o + '_p', al = this._opAlias(h);
    var borra = async function() { try { await pl.fxOprfBorrar({ alias: al }); } catch (e) {} };
    delete c[h]; await borra();
    try {
      var k = await pl.fxOprfLlave({ alias: al, usos: PG_USOS }); if (!k || k.lim !== true) throw new Error('llave sin límite de usos');
      var e = await pl.fxOprfEvaluar({ alias: al, punto: B }); c[h] = { kid: fxOprfKid(k.pub), lim: true };
      if (!c[o + '_n']) c[o + '_n'] = { n: 0, until: 0 };
      await this._opGuardar(); return { x: e.x, kid: c[h].kid };
    } catch (err) { delete c[h]; await borra(); throw err; }
  },
  // Pingeo del dueño: las llaves que tengo; en persona, intentos a cero y fuera las gastadas (pedirá otra alta)
  async _pgPing(o, enPersona) {
    var c = await this._opCont(); if (!c) return undefined;
    if (enPersona) {
      var m = this._pgHuecos(c, o); for (var k in m) if (await this._opGastada(m[k], c[m[k]], PG_USOS - 1)) await this._opQuitar(m[k], 'ya gastó usos del chip');
      var e = c[o + '_n'], rec = this.store.owners[o]; if (!e && rec && rec.pg) { c[o + '_n'] = { n: 0, until: 0 }; await this._opGuardar(); }
      await this._opReset(o + '_n', 'el dueño, en persona'); await this._opReset(o + '_f', 'el dueño, en persona');
    }
    return Object.keys(this._pgHuecos(c, o)).join(',');
  },
  async _pgBorrar(o) { for (var i = 0; i < 4; i++) await this._opBorrar(o + ['_p', '_q', '_n', '_f'][i]); },
  // La misma petición otra vez (al teléfono nuevo no le llegó lo mío, o lo suyo a mí): lo último que tocaba. true = era de estas
  _pgRepite(q) {
    var self = this; if (!q.pgEsp) return false; if (q.pgNo) return true;
    self._pgq = (self._pgq || Promise.resolve()).then(function() {
      var rec = self.store.owners[q.o]; if (!rec) return null;
      if (q.pgOk || (q.fmOk && !rec.pg)) return self._pgEntrega(q);
      return q.pgCh && q.pgUlt ? self._pgManda(q.from, q.pk, q.rid0, q.pgUlt, q.net ? '' : q.deviceId) : self._pgPide(q, rec);
    }).catch(function(e) { console.warn('[FENIX] Pregunta personal: no salió (' + (e && e.message) + ')'); });
    return true;
  },
  async _pgEntrega(req) { // si no salió, o no le llegó, se repite cuando lo pida (como mucho cada PG_OTRA_MS). Con firma guardada, antes la firma
    if (req.pgNo || Date.now() - (req.pgT || 0) < PG_OTRA_MS) return;
    try { if (await this._fmPide(req, this.store.owners[req.o])) return; } catch (e) { console.warn('[FENIX] Firma: no salió la petición (' + (e && e.message) + ')'); return; }
    var bien = (await this._fqEntrega(req)) === true; req.answered = true; if (bien) req.pgT = Date.now();
  },
  // Código ya escrito: ¿falta su respuesta? Entonces se la pide y NO se entrega (true; 'firma' si lo que falta es la firma). Lanza si no salió
  async _pgPide(req, rec) {
    if (!rec.pg || req.pgOk || (req.direct && !req.net)) return this._fmPide(req, rec);
    var g = rec.pg;
    req.pgEsp = true; req.pgN = req.pgN || _hex(_rand(8));
    await this._pgManda(req.from, req.pk, req.rid0, { k: 'p', o: req.o, q: g.q, s: g.s, i: g.i, h: g.h, op: g.op ? 1 : 0, u: req.pgN }, req.net ? '' : req.deviceId);
    console.log('[FENIX] Código correcto: espero la respuesta a la pregunta personal de ' + req.o);
    return true;
  },
  // El guardián se arrepiente con el código ya escrito: esa petición ya no saca nada, aunque contesten bien
  rechazaPregunta(rid) {
    var q = this.requests.get(rid); if (!q || !q.pgEsp) return;
    q.pgNo = true; q.pgCh = null; q.answered = true;
    console.log('[FENIX] Petición de recuperación rechazada por el usuario, con la pregunta sin contestar');
  },
  _pgDelNuevo(req, m, dev) { // de uno en uno: dos intentos a la vez no se saltan la cuenta
    var self = this, run = function() { return self._pgDelNuevo1(req, m, dev); };
    return (self._pgq = (self._pgq || Promise.resolve()).then(run, run));
  },
  async _pgDelNuevo1(req, m, dev) {
    var self = this, o = req.o, rec = self.store.owners[o], g = rec && rec.pg, key = o + '_n';
    if (m.k === 'g') return self._fmDelNuevo(req, m, dev);
    if (!g || req.pgNo) return;
    if (req.pgOk) return self._pgEntrega(req); // ya contestó bien: solo faltaba que saliera el trozo
    var di = function(x) { return self._pgManda(req.from, req.pk, req.rid0, x, dev).catch(function(e) { console.warn('[FENIX] Pregunta personal: no salió (' + (e && e.message) + ')'); }); };
    var c = await self._opCont(); if (!c) return di({ k: 'n', err: 'no' });
    if (m.k === 'a') {
      var l = req.pgCh; req.pgCh = null; if (!l) return; // un reto, una prueba
      var K = pgClave(l, m.Y, l.sid);
      if (!K || !_igual(m.c, pgConf(K))) {
        console.warn('[FENIX] Pregunta personal: respuesta equivocada para ' + o);
        var f0 = await self._pgReabre(c[key]); if (f0) return di({ k: 'n', err: 'bloq', falta: f0 });
        return di({ k: 'n', err: 'mal', until: (c[key] && c[key].until) || 0 });
      }
      req.pgOk = true; req.pgC = pgConfG(K);
      await self._opReset(key, 'contestó su pregunta'); // (la llave del chip se queda: si esto se corta, tiene que poder contestar otra vez)
      return self._pgEntrega(req);
    }
    if (m.k !== 'r') return;
    if (g.op && !fxOprfPuntoOk(m.B)) return di({ k: 'n', err: 'no' });
    // dañado o borrado con llave en el chip = bloqueado (P-24); sin chip, el contador empieza aquí
    if (!c[key]) { if (g.op) return di({ k: 'n', err: 'bloq' }); c[key] = { n: 0, until: 0 }; }
    var now = Date.now(), falta = await self._pgReabre(c[key]); if (falta) { await self._opGuardar(); return di({ k: 'n', err: 'bloq', falta: falta }); }
    if (pgReloj(c[key], now)) await self._opGuardar(); var puede = fxOprfPuede(c[key], now);
    if (puede.espera) return di({ k: 'n', err: 'espera', until: now + puede.espera });
    var x = '', hueco = g.op && self._pgHuecos(c, o)[g.op]; if (g.op && !hueco) return di({ k: 'n', err: 'no' });
    fxOprfCuenta(c[key], now); await self._pgReabre(c[key]); // cuenta YA, y se guarda antes de contestar
    if ((await self._opGuardar()) === false) return di({ k: 'n', err: 'no' }); // sin poder guardar la cuenta, no se contesta
    if (g.op) {
      try { x = (await self._opPl().fxOprfEvaluar({ alias: self._opAlias(hueco), punto: m.B })).x; } catch (e) {
        console.warn('[FENIX] Pregunta personal: el Keystore no evaluó (' + (e && e.message) + ')');
        if (fxOprfFalloLlave(e)) await self._opQuitar(hueco, 'el chip ya no la evalúa');
        return di({ k: 'n', err: 'no' });
      }
    }
    var ch = _hex(_rand(16)), sid = pgSid(ch, req.rid0, req.pk, self.me(), o);
    req.pgCh = Object.assign(pgLado(_unhex(g.v), sid), { sid: sid });
    req.pgUlt = { k: 'c', ch: ch, x: x || undefined, Y: req.pgCh.Y };
    console.log('[FENIX] Pregunta personal: intento ' + c[key].n + ' de ' + FX_OPRF_MAX + ' para ' + o + ' (el siguiente espera ' + Math.round(fxPinEspera(c[key].n) / 60000) + ' min)');
    return di(req.pgUlt);
  },

  // ---------- teléfono nuevo ----------
  // Pimientas que da un guardián EN PERSONA
  _pgPimientas(r, o, p) {
    if (!p || typeof p !== 'object') return;
    var m = (r.pgPim = r.pgPim || {});
    Object.keys(p).slice(0, 40).forEach(function(g) { if (_isNx(g) && H64.test(String(p[g])) && Object.keys(m).length < 400) m[o + '|' + g + '|' + _huella(p[g])] = p[g]; });
    this._pgMira(r); if (r.fmQ) this._fmMira(r);
  },
  // st = lo de cada guardián: { o, q, s, i, h, op, pk, dev, idOk, u } y, en marcha: a (la respuesta), cg, fase 'r' | 'a', K, res; ok; hasta (espera)
  async _pgDelGuardian(r, g, b, dev) {
    var m = b.obj, qs = (r.pgQ = r.pgQ || {}), st = qs[g];
    if (m.k === 'f' || (m.k === 'n' && m.err === 'firma')) return this._fmDelGuardian(r, g, b, dev);
    var fm = st && st.ok && r.fmQ && r.fmQ[g], otra = !!fm && !fm.ok && st.u !== String(m.u || ''); // reinició su app esperando mi firma: hay que contestarle otra vez
    if (m.k === 'p') {
      if (!_pgOk(m) || !_isNx(_nid(m.o)) || (st && st.ok && !otra)) return;
      // La clave de quien pregunta: su NEXO ID sale de ella. (Un guardián con ID de los de antes no lo puede probar: vale igual)
      var idOk = await nexoIdMatchesPk(g, b.s); st = qs[g];
      if (st && st.idOk && !idOk) return;
      var pims = r.pgPim || {}, conPim = function(o, h) { return !!pims[_nid(o) + '|' + g + '|' + h]; };
      if (st && !idOk && st.pk !== b.s && conPim(st.o, st.h) && !conPim(m.o, m.h)) return; // otro que habla en su nombre
      if (st && st.fase && st.u === m.u && !st.tarde) return; // la misma, y en marcha
      var a = st && st.a && st.s === m.s && st.pk === b.s && st.tarde && st.fase === 'r' ? st.a : null; // no le llegó lo mío: se manda otra vez, sin volver a preguntar
      if (st) this._pgFin(st, { err: 'no', cambia: 1 });
      st = qs[g] = { o: _nid(m.o), q: m.q, s: m.s, i: Number(m.i), h: m.h, op: !!m.op, pk: b.s, dev: dev, idOk: idOk, u: String(m.u || '') };
      if (a) { // (nadie espera esta respuesta: se dice aquí, como en _pgSale)
        var self = this; this._pgIntento(r, g, a).then(function(x) {
          if (self.recovery !== r || r.done || x.cambia || x.err === 'tarda') return; // tarda: ya se dijo, y sigue sola
          if (x.k !== 'ok') self._pgEvento(r, x); self._pgMira(r);
        });
        return;
      }
      return this._pgMira(r);
    }
    if (!st || b.s !== st.pk || !st.fase) return;
    if (m.k === 'n') {
      var err = m.err === 'mal' && st.fase === 'a' ? 'mal' : /^(espera|bloq)$/.test(m.err || '') ? m.err : 'no', until = Math.min(Number(m.until) || 0, Date.now() + 400 * 24 * 3600000);
      // Cerrado: lo que falta según su teléfono (su fecha puede ir mal), entre 1 h (nadie nos hace repetir sin parar) y 7 días; sin plazo, solo en persona
      if (err === 'bloq') until = m.falta > 0 ? Date.now() + Math.max(3600000, Math.min(Number(m.falta), FX_REABRE_MS)) : 0;
      st.hasta = err === 'bloq' && !(until > 0) ? Infinity : until;
      return this._pgSale(r, g, { err: err, until: until });
    }
    if (m.k !== 'c' || !H32.test(m.ch || '')) return;
    // el mismo reto otra vez = no le llegó mi prueba: la MISMA. Otro reto con la prueba ya mandada, no: cada prueba nueva deja probar una respuesta
    if (st.fase === 'a') return m.ch === st.ch && m.Y === st.Y ? this._pgManda(g, st.pk, r.rid, st.ult, st.dev).catch(function() {}) : undefined;
    var x = st.cg ? fxOprfDescegar(m.x, st.cg.r) : '', pim = (r.pgPim || {})[st.o + '|' + g + '|' + st.h];
    if (x === null || !pim) return this._pgSale(r, g, { err: 'no' });
    st.w = fmW(_unhex(st.a.a2), pim, x, st.o, g); // para abrir la firma, si la hay
    var v = pgV(_unhex(st.a.a2), pim, x, st.o, g), sid = pgSid(m.ch, r.rid, r.pk, g, st.o), l = pgLado(v, sid), K = pgClave(l, m.Y, sid);
    if (!K) return this._pgSale(r, g, { err: 'no' });
    st.fase = 'a'; st.K = K; st.ch = m.ch; st.Y = m.Y; st.ult = { k: 'a', Y: l.Y, c: pgConf(K) }; (r.pgC = r.pgC || {})[g] = (r.pgC[g] || 0) + 1; if (r.pgC[g] === 1) (r.pgC0 = r.pgC0 || {})[g] = Date.now();
    await this._pgManda(g, st.pk, r.rid, st.ult, st.dev).catch(function() {}); // (si no sale: se le vuelve a pedir, _pgTarda)
  },
  _pgFin(st, x) { clearTimeout(st.t); var f = st.res; st.res = null; st.fase = ''; st.tarde = false; if (f) f(x); },
  // Contestó (bien, mal o «espera»), aunque ya nadie lo esperara
  _pgSale(r, g, x) {
    var st = r.pgQ[g], solo = !st.res;
    if (x.k === 'ok') { st.ok = true; r.pgA = st.a; }
    this._pgFin(st, x);
    if (solo) { if (x.k !== 'ok') this._pgEvento(r, x); this._pgMira(r); }
  },
  // Los que se pueden contestar (con su pimienta); libres: los que no están en marcha ni en espera
  _pgPendientes(r, libres) {
    var qs = r.pgQ || {}, pim = r.pgPim || {}, now = Date.now();
    Object.keys(r.pgC || {}).forEach(function(g) { if (r.pgC[g] >= FX_OPRF_MAX && now - ((r.pgC0 || {})[g] || now) >= FX_REABRE_MS) r.pgC[g] = 0; }); // lo mismo aquí: diez pruebas a cada uno cada 7 días
    return Object.keys(qs).filter(function(g) { var q = qs[g]; return !q.ok && ((r.pgC || {})[g] || 0) < FX_OPRF_MAX && !!pim[q.o + '|' + g + '|' + q.h] && !(libres && (q.fase || q.hasta > now)); }).sort(function(a, b) { return (qs[b].idOk ? 1 : 0) - (qs[a].idOk ? 1 : 0); });
  },
  _pgEvento(r, x) {
    var u = x.until || 0, e = x.err;
    this._recoveryEvent(e === 'mal' ? 'pregunta_mal' : e === 'espera' ? 'pregunta_espera' : e === 'bloq' ? 'pregunta_bloq' : e === 'tarda' ? 'pregunta_tarda' : 'pregunta_no', { until: u, otra: this._pgPendientes(r, true).length > 0 });
  },
  // ¿Hay a quién contestar? Con la respuesta ya dada y buena, sola; si no, se le pide a la persona. Y a su hora, los que están en espera
  _pgMira(r) {
    var self = this; if (!r || r.done || r.pgYa || self.recovery !== r) return;
    var qs = r.pgQ || {}, ps = self._pgPendientes(r, true), a = r.pgA, sig = Infinity;
    self._pgPendientes(r).forEach(function(g) { var h = qs[g].hasta; if (h > Date.now()) sig = Math.min(sig, h); });
    clearTimeout(r.pgT); if (sig < Infinity) r.pgT = setTimeout(function() { self._pgMira(r); }, Math.min(sig - Date.now() + 1000, 0x7fffffff));
    if (!ps.length) return;
    // (sola, como mucho PG_SOLA_G veces con cada uno y PG_SOLA en total: quien finja ser guardián no se queda probando sin nadie delante)
    var c = r.pgC || {}, tot = Object.keys(c).reduce(function(n, g) { return n + c[g]; }, 0);
    if (a && tot < PG_SOLA && ps.some(function(g) { return qs[g].s === a.s && (c[g] || 0) < PG_SOLA_G; })) { self._pgContesta(r, a, true).catch(function() {}); return; }
    self._recoveryEvent('need_pregunta', { q: qs[ps[0]].q });
  },
  // La respuesta escrita en el teléfono nuevo → 'ok' | 'mal' | 'espera' | 'bloq' | 'tarda' (sigue sola cuando conteste) | 'no' (y el evento con la hora)
  async recoveryPregunta(texto) {
    var r = this.recovery; if (!r || r.done || r.pgYa) return 'no';
    var ps = this._pgPendientes(r, true); if (!ps.length) return this._pgPendientes(r).length ? 'espera' : 'no';
    var q = r.pgQ[ps[0]], a2 = null; r.pgYa = true;
    try { a2 = await pgA2(texto, q.s, q.i); } finally { r.pgYa = false; }
    if (!a2 || this.recovery !== r) return 'no';
    return this._pgContesta(r, { q: q.q, s: q.s, i: q.i, a2: _hex(a2) });
  },
  // De uno en uno: si la respuesta es mala, solo gasta un intento de UN guardián
  async _pgContesta(r, a, sola) {
    var self = this, qs = r.pgQ, fin = null, visto = {}, g;
    if (r.pgYa) return 'no'; r.pgYa = true;
    try {
      var cabe = function(x) { var c = r.pgC || {}; return !sola || ((c[x] || 0) < PG_SOLA_G && Object.keys(c).reduce(function(n, k) { return n + c[k]; }, 0) < PG_SOLA); };
      while ((g = self._pgPendientes(r, true).filter(function(x) { return qs[x].s === a.s && !visto[x] && cabe(x); })[0])) {
        visto[g] = 1;
        var m = await self._pgIntento(r, g, a);
        if (self.recovery !== r || r.done) return fin ? fin.err || 'ok' : 'no';
        if (!fin || m.k === 'ok' || (m.err === 'mal' && fin.k !== 'ok')) fin = m;
        if (m.err === 'mal' || (m.err === 'tarda' && r.pgA !== a)) break;
      }
    } finally { r.pgYa = false; }
    if (!fin) return 'no';
    if (fin.k === 'ok') self._recoveryEvent('progress'); else self._pgEvento(r, fin);
    if (fin.k === 'ok' || fin.err === 'espera') self._pgMira(r); else if (fin.until) self._pgLuego(r, fin.until);
    return fin.k === 'ok' ? 'ok' : fin.err;
  },
  _pgLuego(r, until) { var self = this; clearTimeout(r.pgT); r.pgT = setTimeout(function() { self._pgMira(r); }, Math.max(0, Math.min(until - Date.now() + 1000, 0x7fffffff))); },
  _pgIntento(r, g, a) {
    var self = this, st = r.pgQ[g]; st.a = a; st.fase = 'r'; st.tarde = false; st.cg = st.op ? fxOprfCegar(_unhex(a.a2), st.o + '|pg') : null;
    return new Promise(function(res) {
      st.res = res; self._pgTarda(r, g, st);
      self._pgManda(g, st.pk, r.rid, { k: 'r', B: st.cg ? st.cg.B : undefined }, st.dev).catch(function() {});
    });
  },
  // Sin respuesta a tiempo (su teléfono duerme, o se perdió algo): lo suyo sigue valiendo cuando llegue y, mientras, se le repite la petición: él manda
  // otra vez lo último que tocaba (_pgRepite), o empieza de nuevo si reinició su app
  _pgTarda(r, g, st) {
    var self = this; clearTimeout(st.t);
    st.t = setTimeout(function() {
      if (self.recovery !== r || r.done || r.pgQ[g] !== st || !st.fase) return;
      st.tarde = true; if (r.fq) { delete r.fq[g + ':n']; delete r.fq[g]; } if (r.askedNet[g] > 0) r.askedNet[g] = 0;
      var f = st.res; st.res = null; if (f) f({ err: 'tarda' });
      self._pgTarda(r, g, st);
    }, PG_RESP_MS);
  },
  // Llegó el trozo de ese guardián, sellado con la clave con que preguntó y con su confirmación (tiene la misma clave K): la respuesta era buena
  _pgLlego(r, g, sk, conf) { g = _nid(g); var st = r.pgQ && r.pgQ[g]; if (st && st.fase === 'a' && !st.ok && sk === st.pk && st.K && _igual(conf, pgConfG(st.K))) this._pgSale(r, g, { k: 'ok' }); },
};
