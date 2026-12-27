/**
 * i18n.js (#132, pedido del dueño 30-10) — selección de idioma de NEXO.
 * Idiomas: español (es), italiano (it), inglés (en), portugués de Brasil (pt) y francés (fr) (3123). Para añadir uno: su archivo en src/ui/i18n/ (mismas claves), importarlo
 * aquí en LOADERS (y NativeText.kt para los avisos) y sumarlo a LANGS/LANG_NAMES.
 *   - Por DEFECTO se ajusta al idioma del TELÉFONO (el primero de su lista que tengamos; si ninguno, inglés — dueño 06-12) (navigator.languages, el mismo criterio que cobro.js usa para la moneda
 *     «del país/idioma del teléfono»). NO usa GPS ni pide permisos (encaja con la privacidad de NEXO). El dueño confirmó
 *     este criterio el 30-10.
 *   - Se puede CAMBIAR en Perfil → Ajustes (🌐 Idioma); la elección se guarda por teléfono en localStorage (NO viaja).
 *   - `t(clave)` devuelve el texto en el idioma actual; si falta la traducción cae al ESPAÑOL (base) y luego a la propia
 *     clave, así que nunca rompe aunque una zona todavía no esté traducida.
 *   - Al cambiar el idioma se emite `nexo:lang` y la app recarga para aplicarlo en todas las pantallas.
 *   - `applyStaticI18n(root)` traduce el HTML estático marcado con data-i18n / data-i18n-ph / data-i18n-title.
 * Los textos van en un archivo por idioma (src/ui/i18n/es.js, it.js, en.js; reestructuración 15-11): t() busca en el del idioma
 * activo y, si falta, en el español. Desde el 06-12 cada idioma salvo el español se carga aparte al arrancar (loadLang/ensureLang). Sin dependencias: se prueba en Node (tests/sim/i18n.js) sin construir.
 */
'use strict';
import ES from './i18n/es.js';
// 22-11: segunda parte de cada idioma (la primera llegó al tope de 1000 líneas por archivo); 25-12: y la tercera, por lo mismo; los textos nuevos van en <idioma>_c.js
import ES_B from './i18n/es_b.js'; import ES_C from './i18n/es_c.js';

export var LANGS = ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg'];
export var LANG_NAMES = { es: 'Español', it: 'Italiano', en: 'English', pt: 'Português (Brasil)', fr: 'Français', de: 'Deutsch', id: 'Bahasa Indonesia', hi: 'हिन्दी', uk: 'Українська', ru: 'Русский', tr: 'Türkçe', vi: 'Tiếng Việt', th: 'ไทย', tl: 'Filipino', ar: 'العربية', ja: '日本語', ko: '한국어', zh: '中文（简体）', fa: 'فارسی', ur: 'اردو', my: 'မြန်မာ', sw: 'Kiswahili', am: 'አማርኛ', bn: 'বাংলা', ps: 'پښتو', ne: 'नेपाली', ha: 'Hausa', ht: 'Kreyòl ayisyen', mg: 'Malagasy' };
// Idiomas que se escriben de derecha a izquierda (el documento lleva dir="rtl")
export var RTL_LANGS = ['ar', 'fa', 'ur', 'ps'];

// Textos: un archivo por idioma en src/ui/i18n/ (reestructuración 15-11, tools/partir_i18n.cjs). El español es el texto original
// (el simulador se fija a español, así que las pruebas que comprueban textos en español siguen pasando) y el respaldo de todos.
// 06-12 (idiomas nuevos): SOLO el español va en el paquete inicial; cada otro idioma es un trozo aparte que se carga al arrancar
// (loadLang, antes de main.js: src/entry.js). PORQUÉ: con 19 idiomas el paquete inicial pasaría de ~0,5 a ~1,7 MB que todos abren y
// casi nadie usa (cada teléfono usa uno). Webpack hace un archivo por idioma (js/i18n-<idioma>.*.chunk.js) que va dentro de la APK.
function _join(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
var TABLES = { es: _join(_join(ES, ES_B), ES_C) };
// Para que webpack vea cada import por separado (un trozo por idioma), la ruta va escrita entera en cada uno.
var LOADERS = {
  it: function() { return Promise.all([import(/* webpackChunkName: "i18n-it" */ './i18n/it.js'), import(/* webpackChunkName: "i18n-it" */ './i18n/it_b.js'), import(/* webpackChunkName: "i18n-it" */ './i18n/it_c.js')]); },
  en: function() { return Promise.all([import(/* webpackChunkName: "i18n-en" */ './i18n/en.js'), import(/* webpackChunkName: "i18n-en" */ './i18n/en_b.js'), import(/* webpackChunkName: "i18n-en" */ './i18n/en_c.js')]); },
  pt: function() { return Promise.all([import(/* webpackChunkName: "i18n-pt" */ './i18n/pt.js'), import(/* webpackChunkName: "i18n-pt" */ './i18n/pt_b.js'), import(/* webpackChunkName: "i18n-pt" */ './i18n/pt_c.js')]); }, // 3123 (dueño 15-11): portugués de Brasil
  fr: function() { return Promise.all([import(/* webpackChunkName: "i18n-fr" */ './i18n/fr.js'), import(/* webpackChunkName: "i18n-fr" */ './i18n/fr_b.js'), import(/* webpackChunkName: "i18n-fr" */ './i18n/fr_c.js')]); }, // 3123: francés
  de: function() { return Promise.all([import(/* webpackChunkName: "i18n-de" */ './i18n/de.js'), import(/* webpackChunkName: "i18n-de" */ './i18n/de_b.js'), import(/* webpackChunkName: "i18n-de" */ './i18n/de_c.js')]); },
  id: function() { return Promise.all([import(/* webpackChunkName: "i18n-id" */ './i18n/id.js'), import(/* webpackChunkName: "i18n-id" */ './i18n/id_b.js'), import(/* webpackChunkName: "i18n-id" */ './i18n/id_c.js')]); },
  hi: function() { return Promise.all([import(/* webpackChunkName: "i18n-hi" */ './i18n/hi.js'), import(/* webpackChunkName: "i18n-hi" */ './i18n/hi_b.js'), import(/* webpackChunkName: "i18n-hi" */ './i18n/hi_c.js')]); },
  uk: function() { return Promise.all([import(/* webpackChunkName: "i18n-uk" */ './i18n/uk.js'), import(/* webpackChunkName: "i18n-uk" */ './i18n/uk_b.js'), import(/* webpackChunkName: "i18n-uk" */ './i18n/uk_c.js')]); },
  ru: function() { return Promise.all([import(/* webpackChunkName: "i18n-ru" */ './i18n/ru.js'), import(/* webpackChunkName: "i18n-ru" */ './i18n/ru_b.js'), import(/* webpackChunkName: "i18n-ru" */ './i18n/ru_c.js')]); },
  tr: function() { return Promise.all([import(/* webpackChunkName: "i18n-tr" */ './i18n/tr.js'), import(/* webpackChunkName: "i18n-tr" */ './i18n/tr_b.js'), import(/* webpackChunkName: "i18n-tr" */ './i18n/tr_c.js')]); },
  vi: function() { return Promise.all([import(/* webpackChunkName: "i18n-vi" */ './i18n/vi.js'), import(/* webpackChunkName: "i18n-vi" */ './i18n/vi_b.js'), import(/* webpackChunkName: "i18n-vi" */ './i18n/vi_c.js')]); },
  th: function() { return Promise.all([import(/* webpackChunkName: "i18n-th" */ './i18n/th.js'), import(/* webpackChunkName: "i18n-th" */ './i18n/th_b.js'), import(/* webpackChunkName: "i18n-th" */ './i18n/th_c.js')]); },
  tl: function() { return Promise.all([import(/* webpackChunkName: "i18n-tl" */ './i18n/tl.js'), import(/* webpackChunkName: "i18n-tl" */ './i18n/tl_b.js'), import(/* webpackChunkName: "i18n-tl" */ './i18n/tl_c.js')]); },
  ar: function() { return Promise.all([import(/* webpackChunkName: "i18n-ar" */ './i18n/ar.js'), import(/* webpackChunkName: "i18n-ar" */ './i18n/ar_b.js'), import(/* webpackChunkName: "i18n-ar" */ './i18n/ar_c.js')]); },
  ja: function() { return Promise.all([import(/* webpackChunkName: "i18n-ja" */ './i18n/ja.js'), import(/* webpackChunkName: "i18n-ja" */ './i18n/ja_b.js'), import(/* webpackChunkName: "i18n-ja" */ './i18n/ja_c.js')]); },
  ko: function() { return Promise.all([import(/* webpackChunkName: "i18n-ko" */ './i18n/ko.js'), import(/* webpackChunkName: "i18n-ko" */ './i18n/ko_b.js'), import(/* webpackChunkName: "i18n-ko" */ './i18n/ko_c.js')]); },
  zh: function() { return Promise.all([import(/* webpackChunkName: "i18n-zh" */ './i18n/zh.js'), import(/* webpackChunkName: "i18n-zh" */ './i18n/zh_b.js'), import(/* webpackChunkName: "i18n-zh" */ './i18n/zh_c.js')]); },
  fa: function() { return Promise.all([import(/* webpackChunkName: "i18n-fa" */ './i18n/fa.js'), import(/* webpackChunkName: "i18n-fa" */ './i18n/fa_b.js'), import(/* webpackChunkName: "i18n-fa" */ './i18n/fa_c.js')]); },
  ur: function() { return Promise.all([import(/* webpackChunkName: "i18n-ur" */ './i18n/ur.js'), import(/* webpackChunkName: "i18n-ur" */ './i18n/ur_b.js'), import(/* webpackChunkName: "i18n-ur" */ './i18n/ur_c.js')]); },
  my: function() { return Promise.all([import(/* webpackChunkName: "i18n-my" */ './i18n/my.js'), import(/* webpackChunkName: "i18n-my" */ './i18n/my_b.js'), import(/* webpackChunkName: "i18n-my" */ './i18n/my_c.js')]); },
  sw: function() { return Promise.all([import(/* webpackChunkName: "i18n-sw" */ './i18n/sw.js'), import(/* webpackChunkName: "i18n-sw" */ './i18n/sw_b.js'), import(/* webpackChunkName: "i18n-sw" */ './i18n/sw_c.js')]); },
  am: function() { return Promise.all([import(/* webpackChunkName: "i18n-am" */ './i18n/am.js'), import(/* webpackChunkName: "i18n-am" */ './i18n/am_b.js'), import(/* webpackChunkName: "i18n-am" */ './i18n/am_c.js')]); },
  bn: function() { return Promise.all([import(/* webpackChunkName: "i18n-bn" */ './i18n/bn.js'), import(/* webpackChunkName: "i18n-bn" */ './i18n/bn_b.js'), import(/* webpackChunkName: "i18n-bn" */ './i18n/bn_c.js')]); },
  ps: function() { return Promise.all([import(/* webpackChunkName: "i18n-ps" */ './i18n/ps.js'), import(/* webpackChunkName: "i18n-ps" */ './i18n/ps_b.js'), import(/* webpackChunkName: "i18n-ps" */ './i18n/ps_c.js')]); },
  ne: function() { return Promise.all([import(/* webpackChunkName: "i18n-ne" */ './i18n/ne.js'), import(/* webpackChunkName: "i18n-ne" */ './i18n/ne_b.js'), import(/* webpackChunkName: "i18n-ne" */ './i18n/ne_c.js')]); },
  ha: function() { return Promise.all([import(/* webpackChunkName: "i18n-ha" */ './i18n/ha.js'), import(/* webpackChunkName: "i18n-ha" */ './i18n/ha_b.js'), import(/* webpackChunkName: "i18n-ha" */ './i18n/ha_c.js')]); },
  ht: function() { return Promise.all([import(/* webpackChunkName: "i18n-ht" */ './i18n/ht.js'), import(/* webpackChunkName: "i18n-ht" */ './i18n/ht_b.js'), import(/* webpackChunkName: "i18n-ht" */ './i18n/ht_c.js')]); },
  mg: function() { return Promise.all([import(/* webpackChunkName: "i18n-mg" */ './i18n/mg.js'), import(/* webpackChunkName: "i18n-mg" */ './i18n/mg_b.js'), import(/* webpackChunkName: "i18n-mg" */ './i18n/mg_c.js')]); }
};
var _loading = {};
// Carga los textos de un idioma (una vez). Si no se puede (archivo que falta), el idioma queda con el respaldo en español. Nunca rechaza.
export function loadLang(l) {
  if (TABLES[l] || !LOADERS[l]) return Promise.resolve(!!TABLES[l]);
  if (!_loading[l]) {
    _loading[l] = LOADERS[l]().then(function(m) { TABLES[l] = _join(_join(m[0].default, m[1].default), m[2].default); return true; }, function(e) {
      try { console.warn('[i18n] no se pudo cargar el idioma ' + l + ': ' + (e && e.message)); } catch (e2) {}
      delete _loading[l]; return false;
    });
  }
  return _loading[l];
}
// El idioma activo, cargado (y la dirección del documento puesta). Se espera ANTES de arrancar la app (src/entry.js).
export function ensureLang() {
  var l = getLang();
  applyDir(l);
  // Pruebas (el simulador fija NEXO_FORCE_LANG y algunas cambian de idioma sin recargar): todos cargados. Un teléfono no lo tiene.
  try { if (typeof window !== 'undefined' && window.NEXO_FORCE_LANG) return Promise.all(LANGS.map(loadLang)).then(function() { return true; }); } catch (e) {}
  return loadLang(l);
}
// dir="rtl" en el documento para los idiomas de derecha a izquierda
export function applyDir(l) {
  try { if (typeof document !== 'undefined' && document.documentElement) { var rtl = RTL_LANGS.indexOf(l || getLang()) >= 0; document.documentElement.setAttribute('dir', rtl ? 'rtl' : 'ltr'); document.documentElement.setAttribute('lang', l || getLang()); } } catch (e) {}
}
// Solo para pruebas (Node, sin build): todos los idiomas cargados
export function _loadAllForTest() { return Promise.all(LANGS.map(loadLang)); }

// El idioma del teléfono: se recorre la lista de idiomas preferidos (navigator.languages, en orden) y gana el primero que
// tengamos; si ninguno es nuestro → inglés (dueño 06-12: un teléfono en alemán o japonés entiende antes inglés que español).
export function pickLang(list) {
  var arr = list || [];
  for (var i = 0; i < arr.length; i++) {
    var low = String(arr[i] || '').toLowerCase(), two = low.slice(0, 2);
    // 06-12: códigos que no son las 2 primeras letras: filipino «fil» (no es finés «fi») → tl; indonesio antiguo «in» → id
    if (/^fil\b/.test(low)) two = 'tl'; else if (/^in\b/.test(low)) two = 'id'; else if (/^prs\b/.test(low)) two = 'fa'; // F-205: el darí de Afganistán se lee en persa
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
    r.querySelectorAll('[data-i18n-aria]').forEach(function(el) { var k = el.getAttribute('data-i18n-aria'); if (k) el.setAttribute('aria-label', t(k)); });
    r.querySelectorAll('[data-i18n-label]').forEach(function(el) { var k = el.getAttribute('data-i18n-label'); if (k) { el.setAttribute('data-label', t(k)); el.setAttribute('aria-label', t(k)); el.setAttribute('role', 'button'); } }); // etiqueta que el CSS pinta con attr(data-label) (menú «+»)
  } catch (e) {}
}

// Solo para pruebas: reinicia la caché (para comprobar la detección por locale sin recargar el módulo).
export function _resetForTest() { _lang = null; }

// F-222 (dueño 27-12: «el ID ya no debe de aparecer… ya debe de aparecer el nombre»): lo que se enseña de quien aún no se sabe el nombre. El Nexbeat ID
// sale solo en la ficha de esa persona (y en mi perfil), nunca como nombre.
export var ES_ID = /^nx[0-9a-z]{8}$/i;
export function sinNombre() { return t('alguien_nuevo', 'Alguien nuevo'); }
/** El primer nombre que haya (un ID guardado como nombre no lo es: así entraban los contactos sin nombre); si no, «Alguien nuevo». */
export function nombreO() { for (var i = 0; i < arguments.length; i++) { var s = String(arguments[i] || '').trim(); if (s && !ES_ID.test(s)) return s; } return sinNombre(); }
/** En las pantallas de un grupo (dueño 27-12: ahí nadie es «Alguien nuevo»): quien no tenga ninguno, porque no se lo ha puesto ni quien lo invitó, «Sin nombre». */
export function nombreG() { for (var i = 0; i < arguments.length; i++) { var s = String(arguments[i] || '').trim(); if (s && !ES_ID.test(s)) return s; } return t('bg_sin_nombre', 'Sin nombre'); }
export function esSinNombre(n) { return n === sinNombre() || n === t('bg_sin_nombre', 'Sin nombre'); }
