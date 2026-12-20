// #96 (dueño 20-12): pantallas anchas. Teléfono (<600 dp) igual que hoy; ≥600 columna centrada con el fondo del tema a los lados.
// Rojas: sin 100vw/100vh fijos en #app/#ble-panel, regla ≥600 en pantallas_anchas.css (sin ninguna regla fuera de la @media),
// importada desde main.js, splash contain y con salida segura (8 s, display:none + remove). Uso: node anchas96.js
'use strict';
const fs = require('fs'), path = require('path');
require('./solo_ci'); // Chromium: solo vía zona.js/CI
const R = path.join(__dirname, '../..');
const rd = (p) => fs.readFileSync(path.join(R, p), 'utf8');
const fallos = [];
const ok = (c, m) => { if (!c) fallos.push(m); };
const crit = rd('src/styles/critical.css'), main = rd('src/styles/main.css'), html = rd('index.html'), js = rd('src/main.js');
const bloque = (css, sel) => { const i = css.indexOf(sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
ok(!/100v[wh]/.test(bloque(crit, '#ble-panel')), '#ble-panel sigue con 100vw/100vh');
ok(/width:\s*100%/.test(bloque(crit, '#ble-panel')) && /height:\s*100%/.test(bloque(crit, '#ble-panel')), '#ble-panel sin 100%');
ok(!/100v[wh]/.test(bloque(main, '#app')), '#app (main.css) sigue con 100vw/100vh');
const anc = rd('src/styles/pantallas_anchas.css').replace(/\/\*[\s\S]*?\*\//g, '');
const BLQ = /@media \(min-width: 600px\)[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g;
const m = anc.match(/@media \(min-width: 600px\) \{((?:[^{}]*\{[^}]*\})*)\s*\}/);
ok(!!m, 'falta @media (min-width: 600px)');
const fuera = anc.replace(BLQ, '').replace(/:root \{[^}]*\}/, '').trim();
ok(fuera === '', 'reglas fuera de la @media (tocarían el teléfono): ' + fuera.slice(0, 60));
ok(m && /body \{[^}]*max-width:\s*var\(--nx-col\)[^}]*margin:\s*0 auto[^}]*transform:/.test(m[1]), 'body sin columna centrada con transform (ancla de los fixed)');
ok(m && /html \{[^}]*background:\s*var\(--nx-bg/.test(m[1]), 'fondo de los lados no es var(--nx-bg)');
ok(/--nx-col:\s*480px/.test(anc), 'falta --nx-col 480px');
ok(/pantallas_anchas\.css/.test(js), 'main.js no importa pantallas_anchas.css');
const img = (html.match(/<img id="splash-img"[^>]*>/) || [''])[0];
ok(/width:100%;height:100%;object-fit:contain/.test(img) && !/100v[wh]/.test(img), 'splash no es contain 100%');
// CI #3553 (xss.js html_sin_script_en_linea): la salida segura NO puede ir en un <script> en línea (la CSP lo bloquea y abre la
// puerta a scripts inyectados): va en src/assets/nexo_boot.js, como los demás valores de arranque (I-X3).
const boot = rd('src/assets/nexo_boot.js');
ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'index.html con <script> en línea (CSP / xss.js)');
ok(/getElementById\(['"]splash-native['"]\)/.test(boot) && /\.remove\(\)/.test(boot) && /8000/.test(boot), 'splash sin salida segura (8 s, display:none + remove) en nexo_boot.js');
(async () => {
  // Render real (Chromium): el index.html real + los CSS reales; #ble-panel y la barra de selección se simulan (los crea el JS).
  const PW = (() => { try { return require('playwright'); } catch (e) { return require('/opt/node22/lib/node_modules/playwright'); } })();
  const css = ['critical', 'nexo_theme', 'chat_tools', 'main', 'pantallas_anchas'].map((n) => rd('src/styles/' + n + '.css')).join('\n');
  let pg = '<!doctype html><html><head><meta charset="utf-8"><style>' + css + '</style></head>' + html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '')
    .replace('</body>', '<div id="ble-panel" class="active"></div><div id="nexo-select-bar" class="nx-sel-bar">x</div></body>');
  const br = await PW.chromium.launch();
  const med = async (w, h, chat) => {
    const p = await br.newPage({ viewport: { width: w, height: h } });
    await p.setContent(pg); if (chat) await p.evaluate(() => document.body.classList.add('chat-view-active'));
    const r = await p.evaluate(() => {
      const q = (id) => { const e = document.querySelector(id); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((x) => Math.round(x)); };
      return { app: q('#app'), ble: q('#ble-panel'), head: q('#main-header'), inp: q('#input-area'), sel: q('#nexo-select-bar'), sw: document.documentElement.scrollWidth, lado: [(innerWidth + 480) / 2 + 10, (innerWidth - 480) / 2 - 10].map((x) => (document.elementFromPoint(x, innerHeight / 2) || {}).tagName).join(), of: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((e) => e.id || e.className) };
    });
    await p.close(); return r;
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Teléfono 360×800 = pantalla completa (igual que antes del cambio)
  const t = await med(360, 800, true);
  ok(eq(t.app, [0, 0, 360, 800]), 'teléfono: #app ' + t.app);
  ok(eq(t.ble, [0, 0, 360, 800]), 'teléfono: #ble-panel ' + t.ble);
  ok(t.inp && t.inp[0] === 0 && t.inp[2] === 360 && t.inp[1] + t.inp[3] <= 800, 'teléfono: barra de escribir ' + t.inp);
  ok(t.sel && t.sel[0] === 0 && t.sel[2] === 360, 'teléfono: barra de selección ' + t.sel);
  // Anchos: todo dentro de la columna centrada de 480
  for (const [w, h] of [[800, 1280], [1280, 800], [600, 960], [1600, 1000], [800, 400]]) {
    const r = await med(w, h, true), x0 = Math.round((w - 480) / 2);
    for (const k of ['app', 'ble', 'inp', 'sel']) {
      const b = r[k]; ok(b && b[0] >= x0 && b[0] + b[2] <= x0 + 480, w + '×' + h + ': ' + k + ' fuera de la columna ' + b);
    }
    ok(r.app && r.app[2] === 480 && r.app[3] === h, w + '×' + h + ': #app no llena la columna ' + r.app);
    ok(r.lado === 'HTML,HTML', w + '×' + h + ': algo asoma a los lados de la columna ' + r.lado);
    ok(r.sw <= w, w + '×' + h + ': desborda a lo ancho');
    if (h === 400) ok(r.head && r.head[3] === ((await med(800, 1280, true)).head || [])[3], '800×400: la cabecera se encogió ' + r.head);
  }
  await br.close();
  console.log('ANCHAS96 ' + JSON.stringify({ resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ANCHAS96 ' + JSON.stringify({ resultado: 'ERROR ' + e.message })); process.exit(1); });
