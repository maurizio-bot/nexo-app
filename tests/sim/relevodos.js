// F-212, S3: DOS TELÉFONOS y el relevo de la escucha. La app de B se oculta, el teléfono de B (un oyente de mentira que hace lo que NetBgEscucha.kt y
// NetBg: pide las etiquetas de netBgConfig, guarda lo que llega y avisa) empieza a oír, y la app suelta sus conexiones mientras A no deja de escribir:
//  T1 la app soltó: 0 conexiones suyas con B oculta;  T2 los textos mandados antes, durante y después del cambio llegan UNA vez y A ve sus ✓✓;
//  T3 con las conexiones ya sueltas, un texto entra y A ve su ✓✓ sin que la app de B abra ni una conexión (la ✓✓ la da el teléfono), una respuesta
//  de B sale por la conexión del teléfono, y un archivo entra (ahí sí reabre);  T4 el teléfono deja de oír → la app vuelve a escuchar en
//  segundos y el texto siguiente llega;  T5 en 35 s de calma no reabre por nada (ni por el anuncio de rutas vacío, cada 30 s) ni da por caído al
//  contacto;  T6 (F-226) el teléfono deja de oír UN relé: la app retoma ese y solo ese; lo que A solo pudo dejar ahí, en el hueco y después, entra
//  una vez con su ✓✓, y cuando él lo recupera la app lo suelta. Uso: node zona.js relevodos.js   ·   Medir (no es prueba): RELEVODOS_MIDE=antes|despues (MIDE_SEG; o MIDE_CADA=60: 10 textos, uno cada 60 s)
'use strict';
const fs = require('fs'), path = require('path'), WebSocket = require('ws'), crypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), MIDE = process.env.RELEVODOS_MIDE || '';
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const di = (o) => { const l = 'RELEVODOS_MIDE ' + JSON.stringify(o); console.log(l); if (process.env.MIDE_SALE) fs.appendFileSync(process.env.MIDE_SALE, l + '\n'); }; // en verde, zona.js no enseña la salida
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [], T0 = Date.now(), SAL = path.join(__dirname, 'last_logs_relevodos.txt');
class DL extends ResourceLoader { fetch(u) { const f = path.join(buildDir, 'dist', decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no ' + u)); } }
const espera = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.max(0.1, Math.round((Date.now() - t0) / 100) / 10); await sleep(100); } return null; };
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

// El oyente del teléfono de B
class Escucha {
  constructor(nat, urls) { this.nat = nat; this.urls = urls; this.ws = new Map(); this.listos = new Set(); this.suelta = false; this.corre = false; this.vistos = new Set(); this.hasta = {}; this.dadas = {}; this.ok = new Map(); this.acusadas = 0; this.publicadas = 0; }
  async libs() {
    const d = path.join(__dirname, '.deps/node_modules'), i = (f) => import(require('url').pathToFileURL(path.join(d, f)).href);
    const { schnorr } = await i('@noble/curves/secp256k1.js'), { sha256 } = await i('@noble/hashes/sha2.js'), { hmac } = await i('@noble/hashes/hmac.js'), { hexToBytes, bytesToHex } = await i('@noble/hashes/utils.js');
    return this.l = { schnorr, sha256, hmac, hexToBytes, bytesToHex };
  }
  sk(kraw, a, o) { // la etiqueta del buzón de a, de hoy (0) o de ayer (-1)
    const { sha256, hmac, hexToBytes, bytesToHex } = this.l;
    const N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'), dia = new Date(Date.now() + o * 86400000).toISOString().substring(0, 10);
    return hexToBytes(((BigInt('0x' + bytesToHex(hmac(sha256, hexToBytes(kraw), Buffer.from('tag|' + a.toLowerCase() + '|' + dia)))) % (N - 1n)) + 1n).toString(16).padStart(64, '0'));
  }
  async etiquetas() { await this.libs(); const c = this.nat.netBg, out = []; for (const x of c.contacts) for (const o of [0, -1]) out.push(this.l.bytesToHex(this.l.schnorr.getPublicKey(this.sk(x.kraw, String(c.me), o)))); return out; }
  // publishEvent: 2 copias; true si un relé lo aceptó
  publica(ev) {
    const v = Array.from(this.ws.values()).filter((w) => w.readyState === 1).slice(0, 2); if (!v.length) return Promise.resolve(false);
    return new Promise((si) => { const t = setTimeout(() => si(false), 8000); this.ok.set(ev.id, () => { clearTimeout(t); si(true); }); v.forEach((w) => w.send(JSON.stringify(['EVENT', ev]))); });
  }
  // publishDeliveryAck: la ✓✓ firmada de cada mensaje ya guardado; si un relé la tiene, la app no la repite (NetBgSalida)
  async acusa(ev) {
    const c = this.nat.netBg, me = String(c.me).toLowerCase(), cr = crypto.webcrypto.subtle, { schnorr, sha256, hexToBytes, bytesToHex } = this.l, raw = Buffer.from(ev.content, 'base64');
    for (const x of c.contacts) {
      const k = await cr.importKey('raw', hexToBytes(x.kraw), 'AES-GCM', false, ['encrypt', 'decrypt']); let o;
      try { o = JSON.parse(Buffer.from(await cr.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: Buffer.from('NEXO-NET|' + x.nx + '|' + me) }, k, raw.subarray(12))).toString()); } catch (e) { continue; }
      for (const n of (o.pp || [o]).map((y) => y.n).filter(Boolean)) {
        const ak = (this.nat.ackKeys || new Map()).get(x.nx), p = { v: 1, type: 'ack', msgId: n, from: me, ts: Date.now() }; if (!ak) continue;
        p.a = crypto.createHmac('sha256', ak).update('nexo-ack|ack|' + n + '|' + me + '|' + x.nx).digest().subarray(0, 12).toString('base64');
        const iv = crypto.randomBytes(12), b = Buffer.concat([iv, Buffer.from(await cr.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('NEXO-NET|' + me + '|' + x.nx) }, k, Buffer.from(JSON.stringify({ t: Date.now(), w: 0, p: JSON.stringify(p) }))))]).toString('base64');
        const sk = crypto.randomBytes(32), at = Math.floor(Date.now() / 1000), tags = [['p', bytesToHex(schnorr.getPublicKey(this.sk(x.kraw, x.nx, 0)))], ['expiration', String(at + 604800)]], pubkey = bytesToHex(schnorr.getPublicKey(sk)), id = sha256(Buffer.from(JSON.stringify([0, pubkey, at, 1059, tags, b])));
        if (await this.publica({ id: bytesToHex(id), pubkey, created_at: at, kind: 1059, tags, content: b, sig: bytesToHex(schnorr.sign(id, sk)) })) { this.acusadas++; (this.dadas[x.nx] = this.dadas[x.nx] || []).push(n); }
      }
    }
  }
  estado() { return { corre: this.corre, listos: this.listos.size, urls: Array.from(this.listos).map((u) => u + '?p=B'), llamada: false }; } // la app conoce sus relés con ?p=B
  dice() { if (MIDE !== 'antes') this.nat.emit('onNetBgEscucha', this.estado()); }
  async arranca() {
    this.corre = true; this.tags = await this.etiquetas(); for (const u of this.urls) this.oye(u);
  }
  oye(u) {
    const tags = this.tags, desde = Math.floor(Date.now() / 1000) - 60;
    {
      const ws = new WebSocket(u + '?p=tel'); this.ws.set(u, ws);
      ws.on('open', () => ws.send(JSON.stringify(['REQ', 'nexobg', { kinds: [1059], '#p': tags, since: desde }])));
      ws.on('message', (m) => { const j = JSON.parse(String(m)); this.hasta[u + '?p=B'] = Date.now(); if (j[0] === 'EOSE') { this.listos.add(u); this.dice(); } if (j[0] === 'EVENT') this.guarda(j[2]); if (j[0] === 'OK' && j[2] && this.ok.has(j[1])) { this.ok.get(j[1])(); this.ok.delete(j[1]); } });
      ws.on('close', () => { if (this.listos.delete(u)) this.dice(); }); ws.on('error', () => {});
    }
  }
  guarda(ev) {
    if (this.vistos.has(ev.id)) return; this.vistos.add(ev.id);
    (this.nat.netBgInbox = this.nat.netBgInbox || []).push(JSON.stringify(ev).slice(0, -1) + ',"_rx":' + Date.now() + '}');
    this.acusa(ev).catch((e) => logs.push('ACUSA ' + (e && e.stack)));
    if (this.suelta && !this.t) this.t = setTimeout(() => { this.t = null; if (this.suelta) this.nat.emit('onNetBgNuevo', {}); }, 500);
  }
  sordo(u) { const w = this.ws.get(u); this.ws.delete(u); w.close(); } // un relé que deja de oír
  para() { this.corre = false; this.suelta = false; this.ws.forEach((w) => w.close()); this.listos.clear(); this.dice(); }
}

(async () => {
  const r = { prueba: 'relevodos' }, rel = [new NostrRelay(), new NostrRelay(), new NostrRelay()], urls = []; for (const x of rel) urls.push(await x.start());
  // Lo que cuesta: conexiones abiertas y bytes, de la app de B y de su teléfono (cada uno entra con su dirección)
  const m = { app: { con: 0, b: 0 }, tel: { con: 0, b: 0 } }, viva = { app: new Set(), tel: new Set() }, por = {}, nota = (q, d, x) => { if (q !== 'app') return; let k = '?'; try { const j = JSON.parse(String(x)), e = j.find((y) => y && y.kind); k = j[0] + (e ? ' ' + e.kind : ''); } catch (e) {} k = d + ' ' + k; const t = por[k] = por[k] || [0, 0]; t[0]++; t[1] += String(x).length; };
  rel.forEach((x) => x.wss.on('connection', (ws, req) => {
    const q = /p=tel/.test(req.url) ? 'tel' : /p=B/.test(req.url) ? 'app' : ''; if (!q) return;
    m[q].con++; viva[q].add(ws); ws.on('close', () => viva[q].delete(ws)); ws.on('message', (d) => { m[q].b += d.length; nota(q, 'sale', d); }); const s = ws.send; ws.send = function (d) { m[q].b += String(d).length; nota(q, 'entra', d); return s.apply(this, arguments); };
  }));
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const con = (u, n) => u + '?p=' + n, tel = new Escucha(nB, urls);
  const boot = async (name, native) => {
    native.listeners = new Map(); const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' [' + name + '] ' + l + ': ' + a.map(String).join(' ').substring(0, 260))));
    const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc, beforeParse(win) {
      win.NEXO_NET_RELAYS = urls.map((u) => con(u, name)); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); const pl = native.plugin();
      if (name === 'B' && MIDE !== 'antes') pl.netBgEscucha = async (a) => { tel.suelta = !!(a && a.suelta) && tel.corre; return tel.estado(); };
      if (name === 'B' && MIDE !== 'antes') pl.netBgPublica = async (a) => { const ok = await tel.publica(JSON.parse(a.ev)); if (ok) tel.publicadas++; return { ok }; };
      if (name === 'B') { const da = pl.netBgDrain; pl.netBgDrain = async (a) => { const x = Object.assign(await da(a), { oido: Object.assign({}, tel.hasta) }, MIDE === 'antes' ? {} : { acuses: tel.dadas }); if (MIDE !== 'antes') tel.dadas = {}; return x; }; } // F-215: hasta dónde oyó cada relé
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
      if (!MIDE) { const st = win.setTimeout; win.setTimeout = function (f, ms, ...a) { return st.call(win, f, ms === 30000 && /_oidaSuelta/.test(String(f)) ? 1500 : ms, ...a); }; } // el plazo de calma, corto
    } });
    const win = dom.window; await espera(() => win.NEXO && win.NEXO.initialized, 15000); await sleep(800); return { win };
  };
  const A = await boot('A', nA), B = await boot('B', nB), net = B.win.bleInterface.net, idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const fila = (p, n) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === n);
  const abre = async (p, n) => { await espera(() => fila(p, n), 20000); click(p.win, fila(p, n)); await sleep(400); };
  const escribe = (p, t) => { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); };
  A.win.bleInterface.togglePanel(); let boton = null;
  const buscaB = () => { const x = Array.from(A.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === 'B'); boton = x && x.querySelector('button'); if (!boton && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); return boton; };
  if (!await espera(buscaB, 40000)) throw new Error('no empareja'); click(A.win, boton); await sleep(2000); A.win.bleInterface.togglePanel();
  await abre(A, 'B'); escribe(A, 'hola B'); await sleep(1500); await abre(B, 'A'); escribe(B, 'hola A'); await sleep(1500); radio.block(nA, nB);
  A.win.bleInterface.net.tick(); net.tick(); if (!await espera(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000)) throw new Error('sin internet entre los dos');
  const enB = async () => (await B.win.vaultLoadMessages(idA)).filter((x) => !x._own), enA = async () => (await A.win.vaultLoadMessages(idB)).filter((x) => x._own);
  const llegan = async (l) => { const v = await enB(); return l.every((t) => v.some((x) => String(x.content).trim() === t)); }, conVV = async (l) => { const v = await enA(); return l.every((t) => v.some((x) => String(x.content).trim() === t && /delivered|read/.test(x.status))); };
  const ve = (v) => { const d = B.win.document; Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(d, 'hidden', { configurable: true, get: () => v === 'hidden' }); d.dispatchEvent(new B.win.Event('visibilitychange')); };
  // El Bluetooth ya se cortó del todo para los dos (si no, el primer texto sale por el enlace muerto y espera su reintento: no es del relevo)
  await espera(() => logs.some((l) => /\[A\].*CAMINO.*ble→/.test(l)), 15000); escribe(A, 'por internet'); if (!await espera(() => llegan(['por internet']), 45000)) throw new Error('no llega por internet'); await espera(() => conVV(['por internet']), 20000);
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); ve('hidden');

  if (MIDE) {
    // Oculta MIDE_SEG con 4 textos al principio: los minutos en que oyen los dos, conexiones y KB de cada uno
    const seg = Number(process.env.MIDE_SEG) || 180; await tel.arranca(); await espera(() => tel.listos.size === 3, 5000); const a0 = JSON.parse(JSON.stringify(m)); let doble = 0, tot = 0; const abiertas = viva.app.size;
    const reloj = setInterval(() => { tot++; if (viva.app.size && viva.tel.size) doble++; }, 500);
    if (process.env.MIDE_CADA) { // charla lenta: 10 textos, uno cada tanto, tras los 30 s de espera
      await sleep(40000); const x0 = JSON.parse(JSON.stringify(m)), l = []; for (let i = 0; i < 10; i++) { l.push('cada ' + i); escribe(A, 'cada ' + i); await sleep(Number(process.env.MIDE_CADA) * 1000); } clearInterval(reloj); const llega = await llegan(l), vv = await conVV(l);
      di({ modo: MIDE, cada_s: Number(process.env.MIDE_CADA), textos: 10, kb_app: +((m.app.b - x0.app.b) / 1024).toFixed(1), conexiones_nuevas_app: m.app.con - x0.app.con, conexiones_app_al_final: viva.app.size, kb_telefono: +((m.tel.b - x0.tel.b) / 1024).toFixed(1), llegaron: llega, con_vv: vv }); console.log('RELEVODOS ' + JSON.stringify({ resultado: llega && vv ? 'OK' : 'FALLO' })); fs.writeFileSync(SAL, logs.join('\n')); process.exit(0);
    }
    for (let i = 0; i < 4; i++) { escribe(A, 'mide ' + i); await sleep(2000); }
    const foto = () => ({ b: m.app.b, con: m.app.con }), kb = (q) => +((m[q].b - a0[q].b) / 1024).toFixed(1), va = (x, y) => ({ kb: +((y.b - x.b) / 1024).toFixed(1), conexiones: y.con - x.con });
    await sleep(37000); const c0 = foto(); await sleep(seg * 1000 - 80000); const c1 = foto(), p1 = JSON.parse(JSON.stringify(por)); escribe(A, 'mide suelto'); await sleep(35000); const c2 = foto(); clearInterval(reloj); // calma de seg − 80 s; luego un texto solo y sus 35 s
    di({ modo: MIDE, seg, doble_escucha_pct: Math.round(100 * doble / tot), doble_escucha_s: doble / 2, conexiones_app_al_ocultarse: abiertas, conexiones_app_al_final: viva.app.size, conexiones_nuevas_app: m.app.con - a0.app.con, kb_app: kb('app'), calma: va(c0, c1), un_texto_en_calma: va(c1, c2), un_texto_por: Object.fromEntries(Object.entries(por).map(([k, t]) => [k, [t[0] - (p1[k] || [0])[0], +((t[1] - (p1[k] || [0, 0])[1]) / 1024).toFixed(1)]]).filter((x) => x[1][0])), kb_telefono: kb('tel'), llegaron: await llegan(['mide 0', 'mide 1', 'mide 2', 'mide 3', 'mide suelto']) }); console.log('RELEVODOS ' + JSON.stringify({ resultado: 'OK' }));
    fs.writeFileSync(SAL, logs.join('\n')); process.exit(0);
  }

  let cero = 0; const mira = setInterval(() => { if (viva.app.size === 0) cero++; }, 50), textos = [];
  for (let i = 0; i < 14; i++) { const t = 'cambio ' + i; textos.push(t); escribe(A, t); if (i === 2) await tel.arranca(); await sleep(350); }
  r.T2_llegan_s = await espera(() => llegan(textos), 20000); r.T2_vv_s = await espera(() => conVV(textos), 30000);
  r.T1_suelta = !!(await espera(() => viva.app.size === 0, 20000)) && !!net._oida; clearInterval(mira); r.veces_a_cero = cero > 0;
  // el primer anuncio de rutas tras quedarse sin Bluetooth sí sale (y reabre una vez): se espera a que haya salido
  r.anunciado_s = await espera(() => { const y = B.win.bleInterface, m = (y.relay || {})._adNet; return m && m.size > 0 && Array.from(m.values()).every((x) => !x.n && x.at > 0 && /^net/i.test(x.dev)); }, 45000); await sleep(500); await espera(() => viva.app.size === 0, 20000);
  const n5 = logs.length, reabre = () => logs.slice(n5).filter((l) => /\[B\].*(La app vuelve a escuchar|caído|→ninguno)/.test(l)); await sleep(32000); r.T5_calma = reabre().map((l) => l.slice(0, 160));
  r.T3_pasos = []; const eraSuelta = viva.app.size === 0, con3 = m.app.con; escribe(A, 'con la app suelta'); r.T3_pasos.push(eraSuelta, await espera(() => llegan(['con la app suelta']), 10000), await espera(() => conVV(['con la app suelta']), 15000));
  await sleep(1500); r.T3_sin_reabrir = m.app.con - con3; const pub3 = tel.publicadas; B.win.bleInterface.sendChatMessage(idA, JSON.stringify({ type: 'nexo_msg', id: 'resp1', content: 'respuesta' }), 'msg_resp1').catch(() => {}); // desde el aviso
  r.T3_responde = [await espera(() => tel.publicadas > pub3, 10000), m.app.con - con3 === 0]; r.T3_acusadas = tel.acusadas;
  await espera(() => viva.app.size === 0, 20000); r.T3_pasos.push(viva.app.size === 0);
  const datos = Buffer.alloc(120000, 7); click(A.win, A.win.document.querySelector('.attach-menu-item[data-type="file"]')); const f = Array.from(A.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(f, 'files', { configurable: true, value: [new A.win.File([datos], 'cosa.bin', { type: 'application/octet-stream' })] }); f.dispatchEvent(new A.win.Event('change'));
  r.T3_pasos.push(await espera(async () => (await enB()).some((x) => x.attachmentType === 'file' && (x.attachmentRef || x.attachmentPayload)), 40000), B.win.document.visibilityState === 'hidden');
  // T6: A solo puede publicar en el tercero, justo el que el teléfono de B dejó de oír
  const s6 = await espera(() => viva.app.size === 0, 20000), con6 = m.app.con; [0, 1].forEach((i) => rel[i].rejectTag('A', 'rate-limited: despacio')); tel.sordo(urls[2]); escribe(A, 'en el hueco');
  const uno6 = await espera(() => viva.app.size === 1, 15000), hueco = await espera(() => llegan(['en el hueco']), 20000), quien = Array.from(rel[2].wss.clients).filter((x) => viva.app.has(x)).length; escribe(A, 'por el tercero');
  const vivo6 = await espera(() => llegan(['por el tercero']), 20000), vv6 = await espera(() => conVV(['en el hueco', 'por el tercero']), 30000), solo6 = m.app.con - con6; 
  tel.oye(urls[2]); const cero6 = await espera(() => viva.app.size === 0, 20000); [0, 1].forEach((i) => rel[i].acceptTag('A')); r.T6_pasos = [!!s6, uno6, hueco, quien === 1, vivo6, vv6, solo6 === 1, cero6]; r.T6_conexiones = solo6;
  const s4 = await espera(() => viva.app.size === 0, 20000); tel.para(); r.T4_reabre_s = await espera(() => net._openCount() === 3, 10000); escribe(A, 'sin el telefono'); r.T4_pasos = [!!s4, !!r.T4_reabre_s, await espera(() => llegan(['sin el telefono']), 15000)];
  const v = await enB(), todos = textos.concat(['con la app suelta', 'sin el telefono', 'en el hueco', 'por el tercero']); r.una_vez = todos.every((t) => v.filter((x) => String(x.content).trim() === t).length === 1);
  const ok = r.T1_suelta && r.T2_llegan_s && r.T2_vv_s && r.una_vez && r.T3_pasos.every(Boolean) && r.T3_sin_reabrir === 0 && r.T3_responde.every(Boolean) && r.T4_pasos.every(Boolean) && r.T6_pasos.every(Boolean) && !r.T5_calma.length;
  r.resultado = ok ? 'OK' : 'FALLO'; console.log('RELEVODOS ' + JSON.stringify(r)); fs.writeFileSync(SAL, logs.join('\n')); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('RELEVODOS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); fs.writeFileSync(SAL, logs.join('\n')); process.exit(1); });
