// E1 del cambio de caminos por calidad (docs/CAMBIO_CAMINOS_PLAN.md §1): junta las señales que ya mide cada camino con cada contacto
// y las pasa por `src/core/ruta/calidad.js` (rango bueno/intermedio/malo con anti-brincos). En E1 SOLO anota en el diagnóstico:
// `[CALIDAD] <contacto> <camino> <de>→<a> (señales)` en cada cambio de rango y un resumen por minuto. No manda nada ni cambia de
// camino (eso es E2/E3). PORQUÉ: los umbrales de partida se afinan con datos reales antes de que manden.
// Fuentes: Bluetooth = RSSI del enlace abierto (evento nativo `onLinkRssi`, cada 10 s, media y pendiente) + ida y vuelta del `lp`
// (foto de enlaces, `_linkView`); Wi-Fi local = `lan.quality()` (latido nativo); llamada = hueco sin recibir audio (calls.js) y,
// por conexión directa (WebRTC), la ida y vuelta del par de candidatos; internet por relés = el mejor OK donde él lee (E1b);
// pérdida del Bluetooth = huecos al recibir (E1b).
import { Calidad } from '../core/ruta/calidad.js';
import { _normMac } from './ble_helpers.js';

var TICK_MS = 5000, RESUMEN_MS = 60000, RSSI_VIGENTE_MS = 30000;

function _nid(x) { return String(x || '').trim().toLowerCase(); }
function _fmt(carril, s) {
  s = s || {};
  if (s.caido) return 'caído';
  var p = [];
  if (carril === 'ble') { if (s.rssi != null) p.push(s.rssi + ' dBm'); if (s.pend) p.push((s.pend > 0 ? '+' : '') + s.pend + ' dB/10s'); if (s.rtt >= 0) p.push('lp ' + s.rtt + ' ms'); }
  else if (carril === 'lan') { if (s.rtt >= 0) p.push('rtt ' + s.rtt + ' ms'); if (s.idle != null) p.push(Math.round(s.idle / 1000) + ' s sin oír'); }
  else if (carril === 'llamada') { p.push('hueco ' + Math.round(s.hueco || 0) + ' ms'); }
  else if (carril === 'p2p') { p.push('rtt ' + s.rtt + ' ms'); }
  else if (carril === 'net') { p.push('relé OK en ' + s.okMs + ' ms'); }
  if (carril === 'ble' && s.perdida != null) p.push('pérdida ' + Math.round(s.perdida * 100) + ' %');
  return p.join(', ');
}

export function CalidadLive(ble) {
  this.ble = ble;
  this.c = new Calidad();
  this.rssi = new Map();     // nx → { media, pend, at }
  this._resumenAt = 0;
  this._timer = null;
  var self = this;
  try { if (typeof setInterval === 'function') { this._timer = setInterval(function() { self.tick(Date.now()); }, TICK_MS); if (this._timer && this._timer.unref) this._timer.unref(); } } catch (e) {}
}

CalidadLive.prototype._anotar = function(nx, carril, s, now) {
  var r = this.c.anotar(nx, carril, s, now);
  if (r.cambio) console.log('[CALIDAD] ' + nx + ' ' + carril + ' ' + (r.de || '?') + '→' + r.rango + ' (' + _fmt(carril, s) + ')');
  return r;
};

// Evento nativo: { deviceId, rssi, media, pend10 (décimas de dB por 10 s), n }
CalidadLive.prototype.bleRssi = function(d) {
  var ble = this.ble, mac = _normMac(d.deviceId || ''), nx = '';
  try { nx = _nid((ble._macToNexoId && ble._macToNexoId.get(mac)) || ''); } catch (e) {}
  if (!nx) return;
  this.rssi.set(nx, { media: Number(d.media), pend: (Number(d.pend10) || 0) / 10, at: Date.now() });
};

// E1b: parte de trozos perdidos al recibir por Bluetooth (ble_ack_incoming.js). Cuenta 60 s.
CalidadLive.prototype.perdidaBle = function(nx, frac) {
  nx = _nid(nx); if (!nx) return;
  this.perd = this.perd || new Map();
  this.perd.set(nx, { f: Math.max(0, Math.min(1, Number(frac) || 0)), at: Date.now() });
};

CalidadLive.prototype.llamada = function(nx, hueco) {
  nx = _nid(nx); if (!nx) return;
  this._anotar(nx, 'llamada', { hueco: hueco }, Date.now());
};
CalidadLive.prototype.llamadaFin = function(nx) { this.c.olvidar(_nid(nx), 'llamada'); this.c.olvidar(_nid(nx), 'p2p'); };
// Conexión directa por internet (WebRTC) en llamada: ida y vuelta del par de candidatos, como mucho cada 5 s por contacto
CalidadLive.prototype.p2p = function(nx, p2p, now) {
  nx = _nid(nx); var self = this;
  if (!nx || !p2p || typeof p2p.rtt !== 'function') return;
  this._p2pAt = this._p2pAt || {};
  if (this._p2pAt[nx] != null && now - this._p2pAt[nx] < TICK_MS) return;
  this._p2pAt[nx] = now;
  p2p.rtt(nx).then(function(ms) { if (typeof ms === 'number') self._anotar(nx, 'p2p', { rtt: ms }, Date.now()); }).catch(function() {});
};

CalidadLive.prototype.tick = function(now) {
  var ble = this.ble, self = this, vistos = {};
  // Bluetooth: solo con el enlace LISTO; si estaba medido y ya no lo está → caído (una vez) y se olvida
  try {
    if (ble._linkView) ble._linkView.forEach(function(s, nx) {
      nx = _nid(nx);
      if (!s || s.state !== 'LISTO') return;
      vistos[nx] = 1;
      var r = self.rssi.get(nx), sen = { rtt: typeof s.rttMs === 'number' ? s.rttMs : -1 };
      if (r && now - r.at < RSSI_VIGENTE_MS) { sen.rssi = r.media; sen.pend = r.pend; }
      var pq = self.perd && self.perd.get(nx);
      if (pq && now - pq.at < 60000) sen.perdida = pq.f;
      self._anotar(nx, 'ble', sen, now);
    });
  } catch (e) {}
  this.c.foto().forEach(function(f) {
    if (f.carril === 'ble' && !vistos[f.nx]) { self._anotar(f.nx, 'ble', { caido: true }, now); self.c.olvidar(f.nx, 'ble'); self.rssi.delete(f.nx); }
  });
  // Wi-Fi local
  try {
    var lan = ble.lan, conLan = {};
    if (lan && lan.links && typeof lan.quality === 'function') lan.links.forEach(function(l, nx) {
      nx = _nid(nx); var q = lan.quality(nx);
      if (q && q.up) { conLan[nx] = 1; self._anotar(nx, 'lan', { rtt: q.rtt, idle: q.idle }, now); }
    });
    this.c.foto().forEach(function(f) {
      if (f.carril === 'lan' && !conLan[f.nx]) { self._anotar(f.nx, 'lan', { caido: true }, now); self.c.olvidar(f.nx, 'lan'); }
    });
  } catch (e) {}
  // Internet (relés), por contacto (E1b): el mejor tiempo al OK entre los relés donde ÉL lee (su anuncio) o, sin anuncio, los míos
  try {
    var net = ble.net, conNet = {};
    if (net && net.peers && typeof net.canReach === 'function') net.peers.forEach(function(p, nx) {
      nx = _nid(nx);
      if (!net.canReach(nx)) return;
      conNet[nx] = 1;
      var urls = (typeof net.peerReads === 'function' && net.peerReads(nx)) || (typeof net.relayUrls === 'function' ? net.relayUrls() : []);
      var pts = net._puntos || {}, best = null;
      (urls || []).forEach(function(u) { var st = pts[u]; if (st && st.ok > 0 && st.tOk > 0 && (best === null || st.tOk < best)) best = st.tOk; });
      if (best !== null) self._anotar(nx, 'net', { okMs: best }, now);
    });
    this.c.foto().forEach(function(f) {
      if (f.carril === 'net' && !conNet[f.nx]) { self._anotar(f.nx, 'net', { caido: true }, now); self.c.olvidar(f.nx, 'net'); }
    });
  } catch (e) {}
  if (now - this._resumenAt >= RESUMEN_MS) {
    this._resumenAt = now;
    var f = this.c.foto();
    if (f.length) console.log('[CALIDAD] resumen ' + f.map(function(x) { return x.nx + ':' + x.carril + '=' + x.rango; }).join(' '));
  }
};

CalidadLive.prototype.stop = function() { try { if (this._timer) clearInterval(this._timer); } catch (e) {} this._timer = null; };

export function createCalidad(ble) { return new CalidadLive(ble); }
