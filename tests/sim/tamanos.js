// F-96 (dueño 23-12 «Sí, agrégalas»; captura aprobada por coordinación): tamaños y lectura. Chromium real a 360×740 (teléfono chico), dos
// teléfonos por Bluetooth. En cada pantalla (guía, lista, chat, Perfil, Ajustes) mide lo que se ve:
//  T1  todo lo que se toca responde en 44×44 px o más (cuenta la zona tocable, no el dibujo: el botón puede verse igual)
//  T2  ninguna letra de menos de 12 px (fuera los números de un globo o una inicial, que van en una marca de tamaño fijo)
//  T3  el contador de caracteres no tapa lo que se escribe
//  T4  letra blanca de un botón sobre su color: contraste ≥ 3:1
// Capturas en TAM_SHOTS (carpeta) si se da. Uso: node tamanos.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const SHOTS = process.env.TAM_SHOTS || '';
const MIDE = () => {
  const W = innerWidth, H = innerHeight, vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && +c.opacity > 0.1 && r.bottom > 2 && r.top < H - 2 && r.right > 2 && r.left < W - 2; };
  const nom = (e) => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') || e.tagName;
  const alfrente = (e) => { const r = e.getBoundingClientRect(), x = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(H - 1, Math.max(0, r.top + r.height / 2)), q = document.elementFromPoint(x, y); return !!q && (q === e || e.contains(q)); };
  const toca = (e) => { // zona tocable real desde el centro, hasta 22 px a cada lado (lo que pise el borde de la pantalla no cuenta)
    const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, es = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return true; const q = document.elementFromPoint(x, y); return !!q && (q === e || e.contains(q)); };
    const va = (dx, dy) => { let n = 0; while (n < 30 && es(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
    return [va(-1, 0) + va(1, 0) + 1, va(0, -1) + va(0, 1) + 1]; };
  const chicos = [], letras = {}, flojos = [];
  document.querySelectorAll('button, [role="button"], a[href], input[type="checkbox"], select, .nx-tab').forEach((e) => { if (!vis(e) || !alfrente(e) || e.disabled) return; const [w, h] = toca(e); if (w < 44 || h < 44) chicos.push(nom(e) + ' ' + w + 'x' + h); });
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const rgb = (s) => (String(s).match(/[\d.]+/g) || []).map(Number);
  while ((n = tw.nextNode())) {
    const tx = n.nodeValue.trim(), e = n.parentElement; if (!tx || !e || /^(SCRIPT|STYLE)$/.test(e.tagName) || !vis(e) || !alfrente(e)) continue;
    const c = getComputedStyle(e), px = parseFloat(c.fontSize); if (px > 0 && px < 12 && !(tx.length <= 2)) letras[nom(e) + ' ' + px] = tx.slice(0, 24);
    const b = e.closest('button, [role="button"]'); if (!b || !/[\p{L}\p{N}+]/u.test(tx)) continue; // un emoji no es letra blanca
    if (e.closest('.ble-contact-avatar, #chat-contact-avatar')) continue; // la inicial del avatar: su color es de la persona
    let capa = e; while (capa !== b && getComputedStyle(capa).backgroundImage === 'none' && (rgb(getComputedStyle(capa).backgroundColor)[3] === 0)) capa = capa.parentElement;
    const cb = getComputedStyle(capa), f = rgb(c.color);
    const fondos = cb.backgroundImage && /gradient/.test(cb.backgroundImage) ? (cb.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb) : [rgb(cb.backgroundColor)];
    fondos.filter((x) => x.length < 4 || x[3] > 0.6).forEach((x) => { const a = lum(f), d = lum(x), k = (Math.max(a, d) + 0.05) / (Math.min(a, d) + 0.05); if (k < 3) flojos.push(nom(b) + ' «' + tx.slice(0, 14) + '» ' + k.toFixed(2)); });
  }
  return { chicos: Array.from(new Set(chicos)), letras: Object.keys(letras).map((k) => k + ' «' + letras[k] + '»'), flojos: Array.from(new Set(flojos)) };
};
(async () => {
  const r = { prueba: 'tamanos', pantallas: {} };
  const browser = await PW.chromium.launch(), radio = new Radio();
  const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load(); const logs = [];
  const A = (await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' })).page;
  await bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' });
  await A.setViewportSize({ width: 360, height: 740 });
  const mira = async (k) => { await A.waitForFunction(() => !Array.from(document.body.children).some((e) => /aceptó tu solicitud/.test(e.textContent) && getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().height < 200), null, { timeout: 12000 }).catch(() => {}); await A.evaluate(() => { const g = document.getElementById('nx-pista'); if (g) g.remove(); }); await sleep(500); r.pantallas[k] = await A.evaluate(MIDE); if (SHOTS) await A.screenshot({ path: path.join(SHOTS, 'tam_' + k + '.png') }); };
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); if (await A.evaluate(() => !!document.querySelector('#ble-new-device button'))) break; await A.evaluate(() => { if (!window.bleInterface.isScanning) { const b = document.getElementById('ble-scan-btn'); if (b) b.click(); } }); }
  await mira('buscar');
  await A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) b.click(); }); await sleep(1800);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  await mira('lista');
  r.con_guia = await A.evaluate(() => { const g = window.__nexbeatGuia; if (g) g.abrir(); return !!g; });
  if (r.con_guia) { await sleep(1500); await mira('guia'); await A.evaluate(() => window.__nexbeatGuia.cerrar()); await sleep(600); }
  await A.evaluate(() => { const row = document.querySelector('#main-contacts-list .ble-contact-row'); if (row) row.click(); }); await sleep(800);
  const send = (txt) => A.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, txt);
  await send('hola Beto'); await sleep(2500);
  await mira('chat');
  await A.evaluate(() => { const i = document.getElementById('message-input'); i.value = 'un texto de veintinueve letras'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await mira('escribiendo');
  r.contador = await A.evaluate(() => { const i = document.getElementById('message-input').getBoundingClientRect(), c = Array.from(document.querySelectorAll('*')).filter((e) => !e.children.length && /^\d+ (chars|letras|car)/.test(e.textContent.trim()))[0]; if (!c) return null; const q = c.getBoundingClientRect(); return { encima: q.width > 0 && q.left < i.right - 1 && q.right > i.left + 1 && q.top < i.bottom - 1 && q.bottom > i.top + 1, tx: c.textContent }; });
  await A.evaluate(() => { const i = document.getElementById('message-input'); i.value = 'palabra '.repeat(30); i.dispatchEvent(new Event('input', { bubbles: true })); }); await mira('largo');
  r.contador_largo = await A.evaluate(() => { const i = document.getElementById('message-input').getBoundingClientRect(), c = document.getElementById('char-counter'), q = c && c.getBoundingClientRect(); return !!q && q.width > 0 && q.bottom <= i.top + 1; });
  const todas = (k) => Object.entries(r.pantallas).flatMap(([p, x]) => x[k].map((y) => p + ': ' + y));
  r.T1_toques = !todas('chicos').length; r.T2_letras = !todas('letras').length; r.T3_contador = (!r.contador || !r.contador.encima) && r.contador_largo === true; r.T4_contraste = !todas('flojos').length;
  r.resultado = r.T1_toques && r.T2_letras && r.T3_contador && r.T4_contraste ? 'OK' : 'FALLO';
  console.log('TAMANOS ' + JSON.stringify(r)); await browser.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('TAMANOS ' + JSON.stringify({ prueba: 'tamanos', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
