// Dueño 23-11: el «+» del chat abría TODOS los botones a la vista. Ahora abre con los 4 más usados (cámara, galería, archivo, ubicación)
// y una flechita; al tocarla sube una fila con el resto (contacto, cobro, stickers, juegos, buscar). Al cerrar y volver a abrir, otra vez
// solo los 4. Se mira el HTML y el CSS de la build y se prueba el comportamiento con Chromium. Uso: node attachmas.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { buildDir } = require('./srcmod');
(async () => {
  const r = { prueba: 'attachmas' };
  const html = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
  const menu = html.slice(html.indexOf('<div id="attach-menu"'), html.indexOf('<!-- Camera Preview Overlay'));
  const items = [...menu.matchAll(/<div class="attach-menu-item[^"]*" data-type="([a-z]+)"( data-sec="1")?/g)].map((m) => ({ t: m[1], sec: !!m[2] }));
  r.primeros = items.filter((x) => !x.sec && x.t !== 'more').map((x) => x.t);
  r.secundarios = items.filter((x) => x.sec).map((x) => x.t);
  r.flechita = items.some((x) => x.t === 'more');
  const css = ['critical.css'].map((f) => fs.readFileSync(path.join(buildDir, 'src/styles', f), 'utf8')).join('\n');
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 400, height: 800 } });
  await pg.setContent('<style>' + css + '</style><body>' + menu + '</body>');
  const vis = () => pg.evaluate(() => Array.from(document.querySelectorAll('#attach-menu .attach-menu-item')).filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.dataset.type));
  await pg.evaluate(() => { const m = document.getElementById('attach-menu'); m.classList.remove('hidden'); m.classList.add('visible'); });
  r.al_abrir = await vis();
  await pg.evaluate(() => document.getElementById('attach-menu').classList.toggle('expanded'));
  r.con_flechita = await vis();
  // coordinación 24-12: los rótulos no se pegan entre sí («ContactoEncuesta») y la pastilla cabe en 360 px
  const p2 = await b.newPage({ viewport: { width: 360, height: 640 } });
  await p2.setContent('<style>' + css + '\n' + fs.readFileSync(path.join(buildDir, 'src/styles/nexo_theme.css'), 'utf8') + '</style><body>' + menu + '</body>');
  await p2.evaluate(() => { const m = document.getElementById('attach-menu'); m.classList.remove('hidden'); m.classList.add('visible', 'expanded'); });
  r.pegados = await p2.evaluate(() => { const l = Array.from(document.querySelectorAll('#attach-menu .attach-menu-item:not(.attach-more)')).filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect()); return l.filter((a, i) => l.some((b, j) => j > i && Math.abs(a.top - b.top) < 5 && a.left < b.right && b.left < a.right)).length; });
  r.cabe = await p2.evaluate(() => { const q = document.getElementById('attach-menu').getBoundingClientRect(); return q.left >= 0 && q.right <= Math.min(360, innerWidth); });
  r.dos_filas = await pg.evaluate(() => { const ys = new Set(Array.from(document.querySelectorAll('#attach-menu .attach-menu-item')).filter((e) => getComputedStyle(e).display !== 'none').map((e) => Math.round(e.getBoundingClientRect().top))); return ys.size; });
  // D-9 (dueño 24-12): el látigo dentro de la barra de escribir: 44 px, sin pisar el micrófono ni el texto de la caja en ningún idioma a 360 px, y fuera al escribir
  const barra = html.slice(html.indexOf('<div id="input-area">'), html.indexOf('<!-- Vault Panel -->')).replace(/ hidden>/, '>'), estilos = ['critical.css', 'chat_tools.css', 'nexo_theme.css'].map((f) => fs.readFileSync(path.join(buildDir, 'src/styles', f), 'utf8')).join('\n');
  const p3 = await b.newPage({ viewport: { width: 360, height: 640 } }); await p3.setContent('<style>' + estilos + '</style><body class="chat-view-active">' + barra + '</body>'); r.latigo_mal = [];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) {
    const ph = (/ph_mensaje: "([^"]+)"/.exec(fs.readFileSync(path.join(buildDir, 'src/ui/i18n/' + l + '.js'), 'utf8')) || [])[1];
    const m = await p3.evaluate((ph) => {
      const i = document.getElementById('message-input'), k = document.getElementById('latigo-btn'), s = document.getElementById('send-btn'), q = (e) => e.getBoundingClientRect(); i.placeholder = ph; i.value = '';
      const c = getComputedStyle(i), t = document.createElement('span'); t.style.cssText = 'position:absolute;white-space:nowrap;font:' + c.font; t.textContent = ph; document.body.appendChild(t); const w = t.getBoundingClientRect().width; t.remove();
      const cabe = w <= i.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), a = q(k), z = q(s), ok = a.width >= 44 && a.height >= 44 && a.right <= z.left && q(i).right <= a.left + 1; i.value = 'x'; const fuera = getComputedStyle(k).display === 'none'; i.value = ''; return [cabe, ok, fuera];
    }, ph || '');
    if (!ph || !m.every(Boolean)) r.latigo_mal.push(l + ':' + m.join());
  }
  await b.close();
  // el JS: la flechita cambia «expanded» y cerrar el menú lo quita
  const setup = fs.readFileSync(path.join(buildDir, 'src/ui/app_setup.js'), 'utf8'), bits = fs.readFileSync(path.join(buildDir, 'src/ui/ui_bits.js'), 'utf8');
  r.js_flechita = /type === 'more'\) \{ var am = document\.getElementById\('attach-menu'\); if \(am\) am\.classList\.toggle\('expanded'\)/.test(setup);
  r.js_cerrar_vuelve_a_4 = /menu\.classList\.remove\('expanded'\)/.test(bits);
  // 24-11: compacto (la pastilla no ocupa el ancho de la pantalla), pestañita chica arriba (no un botón más) y los tonos salen de NEXO
  const theme = fs.readFileSync(path.join(buildDir, 'src/styles/nexo_theme.css'), 'utf8');
  r.compacto = /\.attach-menu \{[^}]*grid-template-columns: repeat\(4, 60px\)/.test(theme) && !/var\(--nx-sheet\)[^;]*!important;[^}]*border-radius: 22px/.test(theme.slice(theme.indexOf('.attach-menu {'), theme.indexOf('.attach-menu {') + 300));
  r.pestana = /\.attach-menu-item\.attach-more \{ position: absolute; top: -15px/.test(theme);
  const ok0 = r.compacto && r.pestana && r.pegados === 0 && r.cabe && !r.latigo_mal.length;
  const ok = ok0 && JSON.stringify(r.primeros) === '["camera","gallery","file","location"]' && JSON.stringify(r.secundarios) === '["contact","cobro","poll","sticker","games","programar","search"]' && r.flechita &&
    JSON.stringify(r.al_abrir) === '["camera","gallery","file","location","more"]' && r.con_flechita.length === 12 && r.dos_filas === 3 /* 3361: con Encuesta, el resto ocupa 2 filas */ && r.js_flechita && r.js_cerrar_vuelve_a_4;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ATTACHMAS ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ATTACHMAS ' + JSON.stringify({ prueba: 'attachmas', error: String(e && e.stack || e).slice(0, 300), resultado: 'FALLO' })); process.exit(1); });
