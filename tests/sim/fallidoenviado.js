// Prueba destructiva 3247, zona 2 (estados): «un fallido pasa a ✓». PRUEBA «ROJA ANTES».
// ANTES app_setup armaba al enviar un temporizador de 12 s que ponía «enviado» (pantalla y vault) SIN mirar el estado; solo lo cancelaba
// el evento nexo:ble:ackStatus. Un «fallido» puesto por otro camino (ble_messages.js: _vaultUpdateMessageStatus + NEXO_updateMessageStatus,
// p. ej. un archivo grande que no terminó) no lo cancelaba → a los 12 s ✕ pasaba a ✓, y en el vault (tras reiniciar seguía ✓).
// AHORA el temporizador (render.js armSentFallback) se cancela al pasar a fallido/entregado/leído y solo sube lo que sigue en curso.
//  F1 un texto que pasa a «fallido» por el camino de ble_messages sigue ✕ en pantalla y «failed» en el vault pasados 13 s;
//  F2 contraprueba: uno que sigue «enviando» sin acuse SÍ sube a ✓ a los 12 s (pantalla y vault): el respaldo no se rompe.
// sendMessage se sustituye por uno que acepta y no avisa nada (el caso exacto: envío aceptado, sin acuse).
// Uso: node fallidoenviado.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist');
(async () => {
  const r = { prueba: 'fallidoenviado', build: path.basename(path.dirname(dist)) };
  const browser = await PW.chromium.launch();
  try {
    const radio = new Radio();
    const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
    radio.add(nA); radio.add(nB); nA.load(); nB.load();
    const logs = [];
    const A = (await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' })).page;
    await bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' });
    await A.evaluate(() => window.bleInterface.togglePanel());
    for (let i = 0; i < 100; i++) { await sleep(150); if (await A.evaluate(() => !!document.querySelector('#ble-new-device button'))) break; await A.evaluate(() => { if (!window.bleInterface.isScanning) { const b = document.getElementById('ble-scan-btn'); if (b) b.click(); } }); }
    await A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) b.click(); }); await sleep(1800);
    await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
    await A.evaluate(() => { const row = document.querySelector('#main-contacts-list .ble-contact-row'); if (row) row.click(); }); await sleep(800);
    r.contacto = await A.evaluate(() => !!(window.NEXO && window.NEXO.app && document.getElementById('message-input')));
    await A.evaluate(() => { window.NEXO.app.sendMessage = () => Promise.resolve({ ok: true }); }); // aceptado, sin acuse
    radio.block(nA, nB); await sleep(1500); // que ningún reenvío de la cola lo entregue de verdad
    const send = (txt) => A.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, txt);
    const idOf = (txt) => A.evaluate((t) => { const m = Array.from(document.querySelectorAll('#messages-container .message.own')).reverse().find((e) => ((e.querySelector('.msg-text') || e.querySelector('.msg-content') || {}).textContent || '').indexOf(t) === 0); return m ? m.dataset.msgId : null; }, txt);
    const dom = (id) => A.evaluate((id) => { const el = document.querySelector('.msg-status[data-msg-id="' + id + '"]'); return el ? (el.className.match(/status-(\w+)/) || [])[1] : null; }, id);
    const vault = (id) => A.evaluate(async (id) => {
      const cid = window.NEXO_currentChat || (document.querySelector('#chat-screen') || {}).dataset?.cid || null;
      const all = await window.vaultLoadContacts();
      for (const c of all) { const l = await window.vaultLoadMessages(c.nexoId || c.id); const m = l.find((x) => x.msgId === id); if (m) return m.status; }
      return cid ? 'sin-mensaje' : null;
    }, id);
    await send('va a fallar'); await sleep(600);
    const idF = await idOf('va a fallar');
    await send('sigue en curso'); await sleep(600);
    const idS = await idOf('sigue en curso');
    // el camino de ble_messages.js: vault + NEXO_updateMessageStatus (sin nexo:ble:ackStatus)
    await A.evaluate(async (id) => {
      const all = await window.vaultLoadContacts(); const c = all[0];
      await window.vaultUpdateMessageStatus(c.nexoId || c.id, id, 'failed');
      window.NEXO_updateMessageStatus(id, 'failed');
    }, idF);
    r.antes = { fallido: await dom(idF), en_curso: await dom(idS) };
    await sleep(13500);
    await A.evaluate(() => window.vaultFlushAll && window.vaultFlushAll());
    await sleep(500);
    r.F1 = { pantalla: await dom(idF), vault: await vault(idF) };
    r.F2 = { pantalla: await dom(idS), vault: await vault(idS) };
    const ok = { contacto: r.contacto && !!idF && !!idS, F1: r.F1.pantalla === 'failed' && r.F1.vault === 'failed', F2: r.F2.pantalla === 'sent' && r.F2.vault === 'sent' };
    r.ok = ok;
    r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  } catch (e) { r.resultado = 'FALLO'; r.error = String(e && e.stack || e); }
  await browser.close();
  console.log('FALLIDOENVIADO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
