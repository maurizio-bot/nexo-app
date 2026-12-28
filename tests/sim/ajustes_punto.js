// Dueño 07-12: «cuando hay algo nuevo sale el puntito rojo en la ruedita de Ajustes, pero al entrar ya no hay ninguno y no sé dónde
// tocar». El MISMO puntito va también en la FILA de Ajustes que lleva a lo nuevo y en su tarjeta, y los tres van a la par:
//   (U) versión nueva → ruedita + fila «Seguridad y privacidad» + tarjeta «Actualizaciones»; al actualizar (ya no hay versión más nueva) se quitan;
//   (D) diagnóstico sin leer → ruedita + fila «Diagnóstico y ayuda» + tarjeta «Diagnóstico automático»; al copiarlos (vistos) se quitan.
// Chromium con pantalla de teléfono; captura de Ajustes con los puntitos (argv[3] o NEXO_SHOT).
// Uso: node ajustes_punto.js <dir_build> [captura.png]
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const shot = process.argv[3] || process.env.NEXO_SHOT || '';
const URL_NEW = 'https://github.com/maurizio-bot/nexo-app/releases/download/nightly-2005/nexo-nightly-2005-abc1234.apk';

(async () => {
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const logs = [], r = { prueba: 'ajustes_punto', fallos: [] };
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' });
  // Un diagnóstico recibido sin leer (como los que le llegan al desarrollador) y se reabre la app para que lo cargue
  await page.evaluate(() => { localStorage.setItem('nexo_diag_in', JSON.stringify([{ from: 'Marcos', at: Date.now() - 60000, sentAt: Date.now() - 70000, sym: 'zombi', info: '', build: '2000', text: 'diagnóstico de prueba', seen: false }])); localStorage.removeItem('nexbeat_primera_vez'); });
  await page.reload();
  await page.waitForFunction(() => window.NEXO && window.NEXO.initialized, null, { timeout: 60000 });
  await sleep(800);
  const dots = () => page.evaluate(() => {
    const s = document.getElementById('nexo-settings-sheet');
    const row = (k) => !!(s && s.querySelector('.nx-set-row[data-sec="' + k + '"] .nx-news-dot'));
    const head = (sel) => { const el = s && s.querySelector(sel); const c = el && el.closest('.nx-card'); return !!(c && c.querySelector('.nx-h .nx-news-dot')); };
    return { rueda: !!document.getElementById('nexo-settings-badge'), filaApp: row('sec'), filaDiag: row('diag'), tarjUpd: head('#nexo-updater-now'), tarjDiag: head('#nexo-autodiag-on'), filasConPunto: s ? s.querySelectorAll('.nx-set-row .nx-news-dot').length : -1 };
  });
  // Versión nueva: el nativo responde 2005 y esta es la 2000 (como hace la consulta real)
  await page.evaluate((url) => {
    window.NEXO_BUILD = '2000';
    localStorage.setItem('nexo_autodiag', '1'); // S6 P-31: build numérica = espera elección; el probador ya dijo «sí»
    window.__updNext = { build: 2005, tag: 'nightly-2005', url: url, size: 25000000 };
    window.Capacitor.Plugins.NexoBLE.updateCheck = async () => window.__updNext;
    window.Capacitor.Plugins.NexoBLE.updateInstall = async () => ({ ready: false, downloading: false });
  }, URL_NEW);
  const st = await page.evaluate(() => window.__nexoUpdater.check(true));
  await sleep(300);
  r.consulta_newer = !!(st && st.state === 'newer');
  const d0 = await dots();
  r.rueda_con_todo = d0.rueda;
  // Se entra por la ruedita (como el usuario)
  await page.evaluate(() => document.getElementById('nexo-settings-btn').click()); await sleep(800);
  const d1 = await dots();
  r.U_fila_aplicacion = d1.filaApp; r.D_fila_diagnostico = d1.filaDiag;
  r.solo_esas_filas = d1.filasConPunto === 2;
  // F-249 (dueño 28-12): no hay sección «Aplicación»; actualizaciones en Seguridad y privacidad, idioma y fondos en Apariencia
  r.F249_sitios = await page.evaluate(() => {
    const s = document.getElementById('nexo-settings-sheet'), en = (sel) => { const e = s.querySelector(sel), p = e && e.closest('.nx-set-pane'); return p && p.getAttribute('data-sec'); };
    return !s.querySelector('[data-sec="app"]') && en('#nexo-updater-now') === 'sec' && en('#nexo-lang-select') === 'look' && en('#nexo-wp-list') === 'look' && en('#nexo-wp-chat') === 'look';
  });
  if (shot) { fs.mkdirSync(path.dirname(path.resolve(shot)), { recursive: true }); await page.screenshot({ path: shot }); r.captura = shot; }
  // Dentro de «Diagnóstico y ayuda»: la tarjeta lleva el puntito; «Copiar los nuevos» los marca vistos y se quitan los de diagnóstico
  await page.evaluate(() => document.querySelector('.nx-set-row[data-sec="diag"]').click()); await sleep(400);
  r.D_tarjeta = (await dots()).tarjDiag;
  await page.evaluate(() => { const b = document.getElementById('nexo-autodiag-copy-new'); if (b) b.click(); }); await sleep(500);
  const d2 = await dots();
  r.D_se_quita_tarjeta = !d2.tarjDiag; r.D_se_quita_fila = !d2.filaDiag;
  r.rueda_sigue_por_version = d2.rueda && d2.filaApp;
  // Dentro de «Seguridad y privacidad»: la tarjeta «Actualizaciones» lleva el puntito; al instalar la 2005 ya no hay versión nueva y se quitan
  await page.evaluate(() => document.getElementById('nexo-settings-back').click()); await sleep(250);
  await page.evaluate(() => document.querySelector('.nx-set-row[data-sec="sec"]').click()); await sleep(400);
  r.U_tarjeta = (await dots()).tarjUpd;
  await page.evaluate(() => { window.NEXO_BUILD = '2005'; });
  const st2 = await page.evaluate(() => window.__nexoUpdater.check(true)); await sleep(300);
  r.consulta_current = !!(st2 && st2.state === 'current');
  const d3 = await dots();
  r.U_se_quita_tarjeta = !d3.tarjUpd; r.U_se_quita_fila = !d3.filaApp; r.rueda_se_quita = !d3.rueda;
  await page.evaluate(() => document.getElementById('nexo-settings-back').click()); await sleep(250);
  r.ninguna_fila = (await dots()).filasConPunto === 0;
  // Y al revés: con Ajustes abierto, una versión nueva que llega pone el puntito en la fila al momento (coherente con la ruedita)
  await page.evaluate(() => { window.NEXO_BUILD = '2000'; });
  await page.evaluate(() => window.__nexoUpdater.check(true)); await sleep(300);
  const d4 = await dots();
  r.en_vivo_fila_y_rueda = d4.filaApp && d4.rueda;
  r.errores = logs.filter((l) => /Uncaught|TypeError|ReferenceError/.test(l)).slice(0, 5);
  await browser.close();
  const keys = ['consulta_newer', 'rueda_con_todo', 'U_fila_aplicacion', 'D_fila_diagnostico', 'solo_esas_filas', 'F249_sitios', 'D_tarjeta', 'D_se_quita_tarjeta', 'D_se_quita_fila', 'rueda_sigue_por_version', 'U_tarjeta', 'consulta_current', 'U_se_quita_tarjeta', 'U_se_quita_fila', 'rueda_se_quita', 'ninguna_fila', 'en_vivo_fila_y_rueda'];
  keys.forEach((k) => { if (r[k] !== true) r.fallos.push(k); });
  r.resultado = r.fallos.length === 0 && r.errores.length === 0 ? 'OK' : 'FALLO';
  console.log('AJUSTES_PUNTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_ajustes_punto.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('AJUSTES_PUNTO ' + JSON.stringify({ prueba: 'ajustes_punto', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
