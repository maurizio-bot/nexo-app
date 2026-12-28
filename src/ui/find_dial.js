/**
 * F-250: el dibujo de «Buscar a…» (visto por el dueño 28-12): círculo de color con la distancia dentro, un aro fino alrededor y, sobre el
 * aro, la flecha blanca que gira hacia la persona con un arco tan ancho como la duda. Sin dirección segura no hay flecha: aro punteado que
 * da la vuelta, como se le pide a quien busca. Solo pinta lo que le dan (find_guia.js); no calcula nada.
 */
var NS = 'http://www.w3.org/2000/svg', R = 128;
function _s(tag, at) { var e = document.createElementNS(NS, tag); Object.keys(at).forEach(function(k) { e.setAttribute(k, at[k]); }); return e; }
function _pt(g) { var a = (g - 90) * Math.PI / 180; return (R * Math.cos(a)).toFixed(1) + ' ' + (R * Math.sin(a)).toFixed(1); }
function _arco(a, b) { return 'M' + _pt(a) + ' A' + R + ' ' + R + ' 0 ' + (b - a > 180 ? 1 : 0) + ' 1 ' + _pt(b); }

export function dialNuevo() {
  if (!document.getElementById('nexo-find-css')) {
    var css = document.createElement('style'); css.id = 'nexo-find-css';
    css.textContent = '@keyframes nxFindVuelta{to{transform:rotate(360deg)}}.find-busca{animation:nxFindVuelta 14s linear infinite;transform-origin:0 0}@media (prefers-reduced-motion:reduce){.find-busca{animation:none}}';
    document.head.appendChild(css);
  }
  var el = document.createElement('div'); el.className = 'find-dial';
  el.style.cssText = 'position:relative;width:min(76vw,320px);height:min(76vw,320px);margin:14px auto 12px;flex:none;direction:ltr;';
  var dot = document.createElement('div'); dot.className = 'find-dot nx-sem';
  dot.style.cssText = 'position:absolute;inset:21%;border-radius:50%;display:flex;align-items:center;justify-content:center;text-align:center;padding:6px;box-sizing:border-box;transition:background-color 0.4s ease,box-shadow 0.4s ease;';
  var dist = document.createElement('div'); dist.className = 'find-dist'; dist.style.cssText = 'font-weight:800;line-height:1.1;max-width:100%;overflow-wrap:anywhere;';
  dot.appendChild(dist);
  var svg = _s('svg', { viewBox: '-150 -150 300 300', 'aria-hidden': 'true' }); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;';
  var aro = _s('circle', { r: R, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.14', 'stroke-width': '3' });
  var busca = _s('g', { 'class': 'find-busca' });
  busca.appendChild(_s('path', { d: _arco(-120, 95), fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.8', 'stroke-width': '7', 'stroke-dasharray': '1 15', 'stroke-linecap': 'round' }));
  busca.appendChild(_s('path', { d: 'M-10 -142 L12 -128 L-10 -114', transform: 'rotate(100)', fill: 'none', stroke: 'currentColor', 'stroke-width': '6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  var gira = _s('g', { 'class': 'find-arrow' }); gira.style.transition = 'transform 0.25s linear'; gira.style.transformOrigin = '0 0';
  var duda = _s('path', { 'class': 'find-duda', fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.9', 'stroke-width': '7', 'stroke-linecap': 'round' });
  gira.appendChild(duda);
  gira.appendChild(_s('path', { d: 'M0 -152 L24 -112 L0 -123 L-24 -112 Z', fill: 'currentColor' }));
  svg.appendChild(aro); svg.appendChild(busca); svg.appendChild(gira);
  el.appendChild(dot); el.appendChild(svg);
  return { el: el, dot: dot, dist: dist, busca: busca, gira: gira, duda: duda, rot: 0 };
}
/** color: el del círculo (null: gris) · txt: lo de dentro · vuelta: aro punteado. */
export function dialPon(d, color, nombre, txt, vuelta) {
  d.dot.style.backgroundColor = color; d.dot.dataset.color = nombre;
  d.dot.style.boxShadow = nombre === 'grey' ? 'none' : '0 0 30px ' + color;
  d.dot.style.color = nombre === 'yellow' ? '#1a1500' : '#fff';
  d.dist.textContent = txt;
  d.dist.style.fontSize = txt.length <= 6 ? '40px' : txt.length <= 8 ? '30px' : txt.length <= 13 ? '22px' : '17px';
  d.busca.style.display = vuelta ? '' : 'none';
}
/** La flecha: rel, grados a la derecha de donde apunta el teléfono (null: fuera). sig: la duda a cada lado (sin ella, la que había). */
export function dialFlecha(d, rel, sig) {
  d.gira.style.display = rel === null ? 'none' : '';
  if (rel === null) return;
  d.rot += ((rel - d.rot) % 360 + 540) % 360 - 180; // gira por el lado corto
  d.gira.style.transform = 'rotate(' + Math.round(d.rot) + 'deg)';
  if (sig) { var s = Math.max(8, Math.min(60, sig)); d.duda.setAttribute('d', _arco(-s, s)); }
}
