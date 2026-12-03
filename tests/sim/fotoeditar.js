// Editar una foto antes de mandarla (03-12, dueño: «editar imágenes»; src/ui/photo_edit.js, abierto desde «Antes de enviar»).
//  E1  abre una foto de 400×300 y la muestra a su tamaño
//  E2  Girar 90° → 300×400
//  E3  Dibujar con el dedo pinta en la foto (el píxel del trazo cambia de color)
//  E4  Texto: se escribe abajo, «Poner» lo pinta; Deshacer lo quita
//  E5  Recortar: arrastrar la esquina y «Aplicar» deja la foto más chica
//  E6  «Listo» entrega un JPEG nuevo con el tamaño editado (mismo nombre, .jpg)
//  E7  la ✕ sale sin cambiar nada (no entrega archivo) y el editor se va
//  E8  `_cropPx` (pura): el marco se queda dentro de la foto y nunca < 16 px
//  E10 (03-12, dueño «no lo veo»): lápiz VISIBLE en cada foto de la revisión y el editor también en la revisión de la cámara propia
//      (botón #cam-review-edit solo con foto; «Listo» cambia la foto que se manda; el editor queda encima de la cámara)
//  E9  conectado: tocar una FOTO en la revisión la abre (gallery_review.js) y el atrás de Android lo cierra primero (chat_nav.js)
// Chromium real (el lienzo de jsdom no pinta). Sirve los módulos de <build>/src tal cual. Uso: node fotoeditar.js [dir_build]
'use strict';
const fs = require('fs'); const path = require('path');
const { buildDir } = require('./srcmod');
const PW = (() => { try { return require('playwright'); } catch (e) { return require('/opt/node22/lib/node_modules/playwright'); } })();
const SRC = path.join(buildDir, 'src');
(async () => {
  const r = { prueba: 'fotoeditar' };
  const browser = await PW.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
    const logs = []; page.on('console', (m) => logs.push(m.text())); page.on('pageerror', (e) => logs.push('ERROR ' + e.message));
    await page.route('http://nexo.test/**', (rt) => {
      const u = new URL(rt.request().url()), f = path.join(SRC, decodeURIComponent(u.pathname));
      if (u.pathname === '/') return rt.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' });
      return fs.existsSync(f) ? rt.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : rt.fulfill({ status: 404, body: '' });
    });
    await page.goto('http://nexo.test/');
    await page.evaluate(async () => {
      window.PE = await import('/ui/photo_edit.js');
      const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d');
      x.fillStyle = '#ff0000'; x.fillRect(0, 0, 200, 300); x.fillStyle = '#0000ff'; x.fillRect(200, 0, 200, 300);
      const b = await new Promise((res) => c.toBlob(res, 'image/png'));
      window.F = new File([b], 'prueba.png', { type: 'image/png' });
      window.OUT = null;
    });
    const cvSize = () => page.evaluate(() => { const c = document.querySelector('#nexo-photo-edit canvas'); return c ? [c.width, c.height] : null; });
    const px = (fx, fy) => page.evaluate(([a, b]) => { const c = document.querySelector('#nexo-photo-edit canvas'); return Array.from(c.getContext('2d').getImageData(Math.floor(a * c.width), Math.floor(b * c.height), 1, 1).data); }, [fx, fy]);
    const at = async (fx, fy) => { const bb = await page.locator('#nexo-photo-edit canvas').boundingBox(); return [bb.x + fx * bb.width, bb.y + fy * bb.height]; };
    const wait = async (fn, ms = 3000) => { for (let i = 0; i < ms / 50; i++) { if (await fn()) return true; await page.waitForTimeout(50); } return false; };
    await page.evaluate(() => window.PE.openPhotoEditor(window.F, (f) => { window.OUT = f; }));
    r.E1 = await wait(async () => { const s = await cvSize(); return s && s[0] === 400 && s[1] === 300; });
    await page.click('#nexo-photo-edit [data-m="rot"]');
    const s2 = await cvSize(); r.E2 = !!s2 && s2[0] === 300 && s2[1] === 400;
    // girada a la derecha: lo rojo (izquierda) queda arriba
    const top = await px(0.5, 0.1); r.E2_color = top[0] > 200 && top[2] < 50;
    await page.click('#nexo-photo-edit [data-m="draw"]');
    await page.click('#nexo-photo-edit .pe-dot[aria-label="#34c759"]');
    const [x0, y0] = await at(0.2, 0.75), [x1] = await at(0.8, 0.75);
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, y0, { steps: 5 }); await page.mouse.move(x1, y0, { steps: 5 }); await page.mouse.up();
    const g = await px(0.5, 0.75); r.E3 = g[1] > 150 && g[0] < 100 && g[2] < 150;
    await page.click('#nexo-photo-edit [data-m="text"]');
    await page.fill('#nexo-photo-edit .pe-row input', 'HOLA');
    const before = await px(0.5, 0.5);
    await page.click('#nexo-photo-edit .pe-row .pe-row button');
    const withTxt = await page.evaluate(() => { const c = document.querySelector('#nexo-photo-edit canvas'); return c.toDataURL(); });
    await page.click('#nexo-photo-edit .pe-undo');
    const noTxt = await page.evaluate(() => { const c = document.querySelector('#nexo-photo-edit canvas'); return c.toDataURL(); });
    const after = await px(0.5, 0.5);
    r.E4 = logs.some((l) => /texto puesto/.test(l)) && withTxt !== noTxt && before.join() === after.join();
    await page.click('#nexo-photo-edit [data-m="crop"]');
    const [hx, hy] = await at(0.05, 0.05), [tx, ty] = await at(0.5, 0.5);
    await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
    await page.click('#nexo-photo-edit .pe-row .pe-done');
    const s5 = await cvSize(); r.E5 = !!s5 && Math.abs(s5[0] - 135) <= 4 && Math.abs(s5[1] - 180) <= 4; r.E5_tam = s5;
    await page.click('#nexo-photo-edit .pe-top .pe-done');
    r.E6 = await wait(() => page.evaluate(() => !!window.OUT));
    const o = await page.evaluate(async () => { const f = window.OUT; const bm = await createImageBitmap(f); return { n: f.name, t: f.type, w: bm.width, h: bm.height, ed: !!document.getElementById('nexo-photo-edit') }; });
    r.E6 = r.E6 && o.n === 'prueba.jpg' && o.t === 'image/jpeg' && o.w === s5[0] && o.h === s5[1] && !o.ed; r.E6_dat = o;
    await page.evaluate(() => { window.OUT = null; window.PE.openPhotoEditor(window.F, (f) => { window.OUT = f; }); });
    await wait(async () => !!(await cvSize()));
    await page.click('#nexo-photo-edit [data-m="rot"]');
    await page.evaluate(() => { const x = document.querySelector('#nexo-photo-edit .pe-x'); window.__peXoculta = !!x && getComputedStyle(x).display === 'none'; (window.__nexoHandleBack || (() => x.click()))(); });
    await page.waitForTimeout(300);
    r.E7 = await page.evaluate(() => !window.OUT && !document.getElementById('nexo-photo-edit'));
    r.E8 = await page.evaluate(() => {
      const a = window.PE._cropPx({ x0: 0.9, y0: 0.9, x1: 1.2, y1: -0.1 }, 1000, 500), b = window.PE._cropPx({ x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5 }, 1000, 500);
      return a.x === 900 && a.y === 0 && a.w === 100 && a.h === 450 && b.w === 16 && b.h === 16;
    });
    r.E8 = r.E8 && await page.evaluate(() => window.PE.openPhotoEditor({ type: 'video/mp4' }, () => {}) === null);
    r.errores = logs.filter((l) => /^ERROR/.test(l)).slice(0, 3);
    r.E_sin_errores = r.errores.length === 0;
  } finally { await browser.close(); }
  const gr = fs.readFileSync(path.join(SRC, 'ui/gallery_review.js'), 'utf8'), cn = fs.readFileSync(path.join(SRC, 'ui/chat_nav.js'), 'utf8');
  r.E9 = /openPhotoEditor\(files\[i\]/.test(gr) && /files\[i\] = nf/.test(gr) && cn.indexOf("'nexo-photo-edit'") > 0 && cn.indexOf("'nexo-photo-edit'") < cn.indexOf("'nexo-gallery-review'");
  const cam = fs.readFileSync(path.join(SRC, 'ui/camera.js'), 'utf8'), html = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
  const peCss = fs.readFileSync(path.join(SRC, 'ui/photo_edit.js'), 'utf8'), crit = fs.readFileSync(path.join(SRC, 'styles/critical.css'), 'utf8');
  const zPe = +(peCss.match(/#nexo-photo-edit\{[^}]*z-index:(\d+)/) || [])[1], zCam = +(crit.match(/\.camera-preview-overlay \{[^}]*z-index: (\d+)/) || [])[1];
  r.E10 = /nx-grev-pen/.test(gr) && /id="cam-review-edit"/.test(html) && /on\('cam-review-edit', _editReview\)/.test(cam) && /openPhotoEditor\(file, function\(nf\)/.test(cam) &&
    /r\.b64 = url\.substring/.test(cam) && /editBtn\.style\.display = r\.type === 'photo'/.test(cam) && zPe > zCam;
  const ok = Object.keys(r).filter((k) => /^E\d+(_color)?$|^E_sin/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FOTOEDITAR ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FOTOEDITAR {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 500) + '"}'); process.exit(1); });
