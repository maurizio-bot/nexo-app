/**
 * fenix_oprf.js — PIN de Fénix con 1 guardián a través de un OPRF (seguridad 07-12, APROBADO por el dueño; docs/FENIX.md «PIN con el
 * guardián»). Se mezcla en Fenix.prototype (como fenix_rec.js).
 *
 * El problema: con 1 contacto, el guardián tiene K_bt, K_sh, la sal y la copia cifrada; las esperas por PIN equivocado viven solo en
 * el teléfono que recupera, así que el guardián (o quien le saque una confirmación) prueba PINs fuera de línea en una GPU.
 * Ahora el factor PIN necesita una llave k que NO sale del Keystore del guardián (EC P-256, PURPOSE_AGREE_KEY, StrongBox si hay):
 *   a2 = Argon2id(PIN, sal)                         (lo de siempre: fenix_regla.fxPinKey; el dueño lo tiene guardado como pz.kp)
 *   P  = hash_to_curve(etiqueta | dueño | a2)        (RFC 9380, P256_XMD:SHA-256_SSWU_RO_)
 *   B  = r·P (r al azar)  →  guardián: ECDH(k, B) = x(k·B)  (Android solo da la x)
 *   x(k·P) = x(r⁻¹·(k·B)): con cualquiera de los dos puntos de esa x sale la MISMA x (x(−Q) = x(Q)), así que no hay ambigüedad.
 *   K_pin = HKDF-SHA256(a2 ‖ x(k·P))
 * El guardián no ve el PIN (B está cegado) ni puede probar PINs sin pasar por su Keystore, y CUENTA los intentos por cuenta
 * (persistente, en su almacén cifrado en reposo): espera 15 min, 30, 1 h… y bloqueo tras FX_OPRF_MAX hasta que el dueño de la cuenta
 * vuelva a estar con él EN PERSONA (pingeo firmado por Bluetooth directo). Un intento cuenta como fallido salvo que el teléfono nuevo
 * devuelva la prueba de éxito: HMAC(vk, reto), vk = HKDF(K, 'vk') (el guardián recibe vk del dueño; vk no da K).
 * Por qué P sale de a2 y no del PIN: así la migración (re-cifrar con el esquema nuevo) se hace sola la próxima vez que el dueño esté
 * con su guardián, sin volver a pedirle el PIN (solo tiene a2); a2 es función del PIN, la sal y nada más.
 *
 * Paquetes (directos, sin 'to'): 'fe' = evalúa B (dueño: firmado y sin contar; teléfono nuevo: solo tras confirmar en pantalla, por
 * Bluetooth directo, y cuenta); 'fr' = respuesta { x, kid, ch } o { err: 'espera'|'bloq'|'no' }; 'fk' = prueba de éxito.
 * kx: fo = 1 entiende estos paquetes y el 'fd' con `hasta`; fo = 2 además tiene la llave en el Keystore (Android 12+).
 * P-24: el tope de verdad lo cuenta el chip: la llave se crea con FX_OPRF_USOS usos (setMaxUsageCount); reponer el archivo del contador
 * no da más evaluaciones. Una llave que sale sin límite no se acepta (ni en el alta ni al evaluar: 'no', se borra y el dueño sigue por la
 * otra vía). Contador dañado o perdido = bloqueado (no «de cero»). Tras una prueba de éxito válida la llave se borra y el dueño la da de
 * alta otra vez con usos completos (kid nuevo → el pingeo lo pide).
 * Límites (dichos): un guardián con root o la app instrumentada puede gastar los usos de la llave sin pasar por el contador del archivo,
 * pero no más de FX_OPRF_USOS; sin Android 12 (PURPOSE_AGREE_KEY y setMaxUsageCount, API 31) no hay OPRF y se sigue con Argon2id solo.
 */
import { p256, p256_hasher } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fxPinEspera, fxPinFalta, fxDirect } from './fenix_regla.js';
import { fxLeerJson, fxGuardarJson } from './fenix_archivo.js';
import { _nid, _isNx, _rand, _hex, _unhex, _plugin } from './fenix_util.js';

function _macDe(d) { return String(d || '').replace(/[^0-9a-z]/gi, '').toLowerCase(); }
export var FX_OPRF_MAX = 10;             // intentos contados seguidos (sin prueba de éxito) antes de bloquear
// P-24: usos de la llave en el chip (setMaxUsageCount, KeyMint API 31+). El contador del archivo lo puede reponer quien escribe los
// archivos (root, copia repuesta); el del chip no. +1 porque el alta del dueño es UNA evaluación con la MISMA llave (de ella sale su x):
// al teléfono nuevo le quedan exactamente FX_OPRF_MAX, repongan lo que repongan.
export var FX_OPRF_USOS = FX_OPRF_MAX + 1;
var DST = 'NEXO-FX-OPRF-V01-P256_XMD:SHA-256_SSWU_RO_';
var FILE = 'nexo_fenix_oprf.json';       // guardián: dueño → { n, until, seen, kid } (cifrado en reposo por saveToFile)
var WAIT_MS = 30000, ENROLL_RETRY = 60000, SIN_LIM_MS = 7 * 24 * 3600 * 1000;
var Fn = p256.Point.Fn;
// 14-12 (CAMBIOS de la revisora): ¿la evaluación falló POR LA LLAVE (ya no está, KeyMint la invalidó o agotó sus usos, o no tiene límite)? Solo entonces se quita: un error pasajero del Keystore no debe tirar la vía PIN + guardián
// justo cuando el dueño está recuperando
var LLAVE_MALA = /sin llave|invalidat|not found|no encontr|KEY_NOT_FOUND|INVALID_KEY_BLOB|sin l[ií]mite|agotad|usage|exhaust/i;
// Primero el código tipado del Kotlin (call.reject(msg, "LLAVE"), FenixOprfNivel.esFalloLlave); el texto queda solo de respaldo
// 14-12 (revisora, menor a): si el Kotlin dio un código, manda SOLO el código (un texto pasajero que diga «not found» no quita la llave)
export function fxOprfFalloLlave(err) { if (err && err.code) return err.code === 'LLAVE'; return LLAVE_MALA.test(String((err && err.message) || err || '')); }

function _te(s) { return new TextEncoder().encode(s); }
function _cat(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
function _rnd(n) { return globalThis.crypto.getRandomValues(new Uint8Array(n)); } // (también fuera de la app: pruebas)
function _big(u8) { return BigInt('0x' + (_hex(u8) || '0')); }

// ---------- funciones puras (las prueba tests/sim/fenixoprf.js sin radio) ----------
export function fxOprfPunto(a2, owner) { return p256_hasher.hashToCurve(_cat(_te('NEXO-FX-OPRF|v1|' + _nid(owner) + '|'), a2), { DST: DST }); }
// → { r (escalar), B (hex sin comprimir, 65 bytes) }
export function fxOprfCegar(a2, owner, rnd) {
  var r = 0n;
  while (r === 0n) r = _big(rnd || _rnd(48)) % Fn.ORDER; // 48 bytes: sesgo despreciable
  return { r: r, B: fxOprfPunto(a2, owner).multiply(r).toHex(false) };
}
// x(k·B) (hex de 32 bytes) → x(k·P) en hex, o null si no es una x de la curva
export function fxOprfDescegar(xHex, r) {
  try {
    if (!/^[0-9a-f]{64}$/.test(xHex || '')) return null;
    var Q = p256.Point.fromHex('02' + xHex); // cualquiera de los dos puntos: la x del resultado es la misma
    return Q.multiply(Fn.inv(r)).toHex(true).slice(2);
  } catch (e) { return null; }
}
// ¿B es un punto válido (y no el neutro)? (lo comprueba el guardián antes de dárselo al Keystore)
export function fxOprfPuntoOk(hex) { try { return /^04[0-9a-f]{128}$/.test(hex || '') && !p256.Point.fromHex(hex).is0(); } catch (e) { return false; } }
export function fxOprfKpin(a2, xHex) { return hkdf(sha256, _cat(a2, _unhex(xHex)), _te('NEXO-FX-OPRF|v1'), _te('kpin'), 32); }
export function fxOprfVk(K) { return hkdf(sha256, K, _te('NEXO-FX-OPRF|v1'), _te('vk'), 32); }
function _ctEq(a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; } // tiempo constante
export function fxOprfPrueba(vkHex, ch) { return _hex(hmac(sha256, _unhex(vkHex), _te('NEXO-FX-OPRF-OK|' + ch))); }
export function fxOprfHuella(Bhex) { return _hex(sha256(_unhex(Bhex))).slice(0, 32); }
export function fxOprfKid(pubHex) { return _hex(sha256(_unhex(pubHex))).slice(0, 16); }
// La evaluación que hace el Keystore (para pruebas y para el simulador): x(k·B)
export function fxOprfEvalRef(kHex, Bhex) { return p256.Point.fromHex(Bhex).multiply(_big(_unhex(kHex)) % Fn.ORDER).toHex(true).slice(2); }
// ¿Se puede intentar? c = { n, until, seen }: { ok } | { bloq } | { espera: ms }
export function fxOprfPuede(c, now) {
  if (c && (Number(c.n) || 0) >= FX_OPRF_MAX) return { bloq: true };
  var f = fxPinFalta(c, now);
  return f > 0 ? { espera: f } : { ok: true };
}
// Cuenta un intento ANTES de contestar (sin prueba de éxito = fallido)
export function fxOprfCuenta(c, now) {
  c = c || { n: 0 };
  var t = Math.max(now, Number(c.seen) || 0);
  c.n = (Number(c.n) || 0) + 1; delete c.z; c.seen = t; c.until = t + fxPinEspera(c.n);
  return c;
}

export var fenixOprfMixin = {
  // ---------- nativo ----------
  _opPl() { var pl = _plugin(); return (pl && typeof pl.fxOprfEvaluar === 'function') ? pl : null; },
  // ¿Este teléfono puede ser guardián con OPRF? (Kotlin con FenixOprf.kt y Android 12+). Se mira una vez al arrancar
  async _opProbar() {
    var pl = this._opPl();
    if (!pl || typeof pl.fxOprfInfo !== 'function') { this.opNivel = 1; return; }
    try { var r = await pl.fxOprfInfo({}); this.opNivel = r && r.disponible ? 2 : 1; } catch (e) { this.opNivel = 1; }
  },
  _opAlias(o) { return 'nexo_fx_oprf_' + _nid(o); },
  // Para el kx (ble_keys.js)
  oprfNivel() { return this.opNivel || 1; },
  notaOprf(nx, lvl) { nx = _nid(nx); if (_isNx(nx)) this.opPeers.set(nx, Number(lvl) || 1); },

  // ---------- guardián: contador de intentos (por dueño) ----------
  async _opCont() {
    if (this._opc) return this._opc;
    var x = await fxLeerJson(FILE);
    if (x.st === 'fallo') return null; // sin poder leerlo NO se evalúa (no se pierde la cuenta de intentos); se reintenta la próxima vez
    // P-24: dañado y sin copia NO empieza de cero (quien lo rompa recuperaría los intentos): sin la entrada de una cuenta, esa cuenta
    // queda bloqueada hasta que su dueño venga en persona y vuelva a darla de alta (_onOprfEval)
    if (x.st === 'roto') console.warn('[FENIX] PIN con el guardián: el contador estaba dañado y sin copia; las cuentas quedan bloqueadas hasta ver a su dueño');
    this._opc = (x.v && typeof x.v === 'object') ? x.v : {};
    return this._opc;
  },
  _opGuardar() { var c = this._opc || {}; return fxGuardarJson(FILE, c, JSON.stringify(c)); },
  async _opReset(o, why) {
    var c = await this._opCont(); if (!c || !c[o] || !(c[o].n > 0 || c[o].until > 0)) return;
    c[o].n = 0; c[o].until = 0;
    await this._opGuardar();
    console.log('[FENIX] PIN con el guardián: intentos de ' + o + ' a cero (' + why + ')');
  },
  // Pingeo firmado del dueño → oq: la llave del PIN que tengo para su cuenta ('' = no hay: el dueño la da de alta otra vez) y, EN PERSONA,
  // sus intentos a cero. 14-12 (CAMBIOS de la revisora): (1) una llave sin lim:true (alta de antes de P-24) no se anuncia: se quita aquí,
  // con el dueño presente para darla de alta con límite (si no, la vía PIN + guardián solo fallaba al recuperar, ya sin su teléfono);
  // (2) en persona con usos ya gastados (n > 0) la llave ROTA: el reset del archivo no devuelve los usos del chip y el teléfono nuevo se
  // la encontraría agotada
  async _opPing(from, enPersona) {
    var c = await this._opCont();
    // 14-12 (revisora, menor b): contador ilegible → no se sabe (undefined: el dueño no recibe oq y no baja a solo Argon2id por esto)
    if (!c) return undefined;
    var e = c[from];
    if (e && e.kid && e.lim !== true) await this._opQuitar(from, 'no tiene límite de usos (alta de antes)');
    else if (enPersona && e && e.kid && (await this._opGastada(from, e))) await this._opQuitar(from, 'ya gastó usos del chip y el reset en persona no los devuelve');
    if (enPersona) await this._opReset(from, 'el dueño, en persona');
    e = c[from];
    return (e && e.lim === true && e.kid) || '';
  },
  // 14-12 (revisora, menor c): ¿gastó usos del CHIP? Tras el alta le quedan FX_OPRF_MAX (el alta del dueño gasta 1); menos = gastada.
  // Lo que dice KeyMint, no el contador del archivo (n vuelve a 0 con cada reset). Sin poder leerlo, como antes: n > 0.
  async _opGastada(from, e, llena) {
    var pl = this._opPl();
    try {
      var r = pl && typeof pl.fxOprfLlave === 'function' ? await pl.fxOprfLlave({ alias: this._opAlias(from), usos: FX_OPRF_USOS, soloLeer: true }) : null;
      if (r && r.existe === false) return true;
      if (r && typeof r.quedan === 'number') return r.quedan < (llena || FX_OPRF_MAX);
    } catch (err) { /* sin leerlo: el contador del archivo */ }
    return (Number(e.n) || 0) > 0;
  },
  // Quita la llave de esa cuenta y su kid (el contador se queda): el próximo pingeo dice oq = '' y el dueño la da de alta otra vez
  async _opQuitar(o, why) {
    var pl = this._opPl(), c = await this._opCont();
    if (pl && typeof pl.fxOprfBorrar === 'function') { try { await pl.fxOprfBorrar({ alias: this._opAlias(o) }); } catch (e) {} }
    if (c && c[o]) { delete c[o].kid; c[o].lim = false; await this._opGuardar(); }
    console.warn('[FENIX] PIN con el guardián: quito la llave de ' + o + ' (' + why + '); el dueño la da de alta otra vez');
  },
  async _opBorrar(o) {
    var pl = this._opPl(), c = await this._opCont();
    if (pl && typeof pl.fxOprfBorrar === 'function') { try { await pl.fxOprfBorrar({ alias: this._opAlias(o) }); } catch (e) {} }
    if (c && c[o]) { delete c[o]; await this._opGuardar(); }
  },

  // 'fe': evaluar B con la llave de esa cuenta
  async _onOprfEval(p, from, deviceId, info) {
    var self = this, pl = self._opPl(), B = String(p.B || '');
    var no = function(err, extra) { self._ctl(deviceId, Object.assign({ type: 'fr', rid: p.rid, n: p.n, err: err }, extra || {})); };
    if (!pl || self.oprfNivel() < 2 || !fxOprfPuntoOk(B)) return no('no');
    var c = await self._opCont();
    if (!c) return no('no');
    if (p.en) {
      // El DUEÑO (firmado con su identidad): crea la llave de su cuenta si no existe y evalúa sin contar
      // (B va dentro de lo firmado: n = azar.huella(B))
      if (!(await self._ctlOk(p, from)) || _nid(p.o) !== from || String(p.n || '').split('.')[1] !== fxOprfHuella(B)) return no('no');
      // un KeyMint que no aplica el límite en una llave recién creada no lo hará en la siguiente: no se crea otra cada minuto
      if (String(p.n).split('.')[2] === 'pg') { // SEG-M2: la pregunta personal, con sus llaves (la marca va en n, que va firmada)
        return self._pgAltaChip(from, B).then(function(z) { return self._ctl(deviceId, { type: 'fr', n: p.n, x: z.x, kid: z.kid }); }, function(e) { console.warn('[FENIX] Pregunta personal: sin alta en el chip (' + (e && e.message) + ')'); return no('no'); });
      }
      if (c[from] && c[from].sinLim && Date.now() - c[from].sinLim < SIN_LIM_MS) return no('no');
      try {
        var k = await pl.fxOprfLlave({ alias: self._opAlias(from), usos: FX_OPRF_USOS });
        if (!k || k.lim !== true) {
          // P-24: sin el límite en el chip el contador del archivo no frena a quien lo repone: no se acepta esta alta (se borra la llave
          // y queda anotado sin OPRF; el dueño sigue con Argon2id y la otra vía)
          console.warn('[FENIX] PIN con el guardián: la llave de ' + from + ' salió sin límite de usos; no la acepto');
          try { await pl.fxOprfBorrar({ alias: self._opAlias(from) }); } catch (eB) {}
          c[from] = { n: 0, until: 0, lim: false };
          if (k && k.nueva === true) c[from].sinLim = Date.now();
          await self._opGuardar();
          return no('no');
        }
        var e;
        try { e = await pl.fxOprfEvaluar({ alias: self._opAlias(from), punto: B }); }
        catch (eE) { try { await pl.fxOprfBorrar({ alias: self._opAlias(from) }); } catch (eB2) {} throw eE; } // gastada o inválida: la próxima alta crea otra
        var kid = fxOprfKid(k.pub);
        c[from] = Object.assign(c[from] || { n: 0, until: 0 }, { kid: kid, lim: true });
        await self._opGuardar();
        console.log('[FENIX] PIN con el guardián: llave de ' + from + ' en el Keystore (' + (k.sb ? 'StrongBox' : 'TEE') + ')');
        return self._ctl(deviceId, { type: 'fr', n: p.n, x: e.x, kid: kid });
      } catch (err) { console.warn('[FENIX] PIN con el guardián: el Keystore no evaluó (' + (err && err.message) + ')'); return no('no'); }
    }
    // El TELÉFONO NUEVO: solo tras confirmar en pantalla esa cuenta, por Bluetooth directo, y contando el intento
    var rid = String(p.rid || ''), req = self.requests.get(rid), o = _nid(p.o), rec = self.store.owners[o];
    // (14-12: y desde el MISMO enlace por el que llegó la petición: otro teléfono cerca con el rid no gasta los intentos de esa cuenta)
    if (!req || !req.answered || req.o !== o || req.net || !req.direct || !fxDirect(deviceId, info) || deviceId !== req.deviceId || !rec || !rec.op) return no('no');
    // P-24: sin entrada de esa cuenta (contador dañado o borrado) = bloqueado sin evaluar; entrada de una llave sin límite (alta de antes
    // de P-24 o rechazada) = 'no', se borra la llave y el kid (el pingeo pide al dueño otra alta)
    if (!c[o]) { console.warn('[FENIX] PIN con el guardián: ' + o + ' sin contador (dañado o borrado); bloqueado hasta ver al dueño en persona'); return no('bloq'); }
    if (c[o].lim !== true) {
      console.warn('[FENIX] PIN con el guardián: la llave de ' + o + ' no tiene límite de usos; no evalúo');
      try { await pl.fxOprfBorrar({ alias: self._opAlias(o) }); } catch (eB) {}
      if (c[o].kid) { delete c[o].kid; await self._opGuardar(); }
      return no('no');
    }
    var now = Date.now(), puede = fxOprfPuede(c[o], now);
    if (puede.bloq) { console.warn('[FENIX] PIN con el guardián: ' + o + ' bloqueado (' + FX_OPRF_MAX + ' intentos fallidos); hace falta que el dueño venga en persona'); return no('bloq'); }
    if (puede.espera) return no('espera', { until: now + puede.espera });
    c[o] = fxOprfCuenta(c[o], now); // cuenta YA (y se guarda antes de contestar): sin prueba de éxito, queda como fallido
    if ((await self._opGuardar()) === false) return no('no'); // sin poder guardar la cuenta, no se evalúa
    try {
      var r = await pl.fxOprfEvaluar({ alias: self._opAlias(o), punto: B });
      req.ch = _hex(_rand(16));
      console.log('[FENIX] PIN con el guardián: intento ' + c[o].n + ' para ' + o + ' (sin prueba de éxito, el siguiente espera ' + Math.round(fxPinEspera(c[o].n) / 60000) + ' min)');
      return self._ctl(deviceId, { type: 'fr', rid: rid, x: r.x, ch: req.ch, until: c[o].until, left: FX_OPRF_MAX - c[o].n });
    } catch (err) {
      console.warn('[FENIX] PIN con el guardián: el Keystore no evaluó (' + (err && err.message) + ')');
      // 14-12: llave gastada o borrada en el chip → fuera llave y kid (antes se quedaba el kid: vía muerta en silencio); el pingeo pide alta
      if (fxOprfFalloLlave(err)) await self._opQuitar(o, 'el chip ya no la evalúa');
      return no('no');
    }
  },

  // 'fk': prueba de éxito del teléfono nuevo → el intento no cuenta
  async _onOprfProof(p, deviceId) {
    var req = this.requests.get(String(p.rid || '')), o = _nid(p.o), rec = this.store.owners[o];
    if (!req || !req.ch || req.o !== o || !rec || !/^[0-9a-f]{64}$/.test(rec.vk || '')) return;
    var ch = req.ch; req.ch = null; // un reto, una prueba
    if (!_ctEq(String(p.pr || ''), fxOprfPrueba(rec.vk, ch))) { console.warn('[FENIX] PIN con el guardián: prueba de éxito falsa para ' + o); return; }
    await this._opReset(o, 'el teléfono nuevo abrió la cuenta');
    await this._opRotar(o);
    // S2 r2: solo aquí (fk válida, reto gastado, una vez por petición, enlace directo de la petición) el guardián da fe con 'pin'
    if (this.ent && req.fe && req.direct && !req.net && !req.pinDone && deviceId && deviceId === req.deviceId) {
      req.pinDone = true;
      var fa = await this.ent.attest(o, req, ['pin']);
      if (fa) this._ctl(deviceId, { type: 'fz', rid: String(p.rid || ''), o: o, fa: fa });
    }
  },
  // S2 r2 (teléfono nuevo): la atestación con 'pin' solo vale del guardián y enlace a los que se les pidió el PIN, una vez
  _onPinAtt(p, deviceId) {
    var r = this.recovery, w = r && r.pinWait, a = p && p.fa;
    if (!w || w.done || String(p.rid || '') !== String(r.rid || '') || w.dev !== deviceId || !a || a.g !== w.g) return;
    if (!Array.isArray(a.ev) || a.ev.indexOf('pin') < 0 || a.n !== (r.fe && r.fe.n)) return;
    w.done = true; r.pinFa = a; w.res();
  },
  // P-24: tras abrir, la llave (con usos ya gastados) se borra; el dueño la da de alta otra vez con usos completos (el pingeo ve otro kid).
  // Solo con una prueba de éxito válida: una falsa no toca nada
  async _opRotar(o) {
    var pl = this._opPl(), c = await this._opCont();
    if (pl && typeof pl.fxOprfBorrar === 'function') { try { await pl.fxOprfBorrar({ alias: this._opAlias(o) }); } catch (e) { return; } }
    if (c && c[o]) { delete c[o].kid; c[o].lim = false; await this._opGuardar(); }
    console.log('[FENIX] PIN con el guardián: llave de ' + o + ' rotada (el dueño la vuelve a dar de alta)');
  },

  // ---------- respuestas ('fr') para quien preguntó ----------
  // SEG-M3: solo por el enlace por el que se preguntó (el rid lo conoce cualquier guardián al que se le pidió)
  _onOprfResp(p, deviceId) {
    var key = p.n ? 'n:' + p.n : 'r:' + p.rid, w = this._opWait && this._opWait.get(key);
    if (!w) return;
    if (_macDe(w.dev) !== _macDe(deviceId)) { console.warn('[FENIX] PIN con el guardián: respuesta por otro enlace que el preguntado: no vale'); return; }
    this._opWait.delete(key); clearTimeout(w.t); w.res(p);
  },
  _opPedir(dev, pkt, key, signed, nx) {
    var self = this;
    self._opWait = self._opWait || new Map();
    return new Promise(function(res) {
      var t = setTimeout(function() { self._opWait.delete(key); res({ err: 'tiempo' }); }, WAIT_MS);
      self._opWait.set(key, { res: res, t: t, dev: dev });
      if (signed) self._ctlSigned(dev, nx, pkt); else self._ctl(dev, pkt);
    });
  },

  // ---------- dueño: dar de alta el PIN en el guardián y re-cifrar (migración) ----------
  // K_pin efectiva: con el guardián (OPRF) si ya se dio de alta; si no, Argon2id/PBKDF2 solo (lo de antes, sigue valiendo)
  _kpinEf() {
    var pz = this.pz;
    if (!pz || !/^[0-9a-f]{64}$/.test(pz.kp || '')) return null;
    return (pz.op && /^[0-9a-f]{64}$/.test(pz.op.x || '')) ? fxOprfKpin(_unhex(pz.kp), pz.op.x) : _unhex(pz.kp);
  },
  // Cada vuelta del dueño (regla de 1 contacto): alta con el guardián si puede, y pedir rehacer los pedazos si cambió el esquema
  async _opTick(s, tr, el) {
    var pz = this.pz;
    if (!s || !tr || !tr.pin || !pz) return;
    var gs = Object.keys(s.nodes).filter(function(g) { return !s.nodes[g].lost; }), g = gs.length === 1 ? gs[0] : '';
    var elOk = el.some(function(c) { return _nid(c.nexoId || c.deviceUUID) === g; });
    if (pz.op && (pz.op.g !== g || !elOk)) { console.log('[FENIX] PIN con el guardián: cambió el guardián; vuelvo a darlo de alta'); delete pz.op; await this._savePin(); }
    var dev = g && this._readyDevice(g);
    if (!pz.op && g && dev && this.peers.has(g) && (this.opPeers.get(g) || 0) >= 2 && !this._opBusy && Date.now() - (this._opLast || 0) > ENROLL_RETRY) {
      this._opLast = Date.now(); this._opBusy = true;
      try { await this._opAlta(g, dev); } finally { this._opBusy = false; }
    }
    var want = (this.pz && this.pz.op && this.pz.op.kid) || '';
    if ((s.op || '') !== want && !s.redo) s.redo = want ? 'PIN con el guardián (su Keystore)' : 'PIN sin el guardián';
  },
  async _opAlta(g, dev) {
    var pz = this.pz, a2 = _unhex(pz.kp), cg = fxOprfCegar(a2, this.me()), n = _hex(_rand(8)) + '.' + fxOprfHuella(cg.B);
    var r = await this._opPedir(dev, { type: 'fe', en: 1, o: this.me(), B: cg.B, n: n }, 'n:' + n, true, g);
    var x = r && !r.err && /^[0-9a-f]{16}$/.test(r.kid || '') ? fxOprfDescegar(r.x, cg.r) : null;
    if (!x) { console.warn('[FENIX] PIN con el guardián: ' + g + ' no lo dio de alta (' + ((r && r.err) || 'respuesta no válida') + '); sigo con Argon2id'); return false; }
    this.pz.op = { g: g, x: x, kid: r.kid, at: Date.now() };
    await this._savePin();
    console.log('[FENIX] PIN con el guardián: alta hecha con ' + g + ' (los pedazos se rehacen con el esquema nuevo)');
    return true;
  },
  // pingeo: el guardián dice qué llave tiene para mí; si ya no es la del alta (borró datos, reinstaló), hay que volver a darla de alta
  // Por la red (enPersona falso) no se da por perdida: el Wi-Fi local no cifra este aviso y sin Bluetooth no se puede dar de alta otra vez, así que
  // el PIN quedaría sin guardián. Se le pregunta en persona en cuanto haya Bluetooth
  async _opPong(p, from, enPersona) {
    var pz = this.pz;
    if (!pz || !pz.op || pz.op.g !== from || typeof p.oq !== 'string' || p.oq === pz.op.kid) return;
    if (!enPersona) { var nd = this.state && this.state.nodes[from]; if (nd) nd.lastPingBt = 0; return; }
    console.warn('[FENIX] PIN con el guardián: ' + from + ' ya no tiene la llave del alta; la doy de alta otra vez');
    delete pz.op; this._opLast = 0;
    await this._savePin();
  },

  // ---------- teléfono nuevo ----------
  // → { kp } (K_pin) | { err, until }
  async _opRecuperar(o, a2, via) {
    // R-10 (CAMBIOS 08:53, 5): el mismo guardián en persona cuya sal se usa (via: una de _recAnclas, fenix_rec.js)
    var r = this.recovery, an = via || this._recAncla(o), by = (an && an.by) || '';
    var dev = by && r.askedDev && r.askedDev[by];
    if (!dev) return { err: 'sin_guardian' };
    var cg = fxOprfCegar(a2, o);
    var x = await this._opPedir(dev, { type: 'fe', rid: r.rid, o: o, B: cg.B }, 'r:' + r.rid, false);
    if (!x || x.err) return { err: (x && x.err) || 'no', until: x && x.until };
    var xp = fxOprfDescegar(x.x, cg.r);
    if (!xp) return { err: 'no' };
    return { kp: fxOprfKpin(a2, xp), ch: x.ch, dev: dev, g: by, until: x.until };
  },
  // Abrió: prueba de éxito al guardián (su contador vuelve a cero)
  _opExito(o, K, ev) {
    if (!ev || !ev.ch || !ev.dev) return;
    var r = this.recovery;
    if (r && ev.g && this.ent) { var w = { g: ev.g, dev: ev.dev, done: false }; w.p = new Promise(function(res) { w.res = res; }); r.pinWait = w; } // la espera la lee onRestore
    this._ctl(ev.dev, { type: 'fk', rid: this.recovery && this.recovery.rid, o: o, pr: fxOprfPrueba(_hex(fxOprfVk(K)), ev.ch) });
  },
};
