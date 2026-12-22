/**
 * Nexbeat — SALUDO DE NAVIDAD (dueño 05-12 y 22-12: el pulpito con gorro de Santa y «Feliz Navidad y próspero Año Nuevo» para todos).
 * Es un aviso DENTRO de la app: no manda nada a nadie ni usa la red. Sale una vez por teléfono y temporada, del 24-12 al 6-1 (hora del
 * teléfono), solo en la lista de chats y con nada encima (la misma regla que las pistas: pistaTapada). Prueba: tests/sim/navidad.js.
 */
import { t } from './i18n.js';
import { pistaTapada } from './pistas.js';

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

// El pulpito del logo (mismos colores y ojos que pull_pulpo.js) con el gorro; dibujo fijo
function _pulpito() {
  var brazo = function(x, x2, y2, x3, y3) { return '<path d="M' + x + ' 74 Q' + x2 + ' ' + y2 + ' ' + x3 + ' ' + y3 + '" fill="none" stroke="url(#nxnav)" stroke-width="7" stroke-linecap="round"/>'; };
  return '<svg class="nx-pulpo-svg" viewBox="0 0 120 124" width="132" height="136" aria-hidden="true">' +
    '<defs><linearGradient id="nxnav" gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="76" y2="118"><stop offset="0" stop-color="#4cc6ff"/><stop offset="1" stop-color="#6a4cff"/></linearGradient></defs>' +
    brazo(40, 24, 92, 12, 84) + brazo(48, 40, 104, 26, 108) + brazo(56, 56, 106, 48, 117) + brazo(64, 64, 106, 72, 117) + brazo(72, 80, 104, 94, 108) + brazo(80, 96, 92, 108, 84) +
    '<circle cx="60" cy="60" r="27" fill="url(#nxnav)"/>' +
    '<circle cx="51" cy="62" r="4.4" fill="#0b0d14"/><circle cx="69" cy="62" r="4.4" fill="#0b0d14"/><path d="M53 72 Q60 78 67 72" fill="none" stroke="#0b0d14" stroke-width="2.6" stroke-linecap="round"/>' +
    '<g class="nx-gorro"><path d="M36 43 Q46 8 78 12 Q96 15 98 34 Q88 24 80 28 Q84 35 84 43 Z" fill="#e5383b"/>' +
    '<circle cx="98" cy="37" r="7" fill="#fff"/><rect x="30" y="38" width="60" height="12" rx="6" fill="#fff"/></g></svg>';
}

function _estilo() {
  if (document.getElementById('nx-navidad-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-navidad-styles';
  s.textContent = '#nx-navidad{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.66);animation:nxNavIn .3s ease both;}' +
    '#nx-navidad .nv-caja{width:100%;max-width:330px;padding:26px 22px 20px;border-radius:26px;text-align:center;color:#fff;background:linear-gradient(160deg,#141a2c,#1d1436);border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 60px rgba(0,0,0,.55);}' +
    '#nx-navidad h2{margin:12px 0 8px;font-size:22px;line-height:1.25;font-weight:700;color:#fff;}' +
    '#nx-navidad p{margin:0 0 18px;font-size:15px;line-height:1.5;color:rgba(255,255,255,.86);}' +
    '#nx-navidad button{min-height:48px;width:100%;border:0;border-radius:24px;font-size:16px;font-weight:600;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);}' +
    '#nx-navidad.out{opacity:0;transition:opacity .22s;}@keyframes nxNavIn{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){#nx-navidad{animation:none}}';
  document.head.appendChild(s);
}

function _mostrar() {
  _estilo();
  var o = document.createElement('div'); o.id = 'nx-navidad';
  o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'nx-navidad-t');
  var c = document.createElement('div'); c.className = 'nv-caja'; c.innerHTML = _pulpito();
  var h = document.createElement('h2'); h.id = 'nx-navidad-t'; h.textContent = t('nav_titulo', '¡Feliz Navidad y próspero Año Nuevo!');
  var p = document.createElement('p'); p.textContent = t('nav_texto', 'Que Nexbeat te ayude a estar cerca de quienes más quieres.');
  var b = document.createElement('button'); b.type = 'button'; b.textContent = t('nav_ok', '¡Gracias!');
  var cerrar = function() { o.classList.add('out'); setTimeout(function() { try { o.remove(); } catch (e) {} }, 240); };
  b.addEventListener('click', cerrar);
  o.addEventListener('click', function(e) { if (e.target === o) cerrar(); });
  c.appendChild(h); c.appendChild(p); c.appendChild(b); o.appendChild(c); document.body.appendChild(o);
}

/** Un intento: true si salió. Solo se da por visto cuando de verdad se ve. */
export function navidadIntentar(d) {
  var s = navidadTemporada(d || new Date());
  if (!s || _vista(s) || document.getElementById('nx-navidad')) return false;
  if (document.body.classList.contains('chat-view-active') || pistaTapada()) return false;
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
