// Dueño 06-12: «deslizar para actualizar» en la lista de chats con el pulpo de Nexbeat. Al estirar se abre el hueco entre el
// encabezado y la lista y el pulpito estira los tentáculos derechitos hacia abajo (siguiendo el dedo); al soltar los recoge en
// rizos y giran mientras carga; al terminar, la lista vuelve a su sitio y todo desaparece.
// Dibujo propio en SVG (colores del logo: azul claro arriba → violeta abajo, ojos huecos del color del fondo), animado con JS.
var N = 6, VW = 80, VH = 92, HX = 40, HY = 30, HR = 11, MAX_H = 64, LOAD_H = 56, SIZE = 29; // 06-12 (dueño): estirado mide la mitad de una foto de contacto (46 px → ~23 px de alto); 6 tentáculos
var _gid = 0;
var _raf = function(f) { return (typeof requestAnimationFrame === 'function') ? requestAnimationFrame(f) : setTimeout(function() { f(Date.now()); }, 16); };
var _caf = function(id) { try { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id); clearTimeout(id); } catch (e) {} };
var _now = function() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); };
var _lerp = function(a, b, k) { return a + (b - a) * k; };
var _ease = function(k) { return k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k); };

// Un tentáculo: nace en el borde de la cabeza con ángulo a, mide L y se enrosca hacia dir según c (0 = recto, 1 = rizo completo).
// Se dibuja relleno y se adelgaza hacia la punta (como en el logo): ancho W0 en la base, WT en la punta.
var W0 = 5.6, WT = 1.2;
function _tentacle(a, L, c, dir) {
  var x = HX + Math.cos(a) * HR * 0.7, y = HY + Math.sin(a) * HR * 0.7, steps = 18, ds = L / steps, L1 = [], R1 = [];
  for (var s = 0; s <= steps; s++) {
    var u = s / steps, th = a + dir * c * 5.2 * u * u * u, w = (W0 + (WT - W0) * u) / 2;
    if (s > 0) { x += Math.cos(th) * ds * (1 - 0.45 * c * u); y += Math.sin(th) * ds * (1 - 0.45 * c * u); }
    var nx = -Math.sin(th) * w, ny = Math.cos(th) * w;
    L1.push((x + nx).toFixed(1) + ' ' + (y + ny).toFixed(1)); R1.push((x - nx).toFixed(1) + ' ' + (y - ny).toFixed(1));
  }
  return 'M' + L1.join(' L') + ' L' + R1.reverse().join(' L') + 'Z';
}

// Ojos huecos = del color de la pantalla de detrás (negro en oscuro; claro en modo sol, que aclara el fondo). El pulpo en sí no
// cambia nunca: sol_pintor.js lo deja fuera (SOL_KEEP '.nx-pulpo-svg'), con sus colores originales.
function _fondo(n) {
  try {
    for (; n && n.nodeType === 1; n = n.parentNode) {
      var c = getComputedStyle(n).backgroundColor || '', m = /rgba?\(([^)]+)\)/.exec(c);
      if (m) { var p = m[1].split(',').map(function(x) { return parseFloat(x); }); if (p.length < 4 || p[3] > 0.5) return c; }
    }
  } catch (e) {}
  return (typeof document !== 'undefined' && document.documentElement.classList.contains('nx-sol')) ? '#e8e8e8' : '#000';
}

export function createPullPulpo(id, bgEl) {
  var g = 'nxpp' + (++_gid), NS = 'http://www.w3.org/2000/svg';
  var box = document.createElement('div');
  if (id) box.id = id;
  box.className = 'nx-pulpo-pull';
  box.style.cssText = 'position:relative;height:0;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;opacity:0;pointer-events:none;'; // la cabeza se ve desde el primer momento
  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + VW + ' ' + VH); svg.setAttribute('width', String(SIZE)); svg.setAttribute('height', String(Math.round(SIZE * VH / VW)));
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'nx-pulpo-svg'); svg.style.flex = '0 0 auto';
  svg.innerHTML = '<defs><linearGradient id="' + g + '" gradientUnits="userSpaceOnUse" x1="' + HX + '" y1="12" x2="' + (HX + 14) + '" y2="80"><stop offset="0" stop-color="#4cc6ff"/><stop offset="1" stop-color="#6a4cff"/></linearGradient></defs>' +
    '<g class="nx-pp-t" fill="url(#' + g + ')" stroke="url(#' + g + ')" stroke-width="1" stroke-linejoin="round"></g>' +
    '<path fill="url(#' + g + ')" d="M' + (HX - 9) + ' ' + (HY - 15) + ' Q' + (HX - 3) + ' ' + (HY - 13) + ' ' + HX + ' ' + (HY - HR) +
      ' A' + HR + ' ' + HR + ' 0 1 1 ' + (HX - HR) + ' ' + HY + ' Q' + (HX - HR) + ' ' + (HY - 8) + ' ' + (HX - 9) + ' ' + (HY - 15) + 'Z"/>' +
    '<circle class="nx-pp-ojo" cx="' + (HX + 2) + '" cy="' + (HY + 1) + '" r="2"/><circle class="nx-pp-ojo" cx="' + (HX + 7) + '" cy="' + (HY + 1) + '" r="2"/>';
  var ojos = function() { var c = _fondo(bgEl); Array.prototype.forEach.call(svg.querySelectorAll('.nx-pp-ojo'), function(o) { o.setAttribute('fill', c); }); };
  ojos();
  var tg = svg.querySelector('.nx-pp-t'), paths = [];
  for (var i = 0; i < N; i++) { var p = document.createElementNS(NS, 'path'); tg.appendChild(p); paths.push(p); }
  var cap = document.createElement('div');
  cap.style.cssText = 'position:absolute;left:0;right:0;bottom:4px;text-align:center;font-size:11px;color:var(--nx-muted);white-space:nowrap;';
  box.appendChild(svg); box.appendChild(cap);

  var mode = 'pull', pull = 0, t0 = _now(), rel = 0, raf = null, gone = false;
  // pull (0–1): de rizos recogidos (0) a derechitos hacia abajo (1). Al soltar, «rel» lleva en 350 ms a la rueda que gira.
  var draw = function() {
    var t = (_now() - t0) / 1000, rot = mode === 'load' ? t * 3.2 : 0, k = mode === 'load' ? _ease(rel) : 0;
    for (var i = 0; i < N; i++) {
      var off = i - (N - 1) / 2, dir = off < 0 ? -1 : 1;
      var aPull = Math.PI / 2 + off * _lerp(0.36, 0.17, pull);           // abanico abajo; al estirar, derechos y algo separados
      var aLoad = Math.PI / 2 + (i / N) * Math.PI * 2 + rot;              // rueda alrededor de la cabeza, girando
      var cPull = _lerp(0.95, 0.1, pull), cLoad = 0.8 + 0.15 * Math.sin(t * 6 + i);
      var LPull = _lerp(17, 42, pull), LLoad = 16;
      paths[i].setAttribute('d', _tentacle(_lerp(aPull, aLoad, k), _lerp(LPull, LLoad, k), _lerp(cPull, cLoad, k), mode === 'load' ? 1 : dir));
    }
  };
  var loop = function() {
    raf = null; if (gone) return;
    if (mode === 'load') { rel = Math.min(1, rel + 1 / 21); draw(); raf = _raf(loop); }
  };
  draw();
  return {
    el: box,
    setPull: function(dy, txt) {
      if (gone || mode !== 'pull') return;
      var h = Math.min(MAX_H, dy * 0.4);
      pull = Math.max(0, Math.min(1, (dy - 20) / 110));
      box.style.transition = ''; box.style.height = h + 'px'; box.style.opacity = String(Math.min(1, h / 30));
      cap.textContent = txt || ''; cap.style.opacity = h >= SIZE * VH / VW + 16 ? '1' : '0'; draw(); // el texto, solo con sitio debajo del pulpo (no encima de los tentáculos)
    },
    startLoading: function(txt) {
      if (gone) return;
      mode = 'load'; rel = 0; t0 = _now(); cap.textContent = txt || ''; cap.style.opacity = '1'; ojos();
      box.style.transition = 'height 0.25s ease'; box.style.height = LOAD_H + 'px'; box.style.opacity = '1';
      if (!raf) raf = _raf(loop);
    },
    // Termina: la lista vuelve a su sitio (el hueco se cierra) y el pulpo se va. cb al quitarlo del todo.
    finish: function(cb) {
      if (gone) { if (cb) cb(); return; }
      box.style.transition = 'height 0.25s ease, opacity 0.25s ease'; box.style.height = '0px'; box.style.opacity = '0';
      setTimeout(function() { gone = true; if (raf) _caf(raf); raf = null; try { box.remove(); } catch (e) {} if (cb) cb(); }, 260);
    },
    destroy: function() { gone = true; if (raf) _caf(raf); raf = null; try { box.remove(); } catch (e) {} }
  };
}
