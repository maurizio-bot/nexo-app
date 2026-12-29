// F-264 (dueño 28-12: «¿para qué salir de la app?»): la política y los términos se leen dentro de Nexbeat, sin internet, desde la portada y desde Ajustes
// → Acerca de; nada abre el navegador. «Atrás» y «Cerrar» quitan solo esa hoja; el enlace de los términos a la política pasa de una a otra; el texto es el
// mismo de la página pública. Chromium con pantalla de teléfono. Uso: node tests/sim/zona.js legal.js (NEXO_SHOT=<captura.png>)
'use strict';
const fs = require('fs'), path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness'), { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), shot = process.env.NEXO_SHOT || '';
(async () => {
  const browser = await PW.chromium.launch(), radio = new Radio(), logs = [], r = {};
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' });
  await page.evaluate(() => { window.__fuera = []; window.Capacitor.Plugins.NexoBLE.openUrl = async (o) => { window.__fuera.push(o.url); return { opened: true }; }; });
  await page.route(/^https:/, (x) => (/github\.io/.test(x.request().url()) ? x.abort() : x.fallback())); // sin la página pública
  const hoja = () => page.evaluate(() => { const e = document.getElementById('nx-legal'); if (!e) return null; const b = e.getBoundingClientRect(), x = document.getElementById('nx-legal-x').getBoundingClientRect(), a = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
    return { h: (e.querySelector('h1') || {}).textContent || '', largo: e.textContent.length, llena: b.width >= innerWidth && b.height >= innerHeight, encima: !!a && e.contains(a), ancho: e.scrollWidth <= innerWidth + 1, script: !!e.querySelector('script,img,iframe') }; });
  const abre = async (f) => { await page.evaluate(f); for (let i = 0; i < 20 && !(await hoja()); i++) await sleep(100); return hoja(); };
  // Portada
  await page.evaluate(() => { window.__nexbeatPri.portada(); }); await page.waitForSelector('#nx-portada a', { timeout: 8000 });
  const T = await abre(() => { [...document.querySelectorAll('#nx-portada a')][0].click(); });
  r.portada_terminos = !!T && /Términos/.test(T.h) && T.llena && T.encima && T.ancho && !T.script && T.largo > 3000;
  await page.evaluate(() => { [...document.querySelectorAll('#nx-legal a')].find((a) => /privacidad/.test(a.getAttribute('href'))).click(); }); await sleep(500);
  const P = await hoja(); r.de_una_a_otra = !!P && /privacidad/i.test(P.h) && P.largo > 10000 && (await page.evaluate(() => document.querySelectorAll('#nx-legal').length)) === 1;
  if (shot) await page.screenshot({ path: shot });
  r.atras_quita_la_hoja = await page.evaluate(() => window.__nexoHandleBack() === true && !document.getElementById('nx-legal') && !!document.getElementById('nx-portada'));
  await page.evaluate(() => { document.getElementById('nx-portada').remove(); });
  // Ajustes → Acerca de
  await page.evaluate(() => { document.getElementById('nexo-settings-btn').click(); }); await sleep(800);
  const A = await abre(() => { document.getElementById('nexo-about-privacy').click(); });
  const pub = fs.readFileSync(path.join(__dirname, '../../web/privacidad.html'), 'utf8'), fecha = (/Última actualización: [^<]+/.exec(pub) || [''])[0];
  r.ajustes_politica = !!A && /privacidad/i.test(A.h) && A.encima; r.mismo_texto = !!fecha && await page.evaluate((f) => document.getElementById('nx-legal').textContent.includes(f), fecha);
  await page.evaluate(() => { document.getElementById('nx-legal-x').click(); }); r.cerrar = !(await hoja()) && await page.evaluate(() => !!document.getElementById('nexo-settings-sheet'));
  r.sin_salir = (await page.evaluate(() => window.__fuera.length)) === 0;
  r.errores = logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3); const ok = !r.errores.length && Object.keys(r).every((k) => k === 'errores' || r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO'; console.log('LEGAL ' + JSON.stringify(r)); await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('LEGAL ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
