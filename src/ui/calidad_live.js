// E1 del cambio de caminos por calidad (docs/CAMBIO_CAMINOS_PLAN.md §1): junta las señales que ya mide cada camino con cada contacto
// y las pasa por `src/core/ruta/calidad.js` (rango bueno/intermedio/malo con anti-brincos). En E1 SOLO anota en el diagnóstico:
// `[CALIDAD] <contacto> <camino> <de>→<a> (señales)` en cada cambio de rango y un resumen por minuto. No manda nada ni cambia de
// camino (E2 avisa; E3, abajo, prepara y cambia). PORQUÉ: los umbrales de partida se afinan con datos reales antes de que manden.
// Fuentes: Bluetooth = RSSI del enlace abierto (evento nativo `onLinkRssi`, cada 10 s, media y pendiente) + ida y vuelta del `lp`
// (foto de enlaces, `_linkView`); Wi-Fi local = `lan.quality()` (latido nativo); llamada = hueco sin recibir audio (calls.js) y,
// por conexión directa (WebRTC), la ida y vuelta del par de candidatos; internet por relés = el mejor OK donde él lee (E1b);
// pérdida del Bluetooth = huecos al recibir (E1b).
import { Calidad, alternativa, peor } from '../core/ruta/calidad.js';
import { _normMac } from './ble_helpers.js';
import { sinAckMs } from '../core/ruta/calendario.js'; // F5 e4: el plazo «sin ✓» único

var TICK_MS = 5000, RESUMEN_MS = 60000, RSSI_VIGENTE_MS = 30000;
// 06-12 (diag. automático S24 3232 13:14, Vivo «ble→net→ble→net» en 46 s): tras CAERSE el Bluetooth con un contacto, el enlace que
// vuelve queda «en prueba»: mientras haya otro camino listo no se usa hasta tener su PRIMERA SEÑAL (RSSI del nativo, cada 10 s, o el
// rango que mida el otro y me diga con «cq»). Antes, al caer se olvidaba todo y el enlace nuevo, sin medir (rango vacío = no malo;
// 1.ª lectura solo con el `lp`), se volvía a usar al momento; con −98 dBm su primera señal lo devolvía a internet 16 s después.
// Sin RSSI nunca (servidor GATT), a los 30 s de listo se usa con lo que haya. Pasados 10 min de la caída, el enlace nuevo ya no es
// «el mismo que se cayó» y vale como cualquiera. Sin otro camino, la prueba no frena nada (elegir() usa el Bluetooth aunque sea malo).
var PRUEBA_SIN_RSSI_MS = 30000, PRUEBA_MAX_MS = 600000;

// F-17 S3 (diag 3592): al VOLVER a la app (aviso de visibilidad o temporizadores que llevaban > 2 lecturas parados) el latido del Wi-Fi
// aún no contestó: durante VUELTA_GRACIA_MS una lectura sin ida y vuelta medida (rtt −1) es el dato de antes de irse y no cuenta.
var VUELTA_GRACIA_MS = 15000, GRACIA_DETRAS_MS = 600000;
var LAN_CAIDO_HOLD_MS = 5000; // (a)(5) 15-12: hueco del Wi-Fi que aún no es caída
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
  // Diagnóstico v2 (06-12): cuándo se agregó cada contacto. El primer minuto tras agregarlo sus caminos van subiendo uno tras otro
  // (Bluetooth, saludo de internet, Wi-Fi): no es un cambio de camino y no debe mandar el diagnóstico automático «cambio_camino».
  this._altaAt = new Map(); this._abiertaAt = Date.now(); // F-81: cuándo se abrió MI app
  try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:ble:contactAdded', function(e) { var nx = _nid(e && e.detail && e.detail.nexoId); if (nx) { self._altaAt.set(nx, Date.now()); if (self._altaAt.size > 50) self._altaAt.delete(self._altaAt.keys().next().value); } }); } catch (eA) {}
  // P1b: batería del teléfono por la API del navegador (la WebView de Android la tiene): solo «baja» (< 15 %) y «cargando». Sin ella,
  // los campos van ausentes («no sé»); no se pide nada al nativo.
  try {
    if (typeof navigator !== 'undefined' && navigator && typeof navigator.getBattery === 'function') Promise.resolve(navigator.getBattery()).then(function(bm) {
      if (!bm) return;
      var up = function() { self._bat = { level: Number(bm.level), charging: !!bm.charging }; };
      up();
      if (typeof bm.addEventListener === 'function') { bm.addEventListener('levelchange', up); bm.addEventListener('chargingchange', up); }
    }).catch(function() {});
  } catch (e) {}
  try { if (typeof setInterval === 'function') { this._timer = setInterval(function() { self.tick(Date.now()); }, TICK_MS); if (this._timer && this._timer.unref) this._timer.unref(); } } catch (e) {}
}

CalidadLive.prototype._anotar = function(nx, carril, s, now) {
  var r = this.c.anotar(nx, carril, s, now);
  // 06-12: tras un «caído» (aviso «m» al otro) el camino se olvida y su primera lectura nueva NO es un «cambio» (calidad.js): el otro se
  // quedaba con mi «malo» hasta 2 min (CQ_VIGENTE_MS) y evitaba ese camino conmigo aunque ya estuviera bien. Se le dice cómo está ahora.
  var km = nx + '|' + carril;
  if (s && s.caido) { if (AVISA[carril]) (this._dijeMalo = this._dijeMalo || {})[km] = now; }
  else if (!r.cambio && r.rango && r.rango !== 'm' && this._dijeMalo && this._dijeMalo[km]) {
    var dm = this._dijeMalo[km]; delete this._dijeMalo[km];
    if (now - dm < CQ_VIGENTE_MS) this._avisar(nx, carril, r.rango, now, false, true);
  }
  if (r.cambio) {
    this._nCambios = this._nCambios || {}; this._nCambios[nx] = (this._nCambios[nx] || 0) + 1; // 01-12: para el diagnóstico de transporte
    console.log('[CALIDAD] ' + nx + ' ' + carril + ' ' + (r.de || '?') + '→' + r.rango + ' (' + _fmt(carril, s) + ')');
    if (AVISA[carril]) this._avisar(nx, carril, r.rango, now, false);
    this._recalc(nx);
    if (!(s && s.caido)) this._actuar(nx, carril, r.de, now); // E3 (los caídos ya los mueven _lanDown/_netDown/_markBleDead)
  }
  return r;
};

// ---- E3 (CAMBIO_CAMINOS_PLAN §4; DECISIONES_30-11 §7): preparar en intermedio, cambiar en malo ----
// Con el rango EFECTIVO de un camino (el peor entre el mío y el que me dijo él con «cq»):
//  - intermedio: se PREPARA la alternativa que aún no está lista (internet: saludo cifrado al otro; Bluetooth: deseo de enlace con
//    prisa, el nativo llama si está cerca; sin ninguno: búsqueda de ruta por otro teléfono). Los dos teléfonos lo hacen a la vez,
//    porque los dos se enteran del rango por el «cq». Barato: nada de Wi-Fi Direct (tumba el Wi-Fi normal; va aparte, E8).
//  - malo: el resolvedor de caminos (ble_startup `_resolveDeviceIdForNexoId`) deja de elegir ese camino mientras haya otro listo
//    que no esté malo, y lo que iba por él (textos esperando confirmación y archivos que caben) se pasa al nuevo con `relink`
//    («preparar antes de soltar»: si el preparado ya está listo, el cambio es inmediato). Lo grande que no cabe se queda donde va.
//  - vuelve de malo: lo nuevo vuelve solo (el resolvedor lo elige otra vez) y los archivos pasan al camino rápido (upgradeLinks).
// Sin alternativa no se cambia nada: sigue por donde va (y el aviso «sin otro camino» de E2).
var PREP_GAP_MS = 30000, PREP_BT_MS = 60000, CAMBIA = { ble: 1, lan: 1, net: 1 };
function _carrilDe(dev) { var d = String(dev || '').toLowerCase(); return /^lan:?nx/.test(d) ? 'lan' : /^net:?nx/.test(d) ? 'net' : /^wd:?nx/.test(d) ? 'wd' : d ? 'ble' : null; }
// F5 e3: ¿mi medida lleva INTERMEDIO el tiempo suficiente para dejar este camino por una alternativa buena? 15 s con mi medida sola;
// 5 s si además el par avisó «i»/«m» de ese camino (pista vigente). La pista nunca basta sola: hace falta MI «i».
var INTER_PROPIO_MS = 15000, INTER_PISTA_MS = 5000;
CalidadLive.prototype.interSostenido = function(nx, carril, now) {
  nx = _nid(nx); now = now || Date.now();
  var d = this.c.desdeRango(nx, carril, now);
  if (d == null) return false;
  var p = this.pistaDe(nx, carril);
  return d >= ((p === 'i' || p === 'm') ? INTER_PISTA_MS : INTER_PROPIO_MS);
};
CalidadLive.prototype.malo = function(nx, carril, op) { return this.rangoDe(_nid(nx), carril, op) === 'm'; };
// E4 (llamada): ¿ese camino volvió? Bueno en mi medida Y él me dijo «bueno» (cq) después de `t` (cuando la llamada lo dejó)
CalidadLive.prototype.buenoTras = function(nx, carril, t) {
  nx = _nid(nx);
  var e = this.peer && this.peer.get(nx), s = e && e.r[carril];
  return this.rangoDe(nx, carril) === 'b' && !!s && s.r === 'b' && s.at > (t || 0) && Date.now() - s.at < CQ_VIGENTE_MS;
};
// F-261 (dueño 28-12, llamada de Katy: 8 min por Bluetooth con el Wi-Fi local «intermedio» en los dos): la llamada `c` va por Bluetooth y el Wi-Fi sirve
// (contesta y no va mal, ni él me dijo que vaya mal): mi voz pasa a él PRUEBA_MS; en cuanto le llega, la suya también pasa. Si la suya sigue llegando por
// Bluetooth (su Wi-Fi murió sin avisar: ya no me oye), se vuelve, y no se prueba otra vez hasta pasados OTRA_MS. Quien va por el Wi-Fi no prueba nada.
var LAN_PRUEBA_MS = 4000, LAN_OTRA_MS = 20000, LAN_CALLADO_MS = 9000;
CalidadLive.prototype.sirve = function(c, now) {
  var nx = _nid(c.nx), r = this.rangoDe(nx, 'lan');
  if ((r !== 'b' && r !== 'i') || this.pistaDe(nx, 'lan') === 'm') return false;
  var q = this.ble.lan && typeof this.ble.lan.quality === 'function' ? this.ble.lan.quality(nx) : null; if (!q || !q.up || q.idle > LAN_CALLADO_MS) return false; // callado: puede haberse ido sin avisar, y serían 4 s sin voz
  if (c.camino !== 'lan' && now - Math.max(c.lanPruebaAt || 0, c.lanFueraAt || 0) > LAN_OTRA_MS) c.lanPruebaAt = now;
  return now - (c.lanPruebaAt || 0) < LAN_PRUEBA_MS;
};
CalidadLive.prototype._actuar = function(nx, carril, de, now) {
  if (!CAMBIA[carril]) return;
  var r = this.rangoDe(nx, carril);
  if (r === 'i' || r === 'm') this.preparar(nx, carril, now);
  if (r === 'm') this.cambiar(nx, carril);
  else if (de === 'm' && (carril === 'lan' || carril === 'net')) {
    try { var ack = this.ble.ackSystem; if (ack && typeof ack.upgradeLinks === 'function') ack.upgradeLinks(nx, 'calidad buena otra vez'); } catch (e) {} // i18n-ok: registro
  }
};
CalidadLive.prototype.preparar = function(nx, carril, now) {
  var ble = this.ble, hecho = [];
  this._prepAt = this._prepAt || {};
  var k = nx + '|' + carril;
  if (this._prepAt[k] && now - this._prepAt[k] < PREP_GAP_MS) return hecho;
  this._prepAt[k] = now;
  var net = ble.net, netYa = false, btYa = false;
  try { netYa = !!(net && (typeof ble._netLlego === 'function' ? ble._netLlego(nx) : net.canReach(nx))); } catch (e) {}
  try { btYa = !!(typeof ble._bleReadyFor === 'function' && ble._bleReadyFor(nx)); } catch (e) {}
  if (carril !== 'net' && !netYa) {
    try { if (net && typeof net.probe === 'function' && net.probe(nx, 'Calidad: preparo internet')) hecho.push('net'); } catch (e) {} // i18n-ok: registro
  }
  if (carril !== 'ble' && !btYa) {
    try { if (typeof ble.btNear === 'function' && ble.btNear(nx) && typeof ble._linkPrepare === 'function') { ble._linkPrepare(nx, PREP_BT_MS); hecho.push('ble'); } } catch (e) {}
  }
  if (!hecho.length && !netYa && !btYa) {
    try { if (ble.relay && typeof ble.relay.discover === 'function') { ble.relay.discover(nx); hecho.push('jump'); } } catch (e) {}
  }
  var listos = this.misCaminos(nx).filter(function(c) { return c !== carril && c !== 'wd'; });
  console.log('[CALIDAD] ' + nx + ' ' + carril + ' flojo: ' + (hecho.length ? 'preparo ' + hecho.join(',') : 'nada que preparar') + (listos.length ? ' · ya listo ' + listos.join(',') : '')); // i18n-ok: registro
  return hecho;
};
CalidadLive.prototype.cambiar = function(nx, carril) {
  var ble = this.ble, next = null, from = null;
  try { next = ble._resolveDeviceIdForNexoId(nx); } catch (e) {} // lo que ya iba (textos y archivos) al mejor camino general; lo nuevo, cada uno por su orden
  var a = _carrilDe(next);
  if (!next || !a || a === carril || a === 'wd') { console.log('[CALIDAD] ' + nx + ' ' + carril + ' MALO: sin otro camino listo, sigue por ahí'); return null; } // i18n-ok: registro
  if (carril === 'lan') from = 'lan:' + nx;
  else if (carril === 'net') from = 'net:' + nx;
  else { try { from = ble._bleReadyFor(nx) || null; } catch (e) {} }
  this._nSwitch = this._nSwitch || {}; this._nSwitch[nx] = (this._nSwitch[nx] || 0) + 1;
  console.log('[CALIDAD] ' + nx + ' ' + carril + ' MALO: cambio a ' + a + ' (lo que iba por ' + carril + ' sigue por ' + a + ')'); // i18n-ok: registro
  // 06-12 (auditoría, hallazgo 5): textos y archivos en vuelo, cada uno con el orden de su tipo (elegir.js), como lo nuevo
  try {
    if (from && typeof ble._relinkPorTipo === 'function') ble._relinkPorTipo(from, nx, { keepTooBig: true, nadaSinCamino: true, causa: 'calidad_mala' }, function(d) { var c = _carrilDe(d); return !!c && c !== carril && c !== 'wd'; });
    else if (from && ble.ackSystem && typeof ble.ackSystem.relink === 'function') ble.ackSystem.relink(from, next, { keepTooBig: true, causa: 'calidad_mala' });
  } catch (e) { console.warn('[RUTA-ERR] calidad.cambiar relink: ' + (e && e.message)); } // i18n-ok: registro
  try { if (typeof ble._resendPendingMessages === 'function') (typeof ble._avisar === 'function' ? ble._avisar(nx, 'cambio_camino') : ble._resendPendingMessages(nx)); } catch (e) {}
  return a;
};

// ---- E2 (CAMBIO_CAMINOS_PLAN §3): aviso «cq» al otro teléfono y aviso visual de mala conexión ----
// Al cambiar de rango un camino directo con un contacto, se le dice por los caminos que haya (pequeño, solo al cambiar, como mucho
// uno cada 10 s por camino salvo al caer a malo): { type:'cq', c: camino, r: rango, alt: los caminos que YO tengo con él }. Él guarda
// su rango (el peor de los dos manda: el servidor GATT no puede leer el RSSI y se entera así) y contesta UNA vez con los suyos. Los
// dos calculan la MISMA alternativa (`alternativa`, orden fijo sobre lo que tienen ambos). En E2 no se cambia de camino (eso es E3):
// sin ningún camino bueno con él, el chat y la llamada dicen «Señal débil · preparando otro camino» o «· sin otro camino».
var AVISA = { ble: 1, lan: 1, net: 1, p2p: 1 }, CQ_GAP_MS = 10000, CQ_VIGENTE_MS = 120000;
CalidadLive.prototype.misCaminos = function(nx) {
  var ble = this.ble, out = [], self = this;
  function ok(c) { return self.c.rango(nx, c) !== 'm' && !(c === 'ble' && self._enPruebaBle(nx)); }
  try { if (ble.lan && typeof ble.lan.canReach === 'function' && ble.lan.canReach(nx) && ok('lan')) out.push('lan'); } catch (e) {}
  try { if (typeof ble._bleReadyFor === 'function' && ble._bleReadyFor(nx) && ok('ble')) out.push('ble'); } catch (e) {}
  try { var p2 = ble.calls && ble.calls.p2p; if (p2 && typeof p2.ready === 'function' && p2.ready(nx) && ok('p2p')) out.push('p2p'); } catch (e) {}
  try {
    var net = ble.net;
    if (net && typeof net.canReach === 'function' && (typeof ble._netLlego === 'function' ? ble._netLlego(nx) : net.canReach(nx)) && ok('net')) out.push(typeof net.gwOnly === 'function' && net.gwOnly() ? 'gw' : 'net');
  } catch (e) {}
  try { var wd = ble.wifiDirect; if (wd && typeof wd.supported === 'function' && wd.supported() && !(typeof wd._peerOff === 'function' && wd._peerOff(nx))) out.push('wd'); } catch (e) {}
  return out;
};
CalidadLive.prototype._avisar = function(nx, carril, rango, now, respuesta, siempre) {
  var ble = this.ble, self = this;
  this._cqAt = this._cqAt || {}; this._cqDicho = this._cqDicho || {};
  var k = nx + '|' + carril;
  // 06-12 (auditoría, hallazgo 2): la pausa de 10 s no frena un rango DISTINTO del último que le dije (antes: si le había contestado «m»
  // hacía < 10 s y yo pasaba a «b», no se lo decía y él seguía con mi «m» 2 min: el Wi-Fi no volvía aunque los dos lo midieran bueno).
  // siempre: el «ya no está malo» (06-12) sale aunque sea el mismo rango
  if (this._cqEspera(nx, carril, rango, now)) return; // F-210
  if (!siempre && rango !== 'm' && this._cqAt[k] && now - this._cqAt[k] < CQ_GAP_MS && this._cqDicho[k] === rango) return;
  this._cqAt[k] = now; this._cqDicho[k] = rango;
  var me = _nid(ble.localNexoId);
  if (!me || typeof ble._sendMessageNative !== 'function') return;
  var obj = JSON.stringify({ type: 'cq', v: 1, ts: Date.now(), from: me, c: carril, r: rango, alt: this.misCaminos(nx), re: respuesta ? 1 : 0, e: this.miEst() }); // P1: + mi estado
  var devs = [];
  try { if (ble.lan && ble.lan.canReach(nx)) devs.push('lan:' + nx); } catch (e) {}
  try { var bt = typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null; if (bt) devs.push(bt); } catch (e) {}
  try { if (ble.net && (typeof ble._netLlego === 'function' ? ble._netLlego(nx) : ble.net.canReach(nx))) devs.push('net:' + nx); } catch (e) {}
  devs.forEach(function(d) { try { var pr = ble._sendMessageNative(d, obj, null); if (pr && pr.catch) pr.catch(function() {}); } catch (e) {} });
  if (devs.length) console.log('[CALIDAD] aviso a ' + nx + ': ' + carril + '=' + rango + (respuesta ? ' (respuesta)' : '') + ' por ' + devs.length + ' camino(s)');
};
// F-210 (dueño 27-12: 42 de 63 avisos eran para apps dormidas, por todos los caminos): a una app dormida no le sirve; al despertar se le dice cómo
// están AHORA los caminos que cambiaron, una vez (_appDespierta, ble_freno.js)
CalidadLive.prototype._cqEspera = function(nx, carril, rango, now) {
  if (typeof this.ble._appDuerme !== 'function' || !this.ble._appDuerme(nx)) return false;
  var d = this._cqDebe = this._cqDebe || {};
  (d[nx] = d[nx] || {})[carril] = { r: rango, at: now };
  return true;
};
CalidadLive.prototype.despierta = function(nx) {
  var d = this._cqDebe && this._cqDebe[nx], self = this, now = Date.now();
  if (!d) return;
  delete this._cqDebe[nx];
  Object.keys(d).forEach(function(c) { var r = self.c.rango(nx, c) || (now - d[c].at < CQ_VIGENTE_MS ? d[c].r : null); if (r) self._avisar(nx, c, r, now, false, true); });
};
// Llegó su «cq». `deviceId` dice por dónde: solo vale si ese camino es de quien dice ser (enlace comprobado / Wi-Fi / internet cifrado).
CalidadLive.prototype.onPeer = function(p, deviceId) {
  if (!p || p.type !== 'cq') return false;
  var ble = this.ble, d = String(deviceId || ''), nx = '';
  if (/^lan:/i.test(d) || /^net:/i.test(d)) nx = _nid(d.slice(4));
  else { try { nx = _nid((ble._macToNexoId && ble._macToNexoId.get(_normMac(d))) || ''); } catch (e) {} }
  var from = _nid(p.from);
  if (!nx || (from && from !== nx)) return true;
  if (p.ts && Math.abs(Date.now() - Number(p.ts)) > 300000) return true; // viejo (guardado en un relé): ya no dice nada de ahora
  // P7e (10-12, diag. 3278): el mismo aviso sale por 2–3 caminos a la vez (Wi-Fi, Bluetooth, internet) con el MISMO ts; cada copia
  // repetía «me dice …», la respuesta y el cambio de camino. Se atiende la primera copia; las demás se descartan por (ts, camino, rango, estado): dos avisos distintos en el mismo ms no son copia.
  if (p.ts) {
    var dk = nx + '|' + p.ts + '|' + p.c + '|' + p.r + '|' + (p.re ? 1 : 0) + '|' + (p.e ? JSON.stringify(p.e) : ''), vis = this._cqVisto || (this._cqVisto = new Map());
    if (vis.has(dk)) return true;
    vis.set(dk, 1); if (vis.size > 200) vis.delete(vis.keys().next().value);
  }
  if (p.e) this._guardaEst(nx, p.e, _carrilDe(d));                   // P1: su estado (internet, enlaces, puente, Wi-Fi Direct)
  if (p.c === undefined && p.r === undefined) { if (p.e && !p.re) this.avisarEst(nx, true); return true; } // P1: «cq» solo de estado
  if (!AVISA[p.c] || !/^[bim]$/.test(String(p.r))) return true;
  var alt = Array.isArray(p.alt) ? p.alt.filter(function(x) { return typeof x === 'string' && x.length < 8; }).slice(0, 8) : [];
  this.peer = this.peer || new Map();
  var e = this.peer.get(nx) || { r: {}, alt: null, at: 0 }, now = Date.now();
  e.r[p.c] = { r: p.r, at: now }; e.alt = alt; e.at = now;
  this.peer.set(nx, e);
  if ((p.r === 'i' || p.r === 'm') && p.c !== 'net' && p.c !== 'p2p') this._acelerar(nx, p.c, now); // F5 e2: su aviso adelanta MIS lecturas; no decide mi rango
  if (p.c === 'ble' && this._enPruebaBle(nx)) this._finPrueba(nx, 'lo mide él (' + p.r + ')');
  console.log('[CALIDAD] ' + nx + ' me dice: ' + p.c + '=' + p.r + ' (tiene ' + (alt.join(',') || 'nada') + ')');
  // Contesto UNA vez con lo mío del mismo camino (así los dos saben las alternativas del otro)
  // 06-12 (auditoría, hallazgo 2): contesto con MI rango, no con el peor de los dos: devolverle su propio «m» lo dejaba en malo aunque su
  // medida mejorara (cada uno se quedaba con el eco del otro). El efectivo (peor de los dos) lo calcula cada uno con lo suyo y lo del otro.
  if (!p.re) this._avisar(nx, p.c, this.c.rango(nx, p.c) || 'b', now, true);
  this._recalc(nx);
  this._actuar(nx, p.c, null, now); // E3: él lo ve flojo/malo → yo también preparo y, en malo, cambio
  return true;
};
// ---- P1 (COORDINACION_CAMINOS §3 y §11): el estado compacto «est» de cada teléfono, para que los dos sepan del otro lo que hoy no
// saben: internet (i: w Wi-Fi · d datos · p prestado por un puente · - ninguno), enlaces Bluetooth listos (l; L = el tope, cuando la
// foto del nativo lo diga), si puede hacer de puente (g), si tiene Wi-Fi Direct ocupado (wd) y la batería (b baja < 15 % sin cargar,
// z cargando; P1b, de navigator.getBattery; sin ella AUSENTE = «no sé»). Viaja en el «cq» (campo e) al cambiar de rango y una vez al quedar listo un enlace
// (avisarEst, desde el saludo del enlace); quien no lo entiende lo ignora. En P1 NO cambia ninguna decisión (eso es P3): se guarda
// (vigente 5 min) y se ve en el diagnóstico, para medir con teléfonos reales qué tan seguido el otro está lleno o sin internet.
var EST_VIGENTE_MS = 300000, EST_GAP_MS = 10000;
CalidadLive.prototype.miEst = function() {
  var ble = this.ble, e = { v: 1, i: '-', l: 0, g: 0, wd: 0, t: Date.now() };
  try {
    var net = ble.net, real = net && typeof net._realOpenCount === 'function' ? net._realOpenCount() : 0;
    if (real > 0) e.i = net.wifi ? 'w' : 'd';
    else if (net && typeof net.gwOnly === 'function' && net.gwOnly()) e.i = 'p';
    var gw = net && net.gw;
    e.g = real > 0 && !(typeof window !== 'undefined' && window.NEXO_GW === false) ? 1 : 0;
    if (gw && typeof gw.wdAny === 'function' && gw.wdAny()) e.wd = 1;
  } catch (er) {}
  try {
    var n = 0, cap = 0;
    if (ble._linkView && typeof ble._linkView.forEach === 'function') ble._linkView.forEach(function(s) {
      (Array.isArray(s && s.all) ? s.all : []).forEach(function(t) { if (String(t).split('|')[1] === 'LISTO') n++; });
      if (s && Number(s.cap) > 0) cap = Number(s.cap);
    });
    e.l = n; if (cap) e.L = cap;
  } catch (er) {}
  // 06-12: «busy» de wifi_direct.js es un booleano (getter del turno), no una función: con typeof === 'function' nunca se marcaba
  try { var wdx = ble.wifiDirect, wb = wdx && wdx.busy; if (!e.wd && (typeof wb === 'function' ? wb.call(wdx) : wb === true)) e.wd = 1; } catch (er) {}
  var bat = this._bat;
  if (bat && bat.level >= 0 && bat.level <= 1) { e.b = bat.level < 0.15 && !bat.charging ? 1 : 0; e.z = bat.charging ? 1 : 0; if (e.b) e.g = 0; } // P1b
  return e;
};
// P3 (COORDINACION_CAMINOS §5, 03-12): la regla común con los «est» de los dos. 07-12 (C1): vive en el módulo del mando único
// (src/core/ruta/elegir.js, con «él prestado» de AREAS 🔴 3); aquí solo se re-exporta para quien la importaba de aquí.
export { EST_CAP, estLleno, reglaP3 } from '../core/ruta/elegir.js';
// Pura (prueba calidad.js): ¿es un «est» bien formado? → el est limpio o null. Fuera de rango o raro se tira entero.
export function estValido(e, now) {
  if (!e || typeof e !== 'object' || e.v !== 1 || ['w', 'd', 'p', '-'].indexOf(e.i) < 0) return null;
  var l = Number(e.l), L = e.L === undefined ? undefined : Number(e.L), t = Number(e.t);
  if (!(l >= 0 && l <= 10) || (L !== undefined && !(L >= l && L <= 10))) return null;
  if (!(t > 0) || Math.abs((now || Date.now()) - t) > EST_VIGENTE_MS) return null;
  var out = { v: 1, i: e.i, l: Math.round(l), t: t };
  if (L !== undefined) out.L = Math.round(L);
  for (var k of ['b', 'z', 'g', 'wd']) { if (e[k] === undefined) continue; if (e[k] !== 0 && e[k] !== 1) return null; out[k] = e[k]; }
  return out;
}
CalidadLive.prototype._guardaEst = function(nx, e, via) {
  var ok = estValido(e, Date.now());
  if (!ok) { console.log('[CALIDAD] ' + nx + ': estado no válido, se ignora'); return false; }
  this._est = this._est || new Map();
  var prev = this._est.get(nx);
  this._est.set(nx, { e: ok, at: Date.now(), via: via || '?' });
  if (!prev || estTxt(prev.e) !== estTxt(ok)) console.log('[CALIDAD] ' + nx + ' está: ' + estTxt(ok) + ' (por ' + (via || '?') + ')');
  this._estAlNativo(nx, ok);
  return true;
};
// P3 gemelo (EstRegla.kt): lo que decide la regla (lleno, batería baja, internet prestado) pasa al nativo para la bandeja que llama por Bluetooth SIN la app.
// Solo si cambió o cada 2 min (el nativo lo olvida a los 5, como estDe).
CalidadLive.prototype._estAlNativo = function(nx, e) {
  try {
    var pl = this.ble && this.ble.nativePlugin; if (!pl || typeof pl.setPeerEst !== 'function') return;
    var k = (e.l || 0) + '/' + (e.L || 0) + '/' + (e.b || 0) + '/' + (e.i || ''), m = this._estNat || (this._estNat = new Map()), p = m.get(nx);
    if (p && p.k === k && Date.now() - p.at < 120000) return;
    m.set(nx, { k: k, at: Date.now() }); if (m.size > 300) m.delete(m.keys().next().value);
    var r = pl.setPeerEst({ nx: nx, l: e.l || 0, L: e.L || 0, b: e.b || 0, i: e.i || '' }); if (r && typeof r.catch === 'function') r.catch(function() {}); // i: 🔴 3 prestado
  } catch (eN) {}
};
// El «est» vigente del otro (≤ 5 min) o null
CalidadLive.prototype.estDe = function(nx) {
  var x = this._est && this._est.get(_nid(nx));
  return x && Date.now() - x.at < EST_VIGENTE_MS ? x.e : null;
};
// Mi estado al otro en un «cq» solo de estado (al quedar listo un enlace; respuesta: una vez). Tope: uno cada 10 s por contacto.
CalidadLive.prototype.avisarEst = function(nx, respuesta, urgente) {
  var ble = this.ble, now = Date.now();
  nx = _nid(nx);
  this._estAt = this._estAt || {}; this._estSent = this._estSent || {};
  if (!nx || (!urgente && this._estAt[nx] && now - this._estAt[nx] < EST_GAP_MS)) return false;
  if (typeof ble._appDuerme === 'function' && ble._appDuerme(nx)) return false; // F-210: _estCambio lo vuelve a intentar
  var me = _nid(ble.localNexoId);
  if (!me || typeof ble._sendMessageNative !== 'function') return false;
  var dev = null;
  try { dev = typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null; } catch (er) {}
  try { if (!dev && ble.lan && ble.lan.canReach(nx)) dev = 'lan:' + nx; } catch (er) {}
  try { if (!dev && ble.net && (typeof ble._netLlego === 'function' ? ble._netLlego(nx) : ble.net.canReach(nx))) dev = 'net:' + nx; } catch (er) {}
  if (!dev) return false;
  var e = this.miEst();
  this._estAt[nx] = now; this._estSent[nx] = _estFirma(e);
  var obj = JSON.stringify({ type: 'cq', v: 1, ts: now, from: me, e: e, re: respuesta ? 1 : 0 });
  try { var pr = ble._sendMessageNative(dev, obj, null); if (pr && pr.catch) pr.catch(function() {}); } catch (er) { return false; }
  return true;
};
// P2 (COORDINACION_CAMINOS §4 N1): si MI estado cambia en lo que importa (internet, puente, Wi-Fi Direct, batería, lleno), se lo digo
// a quien ya lo sabía (le mandé mi estado en los últimos 30 min y tengo camino con él) en el siguiente paso del reloj (≤ 5 s). Tope:
// uno cada 10 s por contacto, salvo lo urgente (me quedo sin internet, me lleno o se me acaba la batería): eso sale ya.
// Va en un «cq» de estado y no pegado a cada acuse: así no se toca el formato de los acuses y el Bluetooth lento no paga nada si no cambia.
function _estFirma(e) { return [e.i, e.g || 0, e.wd || 0, e.b === undefined ? '?' : e.b, e.z === undefined ? '?' : e.z, e.L && e.l >= e.L ? 'lleno' : ''].join(','); }
CalidadLive.prototype._estCambio = function(now) {
  if (!this._estSent) return 0;
  var e = this.miEst(), f = _estFirma(e), self = this, n = 0;
  var urg = e.i === '-' || e.b === 1 || (e.L && e.l >= e.L);
  Object.keys(this._estSent).forEach(function(nx) {
    if (self._estSent[nx] === f) return;
    if (now - (self._estAt[nx] || 0) > 1800000) { delete self._estSent[nx]; return; } // ya no estamos en contacto
    if (self.avisarEst(nx, false, urg)) n++;
  });
  if (n) console.log('[CALIDAD] mi estado cambió (' + estTxt(e) + '): avisado a ' + n + ' contacto(s)' + (urg ? ' (urgente)' : ''));
  return n;
};
// «internet prestado · 5/6 enlaces · puede ser puente · Wi-Fi Direct ocupado · batería baja»
export function estTxt(e) {
  if (!e) return '';
  var p = [{ w: 'internet por Wi-Fi', d: 'internet por datos', p: 'internet prestado', '-': 'sin internet' }[e.i] || '?'];
  p.push(e.l + (e.L ? '/' + e.L : '') + ' enlaces BT');
  if (e.g) p.push('puede ser puente');
  if (e.wd) p.push('Wi-Fi Direct ocupado');
  if (e.b) p.push('batería baja');
  if (e.z) p.push('cargando');
  return p.join(' · ');
}

// F5 (diseño APR+CONF 15-12): el rango con el que DECIDO un camino es SOLO mi medida (QUIC RFC 9000 §9, ICE RFC 7675: cada lado decide con
// sus propias comprobaciones). Lo que me dice el par (vigente 2 min) es una PISTA: marca el camino «dudoso» y acelera mi sonda, nunca cambia
// el camino por sí sola (antes el «m» ajeno mandaba aunque yo midiera bueno y podía poner internet de pago delante de uno gratis).
// op.sinPrueba (diag 3302): sin contar la prueba del Bluetooth (elegir() la recibe aparte y no la confunde con un MALO medido)
CalidadLive.prototype.rangoDe = function(nx, carril, op) {
  if (carril === 'ble' && !(op && op.sinPrueba) && this._enPruebaBle(nx)) return 'm';
  return this.c.rango(nx, carril);
};
// La pista del par ('b'|'i'|'m'|null): su último aviso vigente de ese camino, si no lo desmiente mi medida posterior
CalidadLive.prototype.pistaDe = function(nx, carril) {
  var e = this.peer && this.peer.get(nx), suyo = null;
  if (e && e.r[carril] && Date.now() - e.r[carril].at < CQ_VIGENTE_MS) suyo = e.r[carril].r;
  // E3: lo que me dijo de un enlace que luego se cayó y volvió (mi medida empezó después) ya no cuenta: si no, un «malo» viejo
  // haría saltarse el enlace nuevo hasta 2 min. Mi reloj y el suyo no se mezclan: los dos `at` son de este teléfono.
  // Igual si el enlace de ese camino se (re)abrió después de su aviso (Wi-Fi que vuelve antes de mi primera lectura: 3022 W5).
  var t0 = this.c.desde(nx, carril), up = this._enlaceDesde(nx, carril);
  if (suyo && ((t0 != null && e.r[carril].at < t0) || (up != null && e.r[carril].at < up))) suyo = null;
  // 05-12 (diag. S24 3224 09:53): un acuse rápido por ese Bluetooth DESPUÉS de su aviso es medida mía de ahora: su «malo» ya no cuenta
  // (el Vivo dijo «ble=m» al reconectar y todo fue por internet 2 min con el texto entregado por Bluetooth en 209 ms). Uno nuevo, sí.
  var okb = carril === 'ble' && this._okBle && this._okBle.get(_nid(nx));
  if (suyo && okb && okb > e.r[carril].at) suyo = null;
  return suyo;
};
// Para mostrar (cabecera): el peor entre mi medida y la pista del par = «dudoso» (amarillo); NO decide caminos
CalidadLive.prototype.rangoVisible = function(nx, carril) { return peor(this.rangoDe(nx, carril), this.pistaDe(nx, carril)); };
// Acuse que volvió rápido por el Bluetooth de ese contacto (ble_ack_bt._btRttNote): el enlace funciona de verdad ahora
CalidadLive.prototype.okBle = function(nx, ms) {
  nx = _nid(nx); if (!nx) return;
  var e = this.peer && this.peer.get(nx), sm = e && e.r.ble, antes = sm && sm.r === 'm' && Date.now() - sm.at < CQ_VIGENTE_MS && this.rangoDe(nx, 'ble') === 'm';
  (this._okBle || (this._okBle = new Map())).set(nx, Date.now());
  if (antes && this.rangoDe(nx, 'ble') !== 'm') { console.log('[CALIDAD] ' + nx + ': él dijo ble=m, pero el acuse por Bluetooth volvió en ' + (ms || '?') + ' ms: sigo por Bluetooth'); this._recalc(nx); } // i18n-ok: registro
};
// Desde cuándo está listo el enlace de ese camino con él (el `since` que ponen _lanUp/_netUp y el Bluetooth al quedar listo)
// ¿El Bluetooth con él volvió tras caerse y aún no tiene su primera señal? (solo con el enlace listo: sin enlace no hay nada que frenar)
CalidadLive.prototype._enPruebaBle = function(nx) {
  var pb = this._prueba && this._prueba.get(_nid(nx));
  if (!pb) return false;
  try { return !!(typeof this.ble._bleReadyFor === 'function' && this.ble._bleReadyFor(_nid(nx))); } catch (e) { return false; }
};
CalidadLive.prototype._finPrueba = function(nx, por) {
  if (!this._prueba || !this._prueba.has(nx)) return;
  this._prueba.delete(nx);
  console.log('[CALIDAD] ' + nx + ' ble de vuelta tras caerse: ' + por); // i18n-ok: registro
  try { if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nexo:camino', { detail: { nexoId: nx } })); } catch (e) {} // F-3b: el Bluetooth pasa a ser el de mandar
};
CalidadLive.prototype._enlaceDesde = function(nx, carril) {
  var ble = this.ble, key = null;
  try {
    if (carril === 'lan') key = _normMac('lan:' + nx);
    else if (carril === 'net') key = _normMac('net:' + nx);
    else if (carril === 'ble' && typeof ble._bleReadyFor === 'function') key = ble._bleReadyFor(nx);
    var st = key && ble._deviceStates && ble._deviceStates.get(key);
    return st && typeof st.since === 'number' ? st.since : null;
  } catch (e) { return null; }
};
// ¿Hay que avisar al usuario? Solo si NINGÚN camino medido con él está bueno. → null | { carril, alt }
CalidadLive.prototype.aviso = function(nx) {
  nx = _nid(nx);
  var self = this, medidos = [], bueno = false;
  ['lan', 'ble', 'p2p', 'net'].forEach(function(c) { var r = self.rangoDe(nx, c); if (r) { medidos.push({ c: c, r: r }); if (r === 'b') bueno = true; } });
  if (!medidos.length || bueno) return null;
  var malo = medidos.filter(function(m) { return m.r === 'm'; })[0] || medidos[0];
  var e = this.peer && this.peer.get(nx), suyas = e && Date.now() - e.at < CQ_VIGENTE_MS ? e.alt : null;
  var mias = this.misCaminos(nx).filter(function(c) { var r = self.rangoDe(nx, c); return r !== 'm' && r !== 'i'; });
  return { carril: malo.c, alt: alternativa(mias, suyas, malo.c) };
};
// 01-12 (diagnóstico de TRANSPORTE, plan §4): por contacto, el rango de cada camino medido (el mío / el que me dijo él), la
// alternativa que ya está preparada si hace falta y cuántas veces cambió de rango en esta sesión. name(nx) → «…1234 (Nombre)».
var _RW = { b: 'bueno', i: 'intermedio', m: 'MALO' };
CalidadLive.prototype.diagLineas = function(name) {
  var self = this, nxs = {}, out = [];
  try { this.c.m.forEach(function(v, k) { var nx = String(k).split('|')[0]; if (/^nx[0-9a-z]{8}$/.test(nx)) nxs[nx] = 1; }); } catch (e) {}
  if (this.peer) this.peer.forEach(function(v, nx) { nxs[nx] = 1; });
  if (this._est) this._est.forEach(function(v, nx) { nxs[nx] = 1; }); // P1
  Object.keys(nxs).slice(0, 30).forEach(function(nx) {
    var cs = [], e = self.peer && self.peer.get(nx);
    ['ble', 'lan', 'p2p', 'net'].forEach(function(c) {
      var mio = self.c.rango(nx, c), suyo = e && e.r[c] && Date.now() - e.r[c].at < CQ_VIGENTE_MS ? e.r[c].r : null;
      if (mio || suyo) cs.push(c + '=' + (_RW[peor(mio, suyo)] || '?') + (suyo && suyo !== mio ? ' (yo ' + (_RW[mio] || '—') + ', él ' + _RW[suyo] + ')' : ''));
    });
    var est = self.estDe(nx); // P1: lo que me dijo de él (internet, enlaces, puente)
    if (!cs.length && !est) return;
    var a = null; try { a = self.aviso(nx); } catch (e2) {}
    out.push('  ≈ ' + (name ? name(nx) : nx) + ': ' + cs.join(', ') + (a ? ' · ⚠ sin camino bueno: alternativa ' + (a.alt || 'NINGUNA') : '') +
      ' · cambios de rango ' + ((self._nCambios && self._nCambios[nx]) || 0) + ' · cambios de camino ' + ((self._nSwitch && self._nSwitch[nx]) || 0) +
      (est ? ' · él: ' + estTxt(est) : '')); // i18n-ok: texto del diagnóstico
  });
  return out;
};
CalidadLive.prototype._recalc = function(nx) {
  this._av = this._av || {};
  var a = this.aviso(nx), k = a ? a.carril + '|' + (a.alt || '') : '';
  if ((this._av[nx] || '') === k) return;
  this._av[nx] = k;
  console.log('[CALIDAD] ' + nx + ': ' + (a ? 'mala conexión por ' + a.carril + (a.alt ? ', alternativa ' + a.alt : ', SIN alternativa') : 'sin aviso'));
  try { if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nexo:calidad', { detail: { nx: nx } })); } catch (e) {}
};

// Evento nativo: { deviceId, rssi, media, pend10 (décimas de dB por 10 s), n }
// El otro perdió el Wi-Fi, aquí no se supo, y ya volvió con una conexión nueva (comprobada): lo que se midió era de la conexión muerta. Se empieza de
// cero, como ya hace el teléfono que sí lo vio caer. Sin esto, 8 lecturas buenas (~38 s) antes de que la llamada volviera al Wi-Fi con su video
CalidadLive.prototype.renace = function(nx, carril) {
  nx = _nid(nx); if (this.rangoDe(nx, carril) !== 'b') console.log('[CALIDAD] ' + nx + ' ' + carril + ': conexión nueva tras un rato callada, se mide de cero'); // i18n-ok: registro
  this.c.olvidar(nx, carril); this._recalc(nx);
};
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
CalidadLive.prototype.llamadaFin = function(nx) { this.c.olvidar(_nid(nx), 'llamada'); this.c.olvidar(_nid(nx), 'p2p'); this._recalc(_nid(nx)); };
// Conexión directa por internet (WebRTC) en llamada: ida y vuelta del par de candidatos, como mucho cada 5 s por contacto
CalidadLive.prototype.p2p = function(nx, p2p, now) {
  nx = _nid(nx); var self = this;
  if (!nx || !p2p || typeof p2p.rtt !== 'function') return;
  this._p2pAt = this._p2pAt || {};
  if (this._p2pAt[nx] != null && now - this._p2pAt[nx] < TICK_MS) return;
  this._p2pAt[nx] = now;
  p2p.rtt(nx).then(function(ms) { if (typeof ms === 'number') self._anotar(nx, 'p2p', { rtt: ms }, Date.now()); }).catch(function() {});
};

// F5 etapa 2: la pista del par («i»/«m») acelera mi medida propia: lecturas cada 1 s durante 10 s (en vez de cada 5 s) para que MI
// medida confirme o descarte rápido. Tope: 1 ráfaga por (par, camino) cada 60 s (100 «m» seguidos = 1 sola ráfaga). Nunca cambia camino ni rango.
var RAFAGA_MS = 10000, RAFAGA_TOPE_MS = 60000, RAFAGA_TICK_MS = 1000;
CalidadLive.prototype._acelerar = function(nx, carril, now) {
  var m = this._rafaga || (this._rafaga = new Map()), k = nx + '|' + carril, ini = m.get(k);
  if (ini != null && now - ini < RAFAGA_TOPE_MS) return false;
  m.set(k, now); if (m.size > 200) m.delete(m.keys().next().value);
  this._rafagas = (this._rafagas || 0) + 1;
  // UNA sola ráfaga global: varios pares con «m» solo alargan su fin (un tick de 1 s lee a todos), no abren un temporizador por par
  var self = this;
  this._rafFin = Math.max(this._rafFin || 0, now + RAFAGA_MS);
  if (this._rafTimer) return true;
  var t = this._rafTimer = setInterval(function() {
    var n = Date.now();
    if (n >= self._rafFin) { clearInterval(t); self._rafTimer = null; return; }
    self._rafTicks = (self._rafTicks || 0) + 1;
    try { self.tick(n); } catch (e) {}
  }, RAFAGA_TICK_MS);
  if (t && t.unref) t.unref();
  return true;
};
CalidadLive.prototype.tick = function(now) {
  var ble = this.ble, self = this, vistos = {};
  try { this._estCambio(now); } catch (e) {} // P2
  // el JS estuvo parado (app detrás). UNA ventana de gracia por vuelta: si las lecturas SIGUEN llegando lentas (temporizadores frenados,
  // sostenido) no es otra vuelta y no se renueva; si no, un Wi-Fi mudo con la app detrás no contaría nunca (revisión de F-17 S3).
  var lento = !!this._tickAt && now - this._tickAt > 2 * TICK_MS;
  // F-17b: la vuelta se mira aquí (de oculta a la vista), sin depender del aviso de visibilidad. Con la app detrás, una gracia al empezar a ir
  // lento y no otra en cada tanda de lentas y rápidas mezcladas (temporizadores frenados y una ráfaga) hasta pasado GRACIA_DETRAS_MS.
  var detras = typeof document !== 'undefined' && !!document && document.visibilityState === 'hidden', vuelve = !!this._tickDetras && !detras;
  if (vuelve || (lento && !this._tickLento && !(detras && this._graciaDetrasAt && now >= this._graciaDetrasAt && now - this._graciaDetrasAt < GRACIA_DETRAS_MS))) {
    this._despertoAt = now; this._graciaDetrasAt = detras ? now : 0;
  }
  this._tickDetras = detras;
  this._tickLento = lento;
  this._tickAt = now;
  var vueltaAt = Math.max((ble.net && ble.net._backAt) || 0, this._despertoAt || 0), recienVuelto = vueltaAt > 0 && now >= vueltaAt && now - vueltaAt < VUELTA_GRACIA_MS;
  // Bluetooth: solo con el enlace LISTO; si estaba medido y ya no lo está → caído (una vez) y se olvida
  try {
    if (ble._linkView) ble._linkView.forEach(function(s, nx) {
      nx = _nid(nx);
      if (!s || s.state !== 'LISTO') return;
      if (/^a:/.test(nx)) return; // 03-12: enlace de PASO anónimo del puente (aún sin NEXO ID): no es un contacto; al soltarlo «sin uso» salía «ble b→m (caído)»
      vistos[nx] = 1;
      var r = self.rssi.get(nx), sen = { rtt: typeof s.rttMs === 'number' ? s.rttMs : -1 };
      if (r && now - r.at < RSSI_VIGENTE_MS) { sen.rssi = r.media; sen.pend = r.pend; }
      try { // F5 e4 (diag 3224): mi «b» pero lo enviado por ese Bluetooth sigue sin ✓ pasado sinAckMs → intermedio propio
        var bt = typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null, sa = bt && typeof ble._bleSinAvanceMs === 'function' ? ble._bleSinAvanceMs(bt) : null;
        if (sa != null && sa > sinAckMs()) sen.sinAck = true;
      } catch (e) {}
      var pq = self.perd && self.perd.get(nx);
      if (pq && now - pq.at < 60000) sen.perdida = pq.f;
      var pb = self._prueba && self._prueba.get(nx);
      if (pb) {
        if (!pb.listo) pb.listo = now;
        if (sen.rssi == null && now - pb.listo < PRUEBA_SIN_RSSI_MS) {
          if (!pb.dicho) { pb.dicho = 1; console.log('[CALIDAD] ' + nx + ' ble volvió tras caerse: espero su primera señal antes de usarlo (si hay otro camino)'); } // i18n-ok: registro
          return; // sin lectura: la 1.ª con RSSI fija el rango al momento (el camino se olvidó al caer)
        }
        self._finPrueba(nx, sen.rssi != null ? 'primera señal ' + sen.rssi + ' dBm' : 'sin RSSI en 30 s (servidor GATT): uso lo que hay'); // i18n-ok: registro
      }
      self._anotar(nx, 'ble', sen, now);
    });
  } catch (e) {}
  this.c.foto().forEach(function(f) {
    if (f.carril === 'ble' && !vistos[f.nx]) {
      self._anotar(f.nx, 'ble', { caido: true }, now); self.c.olvidar(f.nx, 'ble'); self.rssi.delete(f.nx);
      (self._prueba = self._prueba || new Map()).set(f.nx, { caida: now, listo: 0 });
      self._recalc(f.nx);
    }
  });
  if (this._prueba) this._prueba.forEach(function(pb, nx) {
    if (vistos[nx]) return;
    if (now - pb.caida > PRUEBA_MAX_MS) self._prueba.delete(nx);
    else if (pb.listo) { pb.caida = now; pb.listo = 0; pb.dicho = 0; } // se volvió a caer aún en prueba: la espera empieza de nuevo
  });
  // Wi-Fi local
  try {
    var lan = ble.lan, conLan = {};
    if (lan && lan.links && typeof lan.quality === 'function') lan.links.forEach(function(l, nx) {
      nx = _nid(nx); var q = lan.quality(nx);
      // 06-12 (hallazgo 2): la señal FILTRADA de lan.js (sin la ida y vuelta inflada por un archivo en vuelo, 2975): una sola medida
      var sg = typeof lan.senal === 'function' ? lan.senal(nx) : null;
      if (q && q.up) {
        conLan[nx] = 1;
        var sl = sg ? { rtt: sg.rtt, idle: sg.idle } : { rtt: q.rtt, idle: q.idle };
        if (recienVuelto && !(sl.rtt >= 0)) return; // F-17 S3: recién vuelto y sin latido nuevo: no es una lectura
        self._anotar(nx, 'lan', sl, now);
      }
    });
    this.c.foto().forEach(function(f) {
      // (a)(5) 15-12 (diag 3448): un parpadeo de unos segundos del enlace Wi-Fi no es «caído»: se espera LAN_CAIDO_HOLD_MS (tope) antes
      if (f.carril === 'lan' && !conLan[f.nx]) {
        var fu = self._lanFuera = self._lanFuera || {};
        if (!fu[f.nx]) fu[f.nx] = now;
        if (now - fu[f.nx] < LAN_CAIDO_HOLD_MS) return;
        delete fu[f.nx];
        self._anotar(f.nx, 'lan', { caido: true }, now); self.c.olvidar(f.nx, 'lan'); self._recalc(f.nx);
      }
    });
    if (self._lanFuera) Object.keys(self._lanFuera).forEach(function(k) { if (conLan[k]) delete self._lanFuera[k]; });
  } catch (e) {}
  // Internet (relés), por contacto (E1b): el mejor tiempo al OK entre los relés donde ÉL lee (su anuncio) o, sin anuncio, los míos
  try {
    var net = ble.net, conNet = {};
    if (net && net.peers && typeof net.canReach === 'function') net.peers.forEach(function(p, nx) {
      nx = _nid(nx);
      if (!(typeof ble._netLlego === 'function' ? ble._netLlego(nx) : net.canReach(nx))) return;
      conNet[nx] = 1;
      var urls = (typeof net.peerReads === 'function' && net.peerReads(nx)) || (typeof net.relayUrls === 'function' ? net.relayUrls() : []);
      var pts = net._puntos || {}, best = null;
      (urls || []).forEach(function(u) { var st = pts[u]; if (st && st.ok > 0 && st.tOk > 0 && (best === null || st.tOk < best)) best = st.tOk; });
      if (best !== null) self._anotar(nx, 'net', { okMs: best }, now);
    });
    // 06-12 (diag. S24 3218 14:02 y manual 3226 18:44): sin relés por un momento (cambio de red, vuelven en ~1 s) no es que el camino con
    // NADIE haya caído: mientras net_relays espera a que vuelvan (reconnecting) no se marca «caído» ni se avisa «net=m» a cada contacto
    var netEspera = !!(net && typeof net.reconnecting === 'function' && net.reconnecting());
    if (!netEspera) this.c.foto().forEach(function(f) {
      if (f.carril === 'net' && !conNet[f.nx]) { self._anotar(f.nx, 'net', { caido: true }, now); self.c.olvidar(f.nx, 'net'); self._recalc(f.nx); }
    });
  } catch (e) {}
  if (!(ble.net && ble.net._oida)) this._vigilarCamino(now); // F-212: con las conexiones sueltas no hay cambio de camino que contar
  if (now - this._resumenAt >= RESUMEN_MS) {
    this._resumenAt = now;
    var f = this.c.foto();
    if (f.length) console.log('[CALIDAD] resumen ' + f.map(function(x) { return x.nx + ':' + x.carril + '=' + x.rango; }).join(' '));
  }
};

// ---- 02-12 (dueño): diagnóstico AUTOMÁTICO en cada CAMBIO DE CAMINO ----
// «Que lleguen solos los diagnósticos cuando hay un cambio de conexión, ya con el material que necesitas» (para afinar los umbrales
// de E3 y la auditoría de caminos con pruebas reales). Cada 5 s se mira, por contacto, por dónde saldría AHORA un texto (el mismo
// resolvedor que usa el envío, solo si hay algún camino listo; si no, «ninguno»). Si cambia: `[CAMINO] <nx> <de>→<a>` en el registro
// y, CAMINO_ESPERA_MS después (para que el diagnóstico traiga también cómo terminó: si se reenvió lo pendiente, si volvió…), un
// diagnóstico automático «cambio_camino» con la secuencia de ese rato (p. ej. «lan→ninguno→ble»). Los límites van en su propio carril
// (autodiag.js CAM_*). Lo primero que se ve de un contacto (al arrancar) no cuenta como cambio.
var CAMINO_ESPERA_MS = 45000, ALTA_GRACIA_MS = 60000, REABRE_MS = 20000;
// Rango de cada camino en el orden de un texto (elegir(): Wi-Fi > Bluetooth > internet/puente > ninguno)
var RANGO_CAM = { ninguno: 0, puente: 1, net: 1, ble: 2, lan: 3 };
function soloSube(seq) { for (var i = 1; i < seq.length; i++) if ((RANGO_CAM[seq[i]] || 0) <= (RANGO_CAM[seq[i - 1]] || 0)) return false; return seq.length > 1; }
// Cuándo se agregó (el aviso de esta sesión o, si no, `addedAt` del contacto guardado)
CalidadLive.prototype._altaDe = function(nx) {
  var t = (this._altaAt && this._altaAt.get(nx)) || 0;
  if (t) return t;
  try { var cs = this.ble && typeof this.ble.getBLEContacts === 'function' ? this.ble.getBLEContacts() : []; for (var i = 0; i < cs.length; i++) if (_nid(cs[i].nexoId || cs[i].deviceUUID) === nx) return cs[i].addedAt || 0; } catch (e) {}
  return 0;
};
CalidadLive.prototype.caminoAhora = function(nx) {
  var ble = this.ble, listo = false;
  try { listo = !!((ble.lan && ble.lan.canReach(nx)) || (ble.net && (typeof ble._netLlego === 'function' ? ble._netLlego(nx) : ble.net.canReach(nx))) || (typeof ble._bleReadyFor === 'function' && ble._bleReadyFor(nx))); } catch (e) {}
  if (!listo) return 'ninguno';
  var d = null; try { d = ble._resolveDeviceIdForNexoId(nx, false, 'text'); } catch (e) {}
  var c = _carrilDe(d);
  if (c === 'net') { try { if (typeof ble.net.gwOnly === 'function' && ble.net.gwOnly()) c = 'puente'; } catch (e) {} }
  return c || 'ninguno';
};
CalidadLive.prototype._vigilarCamino = function(now) {
  var self = this, ble = this.ble, nxs = {};
  this._cam = this._cam || new Map();   // nx → { c: camino, seq: [..], at: hora del primer cambio pendiente de informar, t: timer }
  try { this.c.foto().forEach(function(f) { nxs[f.nx] = 1; }); } catch (e) {}
  try { if (ble._linkView) ble._linkView.forEach(function(s, nx) { nxs[_nid(nx)] = 1; }); } catch (e) {}
  try { if (ble.lan && ble.lan.links) ble.lan.links.forEach(function(l, nx) { nxs[_nid(nx)] = 1; }); } catch (e) {}
  try { if (ble.net && ble.net.peers) ble.net.peers.forEach(function(p, nx) { if ((typeof ble._netLlego === 'function' ? ble._netLlego(nx) : ble.net.canReach(nx))) nxs[_nid(nx)] = 1; }); } catch (e) {}
  this._cam.forEach(function(v, nx) { nxs[nx] = 1; });
  Object.keys(nxs).forEach(function(nx) {
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    var c = self.caminoAhora(nx), v = self._cam.get(nx);
    if (!v) { self._cam.set(nx, { c: c, seq: null, at: 0, t: null, desde: now }); return; }
    if (v.c === c) return;
    // 02-12 (diag. automático S24 18:09, Roberto «net→ninguno»): con la app 45 min detrás, al volver se descubre que alguien ya no está
    // por internet (no se le oía desde ANTES de volver). No es un cambio de ahora ni un fallo de camino: se apunta como punto de
    // partida, sin diagnóstico automático (antes llegaba uno al desarrollador por cada contacto que se había ido mientras tanto).
    // 07-12 (diag. automático S24 3239 14:58, Vivo «ble→ninguno · ventana 45 s»): el enlace Bluetooth se cortó con la app DETRÁS (el
    // WebView no corre; el nativo marca la hora real del corte, evAt) y el aviso entró junto con los demás al volver (cambio de red, relés,
    // temporizadores: todo en 200 ms). No es un cambio de ahora: se apunta como punto de partida, sin diagnóstico. Un corte después de volver sí cuenta.
    if (c === 'ninguno' && v.c === 'ble' && !v.seq) {
      var bkB = (ble.net && ble.net._backAt) || 0, cutB = 0;
      try { cutB = (ble._bleCutAt && ble._bleCutAt.get(nx)) || 0; } catch (e) {}
      if (bkB && now - bkB < 60000 && cutB && cutB < bkB) {
        console.log('[CAMINO] ' + nx + ' ble→ninguno: el enlace se cortó con la app detrás (hace ' + Math.round((now - cutB) / 1000) + ' s), se ve al volver (no es un cambio de ahora)'); // i18n-ok: registro
        v.c = c; v.vuelta = now; v.desde = now; return;
      }
    }
    if (c === 'ninguno' && v.c === 'net' && !v.seq) {
      var nt = ble.net, back = (nt && nt._backAt) || 0, pr = null;
      try { pr = nt && nt.peers && nt.peers.get(nx); } catch (e) {}
      // 03-12 (diag. automático S24 09:31 y 09:41: su Wi-Fi débil pasó a datos y volvió; TODOS «net→ninguno→net»): si la que se cayó es
      // MI red (cambio de red o sin relés hace < 1 min), no es un cambio de camino del otro: se apunta igual que al volver a la app
      var own = (nt && nt._ownNetAt) || 0;
      if (own && now - own < 60000) {
        console.log('[CAMINO] ' + nx + ' net→ninguno: se cayó MI internet (cambio de red), no el suyo'); // i18n-ok: registro
        v.c = c; v.vuelta = now; return;
      }
      // 06-12 (diag. automático 3226 05-12 16:33: 5 contactos «net→ninguno» a la vez con la app DETRÁS y de vuelta 1 s después de abrirla):
      // con la app oculta no se le oye (el JS casi no recibe) y su saludo se hace viejo. La red lo sigue dando por caído (así se busca por
      // Bluetooth u otro camino: no se cambia nada del envío); solo el diagnóstico no lo cuenta como un cambio de camino del otro
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        console.log('[CAMINO] ' + nx + ' net→ninguno: con la app detrás no se le oye (no es un cambio de camino suyo)'); // i18n-ok: registro
        v.c = c; v.vuelta = now; v.desde = now; return;
      }
      // 07-12 (diag. automático Motorola 3239 13:03, Maurizio «net→ninguno»): dejó de estar en línea 5 s después de oírlo, por su aviso
      // «me voy» (puso su app detrás). No es un cambio de camino: su parte nativa sigue escuchando en los relés y lo que se le manda le
      // llega igual. La red lo sigue dando por ido (no se cambia nada del envío); solo el diagnóstico no lo cuenta, ni su vuelta al abrirla
      if (pr && pr.presT && !pr.presV && (pr.presSe || pr.presT) >= (pr.lastRx || 0)) {
        console.log('[CAMINO] ' + nx + ' net→ninguno: puso su app detrás (aviso «me voy»; su parte nativa sigue escuchando): no es un cambio de camino'); // i18n-ok: registro
        v.c = c; v.ido = now; v.desde = now; return;
      }
      if (back && now - back < 60000 && pr && (pr.lastRx || 0) < back) {
        console.log('[CAMINO] ' + nx + ' net→ninguno: ya no se le oía antes de volver a la app (no es un cambio de ahora)'); // i18n-ok: registro
        v.c = c; v.vuelta = now; v.desde = now; return;
      }
    }
    // 03-12 (diag. automático S24 3211 09:18, Jhonnatan y vivo Y: «fuera de internet» 24 s después de volver a la app y «en línea» 5 s
    // más tarde, al llegar su respuesta al saludo de volver): si el «net→ninguno» de arriba no contó, su regreso dentro del minuto
    // tampoco es un cambio de camino: es la app poniéndose al día tras volver (antes llegaba un diagnóstico «ninguno→net» por cada uno)
    // 12-12 (diag. automático 3311 21:27, c95d «ninguno→net»): sin tope de tiempo. Contestó al saludo 58 s después y el tick lo vio a
    // los 60,000 s justos (12 ticks de 5 s): el «< 60 s» lo mandó. Su caída no contó → su vuelta tampoco, tarde lo que tarde (como «me voy»)
    if (v.vuelta && !v.seq && v.c === 'ninguno') {
      console.log('[CAMINO] ' + nx + ' ninguno→' + c + ': volvió al ponerse al día tras volver a la app (no es un cambio de ahora)'); // i18n-ok: registro
      v.c = c; v.vuelta = 0; v.desde = now; return;
    }
    // 07-12: volvió tras su «me voy» (abrió su app otra vez): tampoco es un cambio de camino
    if (v.ido && !v.seq && v.c === 'ninguno' && c !== 'ninguno') {
      console.log('[CAMINO] ' + nx + ' ninguno→' + c + ': volvió a abrir su app tras su aviso «me voy» (no es un cambio de camino)'); // i18n-ok: registro
      v.c = c; v.ido = 0; v.desde = now; return;
    }
    if (c !== 'ninguno') v.ido = 0;
    // 03-12 (diag. automático S24 3211 10:52, Zhelowsky «ninguno→net»): ya estaba en «ninguno» ANTES de volver a la app (con la app
    // detrás no se le oía) y aparece al reabrirse los relés tras volver: tampoco es un cambio de ahora, es la app poniéndose al día.
    var bk = (ble.net && ble.net._backAt) || 0;
    if (v.c === 'ninguno' && c !== 'ninguno' && !v.seq && bk && now - bk < 60000 && (v.desde || 0) < bk) {
      console.log('[CAMINO] ' + nx + ' ninguno→' + c + ': ya estaba sin camino antes de volver a la app (no es un cambio de ahora)'); // i18n-ok: registro
      v.c = c; v.vuelta = 0; v.desde = now; return;
    }
    v.vuelta = 0; v.desde = now;
    console.log('[CAMINO] ' + nx + ' ' + v.c + '→' + c); // i18n-ok: registro
    if (!v.seq) { v.seq = [v.c]; v.at = now; }
    v.ult = now;
    v.seq.push(c); if (v.seq.length > 8) v.seq.splice(1, v.seq.length - 8);
    v.c = c;
    if (!v.t && typeof setTimeout === 'function') {
      v.t = setTimeout(function() {
        v.t = null;
        var seq = v.seq || [], dur = Math.round((Date.now() - v.at) / 1000), at = v.at, ult = v.ult || at;
        v.seq = null; v.at = 0;
        if (seq.length < 2) return;
        // 03-12 (diag. automático Motorola 3211 11:07, Zhelowsky «ble→net→ble»): al volver a la app, el enlace Bluetooth que murió con la
        // app detrás se descubre medio muerto, se corta y se rehace en ~6 s (internet cubre mientras). Ida y vuelta al MISMO camino,
        // empezada < 15 s tras volver (lo que tarda la prueba de vida en descubrirlo) y resuelta en < 15 s: es la app poniéndose al día, no un cambio de camino (sin diagnóstico).
        // 07-12 (diag. automático 3239 09:33, Vivo «lan→ble · ventana 5362 s»): el cambio pasó con la app DETRÁS y este temporizador
        // quedó congelado 90 min; al volver, el diagnóstico (últimos 30 min) ya no trae nada de ese momento. Si el aviso llega mucho
        // más tarde de lo previsto (JS dormido), se apunta y no se manda (sin el material de ese rato no sirve).
        var espera = (typeof window !== 'undefined' && typeof window.NEXO_CAMINO_ESPERA_MS === 'number') ? window.NEXO_CAMINO_ESPERA_MS : CAMINO_ESPERA_MS;
        if (Date.now() - at > espera + 60000) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': pasó con la app detrás y se ve ' + dur + ' s después (el diagnóstico de ahora ya no lo cubre): no se manda'); // i18n-ok: registro
          return;
        }
        var bk2 = (ble.net && ble.net._backAt) || 0;
        if (seq[0] === seq[seq.length - 1] && bk2 && at >= bk2 && at - bk2 < 15000 && ult - at < 15000) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': se rehízo al ponerse al día tras volver a la app (no es un cambio de ahora)'); // i18n-ok: registro
          return;
        }
        // F-180 (S23 25-12 08:20): se quedaron sin responder TODOS mis relés y volvieron en 0,5 s. Se cortó lo mío, no el camino con el otro
        var dn = (ble.net && ble.net._downAt) || 0;
        if (seq[0] === 'net' && seq[seq.length - 1] === 'net' && ult - at < 15000 && dn >= at - 10000 && dn <= ult) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': se cortaron todos mis relés y volvieron (no es un cambio de camino)'); // i18n-ok: registro
          return;
        }
        // 12-12 (diag. automático 3302 17:58, c95d «ble→ninguno→ble ×3»): la cámara de NEXO pausa el Bluetooth a propósito y al cerrarla
        // lo rehace. Ida y vuelta al MISMO camino dentro de [pausa − 2 s, reanudar + 15 s] (o con la cámara aún abierta): no es un cambio.
        var cpA = ble._camPauseAt || 0, cpR = ble._camResumeAt || 0;
        if (seq[0] === seq[seq.length - 1] && cpA && at >= cpA - 2000 && ult <= (cpR >= cpA ? cpR : Date.now()) + 15000) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': ida y vuelta por la pausa de cámara (no es un cambio de camino)'); // i18n-ok: registro
          return;
        }
        // F-287 (dueño 31-12: «cuando se va el wifi»): MI teléfono cambió de red y lo de ese Wi-Fi siguió por otro camino. Es lo que tiene que pasar
        var mr = (ble.net && ble.net._lastNetChangeAt) || 0;
        if (seq[0] === 'lan' && seq[seq.length - 1] !== 'ninguno' && mr >= at - 15000 && mr <= ult + 5000) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': mi teléfono cambió de red y siguió por otro camino (no es un fallo)'); // i18n-ok: registro
          return;
        }
        // 1-01 (S24 31-12 23:08, «lan→ninguno» nada más volver tras 98 min dormida): el Wi-Fi murió mientras no se miraba, y al otro no se le oye desde antes
        var pr2 = ble.net && ble.net.peers && typeof ble.net.peers.get === 'function' && ble.net.peers.get(nx);
        if (seq[0] === 'lan' && seq[seq.length - 1] === 'ninguno' && mr >= at - 15000 && mr <= ult + 5000 && bk2 && at >= bk2 && at - bk2 < 15000 && ((pr2 && pr2.lastRx) || 0) < bk2) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': el Wi-Fi ya no estaba al volver a la app y no se le oye desde antes (no es un cambio de ahora)'); // i18n-ok: registro
          return;
        }
        // F-284 (S23 30-12 22:11, «lan→ble→lan» con una llamada sonando): la llamada despierta el teléfono y el Wi-Fi, recién despierto, mide mal unos
        // segundos. Fue y volvió al mismo camino sin quedarse nunca sin ninguno: no se perdió nada y no se manda un diagnóstico encima de la llamada
        var cs = ble.calls, enL = !!cs && (!!cs.call || (cs.lastEnded && cs.lastEnded.at >= at));
        if (enL && seq[0] === seq[seq.length - 1] && seq.indexOf('ninguno') < 0) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': ida y vuelta durante una llamada (no es un cambio de camino)'); // i18n-ok: registro
          return;
        }
        // 06-12 (diagnóstico v2): empezó en el primer minuto tras AGREGAR al contacto y solo SUBE (ninguno → internet → Bluetooth →
        // Wi-Fi: cada camino que se suma) → sus caminos estaban subiendo, no cambiando. Una BAJADA (p. ej. Wi-Fi → Bluetooth: algo se cayó
        // o se puso malo) sí se informa aunque sea en ese minuto (es un cambio de camino de verdad; tests/sim/wifioff.js W6).
        var alta = self._altaDe(nx);
        if (alta && at - alta < ALTA_GRACIA_MS && soloSube(seq)) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': contacto recién agregado (sus caminos van subiendo, no es un cambio de camino)'); // i18n-ok: registro
          return;
        }
        // F-81 (diag. automáticos 3693 y 3695): recién abierta MI app los caminos van subiendo (net→lan a los 6–11 s); y si es la SUYA la que se
        // cerró y se abrió (peer.abrioAt, net_link), vuelve en segundos por un camino igual o mejor. Una bajada o algo lento sí se informa.
        if (self._abiertaAt && at - self._abiertaAt < ALTA_GRACIA_MS && soloSube(seq)) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': app recién abierta (sus caminos van subiendo, no es un cambio de camino)'); // i18n-ok: registro
          return;
        }
        var prA = null; try { prA = ble.net && ble.net.peers && ble.net.peers.get(nx); } catch (e) {}
        var ab = (prA && prA.abrioAt) || 0;
        if (ab && ab >= at - REABRE_MS && ab <= ult + REABRE_MS && ult - at < REABRE_MS && (RANGO_CAM[seq[seq.length - 1]] || 0) >= (RANGO_CAM[seq[0]] || 0)) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': volvió a abrir su app y sus caminos se rehicieron (no es un cambio de camino)'); // i18n-ok: registro
          return;
        }
        // F-287 (dueño 1-01: «que ya no hagan falsas alarmas»): los 17 avisos del 28 al 31-12 eran cambios normales (de Wi-Fi a Bluetooth y al revés) y los
        // mensajes llegaron. Cambiar de camino es lo que Nexbeat hace: solo es un fallo si costó algo (un mensaje sin llegar o que tardó) o si va y viene.
        // Sin camino y sin oírle más: se fue. Si se queda algo viejo por mandar con el otro cerca, lo dice «pendiente_viejo».
        var mide = typeof window !== 'undefined' && window.__nexoDiagCosto, cst = null, seFue = seq[seq.length - 1] === 'ninguno' && ((prA && prA.lastRx) || 0) <= ult;
        try { cst = typeof mide === 'function' ? mide(nx, at) : null; } catch (e) {}
        if (cst && seq.length < 4 && (seFue || (!cst.sin && !cst.lentos))) {
          console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + (seFue ? ': no se le oye más, se fue' : ': no costó nada, todo llegó') + ' (no es un fallo)'); // i18n-ok: registro
          return;
        }
        var r = 'sin_autodiag', ad = (typeof window !== 'undefined') && window.__nexoAutoDiag; // autodiag.js (sin importarlo: lo pesado de diag.js no entra en las pruebas de calidad)
        try { if (ad && typeof ad.report === 'function') r = ad.report('cambio_camino', nx + ' ' + seq.join('→') + ' · ventana ' + dur + ' s'); } catch (e) {}
        console.log('[CAMINO] ' + nx + ' ' + seq.join('→') + ': diagnóstico automático ' + r); // i18n-ok: registro
      }, (typeof window !== 'undefined' && typeof window.NEXO_CAMINO_ESPERA_MS === 'number') ? window.NEXO_CAMINO_ESPERA_MS : CAMINO_ESPERA_MS);
      if (v.t && v.t.unref) v.t.unref();
    }
  });
};

CalidadLive.prototype.stop = function() { try { if (this._timer) clearInterval(this._timer); } catch (e) {} this._timer = null; };

export function createCalidad(ble) { return new CalidadLive(ble); }
