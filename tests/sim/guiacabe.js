// F-147, resto (24-12): la guía corta cabe ENTERA, sin deslizar, a 360×740 (y a 393×851) en los 18 idiomas. Antes, la pantalla 8 («Sin
// internet, también») pedía deslizar un poco en 9 idiomas y la 9 («Tu cuenta, blindada») en 3: el último consejo salía cortado.
// Chromium de verdad con la guía y los estilos de la build: se abre la guía (como desde Ajustes), se pasa pantalla por pantalla y se mide
// cuánto texto queda fuera del hueco (scrollHeight − clientHeight de .wel-text) y si el último consejo termina dentro de la pantalla.
// Contraprueba (textos de antes): FALLO en de, uk, ru… Uso: node guiacabe.js <dir_build>   (GUIA_SHOTS=<carpeta>: capturas de la 8 y la 9)
'use strict';
const fs = require('fs');
const path = require('path');
require('./solo_ci');
const { chromium } = require('playwright');
const src = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'src');
const LANGS = ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg'];
const PANTALLAS = [[360, 740], [393, 851]];
const css = ['critical.css', 'nexo_theme.css'].map((f) => fs.readFileSync(path.join(src, 'styles', f), 'utf8')).join('\n');
const HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style></head><body></body></html>';

(async () => {
  const b = await chromium.launch(), r = { prueba: 'guiacabe', pantallas: 0, fuera: [] };
  for (const [w, h] of PANTALLAS) for (const l of LANGS) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: process.env.GUIA_SHOTS ? 2 : 1, reducedMotion: 'reduce' });
    await p.route('http://guia.test/**', (rt) => {
      const u = new URL(rt.request().url()).pathname;
      if (u === '/') return rt.fulfill({ contentType: 'text/html', body: HTML });
      const f = path.join(src, u);
      return fs.existsSync(f) ? rt.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync(f) }) : rt.fulfill({ status: 404, body: '' });
    });
    await p.addInitScript((x) => { window.NEXO_FORCE_LANG = x; }, l);
    await p.goto('http://guia.test/');
    const n = await p.evaluate(async () => {
      const i = await import('/ui/i18n.js'), g = await import('/ui/welcome_guide.js');
      await i.ensureLang(); i.applyDir(i.getLang()); g.welcomeGuide({ force: true });
      await document.fonts.ready;
      return document.querySelectorAll('#nexo-welcome-overlay .wel-dot').length;
    });
    if (n < 11) r.fuera.push(w + ' ' + l + ': la guía no abrió (' + n + ' pantallas)');
    for (let k = 1; k < n; k++) {
      const m = await p.evaluate((x) => {
        document.querySelectorAll('#nexo-welcome-overlay .wel-dot')[x].click();
        const t = document.querySelector('#nexo-welcome-overlay .wel-text'), u = t.querySelector('.wel-tip:last-child');
        return { sobra: t.scrollHeight - t.clientHeight, abajo: Math.round(u.getBoundingClientRect().bottom - innerHeight), consejos: t.querySelectorAll('.wel-tip').length };
      }, k);
      r.pantallas++;
      if (m.sobra > 1 || m.abajo > 0 || !m.consejos) r.fuera.push(w + '×' + h + ' ' + l + ' pantalla ' + (k + 1) + ': sobran ' + m.sobra + ' px');
      if (process.env.GUIA_SHOTS && w === 360 && (k === 7 || k === 8)) await p.screenshot({ path: path.join(process.env.GUIA_SHOTS, 'guia_' + l + '_' + (k + 1) + '.png') });
    }
    await p.close();
  }
  await b.close();
  r.resultado = !r.fuera.length && r.pantallas === PANTALLAS.length * LANGS.length * 10 ? 'OK' : 'FALLO';
  console.log('GUIACABE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GUIACABE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
