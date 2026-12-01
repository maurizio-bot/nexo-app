// Dueño 01-12 (opción A): videollamada de grupo con 4 o 5 personas. Antes, con 3 o más personas además de mí la pantalla volvía a
// la cuadrícula vieja sin trabajar. En Chromium, la pantalla de la llamada de grupo con vídeo (sin lógica de llamada: solo se mira
// la pantalla), a 384 de ancho:
//  Q1  con tres más: cuatro cuadros iguales que llenan la pantalla y el cuarto (abajo a la derecha) soy yo, con «Tú»;
//  Q2  con cuatro más: los cuatro en cuadros iguales y yo pequeña flotando;
//  Q3  dos toques en uno: a toda la pantalla y los demás pequeños en columna a la izquierda sin pisarse; dos toques otra vez: cuadros;
//  Q4  un toque en MI cuadro muestra / oculta los botones (como en cualquier otra parte).
// Uso: node gcuadros.js <dir_build>   (GQ_SHOTS=<carpeta>: capturas)
'use strict';
const fs = require('fs');
const path = require('path');
const PW = (() => { try { return require('playwright'); } catch (e) { return require('/opt/node22/lib/node_modules/playwright'); } })();

const buildDir = path.resolve(process.argv[2]);
const dist = path.join(buildDir, 'dist');
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OTROS = ['nx11111111', 'nx22222222', 'nx33333333', 'nx44444444'];

(async () => {
  const r = { prueba: 'gcuadros', build: path.basename(buildDir) };
  const browser = await PW.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 384, height: 830 }, isMobile: true, hasTouch: true });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://a.nexo.test/**', (route) => {
    const f = path.join(dist, decodeURIComponent(new URL(route.request().url()).pathname));
    if (fs.existsSync(f) && fs.statSync(f).isFile()) route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
    else route.fulfill({ status: 404, body: '' });
  });
  await page.addInitScript(() => { window.NEXO_FORCE_LANG = 'es'; });
  await page.goto('https://a.nexo.test/index.html').catch(() => {});
  await page.waitForFunction(() => window.NEXO && window.NEXO.initialized, null, { timeout: 20000 }).catch(() => {});
  await sleep(1200);
  const show = (n) => page.evaluate(({ n, OTROS }) => {
    const bi = window.bleInterface, me = String(bi.localNexoId || 'nx00000000').toLowerCase();
    const els = window.__gq = window.__gq || {};
    const colores = ['#c33', '#3a3', '#33c', '#cc3'];
    const cv = (nx, i) => { if (!els[nx]) { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = colores[i]; x.fillRect(0, 0, 64, 64); els[nx] = c; } return els[nx]; };
    if (!els.me) { els.me = document.createElement('video'); els.me.style.background = '#999'; }
    bi.gcall = { state: () => null, shareScreen: () => Promise.resolve(true), mute() {}, camera() {}, flip() {}, hangup() {}, addMember: () => Promise.resolve(), videoViews: () => ({}),
      remoteVideoEl: (nx) => cv(nx, OTROS.indexOf(nx)), remoteLive: () => true, localVideoEl: () => els.me };
    const otros = OTROS.slice(0, n);
    window.dispatchEvent(new CustomEvent('nexo:gcall', { detail: { state: 'active', gid: 'gq' + n, video: true, members: otros, legs: otros.map((nx) => ({ nx, state: 'active' })), cameraOn: true, screen: false, since: Date.now() } }));
  }, { n, OTROS });
  const look = () => page.evaluate(() => {
    const box = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
    const scr = document.getElementById('nexo-gcall-screen'); const st = scr && scr.querySelector('.gcs-stage');
    if (!st) return { error: 'sin pantalla de vídeo de grupo' };
    const self = st.querySelector('.gcs-self'), ml = self.querySelector('.gcs-melab');
    return { W: innerWidth, H: innerHeight, tiles: Array.from(st.querySelectorAll('.gcs-tile')).map((t) => Object.assign({ nx: t.dataset.nx }, box(t))),
      yo: getComputedStyle(self).display === 'none' ? null : box(self), tu: ml && getComputedStyle(ml).display !== 'none' ? ml.textContent : '', ocultos: scr.classList.contains('gcs-hide') };
  });
  const cuarto = (b, W, H, cx, cy) => !!b && Math.abs(b.w - W / 2) <= 2 && Math.abs(b.h - H / 2) <= 2 && Math.abs(b.x - cx * W / 2) <= 2 && Math.abs(b.y - cy * H / 2) <= 2;
  const pequeno = (b, W) => !!b && b.w <= W / 3;
  const dbl = async (sel) => { await page.click(sel); await sleep(80); await page.click(sel); await sleep(500); };
  const shot = async (n) => { if (process.env.GQ_SHOTS) await page.screenshot({ path: path.join(process.env.GQ_SHOTS, n) }); };

  await show(3); await sleep(500);
  const a = r.tres = await look(); await shot('cuatro_personas.png');
  r.Q1 = !a.error && a.tiles.length === 3 && cuarto(a.tiles[0], a.W, a.H, 0, 0) && cuarto(a.tiles[1], a.W, a.H, 1, 0) && cuarto(a.tiles[2], a.W, a.H, 0, 1) && cuarto(a.yo, a.W, a.H, 1, 1) && a.tu === 'Tú';
  await dbl('.gcs-tile[data-nx="nx22222222"]');
  const d = r.tres_doble = await look(); await shot('cuatro_doble_toque.png');
  const minis = d.tiles.filter((t) => t.nx !== 'nx22222222');
  const fullT = d.tiles.find((t) => t.nx === 'nx22222222');
  r.Q3 = !!fullT && fullT.w === d.W && fullT.h === d.H && minis.every((m) => pequeno(m, d.W) && m.x < d.W / 2) && minis[1].y >= minis[0].y + minis[0].h && pequeno(d.yo, d.W) && d.yo.x > d.W / 2 && !d.tu && !d.ocultos;
  await dbl('.gcs-tile[data-nx="nx22222222"]');
  const d2 = await look(); r.Q3 = r.Q3 && cuarto(d2.tiles[1], d2.W, d2.H, 1, 0) && cuarto(d2.yo, d2.W, d2.H, 1, 1);
  await page.click('.gcs-self'); await sleep(450); const o1 = (await look()).ocultos;
  await page.click('.gcs-self'); await sleep(450); const o2 = (await look()).ocultos;
  r.Q4 = o1 === true && o2 === false;
  await show(4); await sleep(500);
  const b = r.cuatro = await look(); await shot('cinco_personas.png');
  r.Q2 = !b.error && b.tiles.length === 4 && [[0, 0], [1, 0], [0, 1], [1, 1]].every(([x, y], i) => cuarto(b.tiles[i], b.W, b.H, x, y)) && pequeno(b.yo, b.W) && !b.tu;
  await browser.close();
  r.errores = errs.slice(0, 5);
  const ok = r.Q1 && r.Q2 && r.Q3 && r.Q4 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GCUADROS ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GCUADROS ' + JSON.stringify({ prueba: 'gcuadros', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
