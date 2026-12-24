// D-10 (dueño 24-12): mientras el contacto escribe, un pulpito teclea junto a su nombre. Chromium real a 360×640.
//  P1 al llegar «está escribiendo» se ve entero, con su etiqueta, dentro de la cabecera, a la derecha del nombre y sin pisar los botones
//  P2 nombre largo (y con letra al 130 %): el nombre se acomoda y tampoco se pisan; al quitarse, el nombre recupera su sitio
//  P3 se mueve a 20 cuadros/s como mucho · P4 sin mirarlo (app tapada, chat cerrado o ya no escribe) no se mueve
//  P5 con «menos movimiento» sale quieto · P6 ojos huecos: se ve el fondo, también en modo sol
// Uso: node pulpito.js <dir_build>     (PULPITO_SHOTS=<carpeta>: capturas)
'use strict';
const fs = require('fs'), path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x640';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist'), shots = process.env.PULPITO_SHOTS || '';
const r = { prueba: 'pulpito' }, logs = [], NX = 'nxcabcht01', NL = 'nxcabcht02', LARGO = 'Maximiliano Montenegro Villaseñor';
(async () => {
  const browser = await PW.chromium.launch(), now = Date.now(), radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, noTor: true });
  radio.add(nA); nA.load();
  const c = (id, name) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 86400000, lastSeen: 0, online: false, unreadCount: 0, lastMessage: 'Hola', lastMessageAt: now - 60000 });
  nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [c(NX, 'Ana'), c(NL, LARGO)], savedAt: now }));
  const { page: A } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Beto' });
  const ev = (f, a) => A.evaluate(f, a), hasta = async (f, a, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 5000)) { if (await ev(f, a)) return true; await sleep(80); } return false; };
  await hasta(() => typeof window.NEXO_vivaLlega === 'function' && window.bleInterface, null, 20000);
  await ev(() => ['nexo-bat-overlay', 'nexo-welcome-overlay'].forEach((id) => { const o = document.getElementById(id); if (o) o.remove(); }));
  // lo que llega del contacto por el canal sellado: contesta a mi pregunta (se aprende su reloj) y luego «está escribiendo»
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
    return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height, hT: h.top, hB: h.bottom, fin: n.left + (parseFloat(cs.paddingLeft) || 0) + txt, bot: Math.min.apply(null, bot.concat([innerWidth])), corta: nm.scrollHeight > nm.clientHeight + 2, label: e.getAttribute('aria-label'), rol: e.getAttribute('role'), nombreAncho: n.width };
  });
  const cabe = (g) => !!g && g.w >= 38 && g.h >= 36 && g.l >= g.fin + 3 && g.r <= g.bot - 2 && g.t >= g.hT - 0.5 && g.b <= g.hB + 0.5 && !g.corta;
  const foto = async (n) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await A.screenshot({ path: path.join(shots, n + '.png') }); } };
  // cuántas veces se redibuja en `ms`
  const cuadros = (ms) => ev((m) => new Promise((ok) => { const e = document.getElementById('nx-pulpito'); let n = 0, u = ''; if (!e) { ok(-1); return; } const fin = performance.now() + m; (function l() { const x = e.innerHTML; if (x !== u) { if (u) n++; u = x; } if (performance.now() < fin) requestAnimationFrame(l); else ok(n); })(); }), ms);

  // P1
  await abre(NX); await escribe(NX);
  r.P1_se_ve = await espera(true); r.geo = await geo(); await foto('1_escribiendo');
  r.P1_en_su_sitio = cabe(r.geo); r.P1_etiqueta = !!r.geo && r.geo.label === 'escribiendo…' && r.geo.rol === 'img';
  // P3
  const n = await cuadros(2000); r.cuadros_s = n / 2; r.P3_ritmo = n >= 12 && n <= 41;
  // P6: en el centro de cada ojo se ve el fondo de la cabecera (el color de un punto vacío al lado)
  const ojos = async () => { const png = (await A.screenshot()).toString('base64'); return ev(async (b64) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const x = cv.getContext('2d'); x.drawImage(im, 0, 0);
    const k = im.width / innerWidth, e = document.getElementById('nx-pulpito').getBoundingClientRect(), cuerpo = document.querySelector('#nx-pulpito path');
    const px = (X, Y) => Array.from(x.getImageData(Math.round(X * k), Math.round(Y * k), 1, 1).data).slice(0, 3), fondo = px(e.left - 3, e.top + 2), m = cuerpo.getScreenCTM(); let huecos = 0, lleno = 0;
    for (const [cx, cy] of [[185, 125], [231, 115]]) { const p = new DOMPoint(cx, cy); let q = null; // el hueco se mueve con la cabeza: se busca cerca de su sitio
      for (let dx = -26; dx <= 26 && !q; dx += 2) for (let dy = -14; dy <= 46 && !q; dy += 2) { const P = new DOMPoint(p.x + dx, p.y + dy); if (!cuerpo.isPointInFill(P) && [[-30, 0], [30, 0], [0, -30], [0, 30]].every(([a, b]) => cuerpo.isPointInFill(new DOMPoint(P.x + a, P.y + b)))) q = P.matrixTransform(m); }
      if (q && px(q.x, q.y).every((v, i) => Math.abs(v - fondo[i]) < 40)) huecos++; }
    const c1 = new DOMPoint(205, 60).matrixTransform(m), cc = px(c1.x, c1.y); lleno = cc.some((v, i) => Math.abs(v - fondo[i]) > 60) ? 1 : 0; return { huecos, lleno, fondo, cc }; }, png); };
  await A.emulateMedia({ reducedMotion: 'reduce' }); await seFue(NX); await espera(false); await escribe(NX); await espera(true);
  // P5
  r.P5_quieto = (await cuadros(700)) === 0; r.ojos = await ojos(); r.P6_ojos = r.ojos.huecos === 2 && r.ojos.lleno === 1;
  await ev(() => document.documentElement.classList.add('nx-sol')); await sleep(600); r.ojos_sol = await ojos(); await foto('3_modo_sol'); r.P6_sol = r.ojos_sol.huecos === 2 && r.ojos_sol.lleno === 1;
  await ev(() => document.documentElement.classList.remove('nx-sol')); await A.emulateMedia({ reducedMotion: 'no-preference' });
  // P4
  await seFue(NX); r.P4_se_quita = await espera(false); await sleep(350); r.P4_quitado_quieto = (await cuadros(500)) === 0;
  await escribe(NX); await espera(true); const tapa = (v) => ev((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => x === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await tapa('hidden'); await sleep(150); r.P4_tapada_quieto = (await cuadros(500)) === 0;
  await tapa('visible'); await escribe(NX); await sleep(150); r.P4_al_volver_sigue = (await cuadros(500)) > 3;
  await ev(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }))); await hasta(() => !document.body.classList.contains('chat-view-active')); await sleep(150); r.P4_chat_cerrado_quieto = (await cuadros(500)) === 0;
  // P2
  await abre(NL); const antes = await ev(() => document.getElementById('chat-contact-name').getBoundingClientRect().width);
  r.P2_no_es_del_otro = !(await visible()); await escribe(NL); await espera(true); await sleep(400); r.geo_largo = await geo(); await foto('2_nombre_largo'); r.P2_largo = cabe(r.geo_largo);
  await ev(() => { const s = document.createElement('style'); s.id = 'x13'; s.textContent = '#chat-contact-name{font-size:22px!important}'; document.head.appendChild(s); window.dispatchEvent(new Event('resize')); }); await sleep(500); r.geo_grande = await geo(); r.P2_letra_grande = cabe(r.geo_grande);
  await ev(() => { document.getElementById('x13').remove(); }); await seFue(NL); await espera(false); await sleep(400);
  r.P2_recupera = Math.abs((await ev(() => document.getElementById('chat-contact-name').getBoundingClientRect().width)) - antes) < 1;
  r.errores = logs.filter((l) => /PAGEERROR|TypeError|is not a function/.test(l)).slice(0, 5);
  r.fallos = Object.keys(r).filter((k) => /^P\d/.test(k) && r[k] !== true); r.resultado = r.fallos.length || r.errores.length ? 'FALLO' : 'OK';
  console.log('PULPITO ' + JSON.stringify(r)); await browser.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PULPITO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) }))); process.exit(1); });
