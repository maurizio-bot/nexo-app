/**
 * fenix_carril.js — por dónde sale un archivo Fénix y qué se guarda al recibir (3448; aparte de fenix.js por el tope de 1000 líneas).
 * Se mezcla en Fenix.prototype. Usa this.ble, this.cfg, this._segCold, this._contacts(), this.me(), this._readyDevice().
 */
'use strict';
import { pgDeposito } from './fenix_pregunta.js'; import { fmDeposito } from './fenix_firma.js';
import { _nid, _isNx } from './fenix_util.js';
import { FX_RULE } from './fenix_regla.js';
import { kwGuardar } from './copia_kw.js';
export function _claseCarril(dev) { var d = String(dev || '').toLowerCase(); return /^lan/.test(d) ? 'lan' : /^net/.test(d) ? 'net' : /^wd/.test(d) ? 'wd' : /^gw/.test(d) ? 'gw' : d ? 'bt' : ''; } // 3448 (x3)

export const fenixCarrilMixin = {
  // 3448 (x3 validador, revisora 03:45 (2)): el carril de un archivo Fénix cambia por CLASE (bt, lan, net, wd, gw) y como mucho UNA vez
  // por ventana segColdMs (histéresis): no oscila BT→internet→BT, y un BT con otra dirección (privada) es el mismo carril. Si ya cambió
  // en esta ventana, sigue por el de antes mientras esté listo; si ese ya no está, el nuevo (nunca se cierra un camino).
  _devArchivo(nx) {
    var dev = this._readyDevice(nx, 'archivo');
    if (!dev) return null;
    var c = _claseCarril(dev), m = this._carrilFx || (this._carrilFx = {}), k = m[nx], now = Date.now();
    if (!k) { m[nx] = { c: c, at: 0, d: dev }; return dev; }
    if (k.c === c) { k.d = dev; return dev; }
    if (now - k.at < this.cfg.segColdMs) {
      if (k.c === 'bt') { var bt = this._readyDevice(nx); if (bt) return bt; }
      else if (k.d && this.ble && typeof this.ble._caminoListo === 'function' && this.ble._caminoListo(nx, k.c)) return k.d; // (revisora 04:30 (a)) sigue por el de antes
    }
    m[nx] = { c: c, at: now, d: dev };
    return dev;
  },
  // 3448: hasta cuándo está enfriado un custodio por ESE carril (el enfriamiento es de la clase que falló: el mismo relé net: también)
  _segFrio(nx, dev) {
    var c = this._segColdCarril && this._segColdCarril[nx];
    return c && c !== _claseCarril(dev) ? 0 : (this._segCold[nx] || 0);
  },
  // 3448 (x2 validador, revisora 03:45 (1)): por Wi-Fi local o internet cualquiera puede mandar (por BT lo daba la cercanía). Solo se
  // guarda lo de quien abrió el sobre E2E (auth, de ble_ack_resume: la clave de ese contacto), contacto aceptado (como _eligible) y, si
  // trae su lista de guardianes (gs), que yo esté en ella. Un no-contacto no ocupa plazas de maxOwners; la cuota por dueño, nodeSegCap/nodeMedCap.
  _guardaOk(from, auth, p) {
    if (auth !== true) return 'sin_e2e';
    var c = this._contacts().find(function(x) { return x && _nid(x.nexoId || x.deviceUUID) === from; });
    if (!c || !c.publicKey || c.pendingKey) return 'no_contacto';
    if (p && p.k === 'put' && Array.isArray(p.gs) && p.gs.map(_nid).indexOf(this.me()) < 0) return 'no_me_eligio';
    return '';
  },
};
// P1 S1 e2: misma época (reintento del dueño): trozo y copia iguales o nada; pz/gs/ros/kb ya guardados no cambian, lo que faltaba se rellena
export async function fxPutMismaEp(self, cur, p, from) {
  if (cur.share !== p.share || cur.idx !== p.idx) { console.warn('[FENIX] ' + from + ': otro fragmento con la misma época: ignorado'); return; }
  var x = { ts: cur.ts, lastPing: Date.now() }, viejo = Object.assign({}, cur);
  fxPutExtras(cur, p);
  ['r', 'kb', 'gs', 'pz', 'op', 'vk', 'ros', 'pg', 'fm'].forEach(function(k) { if (viejo[k] !== undefined) cur[k] = viejo[k]; });
  if (viejo.pz) { if (viejo.op === undefined) delete cur.op; if (viejo.vk === undefined) delete cur.vk; } // op/vk van con su pz
  if (p.rv === 'net' || p.rv === 'bt') cur.rv = p.rv; // por dónde llegó la última entrega (cercano/internet): solo informa, no es dato de seguridad
  var kwG = kwGuardar(viejo, p); if (kwG) cur.kw = kwG; // S #6: misma época sin kw previo lo rellena; nunca a una época menor
  Object.assign(cur, x);
  await self._saveStore();
}
// Fase 3: la parte en persona, la lista de guardianes, la sal del PIN y la lista firmada (para el «No fue él»)
export function fxPutExtras(rec, p) {
  if (p.r === FX_RULE && /^[0-9a-f]{64}$/.test(p.kb || '')) { rec.r = FX_RULE; rec.kb = p.kb; }
  if (Array.isArray(p.gs)) rec.gs = p.gs.map(_nid).filter(_isNx).slice(0, 20);
  if (p.pz && /^[0-9a-f]{32}$/.test(p.pz.s || '') && p.pz.i > 0) rec.pz = { s: p.pz.s, i: Number(p.pz.i) };
  if (rec.pz && p.pz && (p.pz.kdf === 'argon2id' || p.pz.kdf === 'pbkdf2')) rec.pz.kdf = p.pz.kdf; // 07-12 (el perfil manda: va en i)
  if (rec.pz && p.pz && /^[0-9a-f]{16}$/.test(p.pz.op || '') && /^[0-9a-f]{64}$/.test(p.vk || '')) { rec.op = rec.pz.op = p.pz.op; rec.vk = p.vk; } // seguridad 07-12 (OPRF)
  var pg = pgDeposito(p.pg); if (pg) rec.pg = pg; var fm = fmDeposito(p.fm); if (fm) rec.fm = fm; // SEG-M2: la pregunta personal y la firma
  if (p.ros && typeof p.ros === 'object' && JSON.stringify(p.ros).length < 12000) rec.ros = p.ros;
}
