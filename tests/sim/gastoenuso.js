// F-191: ¿cuánto trabaja la app EN USO? Un teléfono con 30 contactos y chats de 600 mensajes con fotos (el almacén se siembra en el formato real), y
// otro que le escribe por Bluetooth. En cada cosa: CPU por hilo (/proc), funciones que más gastan (perfil de CDP), cuadros, y lo que cruza al nativo
// (veces y bytes). Es una medida, y exige que no se
// relean del disco los historiales de quien no interviene (F-191: cada ✓✓, y cada 20 s sin camino, los releía TODOS). Uso: node zona.js gastoenuso.js
'use strict';
const fs = require('fs'), path = require('path'), nodeCrypto = require('crypto');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { hilos } = require('./cpu_hilos');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist'), C = 30, N = 600;
const SALIDA = path.join(__dirname, 'last_logs_gastoenuso.txt'); fs.writeFileSync(SALIDA + '.tmp', '');
const dice = (x) => { console.log(x); fs.appendFileSync(SALIDA + '.tmp', x + '\n'); };
(async () => {
  const srvA = await PW.chromium.launchServer(), bA = await PW.chromium.connect(srvA.wsEndpoint()), bB = await PW.chromium.launch(), pid = srvA.process().pid;
  const g = await bA.newPage(); const jpeg = await g.evaluate(() => { const c = document.createElement('canvas'); c.width = 1280; c.height = 960; const x = c.getContext('2d'); for (let i = 0; i < 3000; i++) { x.fillStyle = `hsl(${i % 360},60%,${30 + (i % 40)}%)`; x.fillRect((i * 97) % 1280, (i * 53) % 960, 30, 30); } return c.toDataURL('image/jpeg', 0.7).split(',')[1]; }); await g.close();
  const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), ME = 'nxaaaa0001'; radio.add(nA); radio.add(nB);
  nA.files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: ME.toUpperCase(), createdAt: Date.now() - 864e5 * 30 }));
  const cs = [];
  for (let i = 0; i < C; i++) {
    const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); const id = 'nx' + ('cont' + String(1000 + i));
    const ms = Array.from({ length: N }, (_, k) => { const own = k % 2 === 0, mid = 'm' + i + '_' + k, foto = k % 8 === 5, t = 'Mensaje de ejemplo ' + k + (k % 3 ? '' : ', nos vemos en la entrada del escenario principal cuando llegues');
      return { msgId: mid, messageId: mid, text: foto ? '[adjunto]' : t, content: foto ? '[adjunto]' : t, senderNexoId: own ? ME : id, senderName: '', timestamp: Date.now() - (N - k) * 40000 - 36e5, seq: k + 1, status: own ? 'read' : 'delivered', _own: own, type: 'text', attachmentType: foto ? 'image' : null, attachmentPayload: null, attachmentRef: foto ? 'nexo_att_' + mid + '.b64' : null, attachmentMeta: foto ? { format: 'jpeg', mime: 'image/jpeg', w: 1280, h: 960, size: 180000 } : null }; });
    nA.files.set('nexo_vault_msgs_v2_' + id + '.json', JSON.stringify({ messages: ms, savedAt: Date.now() })); nA.files.set('nexo_vault_msgs_v2_' + id + '.tail.json', JSON.stringify({ messages: ms.slice(-80), savedAt: Date.now(), tail: true }));
    ms.slice(-80).forEach((m) => { if (m.attachmentRef) nA.files.set(m.attachmentRef, jpeg); });
    cs.push({ nexoId: id, deviceUUID: id, name: 'Persona ' + i, displayName: 'Persona ' + i, publicKey: e.getPublicKey().toString('base64'), addedAt: Date.now() - 864e5, lastSeen: Date.now() - 36e5, online: false, unreadCount: 0, lastMessage: 'Mensaje', lastMessageAt: ms[N - 1].timestamp, deviceId: 'C0:00:00:00:00:' + (16 + i).toString(16).toUpperCase() });
  }
  nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: cs, savedAt: Date.now() })); nA.load(); nB.load();
  const leidos = {}, escritos = {}, cu = {}, pl = nA.plugin.bind(nA); nA.plugin = () => new Proxy(pl(), { get: (t, k) => typeof t[k] === 'function' && k !== 'addListener' ? (...a) => { const q = cu[k] = cu[k] || [0, 0]; q[0]++; if (k === 'loadFromFile' && a[0]) leidos[a[0].filename] = (leidos[a[0].filename] || 0) + 1; if (k === 'saveToFile' && a[0]) { const w = String(a[0].filename).replace(/nexo_vault_msgs_v2_/, '').replace(/nx[0-9a-f]{8,}/, 'BETO'), e = escritos[w] = escritos[w] || [0, 0]; e[0]++; e[1] += String(a[0].content || '').length; } q[1] += a[0] ? JSON.stringify(a[0]).length : 0; return t[k](...a); } : t[k] });
  const [PA, PB] = await Promise.all([bootPhone(bA, 'A', nA, dist, { phone: true, quiet: true, seedName: 'Ana', lang: 'es' }), bootPhone(bB, 'B', nB, dist, { phone: true, quiet: true, seedName: 'Beto', lang: 'es' })]), A = PA.page, B = PB.page, cdp = PA.cdp, r = {};
  const hasta = async (p, fn, a) => { for (let i = 0; i < 200; i++) { if (await p.evaluate(fn, a)) return true; await sleep(100); } return false; };
  r.filas = await hasta(A, (n) => document.querySelectorAll('#main-contacts-list .ble-contact-row').length >= n, 12);
  await B.evaluate(() => window.bleInterface.togglePanel()); await hasta(B, () => !!document.querySelector('#ble-new-device button')); await click(B, '#ble-new-device button');
  await hasta(B, () => !!document.querySelector('#main-contacts-list .ble-contact-row')); await hasta(A, () => /Beto/.test((document.getElementById('main-contacts-list') || {}).textContent || ''));
  await B.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); }); await click(B, '#main-contacts-list .ble-contact-row'); await sleep(6000);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  // GASTO_TRAZA=1: sin perfil, cuenta lo que el navegador hace (cuadros, estilos, colocación, tareas) y cuánto tarda cada cosa
  const traza = async (n, hace) => {
    const ev = []; const on = (x) => ev.push(...x.value); cdp.on('Tracing.dataCollected', on);
    const h00 = hilos(pid), t00 = Date.now(); await hace(); const s0 = (Date.now() - t00) / 1000, h01 = hilos(pid);
    const crudo = Object.keys(h01).map((k) => [k, +((h01[k] - (h00[k] || 0)) / s0 * 100).toFixed(1)]).filter((x) => x[1] >= 0.4).sort((x, y) => y[1] - x[1]);
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline,disabled-by-default-devtools.timeline' }); const t0 = Date.now(); await hace(); const s = (Date.now() - t0) / 1000;
    await new Promise((ok) => { cdp.once('Tracing.tracingComplete', ok); cdp.send('Tracing.end'); }); cdp.off('Tracing.dataCollected', on);
    const c = {}; ev.forEach((x) => { if (x.ph !== 'X' && x.ph !== 'I') return; let k = x.name; const d = x.args && x.args.data || {}; if (k === 'TimerFire' || k === 'FunctionCall') k += ' ' + (d.functionName || '') + ':' + (d.lineNumber || ''); const q = c[k] = c[k] || [0, 0]; q[0]++; q[1] += (x.dur || 0) / 1000; });
    const anim = await A.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.animationName || a.transitionProperty || '?') + '@' + ((a.effect && a.effect.target && (a.effect.target.id || a.effect.target.className)) || '')).slice(0, 6));
    dice('TRAZA ' + n + ' ' + JSON.stringify({ cpu: +crudo.reduce((a, x) => a + x[1], 0).toFixed(1), hilos: Object.fromEntries(crudo.slice(0, 7)), s: +s.toFixed(1), anim, ev: Object.fromEntries(Object.entries(c).sort((x, y) => y[1][1] - x[1][1]).slice(0, 26).map((x) => [x[0], x[1][0] + '/' + x[1][1].toFixed(1)])) }));
  };
  const mide = async (n, hace) => {
    if (process.env.GASTO_TRAZA) return traza(n, hace);
    const e0 = JSON.parse(JSON.stringify(escritos)), l0 = Object.assign({}, leidos), c0 = JSON.parse(JSON.stringify(cu)), f0 = await A.evaluate(() => { window.__cq = 0; return document.getElementsByTagName('*').length; });
    await cdp.send('Profiler.start'); const h0 = hilos(pid), t0 = Date.now(); await hace(); const s = (Date.now() - t0) / 1000, h1 = hilos(pid), { profile: p } = await cdp.send('Profiler.stop');
    const h = Object.keys(h1).map((k) => [k, +((h1[k] - (h0[k] || 0)) / s * 100).toFixed(1)]).filter((x) => x[1] >= 1).sort((x, y) => y[1] - x[1]);
    const de = {}, id = {}; p.nodes.forEach((x) => { id[x.id] = x; }); p.samples.forEach((x, i) => { de[x] = (de[x] || 0) + p.timeDeltas[i]; });
    const fn = {}; for (const k in de) { const c = id[k].callFrame, z = (c.functionName || '?') + ':' + (c.lineNumber + 1); fn[z] = (fn[z] || 0) + de[k] / 1000; } ['(idle)', '(program)'].forEach((k) => Object.keys(fn).forEach((z) => { if (z.startsWith(k)) delete fn[z]; }));
    dice('USO ' + n + ' ' + JSON.stringify({ cpu: +h.reduce((a, x) => a + x[1], 0).toFixed(1), s: +s.toFixed(1), hilos: Object.fromEntries(h.slice(0, 7)), nodos: f0, js_ms: Object.fromEntries(Object.entries(fn).sort((x, y) => y[1] - x[1]).slice(0, 14).map((x) => [x[0], Math.round(x[1])])), leidos: Object.entries(leidos).map((x) => [x[0].replace(/nexo_vault_msgs_v2_/, ''), x[1] - (l0[x[0]] || 0)]).filter((x) => x[1]).sort((x, y) => y[1] - x[1]).slice(0, 6), escritos: Object.fromEntries(Object.keys(escritos).map((k) => [k, [escritos[k][0] - (e0[k] || [0])[0], escritos[k][1] - (e0[k] || [0, 0])[1]].join('×')]).filter((x) => !/^0×/.test(x[1]))), nativo: Object.fromEntries(Object.keys(cu).map((k) => [k, [cu[k][0] - (c0[k] || [0])[0], cu[k][1] - (c0[k] || [0, 0])[1]].join('×')]).filter((x) => !/^0×/.test(x[1]))) }));
  };
  // veces que se ha leído del disco el historial de cada contacto que NO interviene (Persona N, salvo la 3, que se abre)
  const ajenos = () => cs.filter((c, i) => i !== 3).map((c) => leidos['nexo_vault_msgs_v2_' + c.nexoId + '.json'] || 0), tope = (a, b) => Math.max(...a.map((x, i) => x - (b ? b[i] : 0)));
  const desliza = (y, veces) => cdp.send('Input.synthesizeScrollGesture', { x: 190, y: 420, yDistance: y, speed: 1200, repeatCount: veces, repeatDelayMs: 50, gestureSourceType: 'touch' });
  const escribe = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t);
  const rafaga = async (pre) => { for (let i = 0; i < 20; i++) { await escribe(B, pre + i); await sleep(150); } await sleep(1500); };
  await mide('lista_quieta', () => sleep(4000));
  await mide('lista_deslizar', async () => { await desliza(-500, 2); await desliza(500, 2); });
  await mide('lista_rafaga', () => rafaga('A la lista '));
  await mide('abrir_chat_fotos', async () => { await A.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => /Persona 3/.test(x.textContent)).click()); await sleep(2500); });
  await mide('chat_fotos_quieto', () => sleep(3000));
  await mide('chat_fotos_deslizar', async () => { await desliza(600, 3); await desliza(-600, 3); });
  await mide('escribir', async () => { for (let i = 0; i < 30; i++) { await A.evaluate((c) => { const x = document.getElementById('message-input'); x.focus(); x.value += c; x.dispatchEvent(new Event('input', { bubbles: true })); }, 'nos vemos luego en la entrada '[i % 29]); await sleep(120); } });
  await A.evaluate(() => { document.getElementById('message-input').value = ''; const b = document.querySelector('#chat-back-btn'); if (b) b.click(); }); await sleep(800);
  await A.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => /Beto/.test(x.textContent)).click()); await sleep(1500);
  await mide('chat_rafaga', () => rafaga('Al chat '));
  const a0 = ajenos();
  await mide('mandar_10', async () => { for (let i = 0; i < 10; i++) { await escribe(A, 'De Ana ' + i); await sleep(300); } await sleep(1000); });
  r.al_mandar = tope(ajenos(), a0); r.en_total = tope(ajenos());   // mandar 10 no lee los chats de los demás; en toda la prueba, cada uno como mucho 3 veces
  r.llegaron = await A.evaluate(() => /Al chat 19/.test(document.getElementById('messages-container').textContent));
  dice('GASTOENUSO ' + JSON.stringify(r)); fs.renameSync(SALIDA + '.tmp', SALIDA); await bA.close(); await srvA.close(); await bB.close(); process.exit(0);
})().catch((e) => { dice('GASTOENUSO ERROR ' + String(e && e.stack || e).slice(0, 600)); fs.renameSync(SALIDA + '.tmp', SALIDA); process.exit(1); });
