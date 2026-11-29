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
const GUARD_SRC = String.raw`(function () {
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
  function check(n) {
    if (!n || !n.isConnected || !document.body || n.parentNode !== document.body) return;
    if (!fixed(n) || !shown(n) || (n.getAttribute && n.getAttribute('data-nx-debajo') === '1')) return;
    var kids = Array.prototype.slice.call(document.body.children), i = kids.indexOf(n), zn = zi(n);
    for (var j = 0; j < kids.length; j++) {
      var e = kids[j];
      if (e === n || !fixed(e) || !shown(e) || !full(e)) continue;
      var ze = zi(e);
      if (ze > zn || (ze === zn && j > i)) {
        var msg = desc(n) + ' debajo de ' + desc(e);
        try { window.__nxCapasReport && window.__nxCapasReport(msg); } catch (x) {}
        return;
      }
    }
  }
  // al momento (la capa puede cerrarse enseguida) y otra vez a los 60 ms (por si su estilo se pone después de añadirla)
  function later(n) { check(n); setTimeout(function () { check(n); }, 60); }
  function start() {
    var mo = new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'childList' && m.target === document.body) Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) later(n); });
        else if (m.type === 'attributes' && m.target.parentNode === document.body) later(m.target);
      });
    });
    mo.observe(document.body, { childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'], subtree: true });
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

module.exports = { GUARD_SRC, installJsdom, installPage };
