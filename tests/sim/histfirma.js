// SEG-F (22-12): en el chat del grupo, un texto del historial comprobado dice «firmado por quien lo escribió»; el que no, «sin verificar».
// Uso: node histfirma.js <dir_build>. Deja la captura en shots_revision/histfirma.png.
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), shots = path.join(__dirname, 'shots_revision');
const out = (r, c) => { console.log('HISTFIRMA ' + JSON.stringify(r)); process.exit(c); };
(async () => {
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' });
  await page.setViewportSize({ width: 393, height: 640 });
  await page.waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.vaultAppendMessage && window.NEXO_openGroupChat), null, { timeout: 30000 });
  await page.evaluate(async () => {
    const g = window.bleInterface.groups, beto = 'nxbbbbbbbb', caro = 'nxcccccccc', gid = g.create('Familia', [beto, caro]).id, o = g.memberName.bind(g);
    g.memberName = (x) => ({ nxbbbbbbbb: 'Beto', nxcccccccc: 'Caro' })[String(x).toLowerCase()] || o(x);
    const t = Date.now() - 3600e3;
    const pon = (i, c, f, n, ok) => window.vaultAppendMessage(gid, Object.assign({ messageId: 'hf' + i + '_abcdefgh', content: c, _own: false, status: 'read', timestamp: t + i * 60000, senderName: n, senderNexoId: f, seq: 0, hist: 1, histBy: beto, groupId: gid }, ok ? { histOk: 1 } : {}));
    await pon(1, '¿A qué hora nos vemos el sábado?', caro, 'Caro', true);
    await pon(2, 'A las cinco en la casa', beto, 'Beto', true);
    await pon(3, 'Texto de una versión anterior', caro, 'Caro', false);
    window.NEXO_openGroupChat(gid);
  });
  await page.waitForFunction(() => document.querySelectorAll('.msg-hist-by').length >= 3, null, { timeout: 15000 }).catch(() => {});
  const et = await page.evaluate(() => Array.from(document.querySelectorAll('.msg-hist-by')).map((x) => x.textContent));
  await sleep(500);
  fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'histfirma.png') });
  await browser.close();
  const bien = 'Historial traído por Beto, firmado por quien lo escribió', mal = 'Historial traído por Beto, sin verificar';
  const ok = JSON.stringify(et) === JSON.stringify([bien, bien, mal]);
  out({ etiquetas: et, resultado: ok ? 'OK' : 'FALLO' }, ok ? 0 : 1);
})().catch((e) => out({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) }, 1));
