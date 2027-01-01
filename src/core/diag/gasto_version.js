/**
 * Dueño 26-12: «si el gasto con la nueva APK es igual, mayor o menor que antes». Lo mismo que usage_power.js suma por día, sumado por VERSIÓN (el
 * número de build con el que se tomó cada muestra). Se quedan la de ahora y las 2 anteriores con 1 h o más detrás y sin cargar. Solo números.
 * Lo de Nexbeat y «lo que sale solo» se cuentan únicamente en ratos TRANQUILOS: detrás, sin cargar y sin que pasara un archivo, una llamada, un
 * respaldo grande o una actualización. Así mandar un vídeo no parece que la versión gaste más.
 * Límites: el peso de cada cosa en la batería es una estimación; lo que se recibe de mensajes sí cuenta; lo que baja el nativo no dice de qué es.
 */
import { gastoResta } from './uso_red.js';
var KEY = 'nexo_power_v', ANTES = 2, H = 3600000, KB = 1024, MB = 1048576;
var MIN_GUARDA = H, MIN_JUICIO = 6 * H, MIN_VISTA = 20 * 60000, IGUAL = 0.15, SALTO_MS = 60000;
// mA aproximados de un núcleo trabajando, un candado con el procesador libre y el escaneo rápido; y mAh por MB. Solo pesan una cosa contra otra.
var PESO = { cpu: 120, cand: 15, esc: 15, mb: 0.3 };
// p = todo el teléfono [ms a la vista, %, ms detrás, %, ms a la vista con contador, mAh, ms detrás con contador, mAh]
// f = Nexbeat en ratos tranquilos [ms, procesador, candados, escaneo rápido, bytes, ms Wi-Fi, bytes Wi-Fi, ms móviles, bytes móviles, bytes de relés, bytes de la red local]
// «detrás» en la línea = detrás y sin cargar; «chats» = mensajes, archivos y llamadas
// t = todos los datos menos las actualizaciones [ms Wi-Fi, bytes, ms móviles, bytes, bytes en total, de ellos de mensajes y archivos]
// c = temperatura del teléfono sin cargar [ms detrás, °C × ms detrás, máxima detrás, máxima a la vista]; lo guardado antes de llevarla vale igual
var LARGO = { p: 8, f: 11, t: 6, c: 4 }, CALOR_MS = 5 * 60000; // nada más dejar de usarlo, el calor es del uso: esa muestra no da la máxima de detrás

function _lista(a, n) { var r = []; for (var i = 0; i < n; i++) { var x = Array.isArray(a) ? a[i] : 0; r.push(typeof x === 'number' && isFinite(x) && x > 0 ? x : 0); } return r; }
function _nueva(b, v) { return { b: b, p: _lista(v && v.p, LARGO.p), f: _lista(v && v.f, LARGO.f), t: _lista(v && v.t, LARGO.t), c: _lista(v && v.c, LARGO.c) }; }
/** Las versiones guardadas, de la más vieja a la última usada; algo dañado no rompe nada */
function _lee() {
  try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(function(v) { return v && /^(\d+|dev)$/.test(v.b); }).map(function(v) { return _nueva(String(v.b), v); }) : []; } catch (e) { return []; }
}
function _mas(a, i, x) { if (x > 0) a[i] = Math.round((a[i] + x) * 1000) / 1000; }
export function versionBuild() { var b = String((typeof window !== 'undefined' && window.NEXO_BUILD) || ''); return /^\d+$/.test(b) ? b : 'dev'; }

/**
 * Un tramo entre las muestras p y c. a = powerAccount, fr = fondoResta (rato entero detrás y sin cargar), da = dataAccount, app = redToma(),
 * per = usoPersonaToma(), act = usoActToma(). De dos versiones distintas, o con el teléfono reiniciado o el reloj cambiado entre medio: nada.
 */
export function versionSuma(p, c, a, fr, da, app, per, act) {
  if (!p || !c || !c.v || p.v !== c.v) return;
  var dt = c.at - p.at, m0 = p.med, m1 = c.med; if (!(dt > 0) || dt > 12 * H) return;
  if (m0 && m1 && typeof m0.real === 'number' && typeof m1.real === 'number' && Math.abs(m1.real - m0.real - dt) > SALTO_MS) return;
  try {
    var l = _lee(), v = l.filter(function(x) { return x.b === c.v; })[0] || _nueva(c.v);
    l = l.filter(function(x) { return x !== v && x.p[2] >= MIN_GUARDA; }).slice(-ANTES); l.push(v); // al volver a una versión, sigue sumando en la suya
    if (a) [a.fgMs, a.fgDrop, a.bgMs, a.bgDrop].concat(a.fuente === 'cc' ? [a.fgMs, a.fgMah, a.bgMs, a.bgMah] : []).forEach(function(x, i) { _mas(v.p, i, x); });
    if (a && c.temp > 0) { // la del final del tramo: la del principio es de lo que se hacía antes
      if (a.fgMs > 0) v.c[3] = Math.max(v.c[3], c.temp);
      else { _mas(v.c, 0, dt); _mas(v.c, 1, c.temp * dt); if (dt >= CALOR_MS) v.c[2] = Math.max(v.c[2], c.temp); }
    }
    if (da) {
      var g = gastoResta(p, c) || { red: {} }, de = function(n) { return ((g.red[n] || [])[1] || 0) + (((app || {})[n] || [])[1] || 0); };
      var baja = de('app'), local = de('local'), gente = de('buzon') + de('directo') + de('llamada') + (per || 0), grande = local >= MB || de('respaldo') >= MB;
      var bytes = Math.max(0, da.bytes - baja), k = da.net === 'wifi' ? 0 : da.net === 'movil' ? 2 : -1;
      if (k >= 0) { _mas(v.t, k, dt); _mas(v.t, k + 1, bytes); }
      _mas(v.t, 4, bytes); _mas(v.t, 5, Math.min(bytes, gente + (local >= MB ? local : 0)));
      if (fr && !grande && !baja && !(act > 0) && gente < 32 * KB * Math.max(1, dt / H)) {
        var e = function(n) { return (fr.k[n] || [0])[0]; };
        [fr.ms, fr.cpu, e('candados'), e('esc_rapido'), bytes].forEach(function(x, i) { _mas(v.f, i, x); });
        if (k >= 0) { _mas(v.f, 5 + k, fr.ms); _mas(v.f, 6 + k, bytes); }
        _mas(v.f, 9, de('rele') + de('rele_app') + de('prestado')); _mas(v.f, 10, de('latido') + de('busca') + local);
      }
    }
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch (e2) {}
}

function _n(x) { return (x >= 20 ? Math.round(x) : Math.round(x * 10) / 10).toString().replace('.', ','); }
// «antes → ahora unidad» de fn(versión); «?» si esa versión no tiene lo mínimo; '' si ninguna de las dos
function _par(x, y, u, fn) { var a = fn(x), b = fn(y), s = function(z) { return z == null ? '?' : _n(z); }; return a == null && b == null ? '' : s(a) + ' → ' + s(b) + (u ? ' ' + u : ''); }
function _por(l, i, j, min, mul) { return function(v) { return v[l][j] >= min ? v[l][i] / v[l][j] * mul : null; }; } // v[l][i] por cada v[l][j]
function _junta(a, sep) { return a.filter(Boolean).join(sep); }
function _con(q, s) { return s ? q + ' ' + s : ''; }
function _juicio(antes, ahora) { var r = antes > 0 ? ahora / antes : ahora > 0 ? 9 : 1; return Math.abs(r - 1) < IGUAL ? 'igual' : r > 1 ? 'gasta más' : 'gasta menos'; } // i18n-ok: texto para el desarrollador
var FALTAN = 'faltan horas para saberlo'; // i18n-ok: texto para el desarrollador
// F-287: 22 h contra 7 h son días distintos (una noche quieta, una tarde de uso) y salía «gasta más» con la batería bajando menos: se juzga con la mitad de horas al menos
function _indice(v) { var f = v.f; return (f[1] * PESO.cpu + f[2] * PESO.cand + f[3] * PESO.esc) / f[0] + f[4] / MB / (f[0] / H) * PESO.mb; }
// lo que sale solo, comparado en la misma red y con el mismo peso de cada una: estar más tiempo fuera de casa no es gastar más
function _juicioDatos(x, y) {
  var hx = 0, hy = 0, a = 0, b = 0;
  [5, 7].forEach(function(i) { var m = x.f[i], n = y.f[i]; if (m < H || n < H) return; var w = Math.min(m, n); hx += m; hy += n; a += x.f[i + 1] / m * w; b += y.f[i + 1] / n * w; });
  return hx < MIN_JUICIO || hy < MIN_JUICIO ? FALTAN : _juicio(a, b);
}

/** La versión de ahora contra la anterior: la última con horas para juzgar o, si ninguna las tiene, la última. Una línea de batería y otra de datos. */
export function versionLineas() {
  var l = _lee(), y = l.filter(function(v) { return v.b === versionBuild(); })[0]; if (!y) return [];
  var antes = l.filter(function(v) { return v !== y && v.p[2] >= MIN_GUARDA; }).reverse(), x = antes.filter(function(v) { return v.f[0] >= MIN_JUICIO; })[0] || antes[0];
  if (!x) return ['gasto por versión: ' + y.b + ', ' + _n(y.f[0] / H) + ' h detrás; aún sin otra versión con que comparar']; // i18n-ok: texto para el desarrollador
  var p = function(u, l1, i, j, min, mul) { return _par(x, y, u, _por(l1, i, j, min, mul)); }, D = H / MB;
  var nex = _junta([_con('CPU', p('min/h', 'f', 1, 0, H, 60)), _con('candados', p('%', 'f', 2, 0, H, 100)), _con('escaneo rápido', p('%', 'f', 3, 0, H, 100))], ', '); // los datos, en su línea; i18n-ok: texto para el desarrollador
  var det = _junta([p('%/h', 'p', 3, 2, H, H), p('mAh/h', 'p', 7, 6, H, H)], ', '), vis = _junta([p('%/h', 'p', 1, 0, MIN_VISTA, H), p('mAh/h', 'p', 5, 4, MIN_VISTA, H)], ', ');
  if (vis) vis += ' (' + _n(x.p[0] / H) + ' → ' + _n(y.p[0] / H) + ' h)';
  var max = function(i) { return _par(x, y, '', function(v) { return v.c[0] >= H && v.c[i] || null; }); }, media = p('°C', 'c', 1, 0, H, 1); // no entra en el veredicto: depende del clima
  var cal = media && _junta(['temperatura media ' + media, _con('máx.', max(2)), _con('a la vista', max(3))], ', '); // i18n-ok: texto para el desarrollador
  var tel = _junta([_con('detrás', det), _con('a la vista', vis), cal], '; '); // i18n-ok: texto para el desarrollador
  var out = ['gasto por versión, ' + x.b + ' → ' + y.b + ' (' + _n(x.f[0] / H) + ' → ' + _n(y.f[0] / H) + ' h detrás): ' + _junta([_con('Nexbeat', nex), _con('teléfono (referencia):', tel)], ' · ') + ' ⇒ ' + (x.f[0] >= MIN_JUICIO && y.f[0] >= MIN_JUICIO && Math.min(x.f[0], y.f[0]) * 2 >= Math.max(x.f[0], y.f[0]) ? _juicio(_indice(x), _indice(y)) : FALTAN)]; // i18n-ok: texto para el desarrollador
  var parte = function(fn) { return _par(x, y, '%', function(v) { return v.f[4] > 0 && v.f[0] >= H ? 100 * Math.max(0, fn(v.f) / v.f[4]) : null; }); };
  var solo = _junta([_con('Wi-Fi', p('', 'f', 6, 5, H, D)), _con('móviles', p('', 'f', 8, 7, H, D))], ', '), todo = _junta([_con('Wi-Fi', p('', 't', 1, 0, H, D)), _con('móviles', p('', 't', 3, 2, H, D))], ', '); // i18n-ok: texto para el desarrollador
  var suyo = _par(x, y, '%', function(v) { return v.t[4] > 0 ? 100 * v.t[5] / v.t[4] : null; });
  if (solo || todo) out.push('datos, MB/h: ' + _junta([todo + (todo && suyo ? ' (chats ' + suyo + ')' : ''), _con('sale solo', solo) + (solo ? ' (sin causa ' + parte(function(f) { return f[4] - f[9] - f[10]; }) + ')' : '')], ' · ') + ' ⇒ ' + _juicioDatos(x, y)); // i18n-ok: texto para el desarrollador
  return out;
}
