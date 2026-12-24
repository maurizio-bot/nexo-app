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
//  E11 (03-12, dueño: texto con dos dedos) `_wrap`/`_fitText` (puras): parte en líneas a lo ancho y el alto nunca pasa del de la foto
//  E12 dos dedos sobre un texto: lo agranda (se parte solo en varias líneas, sin pasar de lo alto) y lo inclina; Deshacer lo regresa
//  E13 stickers: «Sticker» muestra el pack; tocar uno lo pinta en la foto; dos dedos lo agrandan e inclinan; «Listo» lo entrega pegado
//  E14 (03-12, dueño, opción A) música: con opts.music sale «Música»; con una canción, «Listo» entrega un VIDEO webm corto (foto + canción,
//      con pista de audio) marcado listo (__nxReady) y la foto de muestra; sin opts.music (cámara) no hay botón
//  E15 conectado: la galería edita con música y muestra la foto con ▶; un video listo se manda tal cual (sin recodificar); en los
//      estados la foto elegida tiene «Editar» (mismo editor con música; con música se publica como estado de video)
//  E9  conectado: tocar una FOTO en la revisión la abre (gallery_review.js) y el atrás de Android lo cierra primero (capas.js)
// Chromium real (el lienzo de jsdom no pinta). Sirve los módulos de <build>/src tal cual. Uso: node fotoeditar.js [dir_build]
'use strict';
const fs = require('fs'); const path = require('path');
const { buildDir } = require('./srcmod');
const PW = (() => { try { return require('playwright'); } catch (e) { return require('/opt/node22/lib/node_modules/playwright'); } })();
const SRC = path.join(buildDir, 'src');
(async () => {
  const r = { prueba: 'fotoeditar' };
  const browser = await PW.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
    const logs = []; page.on('console', (m) => logs.push(m.text())); page.on('pageerror', (e) => logs.push('ERROR ' + e.message));
    await page.route('http://nexo.test/**', (rt) => {
      const u = new URL(rt.request().url()), f = path.join(SRC, decodeURIComponent(u.pathname));
      if (u.pathname === '/') return rt.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' });
      return fs.existsSync(f) ? rt.fulfill({ contentType: /\.png$/.test(f) ? 'image/png' : 'text/javascript', body: fs.readFileSync(f) }) : rt.fulfill({ status: 404, body: '' });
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
    r.E11 = await page.evaluate(() => {
      const m = (x) => x.length * 10, a = window.PE._wrap(m, 'uno dos tres cuatro', 75), b = window.PE._wrap(m, 'abcdefghijkl', 50);
      const f = window.PE._fitText((x, s) => x.length * s * 0.6, 'hola que tal como estas hoy', 400, 300, 200);
      return a.join('|') === 'uno dos|tres|cuatro' && b.join('|') === 'abcde|fghij|kl' && f.lines.length * f.s * 1.2 <= 200 && f.lines.length > 1 && f.lines.every((l) => l.length * f.s * 0.6 <= 300);
    });
    // E12/E13: dedos simulados (PointerEvent con dos pointerId)
    await page.evaluate(() => { window.OUT = null; window.PE.openPhotoEditor(window.F, (f) => { window.OUT = f; }); });
    await wait(async () => !!(await cvSize()));
    const fingers = (pts) => page.evaluate((pts) => {
      const st = document.querySelector('#nexo-photo-edit .pe-stage');
      pts.forEach(([ty, id, x, y]) => st.dispatchEvent(new PointerEvent(ty, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 })));
    }, pts);
    const items = () => page.evaluate(() => document.getElementById('nexo-photo-edit').__nxItems());
    await page.click('#nexo-photo-edit [data-m="text"]');
    await page.fill('#nexo-photo-edit .pe-row input', 'HOLA MUNDO QUE TAL');
    await page.click('#nexo-photo-edit .pe-row .pe-row button');
    const i0 = (await items())[0];
    const [cx, cy] = await at(0.5, 0.5);
    await fingers([['pointerdown', 1, cx - 20, cy], ['pointerdown', 2, cx + 20, cy]]);
    for (let k = 1; k <= 6; k++) await fingers([['pointermove', 1, cx - 20 - k * 20, cy - k * 20], ['pointermove', 2, cx + 20 + k * 20, cy + k * 20]]);
    await fingers([['pointerup', 1, 0, 0], ['pointerup', 2, 0, 0]]);
    const i1 = (await items())[0];
    r.E12_dat = { antes: i0, despues: i1 };
    r.E12 = !!i0 && !!i1 && i0.lines.length === 1 && i1.s > i0.s * 2 && i1.lines.length > 1 && i1.lines.length * i1.s * 1.2 <= 300 && Math.abs(i1.r - Math.PI / 4) < 0.1 && i1.sel === true;
    await page.click('#nexo-photo-edit .pe-undo');
    const i2 = (await items())[0]; r.E12 = r.E12 && i2.s === i0.s && i2.r === 0;
    await page.click('#nexo-photo-edit [data-m="stk"]');
    r.E13_pack = await page.locator('#nexo-photo-edit .pe-stk button').count();
    const sinStk = await page.evaluate(() => document.querySelector('#nexo-photo-edit canvas').toDataURL());
    await page.click('#nexo-photo-edit .pe-stk button >> nth=0');
    await page.waitForTimeout(400);
    const conStk = await page.evaluate(() => document.querySelector('#nexo-photo-edit canvas').toDataURL());
    const s0 = (await items()).find((x) => x.k === 's');
    await fingers([['pointerdown', 1, cx - 10, cy - 10], ['pointerdown', 2, cx + 10, cy + 10]]);
    await fingers([['pointermove', 1, cx - 40, cy], ['pointermove', 2, cx + 40, cy]]);
    await fingers([['pointerup', 1, 0, 0], ['pointerup', 2, 0, 0]]);
    const s1 = (await items()).find((x) => x.k === 's');
    await page.click('#nexo-photo-edit .pe-top .pe-done');
    const fueOk = await wait(() => page.evaluate(() => !!window.OUT));
    r.E13_dat = { pack: r.E13_pack, s0, s1 };
    r.E13 = r.E13_pack >= 20 && sinStk !== conStk && !!s0 && !!s1 && s1.w > s0.w * 1.5 && Math.abs(s1.r + Math.PI / 4) < 0.1 && fueOk && logs.some((l) => /sticker puesto/.test(l));
    // E14: música
    r.E14_sin_opcion = await page.evaluate(() => { const o = window.PE.openPhotoEditor(window.F, () => {}); const no = !o.querySelector('[data-m="mus"]'); o.__nexoClose(); return no; });
    await page.evaluate(async () => {
      const sr = 8000, n = sr * 4, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i * 2 * Math.PI * 440 / sr) * 12000), true);
      window.SONG = new File([b], 'cancion.wav', { type: 'audio/wav' });
      window.OUT = null; window.EXTRA = null;
      window.PE.openPhotoEditor(window.F, (f, x) => { window.OUT = f; window.EXTRA = x; }, { music: true });
    });
    await wait(async () => !!(await cvSize()));
    r.E14_boton = await page.locator('#nexo-photo-edit [data-m="mus"]').count() === 1;
    await page.click('#nexo-photo-edit [data-m="mus"]');
    r.E14_elegir = await page.locator('#nexo-photo-edit .pe-mpick').count() === 1;
    await page.evaluate(() => document.getElementById('nexo-photo-edit').__nxSetMusic(window.SONG, 0, 2));
    await page.waitForTimeout(300);
    r.E14_fila = await page.locator('#nexo-photo-edit .pe-mrow input[type=range]').count() === 1;
    await page.click('#nexo-photo-edit .pe-top .pe-done');
    const vOk = await wait(() => page.evaluate(() => !!window.OUT), 15000);
    r.E14_dat = await page.evaluate(async () => {
      const f = window.OUT; if (!f) return null;
      const u = URL.createObjectURL(f), v = document.createElement('video'); v.muted = true; v.src = u;
      const meta = await new Promise((res) => { v.onloadedmetadata = () => res({ w: v.videoWidth, h: v.videoHeight }); v.onerror = () => res(null); setTimeout(() => res(null), 4000); });
      return { t: f.type, n: f.name, kb: Math.round(f.size / 1024), listo: f.__nxReady === true, previa: !!(window.EXTRA && window.EXTRA.preview && window.EXTRA.preview.size), meta };
    });
    const d14 = r.E14_dat || {};
    r.E14 = r.E14_sin_opcion && r.E14_boton && r.E14_elegir && r.E14_fila && vOk && d14.t === 'video/webm' && d14.n === 'prueba.webm' && d14.listo && d14.previa && d14.kb > 1 &&
      !!d14.meta && d14.meta.w === 400 && d14.meta.h === 300 && logs.some((l) => /video con música listo/.test(l));
    r.errores = logs.filter((l) => /^ERROR/.test(l)).slice(0, 3);
    r.E_sin_errores = r.errores.length === 0;
  } finally { await browser.close(); }
  const gr = fs.readFileSync(path.join(SRC, 'ui/gallery_review.js'), 'utf8'), cn = fs.readFileSync(path.join(SRC, 'ui/capas.js'), 'utf8'); // D-15: el orden de «atrás» vive en capas.js
  r.E9 = /openPhotoEditor\(files\[i\]/.test(gr) && /files\[i\] = nf/.test(gr) && cn.indexOf("'nexo-photo-edit'") > 0 && cn.indexOf("'nexo-photo-edit'") < cn.indexOf("'nexo-gallery-review'");
  const cam = fs.readFileSync(path.join(SRC, 'ui/camera.js'), 'utf8'), html = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');
  const peCss = fs.readFileSync(path.join(SRC, 'ui/photo_edit.js'), 'utf8'), crit = fs.readFileSync(path.join(SRC, 'styles/critical.css'), 'utf8');
  const zPe = +(peCss.match(/#nexo-photo-edit\{[^}]*z-index:(\d+)/) || [])[1], zCam = +(crit.match(/\.camera-preview-overlay \{[^}]*z-index: (\d+)/) || [])[1];
  r.E10 = /nx-grev-pen/.test(gr) && /id="cam-review-edit"/.test(html) && /on\('cam-review-edit', _editReview\)/.test(cam) && /openPhotoEditor\(file, function\(nf\)/.test(cam) &&
    /r\.b64 = url\.substring/.test(cam) && /editBtn\.style\.display = r\.type === 'photo'/.test(cam) && zPe > zCam;
  const pk = fs.readFileSync(path.join(SRC, 'ui/pickers.js'), 'utf8'), vs = fs.readFileSync(path.join(SRC, 'ui/video_send.js'), 'utf8'), ec = fs.readFileSync(path.join(SRC, 'ui/estados_compose.js'), 'utf8');
  r.E15 = /\{ music: true \}\);/.test(gr) && /nf\.__nxPhoto/.test(gr) && /file\.__nxReady\) vMeta\.ready = true/.test(pk) && /if \(ready && blob\.size <= MAX_BLE_FILE_BYTES\)/.test(vs) &&
    /id = 'estado-editar'/.test(ec) && /openPhotoEditor\(src, function\(nf\)/.test(ec) && /_pickVid\(nf(, true)?\)/.test(ec) && /\}, \{ music: true \}\);/.test(ec) && !/openPhotoEditor\([^)]*music/.test(cam);
  const ok = Object.keys(r).filter((k) => /^E\d+(_color)?$|^E_sin/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FOTOEDITAR ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FOTOEDITAR {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 500) + '"}'); process.exit(1); });
