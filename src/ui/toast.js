// Aviso breve arriba de la pantalla. Sin dependencias: lo importan también módulos de arranque (ble_startup.js) que no deben
// arrastrar la pantalla entera (CI 3237: la prueba de caminos cayó al cargar los chats a través de ui_bits.js).

// F-144 (dueño 24-12: «el usuario necesita tiempo para leer»): lo menos que dura cualquier letrero corto
export var LETRERO_MS = 7000;
var _puesto = null; // el que se ve ahora
// Pone un letrero corto: quita el que hubiera (de cualquier tipo: no se enciman), dura ms (LETRERO_MS como mínimo) y se quita al tocarlo.
// fin = cómo se quita al acabarse el tiempo (si no, sin más)
export function ponLetrero(el, ms, fin) {
  if (_puesto && _puesto.parentNode) _puesto.remove();
  _puesto = el;
  el.style.pointerEvents = 'auto';
  if (!el.style.bottom && el.classList) el.classList.add('nx-arriba'); // en una llamada, debajo de «Minimizar» (critical.css): 7 s encima no dejaban tocarlo
  // F-272 (dueño: «el nombre debe ser visible siempre»): con un chat abierto, debajo de la cabecera; arriba del todo tapaba el nombre 7 s
  var cab = !el.style.bottom && document.body && document.body.classList && document.body.classList.contains('chat-view-active') ? document.getElementById('chat-header') : null, y = cab ? cab.offsetHeight : 0;
  for (; cab; cab = cab.offsetParent) y += cab.offsetTop; // no getBoundingClientRect: al tirar para actualizar, el chat está corrido hacia arriba
  if (y > 0) el.style.top = Math.round(y + 8) + 'px';
  el.onclick = function() { el.remove(); };
  (document.body || document.documentElement).appendChild(el);
  setTimeout(function() { if (el.parentNode) { if (fin) fin(); else el.remove(); } }, Math.max(LETRERO_MS, ms || 0));
}

export function _showInfoToast(text, ms) {
  var toast = document.createElement('div');
  toast.id = 'perm-error-toast';
  toast.className = 'info-toast';
  toast.style.cssText = 'position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);background:rgba(0,130,252,0.95);color:#fff;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;z-index:2147483647;box-shadow:0 4px 20px rgba(0,0,0,0.4);max-width:90vw;text-align:center;';
  toast.textContent = text;
  ponLetrero(toast, ms);
}

export function _hideInfoToast() {
  var el = document.getElementById('perm-error-toast');
  if (el && /\binfo-toast\b/.test(el.className)) el.remove();
}
