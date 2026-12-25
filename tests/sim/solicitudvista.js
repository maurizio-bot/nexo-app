// F-176 (dueño 25-12): «aceptó tu solicitud» y «te escribió» duran 3 días desde que la persona las VIO; sin verlas no se quitan (ni a los 30).
// Chromium de verdad, porque «verla» es que la fila esté en la pantalla y sin nada encima.
//   1. Llegan con un chat abierto encima de la lista: no cuentan como vistas y 40 días después siguen ahí.
//   2. Se cierra el chat: ya se ven, y queda apuntado cuándo. Redibujar la lista no mueve esa hora.
//   3. A los 2 días y 23 h de verlas siguen; a los 3 días y 1 h ya no están, ni guardadas en la lista ni dibujadas.
//   4. Una solicitud normal sigue con lo suyo: 3 días desde que se mandó, se vea o no.
// Uso: node solicitudvista.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist');
const o = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };
const r = { prueba: 'solicitudvista' }, logs = [];
const fin = (e) => { const ok = !e && Object.keys(r).every((k) => r[k] !== false); if (e) r.error = String(e.stack || e).slice(0, 400); r.resultado = ok ? 'OK' : 'FALLO'; console.log('SOLICITUDVISTA ' + JSON.stringify(r)); process.exit(ok ? 0 : 1); };
(async () => {
  const browser = await PW.chromium.launch(), radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', o); radio.add(n); n.load();
  const { page } = await bootPhone(browser, 'A', n, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' });
  const ev = (f, x) => page.evaluate(f, x), hasta = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await sleep(100); } return false; };
  await ev(() => {
    const real = Date.now.bind(Date); window.__mas = 0; Date.now = () => real() + window.__mas;
    window.H = 3600000; window.bi = window.bleInterface; window.ids = () => bi.pendingRequests().map((x) => x.id).sort().join();
    window.v = (id) => (JSON.parse(localStorage.getItem('nexo_req_in')).find((x) => x.id === id) || {}).v || 0;
    window.fila = (id) => Array.from(document.querySelectorAll('#ble-req-banner .ble-req-row')).some((e) => e.textContent.includes(id.toUpperCase()));
    window.pinta = () => bi.renderContactsList();
    window.pk = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(65))));
    ['#nexo-bat-overlay', '#nexo-welcome-overlay', '#nx-navidad', '#nexo-permisos'].forEach((s) => document.querySelectorAll(s).forEach((e) => e.remove()));
    bi.addSharedContacts([{ nexoId: 'nx0amigo01', name: 'Beto', publicKey: pk() }], null);
  });
  // 1. Con un chat encima
  await ev(() => bi.openChat('nx0amigo01')); await sleep(900);
  await ev(() => {
    bi._reqSave('nexo_req_in', [{ id: 'nx0acepto1', pk: pk(), name: 'Carla', at: Date.now(), acc: true }, { id: 'nx0normal1', pk: pk(), name: 'Dani', at: Date.now() }]);
    bi._msgRequest('nx0escrib1', 'Eva', pk(), () => {}, 'm1', ''); pinta();
  });
  r.llegan = await hasta(() => ids() === 'nx0acepto1,nx0escrib1,nx0normal1', 3000);
  await sleep(4000);
  r.tapadas_no_cuentan = await ev(() => !v('nx0acepto1') && !v('nx0escrib1'));
  await ev(() => { window.__mas = 40 * 24 * H; });
  r.sin_ver_siguen_40_dias = await ev(() => ids() === 'nx0acepto1,nx0escrib1');
  // 2. Se cierra el chat: a la vista
  await ev(() => { window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })); pinta(); });
  r.dibujadas = await hasta(() => fila('nx0acepto1') && fila('nx0escrib1'), 5000);
  r.vistas = await hasta(() => v('nx0acepto1') > 0 && v('nx0escrib1') > 0, 8000);
  const v0 = await ev(() => [v('nx0acepto1'), v('nx0escrib1')].join());
  await ev(() => { window.__mas += 71 * H; pinta(); }); await sleep(3500);
  r.la_hora_no_se_mueve = v0 === await ev(() => [v('nx0acepto1'), v('nx0escrib1')].join());
  // 3. El plazo
  r.a_71_h_siguen = await ev(() => ids() === 'nx0acepto1,nx0escrib1' && fila('nx0acepto1') && fila('nx0escrib1'));
  await ev(() => { window.__mas += 2 * H; pinta(); });
  r.a_73_h_fuera = await hasta(() => ids() === '' && !fila('nx0acepto1') && !fila('nx0escrib1'), 3000);
  r.sin_errores = !logs.some((l) => /PAGEERROR/.test(l));
  fin();
})().catch(fin);
