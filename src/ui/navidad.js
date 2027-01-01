/**
 * Nexbeat — SALUDO DE NAVIDAD (dueño 05-12 y 22-12: el pulpito con gorro de Santa y «Feliz Navidad y próspero Año Nuevo» para todos).
 * Es un aviso DENTRO de la app: no manda nada a nadie ni usa la red. Sale una vez por teléfono y temporada, del 24-12 al 6-1 (hora del
 * teléfono), solo en la lista de chats y con nada encima (la misma regla que las pistas: pistaTapada). Prueba: tests/sim/navidad.js.
 */
import { t } from './i18n.js';
import { pistaTapada } from './pistas.js';
import { PULPO } from './pulpo_trazo.js';

var KEY = 'nexbeat_navidad_', TRY_MS = 1500, TRIES = 80;

/** Temporada a la que pertenece la fecha ('2026' = 24-12-2026 a 6-1-2027) o '' si no es Navidad. */
export function navidadTemporada(d) {
  var m = d.getMonth(), dia = d.getDate();
  if (m === 11 && dia >= 24) return String(d.getFullYear());
  if (m === 0 && dia <= 6) return String(d.getFullYear() - 1);
  return '';
}
function _vista(s) { try { return localStorage.getItem(KEY + s) === '1'; } catch (e) { return true; } } // sin memoria: no se repetiría sin fin
function _marca(s) { try { localStorage.setItem(KEY + s, '1'); return localStorage.getItem(KEY + s) === '1'; } catch (e) { return false; } }

// El pulpo de la pantalla de carga (dueño 22-12: «deberías usar ese dibujo»; el mismo trazo de web/pulpo.svg, sin tocar) con el gorro encima:
// lo que queda por arriba del borde del gorro se recorta para que la punta de la cabeza no asome
function _pulpito() {
  return '<svg class="nx-pulpo-svg" viewBox="-40 -520 2150 2300" width="186" height="199" aria-hidden="true">' +
    '<defs><linearGradient id="nxnav" gradientUnits="userSpaceOnUse" x1="-62" y1="-62" x2="1985" y2="1985"><stop offset="0" stop-color="#00e0ff"/><stop offset=".5" stop-color="#3b6bff"/><stop offset="1" stop-color="#7a2cff"/></linearGradient>' +
    '<clipPath id="nxnavc"><path d="M-40 520 L260 420 L1180 160 L1180 60 L2200 60 L2200 1800 L-40 1800Z"/></clipPath></defs>' +
    '<circle cx="880" cy="598" r="105" fill="#0e1220"/><circle cx="1101" cy="552" r="72" fill="#0e1220"/><g clip-path="url(#nxnavc)"><path fill="url(#nxnav)" fill-rule="evenodd" d="' + PULPO + '"/></g>' +
    '<g class="nx-gorro" transform="translate(720 290) rotate(-16)"><path d="M-420 -30 C-400 -330 -230 -640 90 -650 C330 -655 520 -520 590 -270 C480 -370 370 -390 270 -350 C370 -250 410 -140 420 -30Z" fill="#e5383b"/>' +
    '<path d="M270 -350 C370 -250 410 -140 420 -30 L300 -30 C300 -150 270 -260 190 -330Z" fill="#b9252b"/>' +
    '<circle cx="600" cy="-215" r="92" fill="#fff"/><rect x="-480" y="-85" width="960" height="175" rx="87" fill="#fff"/></g></svg>';
}

// Fondo de la tarjeta (dueño 22-12): arbolito con luces, copos de nieve y confeti que caen despacio. Solo dibujo (nada se puede tocar);
// con «reducir movimiento» se quedan quietos. Las posiciones son fijas para que se vea igual en todos.
function _arbol() {
  var luz = function(x, y, c, d) { return '<circle class="nv-luz" cx="' + x + '" cy="' + y + '" r="4" fill="' + c + '" style="animation-delay:' + d + 's"/>'; };
  return '<svg class="nv-arbol" viewBox="0 0 160 220" aria-hidden="true"><rect x="70" y="182" width="20" height="30" rx="3" fill="#6b4226"/>' +
    '<path d="M80 92 L146 186 Q80 204 14 186Z" fill="#12633c"/><path d="M80 56 L132 138 Q80 153 28 138Z" fill="#17774a"/><path d="M80 22 L116 92 Q80 104 44 92Z" fill="#1d8c58"/>' +
    '<path d="M46 90 Q82 108 112 84 M30 135 Q86 158 128 130 M18 182 Q90 206 140 176" fill="none" stroke="#ffe08a" stroke-opacity=".55" stroke-width="2.5"/>' +
    luz(62, 97, '#ff5d5d', 0) + luz(96, 95, '#5fd8ff', 0.5) + luz(48, 143, '#ffd34d', 0.9) + luz(82, 148, '#c58bff', 0.3) + luz(112, 139, '#ff5d5d', 1.2) +
    luz(36, 188, '#5fd8ff', 0.7) + luz(70, 196, '#ffd34d', 0.2) + luz(104, 194, '#ff5d5d', 1) + luz(130, 183, '#c58bff', 0.6) +
    '<path d="M80 2 L85 15 L99 16 L88 25 L92 38 L80 30 L68 38 L72 25 L61 16 L75 15Z" fill="#ffd34d"/></svg>';
}
function _cae() {
  var h = '', COL = ['#ffd34d', '#ff5d5d', '#5fd8ff', '#c58bff', '#4ade80', '#ff8ad4'];
  for (var i = 0; i < 16; i++) { // copos: de izquierda a derecha repartidos (37 no divide a 100)
    var t1 = 7 + (i * 5) % 6, z = 9 + (i * 7) % 11;
    h += '<i class="nv-copo" style="left:' + ((i * 37 + 4) % 97) + '%;font-size:' + z + 'px;opacity:' + (0.45 + (i % 4) * 0.14).toFixed(2) + ';animation-duration:' + t1 + 's;animation-delay:-' + ((i * 2.3) % t1).toFixed(1) + 's">\u2744\ufe0e</i>';
  }
  for (var k = 0; k < 20; k++) {
    var t2 = 5 + (k * 3) % 5;
    h += '<i class="nv-conf" style="left:' + ((k * 29 + 9) % 98) + '%;background:' + COL[k % COL.length] + ';width:' + (5 + k % 3) + 'px;height:' + (8 + (k * 2) % 5) + 'px;border-radius:' + (k % 4 === 0 ? '50%' : '2px') + ';animation-duration:' + t2 + 's;animation-delay:-' + ((k * 1.7) % t2).toFixed(1) + 's"></i>';
  }
  return h;
}

function _estilo() {
  if (document.getElementById('nx-navidad-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-navidad-styles';
  s.textContent = '#nx-navidad{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.66);animation:nxNavIn .3s ease both;}' +
    '#nx-navidad .nv-caja{width:100%;max-width:330px;padding:26px 22px 20px;border-radius:26px;text-align:center;color:#fff;background:linear-gradient(160deg,#141a2c,#1d1436);border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 60px rgba(0,0,0,.55);}' +
    '#nx-navidad .nv-caja{position:relative;overflow:hidden;}#nx-navidad .nv-caja>*{position:relative;z-index:1;}' +
    '#nx-navidad .nv-fondo{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;-webkit-mask-image:linear-gradient(#000 50%,rgba(0,0,0,.22) 60%);mask-image:linear-gradient(#000 50%,rgba(0,0,0,.22) 60%);}' + // sobre el texto casi no se ven: se lee bien
   
    '#nx-navidad .nv-escena{position:relative;width:266px;max-width:100%;height:194px;margin:0 auto;}#nx-navidad .nv-escena .nx-pulpo-svg{position:absolute;left:0;top:0;width:176px;height:188px;}' + // pulpo y árbol, juntos y centrados
    '#nx-navidad .nv-arbol{position:absolute;right:0;bottom:4px;width:124px;height:171px;}' +
    '#nx-navidad .nv-fondo i{position:absolute;top:-24px;font-style:normal;line-height:1;color:#fff;animation:nxNavCae linear infinite;}#nx-navidad .nv-conf{opacity:.8;animation-name:nxNavConf!important;}' +
    '#nx-navidad .nv-luz{animation:nxNavLuz 1.6s ease-in-out infinite;}' +
    '@keyframes nxNavCae{from{transform:translate(0,0) rotate(0)}50%{transform:translate(14px,260px) rotate(120deg)}to{transform:translate(-6px,540px) rotate(240deg)}}' +
    '@keyframes nxNavConf{from{transform:translate(0,0) rotate(0) rotateX(0)}to{transform:translate(18px,540px) rotate(420deg) rotateX(720deg)}}' +
    '@keyframes nxNavLuz{50%{opacity:.35}}' +
    '#nx-navidad h2{margin:12px 0 8px;font-size:22px;line-height:1.25;font-weight:700;color:#fff;}' +
    '#nx-navidad p{margin:0 0 18px;font-size:15px;line-height:1.5;color:rgba(255,255,255,.86);}' +
    '#nx-navidad button{min-height:48px;width:100%;border:0;border-radius:24px;font-size:16px;font-weight:600;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);}' +
    '#nx-navidad.out{opacity:0;transition:opacity .22s;}@keyframes nxNavIn{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){#nx-navidad,#nx-navidad .nv-luz{animation:none}#nx-navidad .nv-fondo i{animation-play-state:paused}}';
  document.head.appendChild(s);
}

function _mostrar() {
  _estilo();
  var o = document.createElement('div'); o.id = 'nx-navidad';
  o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'nx-navidad-t');
  var c = document.createElement('div'); c.className = 'nv-caja'; c.innerHTML = '<div class="nv-fondo" aria-hidden="true">' + _cae() + '</div><div class="nv-escena">' + _arbol() + _pulpito() + '</div>';
  var h = document.createElement('h2'); h.id = 'nx-navidad-t'; h.textContent = t('nav_titulo', '¡Feliz Navidad y próspero Año Nuevo!');
  var p = document.createElement('p'); p.textContent = t('nav_texto', 'Que Nexbeat te ayude a estar cerca de quienes más quieres.');
  var b = document.createElement('button'); b.type = 'button'; b.textContent = t('nav_ok', '¡Gracias!');
  var cerrar = function() { o.classList.add('out'); setTimeout(function() { try { o.remove(); } catch (e) {} }, 240); };
  b.addEventListener('click', cerrar);
  o.addEventListener('click', function(e) { if (e.target === o) cerrar(); });
  c.appendChild(h); c.appendChild(p); c.appendChild(b); o.appendChild(c); document.body.appendChild(o);
}

function _enLlamada() { var b = window.bleInterface; return !!(b && ((b.calls && b.calls.call) || (b.calls2 && b.calls2.call) || (b.gcall && b.gcall.gc))); }

/** Un intento: true si salió. Solo se da por visto cuando de verdad se ve. */
export function navidadIntentar(d) {
  var s = navidadTemporada(d || new Date());
  if (!s || _vista(s) || document.getElementById('nx-navidad')) return false;
  try { var nueva = Number(localStorage.getItem('nexbeat_bienvenida')) || 0; if (nueva && Date.now() - nueva < 86400000) return false; } catch (e) {} // F-269: recién instalada, primero su primer mensaje
  if (_enLlamada()) return false; // también minimizada: taparía la barra, la miniatura y sus botones
  if (document.body.classList.contains('chat-view-active') || document.querySelector('#ble-panel.active, #ble-overlay.active, .nx-est-vis') || pistaTapada()) return false; // «Agregar» y Estados abiertos: saldría debajo
  if (!_marca(s)) return false;
  _mostrar();
  console.log('[NAVIDAD] saludo'); // i18n-ok: registro
  return true;
}

/** Al arrancar la app (y al volver a ella, por si llegó la fecha con la app abierta). */
export function navidadArrancar() {
  var enMarcha = false;
  var ronda = function() {
    var s = navidadTemporada(new Date()), n = 0;
    if (enMarcha || !s || _vista(s)) return;
    enMarcha = true;
    var go = function() { if (navidadIntentar() || ++n > TRIES || document.visibilityState === 'hidden') { enMarcha = false; return; } setTimeout(go, TRY_MS); };
    setTimeout(go, 2500);
  };
  ronda();
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') ronda(); });
}
