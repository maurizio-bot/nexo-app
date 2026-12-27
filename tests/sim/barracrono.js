// Dueño 27-12: la barra de la llamada minimizada lleva el tiempo (3:25, 3:26…) y nada que se mueva: el punto que latía la hacía dibujar sin
// parar. Chromium con el call_bar.js de verdad, 6 s: cada segundo cambia el número una vez y sin saltos, se dibuja ~1 vez por segundo (antes,
// decenas) y no hay animaciones; con la app detrás no se escribe nada y al volver la hora es la buena.
// Uso: node barracrono.js      (BARRACRONO_FOTO=<png>: captura)
'use strict';
const fs = require('fs'), path = require('path'), SRC = path.join(__dirname, '../../src');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright'))); }
(async () => {
  const r = { prueba: 'barracrono' }, fallos = [], ok = (k, v, i) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + JSON.stringify(i === undefined ? '' : i).slice(0, 300)); }; let b = null;
  try {
    b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 360, height: 720 }, deviceScaleFactor: 2 });
    await p.route('**/*', (q) => { const u = new URL(q.request().url()), f = path.join(SRC, u.pathname);
      if (u.pathname === '/') return q.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><body style="margin:0;background:#000"><div id="app"></div><div id="nexo-call-screen">x</div>' });
      return fs.existsSync(f) ? q.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : q.fulfill({ status: 404, body: '' }); });
    await p.goto('http://localhost/');
    await p.evaluate(async () => {
      window.NEXO_FORCE_LANG = 'es'; const m = await import('/ui/call_bar.js'), desde = Date.now() - 203400; // 3:23
      window.__hasta = () => { const s = Math.floor((Date.now() - desde) / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      m.registerCallBar('uno', { el: () => document.getElementById('nexo-call-screen'), can: () => true, info: () => ({ name: 'Sofía', live: true, since: desde, muted: false }), mute() {}, hangup() {} });
      m.minimizeCall('uno'); const n = document.querySelector('.ncb-name'); window.__v = [];
      new MutationObserver(() => window.__v.push([Date.now(), n.textContent])).observe(document.getElementById('nexo-call-bar'), { childList: true, characterData: true, attributes: true, subtree: true });
    });
    await p.waitForTimeout(800);
    const c = await p.context().newCDPSession(p), ev = []; c.on('Tracing.dataCollected', (d) => ev.push(...d.value)); await p.evaluate(() => { window.__v.length = 0; });
    await c.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'devtools.timeline.frame'] } });
    await p.waitForTimeout(6000); const fin = new Promise((s) => c.once('Tracing.tracingComplete', s)); await c.send('Tracing.end'); await fin;
    const l = await p.evaluate(() => window.__v), seg = l.map((x) => { const m = /(\d+):(\d\d)$/.exec(x[1]); return m ? m[1] * 60 + +m[2] : -1; }), dib = ev.filter((e) => e.name === 'DrawFrame').length;
    r.dibujos = dib; r.cambios = l.map((x) => x[1]);
    ok('un_cambio_por_segundo', l.length >= 5 && l.length <= 7, l.length); ok('sin_saltos', seg.every((s, i) => s > 0 && (!i || s === seg[i - 1] + 1)), seg);
    ok('un_dibujo_por_segundo', dib >= 5 && dib <= 9, dib);
    ok('nada_se_anima', await p.evaluate(() => document.getAnimations().length === 0 && !document.querySelector('.ncb-dot')));
    ok('hora_buena', await p.evaluate(() => document.querySelector('.ncb-name').textContent === 'Sofía · ' + window.__hasta()), await p.evaluate(() => [document.querySelector('.ncb-name').textContent, window.__hasta()]));
    if (process.env.BARRACRONO_FOTO) await p.screenshot({ path: process.env.BARRACRONO_FOTO, clip: { x: 0, y: 0, width: 360, height: 90 } });
    const oculta = (v) => p.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); window.__v.length = 0; }, v);
    await oculta(true); await p.waitForTimeout(2300); ok('detras_no_escribe', await p.evaluate(() => window.__v.length === 0), await p.evaluate(() => window.__v));
    await oculta(false); await p.waitForTimeout(60); ok('al_volver_hora_buena', await p.evaluate(() => document.querySelector('.ncb-name').textContent === 'Sofía · ' + window.__hasta()));
    await p.waitForTimeout(1200); ok('al_volver_sigue', await p.evaluate(() => window.__v.length >= 1 && document.querySelector('.ncb-name').textContent === 'Sofía · ' + window.__hasta()));
  } catch (e) { fallos.push('sin_excepcion ' + String((e && e.stack) || e).slice(0, 300)); }
  if (b) await b.close(); r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('BARRACRONO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
