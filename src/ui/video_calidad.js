/**
 * NEXO — F29 (dueño 16-12 «OK»): selector Original / Ahorro al mandar un vídeo.
 * Solo se pregunta cuando AMBOS caminos son posibles (Wi-Fi Direct alcanzable y el original cabe): sin Wi-Fi Direct no se pregunta
 * (no se recorta ningún camino: sigue la previa + HD de siempre). Sin respuesta en 10 s, o si la app se cierra/oculta, vale lo de hoy: ORIGINAL.
 */
import { t } from './i18n.js';

export var VIDEO_ASK_MS = 10000;

// ¿Hay que preguntar? (pura, para la prueba)
export function videoNeedsAsk(o) { return !!(o && o.wdReach && o.fits); }

// Devuelve una promesa 'original' | 'ahorro'. Nunca rechaza ni se queda colgada (tope VIDEO_ASK_MS, o ms de opts).
var _cur = null; // una sola caja a la vez: un segundo vídeo cierra la anterior (vale ORIGINAL, lo de hoy)
export function askVideoQuality(opts) {
  if (_cur) _cur('original');
  var ms = (opts && opts.ms > 0) ? opts.ms : ((typeof window !== 'undefined' && window.NEXO_VIDEO_ASK_MS > 0) ? window.NEXO_VIDEO_ASK_MS : VIDEO_ASK_MS);
  return new Promise(function(resolve) {
    var done = false, tm = null, box = null;
    function gone() { fin('original'); } // app cerrada u oculta: vale lo de hoy
    function fin(v) { if (done) return; done = true; if (_cur === fin) _cur = null; if (tm) clearTimeout(tm); try { window.removeEventListener('pagehide', gone); document.removeEventListener('visibilitychange', onVis); } catch (e) {} try { if (box && box.parentNode) box.parentNode.removeChild(box); } catch (e) {} resolve(v); }
    function onVis() { if (document.visibilityState === 'hidden') gone(); }
    _cur = fin;
    try {
      window.addEventListener('pagehide', gone); document.addEventListener('visibilitychange', onVis);
      box = document.createElement('div');
      box.className = 'nx-vidq';
      box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#1c1c1e;color:#fff;padding:14px 16px;display:flex;flex-direction:column;gap:8px;border-radius:14px 14px 0 0;box-shadow:0 -4px 16px rgba(0,0,0,.4)';
      var h = document.createElement('div'); h.textContent = t('vid_cal_titulo', 'Calidad del vídeo'); h.style.cssText = 'font-weight:600'; box.appendChild(h);
      [['original', t('vid_cal_original', 'Original (más calidad, más datos)')], ['ahorro', t('vid_cal_ahorro', 'Ahorro (más liviano)')]].forEach(function(p) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'nx-vidq-' + p[0]; b.textContent = p[1];
        b.style.cssText = 'padding:10px;border:0;border-radius:10px;font-size:15px';
        b.addEventListener('click', function() { fin(p[0]); }); box.appendChild(b);
      });
      document.body.appendChild(box);
      tm = setTimeout(function() { fin('original'); }, ms);
    } catch (e) { fin('original'); }
  });
}
