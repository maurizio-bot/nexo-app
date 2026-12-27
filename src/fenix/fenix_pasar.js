/**
 * fenix_pasar.js (F-224, dueño 27-12) — pasar la cuenta desde un teléfono que nunca tuvo huella: un contacto de confianza lo confirma desde el suyo.
 * Se carga al usarse (import()). Quien decide es el nativo (PasoContacto.kt): numera la petición, la ata al código que se leyó y comprueba la firma.
 *   dueño  → contacto  'ft' { q:'pide', nx, g, n, h, ts, sig }      n: número de un uso; h: huella del código del teléfono nuevo
 *   contacto → dueño   'ft' { q:'si' | 'no', … }                     dueño → contacto  { q:'cancela', … }
 * Todo firmado con la llave de firma de quien lo manda, por Bluetooth o Wi-Fi local si está cerca y por internet. Vale PASAR_MS.
 */
import { feVerify } from './fenix_entorno.js';
import { isBlocked } from '../ui/bloqueo.js';

export var PASAR_MS = 10 * 60000;
var ADELANTE_MS = 5 * 60000, REPITE_MS = [60000, 120000, 240000]; // pocas: quien recibe admite 10 por hora
var HEX32 = /^[0-9a-f]{32}$/, HEX64 = /^[0-9a-f]{64}$/;
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _paso(o) { var pl = _pl(); return pl && typeof pl.movePaso === 'function' ? Promise.resolve(pl.movePaso(o)).catch(function() { return null; }) : Promise.resolve(null); }
export function pasarTexto(r) { return ['NEXO-FE-PASAR', 1, r.q, r.nx, r.g, r.n, r.h, r.ts].join('|'); }

async function _manda(ent, a, r) {
  r.sig = await ent._sign(pasarTexto(r));
  if (!r.sig) return 0;
  return _sale(ent, a, r);
}
async function _sale(ent, a, r) {
  var n = 0, dev = ent.fx && typeof ent.fx._readyDevice === 'function' ? ent.fx._readyDevice(a) : null, net = ent.ble && ent.ble.net;
  if (dev) { ent._send(dev, { type: 'ft', r: r }); n++; }
  if (net && typeof net.sendFenix === 'function') { try { await net.sendFenix(a, { k: 'ft', p: r }); n++; } catch (e) { console.warn('[MOVE] Petición por internet a ' + a + ': ' + (e && e.message)); } }
  return n;
}
// La llave de firma de ese contacto, solo si su identidad está comprobada (ni cambiada ni de oídas)
function _llave(ent, g) {
  var c = ent._find(ent._contacts(), g), b = c && c.publicKey && !c.pendingKey && !c.pkHearsay ? ent._bundle(g) : null;
  return b && b.ik === c.publicKey ? b.sk : '';
}

// ---------- el teléfono de siempre ----------
var _mia = null; // la petición en marcha
/** Mis contactos de confianza (los que guardan mi cuenta): [{ g, falta }] y cuánto le falta a cada uno para poder confirmar */
export async function pasarQuienes(ent) {
  var l = ent.confiables(), r = l.length ? await _paso({ op: 'conf', lista: l }) : null, f = (r && r.falta) || {};
  return l.map(function(x) { return { g: x.g, falta: typeof f[x.g] === 'number' ? f[x.g] : Infinity }; }).sort(function(a, b) { return a.falta - b.falta; });
}
/** codigo: { ip, port, id, token, key }. dice('si' | 'no' | 'vencio'), una vez. → true si salió */
export async function pasarPide(ent, g, codigo, dice) {
  pasarOlvida();
  var me = ent.me(), sk = _llave(ent, g), r = sk ? await _paso(Object.assign({ op: 'pide', yo: me, g: g }, codigo)) : null;
  if (!r || !r.ok || !HEX32.test(r.n || '') || !HEX64.test(r.h || '')) { console.warn('[MOVE] El teléfono no deja pedírselo a ' + g); return false; }
  var m = _mia = { ent: ent, g: g, sk: sk, n: r.n, h: r.h, hasta: Date.now() + PASAR_MS, dice: dice, rep: [] }, p = { q: 'pide', nx: me, g: g, n: r.n, h: r.h, ts: Date.now() };
  await _manda(ent, g, p);
  if (_mia !== m) return false;
  // hasta que conteste: pudo no estar en línea, o perderse su respuesta
  m.rep = REPITE_MS.map(function(ms) { return setTimeout(function() { if (p.sig) _sale(ent, g, p); }, ms); }).concat(setTimeout(function() { _fin(m, 'vencio'); }, m.hasta - Date.now()));
  return true;
}
function _fin(m, que) { if (_mia !== m) return; pasarOlvida(); if (que !== 'si') _paso({ op: 'cancela' }); m.dice(que); }
export function pasarOlvida() { if (_mia) { _mia.rep.forEach(clearTimeout); _mia = null; } }
/** La persona canceló: el permiso se gasta en el teléfono y el contacto se entera */
export async function pasarCancela(ent, g, n, h) {
  var m = _mia; pasarOlvida();
  await _paso({ op: 'cancela' });
  g = g || (m && m.g); if (!g) return;
  await _manda(ent, g, { q: 'cancela', nx: ent.me(), g: g, n: n || m.n, h: h || m.h, ts: Date.now() });
}
export function pasarMia() { return _mia && { g: _mia.g, n: _mia.n, h: _mia.h, hasta: _mia.hasta }; }

// ---------- el contacto ----------
var _otras = new Map(); // n → { r, est: '' | 'si' | 'no' | 'fuera', resp }
/** El contacto contesta desde su pantalla. → 'si' | 'no' | 'vencio' */
export async function pasarContesta(ent, n, si) {
  var o = _otras.get(n);
  if (!o || o.est || Date.now() - o.r.ts > PASAR_MS) return 'vencio';
  o.est = si ? 'si' : 'no';
  o.resp = { q: o.est, nx: o.r.nx, g: o.r.g, n: n, h: o.r.h, ts: Date.now() };
  await _manda(ent, o.r.nx, o.resp);
  console.log('[MOVE] Contesté a ' + o.r.nx + ' sobre pasar su cuenta');
  return o.est;
}

/** Lo que llega ('ft'). ui: { pregunta({ n, nx, hasta }), quita(n) } */
export async function pasarLlega(ent, r, ui) {
  var me = ent.me(), now = Date.now();
  if (!r || typeof r !== 'object' || !/^(pide|si|no|cancela)$/.test(r.q) || !HEX32.test(r.n || '') || !HEX64.test(r.h || '') || typeof r.ts !== 'number') return 'forma';
  if (now - r.ts > PASAR_MS || r.ts - now > ADELANTE_MS) return 'vencida';
  var limpio = { q: r.q, nx: _nid(r.nx), g: _nid(r.g), n: r.n, h: r.h, ts: r.ts, sig: r.sig };
  if (r.q === 'si' || r.q === 'no') { // soy el teléfono de siempre
    var m = _mia;
    if (!m || limpio.nx !== me || limpio.g !== m.g || limpio.n !== m.n || limpio.h !== m.h) return 'de_otra';
    if (!(await feVerify(m.sk, r.sig, pasarTexto(limpio)))) return 'firma';
    if (_mia !== m) return 'de_otra';
    if (r.q === 'no') { _fin(m, 'no'); return 'no'; }
    var ok = await _paso({ op: 'si', n: r.n, ts: String(r.ts), sig: r.sig });
    if (_mia !== m) return 'de_otra';
    if (!ok || !ok.ok) return 'no_vale';
    _fin(m, 'si');
    return 'si';
  }
  if (limpio.g !== me || limpio.nx === me || isBlocked(limpio.nx)) return 'no_es_para_mi';
  var sk = _llave(ent, limpio.nx);
  if (!sk || !(await feVerify(sk, r.sig, pasarTexto(limpio)))) return 'firma';
  var o = _otras.get(r.n);
  if (r.q === 'cancela') {
    if (o && o.r.nx !== limpio.nx) return 'de_otra';
    _otras.set(r.n, { r: limpio, est: 'fuera' }); ui.quita(r.n, !!o && o.est !== 'fuera'); return 'cancela';
  }
  if (o) { if (o.resp && o.r.nx === limpio.nx && o.r.h === limpio.h) _sale(ent, limpio.nx, o.resp); return 'repetida'; } // no oyó mi respuesta
  _otras.forEach(function(x, k) { if (now - x.r.ts > PASAR_MS + ADELANTE_MS) _otras.delete(k); else if (x.r.nx === limpio.nx && !x.est) { x.est = 'fuera'; ui.quita(k, false); } }); // la nueva sustituye a la anterior
  _otras.set(r.n, { r: limpio, est: '' });
  ui.pregunta({ n: r.n, nx: limpio.nx, hasta: r.ts + PASAR_MS });
  return 'pide';
}
