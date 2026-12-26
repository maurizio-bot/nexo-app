// F-191 (datos «resto»): ¿qué bytes van y vienen por los relés que no son un mensaje? Dos teléfonos sin Bluetooth entre ellos, cuatro relés de prueba y
// 12 contactos más. Se cuenta lo de A por tipo de trama y por repetido (un evento que A ya había recibido), en cada tramo:
// quieto, ocultar y volver, cortes de relé, mensajes. Uso: node zona.js gastodatos.js
'use strict';
const fs = require('fs'), path = require('path'), nodeCrypto = require('crypto');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist'), SALIDA = path.join(__dirname, 'last_logs_gastodatos.txt'); fs.writeFileSync(SALIDA, '');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
const dice = (x) => { console.log(x); fs.appendFileSync(SALIDA, x + '\n'); };
(async () => {
  let datos = {}, tramas = []; const vistos = new Set(), urlsA = [], urlsB = [], socks = new Set(), relays = [0, 1, 2, 3].map(() => new NostrRelay());
  const nota = (d, m) => { const x = String(m); let k = d + ' ?'; try { const j = JSON.parse(x), e = j.find((y) => y && typeof y === 'object' && 'kind' in y); k = d + ' ' + j[0] + (e ? ' ' + e.kind : ''); if (d === 'entra' && j[0] === 'EVENT') { if (vistos.has(e.id)) k += ' repetido'; vistos.add(e.id); } } catch (e) {} const q = datos[k] = datos[k] || [0, 0]; q[0]++; q[1] += x.length; tramas.push(k + ' ' + x.slice(0, 160)); };
  for (const r of relays) { const p = await r.start(); urlsA.push(String(p).replace(/\/?$/, '/a')); urlsB.push(String(p).replace(/\/?$/, '/b'));
    r.wss.on('connection', (ws, req) => { if (!/\/a$/.test(req.url)) return; const q = datos['conexiones'] = datos['conexiones'] || [0, 0]; q[0]++; socks.add(ws); ws.on('close', () => socks.delete(ws)); ws.on('message', (m) => nota('sale', m)); const se = ws.send.bind(ws); ws.send = (m, ...a) => { nota('entra', m); return se(m, ...a); }; }); }
  const [bA, bB] = await Promise.all([PW.chromium.launch(), PW.chromium.launch()]), radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB);
  const cs = Array.from({ length: 12 }, (_, i) => { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); const id = 'nxcont' + (1000 + i); return { nexoId: id, deviceUUID: id, name: 'Persona ' + i, displayName: 'Persona ' + i, publicKey: e.getPublicKey().toString('base64'), addedAt: Date.now() - 864e5, lastSeen: Date.now() - 36e5, online: false, unreadCount: 0, lastMessage: 'Mensaje', lastMessageAt: Date.now() - 36e5 - i * 6e4 }; });
  nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: cs, savedAt: Date.now() })); nA.load(); nB.load();
  const con = (b, u) => { const np = b.newPage.bind(b); b.newPage = async (o) => { const p = await np(o); await p.addInitScript((u) => { window.NEXO_NET_RELAYS = u; }, u); return p; }; return b; };
  const [PA, PB] = await Promise.all([bootPhone(con(bA, urlsA), 'A', nA, dist, { phone: true, quiet: true, seedName: 'Ana', lang: 'es' }), bootPhone(con(bB, urlsB), 'B', nB, dist, { phone: true, quiet: true, seedName: 'Beto', lang: 'es' })]), A = PA.page, B = PB.page, r = {};
  const hasta = async (p, fn, a, n) => { for (let i = 0; i < (n || 300); i++) { if (await p.evaluate(fn, a)) return true; await sleep(100); } return false; };
  await B.evaluate(() => window.bleInterface.togglePanel()); await hasta(B, () => !!document.querySelector('#ble-new-device button')); await click(B, '#ble-new-device button');
  await hasta(B, () => !!document.querySelector('#main-contacts-list .ble-contact-row')); r.par = await hasta(A, () => /Beto/.test((document.getElementById('main-contacts-list') || {}).textContent || ''));
  await B.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); }); await click(B, '#main-contacts-list .ble-contact-row'); await sleep(3000);
  await A.evaluate(() => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => /Beto/.test(x.textContent)).click()); await sleep(1000);
  const escribe = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t), visto = (p, t) => hasta(p, (t) => document.getElementById('messages-container').textContent.includes(t), t);
  await escribe(A, 'hola por bluetooth'); r.bt = await visto(B, 'hola por bluetooth'); radio.block(nA, nB); await sleep(8000);
  await A.evaluate(() => { const n = window.bleInterface.net, f = n.send; window.__env = {}; n.send = function(nx, p, o) { let q; try { const j = typeof p === 'string' ? JSON.parse(p) : p; q = Object.keys(j || {}).slice(0, 3).join(',') + ' ' + String(j && (j.type || j.t || j.k) || '').slice(0, 24); } catch (e) { q = String(p).slice(0, 14); } q += ' ' + Object.keys(o || {}).filter((k) => o[k]).join('/') + ' ' + (o && o.hello ? '' : String(new Error().stack).split('\n').slice(2, 6).map((x) => (/at ([^ ]+)/.exec(x) || [])[1]).join('<')); window.__env[q] = (window.__env[q] || 0) + 1; return f.apply(this, arguments); }; });
  dice('DATOS arranque ' + JSON.stringify(datos));
  const mide = async (n, hace) => { datos = {}; tramas = []; const t0 = Date.now(); await hace(); await sleep(6000); const t = Object.values(datos).reduce((a, x) => a + x[1], 0); dice('DATOS ' + n + ' ' + JSON.stringify({ s: Math.round((Date.now() - t0) / 1000), kb: +(t / 1024).toFixed(1), manda: await A.evaluate(() => { const e = window.__env; window.__env = {}; const t = {}; Object.keys(e).filter((k) => !/ solo /.test(k)).forEach((k) => { const c = k.split(' ')[1]; t[c] = (t[c] || 0) + e[k]; }); window.__quieto = window.__quieto || t; return t; }), por: Object.fromEntries(Object.entries(datos).sort((x, y) => y[1][1] - x[1][1])) })); if (process.env.GASTO_TRAMAS) dice(tramas.slice(0, 60).join('\n')); };
  const ve = (v) => A.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  const seg = Number(process.env.GASTO_SEG) || 130;
  // «Quieto» = ya callados: los 5 min después de hablar los anuncios siguen cada 30 s a propósito (net_callado.js); se da por pasado ese rato en los dos.
  // Y se empieza cuando el cambio (se fue el Bluetooth) ya se anunció con su repetición en los dos: es un cambio, no gasto de callados
  const callado = (p) => p.evaluate(() => { const n = window.bleInterface.net; if (n._charla) n._charla.clear(); }), anunciado = (p) => hasta(p, () => { const b = window.bleInterface, y = b.relay || b.bleRelay || b._relay, m = y && y._adNet; return !!m && m.size > 0 && Array.from(m.values()).every((a) => !a.otra && !a.n && a.at > 0); }, null, 900);
  await Promise.all([callado(A), callado(B)]); r.anunciado = (await Promise.all([anunciado(A), anunciado(B)])).every(Boolean); await A.evaluate(() => { window.__env = {}; });
  await mide('quieto', () => sleep(seg * 1000));
  // Con los dos quietos en el chat: ni anuncios de rutas (salen al cambiar y cada 5 min) ni una pregunta por minuto cuando el otro ya dijo que está
  const q = await A.evaluate(() => window.__quieto); r.rutas = q.rt || 0; r.presencia = q.pv || 0;
  await mide('mensajes_5_y_5', async () => { for (let i = 0; i < 5; i++) { await escribe(A, 'Ida ' + i); await visto(B, 'Ida ' + i); await escribe(B, 'Vuelta ' + i); await visto(A, 'Vuelta ' + i); } });
  await mide('ocultar_y_volver_5', async () => { for (let i = 0; i < 5; i++) { await ve('hidden'); await sleep(4000); await ve('visible'); await sleep(4000); } });
  await mide('corte_de_un_rele_5', async () => { for (let i = 0; i < 5; i++) { const s = Array.from(socks)[0]; if (s) s.terminate(); await sleep(6000); } });
  await escribe(B, 'el de después'); r.llega = await visto(A, 'el de después');
  dice('GASTODATOS ' + JSON.stringify(r)); await Promise.all([bA.close(), bB.close()]); process.exit(0);
})().catch((e) => { dice('GASTODATOS ERROR ' + String(e && e.stack || e).slice(0, 600)); process.exit(1); });
