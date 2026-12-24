// CAPAS (dueño 29-11, tras «Agradecimientos no abre» en la 3178: la hoja se abría DETRÁS de Ajustes por un z-index menor):
// «esa verificación de dónde queda una pantalla, si adelante o atrás, debes implementarla ya en todas las pruebas».
// PORQUÉ: una pantalla que se abre tapada no da error ni falla una prueba que solo mira si existe en el DOM; el usuario toca y «no pasa nada».
//
// Qué hace: en CADA prueba (jsdom vía native_mock.installWebCrypto y Chromium vía pw_harness.bootPhone) vigila lo que se pone a la vista
// directamente en <body> con position:fixed. Si al abrirse (o al mostrarse) queda DEBAJO de otra capa fija de pantalla completa que ya
// está a la vista (z-index mayor, o igual y más abajo en el DOM, que es la que gana), lo apunta. ci.js lo da por fallo de esa prueba
// («pantalla tapada: X debajo de Y»). Una capa marcada con data-nx-debajo="1" puede ir debajo a propósito (ninguna lo necesita hoy).
'use strict';
const fs = require('fs');

// Corre DENTRO de la página (jsdom o Chromium). Informa con window.__nxCapasReport(texto).
// El saludo de Navidad (del 24-12 al 6-1) sale solo y pide un toque: en las demás pruebas ya está visto, para que no dependan de la fecha.
// El saludo mismo lo prueba navidad.js. Va también en las pruebas de llamadas, que abren sus propias páginas.
const NAVIDAD_VISTA = `(function () { try { var hoy = new Date(), mes = hoy.getMonth(); localStorage.setItem('nexbeat_navidad_' + (mes === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear()), '1'); } catch (e) {} })();`;
const GUARD_SRC = NAVIDAD_VISTA + String.raw`(function () {
  if (window.__nxCapasOn) return; window.__nxCapasOn = true;
  var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
  function cs(el) { try { return window.getComputedStyle(el); } catch (e) { return el.style || {}; } }
  function zi(el) { var z = parseInt(cs(el).zIndex, 10); if (isNaN(z)) z = parseInt((el.style && el.style.zIndex) || '', 10); return isNaN(z) ? 0 : z; }
  function fixed(el) { return el.nodeType === 1 && ((el.style && el.style.position === 'fixed') || cs(el).position === 'fixed'); }
  function shown(el) {
    if (el.hidden) return false;
    var s = cs(el), st = el.style || {};
    if (s.display === 'none' || st.display === 'none' || s.visibility === 'hidden' || st.visibility === 'hidden') return false;
    if (String(s.opacity) === '0' || String(st.opacity) === '0') return false;
    return true;
  }
  function zero(v) { return v === '0' || v === '0px'; }
  // ¿Está de verdad sobre la pantalla? Un panel montado pero corrido afuera (translateX(-100%), como «Agregar» cerrado) no tapa nada.
  function onScreen(el) {
    var tr = String(cs(el).transform || (el.style && el.style.transform) || '');
    if (/translate[XY]?\(\s*-?100(\.0+)?%/.test(tr) || /translate3d\(\s*-?100%/.test(tr)) return false;
    if (/^matrix\(/.test(tr) && el.getBoundingClientRect) {
      var r = el.getBoundingClientRect(), W = window.innerWidth || 0, H = window.innerHeight || 0;
      if (r.width > 0 && W > 0 && (r.right <= 1 || r.left >= W - 1 || r.bottom <= 1 || r.top >= H - 1)) return false;
    }
    return true;
  }
  function full(el) {
    var st = el.style || {}, a = el.getAttribute('style') || '', s = cs(el);
    if (zero(st.inset) || /(^|;)\s*inset\s*:\s*0(px)?\s*(;|$)/.test(a)) return true;
    var t = st.top || s.top, l = st.left || s.left, r = st.right || s.right, b = st.bottom || s.bottom;
    if (zero(t) && zero(l) && zero(r) && zero(b)) return true;
    var w = st.width || '', h = st.height || '';
    if ((w === '100%' || w === '100vw') && (h === '100%' || h === '100vh' || h === '100dvh')) return true;
    // jsdom no entiende «inset» y lo borra del estilo: una capa fija SIN ninguna posición ni tamaño propio se toma como de pantalla
    // completa (en Chromium «inset:0» sí llega como top/left/right/bottom 0 y entra arriba)
    function none(v) { return !v || v === 'auto'; }
    return none(st.top) && none(st.left) && none(st.right) && none(st.bottom) && none(st.width) && none(st.height) && none(s.top) && none(s.bottom);
  }
  function desc(el) {
    var d = el.id ? '#' + el.id : (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.tagName.toLowerCase());
    return d + ' (z ' + zi(el) + ')';
  }
  // Pantallas BASE de la app (se construyen al arrancar y viven debajo de lo que se abra encima: no son «algo que se abre»)
  var BASE = { 'ble-panel': 1, 'ble-overlay': 1, 'ble-fab-btn': 1, 'estados-screen': 1, 'nexo-est-edge': 1 };
  // Pantallas de ARRANQUE que tapan todo a propósito mientras carga
  // (y la del NOMBRE de un teléfono nuevo: es obligatoria y nada se puede tocar detrás; las pruebas que no ponen nombre manejan la app
  // por código debajo de ella, cosa que una persona no puede hacer)
  var BOOT = { 'splash-native': 1, 'nexo-name-overlay': 1, 'nexo-lock': 1 }; // nexo-lock: la app BLOQUEADA tapa todo a propósito
  function check(n, before) {
    if (!n || !n.isConnected || !document.body || n.parentNode !== document.body) return;
    if (!fixed(n) || !shown(n) || BASE[n.id] || (n.getAttribute && n.getAttribute('data-nx-debajo') === '1')) return;
    var kids = Array.prototype.slice.call(document.body.children), i = kids.indexOf(n), zn = zi(n);
    if (zn < 0) return; // z negativo = va detrás a propósito (p. ej. un <video> que solo se usa para procesar)
    for (var j = 0; j < kids.length; j++) {
      var e = kids[j];
      // solo cuenta lo que YA estaba a la vista cuando se abrió esta capa (si algo se abre DESPUÉS encima, la tapa a propósito)
      if (e === n || BOOT[e.id] || (before && before.indexOf(e) < 0) || !fixed(e) || !shown(e) || !full(e) || !onScreen(e)) continue;
      var ze = zi(e);
      if (ze > zn || (ze === zn && j > i)) {
        var msg = desc(n) + ' debajo de ' + desc(e);
        try { window.__nxCapasReport && window.__nxCapasReport(msg); } catch (x) {}
        return;
      }
    }
  }
  // al momento (la capa puede cerrarse enseguida) y otra vez a los 60 ms (por si su estilo se pone después de añadirla)
  function later(n) {
    var before = document.body ? Array.prototype.slice.call(document.body.children).filter(function (e) { return e !== n && shown(e) && onScreen(e); }) : []; // 30-11: solo lo que YA se veía (la pista de Estados salió y a los 60 ms la prueba abrió «Agregar» por código: falso aviso en impostor.js). 14-12 (estadostiktok #3368): «Agregar» cerrado está montado y sin ocultar pero corrido afuera; sin onScreen contaba como ya a la vista y volvía el mismo falso aviso
    check(n, before); setTimeout(function () { check(n, before); }, 60);
  }
  function start() {
    var mo = new MutationObserver(function (list) {
      list.forEach(function (m) {
        // solo lo que se AÑADE (una capa que «se abre»); un cambio de clase de algo que ya estaba no es abrir nada
        if (m.type === 'childList' && m.target === document.body) Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) later(n); });
      });
    });
    mo.observe(document.body, { childList: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();`;

// Archivo donde cada prueba deja lo que encontró (ci.js le pasa uno distinto a cada prueba en NX_CAPAS_FILE)
function _report(msg) {
  const f = process.env.NX_CAPAS_FILE; if (!f) return;
  try { fs.appendFileSync(f, msg + '\n'); } catch (e) {}
}

// jsdom: se llama al arrancar cada «teléfono» (antes de que corra la app)
function installJsdom(win) {
  if (!win || win.__nxCapasReport) return;
  win.__nxCapasReport = _report;
  try { win.eval(GUARD_SRC); } catch (e) {}
}

// Chromium (Playwright): antes de abrir la página
async function installPage(page) {
  try { await page.exposeFunction('__nxCapasReport', _report); } catch (e) {}
  try { await page.addInitScript(GUARD_SRC); } catch (e) {}
}

module.exports = { GUARD_SRC, NAVIDAD_VISTA, installJsdom, installPage };
