/**
 * modo_sol.js — Modo sol (dueño 01-12: «salí al exterior, bajo el sol directo la pantalla se ve muy oscura y la lectura se dificulta»).
 * Al sol, un fondo negro con letra clara se «lava» con el reflejo; negro sobre blanco se lee mucho mejor. Tres opciones en
 * Ajustes → Apariencia: «Automático» (de fábrica: según la luz que mide el teléfono), «Siempre oscuro» y «Siempre claro».
 * Cómo se ve: la clase `nx-sol` en <html> pasa la app a colores claros (sol_pintor.js: solo los colores de la interfaz; fotos,
 * vídeos, emojis, avatares, stickers, TUS burbujas y el fondo elegido se quedan como siempre).
 * Cuándo (Automático): el sensor de luz del teléfono (nativo `lightSensor`, PluginLight.kt; solo con la app a la vista). Entra AL
 * INSTANTE con ≥ 15 000 lux (sol directo; dueño 02-12: al salir al sol no hay que esperar) y sale con ≤ 5 000 lux sostenidos 3 s:
 * bajo un árbol o un toldo un momento no parpadea.
 * `decidir` es PURO (la prueba lo comprueba sin teléfono). Se guarda solo en este teléfono (archivo cifrado en reposo).
 */
import { t } from './i18n.js';
import { solAplicar } from './sol_pintor.js'; // 02-12: los colores claros sin filtros (emojis, fotos y tus burbujas no se tocan)

export var SOL_FILE = 'nexo_sol.json';
export var MODOS = ['auto', 'oscuro', 'claro'];
export var SOL = Object.freeze({ ENTRA_LUX: 15000, ENTRA_MS: 0, SALE_LUX: 5000, SALE_MS: 3000 });

// estado: { on, cand ('on'|'off'|null), desde } → el siguiente estado con una lectura de lux a la hora `now`
export function decidir(estado, lux, now) {
  var e = estado ? { on: !!estado.on, cand: estado.cand || null, desde: estado.desde || 0 } : { on: false, cand: null, desde: 0 };
  if (typeof lux !== 'number' || !isFinite(lux) || lux < 0) return e;
  var quiere = e.on ? (lux <= SOL.SALE_LUX ? 'off' : null) : (lux >= SOL.ENTRA_LUX ? 'on' : null);
  if (!quiere) { e.cand = null; e.desde = 0; return e; }
  if (e.cand !== quiere) { e.cand = quiere; e.desde = now; }
  if (now - e.desde >= (quiere === 'on' ? SOL.ENTRA_MS : SOL.SALE_MS)) { e.on = quiere === 'on'; e.cand = null; e.desde = 0; }
  return e;
}

var _modo = 'auto', _est = { on: false, cand: null, desde: 0 }, _lsn = null, _timer = null, _lastLux = -1, _visto = false;
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

export function modoSol() { return _modo; }
export function solActivo() { return _modo === 'claro' || (_modo === 'auto' && _est.on); }

function _pintar() {
  try {
    var root = document.documentElement, on = solActivo();
    if (root.classList.contains('nx-sol') !== on) {
      if (on) solAplicar(true); // primero los colores claros, luego la clase: entra de una vez, sin un instante a medias
      root.classList.toggle('nx-sol', on);
      if (!on) solAplicar(false);
      console.log('[SOL] ' + (on ? 'colores claros' : 'colores oscuros') + ' (' + _modo + (_lastLux >= 0 ? ', ' + _lastLux + ' lux' : '') + ')');
      try { if (typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nexo:sol', { detail: { on: on } })); } catch (e2) {}
    }
  } catch (e) {}
}

// Una lectura del sensor (también la usa la prueba)
export function notaLux(lux, now) {
  _lastLux = Math.round(lux);
  _est = decidir(_est, lux, now || Date.now());
  _pintar();
  // con una decisión a medias, se vuelve a mirar al vencer su plazo (el sensor solo avisa si la luz cambia)
  if (_timer) { clearTimeout(_timer); _timer = null; }
  if (_est.cand && typeof setTimeout === 'function') {
    var falta = (_est.cand === 'on' ? SOL.ENTRA_MS : SOL.SALE_MS) - ((now || Date.now()) - _est.desde) + 50;
    _timer = setTimeout(function() { _timer = null; notaLux(_lastLux, Date.now()); }, Math.max(50, falta));
  }
}

function _sensor(on) {
  var p = _pl();
  if (!p || typeof p.lightSensor !== 'function') return;
  try {
    if (on && !_lsn && typeof p.addListener === 'function') {
      var r = p.addListener('onAmbientLight', function(d) { if (d && typeof d.lux === 'number') notaLux(d.lux, Date.now()); });
      _lsn = r || true;
    }
    Promise.resolve(p.lightSensor({ on: !!on })).catch(function() {});
  } catch (e) {}
}
function _ajustarSensor() {
  var visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  _sensor(_modo === 'auto' && visible);
  if (_modo !== 'auto') { _est = { on: false, cand: null, desde: 0 }; if (_timer) { clearTimeout(_timer); _timer = null; } }
  _pintar();
}

export function setModoSol(m) {
  _modo = MODOS.indexOf(m) >= 0 ? m : 'auto';
  _ajustarSensor();
  var p = _pl();
  try { if (p && typeof p.saveToFile === 'function') Promise.resolve(p.saveToFile({ filename: SOL_FILE, content: JSON.stringify({ modo: _modo }) })).catch(function() {}); } catch (e) {}
  return _modo;
}

// Al arrancar la app
export function loadModoSol() {
  if (!_visto && typeof document !== 'undefined' && document.addEventListener) {
    _visto = true;
    document.addEventListener('visibilitychange', _ajustarSensor);
  }
  var p = _pl();
  var fin = function() { _ajustarSensor(); };
  if (!p || typeof p.loadFromFile !== 'function') { fin(); return Promise.resolve(); }
  try {
    return Promise.resolve(p.loadFromFile({ filename: SOL_FILE })).then(function(r) {
      var o = null; try { o = r && r.exists && r.content ? JSON.parse(r.content) : null; } catch (e) {}
      _modo = o && MODOS.indexOf(o.modo) >= 0 ? o.modo : 'auto';
      fin();
    }).catch(fin);
  } catch (e) { fin(); return Promise.resolve(); }
}

// ---- Ajustes → Apariencia ----
export function solCardHtml() {
  return '<div class="apar-lbl">' + t('sol_title', 'Modo sol') + '</div>' +
    '<div class="nx-sub">' + t('sol_sub', 'Al sol directo la app pasa a colores claros para que se lea mejor.') + '</div>' +
    '<div class="apar-seg" id="apar-sol"><button type="button" data-s="auto">' + t('sol_auto', 'Automático') + '</button>' +
    '<button type="button" data-s="oscuro">' + t('sol_dark', 'Siempre oscuro') + '</button>' +
    '<button type="button" data-s="claro">' + t('sol_light', 'Siempre claro') + '</button></div>';
}
export function solWire(sheet) {
  var bs = sheet.querySelectorAll('#apar-sol button');
  var pintar = function() { Array.prototype.forEach.call(bs, function(b) { b.classList.toggle('on', b.getAttribute('data-s') === _modo); }); };
  Array.prototype.forEach.call(bs, function(b) { b.onclick = function() { setModoSol(b.getAttribute('data-s')); pintar(); }; });
  pintar();
}

if (typeof window !== 'undefined') window.__nexoSol = { notaLux: notaLux, setModoSol: setModoSol, solActivo: solActivo }; // gancho de pruebas
