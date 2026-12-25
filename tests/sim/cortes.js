// F-167 (coordinación 24-12): un texto de la persona recortado para verse o mandarse se corta por carácter completo, nunca a media letra.
//  K1 grupo: el último mensaje en la lista (80), con un emoji justo en el corte, no enseña «�» ni medio emoji
//  K2 el comentario de una foto (1000) se pinta sin «�»
//  K3 el nombre de un grupo (60) se guarda y se ve sin «�»
//  K4 un emoji compuesto (familia, tono de piel, bandera) sale entero o no sale
//  K5 la función compartida: lo que cabe no se toca, nunca pasa del tope, y sin Intl.Segmenter tampoco parte un par
//  K6 no queda otra copia de la función ni un corte crudo en los textos que ya la usan
// Uso: node cortes.js <dir_build>
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), SRC = path.join(__dirname, '../../src');
const out = (r, c) => { console.log('CORTES ' + JSON.stringify(r)); process.exit(c); };
const roto = (s) => /\ufffd/.test(s) || !String(s).isWellFormed();
(async () => {
  const r = { prueba: 'cortes' }, mal = [], ok = (k, v, info) => { r[k] = v ? true : (info === undefined ? false : info); if (!v) mal.push(k); };
  const browser = await PW.chromium.launch(), radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' });
  await page.waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.vaultAppendMessage && window.NEXO_openGroupChat), null, { timeout: 30000 });
  const v = await page.evaluate(async () => {
    const G = window.bleInterface.groups, m = ['nxbbbbbbbb', 'nxcccccccc'], o = { listas: [] };
    // K1 y K4: escrito y mandado en el grupo, como lo hace el botón de enviar
    for (const [n, x] of [[79, '🌊'], [75, '👩‍👩‍👧'], [78, '👍🏽'], [78, '🇲🇽']]) {
      const id = G.create('Corte ' + n + x, m).id, txt = 'a'.repeat(n) + x + ' y sigue';
      window.NEXO_openGroupChat(id);
      const i = document.getElementById('message-input'); i.value = txt; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click();
      for (let k = 0; k < 60 && !/a{20}/.test(G.get(id).lastMessage || ''); k++) await new Promise((s) => setTimeout(s, 100));
      const l = G.get(id).lastMessage || '';
      o.listas.push({ n, x, cola: l.slice(l.lastIndexOf('a') + 1), largo: l.length, hay: /a{20}/.test(l) });
      window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }));
    }
    // K3
    const g3 = G.create('b'.repeat(59) + '🌊', m); o.nombre = G.get(g3.id).name;
    // K2
    const c = document.createElement('canvas'); c.width = c.height = 40; const f = c.toDataURL('image/jpeg').split(',')[1], id = G.create('Fotos', m).id;
    await window.vaultAppendMessage(id, { messageId: 'co1_abcdefgh', content: '[adjunto]', attachmentType: 'image', attachmentPayload: f, attachmentMeta: { format: 'jpeg', size: f.length, caption: 'c'.repeat(999) + '🌊' }, _own: false, senderNexoId: m[0], status: 'read', timestamp: Date.now() - 1000, seq: 1, groupId: id }, true);
    window.NEXO_openGroupChat(id); return o;
  });
  const bien = (x) => x.hay && x.largo <= 80 && !roto(x.cola) && (x.cola === '' || x.cola === x.x);
  ok('K1_lista', bien(v.listas[0]), v.listas[0]); ok('K4_enteros', v.listas.slice(1).every(bien), v.listas);
  ok('K3_nombre', v.nombre === 'b'.repeat(59), v.nombre);
  const cap = await page.waitForFunction(() => { const e = Array.from(document.querySelectorAll('.message[data-msg-id="co1_abcdefgh"] *')).find((x) => !x.children.length && /c{900}/.test(x.textContent)); return e && { t: e.textContent.replace(/c+/, '…'), n: e.textContent.length }; }, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => null);
  ok('K2_comentario', !!cap && !/\ufffd|[\ud800-\udfff]/.test(cap.t) && cap.n === 999, cap);
  // K5
  const arch = path.join(SRC, 'ui/corta.js');
  if (!fs.existsSync(arch)) ok('K5_funcion', false, 'falta src/ui/corta.js');
  else {
    const hace = (I) => new Function('Intl', fs.readFileSync(arch, 'utf8').replace(/export /g, '') + '\nreturn corta;')(I), a = hace(Intl), b = hace({}), e = [];
    const ig = (k, x, y) => { if (x !== y) e.push([k, x, y]); };
    ig('cabe', a('hola 🌊', 7), 'hola 🌊'); ig('medio que ya venía', a('x\ud83d', 2), 'x\ud83d'); ig('vacío', a(null, 5), ''); ig('número', a(12345, 3), '123');
    ig('par', a('aa🌊b', 3), 'aa'); ig('par sin Segmenter', b('aa🌊b', 3), 'aa'); ig('familia', a('ab👩‍👩‍👧z', 6), 'ab'); ig('bandera', a('🇲🇽🇲🇽', 6), '🇲🇽'); ig('acento suelto', a('cafe\u0301s', 4), 'caf');
    ig('justo', a('ab🌊c', 4), 'ab🌊'); ig('no cabe ni uno', a('👩‍👩‍👧', 4), '👩'); ig('largo', a('z'.repeat(70000) + '🌊', 70001).length, 70000);
    ok('K5_funcion', !e.length, e);
  }
  // K6
  const lee = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => x.isDirectory() ? lee(path.join(d, x.name)) : /\.js$/.test(x.name) ? [path.join(d, x.name)] : []);
  const crudo = [], RE = /(\bplain|\bm\.name|caption|\bcp|preview|\.cap|_plainText\([^)]*\)|capIn\.value \|\| ''\)\.trim\(\)|capEl\.value \|\| ''\)\.trim\(\)|\brp\.[as] \|\| ''\)|act\.t\.trim\(\)|\bo\.t)\)?(?: \|\| ''\))?\.(?:slice|substring)\(0, ?(?:\d{2,}|MAX_LEN)\)/;
  for (const f of lee(SRC)) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (RE.test(l)) crudo.push(path.relative(SRC, f) + ':' + (i + 1)); if (/function _cut\(/.test(l)) crudo.push('copia ' + path.relative(SRC, f)); });
  ok('K6_sin_cortes_crudos', !crudo.length, crudo);
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal; out(r, mal.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 400) }, 1));
