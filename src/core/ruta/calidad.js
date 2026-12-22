// E1 del cambio de caminos por calidad (docs/CAMBIO_CAMINOS_PLAN.md §1–§2; DECISIONES_30-11 §7): de las señales medidas en cada
// camino con un contacto sale un RANGO — 'b' bueno · 'i' intermedio · 'm' malo — con anti-brincos (3 lecturas para bajar a
// intermedio, 2 para bajar a malo, 8 para subir; contrato B.3; de malo, además 30 s de buena racha). PURO: sin reloj, sin red, sin estado global (el reloj entra como
// `now`). En E1 solo se CALCULA y se anota en el diagnóstico (`[CALIDAD]`) para afinar los umbrales con datos reales; en E2 el
// cambio de rango avisa al otro teléfono, y en E3 prepara y cambia de camino.
//
// Umbrales de PARTIDA (plan §2): se afinan con lo que digan los diagnósticos de E1 antes de que manden en nada.
import { ORDEN_TEXTO, elegir } from './elegir.js';
export const UMBRAL = Object.freeze({
  ble: { rssiBueno: -80, rssiMalo: -92, pendInter: -3, rttInter: 1500, rttMalo: 4000, perdInter: 0.10, perdMalo: 0.40, calladoMalo: 8000 },
  lan: { rttInter: 300, rttMalo: 1500, idleInter: 5000, idleMalo: 12000 },   // latido nativo cada 4 s (lan.js)
  net: { okInter: 2000, okMalo: 8000, sinOkMalo: 15000 },
  p2p: { rttInter: 300, rttMalo: 1000 },                                      // conexión directa por internet (WebRTC, llamadas)
  llamada: { huecoInter: 1500, huecoMalo: 4000, perdInter: 0.05, perdMalo: 0.15 }
});
export const HISTERESIS = Object.freeze({ BAJAR_INTER: 3, BAJAR_MALO: 2, SUBIR: 8 });
// (a)(5) 15-12 (diag 3448: lan MALO↔bueno en 10 s): bajar a MALO en Wi-Fi o internet exige ADEMÁS que la mala racha dure HOLD_MALO_MS
// (amortiguación, RFC 2439): un hueco de pocos segundos no mueve el camino. Solo retrasa BAJAR (tope: estos segundos); subir no cambia.
export const HOLD_MALO_MS = Object.freeze({ lan: 8000, net: 8000 });
// F-17 S3 (diag 3592: el camino sube y baja varias veces en pocos minutos): subir DESDE MALO pide ADEMÁS que la buena racha dure
// HOLD_SUBIR_MS. Las 8 lecturas solas no bastan: la ráfaga de 1 s (calidad_live, aviso «cq» del otro) las junta en ~8 s con una sola
// medida repetida. Al ritmo normal (8 lecturas a 5 s = 35 s) no cambia nada. Solo retrasa SUBIR de malo (tope: estos segundos).
export const HOLD_SUBIR_MS = Object.freeze({ ble: 30000, lan: 30000 });
var ORDEN = { b: 0, i: 1, m: 2 };

function _n(x) { return typeof x === 'number' && isFinite(x); }

// Rango de UNA lectura (sin anti-brincos). s = señales del camino; lo que falta no cuenta. null = nada que juzgar.
//   ble: { rssi (media), pend (dB/10 s), rtt (ms), perdida (0–1), callado (ms callado con algo pendiente), sinAck (bool, F5 e4), caido (bool) }
//   lan: { rtt, idle, caido }   net: { okMs (último OK del relé), sinOk (ms sin ningún OK teniendo algo que mandar), caido }
//   llamada: { hueco (ms sin recibir audio), perdida }
export function rangoLectura(carril, s) {
  s = s || {};
  if (s.caido) return 'm';
  var u = UMBRAL[carril], hay = false, r = 'b';
  if (!u) return null;
  function peor(x) { hay = true; if (ORDEN[x] > ORDEN[r]) r = x; }
  if (carril === 'ble') {
    if (_n(s.rssi) && s.rssi < 0) peor(s.rssi < u.rssiMalo ? 'm' : s.rssi < u.rssiBueno ? 'i' : 'b');
    if (_n(s.pend) && s.pend <= u.pendInter) peor('i');           // se está alejando: verlo venir
    if (_n(s.rtt) && s.rtt >= 0) peor(s.rtt > u.rttMalo ? 'm' : s.rtt > u.rttInter ? 'i' : 'b');
    if (_n(s.perdida)) peor(s.perdida > u.perdMalo ? 'm' : s.perdida >= u.perdInter ? 'i' : 'b');
    if (_n(s.callado) && s.callado > u.calladoMalo) peor('m');
    if (s.sinAck === true) peor('i');                              // F5 e4: lo que salió sigue sin ✓ pasado sinAckMs (diag 3224): intermedio
  } else if (carril === 'lan') {
    if (_n(s.idle)) peor(s.idle > u.idleMalo ? 'm' : s.idle > u.idleInter ? 'i' : 'b');
    if (_n(s.rtt) && s.rtt >= 0) peor(s.rtt > u.rttMalo ? 'm' : s.rtt > u.rttInter ? 'i' : 'b');
  } else if (carril === 'net') {
    if (_n(s.sinOk) && s.sinOk > u.sinOkMalo) peor('m');
    if (_n(s.okMs) && s.okMs >= 0) peor(s.okMs > u.okMalo ? 'm' : s.okMs > u.okInter ? 'i' : 'b');
  } else if (carril === 'p2p') {
    if (_n(s.rtt) && s.rtt >= 0) peor(s.rtt > u.rttMalo ? 'm' : s.rtt > u.rttInter ? 'i' : 'b');
  } else if (carril === 'llamada') {
    if (_n(s.hueco)) peor(s.hueco > u.huecoMalo ? 'm' : s.hueco > u.huecoInter ? 'i' : 'b');
    if (_n(s.perdida)) peor(s.perdida > u.perdMalo ? 'm' : s.perdida >= u.perdInter ? 'i' : 'b');
  }
  return hay ? r : null;
}

// Estado por (contacto, carril) con anti-brincos. `anotar` devuelve { rango, cambio, de } — `cambio` solo cuando el rango
// CONFIRMADO cambia (lo que en E2 dispara el aviso al otro). La primera lectura fija el rango sin esperar (no hay de dónde venir).
export function Calidad() { this.m = new Map(); }
Calidad.prototype.anotar = function(nx, carril, senales, now) {
  var lec = rangoLectura(carril, senales);
  var k = String(nx || '') + '|' + carril, e = this.m.get(k);
  if (!lec) return { rango: e ? e.rango : null, cambio: false };
  if (!e || senales && senales.caido) {
    var de0 = e ? e.rango : null;
    e = { rango: lec, cand: null, racha: 0, at: now, t0: now, s: senales };
    this.m.set(k, e);
    return { rango: lec, cambio: de0 !== null && de0 !== lec, de: de0 };
  }
  e.s = senales;
  if (lec === e.rango) { e.cand = null; e.racha = 0; return { rango: e.rango, cambio: false }; }
  if (lec !== e.cand) { e.cand = lec; e.racha = 0; e.candDesde = now; }
  if (_n(now) && _n(e.candDesde) && now < e.candDesde) e.candDesde = now; // el reloj del sistema retrocedió: la espera se cuenta desde aquí (no se alarga lo que retrocedió)
  e.racha++;
  var baja = ORDEN[lec] > ORDEN[e.rango];
  var hace = baja ? (lec === 'm' ? HISTERESIS.BAJAR_MALO : HISTERESIS.BAJAR_INTER) : HISTERESIS.SUBIR;
  if (e.racha < hace) return { rango: e.rango, cambio: false };
  if (baja && lec === 'm' && HOLD_MALO_MS[carril] && _n(now) && _n(e.candDesde) && now - e.candDesde < HOLD_MALO_MS[carril]) return { rango: e.rango, cambio: false };
  if (!baja && e.rango === 'm' && HOLD_SUBIR_MS[carril] && _n(now) && _n(e.candDesde) && now - e.candDesde < HOLD_SUBIR_MS[carril]) return { rango: e.rango, cambio: false };
  var de = e.rango; e.rango = lec; e.cand = null; e.racha = 0; e.at = now;
  return { rango: lec, cambio: true, de: de };
};
Calidad.prototype.rango = function(nx, carril) { var e = this.m.get(String(nx || '') + '|' + carril); return e ? e.rango : null; };
// F5 e3: cuánto lleva mi medida en INTERMEDIO (null si no está en «i»): sirve para cambiar ANTES de que llegue a rojo
Calidad.prototype.desdeRango = function(nx, carril, now) { var e = this.m.get(String(nx || '') + '|' + carril); return e && e.rango === 'i' ? Math.max(0, now - e.at) : null; };
// E3: desde cuándo mido este camino (un enlace nuevo tras caerse): lo que el otro dijo ANTES de eso ya no vale para él
Calidad.prototype.desde = function(nx, carril) { var e = this.m.get(String(nx || '') + '|' + carril); return e ? e.t0 : null; };
Calidad.prototype.olvidar = function(nx, carril) { this.m.delete(String(nx || '') + '|' + carril); };
// Resumen para el diagnóstico: [{ nx, carril, rango, desde }]
Calidad.prototype.foto = function() {
  var out = []; this.m.forEach(function(e, k) { var p = k.split('|'); out.push({ nx: p[0], carril: p[1], rango: e.rango, desde: e.at }); });
  return out;
};

// E2 (plan §3): la alternativa que preparan LOS DOS cuando un camino baja de rango. Misma respuesta en los dos teléfonos (el mismo
// orden fijo sobre la intersección de lo que cada uno tiene), sin desempate: el primero de ORDEN_ALT que tienen ambos y que no es el
// camino que bajó. `suyas` null = aún no sé las suyas (se usa lo mío). null = no hay alternativa → aviso a los dos.
// 06-12 (auditoría, hallazgo 5): el orden es el ÚNICO de elegir.js (el de los textos y avisos), no uno propio. 07-12 (C1): y la decisión
// también: se le pregunta a elegir() con los caminos que tenemos LOS DOS como hechos (sin el que bajó); aquí ya no se recorre ningún orden.
export var ORDEN_ALT = ORDEN_TEXTO;
export function alternativa(mias, suyas, sin) {
  var h = { sin: sin };
  (mias || []).forEach(function(c) { if (ORDEN_ALT.indexOf(c) >= 0 && (!suyas || suyas.indexOf(c) >= 0)) h[c] = true; });
  return elegir(h, 'text').orden[0] || null;
}
// El peor de dos rangos (el mío y el que me dijo él del mismo camino): el que no mide (servidor GATT sin RSSI) se entera por el otro.
export function peor(a, b) { if (!a) return b || null; if (!b) return a; return ORDEN[a] >= ORDEN[b] ? a : b; }
