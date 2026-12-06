/**
 * i18n.js (#132, pedido del dueño 30-10) — selección de idioma de NEXO.
 * Idiomas: español (es), italiano (it), inglés (en), portugués de Brasil (pt) y francés (fr) (3123). Para añadir uno: su archivo en src/ui/i18n/ (mismas claves), importarlo
 * aquí en TABLES y sumarlo a LANGS/LANG_NAMES.
 *   - Por DEFECTO se ajusta al idioma del TELÉFONO (el primero de su lista que tengamos; si ninguno, inglés — dueño 06-12) (navigator.languages, el mismo criterio que cobro.js usa para la moneda
 *     «del país/idioma del teléfono»). NO usa GPS ni pide permisos (encaja con la privacidad de NEXO). El dueño confirmó
 *     este criterio el 30-10.
 *   - Se puede CAMBIAR en Perfil → Ajustes (🌐 Idioma); la elección se guarda por teléfono en localStorage (NO viaja).
 *   - `t(clave)` devuelve el texto en el idioma actual; si falta la traducción cae al ESPAÑOL (base) y luego a la propia
 *     clave, así que nunca rompe aunque una zona todavía no esté traducida.
 *   - Al cambiar el idioma se emite `nexo:lang` y la app recarga para aplicarlo en todas las pantallas.
 *   - `applyStaticI18n(root)` traduce el HTML estático marcado con data-i18n / data-i18n-ph / data-i18n-title.
 * Los textos van en un archivo por idioma (src/ui/i18n/es.js, it.js, en.js; reestructuración 15-11): t() busca en el del idioma
 * activo y, si falta, en el español. Sin dependencias: se prueba en Node (tests/sim/i18n.js) sin construir.
 */
'use strict';
import ES from './i18n/es.js';
import IT from './i18n/it.js';
import EN from './i18n/en.js';
import PT from './i18n/pt.js'; // 3123 (dueño 15-11): portugués de Brasil
import FR from './i18n/fr.js'; // 3123: francés
// 22-11: segunda parte de cada idioma (la primera llegó al tope de 1000 líneas por archivo); los textos nuevos van en <idioma>_b.js
import ES_B from './i18n/es_b.js';
import IT_B from './i18n/it_b.js';
import EN_B from './i18n/en_b.js';
import PT_B from './i18n/pt_b.js';
import FR_B from './i18n/fr_b.js';

export var LANGS = ['es', 'it', 'en', 'pt', 'fr'];
export var LANG_NAMES = { es: 'Español', it: 'Italiano', en: 'English', pt: 'Português (Brasil)', fr: 'Français' };

// Textos: un archivo por idioma en src/ui/i18n/ (reestructuración 15-11, tools/partir_i18n.cjs). El español es el texto original
// (el simulador se fija a español, así que las pruebas que comprueban textos en español siguen pasando) y el respaldo de todos.
function _join(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
var TABLES = { es: _join(ES, ES_B), it: _join(IT, IT_B), en: _join(EN, EN_B), pt: _join(PT, PT_B), fr: _join(FR, FR_B) };

// El idioma del teléfono: se recorre la lista de idiomas preferidos (navigator.languages, en orden) y gana el primero que
// tengamos; si ninguno es nuestro → inglés (dueño 06-12: un teléfono en alemán o japonés entiende antes inglés que español).
export function pickLang(list) {
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    var two = String(arr[i] || '').toLowerCase().slice(0, 2);
    if (LANGS.indexOf(two) >= 0) return two;
  }
  return 'en';
}
function detectLang() {
  try {
    var nav = (typeof navigator !== 'undefined') ? navigator : null;
    var list = (nav && nav.languages && nav.languages.length) ? Array.prototype.slice.call(nav.languages) : [];
    if (nav && nav.language) list.push(nav.language);
    return pickLang(list);
  } catch (e) { return 'en'; }
}

var _lang = null; // caché del idioma activo

// Idioma activo: el guardado (si vale), si no el del teléfono (o inglés si no tenemos ninguno de los suyos). Se cachea tras el primero.
export function getLang() {
  // Semilla para pruebas/sim: una pantalla de pruebas puede fijar el idioma con window.NEXO_FORCE_LANG (el simulador lo
  // pone en español para que los textos sean deterministas; los teléfonos reales no lo tienen y siguen su locale).
  try {
    if (typeof window !== 'undefined' && window.NEXO_FORCE_LANG && LANGS.indexOf(window.NEXO_FORCE_LANG) >= 0) return window.NEXO_FORCE_LANG;
  } catch (e) {}
  if (_lang) return _lang;
  try {
    var s = (typeof localStorage !== 'undefined') ? localStorage.getItem('nexo_lang') : null;
    if (s && LANGS.indexOf(s) >= 0) { _lang = s; return _lang; }
  } catch (e) {}
  _lang = detectLang();
  return _lang;
}

// Cambiar el idioma: se guarda y se avisa (la app recarga para aplicarlo en todas las pantallas). Un idioma desconocido
// se ignora (defensivo).
export function setLang(l) {
  if (LANGS.indexOf(l) < 0) return getLang();
  _lang = l;
  try { if (typeof localStorage !== 'undefined') localStorage.setItem('nexo_lang', l); } catch (e) {}
  try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nexo:lang', { detail: { lang: l } })); } catch (e) {}
  syncNativeLang();
  return l;
}

// 3122: los avisos del teléfono (los pone el nativo, también con la app cerrada) en el idioma de la app: se le dice al arrancar y al
// cambiarlo. Sin nativo (simulador) no hace nada.
export function syncNativeLang() {
  try {
    var pl = (typeof window !== 'undefined') && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
    if (pl && typeof pl.setAppLang === 'function') Promise.resolve(pl.setAppLang({ lang: getLang() })).catch(function() {});
  } catch (e) {}
}

// Texto por clave en el idioma actual; cae al español y luego a la clave (o al fallback dado). Nunca lanza.
export function t(key, fallback) {
  var tl = TABLES[getLang()];
  if (tl && Object.prototype.hasOwnProperty.call(tl, key) && tl[key] != null) return tl[key];
  if (Object.prototype.hasOwnProperty.call(ES, key) && ES[key] != null) return ES[key];
  return (fallback != null) ? fallback : key;
}

export function langName(l) { return LANG_NAMES[l] || l; }

// Traduce el HTML estático marcado: data-i18n (textContent), data-i18n-ph (placeholder), data-i18n-title (title).
// Se llama al arrancar y tras cambiar idioma (aunque el cambio recarga la app, es barato y deja todo coherente).
export function applyStaticI18n(root) {
  try {
    var r = root || (typeof document !== 'undefined' ? document : null);
    if (!r || typeof r.querySelectorAll !== 'function') return;
    r.querySelectorAll('[data-i18n]').forEach(function(el) { var k = el.getAttribute('data-i18n'); if (k) el.textContent = t(k); });
    r.querySelectorAll('[data-i18n-ph]').forEach(function(el) { var k = el.getAttribute('data-i18n-ph'); if (k) el.setAttribute('placeholder', t(k)); });
    r.querySelectorAll('[data-i18n-title]').forEach(function(el) { var k = el.getAttribute('data-i18n-title'); if (k) el.setAttribute('title', t(k)); });
    r.querySelectorAll('[data-i18n-label]').forEach(function(el) { var k = el.getAttribute('data-i18n-label'); if (k) el.setAttribute('data-label', t(k)); }); // etiqueta que el CSS pinta con attr(data-label) (menú «+»)
  } catch (e) {}
}

// Solo para pruebas: reinicia la caché (para comprobar la detección por locale sin recargar el módulo).
export function _resetForTest() { _lang = null; }
