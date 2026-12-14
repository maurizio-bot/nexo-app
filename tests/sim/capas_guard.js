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
  // Caché por vuelta (paquete cobertura 14-12): getComputedStyle en jsdom cuesta ~10 ms por nodo con la hoja de la app; una revisión
  // (check) lo pide varias veces por nodo (fixed, shown, full, onScreen, zi). Dentro de una vuelta el estilo no cambia.
  var memo = null;
  function cs(el) {
    if (memo) { var c = memo.get(el); if (c) return c; }
    var r; try { r = window.getComputedStyle(el); } catch (e) { r = el.style || {}; }
    if (memo) memo.set(el, r);
    return r;
  }
  function vuelta(fn) { var prev = memo; memo = typeof Map === 'function' ? new Map() : null; try { return fn(); } finally { memo = prev; } }
  // ¿Puede ser capa fija? Sin getComputedStyle: «position: fixed» en línea o alguna regla de la hoja con position fixed que le
  // corresponda (las reglas se juntan una vez y se rehacen si cambia la hoja). Si no se pueden leer las reglas (hoja de otro
  // origen), se toma como posible y decide getComputedStyle, como antes.
  var fixSel = null, fixKey = '';
  function reglasFijas() {
    var sheets = document.styleSheets || [], key = String(sheets.length), list = [], abierto = false;
    for (var i = 0; i < sheets.length; i++) { var rs; try { rs = sheets[i].cssRules; } catch (e) { rs = null; } if (!rs) { abierto = true; key += ':x'; continue; } key += ':' + rs.length; }
    if (key === fixKey && fixSel) return fixSel;
    function junta(rs) {
      for (var j = 0; j < rs.length; j++) {
        var r = rs[j];
        if (r.cssRules && !r.selectorText) { try { junta(r.cssRules); } catch (e) { abierto = true; } continue; }
        if (r.selectorText && r.style && /fixed/i.test(String(r.style.position || r.style.getPropertyValue && r.style.getPropertyValue('position') || ''))) list.push(r.selectorText);
      }
    }
    for (var k = 0; k < sheets.length; k++) { try { if (sheets[k].cssRules) junta(sheets[k].cssRules); } catch (e) { abierto = true; } }
    fixKey = key; fixSel = { list: list, abierto: abierto };
    return fixSel;
  }
  function puedeFija(el) {
    if (el.nodeType !== 1) return false;
    if (el.style && el.style.position === 'fixed') return true;
    var f = reglasFijas();
    if (f.abierto) return true;
    for (var i = 0; i < f.list.length; i++) { try { if (el.matches(f.list[i])) return true; } catch (e) { return true; } }
    return false;
  }
  function zi(el) { var z = parseInt(cs(el).zIndex, 10); if (isNaN(z)) z = parseInt((el.style && el.style.zIndex) || '', 10); return isNaN(z) ? 0 : z; }
  function fixed(el) { return el.nodeType === 1 && ((el.style && el.style.position === 'fixed') || (puedeFija(el) && cs(el).position === 'fixed')); }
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
  function check(n, before) { vuelta(function () { check1(n, before); }); }
  function check1(n, before) {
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
  // «before» = lo que YA se veía al añadir n (30-11: la pista de Estados salió y a los 60 ms la prueba abrió «Agregar» por código: falso
  // aviso en impostor.js). Solo cuenta lo que al abrir n ya podía ser capa fija Y se veía: lo que no era capa fija entonces no la tapaba
  // aunque se vuelva fija después (revisora 14-12, C4 de capasguard_coste.js); y no se piden estilos de lo demás.
  function later(n) {
    var before = !document.body ? [] : vuelta(function () {
      return Array.prototype.slice.call(document.body.children).filter(function (e) { return e !== n && puedeFija(e) && shown(e); });
    });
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

module.exports = { GUARD_SRC, installJsdom, installPage };
