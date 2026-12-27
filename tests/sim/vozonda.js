// 27-12: en una nota de voz del chat, el botón de velocidad («1×») tapaba el final de la onda: las 28 barras miden 138 px y no encogían, y en
// una burbuja estrecha les tocaban 98. Chromium, a 320, 360 y 412 de ancho, recibida y enviada, en un chat y en un grupo: la onda entera cabe
// en su sitio, no toca el botón, se ven las 28 barras, el tiempo va en una línea y nada se sale de la burbuja ni de la pantalla.
// Dueño 27-12 02:10 MX: la hora y las palomitas van a la derecha de la onda y el botón de velocidad, pegado debajo, sin tocarse; la burbuja, más baja.
// Uso: node vozonda.js <dir_build>      (VOZONDA_FOTOS=<carpeta>: capturas)
'use strict';
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright'))); }
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist'), FOTOS = process.env.VOZONDA_FOTOS || '';
const M = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' };
(async () => {
  const r = { prueba: 'vozonda', casos: {} }, fallos = []; let b = null;
  try {
    b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 360, height: 720 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.route('**/*', (q) => { const u = new URL(q.request().url()); if (u.hostname !== 'app.test') return q.abort();
      const f = path.join(dist, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
      return fs.existsSync(f) ? q.fulfill({ body: fs.readFileSync(f), contentType: M[path.extname(f).slice(1)] || 'application/octet-stream' }) : q.fulfill({ status: 404, body: '' }); });
    await p.addInitScript(() => {
      window.NEXO_FORCE_LANG = 'es'; window.NEXO_NET_RELAYS = []; localStorage.setItem('nexo_welcome_done', '1'); localStorage.setItem('nexo_display_name', 'Ana'); localStorage.setItem('nexbeat_navidad_2026', '1');
      window.CapacitorCustomPlatform = { name: 'android' }; const files = {};
      const base = { saveToFile: (a) => { files[a.filename] = a.content; return Promise.resolve({}); }, loadFromFile: (a) => Promise.resolve({ exists: a.filename in files, content: files[a.filename] }), listFiles: () => Promise.resolve({ files: [], sizes: [] }), addListener: () => ({ remove() {} }) };
      window.Capacitor = { Plugins: { NexoBLE: new Proxy(base, { get: (t, k) => t[k] || (k === 'then' ? undefined : () => Promise.resolve({ granted: true, allGranted: true, enabled: true, success: true, status: 'granted', permissions: {} })) }) } };
    });
    await p.goto('https://app.test/'); await p.waitForFunction(() => window.bleInterface && window.bleInterface.net && window.bleInterface.net.state && window.bleInterface.localNexoId && window.bleInterface.groups, null, { timeout: 20000 });
    const grupo = await p.evaluate(async () => {
      const wav = new Uint8Array(844), d = new DataView(wav.buffer), w = (o, s) => [...s].forEach((c, i) => { wav[o + i] = c.charCodeAt(0); });
      w(0, 'RIFF'); d.setUint32(4, 836, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, 800, true); wav.fill(128, 44);
      const voz = btoa(String.fromCharCode(...wav)), A = 'nxsofa2345'; window.vaultSaveContacts([{ nexoId: A, name: 'Sofía', addedAt: 1 }]);
      const g = window.bleInterface.groups.create('Viaje', [A]).id;
      for (const id of [A, g]) await window.vaultSaveMessages(id, [false, true].map((mia, i) => ({ msgId: id + i, messageId: id + i, contactNexoId: id, content: '', _own: mia, status: mia ? 'read' : 'received', timestamp: Date.now() - 60000 + i, seq: i + 1, senderNexoId: mia ? undefined : A, attachmentType: 'audio', attachmentPayload: voz, attachmentMeta: { format: 'wav', duration: 7, mimeType: 'audio/wav' } })));
      return g;
    });
    for (const [donde, id] of [['chat', 'nxsofa2345'], ['grupo', grupo]]) {
      await p.evaluate((id) => window.bleInterface.openChat(id), id);
      await p.waitForFunction((id) => document.querySelectorAll('.vn-wrap').length === 2, id, { timeout: 8000 }); await p.waitForTimeout(700);
      for (const ancho of [320, 360, 412]) {
        await p.setViewportSize({ width: ancho, height: 720 }); await p.waitForTimeout(250);
        const l = await p.evaluate(() => [...document.querySelectorAll('.vn-wrap')].map((w) => {
          const q = (e) => e.getBoundingClientRect(), s = q(w.querySelector('.vn-seek')), v = q(w.querySelector('.vn-rate')), bs = [...w.querySelectorAll('.wave-bar')].map(q), m = q(w.closest('.message')), W = q(w);
          return { mia: w.classList.contains('vn-own'), barras: bs.filter((x) => x.width >= 1 && x.height >= 1).length, fin: Math.round(Math.max(...bs.map((x) => x.right))), sitio: Math.round(s.right), boton: Math.round(v.left), una: w.querySelector('[id$=_time]').getClientRects().length === 1, hora: (() => { const h = [...w.closest('.message').querySelectorAll('.msg-time, .msg-status')].map(q); return h.length > 0 && h.every((x) => x.left >= s.right + 3 && x.bottom <= v.top + 1 && v.top - x.bottom <= 8 && x.top >= m.top + 4 && x.right <= m.right - 4) && v.bottom <= m.bottom - 4; })(), onda: Math.round(s.width), alto: Math.round(m.height), dentro: v.right <= W.right + 0.5 && W.right <= m.right + 0.5 && W.left >= m.left - 0.5 && m.left >= 0 && m.right <= innerWidth };
        }));
        l.forEach((x) => { const k = donde + ancho + (x.mia ? '_enviada' : '_recibida'); r.casos[k] = x; if (x.barras !== 28 || x.fin > x.sitio || x.fin > x.boton - 4 || !x.una || !x.dentro || !x.hora || x.alto > (donde === 'grupo' && !x.mia ? 100 : 75) || x.onda < 54) fallos.push(k); });
        if (l.length !== 2) fallos.push(donde + ancho + ' notas=' + l.length);
        if (FOTOS) { await p.evaluate(() => ['nexo-bat-overlay', 'nexo-permisos', 'nx-guia', 'nx-espera', 'nx-pista', 'nx-pistas'].forEach((i) => { const e = document.getElementById(i); if (e) e.remove(); })); await p.waitForTimeout(300); await p.screenshot({ path: path.join(FOTOS, donde + ancho + '.png') }); }
      }
      await p.setViewportSize({ width: 360, height: 720 });
    }
  } catch (e) { fallos.push('sin_excepcion ' + String((e && e.stack) || e).slice(0, 300)); }
  if (b) await b.close();
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('VOZONDA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
