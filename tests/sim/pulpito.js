// D-10 (dueño 24-12): mientras el contacto escribe, un pulpito teclea junto a su nombre. Dos teléfonos en Chromium real a 360×640,
// emparejados por Bluetooth: B escribe de verdad en su caja.
//  P1 al llegar «está escribiendo» se ve entero, con su etiqueta, dentro de la cabecera, a la derecha del nombre y sin pisar los botones ni lo de debajo del nombre
//  P2 nombre largo (y con letra al 130 %): va entre la foto y el nombre, sin taparlos, y el nombre no se encoge ni se mueve
//  P3 se mueve a 20 cuadros/s como mucho · P4 sin mirarlo (app tapada, chat cerrado o ya no escribe) no se mueve
//  P5 con «menos movimiento» sale quieto · P6 ojos huecos: se ve el fondo, también en modo sol
// Uso: node pulpito.js <dir_build>     (PULPITO_SHOTS=<carpeta>: capturas)
'use strict';
const fs = require('fs'), path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x640';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist'), shots = process.env.PULPITO_SHOTS || '';
const r = { prueba: 'pulpito' }, logs = [], NL = 'nxcabcht02', LARGO = 'Maximiliano Montenegro Villaseñor';
(async () => {
  const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
  const browser = await PW.chromium.launch(), now = Date.now(), radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const c = (id, name) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 86400000, lastSeen: 0, online: false, unreadCount: 0, lastMessage: 'Hola', lastMessageAt: now - 60000 });
  nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [c(NL, 'Otro')], savedAt: now }));
  const [{ page: A }, { page: B }] = await Promise.all([bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' }), bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' })]);
  const ev = (f, a) => A.evaluate(f, a), hasta = async (f, a, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 5000)) { if (await ev(f, a)) return true; await sleep(80); } return false; };
  await hasta(() => typeof window.NEXO_vivaLlega === 'function' && window.bleInterface, null, 20000);
  for (const p of [A, B]) await p.evaluate(() => ['nexo-bat-overlay', 'nexo-welcome-overlay'].forEach((id) => { const o = document.getElementById(id); if (o) o.remove(); }));
  // emparejar: A busca y agrega a B; B acepta
  await ev(() => window.bleInterface.togglePanel());
  if (!(await hasta(() => { const b = document.querySelector('#ble-new-device > div button'); if (b) { b.click(); return true; } if (!window.bleInterface.isScanning) document.getElementById('ble-scan-btn').click(); return false; }, null, 40000))) throw new Error('no empareja');
  await sleep(1500); await ev(() => window.bleInterface.togglePanel());
  const [idA, NX] = await Promise.all([A, B].map((p) => p.evaluate(() => window.bleInterface.localNexoId.toLowerCase())));
  { const t0 = Date.now(); while (Date.now() - t0 < 20000 && !(await B.evaluate((id) => { const b = document.querySelector('.nx-req-ok, [data-act="acc"], .req-ok'); if (b) b.click(); return (window.vaultLoadContacts() || []).some((x) => String(x.nexoId).toLowerCase() === id && x.name); }, idA))) await sleep(200); }
  await B.evaluate((id) => window.bleInterface.openChat(id), idA);
  await ev(() => ['nexo-bat-overlay', 'nexo-welcome-overlay'].forEach((id) => { const o = document.getElementById(id); if (o) o.remove(); }));
  // la primera vez, B escribe en su caja; después (ya aprendido su reloj), lo mismo que llega por el canal sellado
  const escribe = (nx) => ev((n) => window.NEXO_vivaLlega(n, { e: 1 }, Date.now()), nx), seFue = (nx) => ev((n) => window.NEXO_vivaLlega(n, { v: 0 }, Date.now()), nx);
  const visible = () => ev(() => { const e = document.getElementById('nx-pulpito'); return !!e && e.classList.contains('on') && Number(getComputedStyle(e).opacity) > 0.98; });
  const espera = async (v) => { const t0 = Date.now(); while (Date.now() - t0 < 5000) { if ((await visible()) === v) return true; await sleep(60); } return false; };
  const abre = async (nx) => { await ev((n) => window.bleInterface.openChat(n).catch(() => {}), nx); await hasta(() => document.body.classList.contains('chat-view-active')); await sleep(900); };
  const geo = () => ev(() => {
    const e = document.getElementById('nx-pulpito'), nm = document.getElementById('chat-contact-name'); if (!e) return null;
    const b = e.getBoundingClientRect(), h = document.getElementById('chat-header').getBoundingClientRect(), n = nm.getBoundingClientRect(), cs = getComputedStyle(nm);
    const cv = document.createElement('canvas').getContext('2d'); cv.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    const ancho = n.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0), txt = Math.min(cv.measureText(nm.value).width, ancho);
    const bot = Array.from(document.getElementById('chat-head-actions').children).map((x) => x.getBoundingClientRect()).filter((x) => x.width > 0).map((x) => x.left);
    const rg = document.createRange(); rg.selectNodeContents(document.getElementById('chat-contact-subtitle')); const abajo = rg.getBoundingClientRect().right;
    return { abajo, l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height, hT: h.top, hB: h.bottom, foto: document.getElementById('chat-contact-avatar').getBoundingClientRect().right, ini: n.left + (parseFloat(cs.paddingLeft) || 0), camino: Number((getComputedStyle(document.getElementById('chat-via-ico') || document.body)).opacity) > 0.02 && !!document.getElementById('chat-via-ico'), fin: n.left + (parseFloat(cs.paddingLeft) || 0) + txt, bot: Math.min.apply(null, bot.concat([innerWidth])), label: e.getAttribute('aria-label'), rol: e.getAttribute('role'), nombre: [n.left, n.width, cs.fontSize].join() };
  });
  const cabe = (g) => !!g && g.w >= 22 && g.w <= 26 && g.h >= 21 /* más chico: dueño 26-12 */ && ((g.l >= g.fin + 3 && g.l >= g.abajo + 3 && g.r <= g.bot - 2) || (g.l >= g.foto && g.r <= g.ini + 1 && !g.camino)) && g.t >= g.hT - 0.5 && g.b <= g.hB + 0.5;
  const foto = async (n) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await A.addStyleTag({ content: '#perm-error-toast,.info-toast{display:none!important}' }); await ev(() => Array.from(document.querySelectorAll('body *')).filter((e) => /aceptó tu/.test(e.textContent) && getComputedStyle(e).position === 'fixed').forEach((e) => e.style.setProperty('display', 'none', 'important'))); await sleep(200); await A.screenshot({ path: path.join(shots, n + '.png') }); } };
  // cuántas veces se redibuja en `ms`
  const cuadros = (ms) => ev((m) => new Promise((ok) => { const e = document.getElementById('nx-pulpito'); let n = 0, u = ''; if (!e) { ok(-1); return; } const fin = performance.now() + m; (function l() { const x = e.innerHTML; if (x !== u) { if (u) n++; u = x; } if (performance.now() < fin) requestAnimationFrame(l); else ok(n); })(); }), ms);

  // P1
  await abre(NX); r.en_linea = await hasta(() => document.getElementById('chat-contact-subtitle').textContent === 'en línea', null, 25000);
  await B.evaluate(() => { const i = document.getElementById('message-input'); i.value = 'hol'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  r.P1_se_ve = await espera(true); r.geo = await geo(); await foto('1_escribiendo');
  r.P1_en_su_sitio = cabe(r.geo); r.P1_etiqueta = !!r.geo && r.geo.label === 'escribiendo…' && r.geo.rol === 'img'; r.P1_abajo_sigue = (await ev(() => document.getElementById('chat-contact-subtitle').textContent)) === 'en línea';
  // P3
  const n = await cuadros(2000); r.cuadros_s = n / 2; r.P3_ritmo = n >= 12 && n <= 41;
  r.P7_para = await espera(false); // F-204: B dejó de escribir; su «ya no» llega antes de seguir (si no, borraría el de mentira de abajo)
  // P6: en el centro de cada ojo se ve el fondo de la cabecera (el color de un punto vacío al lado)
  const ojos = async () => { const png = (await A.screenshot()).toString('base64'); return ev(async (b64) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const x = cv.getContext('2d'); x.drawImage(im, 0, 0);
    const k = im.width / innerWidth, e = document.getElementById('nx-pulpito').getBoundingClientRect(), cuerpo = document.querySelector('#nx-pulpito path');
    const px = (X, Y) => Array.from(x.getImageData(Math.round(X * k), Math.round(Y * k), 1, 1).data).slice(0, 3), fondo = px(e.left - 3, e.top + 2), m = cuerpo.getScreenCTM(); let huecos = 0, lleno = 0;
    // hueco redondo rodeado de cuerpo por los cuatro lados (los ojos); se cuenta cada uno una vez
    const dentro = (a, b) => cuerpo.isPointInFill(new DOMPoint(a, b)), vistos = []; let cc = null;
    for (let Y = 70; Y < 230; Y += 5) for (let X = 110; X < 290; X += 5) {
      if (dentro(X, Y)) { if (!cc && [[-14, 0], [14, 0], [0, -14], [0, 14]].every(([a, b]) => dentro(X + a, Y + b))) { const q = new DOMPoint(X, Y).matrixTransform(m); cc = px(q.x, q.y); lleno = cc.some((v, i) => Math.abs(v - fondo[i]) > 60) ? 1 : 0; } continue; }
      if (vistos.some(([a, b]) => Math.hypot(a - X, b - Y) < 34) || ![[-8, 0], [8, 0], [0, -8], [0, 8]].every(([a, b]) => !dentro(X + a, Y + b)) || ![[-30, 0], [30, 0], [0, -30], [0, 30]].every(([a, b]) => dentro(X + a, Y + b))) continue;
      const q = new DOMPoint(X, Y).matrixTransform(m); vistos.push([X, Y]); if (px(q.x, q.y).every((v, i) => Math.abs(v - fondo[i]) < 60)) huecos++;
    }
    return { huecos, lleno, fondo, cc }; }, png); };
  await A.emulateMedia({ reducedMotion: 'reduce' }); await seFue(NX); await espera(false); await escribe(NX); await espera(true);
  // P5
  r.P5_quieto = (await cuadros(700)) === 0; r.ojos = await ojos(); r.P6_ojos = r.ojos.huecos === 2 && r.ojos.lleno === 1;
  await ev(() => window.__nexoSol.setModoSol('claro')); await sleep(600); r.ojos_sol = await ojos(); await foto('3_modo_sol'); r.P6_sol = r.ojos_sol.huecos === 2 && r.ojos_sol.lleno === 1;
  await ev(() => window.__nexoSol.setModoSol('oscuro')); await A.emulateMedia({ reducedMotion: 'no-preference' });
  // P4
  await seFue(NX); r.P4_se_quita = await espera(false); await sleep(350); r.P4_quitado_quieto = (await cuadros(500)) === 0;
  await escribe(NX); await espera(true); const tapa = (v) => ev((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => x === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await tapa('hidden'); await sleep(150); r.P4_tapada_quieto = (await cuadros(500)) === 0;
  await tapa('visible'); await escribe(NX); await sleep(150); r.P4_al_volver_sigue = (await cuadros(500)) > 3;
  await ev(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }))); await hasta(() => !document.body.classList.contains('chat-view-active')); await sleep(150); r.P4_chat_cerrado_quieto = (await cuadros(500)) === 0;
  // P2
  await escribe(NX); await abre(NL); r.P2_no_es_del_otro = !(await visible());
  await ev(([n, l]) => { const x = window.vaultLoadContacts().find((y) => String(y.nexoId).toLowerCase() === n); x.name = l; window.vaultSaveContacts && window.vaultSaveContacts(window.vaultLoadContacts()); }, [NX, LARGO]);
  await seFue(NX); await abre(NX); r.nombre = await ev(() => document.getElementById('chat-contact-name').value); const sitio = () => ev(() => { const e = document.getElementById('chat-contact-name'), n = e.getBoundingClientRect(); return [n.left, n.width, getComputedStyle(e).fontSize].join(); }), antes = await sitio();
  await escribe(NX); await espera(true); await sleep(700); r.geo_largo = await geo(); r.P2_no_se_mueve = r.geo_largo.nombre === antes; await foto('2_nombre_largo'); r.P2_largo = r.nombre === LARGO && cabe(r.geo_largo);
  await ev(() => { const s = document.createElement('style'); s.id = 'x13'; s.textContent = '#chat-contact-name{font-size:22px!important}'; document.head.appendChild(s); window.dispatchEvent(new Event('resize')); }); await sleep(500); r.geo_grande = await geo(); r.P2_letra_grande = cabe(r.geo_grande);
  await ev(() => { document.getElementById('x13').remove(); }); await seFue(NX); await espera(false); await sleep(400);
  r.P2_recupera = (await sitio()) === antes;
  r.errores = logs.filter((l) => /PAGEERROR|TypeError|is not a function/.test(l)).slice(0, 5);
  r.fallos = Object.keys(r).filter((k) => /^P\d/.test(k) && r[k] !== true); r.resultado = r.fallos.length || r.errores.length ? 'FALLO' : 'OK';
  console.log('PULPITO ' + JSON.stringify(r)); await browser.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PULPITO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) }))); process.exit(1); });
