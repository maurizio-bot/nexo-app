// F-210 (dueño 26-12: la videollamada calienta y gasta de más). Mi cámara va directa al codificador, sin pasar por un lienzo, y el otro ve LO MISMO.
// Videollamada real entre dos páginas de Chromium. La cámara de mentira son cuatro esquinas de color, en I420 y con su tabla de color dicha, como las de
// verdad (una pintada en un lienzo no sirve: no enseña el fallo del color). A manda directo; B, a la fuerza por el lienzo (el camino de antes): se
// compara lo que ve cada uno con el color de verdad.
//  C0  A no copia su cámara a ningún lienzo y manda a su ritmo     C1  misma medida y mismos colores en su sitio que por el lienzo
//  C2  al girar el teléfono (vertical), la imagen sale vertical, entera y con cada esquina en su sitio     C3  al cambiar de cámara, la otra
//  C4  el otro me tiene en miniatura: llega pequeña y bien; al ampliar, entera     C5  compartir pantalla y volver a la cámara
//  C8  las tablas de color de cámara: las tres que se saben decir van directas y salen con su color; una que no, por el lienzo
//  C9  a quien no anuncia «vcol» (una versión anterior) se le manda por el lienzo, con el número de siempre
//  C6  si el teléfono no sabe hacerlo directo a media llamada, sigue por el lienzo sin cortarse
// Uso: node zona.js cuadrodirecto.js
'use strict';
const path = require('path'), fs = require('fs');
const { callHarness, click, waitFor, clickRowNamed, calls, sleep } = require('./callharness');
const LOG = path.join(__dirname, 'last_logs_cuadrodirecto.txt');
const CAM = [[200, 40, 40], [40, 170, 40], [50, 60, 200], [210, 200, 60]], ATRAS = [CAM[3], CAM[2], CAM[1], CAM[0]], PANT = [CAM[1], CAM[0], CAM[3], CAM[2]];
let H = null; const r = {}, v = r.v = {};
(async () => {
  H = await callHarness({ buildDir: path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), names: ['A', 'B'], shots: '', sinReles: true });
  const A = H.P.A, B = H.P.B;
  for (const P of [A, B]) await P.evaluate(([CAM, ATRAS]) => {
    window.__pinta = (c, col) => { const x = c.getContext('2d'), w = c.width / 2, h = c.height / 2; col.forEach((k, i) => { x.fillStyle = 'rgb(' + k.join() + ')'; x.fillRect((i % 2) * w, (i >> 1) * h, w, h); }); };
    const gum = navigator.mediaDevices.getUserMedia; window.__cam = { w: 640, h: 480 };
    navigator.mediaDevices.getUserMedia = async (q) => { if (!q || !q.video) return gum(q);
      // cámara: cuadros I420 hechos a mano, 20 por segundo
      const atras = JSON.stringify(q.video.facingMode || '').includes('environment'), g = new MediaStreamTrackGenerator({ kind: 'video' }), w = g.writable.getWriter(); let n = 0;
      const saca = () => { const C = window.__cam, W = C.w, Hh = C.h, T = window.__tablas[C.tabla || 'camara'], [kr, kb] = T.k, col = atras ? ATRAS : CAM, u8 = new Uint8Array(W * Hh * 3 / 2), cw = W / 2, ch = Hh / 2;
        const yuv = col.map((c) => { const [R, G, B] = c.map((z) => z / 255), Y = kr * R + (1 - kr - kb) * G + kb * B, U = (B - Y) / (2 * (1 - kb)), V = (R - Y) / (2 * (1 - kr)); return T.cs.fullRange ? [Y * 255, U * 255 + 128, V * 255 + 128] : [16 + Y * 219, 128 + U * 224, 128 + V * 224]; });
        for (let y = 0; y < Hh; y++) for (let m = 0; m < 2; m++) u8.fill(Math.round(yuv[(y >= ch ? 2 : 0) + m][0]), y * W + m * cw, y * W + (m + 1) * cw);
        for (let p = 0; p < 2; p++) for (let y = 0; y < ch; y++) for (let m = 0; m < 2; m++) { const o = W * Hh + p * cw * ch + y * cw; u8.fill(Math.round(yuv[(y >= ch / 2 ? 2 : 0) + m][1 + p]), o + m * cw / 2, o + (m + 1) * cw / 2); }
        w.write(new VideoFrame(u8, { format: 'I420', codedWidth: W, codedHeight: Hh, timestamp: n++ * 50000, colorSpace: T.cs })).catch(() => {}); };
      const t = setInterval(saca, 50); saca(); const para = g.stop.bind(g); g.stop = () => { clearInterval(t); para(); }; return new MediaStream([g]); };
    const L601 = [0.299, 0.114], L709 = [0.2126, 0.0722]; window.__tablas = {
      camara: { k: L601, cs: { primaries: 'smpte170m', transfer: 'smpte170m', matrix: 'smpte170m', fullRange: false } }, foto: { k: L601, cs: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'smpte170m', fullRange: true } },
      tele: { k: L709, cs: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } }, rara: { k: L709, cs: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true } } };
    window.__copias = 0; const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function(o) { if (o instanceof HTMLVideoElement) window.__copias++; return di.apply(this, arguments); };
  }, [CAM, ATRAS]);
  const sinDirecto = (P) => P.evaluate(() => { const V = window.VideoFrame; window.VideoFrame = function(o, i) { if (o instanceof HTMLVideoElement) throw new TypeError('no sabe'); return new V(o, i); }; window.VideoFrame.prototype = V.prototype; });
  await sinDirecto(B);
  await H.pair('A', 'B'); [H.nat.A, H.nat.B].forEach((n) => n.setWifi('casa'));
  await waitFor(() => A.evaluate((b) => !!window.bleInterface.calls.canVideo(b), H.id.B), 30000);
  await clickRowNamed(A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500); await click(A, '#nexo-video-btn');
  await waitFor(() => B.evaluate(() => !!document.querySelector('#nexo-call-screen .call-accept')), 20000); await click(B, '#nexo-call-screen .call-accept');
  await waitFor(async () => (await calls(A)).uno === 'active' && (await calls(B)).uno === 'active', 20000);
  // lo que P ve del otro: medida y color del centro de cada esquina
  const ve = (P) => P.evaluate(() => { const m = window.bleInterface.calls.call.media, c = m.remoteCanvas; if (!c) return null; const x = c.getContext('2d'), p = (a, b) => Array.from(x.getImageData(Math.round(c.width * a), Math.round(c.height * b), 1, 1).data).slice(0, 3);
    return { w: c.width, h: c.height, col: [p(0.25, 0.25), p(0.75, 0.25), p(0.25, 0.75), p(0.75, 0.75)], borde: [p(0.03, 0.03), p(0.97, 0.03), p(0.03, 0.97), p(0.97, 0.97)] }; });
  const lejos = (a, b) => Math.max(...a.map((k, i) => Math.max(...k.map((n, j) => Math.abs(n - b[i][j]))))), es = (x, col, tope) => !!x && lejos(x.col, col) <= tope && lejos(x.borde, col) <= tope;
  const llega = async (P, col, f, tope) => { let x = null; const t = await waitFor(async () => { x = await ve(P); return es(x, col, tope || 14) && (!f || f(x)); }, 9000); return [t !== null, x]; };
  const [b1, vb] = await llega(B, CAM), [a1, va] = await llega(A, CAM, null, 40); await sleep(1500);
  const vb2 = await ve(B), va2 = await ve(A); v.directo = vb2 || vb; v.lienzo = va2 || va;
  v.lejos = [lejos(vb2.col, CAM), lejos(va2.col, CAM)]; r.C1 = a1 && b1 && vb2.w === va2.w && vb2.h === va2.h && v.lejos[0] <= 12 && lejos(vb2.borde, CAM) <= 14;
  const cuenta = (P) => P.evaluate(() => [window.__copias, window.bleInterface.calls.call.media.stats().video.frames]);
  const [a0, b0] = [await cuenta(A), await cuenta(B)]; await sleep(3000); const [af, bf] = [await cuenta(A), await cuenta(B)];
  v.copias = [af[0] - a0[0], bf[0] - b0[0]]; v.mandadas = [af[1] - a0[1], bf[1] - b0[1]]; r.C0 = v.copias[0] === 0 && v.mandadas[0] >= 24 && v.copias[1] >= 24;
  await A.evaluate(() => { window.__cam = { w: 480, h: 640 }; }); const [c2, x2] = await llega(B, CAM, (x) => x.h > x.w && Math.abs(x.w / x.h - 0.75) < 0.03); r.C2 = c2; v.giro = x2;
  await A.evaluate(() => { window.__cam = { w: 640, h: 480 }; }); r.C2 = r.C2 && (await llega(B, CAM, (x) => x.w > x.h))[0];
  await A.evaluate(() => window.bleInterface.calls.call.media.flip()); const [c3, x3] = await llega(B, ATRAS); v.atras = x3; await A.evaluate(() => window.bleInterface.calls.call.media.flip()); r.C3 = c3 && (await llega(B, CAM))[0];
  await B.evaluate(() => document.querySelector('#nexo-call-screen .nc-min').click()); const grande = v.directo.w, [c4, x4] = await llega(B, CAM, (x) => x.w < grande); v.chica = x4;
  await B.evaluate(() => document.querySelector('#nexo-call-bar .ncb-txt').click()); r.C4 = c4 && (await llega(B, CAM, (x) => x.w === grande))[0];
  await A.evaluate((PANT) => { const m = window.bleInterface.calls.call.media, c = document.createElement('canvas'); c.width = 360; c.height = 800; window.__pinta(c, PANT); m.screen(true); window.__p = setInterval(() => m.screenFrame(c.toDataURL('image/jpeg', 0.9).split(',')[1], 360, 800), 300); }, PANT);
  const [c5, x5] = await llega(B, PANT, (x) => x.h > 1.9 * x.w, 40); v.pantalla = x5; await A.evaluate(() => { clearInterval(window.__p); window.bleInterface.calls.call.media.screen(false); }); r.C5 = c5 && (await llega(B, CAM, (x) => x.w === grande))[0];
  v.tablas = {}; r.C8 = true; for (const [t, dir] of [['foto', true], ['tele', true], ['rara', false], ['camara', true]]) { await A.evaluate((t) => { window.__cam = { w: 640, h: 480, tabla: t }; }, t); await sleep(900); const x = await ve(B), k0 = await cuenta(A); await sleep(1000); const k1 = await cuenta(A), copia = k1[0] - k0[0] > 0;
    v.tablas[t] = [lejos(x.col, CAM), copia ? 'lienzo' : 'directa']; r.C8 = r.C8 && copia === !dir && k1[1] > k0[1] + 7 && es(x, CAM, dir ? 14 : 40); }
  const cabeza = (co) => A.evaluate(async (co) => { const c = window.bleInterface.calls, m = c.call.media, s = c._sendPacket, l = new Set(); m.setPeerCodecs(co); await new Promise((ok) => setTimeout(ok, 700)); c._sendPacket = function(b, k) { if (k === 'v') l.add(b[0] >> 1); return s.apply(this, arguments); }; await new Promise((ok) => setTimeout(ok, 1000)); c._sendPacket = s; return Array.from(l).join(); }, co);
  v.cabezas = [await cabeza('opus2,opus,ulaw'), await cabeza('opus2,opus,ulaw,vcol')]; r.C9 = v.cabezas.join('/') === '0/2' && (await llega(B, CAM))[0];
  await sinDirecto(A); await sleep(700); const c0 = await cuenta(A); await sleep(2000); const cf = await cuenta(A); r.C6 = cf[1] - c0[1] >= 15 && cf[0] - c0[0] >= 15 && (await llega(B, CAM, null, 40))[0]; v.caida = [cf[0] - c0[0], cf[1] - c0[1]];
  v.fallos = H.logs.filter((l) => /PAGEERROR|codificar\)|recibir\)/.test(l)).slice(0, 4); r.C7 = !v.fallos.length;
  console.log('CUADRODIRECTO ' + JSON.stringify(r)); fs.writeFileSync(LOG, JSON.stringify(r) + '\n' + H.logs.join('\n')); await H.close(); process.exit(0);
})().catch((e) => { console.log('CUADRODIRECTO ERROR ' + String(e && e.stack || e).slice(0, 500) + ' ' + JSON.stringify(r)); if (H) fs.writeFileSync(LOG, H.logs.join('\n')); process.exit(1); });
