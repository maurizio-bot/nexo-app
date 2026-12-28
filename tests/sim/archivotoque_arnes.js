// F-208: arnés de archivoespera.js, archivolento.js y archivosinaviso.js. Dos teléfonos con la app real que se conocen por
// Bluetooth y se separan: solo internet, dos relés de prueba y el toque FCM pedido a un enviador de mentira (se cuentan los pedidos).
// Nada depende del reloj: se espera a hechos, y el tiempo largo se quita (paraEspera) o se adelanta (adelanta) desde la prueba.
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, noL2: true };
// La prueba empieza siempre a mediodía UTC: con adelanta() un solo teléfono puede pasar a otro día y mandar al buzón de mañana, que el otro no
// escucha hasta su medianoche (rojo de rev/44315ad a las 23:43 UTC). HORA_UTC=23.8 lo repite. El reloj sigue andando; solo cambia de dónde parte.
const _d0 = Date.now(), MUEVE = Math.round((Number(process.env.HORA_UTC) || 12) * 3600000) - _d0 % 86400000;
function mueveReloj(w) {
  const D = w.Date, ahora = D.now.bind(D);
  class R extends D { constructor(...a) { if (a.length) super(...a); else super(R.now()); } }
  R.now = () => ahora() + MUEVE; w.Date = R;
}
mueveReloj(global);
const BLOB = 1064;
const SENDER = 'https://sender.test/wake';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(150); } return null; }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));

async function arnes(prueba, corre) {
  const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), TAG = prueba.toUpperCase();
  const logs = [], T0 = Date.now(), r = { prueba, build: path.basename(buildDir) }, relays = [new NostrRelay(), new NostrRelay()];
  const fin = async (ok) => {
    r.resultado = ok ? 'OK' : 'FALLO';
    console.log(TAG + ' ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_' + prueba + '.txt'), logs.join('\n'));
    await Promise.all(relays.map((x) => x.stop().catch(() => {})));
    process.exit(ok ? 0 : 1);
  };
  class DL extends ResourceLoader { fetch(u) { const f = path.join(buildDir, 'dist', decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
  try {
    const urls = [await relays[0].start(), await relays[1].start()];
    const boot = async (name, addr, wifi) => {
      const native = new NativePhone(name, addr, Object.assign({}, base, { wifi })), p = { name, native, toques: [], sello: 's1.' + name.repeat(60) };
      native.fcmSealed = p.sello; radio.add(native); native.load(); native.listeners = new Map();
      const vc = new VirtualConsole();
      ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(((Date.now() - T0) / 1000).toFixed(1) + 's [' + name + '] ' + l + ': ' + a.map(String).join(' ').substring(0, 300))));
      const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
        url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
        beforeParse(win) {
          mueveReloj(win);
          win.NEXO_NET_RELAYS = urls.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
          win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
          // la etiqueta del teléfono va en cada conexión, no en la dirección del relé (esa viaja en el aviso del archivo y la abre el otro)
          // p.linea.bps > 0: TODA la subida de ese teléfono pasa por una sola línea de esos bytes por segundo, y bufferedAmount lo cuenta (F-208 d)
          const L = p.linea = { bps: 0, cola: 0, total: 0, q: [], t: null };
          const saca = () => { const e = L.q[0]; if (!e) { L.t = null; return; } L.t = setTimeout(() => { L.q.shift(); L.cola -= e.b; e.w._pend -= e.b; if (e.w.readyState === 1) e.f(); saca(); }, L.bps ? e.b / L.bps * 1000 : 0); };
          const lento = (w) => {
            const envia = w.send.bind(w); w._pend = 0;
            w.send = (d) => { const b = String(d).length; if (!L.bps && !L.q.length) return envia(d); L.total += b; L.cola += b; w._pend += b; L.q.push({ b, w, f: () => envia(d) }); if (!L.t) saca(); };
            Object.defineProperty(w, 'bufferedAmount', { configurable: true, get: () => w._pend }); return w;
          };
          const Real = win.WebSocket, WS = function (u, pr) { const x = new URL(String(u)); x.searchParams.set('p', name + '_'); return lento(pr ? new Real(x.toString(), pr) : new Real(x.toString())); };
          WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype; win.WebSocket = WS;
          win.fetch = (u, o) => { let b = null; try { b = JSON.parse(o.body); } catch (e) {} if (String(u) === SENDER) p.toques.push(b); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) }); };
        },
      });
      p.win = dom.window;
      for (let i = 0; i < 100 && !(p.win.NEXO && p.win.NEXO.initialized); i++) await sleep(100);
      await sleep(800);
      p.bi = p.win.bleInterface; p.net = p.bi.net; p.id = p.bi.localNexoId.toLowerCase();
      p.msgs = (nx) => p.win.vaultLoadMessages(nx);
      p.estado = async (nx, id) => ((await p.msgs(nx)).find((m) => (m.messageId || m.msgId) === id) || {}).status || null;
      p.log = (re) => logs.some((l) => l.indexOf('[' + name + ']') >= 0 && re.test(l));
      p.adelanta = (ms) => { if (!p._now) { const D = p.win.Date, f = D.now; p._now = () => f.call(D); D.now = () => p._now() + p.skew; } p.skew = (p.skew || 0) + ms; };
      return p;
    };
    const radio = new Radio();
    const A = await boot('A', 'AA:AA:AA:AA:AA:01', 'casa'), B = await boot('B', 'BB:BB:BB:BB:BB:02', 'oficina');
    const abre = async (p, otro) => {
      let row = null;
      await waitFor(() => !!(row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === otro)), 20000);
      click(p.win, row); await sleep(600);
    };
    const texto = (p, t) => { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); };
    // Se conocen
    A.bi.togglePanel();
    let add = null;
    await waitFor(() => { const row = Array.from(A.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === 'B'); add = row && row.querySelector('button'); if (!add && !A.bi.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); return !!add; }, 40000);
    if (!add) { r.error = 'no empareja'; return fin(false); }
    click(A.win, add); await sleep(2000); A.bi.togglePanel();
    const conf = (p, otro, t) => waitFor(async () => (await p.msgs(otro.id)).some((m) => m._own && m.content === t && /^(delivered|read)$/.test(m.status)), 20000);
    await abre(A, 'B'); texto(A, 'hola B'); await conf(A, B, 'hola B');
    await abre(B, 'A'); texto(B, 'hola A'); await conf(B, A, 'hola A');
    // Cada uno a su casa
    radio.block(A.native, B.native); A.net.tick(); B.net.tick();
    r.pre_por_internet_s = await waitFor(() => A.bi.linkOf(B.id) === 'internet' && B.bi.linkOf(A.id) === 'internet' && !A.bi._bleReadyFor(B.id) && !B.bi._bleReadyFor(A.id), 60000);
    if (r.pre_por_internet_s === null) { r.error = 'sin internet entre los dos'; return fin(false); }
    A.net.setSender(SENDER); B.net._hello(A.id);
    r.pre_A_puede_tocar_a_B = (await waitFor(() => (A.net.peers.get(B.id) || {}).fcmToken === B.sello, 30000)) !== null;
    if (!r.pre_A_puede_tocar_a_B) { r.error = 'A no tiene el sello de B'; return fin(false); }
    await sleep(500);
    const t = { r, fin, relays, logs, A, B, texto, sleep, waitFor, BLOB,
      // La nota de voz, por donde la manda voice.js al soltar el micrófono (window.__nexoSendAttachment = _sendAttachment). Devuelve { id, b64 }
      nota: async (p, otro, semilla) => {
        const b = Buffer.alloc(90000); for (let i = 0; i < b.length; i++) b[i] = (i * 13 + semilla) & 255;
        const b64 = b.toString('base64'), antes = new Set((await p.msgs(otro.id)).map((m) => m.messageId || m.msgId));
        p.win.__nexoSendAttachment('audio', b64, { format: 'mp4', duration: 9, mimeType: 'audio/mp4' });
        let m = null;
        await waitFor(async () => !!(m = (await p.msgs(otro.id)).find((x) => x._own && x.attachmentType === 'audio' && !antes.has(x.messageId || x.msgId))), 15000);
        return { id: m && (m.messageId || m.msgId), b64 };
      },
      tiene: async (p, otro, n) => (await p.msgs(otro.id)).some((m) => !m._own && m.attachmentType && (m.attachmentPayload || p.native.files.get(m.attachmentRef)) === n.b64),
      confirmado: (p, otro, txt) => conf(p, otro, txt),
    };
    const ok = await corre(t);
    return fin(ok === true);
  } catch (e) { r.error = String((e && e.stack) || e).slice(0, 300); return fin(false); }
}
module.exports = { arnes };
