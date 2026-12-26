// F-191: ¿qué trabaja sin parar con la app ABIERTA y quieta? Chromium real, dos teléfonos conectados por Bluetooth, dos relés del simulador y chats con
// mensajes. En cada pantalla, SEG segundos sin tocar nada: CPU por hilo (/proc), cuadros por segundo, animaciones vivas, qué función
// y qué temporizador corre, y llamadas al plugin. Uso: node gastoabierta.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist'), SEG = 8;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };
const HZ = 100, SALIDA = path.join(__dirname, 'last_logs_gastoabierta.txt'); fs.writeFileSync(SALIDA, '');
const log0 = console.log; console.log = (...a) => { log0(...a); fs.appendFileSync(SALIDA, a.join(' ') + '\n'); };
// CPU por hilo de un navegador entero (todos sus procesos), en segundos
function hilos(pid) {
  const hijos = {}, m = {};
  for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) { try { const s = fs.readFileSync('/proc/' + d + '/stat', 'utf8'); const p = s.slice(s.lastIndexOf(')') + 2).split(' ')[1]; (hijos[p] = hijos[p] || []).push(d); } catch (e) {} }
  const anda = (p) => { let cmd = ''; try { cmd = fs.readFileSync('/proc/' + p + '/cmdline', 'utf8'); } catch (e) {} const tipo = (/--type=([\w-]+)/.exec(cmd) || [0, 'navegador'])[1];
    try { for (const t of fs.readdirSync('/proc/' + p + '/task')) { const s = fs.readFileSync('/proc/' + p + '/task/' + t + '/stat', 'utf8'), n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')).replace(/\d+$/, ''), c = s.slice(s.lastIndexOf(')') + 2).split(' '); const k = tipo + '/' + n; m[k] = (m[k] || 0) + (Number(c[11]) + Number(c[12])) / HZ; } } catch (e) {}
    (hijos[p] || []).forEach(anda); };
  anda(String(pid)); return m;
}
(async () => {
  // Datos con los relés (los dos teléfonos), por tipo de mensaje: [veces, bytes]
  const datos = {}, suma = (d, m) => { const x = String(m); let k = d + ' '; try { const j = JSON.parse(x); k += j[0]; const e = j.find((y) => y && typeof y === 'object' && 'kind' in y); if (e) k += ' ' + e.kind; } catch (e) { k += '?'; } const q = datos[k] = datos[k] || [0, 0]; q[0]++; q[1] += x.length; };
  const relays = [new NostrRelay(), new NostrRelay()], urls = []; for (const r of relays) { const p = await r.start(); urls.push(p);
    r.wss.on('connection', (ws) => { ws.on('message', (m) => suma('sale', m)); const se = ws.send.bind(ws); ws.send = (m, ...a) => { suma('entra', m); return se(m, ...a); }; }); }
  const srvA = await PW.chromium.launchServer(), bA = await PW.chromium.connect(srvA.wsEndpoint()), bB = await PW.chromium.launch(), pid = srvA.process().pid;
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const cuenta = {}, pl = nA.plugin.bind(nA); nA.plugin = () => { const p = pl(); return new Proxy(p, { get: (t, k) => typeof t[k] === 'function' && k !== 'addListener' ? (...a) => { cuenta[k] = (cuenta[k] || 0) + 1; return t[k](...a); } : t[k] }); };
  const conReles = (b) => { const np = b.newPage.bind(b); b.newPage = async (o) => { const p = await np(o); await p.addInitScript((u) => { window.NEXO_NET_RELAYS = u; }, urls); return p; }; return b; };
  const [PA, PB] = await Promise.all([bootPhone(conReles(bA), 'A', nA, dist, { phone: true, quiet: true, seedName: 'Ana', lang: 'es' }), bootPhone(conReles(bB), 'B', nB, dist, { phone: true, quiet: true, seedName: 'Beto', lang: 'es' })]), A = PA.page, B = PB.page, r = { urls: urls.length };
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); if (await A.evaluate(() => !!document.querySelector('#ble-new-device button'))) break; }
  await click(A, '#ble-new-device button'); await sleep(1500);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const send = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').dispatchEvent(new MouseEvent('click', { bubbles: true })); }, t);
  await click(A, '#main-contacts-list .ble-contact-row'); await click(B, '#main-contacts-list .ble-contact-row'); await sleep(500);
  for (let i = 0; i < 8; i++) { await send(i % 2 ? A : B, 'Mensaje de ejemplo ' + i); await sleep(150); }
  await sleep(4000);
  const cdp = PA.cdp;
  const mide = async (n) => {
    const ev = []; const on = (x) => ev.push(...x.value); cdp.on('Tracing.dataCollected', on);
    const d0 = JSON.parse(JSON.stringify(datos)), c0 = Object.assign({}, cuenta), h0 = hilos(pid), t0 = Date.now();
    await sleep(SEG * 1000);
    const h1 = hilos(pid), s = (Date.now() - t0) / 1000, c1 = Object.assign({}, cuenta), dd = Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, [v[0] - (d0[k] || [0])[0], v[1] - (d0[k] || [0, 0])[1]]]).filter((x) => x[1][0]));
    // aparte, para que el rastreo no cuente como gasto: 3 s de rastro
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,viz', transferMode: 'ReportEvents' }); await sleep(3000);
    const fin = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)); await cdp.send('Tracing.end'); await fin; cdp.off('Tracing.dataCollected', on);
    const h = Object.keys(h1).map((k) => [k, +((h1[k] - (h0[k] || 0)) / s * 100).toFixed(1)]).filter((x) => x[1] >= 0.5).sort((x, y) => y[1] - x[1]);
    const cu = {}, fn = {}; ev.forEach((e) => { if (/^(DrawFrame|Paint|RasterTask|UpdateLayoutTree|Layout|FireAnimationFrame|TimerFire|EventDispatch|PrePaint|Commit)$/.test(e.name)) { const q = cu[e.name] = cu[e.name] || [0, 0]; q[0]++; q[1] += (e.dur || 0) / 1000; }
      if (e.name === 'FunctionCall') { const d = (e.args && e.args.data) || {}, k = (d.functionName || '?') + ' ' + String(d.url || '').split('/').pop() + ':' + d.lineNumber + ':' + d.columnNumber, q = fn[k] = fn[k] || [0, 0]; q[0]++; q[1] += (e.dur || 0) / 1000; } });
    const anim = await A.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').map((x) => { const e = x.effect && x.effect.target; return (x.animationName || x.transitionProperty || 'js') + '@' + (e ? (e.id || (e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className) || e.tagName) : '?') + (e && e.getClientRects().length ? '' : ' (sin caja)') + (x.effect && x.effect.pseudoElement ? x.effect.pseudoElement : ''); }));
    const am = {}; anim.forEach((x) => { am[x] = (am[x] || 0) + 1; });
    const red = (o) => Object.fromEntries(Object.entries(o).sort((x, y) => y[1][1] - x[1][1]).slice(0, 14).map(([k, v]) => [k, v[0] + '×' + v[1].toFixed(1) + 'ms']));
    r[n] = { cpu_total: +h.reduce((a, x) => a + x[1], 0).toFixed(1), hilos: Object.fromEntries(h.slice(0, 8)), en3s: red(cu), funciones: red(fn), anim: am, reles: dd, plugin: Object.fromEntries(Object.keys(c1).map((k) => [k, c1[k] - (c0[k] || 0)]).filter((x) => x[1]).sort((x, y) => y[1] - x[1]).slice(0, 10)) };
    console.log('GASTO ' + n + ' ' + JSON.stringify(r[n]));
  };
  r.enlace = await A.evaluate(() => document.querySelectorAll('#messages-container .message').length);
  await mide('chat_abierto');
  await A.evaluate(() => { const b = document.querySelector('#chat-back-btn,.chat-back,#back-btn'); if (b) b.click(); else history.back(); }); await sleep(1500);
  r.en_lista = await A.evaluate(() => !document.body.classList.contains('chat-view-active'));
  await mide('lista');
  await A.screenshot({ path: '/tmp/gasto_lista.png' });
  nB.setAppActive && nB.setAppActive(false); radio.remove && radio.remove(nB); await bB.close(); await sleep(6000);
  await mide('lista_contacto_lejos');
  await click(A, '#main-contacts-list .ble-contact-row'); await sleep(800);
  await mide('chat_contacto_lejos');
  await send(A, 'Este no le llega'); await sleep(5000);
  await mide('chat_con_uno_sin_entregar');
  // Sin relés ni contacto: lo mandado se queda esperando (el círculo que gira)
  for (const x of relays) await x.stop(); await sleep(500); await send(A, 'Este se queda esperando'); await sleep(1500);
  await mide('chat_con_uno_esperando');
  r.sin_entregar = await A.evaluate(() => { const m = Array.from(document.querySelectorAll('#messages-container .message.own')).pop(); return m ? m.className + ' | ' + Array.from(m.querySelectorAll('.msg-status,.nx-envio')).map((e) => e.getAttribute('class')).join(' ; ') : ''; });
  console.log('DATOS desde el arranque ' + JSON.stringify(datos));
  console.log('GASTOABIERTA ' + JSON.stringify({ enlace: r.enlace, en_lista: r.en_lista, sin_entregar: r.sin_entregar }));
  await bA.close(); await srvA.close(); process.exit(0);
})().catch((e) => { console.log('GASTOABIERTA ERROR ' + String(e && e.stack || e).slice(0, 600)); process.exit(1); });
