// F-102: MEDIDOR (no es una prueba: no da verde ni rojo y no va en ci.js). La app de verdad en Chromium con red y procesador lentos.
// Ana (A) es el teléfono medido: su red y su procesador se frenan. Beto (B) va siempre con red y procesador normales.
// Red: relés Nostr locales (nostr_relay.js) detrás de un proxy TCP propio (clase Tubo): caudal por sentido COMPARTIDO por todas las conexiones
//  de ese teléfono (turnos por trozos de 1400 bytes), mitad del retraso en cada sentido, y cada trozo «perdido» llega 1,5 idas y vueltas más
//  tarde y ocupa el tubo otra vez, parando solo su conexión (retransmisión de TCP; azar con semilla fija). Al abrir una conexión se cobran
//  2 idas y vueltas y 4 KB de bajada (TCP + TLS 1.3 de un wss:// real). Los archivos de la app NO se frenan: en la APK son locales.
// Procesador: Emulation.setCPUThrottlingRate en la página de A (frena su hilo principal; no el disco, ni la memoria, ni la GPU).
// Nativo: de mentira, aquí mismo (archivos en memoria, sin Bluetooth, sin Wi-Fi Direct, sin códec AVIF).
// Uso: node medir_lento.js <build> proxy                      comprueba caudal y retraso reales del proxy
//      node medir_lento.js <build> caso <red> <cpu> [veces]   red: normal|3g|2g · cpu: 1|6 · añade al JSON de MEDIR_SALIDA
//      node medir_lento.js <build> tabla                      mediana [mínimo–máximo] de lo guardado
//      MEDIR_SOLO=texto,voz,foto,arranque   MEDIR_PERFIL=<carpeta> guarda el perfil de CPU de cada medida
'use strict';
const fs = require('fs'), net = require('net'), path = require('path');
const PW = (() => { try { return require('playwright'); } catch (e) { return require('/opt/node22/lib/node_modules/playwright'); } })();
const { NostrRelay } = require('./nostr_relay');
const { NAVIDAD_VISTA } = require('./capas_guard');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/prod'), 'dist');
const SALIDA = process.env.MEDIR_SALIDA || path.join(require('os').tmpdir(), 'f102.json'), PERFIL = process.env.MEDIR_PERFIL || '';
const SOLO = (process.env.MEDIR_SOLO || 'arranque,texto,voz,foto').split(',');
const REDES = { normal: { bps: 20e6, rtt: 50, perdida: 0 }, '3g': { bps: 400e3, rtt: 400, perdida: 0.02 }, '2g': { bps: 50e3, rtt: 600, perdida: 0.03 } };
const N_CHAT = 2000, TROZO = 1400, LLENO = 64 * 1024;
const TIPOS = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const red1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

// ---------- la red ----------
class Tubo { // un sentido de la conexión de un teléfono
  constructor(perfil, semilla) { this.perfil = perfil; this.s = semilla; this.turno = []; this.libre = 0; this.bytes = 0; this.perdidos = 0; this.trozos = 0; }
  azar() { this.s = (Math.imul(this.s, 1103515245) + 12345) & 0x7fffffff; return this.s / 0x7fffffff; }
  mete(c, buf) { this.bytes += buf.length; for (let i = 0; i < buf.length; i += TROZO) c.cola.push(buf.subarray(i, i + TROZO)); c.pend += buf.length; if (!c.en) { c.en = true; this.turno.push(c); } this.corre(); }
  corre() {
    if (this.reloj) return;
    const P = this.perfil;
    while (this.turno.length) {
      const now = Date.now(); if (this.libre > now + 2) { this.reloj = setTimeout(() => { this.reloj = null; this.corre(); }, this.libre - now); return; }
      const c = this.turno.shift(), b = c.cola.shift(); if (!b) { c.en = false; continue; }
      const dura = b.length * 8000 / P.bps; let llega = this.libre = Math.max(this.libre, now) + dura; this.trozos++;
      llega += P.rtt / 2; if (this.azar() < P.perdida) { this.perdidos++; this.libre += dura; llega += P.rtt * 1.5; }
      c.ult = llega = Math.max(llega, c.ult); c.vuelo.push({ b, llega }); this.entrega(c);
      if (c.cola.length) this.turno.push(c); else c.en = false;
    }
  }
  entrega(c) {
    if (c.t || !c.vuelo.length) return;
    c.t = setTimeout(() => { c.t = null; while (c.vuelo.length && c.vuelo[0].llega <= Date.now() + 1) { const x = c.vuelo.shift(); c.pend -= x.b.length; if (!c.sale.destroyed) c.sale.write(x.b); } if (c.pend < LLENO && c.entra.isPaused()) c.entra.resume(); if (c.fin && !c.vuelo.length && !c.cola.length) c.sale.end(); this.entrega(c); }, Math.max(0, c.vuelo[0].llega - Date.now()));
  }
}
class Red {
  constructor() { this.tel = {}; this.conexiones = 0; }
  telefono(nombre, perfil, semilla) { this.tel[nombre] = { sube: new Tubo(perfil, semilla), baja: new Tubo(perfil, semilla + 1), conex: 0 }; return this.tel[nombre]; }
  pon(nombre, perfil) { this.tel[nombre].sube.perfil = this.tel[nombre].baja.perfil = perfil; }
  // De quién es la conexión: por el Origin de su saludo HTTP (los dos teléfonos usan las MISMAS direcciones de relé, como en la vida real)
  abre(destino, quien) {
    return new Promise((ok) => { const s = net.createServer((cli) => {
      cli.setNoDelay(true); cli.on('error', () => {});
      cli.once('data', (b0) => {
        cli.pause(); const m = /Origin: https:\/\/(\w+)\./i.exec(String(b0)), T = this.tel[quien || (m && m[1])]; if (!T) return cli.destroy();
        T.conex++; const srv = net.connect(destino, '127.0.0.1'); srv.setNoDelay(true); srv.on('error', () => cli.destroy());
        const canal = (entra, sale) => ({ entra, sale, cola: [], vuelo: [], pend: 0, ult: 0, en: false }), up = canal(cli, srv), dn = canal(srv, cli), P = T.sube.perfil;
        const lee = (tubo, c) => { c.entra.on('data', (b) => { tubo.mete(c, b); if (c.pend >= LLENO) c.entra.pause(); }); c.entra.on('end', () => { c.fin = true; if (!c.vuelo.length && !c.cola.length) c.sale.end(); }); };
        cli.on('close', () => srv.destroy()); srv.on('close', () => { if (!dn.vuelo.length && !dn.cola.length) cli.destroy(); });
        setTimeout(() => { lee(T.sube, up); lee(T.baja, dn); T.sube.mete(up, b0); cli.resume(); }, quien ? 0 : 2 * P.rtt + 4096 * 8000 / P.bps);
      });
    }); s.listen(0, '127.0.0.1', () => ok(s.address().port)); });
  }
}
async function compruebaProxy() {
  const out = {};
  for (const [n, P] of Object.entries(REDES)) {
    const eco = net.createServer((c) => { c.setNoDelay(true); let n0 = 0; c.on('data', (b) => { if (b[0] === 1) return c.write(b); n0 += b.length; if (n0 >= tam) c.write(Buffer.from([2])); }); c.on('error', () => {}); });
    const tam = Math.round(Math.max(P.bps / 8 * 15, 250 * TROZO)); await new Promise((r) => eco.listen(0, '127.0.0.1', r));
    const red = new Red(), T = red.telefono('x', Object.assign({}, P, { perdida: 0 }), 7), puerto = await red.abre(eco.address().port, 'x'), c = net.connect(puerto, '127.0.0.1'); c.setNoDelay(true);
    const pide = (b) => new Promise((r) => { const t0 = process.hrtime.bigint(); c.once('data', () => r(Number(process.hrtime.bigint() - t0) / 1e6)); c.write(b); });
    const rtts = []; for (let i = 0; i < 9; i++) rtts.push(await pide(Buffer.from([1]))); rtts.sort((a, b) => a - b);
    const sin = await pide(Buffer.alloc(tam)); red.pon('x', P); await sleep(200); T.sube.trozos = T.sube.perdidos = 0;
    // la segunda vez el eco ya pasó de tam: contesta al primer trozo; se mide hasta que el tubo queda vacío
    const t1 = Date.now(); c.write(Buffer.alloc(tam)); await sleep(500); while (T.sube.turno.length || T.sube.libre > Date.now()) await sleep(20);
    out[n] = { pedido: P, ida_y_vuelta_ms: red1(rtts[4]), kbps_sin_perdidas: Math.round(tam * 8 / (sin - P.rtt)), kbps_con_perdidas: Math.round(tam * 8 / (Date.now() - t1)), perdidos: T.sube.perdidos + "/" + T.sube.trozos, perdidos_pct: red1(100 * T.sube.perdidos / T.sube.trozos) };
    c.destroy(); eco.close(); console.log('PROXY ' + n + ' ' + JSON.stringify(out[n]));
  }
  return out;
}

// ---------- los teléfonos ----------
// Voz de mentira para el micrófono de Chromium: tono con armónicos y ruido a golpes de sílaba (un pitido puro engañaría al códec)
function wavVoz(f) {
  const sr = 48000, n = sr * 20, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let s = 5, fase = 0; for (let i = 0; i < n; i++) { const t = i / sr, env = Math.max(0, Math.sin(2 * Math.PI * 3.7 * t)) * (0.6 + 0.4 * Math.sin(t)); s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; fase += 2 * Math.PI * (130 + 30 * Math.sin(2 * t)) / sr; let v = 0; for (let k = 1; k < 9; k++) v += Math.sin(k * fase) / k; b.writeInt16LE(Math.round((v * 0.3 + (s / 0x7fffffff - 0.5) * 0.3) * env * 14000), 44 + i * 2); }
  fs.writeFileSync(f, b);
}
async function telefono(nombre, nav, reles) {
  const T = { nombre, id: nombre[0].toLowerCase(), files: new Map(), red: 'wifi', cpu: 1, logs: [] };
  T.ctx = await nav.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const u0 = 'https://' + T.id + '.nexo.test/';
  await T.ctx.route('**/*', (r) => { const u = r.request().url(), f = path.join(dist, u.startsWith(u0) ? decodeURIComponent(new URL(u).pathname) : '/no-hay'); return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: TIPOS[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' }); });
  await T.ctx.exposeFunction('__nat', (m, a) => {
    if (m === 'saveToFile') { T.files.set(a.filename, a.content); return {}; }
    if (m === 'loadFromFile') return { exists: T.files.has(a.filename), content: T.files.get(a.filename) };
    if (m === 'deleteFile') return { deleted: T.files.delete(a.filename) };
    if (m === 'listFiles') return { files: Array.from(T.files.keys()), sizes: Array.from(T.files.values()).map((x) => String(x).length) };
    return { supported: true, wifi: T.red === 'wifi', noMedida: T.red === 'wifi', running: false, port: 0, peers: [] }; // lanStatus: 2G y 3G = datos móviles de pago
  });
  await T.ctx.grantPermissions(['local-network-access'], { origin: new URL(u0).origin }); // sin esto, Chromium puede negar a la página https el relé de 127.0.0.1 y no abre ninguno
  await T.ctx.addInitScript(NAVIDAD_VISTA);
  await T.ctx.addInitScript(([reles, nombre]) => {
    window.NEXO_NET_RELAYS = reles; window.NEXO_SPARE_RELAYS = []; const L = localStorage; L.setItem('nexo_welcome_done', '1'); L.setItem('nexo_display_name', nombre); L.setItem('nexo_lang', 'es');
    window.CapacitorCustomPlatform = { name: 'android' }; const base = {};
    ['saveToFile', 'loadFromFile', 'deleteFile', 'listFiles', 'lanStatus'].forEach((m) => { base[m] = (a) => window.__nat(m, a || {}); });
    base.addListener = () => { const h = { remove: async () => {} }, p = Promise.resolve(h); p.remove = h.remove; return p; };
    base.encodeAvif = undefined; base.isAdvertising = async () => ({ advertising: false }); base.getConnectedDevices = async () => ({ devices: [] });
    base.getFcmToken = async () => ({ token: '' }); base.getLocalDeviceInfo = async () => ({ deviceName: nombre, deviceAddress: '' });
    const no = /^(l2|wd|cn|aware|big|tor|connect|send|write|lanStart|lanConnect|lanSend)/; // caminos que aquí no hay
    window.Capacitor = { Plugins: { NexoBLE: new Proxy(base, { get: (t, k) => (k in t ? t[k] : typeof k !== 'string' || k === 'then' ? undefined : no.test(k) ? () => Promise.reject(new Error('no hay ' + k)) : () => Promise.resolve({ granted: true, allGranted: true, enabled: true, success: true, status: 'granted', permissions: {} })) }) } };
    const M = window.__m = { largas: [], lista: 0 }; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => M.largas.push([performance.timeOrigin + e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
    const mira = () => { const f = document.querySelector('#main-contacts-list .ble-contact-row'), s = document.getElementById('splash-native'); if (f && (!s || s.style.display === 'none' || s.style.opacity === '0') && f.getBoundingClientRect().height > 0) { M.lista = Date.now(); return; } requestAnimationFrame(mira); }; requestAnimationFrame(mira);
  }, [reles, nombre]);
  T.abre = async () => {
    if (T.page) await T.page.close(); T.page = await T.ctx.newPage();
    T.page.on('console', (m) => T.logs.push(new Date().toISOString().slice(14, 23) + ' [' + nombre + '] ' + m.text().slice(0, 300))); T.page.on('pageerror', (e) => T.logs.push('[' + nombre + '] ERROR DE PÁGINA ' + e.message));
    T.cdp = await T.ctx.newCDPSession(T.page); await T.cdp.send('Performance.enable'); if (T.cpu > 1) await T.cdp.send('Emulation.setCPUThrottlingRate', { rate: T.cpu });
    T.t0 = Date.now(); await T.page.goto(u0 + 'index.html', { waitUntil: 'commit' });
  };
  T.lista = () => T.page.waitForFunction(() => window.NEXO && window.NEXO.initialized && window.bleInterface && window.bleInterface.localNexoId && window.bleInterface.net, null, { timeout: 120000 });
  T.memoria = async () => { const mb = async () => { const m = (await T.cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'JSHeapUsedSize'); return red1(m.value / 1048576); }, antes = await mb(); await T.cdp.send('HeapProfiler.collectGarbage'); return { antes, limpia: await mb() }; };
  return T;
}
const toca = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, sel);
// Hasta que el hilo queda libre: el final de la última tarea larga (>50 ms) antes del primer segundo sin ninguna
async function libre(T, desde) {
  for (;;) { await sleep(400); const L = (await T.page.evaluate(() => window.__m.largas)).filter((x) => x[0] + x[1] > desde); let fin = desde; for (const [a, d] of L) { if (a - fin > 1000) break; fin = Math.max(fin, a + d); } if (await T.page.evaluate(() => Date.now()) - fin > 1200) return { fin: Math.round(fin), larga: Math.round(Math.max(0, ...L.filter((x) => x[0] < fin + 1).map((x) => x[1]))), suma: Math.round(L.filter((x) => x[0] < fin + 1).reduce((s, x) => s + x[1], 0)) }; }
}
async function perfilado(T, nombre, hace) {
  if (!PERFIL) return hace();
  await T.cdp.send('Profiler.enable'); await T.cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await T.cdp.send('Profiler.start');
  const r = await hace(); fs.mkdirSync(PERFIL, { recursive: true }); fs.writeFileSync(path.join(PERFIL, nombre + '.cpuprofile'), JSON.stringify((await T.cdp.send('Profiler.stop')).profile)); return r;
}

// ---------- las medidas ----------
async function abreChat(T, otro) { // tocar la fila del chat → la última burbuja a la vista y la caja de texto lista
  return T.page.evaluate((ult) => new Promise((res) => {
    const t0 = Date.now(); window.__m.largas = []; const tope = setTimeout(() => res({ t0, error: 'no pintó' }), 90000);
    const mira = () => { const c = document.getElementById('messages-container'), b = ult ? c.querySelector('.message[data-msg-id="' + ult + '"]') : document.querySelector('#message-input'), i = document.getElementById('message-input'), a = b && b.getBoundingClientRect(), k = i.getBoundingClientRect(); if (a && a.height > 0 && a.top < innerHeight && a.bottom > 0 && k.height > 0 && k.top < innerHeight) { clearTimeout(tope); setTimeout(() => res({ t0, ms: Date.now() - t0, burbujas: c.querySelectorAll('.message').length }), 0); return; } requestAnimationFrame(mira); };
    document.querySelector('#main-contacts-list .ble-contact-row').click(); requestAnimationFrame(mira);
  }), otro);
}
// En B: cuándo se ve el mensaje nuevo (entero, no el marcador de progreso); en A: cuándo cambia su palomita
const vigilaB = (B, tipo, texto) => B.page.evaluate(([tipo, texto]) => {
  const ya = new Set(Array.from(document.querySelectorAll('#messages-container .message')).map((m) => m.dataset.msgId)); window.__visto = 0;
  const cumple = (m) => !m.classList.contains('own') && !m.classList.contains('progress-placeholder') && m.dataset.msgId && !ya.has(m.dataset.msgId) && (tipo === 'texto' ? m.textContent.includes(texto) : tipo === 'foto' ? Array.from(m.querySelectorAll('.msg-content img')).some((i) => i.complete && i.naturalWidth > 0) : !!m.querySelector('.vn-rate,audio'));
  const mira = () => { if (Array.from(document.querySelectorAll('#messages-container .message')).some(cumple)) { window.__visto = Date.now(); return; } window.__v = setTimeout(mira, 10); }; clearTimeout(window.__v); mira();
}, [tipo, texto]);
const vigilaA = (A) => A.page.evaluate(() => {
  const ya = new Set(Array.from(document.querySelectorAll('#messages-container .message.own')).map((m) => m.dataset.msgId)), E = window.__est = {}; clearInterval(window.__i);
  window.__i = setInterval(() => { const m = Array.from(document.querySelectorAll('#messages-container .message.own')).find((x) => !ya.has(x.dataset.msgId)); if (!m) return; const s = m.querySelector('.msg-status'), c = s ? s.className : ''; E.burbuja = E.burbuja || Date.now(); E.id = m.dataset.msgId; if (/status-(sent|delivered|read)/.test(c)) E.enviado = E.enviado || Date.now(); if (/status-(delivered|read)/.test(c)) E.entregado = E.entregado || Date.now(); if (/status-failed/.test(c)) E.fallo = E.fallo || Date.now(); }, 10);
});
const FOTO = async ([W, H]) => { // foto de 12 Mpx con degradado, manchas y grano; se busca la calidad que la deje cerca de 3 MB
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#2a6f97'); gr.addColorStop(0.5, '#f4a261'); gr.addColorStop(1, '#264653'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  let s = 7 + (window.__nf = (window.__nf || 0) + 1); const az = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 2500; i++) { g.fillStyle = 'hsla(' + Math.floor(az() * 360) + ',50%,' + Math.floor(30 + az() * 50) + '%,0.5)'; g.beginPath(); g.arc(az() * W, az() * H, 5 + az() * 140, 0, 7); g.fill(); }
  const d = g.getImageData(0, 0, W, H), px = d.data; for (let i = 0; i < px.length; i += 4) { const n = (az() - 0.5) * 14; px[i] += n; px[i + 1] += n; px[i + 2] += n; } g.putImageData(d, 0, 0);
  let mejor = null; for (const q of [0.95, 0.92, 0.88, 0.84, 0.8]) { const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); if (!mejor || Math.abs(b.size - 3e6) < Math.abs(mejor.size - 3e6)) mejor = b; }
  window.__foto = new File([mejor], 'IMG_0001.jpg', { type: 'image/jpeg' }); return Math.round(mejor.size / 1024);
};
async function envia(A, B, red, tipo, n) {
  const p = A.page, r = { tipo }, texto = 'prueba ' + n + ' ' + Math.random().toString(36).slice(2, 8);
  if (tipo === 'foto') { // preparar la foto no cuenta (la cámara ya la hizo): sin freno
    if (A.cpu > 1) await A.cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); r.entrada_kb = await p.evaluate(FOTO, [4000, 3000]); if (A.cpu > 1) await A.cdp.send('Emulation.setCPUThrottlingRate', { rate: A.cpu });
    await p.evaluate(async () => { const antes = new Set(document.querySelectorAll('input[type=file]')); document.querySelector('.attach-menu-item[data-type="gallery"]').click(); let i = null; while (!i) { await new Promise((x) => setTimeout(x, 50)); i = Array.from(document.querySelectorAll('input[type=file]')).find((x) => !antes.has(x)); } const dt = new DataTransfer(); dt.items.add(window.__foto); i.files = dt.files; i.dispatchEvent(new Event('change')); while (!document.querySelector('#nexo-gallery-review #nexo-grev-send')) await new Promise((x) => setTimeout(x, 50)); });
    await sleep(3000);
  }
  if (tipo === 'voz') { await toca(p, '#send-btn'); await p.waitForFunction(() => { const e = document.getElementById('voice-dot'); return !!e && e.offsetParent !== null; }, null, { timeout: 20000 }).catch(() => {}); await sleep(10000); }
  if (tipo === 'texto') { await p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, texto); await sleep(red === '2g' ? 6000 : 3000); }
  await vigilaB(B, tipo, texto); await vigilaA(A); const N = A.tubo, a0 = [N.sube.bytes, N.baja.bytes, N.conex], w0 = A.tramas.length;
  await p.evaluate(() => { window.__m.largas = []; });
  const t0 = await perfilado(A, [red, 'cpu' + A.cpu, tipo, n].join('_'), async () => {
    const t0 = await p.evaluate((s) => { const t = Date.now(); document.querySelector(s).click(); return t; }, tipo === 'foto' ? '#nexo-gallery-review #nexo-grev-send' : '#send-btn'), tope = tipo === 'texto' ? 120e3 : 900e3;
    while (Date.now() - t0 < tope) { const [v, e] = await Promise.all([B.page.evaluate(() => window.__visto), p.evaluate(() => window.__est)]); r.visto_ms = v ? v - t0 : null; r.enviado_ms = e.enviado ? e.enviado - t0 : null; r.entregado_ms = e.entregado ? e.entregado - t0 : null; r.burbuja_ms = e.burbuja ? e.burbuja - t0 : null; r.id = e.id; if (v && e.entregado) break; await sleep(100); }
    return t0;
  });
  r.sube_b = N.sube.bytes - a0[0]; r.baja_b = N.baja.bytes - a0[1]; const L = await p.evaluate(() => window.__m.largas.map((x) => x[1])); r.larga_ms = Math.round(Math.max(0, ...L)); r.largas_suma_ms = Math.round(L.reduce((x, y) => x + y, 0));
  r.tramas = A.tramas.slice(w0).map((x) => Object.assign({}, x, { t: x.t - t0 }));
  if (tipo !== 'texto') r.adjunto_kb = await p.evaluate(async (id) => { const m = (await window.vaultLoadMessages(window.__otro)).find((x) => (x.msgId || x.messageId) === id), b = m && (typeof m.attachmentPayload === 'string' && m.attachmentPayload.length > 200 ? m.attachmentPayload : m.attachmentRef ? (await window.Capacitor.Plugins.NexoBLE.loadFromFile({ filename: m.attachmentRef })).content : ''); return b ? Math.round(b.length * 0.75 / 1024) : null; }, r.id);
  // que lo que quede en vuelo (segundas copias, acuses) no ensucie la siguiente
  let q = -1; const tq = Date.now(); while (Date.now() - tq < 240e3) { const x = N.sube.bytes + N.baja.bytes; if (x === q && !N.sube.turno.length && !N.baja.turno.length) break; q = x; await sleep(4000); }
  r.sube_total_b = N.sube.bytes - a0[0]; r.baja_total_b = N.baja.bytes - a0[1]; return r;
}
async function caso(nred, cpu, veces) {
  const red = new Red(), wav = path.join(path.dirname(SALIDA), 'voz_f102.wav'); wavVoz(wav);
  const reles = [0, 1, 2, 3].map(() => new NostrRelay({ latencyMs: 0 })), urls = [], tramas = [];
  for (const r of reles) { const u = await r.start(); urls.push('ws://127.0.0.1:' + await red.abre(Number(u.split(':')[2]))); const k = urls.length;
    r.wss.on('connection', (ws, req) => { if (!/\/\/a\./.test(req.headers.origin || '')) return; const nota = (d, x) => { x = String(x); let q = ''; try { const j = JSON.parse(x), e = j.find((y) => y && y.kind !== undefined); q = j[0] + (e ? ' ' + e.kind : ''); } catch (e) {} tramas.push({ t: Date.now(), d, r: k, q, b: x.length }); }; ws.on('message', (m) => nota('sube', m)); const s = ws.send.bind(ws); ws.send = (m, ...a) => { nota('baja', m); return s(m, ...a); }; }); }
  const args = ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--enable-precise-memory-info'];
  const navs = await Promise.all([PW.chromium.launch({ args }), PW.chromium.launch({ args })]), A = await telefono('Ana', navs[0], urls), B = await telefono('Beto', navs[1], urls);
  A.tubo = red.telefono('a', REDES.normal, 11); red.telefono('b', REDES.normal, 23); A.tramas = tramas;
  // Preparación (red y procesador normales): se conocen, y A guarda un chat de 2000 mensajes con B
  await Promise.all([A.abre(), B.abre()]); await Promise.all([A.lista(), B.lista()]); await sleep(2500);
  const ficha = async (T) => ({ nexoId: (await T.page.evaluate(() => window.bleInterface.localNexoId)).toUpperCase(), name: T.nombre, publicKey: JSON.parse(T.files.get('nexo_e2e_identity.json')).pub, nt: 1, ss: 1 }), fa = await ficha(A), fb = await ficha(B), idB = fb.nexoId.toLowerCase();
  await A.page.evaluate((c) => window.bleInterface.addSharedContacts([c], null), fb); await B.page.evaluate((c) => window.bleInterface.addSharedContacts([c], null), fa); await sleep(3000);
  await abreChat(B); const saluda = async (X, Y, t) => { await vigilaB(Y, 'texto', t); await X.page.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t); await Y.page.waitForFunction(() => window.__visto > 0, null, { timeout: 60000 }); };
  await abreChat(A); await saluda(A, B, 'hola uno'); await saluda(B, A, 'hola dos'); await saluda(A, B, 'hola tres'); await sleep(3000);
  const idA = fa.nexoId.toLowerCase(), T0 = Date.now() - 90 * 864e5, siembra = (X, id, par) => X.page.evaluate(async ([id, n, T0, par]) => { // el mismo historial en los dos (si no, la app lo reenvía entero: SYNC)
    const ya = await window.vaultLoadMessages(id), P = 'nos vemos mañana en la casa de mi hermana si no llueve y luego te cuento bien lo que pasó con el coche ayer por la tarde'.split(' '), l = [];
    for (let i = 0; i < n - ya.length; i++) { const t = T0 + i * 60e3 * 50, k = 1 + (i * 7) % 24, x = i + ' ' + Array.from({ length: k }, (_, j) => P[(i + j * 5) % P.length]).join(' '); l.push({ msgId: 'msg' + t + 'v' + i, messageId: 'msg' + t + 'v' + i, text: x, content: x, timestamp: t, _own: i % 2 === par, status: 'read', senderNexoId: i % 2 === par ? '' : id }); }
    await window.vaultSaveMessages(id, l.concat(ya)); await new Promise((r) => setTimeout(r, 1500)); const m = await window.vaultLoadMessages(id); return { n: m.length, id: m[m.length - 1].msgId || m[m.length - 1].messageId };
  }, [id, N_CHAT, T0, par]);
  const ult = await siembra(A, idB, 0); await siembra(B, idA, 1);
  // Ahora sí: la red y el procesador del caso
  red.pon('a', REDES[nred]); A.red = nred === 'normal' ? 'wifi' : 'celular'; A.cpu = cpu; const R = { red: nred, cpu, fecha: new Date().toISOString(), mensajes: ult.n, carga_maquina: require('os').loadavg(), arranque: [], abrir: [], envios: [] };
  for (let i = 0; i < (SOLO.includes('arranque') ? veces : 1); i++) {
    const c0 = [A.tubo.sube.bytes, A.tubo.baja.bytes, A.tubo.conex];
    const x = await (async () => { await A.abre(); if (PERFIL) { await A.cdp.send('Profiler.enable'); await A.cdp.send('Profiler.start'); } await A.page.waitForFunction(() => window.__m && window.__m.lista > 0, null, { timeout: 180000 }); const lista = await A.page.evaluate(() => window.__m.lista), q = await libre(A, lista); if (PERFIL) fs.mkdirSync(PERFIL, { recursive: true }); if (PERFIL) fs.writeFileSync(path.join(PERFIL, [nred, 'cpu' + cpu, 'arranque', i].join('_') + '.cpuprofile'), JSON.stringify((await A.cdp.send('Profiler.stop')).profile)); const todas = (await A.page.evaluate(() => window.__m.largas)); return { lista_ms: lista - A.t0, responde_ms: q.fin - A.t0, larga_ms: Math.round(Math.max(0, ...todas.map((y) => y[1]))), largas_suma_ms: Math.round(todas.reduce((s, y) => s + y[1], 0)) }; })().catch((e) => ({ error: String(e).slice(0, 200) }));
    await A.lista(); await sleep(4000); x.memoria = await A.memoria();
    x.reles_abiertos = await A.page.evaluate(() => { const n = window.bleInterface.net; return Array.from(n.relays.values()).filter((r) => r.open).length; }); x.sube_b = A.tubo.sube.bytes - c0[0]; x.baja_b = A.tubo.baja.bytes - c0[1]; x.conexiones = A.tubo.conex - c0[2]; R.arranque.push(x);
    const y = await perfilado(A, [nred, 'cpu' + cpu, 'abrir', i].join('_'), async () => { const y = await abreChat(A, ult.id), q = await libre(A, y.t0 + (y.ms || 0)); y.libre_ms = q.fin - y.t0; const L = await A.page.evaluate(() => window.__m.largas.map((x) => x[1])); y.larga_ms = Math.round(Math.max(0, ...L)); return y; }); await sleep(2000); y.memoria = await A.memoria(); R.abrir.push(y); console.log('MEDIR ' + nred + ' cpu/' + cpu + ' ' + JSON.stringify({ arranque: x, abrir: y }));
  }
  await A.page.evaluate((id) => { window.__otro = id; }, idB); await sleep(nred === '2g' ? 30000 : 12000); // que acaben los saludos del arranque
  for (const tipo of SOLO.filter((x) => x !== 'arranque')) for (let i = 0; i < veces; i++) { const x = await envia(A, B, nred, tipo, i).catch((e) => ({ tipo, error: String(e).slice(0, 300) })); R.envios.push(x); console.log('MEDIR ' + nred + ' cpu/' + cpu + ' ' + JSON.stringify(Object.assign({}, x, { tramas: (x.tramas || []).length }))); }
  R.perdidos = { sube: A.tubo.sube.perdidos, baja: A.tubo.baja.perdidos }; R.errores = A.logs.concat(B.logs).filter((l) => /ERROR DE PÁGINA|TypeError|ReferenceError/.test(l)).slice(0, 6);
  fs.writeFileSync(path.join(path.dirname(SALIDA), 'f102_logs_' + nred + '_cpu' + cpu + '.txt'), A.logs.concat(B.logs).join('\n'));
  await Promise.all(navs.map((n) => n.close())); await Promise.all(reles.map((r) => r.stop())); return R;
}
function tabla(casos) {
  const f = (l, u) => { l = l.filter((x) => typeof x === 'number').sort((a, b) => a - b); if (!l.length) return '—'; const v = (x) => (u ? red1(x / u) : x), m = l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2; return v(m) + ' [' + v(l[0]) + '–' + v(l[l.length - 1]) + '] n=' + l.length; };
  for (const c of casos) { const e = (t, k) => c.envios.filter((x) => x.tipo === t).map((x) => x[k]); console.log(c.red + ' cpu/' + c.cpu + ' | texto visto ' + f(e('texto', 'visto_ms'), 1e3) + ' entregado ' + f(e('texto', 'entregado_ms'), 1e3) + ' | voz visto ' + f(e('voz', 'visto_ms'), 1e3) + ' entregado ' + f(e('voz', 'entregado_ms'), 1e3) + ' | foto visto ' + f(e('foto', 'visto_ms'), 1e3) + ' entregado ' + f(e('foto', 'entregado_ms'), 1e3) + ' | arranque lista ' + f(c.arranque.map((x) => x.lista_ms), 1e3) + ' responde ' + f(c.arranque.map((x) => x.responde_ms), 1e3) + ' | abrir ' + f(c.abrir.map((x) => x.ms), 1e3) + ' larga ' + f(c.abrir.map((x) => x.larga_ms)) + ' | MB arranque ' + f(c.arranque.map((x) => x.memoria && x.memoria.limpia)) + ' abierto ' + f(c.abrir.map((x) => x.memoria && x.memoria.limpia))); }
}
(async () => {
  const [, , , que, a, b, n] = process.argv; let J = { proxy: null, casos: [] }; try { J = JSON.parse(fs.readFileSync(SALIDA, 'utf8')); } catch (e) {}
  if (que === 'proxy') J.proxy = await compruebaProxy(); else if (que === 'caso') J.casos.push(await caso(a, Number(b), Number(n) || 3)); else { tabla(J.casos); process.exit(0); }
  fs.writeFileSync(SALIDA, JSON.stringify(J)); process.exit(0);
})().catch((e) => { console.error('MEDIR ERROR ' + (e && e.stack || e)); process.exit(1); });
