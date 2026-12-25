/**
 * sol_pintor.js — cómo se ve el MODO SOL (dueño 02-12: «cambiar solo algunas cosas, no todo»).
 * Antes (01-12) toda la app se invertía con un filtro en <html> y lo que debía verse igual se volvía a invertir con otro filtro encima.
 * Eso cambiaba cosas que no tocaba cambiar (los emojis salían en negativo) y el filtro anidado en un elemento muy alto (una burbuja
 * PROPIA larga, p. ej. un diagnóstico) se veía borroso y blanco en la GPU de la tablet del dueño.
 * Ahora no hay filtros: al entrar al modo sol se recalculan SOLO los colores de la interfaz —fondos, letras, líneas, sombras— con la
 * misma cuenta que hacía el filtro (invertir la luz conservando el tono; gris claro ~#E8E8E8 en vez de blanco), así que el aspecto es
 * el que el dueño ya vio, pero las fotos, vídeos, emojis, stickers, avatares, TUS burbujas, los botones con el degradado de la marca y
 * el fondo que eligió el usuario se quedan como siempre (no se tocan).
 *  - Hojas de estilo: se leen las reglas cargadas (CSSOM) y se escribe una hoja «html.nx-sol …» con cada color pasado por la cuenta
 *    (las reglas propias del modo sol, que ya dicen html.nx-sol, no se tocan). Se hace una vez y se rehace si aparece otra hoja.
 *  - Colores puestos desde JS en línea (style="…" y fill/stroke de los SVG): se cambian al entrar, se recuerdan y se devuelven al salir;
 *    lo que se pinta mientras dura el modo sol también (MutationObserver solo mientras dura).
 * `solMapColor`/`solMapValue` son PUROS (los prueba solcontraste.js).
 */

// Lo que NO cambia: con sus colores de siempre (también lo de dentro).
export var SOL_KEEP = ['.message.own', '.nx-btn-p', '.send-btn', '#ble-fab-btn', '.ble-unread-badge', '.nx-btn-primary', '.ble-btn-add-small',
  '.ble-btn-scan-round', '#ble-addid-btn', '#nexo-group-create', '#nexo-share-send', '.fw-send', '.emoji-jumbo', '.msg-sticker',
  '.ble-contact-avatar', '.nx-person-av', '.chat-contact-avatar',
  '#nx-pulpito', // D-10: el pulpito que teclea, con sus colores; sus teclas al sol, en nexo_theme.css
  // 03-12 (dueño, foto del modo concierto al sol: «los colores se ven afectados y no es posible entender»): los colores que SON un
  // significado (🔵 juntos 🟢 cerca 🟡 intermedio 🔴 lejos, avisos amarillos) no se invierten: el amarillo salía café y el rojo rosa.
  // Se quedan como en oscuro; al sol llevan un aro oscuro para verse sobre el fondo claro (nexo_theme.css, html.nx-sol .nx-sem).
  '.nx-sem', '.nx-cc-note', '#nexo-cc-bar.cc-inv', '#nexo-cc-top', '.nx-cc-tag',
  // 06-12 (dueño): el pulpo de «deslizar para actualizar» siempre con sus colores originales (sus ojos los pinta pull_pulpo.js)
  '.nx-pulpo-svg'];
var KEEP_SEL = SOL_KEEP.join(',');
// 02-12 (dueño, foto del chat con fondo al sol: «los mensajes recibidos ni se leen»): el fondo elegido estaba en SOL_KEEP y eso dejaba
// con los colores OSCUROS todo lo que hay DENTRO de esa pantalla (letra clara sobre el fondo aclarado). Lo único que no cambia del
// elemento con fondo es su fondo en línea (wallpaper.js lo pinta ya aclarado para el sol): lo demás, dentro y fuera, va al sol.
var WP_SEL = '[data-nexo-wp]:not([data-nexo-wp=""])';
// Colores puestos en línea que SON el dato (las muestras para elegir el color de tus burbujas): no se tocan; su aro (hoja de estilo) sí
var KEEP_INLINE_SEL = KEEP_SEL + ', .apar-sw *';
// Variables de la marca y de tus burbujas: no cambian (lo que las usa se ve con los colores de la marca / los que eligió el usuario)
var KEEP_VAR = /^--(nx-grad|nx-cyan|nx-purple|nx-btn-p|nx-btn-d|burbuja|wa$|wb$)/;
var SKIP_TAG = /^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/;

// La misma cuenta que el filtro de antes: invert(1) hue-rotate(180deg) brightness(0.91) (matrices de la especificación de filtros).
var BRILLO = 0.91;
function _cl(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
export function solMapColor(r, g, b) {
  var R = 1 - r / 255, G = 1 - g / 255, B = 1 - b / 255;
  var r2 = _cl(-0.574 * R + 1.43 * G + 0.144 * B), g2 = _cl(0.426 * R + 0.43 * G + 0.144 * B), b2 = _cl(0.426 * R + 1.43 * G - 0.856 * B);
  return [Math.round(r2 * BRILLO * 255), Math.round(g2 * BRILLO * 255), Math.round(b2 * BRILLO * 255)];
}
function _hex(h) {
  if (h.length === 3 || h.length === 4) h = h.split('').map(function(c) { return c + c; }).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
}
// 03-12 (misma foto: los botones grises se perdían en el fondo gris): una capa CLARA muy transparente (los botones y tarjetas de la
// interfaz oscura: blanco al 6–18 %) al invertirse queda negra al 6–18 % sobre gris claro, casi invisible. Al sol, esas capas van al
// doble de opacas (tope 0,3): botón y fondo se distinguen.
var SOL_CAPA_MAX = 0.3;
export function solAlpha(c, a) {
  var claro = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 > 0.8;
  return claro && a > 0 && a < SOL_CAPA_MAX ? Math.min(SOL_CAPA_MAX, a * 2) : a;
}
function _out(c, a) {
  var m = solMapColor(c[0], c[1], c[2]);
  a = solAlpha(c, a);
  return a >= 1 ? 'rgb(' + m.join(', ') + ')' : 'rgba(' + m.join(', ') + ', ' + (Math.round(a * 1000) / 1000) + ')';
}
// Colores dentro de un valor CSS: #hex, rgb()/rgba() (con comas o espacios), white/black, y %23hex dentro de un SVG en data: URI
var COLOR_RE = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)|\b(white|black)\b|%23([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
export function solMapValue(v) {
  if (!v || typeof v !== 'string') return v;
  return v.replace(COLOR_RE, function(all, hx, r, g, b, a, name, enc) {
    if (hx) { var c = _hex(hx.toLowerCase()); return _out(c, c[3]); }
    if (r !== undefined) {
      var al = a === undefined ? 1 : (String(a).slice(-1) === '%' ? parseFloat(a) / 100 : parseFloat(a));
      return _out([+r, +g, +b], isFinite(al) ? al : 1);
    }
    if (name) return _out(name.toLowerCase() === 'white' ? [255, 255, 255] : [0, 0, 0], 1);
    var m = solMapColor.apply(null, _hex(enc.toLowerCase()).slice(0, 3));
    return '%23' + m.map(function(x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
  });
}
function _hasColor(v) { COLOR_RE.lastIndex = 0; var ok = COLOR_RE.test(v); COLOR_RE.lastIndex = 0; return ok; }

// Un selector de la lista, partido por comas de primer nivel (no dentro de :is(a, b) / :has(a, b))
function _split(sel) {
  var out = [], d = 0, cur = '';
  for (var i = 0; i < sel.length; i++) {
    var ch = sel[i];
    if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--;
    if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// Lo que no cambia se decide por ELEMENTO: cada regla «al sol» lleva «no si es (o está dentro de) algo que no cambia», con :where (no
// suma especificidad: el orden entre reglas sigue igual). Así ahí dentro rige exactamente lo de siempre.
var GUARD = ':not(:where(' + SOL_KEEP.map(function(k) { return k + ', ' + k + ' *'; }).join(', ') + '))';
var PSEUDO_END = /(::?(before|after|placeholder|selection|marker|first-line|first-letter|backdrop|-webkit-[a-z-]+))+$/i;
function _guard(sel) {
  if (/^html\.nx-sol(\.[\w-]+)*$/.test(sel)) return sel; // la raíz (variables): no
  var m = PSEUDO_END.exec(sel), pe = m ? m[0] : '';
  return sel.slice(0, sel.length - pe.length) + GUARD + pe;
}
// La regla «al sol» de un selector (null = ya es del modo sol). Mismo selector con «html.nx-sol» delante: TODAS suben lo mismo, así que
// entre ellas gana la misma que ganaba en oscuro (por eso se copian también las declaraciones de color sin colores escritos, p. ej.
// color: var(--nx-muted), y las de lo que no cambia —tus burbujas…— con su valor de siempre).
export function solSelector(s) {
  if (/nx-sol/.test(s)) return null;
  if (/^:root\b/.test(s)) return 'html.nx-sol' + s.slice(5);
  if (/^html\b/.test(s)) return 'html.nx-sol' + s.slice(4);
  return 'html.nx-sol ' + s;
}
// Propiedades que llevan color (y sus formas cortas)
var COLOR_PROP = /(^|-)color$|^background(-image)?$|^border(-(top|right|bottom|left))?$|^outline$|shadow$|^fill$|^stroke$|^-webkit-text-stroke$|^text-decoration$/;
// Declaraciones de una regla tal como están escritas (cssText; con var() las formas largas salen vacías)
function _decls(cssText) {
  var out = [], d = 0, cur = '';
  for (var i = 0; i < cssText.length; i++) {
    var ch = cssText[i];
    if (ch === '(') d++; else if (ch === ')') d--;
    if (ch === ';' && d === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map(function(x) {
    var k = x.indexOf(':'); if (k < 0) return null;
    var p = x.slice(0, k).trim(), v = x.slice(k + 1).trim(), imp = /!\s*important\s*$/i.test(v);
    if (imp) v = v.replace(/!\s*important\s*$/i, '').trim();
    return p && v ? { p: p, v: v, imp: imp } : null;
  }).filter(Boolean);
}
function _rule(rule, out) {
  if (rule.cssRules && rule.type !== 1) { // @media / @supports: dentro, igual
    var inner = [];
    Array.prototype.forEach.call(rule.cssRules, function(r) { _rule(r, inner); });
    if (inner.length) {
      var head = rule.type === 4 ? '@media ' + rule.media.mediaText : (rule.type === 12 ? '@supports ' + rule.conditionText : null);
      if (head) out.push(head + ' {\n' + inner.join('\n') + '\n}');
    }
    return;
  }
  if (rule.type !== 1 || !rule.style || !rule.selectorText) return;
  var all = _decls(rule.style.cssText), cambia = [], root = /^(:root|html)$/i.test(rule.selectorText.trim());
  all.forEach(function(x) {
    var custom = x.p.indexOf('--') === 0;
    if (custom ? (KEEP_VAR.test(x.p) || !_hasColor(x.v)) : !COLOR_PROP.test(x.p)) return;
    if (custom && root) _varsOrig[x.p] = x.v;
    cambia.push(x.p + ': ' + (_hasColor(x.v) ? solMapValue(x.v) : x.v) + (x.imp ? ' !important' : ''));
  });
  if (!all.length || !cambia.length) return;
  var sc = [];
  _split(rule.selectorText).forEach(function(s) { var n = solSelector(s); if (n) sc.push(_guard(n)); });
  if (sc.length) out.push(sc.join(', ') + ' { ' + cambia.join('; ') + '; }');
}
var _varsOrig = {};
export function solCssFrom(sheets) {
  var out = [];
  _varsOrig = {};
  Array.prototype.forEach.call(sheets, function(sh) {
    if (sh.ownerNode && sh.ownerNode.id === 'nx-sol-css') return;
    var rules = null; try { rules = sh.cssRules; } catch (e) { rules = null; } // otra procedencia: no se puede leer
    if (rules) Array.prototype.forEach.call(rules, function(r) { _rule(r, out); });
  });
  // dentro de lo que no cambia, las variables de color con su valor de siempre (las de la raíz sí cambian y se heredarían)
  var vs = Object.keys(_varsOrig).map(function(k) { return k + ': ' + _varsOrig[k]; });
  if (vs.length) out.push('html.nx-sol :where(' + SOL_KEEP.join(', ') + ') { ' + vs.join('; ') + '; }');
  return out.join('\n');
}

var _hojas = -1;
function _hoja() {
  if (typeof document === 'undefined' || !document.styleSheets) return;
  var n = 0; Array.prototype.forEach.call(document.styleSheets, function(sh) { if (!(sh.ownerNode && sh.ownerNode.id === 'nx-sol-css')) n++; });
  if (n === _hojas) return;
  _hojas = n;
  var t0 = Date.now(), css = solCssFrom(document.styleSheets);
  var el = document.getElementById('nx-sol-css');
  if (!el) { el = document.createElement('style'); el.id = 'nx-sol-css'; (document.head || document.documentElement).appendChild(el); }
  el.textContent = css;
  console.log('[SOL] colores claros preparados: ' + css.split('\n').length + ' reglas en ' + (Date.now() - t0) + ' ms');
}

// ---- colores en línea (los que ponen los .js) ----
var _orig = new Map(), _obs = null, ATTRS = ['fill', 'stroke', 'stop-color'];
function _skip(el) { return !el || el.nodeType !== 1 || SKIP_TAG.test(el.tagName) || el.id === 'nx-sol-css' || (el.closest && el.closest(KEEP_INLINE_SEL)); }
function _inline(el) {
  if (_skip(el)) return;
  var st = el.style, rec = _orig.get(el) || null;
  if (st && st.length) {
    for (var i = 0; i < st.length; i++) {
      var p = st[i];
      if (p.indexOf('--') === 0) continue;
      if (p.indexOf('background') === 0 && el.matches && el.matches(WP_SEL)) continue; // el fondo elegido: ya viene aclarado
      var v = st.getPropertyValue(p);
      if (!v || !_hasColor(v) || (rec && rec.set && rec.set[p] === v)) continue;
      if (!rec) rec = { css: {}, at: {}, set: {}, attr0: el.getAttribute('style') };
      rec.css[p] = [v, st.getPropertyPriority(p)];
      var nv = solMapValue(v); st.setProperty(p, nv, st.getPropertyPriority(p)); rec.set[p] = st.getPropertyValue(p);
    }
  }
  if (el.namespaceURI === 'http://www.w3.org/2000/svg' || el.tagName === 'svg') ATTRS.forEach(function(a) {
    var v = el.getAttribute(a);
    if (!v || !_hasColor(v) || (rec && rec.set['@' + a] === v)) return;
    rec = rec || { css: {}, at: {}, set: {}, attr0: null };
    rec.at[a] = v; var nv = solMapValue(v); el.setAttribute(a, nv); rec.set['@' + a] = nv;
  });
  if (rec) { rec.attr1 = el.getAttribute('style'); _orig.set(el, rec); }
}
function _tree(root) {
  if (!root || root.nodeType !== 1) return;
  _inline(root);
  if (root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll('[style],[fill],[stroke],[stop-color]'), _inline);
}
function _quitarInline() {
  _orig.forEach(function(rec, el) {
    try {
      // sin otros cambios mientras duró: el atributo tal cual estaba (letra por letra); si la app tocó algo, propiedad por propiedad
      if (rec.attr0 != null && el.getAttribute('style') === rec.attr1) el.setAttribute('style', rec.attr0);
      else Object.keys(rec.css).forEach(function(p) { if (el.style.getPropertyValue(p) === rec.set[p]) el.style.setProperty(p, rec.css[p][0], rec.css[p][1]); });
      Object.keys(rec.at).forEach(function(a) { if (el.getAttribute(a) === rec.set['@' + a]) el.setAttribute(a, rec.at[a]); });
    } catch (e) {}
  });
  _orig.clear();
}

export function solAplicar(on) {
  if (typeof document === 'undefined' || !document.body) return;
  if (on) {
    try { _hoja(); } catch (e) { console.warn('[SOL] no se pudieron preparar los colores claros: ' + (e && e.message)); }
    try { _tree(document.body); } catch (e) {}
    if (!_obs && typeof MutationObserver !== 'undefined') {
      _obs = new MutationObserver(function(list) {
        _obs.disconnect();
        try {
          list.forEach(function(m) {
            if (m.type === 'attributes') _inline(m.target);
            else Array.prototype.forEach.call(m.addedNodes || [], _tree);
          });
          if (list.some(function(m) { return m.target === document.head; })) _hoja();
        } catch (e) {}
        _obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'].concat(ATTRS) });
      });
      _obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'].concat(ATTRS) });
    }
  } else {
    if (_obs) { _obs.disconnect(); _obs = null; }
    _quitarInline();
  }
}
