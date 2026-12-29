/**
 * legal.js — la política de privacidad y los términos, dentro de la app y sin internet (dueño 28-12: «¿para qué salir de la app?»). Son los mismos
 * archivos de la página pública (web/*.html, que webpack copia a legal/): un solo texto. La pública sigue: Google Play la pide.
 */
import { t } from './i18n.js';
import { openExternal } from './links.js';

var ID = 'nx-legal', WEB = 'https://maurizio-bot.github.io/nexo-app/', NOMBRES = /^(privacidad|terminos)$/;
function _el(tag, css, txt) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }

/** Abre el texto encima de lo que haya. Si no se pudo leer del paquete, la página de siempre. */
export function abreLegal(cual) {
  if (!NOMBRES.test(cual)) return Promise.resolve(false);
  return fetch('legal/' + cual + '.html').then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function(h) {
    var main = new DOMParser().parseFromString(h, 'text/html').querySelector('main');
    if (!main) throw new Error('sin texto'); // i18n-ok: registro
    main.querySelectorAll('script,style,img,iframe').forEach(function(x) { x.remove(); });
    _pinta(cual, main); return true;
  }).catch(function(e) { console.warn('[LEGAL] ' + (e && e.message)); openExternal(WEB + cual + '.html'); return false; });
}

function _pinta(cual, main) {
  var viejo = document.getElementById(ID); if (viejo) viejo.remove();
  var ov = _el('div', 'position:fixed;inset:0;z-index:2147483647;background:var(--nx-bg,#000);color:var(--nx-text,#dfe2ea);display:flex;flex-direction:column;');
  ov.id = ID; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  var st = _el('style'); st.textContent = '#nx-legal main{max-width:760px;margin:0 auto;padding:4px 18px 40px;font-size:16px;line-height:1.6;overflow-wrap:anywhere}#nx-legal p,#nx-legal li{margin:10px 0}#nx-legal h1{font-size:23px;line-height:1.25}#nx-legal h2{font-size:19px;margin-top:26px}#nx-legal h3{font-size:17px}' +
    '#nx-legal a{color:var(--nx-accent,#5aa9ff)}#nx-legal table{display:block;overflow-x:auto;border-collapse:collapse}#nx-legal th,#nx-legal td{border:1px solid rgba(128,140,170,.5);padding:8px;text-align:left;vertical-align:top;min-width:120px}#nx-legal ul{padding-left:22px}';
  var barra = _el('div', 'flex:0 0 auto;display:flex;justify-content:flex-end;padding:calc(env(safe-area-inset-top,0px) + 10px) 14px 6px;'), x = _el('button', 'min-height:44px;', t('close', 'Cerrar'));
  x.className = 'nx-btn'; x.id = 'nx-legal-x'; barra.appendChild(x);
  var rueda = _el('div', 'flex:1 1 auto;min-height:0;overflow-y:auto;user-select:text;-webkit-user-select:text;'); rueda.appendChild(document.importNode(main, true));
  ov.append(st, barra, rueda);
  ov.__cerrar = x.onclick = function() { ov.remove(); };
  ov.addEventListener('click', function(e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]'), h = a && a.getAttribute('href'); if (!a) return;
    e.preventDefault();
    var otro = /^(privacidad|terminos)\.html/.exec(h);
    if (otro) abreLegal(otro[1]);
    else if (h.charAt(0) === '#') { var d = rueda.querySelector('[id="' + h.slice(1).replace(/["\\]/g, '') + '"]'); if (d) d.scrollIntoView(); } else if (/^mailto:/.test(h)) window.location.href = h; else openExternal(h);
  });
  document.body.appendChild(ov);
}
