/**
 * ble_relay_pass.js (3024) — la espera por fallos de las conexiones «de paso» (Jump). Sacado de ble_relay.js (tope de 1000 líneas).
 * F-31 (S24 21-12, 21 «sin éxito» en un día): cada intento cuenta UNA vez (antes, el reintento tras la espera sumaba otro fallo sin haber
 * llamado) y la cuenta va por NEXO ID cuando se sabe (antes por dirección Bluetooth, que cambia: la espera volvía a empezar).
 */
import { PASS_MIN_RSSI, PASS_FAIL_BASE_MS, PASS_FAIL_MAX_MS, PASS_RETRY_WINDOW_MS } from './ble_relay_conf.js';

var PASS_NO_MARCADO_MS = 30000;
var PASS_EN_CURSO_MS = 15000, PASS_CORTE_MS = 60000; // F-164
var PASS_JUZGA_MS = 15 * 60000;
// F-160 (prestadopaso.js en el CI: 77 s = 15 de intento + 60 de espera): quien sirvió hace poco (me prestó internet, contestó) existe y contesta. Si la
// PRIMERA llamada de vuelta cae, se le llama otra vez enseguida; la siguiente que falle ya cuenta como siempre (1, 2, 4… min)
var PASS_SIRVIO_MS = 10 * 60000, PASS_SIRVIO_ESPERA_MS = 3000;
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
// De quién es la cuenta: su NEXO ID si se sabe; si no, la dirección
function _clave(rel, deviceId, nx) {
  var m = _mac(deviceId), mapa = rel.ble && rel.ble._macToNexoId;
  return nx || (mapa && mapa.get(m)) || m;
}

// ¿Se puede intentar una conexión «de paso» con este teléfono ahora? (señal suficiente y sin espera por fallos)
export function passOk(rel, deviceId, rssi, nx) {
  if (typeof rssi === 'number' && rssi > -100 && rssi <= PASS_MIN_RSSI) return false; // (−100 = sin medida)
  var k = _clave(rel, deviceId, nx), f = rel._passFail && rel._passFail.get(k);
  if (!f) return true;
  if (rel._isReady(deviceId)) { rel._passFail.delete(k); return true; }
  return !(f.until > Date.now());
}

// Se va a intentar; si el intento anterior (hace < 2 min) no llegó a conectar, cuenta como fallo y crece la espera.
// Devuelve false si con eso queda en espera (no se intenta ahora). f.last = el intento aún sin juzgar (0 = ninguno).
export function passTry(rel, deviceId, nx) {
  rel._passFail = rel._passFail || new Map();
  var k = _clave(rel, deviceId, nx), now = Date.now(), f = rel._passFail.get(k) || { n: 0, until: 0, last: 0 };
  // pedirla no es intentarlo: si el nativo no llegó a marcarla, no es un fallo suyo: sin contarlo, deja 30 s su hueco a otros candidatos
  if (f.last && rel.ble && typeof rel.ble.linkPassMarcado === 'function' && !rel.ble.linkPassMarcado(f.dev, f.last)) {
    f.last = 0; f.until = now + PASS_NO_MARCADO_MS; _guarda(rel, k, f);
    return false;
  }
  // F-31b: las búsquedas se espacian hasta 10 min: un intento de hace más de 2 min que no llegó a conectar (si conecta, passDone borra la cuenta)
  // también es un fallo, y su espera corre desde aquel intento: si ya pasó, se intenta ahora
  if (f.last && now - f.last < PASS_JUZGA_MS && !rel._isReady(deviceId)) {
    var sm = _mac(deviceId), si = rel._pasoSi && rel._pasoSi.get(sm);
    if (si && !f.n && now - si < PASS_SIRVIO_MS) {
      rel._pasoSi.delete(sm); f.last = 0; f.until = now + PASS_SIRVIO_ESPERA_MS; _guarda(rel, k, f);
      console.log('[JUMP] La vuelta a ' + k.slice(-4) + ', que servía hace un momento, no llegó: otra vez en ' + (PASS_SIRVIO_ESPERA_MS / 1000) + ' s'); // i18n-ok: registro
      return false;
    }
    var de = now - f.last < PASS_RETRY_WINDOW_MS ? now : f.last;
    f.n++; f.corta = de + PASS_FAIL_BASE_MS; f.until = de + Math.min(PASS_FAIL_MAX_MS, PASS_FAIL_BASE_MS * Math.pow(2, f.n - 1)); f.last = 0;
    if (f.n === 1 || f.n % 5 === 0) console.log('[JUMP] Conexión de paso con ' + k.slice(-4) + ' sin éxito: vuelvo a probar en ' + Math.max(0, Math.round((f.until - now) / 60000)) + ' min');
    _guarda(rel, k, f);
    if (f.until > now) return false;
  }
  f.last = now; f.dev = deviceId; _guarda(rel, k, f);
  return true;
}
function _guarda(rel, k, f) {
  rel._passFail.delete(k); rel._passFail.set(k, f); // al final: si hay que soltar una, la que lleva más sin tocarse
  if (rel._passFail.size > 200) rel._passFail.delete(rel._passFail.keys().next().value);
}

// La espera larga se queda en la del primer fallo (1 min desde el último) sin borrar la cuenta; igual que en el nativo (PasoEspera.acorta)
function _acorta(f) { if (f && f.corta) f.until = Math.min(f.until, f.corta); }
// Se oye a un anónimo (cada anuncio suyo). Si en las últimas búsquedas no se le oyó, VOLVIÓ: lo que fallaba era la distancia y no espera los
// 15 min. El que se oye sin parar y no contesta sigue con la suya. (F119, 26-12)
var PASS_SIN_OIR = 2; // búsquedas enteras sin oírle
export function passOido(rel, m, tok, now) {
  var o = rel._pasoOido = rel._pasoOido || new Map(), k = tok || m, v = (rel.ble && rel.ble._vueltasBusca) || 0, e = o.get(k);
  if (!e) { e = { v: v, sello: 0 }; if (o.size >= 200) o.delete(o.keys().next().value); o.set(k, e); }
  if (v - e.v > PASS_SIN_OIR) { e.sello = now; _acorta(rel._passFail && rel._passFail.get(_clave(rel, m))); }
  e.v = v;
}
/** Cuándo volvió a oírse (0 = no se había ido): el sello que se le pasa al nativo. */
export function passVolvio(rel, m, tok) { var e = rel && rel._pasoOido && rel._pasoOido.get(tok || m); return e ? e.sello : 0; }
/** La app se abre: quien la abre quiere que lo suyo salga. */
export function passAbre(rel) { if (rel && rel._passFail) rel._passFail.forEach(_acorta); }

// Conectó y dijo quién es: su cuenta se borra (por dirección y por NEXO ID)
export function passDone(rel, deviceId, nx) {
  if (!rel._passFail) return;
  rel._passFail.delete(_mac(deviceId)); if (nx) rel._passFail.delete(nx);
}

// El nativo sigue con ese intento (marca, prepara y verifica: hasta 24 s): ni se cuenta ni se suelta
export function passVivo(rel, deviceId) {
  return !!(rel.ble && typeof rel.ble.linkPassVivo === 'function' && rel.ble.linkPassVivo(deviceId));
}

// F-164: el enlace de paso quedó listo y luego se cortó: su petición ya no está «en curso», aunque tenga menos de 15 s.
// Quedó listo (ble_link_view.js, se sepa o no de quién es)
export function passListo(rel, deviceId) {
  var m = _mac(deviceId);
  rel.transient.forEach(function(t) { if (t && _mac(t.deviceId) === m) { t.listo = true; t.libre = false; } });
}
// Algún enlace cambió (onLinkChange): los de paso que estaban listos y ya no lo están se pueden pedir ya, una vez por minuto y dirección: uno
// que sube y cae sin parar no gasta batería
export function passCortes(rel) {
  var now = Date.now(), al = rel._passCorte = rel._passCorte || new Map();
  rel.transient.forEach(function(t, k) {
    if (!t || !t.listo || rel._isReady(t.deviceId)) return;
    t.listo = false;
    var m = _mac(t.deviceId);
    if (now - (al.get(m) || 0) < PASS_CORTE_MS) return;
    al.delete(m); al.set(m, now); if (al.size > 200) al.delete(al.keys().next().value);
    t.libre = true;
    if (rel._connecting) rel._connecting.delete(k); // si se pidió por su NEXO ID
  });
}
// ¿Esa petición sigue en curso?
export function passEnCurso(rel, t) {
  return !!t && (passVivo(rel, t.deviceId) || (!t.libre && Date.now() - t.since < PASS_EN_CURSO_MS));
}
