/**
 * prueba_sin_net.js — F-227 (dueño 27-12): LA PRUEBA GUIADA SIN INTERNET. La primera vez que se abre el chat de alguien que está cerca, una guía corta
 * encima de la caja de escribir: 1 apaguen Wi-Fi y datos · 2 escríbele · 3 «Llegó por Bluetooth» · 4 «Crea tu grupo». Ocupa su sitio, no tapa nada.
 * Cada paso avanza con el HECHO, nunca con el reloj: sin red (navigator.onLine), y el ✓✓ que entra por Bluetooth de algo escrito ya sin red
 * ('nexo:ble:ackPor', ble_ack.js). Si vuelve la red antes de que llegue, se vuelve al paso 1. «Omitir» en todos los pasos (dueño: «siempre»).
 * Una sola vez: queda apuntada al salir. Se carga al usarla (primeros.js): no suma al abrir la app. Prueba: tests/sim/pruebasinnet.js.
 */
import { t } from './i18n.js';
import { horaDeId } from './leidos_repite.js';

export var PRUEBA_KEY = 'nexbeat_prueba_sin_net';
var CADA_MS = 1000, TARDA_MS = 12000; // lo que se espera para decir «todavía no llega»: solo un consejo, el paso no cambia
var _p = null; // { nx, nombre, paso, desde (cuándo se quedó sin red), oculto, reloj }

function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _pon(s) { return s.replace(/\{name\}/g, function() { return _p.nombre; }); }
function _sinRed() { return navigator.onLine === false; }
function _estilos() {
  if (document.getElementById('nx-prueba-css')) return; var s = _el('style'); s.id = 'nx-prueba-css';
  s.textContent = '#nx-prueba{flex-shrink:0;box-sizing:border-box;margin:8px 12px 4px;background:var(--nx-sheet,#141526);border:1px solid rgba(0,200,255,.45);border-radius:18px;padding:12px 14px 14px;color:var(--nx-text,#fff)}' +
    '#nx-prueba .c{display:flex;gap:6px;margin-bottom:10px}#nx-prueba .c i{height:5px;flex:1;border-radius:3px;background:rgba(255,255,255,.14)}#nx-prueba .c i.y{background:linear-gradient(135deg,#00c8ff,#a855f7)}' +
    '#nx-prueba .t{font-size:16.5px;font-weight:800;line-height:1.25;margin-bottom:4px}#nx-prueba .s{font-size:14px;line-height:1.4;color:var(--nx-muted,#aab)}#nx-prueba .b{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}' +
    '#nx-prueba button{flex:1 1 auto;min-height:44px;padding:8px 14px;border-radius:14px;border:1px solid var(--nx-line,#2a2b40);background:rgba(255,255,255,.06);color:inherit;font-size:15px;font-weight:700;font-family:inherit;cursor:pointer}' +
    '#nx-prueba button.g{flex:2 1 auto;border:none;color:#fff;background:linear-gradient(135deg,#0090c0,#7a3fd0)}';
  document.head.appendChild(s);
}
function _quita() { var e = document.getElementById('nx-prueba'), mc = document.getElementById('messages-container'); if (e) { e.remove(); if (mc) mc.style.paddingBottom = ''; } }
/** La caja de escribir flota abajo y crece: la guía termina justo encima (los mensajes ya no necesitan dejarle su hueco). */
var _ojo = null;
function _acomoda() { var g = document.getElementById('nx-prueba'), caja = document.getElementById('input-area'); if (g && caja && g.parentNode) g.style.marginBottom = Math.max(0, Math.round(g.parentNode.getBoundingClientRect().bottom - caja.getBoundingClientRect().top)) + 6 + 'px'; }
/** Se acabó: omitida o terminada. */
function _fin(porque) { if (!_p) return; console.log('[PRUEBA] Sin internet: ' + porque + ' en el paso ' + _p.paso); clearInterval(_p.reloj); _p = null; _quita(); } // i18n-ok: registro

function _panel() { var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; if (pl && typeof pl.openAlertSetting === 'function') Promise.resolve(pl.openAlertSetting({ what: 'internet' })).catch(function() {}); }
function _grupo() { var nx = _p.nx; _fin('terminada'); if (typeof window.NEXO_newGroupWith === 'function') window.NEXO_newGroupWith(nx); }
function _pinta() {
  _quita(); if (!_p || _p.oculto) return; _estilos();
  var P = [null,
    [_pon(t('ps_1_t', '{name} está cerca: prueben sin internet')), t('ps_1', 'Apaguen el Wi-Fi y los datos en los dos teléfonos.'), t('ps_apagar', 'Apagar internet'), _panel],
    [t('ps_2_t', 'Listo, ya no tienes internet'), _pon(_p.tarda ? t('ps_tarda', 'Todavía no llega. Acérquense un poco más.') : t('ps_2', 'Escríbele algo a {name} aquí abajo y envíalo.'))],
    [t('ps_3_t', 'Llegó por Bluetooth'), _pon(t('ps_3', '{name} recibió tu mensaje sin internet. Ya pueden volver a encenderlo.')), t('ps_seguir', 'Seguir'), function() { _ve(4); }],
    [t('ps_4_t', 'Crea tu grupo'), t('ps_4', 'Junta a tus amigos: también funciona sin internet cuando están cerca.'), t('ps_grupo', 'Crear grupo'), _grupo]][_p.paso];
  var g = _el('div'), c = _el('div', 'c'), b = _el('div', 'b'); g.id = 'nx-prueba'; g.dataset.paso = _p.paso; g.setAttribute('role', 'status');
  for (var i = 1; i < 5; i++) c.append(_el('i', i <= _p.paso ? 'y' : ''));
  if (P[2]) { var si = _el('button', 'g', P[2]); si.type = 'button'; si.onclick = P[3]; b.append(si); }
  var no = _el('button', 'omitir', t('ps_omitir', 'Omitir')); no.type = 'button'; no.onclick = function() { _fin('omitida'); }; b.append(no);
  g.append(c, _el('div', 't', P[0]), _el('div', 's', P[1]), b);
  var caja = document.getElementById('input-area'), mc = document.getElementById('messages-container'), abajo = mc && mc.scrollHeight - mc.scrollTop - mc.clientHeight < 80;
  if (caja && caja.parentNode) caja.parentNode.insertBefore(g, caja); if (mc) mc.style.paddingBottom = '14px'; _acomoda();
  if (!_ojo && caja && typeof ResizeObserver === 'function') { _ojo = new ResizeObserver(_acomoda); _ojo.observe(caja); } if (abajo) mc.scrollTop = mc.scrollHeight; // el último mensaje sigue a la vista
}
function _ve(paso) { if (!_p || _p.paso === paso) return; _p.paso = paso; _p.tarda = false; if (paso === 2) _p.desde = Date.now(); console.log('[PRUEBA] Sin internet: paso ' + paso); _pinta(); } // i18n-ok: registro
function _mira() {
  if (!_p || _p.paso > 2) return;
  _ve(_sinRed() ? 2 : 1); var bi = window.bleInterface, p = _p; if (p.paso !== 2 || p.tarda || p.oculto || !bi || typeof bi._pendingAgeOf !== 'function') return;
  bi._pendingAgeOf(p.nx).then(function(edad) { if (_p === p && p.paso === 2 && !p.tarda && edad >= (window.NEXO_PRUEBA_TARDA_MS || TARDA_MS)) { p.tarda = true; _pinta(); } }).catch(function() {});
}

/** Empieza en el chat de nx. Solo la llama primeros.js, que ya miró que está cerca y que no ha salido nunca. */
export function pruebaSinNet(nx, nombre) {
  if (_p) return false; try { localStorage.setItem(PRUEBA_KEY, '1'); } catch (e) {}
  _p = { nx: nx, nombre: nombre, paso: _sinRed() ? 2 : 1, desde: Date.now(), oculto: false, tarda: false, reloj: setInterval(_mira, CADA_MS) };
  console.log('[PRUEBA] Sin internet: empieza en el paso ' + _p.paso); _pinta(); return true; // i18n-ok: registro
}
/** Qué chat está abierto (null = ninguno): en otro no se ve; al volver a este, sigue donde iba. */
export function pruebaChat(nx) { if (_p && _p.oculto !== (nx !== _p.nx)) { _p.oculto = nx !== _p.nx; _pinta(); } }

window.addEventListener('resize', _acomoda); window.addEventListener('online', _mira); window.addEventListener('offline', _mira);
window.addEventListener('nexo:ble:ackPor', function(e) { // ✓✓ ya comprobado, y por dónde entró
  var d = (e && e.detail) || {}; if (!_p || _p.paso !== 2 || d.via !== 'bluetooth' || d.de !== _p.nx || !_sinRed() || horaDeId(d.msgId) < _p.desde) return;
  _ve(3);
});
