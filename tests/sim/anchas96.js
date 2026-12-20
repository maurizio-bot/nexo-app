// #96 (dueño 20-12): pantallas anchas. Teléfono (<600 dp) igual que hoy; ≥600 columna centrada con el fondo del tema a los lados.
// Rojas: sin 100vw/100vh fijos en #app/#ble-panel, regla ≥600 en pantallas_anchas.css (sin ninguna regla fuera de la @media),
// importada desde main.js, splash contain y con salida segura (8 s, display:none + remove). Uso: node anchas96.js
'use strict';
const fs = require('fs'), path = require('path');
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
const m = anc.match(/@media \(min-width: 600px\) \{([\s\S]*)\}\s*$/);
ok(!!m, 'falta @media (min-width: 600px)');
const fuera = anc.replace(/@media \(min-width: 600px\) \{[\s\S]*\}\s*$/, '').replace(/:root \{[^}]*\}/, '').trim();
ok(fuera === '', 'reglas fuera de la @media (tocarían el teléfono): ' + fuera.slice(0, 60));
ok(m && /body \{[^}]*max-width:\s*var\(--nx-col\)[^}]*margin:\s*0 auto[^}]*transform:/.test(m[1]), 'body sin columna centrada con transform (ancla de los fixed)');
ok(m && /html \{[^}]*background:\s*var\(--nx-bg/.test(m[1]), 'fondo de los lados no es var(--nx-bg)');
ok(/--nx-col:\s*480px/.test(anc), 'falta --nx-col 480px');
ok(/pantallas_anchas\.css/.test(js), 'main.js no importa pantallas_anchas.css');
const img = (html.match(/<img id="splash-img"[^>]*>/) || [''])[0];
ok(/width:100%;height:100%;object-fit:contain/.test(img) && !/100v[wh]/.test(img), 'splash no es contain 100%');
ok(/setTimeout\(function\(\)\{try\{var e=document\.getElementById\("splash-native"\);if\(e\)\{e\.style\.display="none";e\.remove\(\);\}\}catch\(x\)\{\}\},8000\)/.test(html), 'splash sin salida segura de 8 s');
console.log('ANCHAS96 ' + JSON.stringify({ resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
process.exit(fallos.length ? 1 : 0);
