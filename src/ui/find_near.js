/**
 * 3345 (dueño 25-11, MODO MULTITUD / EDC: «lo primero en una multitud es buscar a las personas que conoces en esa multitud y poderte
 * reencontrar»). Lo que se sabe de DÓNDE está cada contacto, sin internet ni enlace:
 *  - su SEÑAL de Bluetooth: cada anuncio que oye el escaneo (ble_conn_scan.onDeviceFound) deja aquí su intensidad (RSSI). La señal
 *    de un teléfono salta mucho (el cuerpo, la gente, el bolsillo), así que se FILTRA y el nivel lleva margen de ida y vuelta (F-250);
 *  - su UBICACIÓN, si él decidió compartirla para encontrarse (acción oculta 'fnd' op 'loc', cifrada de punta a punta, por cualquier
 *    camino): sirve cuando está más lejos de lo que llega el Bluetooth; con la mía da distancia y rumbo.
 * Solo datos y cuentas (sin pantalla): la pantalla es find_ui.js. Todo puro; se prueba en tests/sim/conciertoguia.js.
 */

export var NEAR_KEEP_MS = 25000;   // muestras de señal que se guardan por contacto
var CORTE = [-999, -86, -74, -62], MARGEN = 5;   // desde qué señal (dBm) empieza cada nivel, y lo que hay que pasarse para cambiar
var RUIDO = 36, DERIVA = 0.4;      // cuánto salta una muestra (6 dB, al cuadrado) y cuánto cambia de verdad por segundo
export var NEAR_LOST_MS = 10000;   // sin oírlo en 10 s: «dejé de verlo»
export var LOC_MAX_AGE_MS = 10 * 60000; // una ubicación de más de 10 min ya no sirve para encontrarse

var _sig = new Map();   // nx → { a: [{t, r}], x: señal estimada, P: lo insegura que es, lv: nivel, t, oido… }
var _loc = new Map();   // nx → {la, lo, ac, ts: cuándo la tomó, at: su última señal (las dos en MI hora), dif: mi reloj menos el suyo}

function _now() { return Date.now(); }
/**
 * Se oyó al contacto `nx` con esta señal (lo llama el escaneo). largo: es su anuncio de largo alcance, que llega con otra fuerza: si el
 * normal se está oyendo, no se mezclan (F-250: mezclarlos hacía saltar la señal sin que nadie se moviera).
 */
export function nearNote(nx, rssi, now, largo) {
  if (!nx || typeof rssi !== 'number' || !isFinite(rssi) || rssi >= 0 || rssi < -127) return;
  now = now || _now();
  var f = _sig.get(nx);
  if (f && largo && !f.largo && now - f.t <= NEAR_LOST_MS) { f.oido = now; return; }
  if (!f || now - f.t > NEAR_LOST_MS || !!largo !== f.largo) f = { a: [], x: rssi, P: RUIDO, e: 0, n: 0, lv: 0, t: now, oido: now, largo: !!largo };
  _sig.delete(nx); _sig.set(nx, f);
  // Filtro (F-250): cada muestra corrige la señal estimada según lo segura que esté. Una suelta casi no la mueve; varias seguidas del
  // mismo lado (e) son un cambio de verdad y la mueven rápido.
  var d = rssi - f.x;
  f.P += DERIVA * (now - f.t) / 1000; f.e = f.n ? 0.75 * f.e + 0.25 * d : 0;
  if (Math.abs(f.e) > 7) f.P = Math.max(f.P, RUIDO / 2); else d = Math.max(-12, Math.min(12, d));
  var K = f.P / (f.P + RUIDO);
  f.x += K * d; f.P *= 1 - K; f.t = f.oido = now; f.n++;
  // Nivel con margen de ida y vuelta: para cambiar hay que pasar el corte por MARGEN dB (las primeras muestras lo fijan sin él)
  if (f.n <= 5) f.lv = nearLevel(f.x);
  else { while (f.lv < 3 && f.x >= CORTE[f.lv + 1] + MARGEN) f.lv++; while (f.lv > 0 && f.x < CORTE[f.lv] - MARGEN) f.lv--; }
  f.a.push({ t: now, r: rssi });
  while (f.a.length && now - f.a[0].t > NEAR_KEEP_MS) f.a.shift();
  if (f.a.length > 120) f.a.splice(0, f.a.length - 120);
  if (_sig.size > 600) { var k = _sig.keys().next().value; _sig.delete(k); } // tope (multitud): se olvida al más viejo
}

/** Nivel por la señal: 3 muy cerca (a unos pasos) · 2 cerca · 1 lejos · 0 la señal apenas llega. */
export function nearLevel(rssi) {
  if (typeof rssi !== 'number') return -1;
  return rssi >= CORTE[3] ? 3 : rssi >= CORTE[2] ? 2 : rssi >= CORTE[1] ? 1 : 0;
}

/** Lo que se sabe ahora de la señal de `nx`: { rssi (la estimada, o null si no se oye), level (−1 si no se oye), lastAt }. */
export function nearInfo(nx, now) {
  now = now || _now();
  var f = _sig.get(nx), si = !!f && now - f.oido <= NEAR_LOST_MS;
  return { rssi: si ? Math.round(f.x) : null, level: si ? f.lv : -1, lastAt: f ? f.oido : 0 };
}
/** Sus muestras tal como llegaron, [{t, r}], de los últimos 25 s (para la vuelta y para saber si te acercas: find_guia.js). */
export function nearMuestras(nx) { var f = _sig.get(nx); return f ? f.a : []; }

/** Los contactos (de esta lista) que el Bluetooth oyó en los últimos 10 s, del más cercano al más lejano. */
export function nearList(ids, now) {
  now = now || _now();
  return (ids || []).map(function(nx) { var i = nearInfo(nx, now); i.nx = nx; return i; })
    .filter(function(i) { return i.rssi !== null; })
    .sort(function(a, b) { return b.rssi - a.rssi; });
}

// ─── Ubicación compartida para encontrarse ───
/**
 * Llegó la ubicación de `nx` (de su acción 'loc'). Se valida: coordenadas reales, precisión con sentido y hora no del futuro.
 * Con `ag` (cuánto hace que la tomó, medido en su teléfono) su reloj no importa: lo que va de su envío a mi hora es viaje más diferencia de
 * relojes, y el viaje no pasa de `max`; si pasa, la diferencia es del reloj. La más rápida que llegó da esa diferencia.
 */
export function locNote(nx, o, now, max) {
  now = now || _now();
  if (!nx || !o) return false;
  var la = Number(o.la), lo = Number(o.lo), ac = Number(o.ac) || 0, ts = Number(o.ts) || now;
  if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) return false;
  var prev = _loc.get(nx);
  if (o.ag !== undefined) {
    var ag = Number(o.ag);
    if (!isFinite(ag) || ag < 0) return false;
    var d = now - (ts + ag), dif = prev && prev.dif !== undefined ? prev.dif : Math.min(d, 0);
    if (d < dif || d - dif > max) { if (prev && d < dif) { prev.ts -= dif - d; prev.at -= dif - d; } dif = d; }
    var at = now - (d - dif);
    if (now - at > LOC_MAX_AGE_MS) return false;
    if (prev && prev.ts > at - ag) { // la misma o una más vieja: la posición no cambia, pero sigue ahí
      prev.dif = dif;
      if (at <= prev.at) return false;
      prev.at = at; return true;
    }
    _loc.set(nx, { la: la, lo: lo, ac: Math.max(0, Math.min(ac, 5000)), ts: at - ag, at: at, dif: dif });
    return true;
  }
  if (ts > now + 120000) ts = now; // reloj del otro adelantado
  if (now - ts > LOC_MAX_AGE_MS) return false;
  if (prev && prev.ts > ts) return false; // llegó una más vieja después (otro camino)
  _loc.set(nx, { la: la, lo: lo, ac: Math.max(0, Math.min(ac, 5000)), ts: ts, at: ts });
  return true;
}
export function locOf(nx, now) {
  var l = _loc.get(nx);
  if (!l) return null;
  if ((now || _now()) - l.at > LOC_MAX_AGE_MS) return null; // quieto y mandando señal: sigue, con la edad de su posición
  return l;
}
export function locForget(nx) { _loc.delete(nx); }

var R = 6371000;
function _rad(d) { return d * Math.PI / 180; }
/** Distancia en metros entre dos puntos {la, lo}. */
export function distM(a, b) {
  var p1 = _rad(a.la), p2 = _rad(b.la), dp = _rad(b.la - a.la), dl = _rad(b.lo - a.lo);
  var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
/** Rumbo de a hacia b en grados (0 = norte, 90 = este). */
export function bearingDeg(a, b) {
  var p1 = _rad(a.la), p2 = _rad(b.la), dl = _rad(b.lo - a.lo);
  var y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
/** Rumbo en palabras (8 puntos): clave i18n y texto de respaldo. */
export function bearingWord(deg) {
  var w = [['dir_n', 'norte'], ['dir_ne', 'noreste'], ['dir_e', 'este'], ['dir_se', 'sureste'], ['dir_s', 'sur'], ['dir_sw', 'suroeste'], ['dir_w', 'oeste'], ['dir_nw', 'noroeste']];
  return w[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}
/**
 * Distancia para mostrar: { m (redondeada), close } — close = más cerca de lo que distinguen los dos GPS (entonces manda la señal de
 * Bluetooth). Redondeo: de 5 en 5 m hasta 100, de 10 en 10 hasta 1 km, y en km con un decimal.
 */
export function distShow(m, accA, accB) {
  var err = Math.max(10, (accA || 0) + (accB || 0));
  if (m <= err) return { m: Math.round(m), close: true, txt: '' };
  var r = m < 100 ? Math.round(m / 5) * 5 : m < 1000 ? Math.round(m / 10) * 10 : Math.round(m / 100) * 100;
  return { m: r, close: false, txt: r < 1000 ? r + ' m' : (Math.round(r / 100) / 10).toString().replace('.', ',') + ' km' };
}

/** [pruebas] olvidar todo */
export function _nearReset() { _sig.clear(); _loc.clear(); }
