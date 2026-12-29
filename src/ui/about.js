/**
 * Nexbeat — «Más sobre Nexbeat» (dueño 28-11): en Ajustes → Seguridad y privacidad. Versión, la web, la política de privacidad y
 * la hoja de AGRADECIMIENTOS con los nombres de quienes ayudaron a probar la app (en orden alfabético, lista del dueño 28-11).
 * Texto fijo de la app; los nombres son de la lista del dueño, no de datos de usuarios.
 */
import { abreLegal } from './legal.js';
import { t } from './i18n.js';
import { openExternal } from './links.js';
import { gwHoja } from './gw_hoja.js';

var WEB = 'https://maurizio-bot.github.io/nexo-app/';
// Lista del dueño (28-11). Se ordena al mostrarla, sin importar mayúsculas ni acentos.
var TESTERS = ['Yaelito', 'Katy', 'Cari', 'Viri', 'Roberto', 'Austin', 'Yasser', 'Jennifer', 'Brad', 'Arzel', 'Mario', 'Martin', 'George',
  'Victor', 'Consuelo', 'Emmanuel', 'Ivan', 'Giacomo', 'Serena', 'Jonathan', 'Cesar'];

/** Los nombres en orden alfabético (pura, para la prueba). */
export function testersSorted() {
  return TESTERS.slice().sort(function (a, b) { return a.localeCompare(b, 'es', { sensitivity: 'base' }); });
}

function _build() { var b = (typeof window !== 'undefined' && window.NEXO_BUILD) || ''; return /^\d+$/.test(String(b)) ? String(b) : ''; }

/** La tarjeta que va en Ajustes → Seguridad y privacidad. */
export function aboutCardHtml() {
  var b = _build();
  return '<div class="nx-card" id="nexo-about-card"><div class="nx-h"><span class="nx-ico">💜</span>' + t('about_title', 'Más sobre Nexbeat') + '</div>' +
    '<div class="nx-sub" style="margin-bottom:8px;">' + t('about_sub', 'Nexbeat: todos para uno. Mensajes y llamadas aunque no haya señal.') +
    (b ? ' · ' + t('about_version', 'Versión') + ' ' + b : '') + '</div>' +
    '<button id="nexo-about-gw" class="nx-btn">' + t('gwp_btn', 'Cómo funciona el internet prestado') + '</button>' +
    '<button id="nexo-about-web" class="nx-btn">' + t('about_web', 'Página de Nexbeat') + '</button>' +
    '<button id="nexo-about-privacy" class="nx-btn">' + t('about_privacy', 'Política de privacidad') + '</button>' +
    '<button id="nexo-about-thanks" class="nx-btn">' + t('about_thanks', 'Agradecimientos') + '</button></div>';
}

/** Hoja de agradecimientos (pantalla completa, se cierra con «Cerrar» o tocando fuera). */
export function showThanks() {
  if (typeof document === 'undefined' || document.getElementById('nexo-thanks')) return;
  var o = document.createElement('div');
  o.id = 'nexo-thanks';
  o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;';
  var c = document.createElement('div');
  c.style.cssText = 'width:100%;max-width:380px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;border-radius:22px;padding:24px 20px 18px;box-sizing:border-box;text-align:center;color:#fff;' +
    'background:linear-gradient(160deg,rgba(47,123,255,.18),rgba(138,61,255,.22));border:1px solid rgba(255,255,255,.16);';
  var h = document.createElement('div'); h.style.cssText = 'font-size:40px;line-height:1;margin-bottom:8px;'; h.textContent = '🙏';
  var ti = document.createElement('div'); ti.style.cssText = 'font-size:22px;font-weight:800;margin-bottom:6px;'; ti.textContent = t('about_thanks_title', '¡Gracias!');
  var p = document.createElement('div'); p.style.cssText = 'font-size:14.5px;line-height:1.5;color:rgba(255,255,255,.8);margin-bottom:16px;';
  p.textContent = t('about_thanks_text', 'Nexbeat existe gracias a quienes lo probaron desde el principio, mandaron diagnósticos y aguantaron cada versión. Gracias de corazón a:');
  var ul = document.createElement('div'); ul.id = 'nexo-thanks-list';
  ul.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:18px;';
  testersSorted().forEach(function (n) {
    var s = document.createElement('span');
    s.style.cssText = 'padding:7px 12px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14);font-size:14px;font-weight:600;';
    s.textContent = n;
    ul.appendChild(s);
  });
  var sig = document.createElement('div'); sig.style.cssText = 'font-size:13px;color:rgba(255,255,255,.6);margin-bottom:14px;'; sig.textContent = t('about_thanks_sign', '— Con cariño, el creador de Nexbeat');
  var ok = document.createElement('button'); ok.className = 'nx-btn nx-btn-primary'; ok.id = 'nexo-thanks-close'; ok.textContent = t('close', 'Cerrar');
  ok.style.flex = '0 0 auto'; ok.style.marginTop = '12px';
  var rueda = document.createElement('div'); rueda.style.cssText = 'flex:1 1 auto;min-height:0;overflow:auto;'; // rueda el texto; «Cerrar» queda siempre entero (25-12: con letra ancha salía cortado abajo)
  rueda.append(h, ti, p, ul, sig);
  c.append(rueda, ok);
  o.appendChild(c);
  var close = function () { if (o.parentNode) o.parentNode.removeChild(o); };
  ok.onclick = close;
  o.onclick = function (e) { if (e.target === o) close(); };
  document.body.appendChild(o);
}

/** Engancha los botones de la tarjeta (tras pintar Ajustes). */
export function aboutBind(root) {
  if (!root) return;
  var gw = root.querySelector('#nexo-about-gw'); if (gw) gw.onclick = gwHoja; // F-150
  var w = root.querySelector('#nexo-about-web'); if (w) w.onclick = function () { openExternal(WEB); };
  var pv = root.querySelector('#nexo-about-privacy'); if (pv) pv.onclick = function () { abreLegal('privacidad'); };
  var th = root.querySelector('#nexo-about-thanks'); if (th) th.onclick = showThanks;
}

if (typeof window !== 'undefined') { try { window.NEXO_showThanks = showThanks; } catch (e) {} }
