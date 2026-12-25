// D-15 parte 1 (dueño 24-12: «el regreso a la pantalla anterior»): deslizar el dedo desde el borde izquierdo regresa a la pantalla
// anterior en TODAS las pantallas, no solo dentro de un chat (los teléfonos con los tres botones no tienen el gesto de Android).
// Chromium real a 360x640 con toques de verdad (CDP):
//  P_*  cada pantalla: la pantalla sigue al dedo; un desliz corto la deja como estaba; uno entero la cierra, y SOLO a ella (el chat de
//       debajo sigue abierto y, si había dos capas, la de abajo también).
//  C    el consejo de una vez de Estados se quita al momento al abrirse la pantalla.
//  A    el «atrás» de Android que llega durante la animación no cierra otra capa; si Android se queda el gesto (touchcancel), nada se cierra.
//  N    no estorba: responder deslizando un mensaje, el lienzo de un juego, una barra de arrastre, la foto anterior del visor, dos dedos
//       ni un gesto que baja; y con el bloqueo encima no se cierra lo de debajo.
//  B    el «atrás» de Android también cierra las capas que antes dejaba (cerraba lo de debajo): encuesta, QR, agradecimientos…
// Uso: node deslizaratras.js <dir_build>      (DESLIZAR_SHOTS=<carpeta>: capturas a medio gesto)
'use strict';
const fs = require('fs');
const path = require('path');
process.env.SHOTS_VIEWPORT = '360x640';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const dist = path.join(buildDir, 'dist');
const shots = process.env.DESLIZAR_SHOTS ? path.resolve(process.env.DESLIZAR_SHOTS) : '';
const logs = [];
const r = { prueba: 'deslizaratras', build: path.basename(buildDir) };
const fallos = [];
const check = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info !== undefined ? ' (' + (typeof info === 'string' ? info : JSON.stringify(info)) + ')' : '')); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const NX = 'nxbeto0001', NX2 = 'nxcarla002', GID = 'grdesliza1';

// parte: 0 y 1 = la mitad de las pantallas cada una; 2 = el resto de casos. Las tres a la vez, cada una con su teléfono.
async function corre(browser, parte) {
  const now = Date.now();
  const mk = (id, name) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 86400000, lastSeen: 0, online: false, unreadCount: 0, lastMessage: 'Hola', lastMessageAt: now - 60000 });
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, closeOnNoService: true, pace: [5, 5], ioDelay: 10, noTor: true });
  radio.add(nA); nA.load();
  nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [mk(NX, 'Beto'), mk(NX2, 'Carla')], savedAt: now }));
  nA.files.set('nexo_groups.json', JSON.stringify({ groups: { [GID]: { id: GID, name: 'Familia', members: [NX, NX2], createdBy: NX, createdAt: now - 86400000, lastMessageAt: now - 1000 } }, st: {} }));
  const ph = await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' });
  const A = ph.page, cdp = ph.cdp;
  const ev = (fn, arg) => A.evaluate(fn, arg);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const waitFor = async (fn, ms) => { const t0 = Date.now(); for (;;) { if (await fn()) return true; if (Date.now() - t0 > (ms || 4000)) return false; await sleep(40); } };
  // a la vista de verdad: con caja dentro de la pantalla
  const ve = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) return false; const c = getComputedStyle(e), b = e.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0 && b.left < innerWidth - 2 && b.right > 2; }, sel);
  const izq = (sel) => ev((s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().left) : null; }, sel);
  const enChat = () => ev(() => document.body.classList.contains('chat-view-active'));
  // el dedo: baja en x0, va hasta x1 en pasos y (si suelta) se levanta
  const dedo = async (x0, x1, y, o = {}) => {
    const y1 = o.y1 === undefined ? y : o.y1, n = o.pasos || 10;
    await touch('touchStart', [{ x: x0, y }]);
    for (let i = 1; i <= n; i++) { await sleep(16); await touch('touchMove', [{ x: x0 + (x1 - x0) * i / n, y: y + (y1 - y) * i / n }]); }
    if (o.quieto) return;
    await touch(o.cancela ? 'touchCancel' : 'touchEnd', []);
  };
  const quietos = () => ev(() => new Promise((res) => setTimeout(res, 380))); // lo que dura volver a su sitio
  const abreChat = async (id) => { if (await enChat()) return; await ev((x) => window.dispatchEvent(new CustomEvent('nexo:ble:openChat', { detail: { deviceId: x, contactId: x, name: 'Beto' } })), id || NX); await waitFor(enChat); await sleep(120); };

  await waitFor(() => ev(() => document.querySelectorAll('.ble-contact-row').length >= 2), 15000);
  if (parte === 2) check('preparado', await ev(() => typeof window.__nexoHandleBack === 'function'));

  // ---------- P: cada pantalla ----------
  const js = (s) => () => ev((x) => { (0, eval)(x); }, s); // eslint-disable-line no-eval
  const P = [
    { n: 'perfil', abre: js("window.dispatchEvent(new CustomEvent('nexo:ui:profile'))"), sel: '#nexo-profile-sheet' },
    { n: 'ajustes', abre: js('__nexoOpenSettings()'), sel: '#nexo-settings-sheet' },
    { n: 'agregar', abre: js('bleInterface.togglePanel()'), sel: '#ble-panel' },
    { n: 'estados', abre: js('__nexoEstadosOpen()'), sel: '#estados-screen', y: 560 },
    { n: 'escribir_estado', abre: js('NEXO_composeStatus()'), sel: '#estado-overlay' },
    { n: 'ficha', chat: 1, abre: js("window.dispatchEvent(new CustomEvent('nexo:ble:goToProfile',{detail:{deviceUUID:'" + NX + "'}}))"), sel: '#nexo-contact-profile' },
    { n: 'info_chat', chat: 1, abre: js("NEXO_openChatInfo('" + NX + "')"), sel: '#nexo-chat-info' },
    { n: 'ajustes_grupo', abre: js("NEXO_openGroupSettings('" + GID + "')"), sel: '.nx-panel' },
    { n: 'visor', chat: 1, abre: js("__nexoOpenMedia('" + PNG + "','image',true)"), sel: '#fullscreen-media-overlay' },
    { n: 'encuesta', chat: 1, abre: js('NEXO_openPollSheet()'), sel: '#poll-sheet', hoja: 1 },
    { n: 'stickers', chat: 1, abre: js('__nexoOpenStickerPicker()'), sel: '#sticker-sheet', hoja: 1 },
    { n: 'juegos', chat: 1, abre: js("__nexoOpenGamePicker('" + NX + "')"), sel: '#game-picker-overlay', hoja: 1 },
    { n: 'gato', chat: 1, abre: js("__nexoTttStart('" + NX + "')"), sel: '#ttt-overlay', hoja: 1 },
    { n: 'conecta4', chat: 1, abre: js("__nexoC4Start('" + NX + "')"), sel: '#c4-overlay', hoja: 1 },
    { n: 'tetris', chat: 1, abre: js('__nexoOpenTetris()'), sel: '#tetris-overlay', hoja: 1 },
    { n: 'camara', chat: 1, abre: js("document.getElementById('camera-preview-overlay').classList.remove('hidden')"), sel: '#camera-preview-overlay' },
  ];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  // C: el consejo de una vez («Desliza a la izquierda…») no se queda debajo de Estados, tampoco si el toque que la abre ya lo estaba quitando
  if (parte === 2) {
    const salio = await waitFor(() => ev(() => !!document.getElementById('nexo-est-hint')), 12000);
    const queda = await ev(() => {
      document.dispatchEvent(new Event('touchstart'));   // el toque: empieza a desvanecerse
      const yendose = !!document.querySelector('#nexo-est-hint.out');
      window.__nexoEstadosOpen();
      return { yendose, queda: !!document.getElementById('nexo-est-hint') };
    });
    check('C_consejo_no_tapado', salio && queda.yendose && !queda.queda, [salio, queda]);
    await sleep(350);
    // ni sale mientras Estados todavía se está yendo (quedaba debajo, dado por visto): espera a que acabe
    const saliendo = await ev(() => { localStorage.removeItem('nexo_est_swipe_hint'); window.__nexoHandleBack(); return window.__nexoEstHint(); });
    await sleep(450);
    const luego = await ev(() => window.__nexoEstHint());
    check('C_consejo_espera', saliendo === false && luego === true, [saliendo, luego]);
    await ev(() => document.dispatchEvent(new Event('touchstart'))); await sleep(350);
  }
  for (const p of parte < 2 ? P.filter((x, i) => i % 2 === parte) : []) {
    if (p.chat) await abreChat();
    await p.abre();
    if (!await waitFor(() => ve(p.sel))) { check('P_' + p.n, false, 'no se abrió'); continue; }
    await sleep(450); // la animación de entrada
    const y = p.y || 610, x = p.x || 8, pasos = {};
    // 1) la pantalla sigue al dedo y vuelve con un desliz corto
    await dedo(x, 88, y, { quieto: true });
    // en una hoja se mueve la hoja, no el velo que tapa lo de detrás
    pasos.sigue = await ev(([s, h]) => { const e = document.querySelector(s); const m = h ? e.firstElementChild : e; return m.getBoundingClientRect().left > 40; }, [p.sel, p.hoja]);
    if (shots) await A.screenshot({ path: path.join(shots, 'medio_' + p.n + '.png') });
    await touch('touchEnd', []);
    await quietos();
    pasos.corto_queda = await ve(p.sel);
    pasos.corto_en_su_sitio = await waitFor(async () => (await izq(p.sel)) === 0, 1500);
    // 2) entero: se cierra solo ella
    await dedo(x, 300, y);
    pasos.cierra = await waitFor(async () => !(await ve(p.sel)), 2500);
    await quietos(); await sleep(200);
    pasos.sola = (await enChat()) === !!p.chat;
    pasos.limpia = await ev((s) => { const e = document.querySelector(s); return !e || !e.style.transition; }, p.sel);
    check('P_' + p.n, Object.values(pasos).every((v) => v === true), pasos);
    // deja todo cerrado para la siguiente, pase lo que pase
    for (let i = 0; i < 6 && await ev(() => window.__nexoHandleBack()); i++) await sleep(420);
  }

  if (parte < 2) return;
  // una sección de Ajustes vuelve a la lista de Ajustes, y otra vez, fuera
  await ev(() => window.__nexoOpenSettings()); await waitFor(() => ve('#nexo-settings-sheet')); await sleep(400);
  await ev(() => document.querySelector('.nx-set-row[data-sec="app"]').click()); await sleep(300);
  const enSec = () => ev(() => { const s = document.getElementById('nexo-settings-sheet'); return !!(s && s.__sec); });
  const s0 = await enSec();
  await dedo(8, 300, 610); const s1 = await waitFor(async () => !(await enSec())); await quietos();
  check('P_seccion_a_lista', s0 && s1 && await ve('#nexo-settings-sheet') && (await izq('#nexo-settings-sheet')) === 0, [s0, s1, await izq('#nexo-settings-sheet')]);
  await dedo(8, 300, 610);
  check('P_lista_fuera', await waitFor(async () => !(await ve('#nexo-settings-sheet'))));
  await sleep(400);

  // el chat, desde su cabecera (sobre un mensaje manda responder)
  await abreChat();
  await dedo(8, 300, 300);
  check('P_chat', await waitFor(async () => !(await enChat())));
  await sleep(400);
  check('P_chat_limpio', await ev(() => { const a = document.getElementById('app'); return !a.style.transform && !a.style.opacity; }));
  // en Contactos no hay a dónde volver: nada se mueve
  await dedo(8, 200, 400, { quieto: true });
  check('P_contactos_quieto', (await izq('#app')) === 0);
  await touch('touchEnd', []); await sleep(300);

  // ---------- A: con el «atrás» de Android ----------
  await abreChat();
  await ev(() => window.NEXO_openPollSheet()); await waitFor(() => ve('#poll-sheet')); await sleep(200);
  await dedo(8, 300, 40);
  const seguido = await ev(() => window.__nexoHandleBack());
  await sleep(800);
  check('A_no_cierra_dos', seguido === true && !(await ve('#poll-sheet')) && await enChat(), [seguido, await ve('#poll-sheet'), await enChat()]);
  await ev(() => window.dispatchEvent(new CustomEvent('nexo:ui:profile'))); await waitFor(() => ve('#nexo-profile-sheet')); await sleep(400);
  await dedo(8, 300, 610, { cancela: true });
  await sleep(500);
  check('A_cancelado_no_cierra', await ve('#nexo-profile-sheet') && (await izq('#nexo-profile-sheet')) === 0, [await ve('#nexo-profile-sheet'), await izq('#nexo-profile-sheet')]);
  // ---------- N: no estorba ----------
  await dedo(8, 60, 200, { y1: 420 }); await sleep(400);
  check('N_vertical', await ve('#nexo-profile-sheet'));
  await touch('touchStart', [{ x: 8, y: 300 }]); await touch('touchStart', [{ x: 8, y: 300 }, { x: 200, y: 500 }]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: 8 + i * 36, y: 300 }, { x: 200, y: 500 }]);
  await touch('touchEnd', []); await sleep(500);
  check('N_dos_dedos', await ve('#nexo-profile-sheet') && (await izq('#nexo-profile-sheet')) === 0);
  await dedo(60, 340, 610); await sleep(500);
  check('N_lejos_del_borde', await ve('#nexo-profile-sheet'));
  await ev(() => { const o = document.createElement('div'); o.id = 'nexo-lock'; o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000'; document.body.appendChild(o); });
  await dedo(8, 300, 400); await sleep(500);
  check('N_bloqueo', await ve('#nexo-profile-sheet') && await ve('#nexo-lock'));
  await ev(() => document.getElementById('nexo-lock').remove());
  await ev(() => { const s = document.getElementById('nexo-profile-sheet'), i = document.createElement('input'); i.type = 'range'; i.id = 'barra-prueba'; i.style.cssText = 'position:fixed;left:0;top:300px;width:300px;height:40px;z-index:9'; s.appendChild(i); });
  await dedo(12, 290, 320); await sleep(500);
  check('N_barra', await ve('#nexo-profile-sheet'));
  await ev(() => document.getElementById('nexo-profile-sheet').remove());
  await abreChat();
  // un mensaje recibido: deslizarlo desde su orilla es responder
  await ev((id) => window.dispatchEvent(new CustomEvent('nexo:ble:messageReceived', { detail: { deviceId: id, contactId: id, nexoId: id, message: 'hola', text: 'hola', msgId: 'mdesliza1', timestamp: Date.now() } })), NX);
  await ev(() => { const mc = document.getElementById('messages-container'); if (!mc.querySelector('.message')) { const d = document.createElement('div'); d.className = 'message received'; d.dataset.msgId = 'mdesliza2'; d.textContent = 'hola, soy un mensaje largo de prueba'; mc.appendChild(d); } });
  const mb = await ev(() => { const b = document.querySelector('#messages-container .message').getBoundingClientRect(); return { x: b.left + 4, y: b.top + b.height / 2 }; });
  await dedo(mb.x, mb.x + 250, mb.y); await sleep(600);
  check('N_responder', mb.x < 30 && await enChat(), mb);
  for (let i = 0; i < 4 && await ev(() => !!document.querySelector('#reply-bar .reply-cancel')); i++) { await ev(() => window.__nexoHandleBack()); await sleep(150); }
  // el lienzo del juego
  await abreChat();
  await ev(() => window.__nexoOpenGame()); await waitFor(() => ve('#nexo-game-overlay')); await sleep(400);
  const lienzo = await ev(() => { const e = document.elementFromPoint(8, 400); return !!(e && e.tagName === 'CANVAS'); });
  if (lienzo) { await dedo(8, 300, 400); await sleep(500); check('N_juego', await ve('#nexo-game-overlay')); } else r.N_juego = 'sin lienzo en el borde';
  await ev(() => { const g = document.getElementById('nexo-game-overlay'); if (g) window.__nexoHandleBack(); }); await sleep(400);

  // D-21: en plena partida de laberinto se juega deslizando en todo el campo, también sobre la ayuda y los lados: no es regresar
  await abreChat();
  const pt = await ev((id) => {
    window.__nexoOpenGamePicker(id);
    const b = Array.from(document.querySelectorAll('.game-pick-item')).find((x) => /🐙/.test(x.textContent)); if (!b) return null; b.click();
    const g = window.__nexoDuelo(id); if (!g) return null;
    g.fase = 'juego'; g.J.arranca(g); const c = document.querySelector('#duelo-overlay .duelo-campo'); c.textContent = ''; g.J.monta(g, c);
    const q = document.querySelector('.duelo-ayuda').getBoundingClientRect(), k = c.getBoundingClientRect(); return { x: k.left + 3, y: q.top + q.height / 2 };
  }, NX);
  if (pt) await dedo(pt.x, pt.x + 220, pt.y); await sleep(600);
  check('N_laberinto', !!pt && pt.x < 30 && await ve('#duelo-overlay'), pt);
  await ev(() => { if (document.getElementById('duelo-overlay')) window.__nexoCloseDuelo(); }); await sleep(300);

  // Clasificación (dueño 24-12 22:55 UTC: «si los juegos son más, ¿por qué no aparecen?»): todos los juegos a la vista, sin deslizar
  const cl = await ev((id) => {
    window.__nexoOpenGamePicker(id);
    const juegos = document.querySelectorAll('.game-pick-item').length; const b = Array.from(document.querySelectorAll('.game-pick-item')).pop(); b.click();
    const ov = document.getElementById('game-rank-overlay'); if (!ov) return { juegos };
    const p = ov.querySelector('.game-rank-panel').getBoundingClientRect(), bs = Array.from(ov.querySelectorAll('.game-rank-segbtn')).map((x) => x.getBoundingClientRect());
    return { juegos, n: bs.length, dentro: bs.filter((q) => q.left >= p.left && q.right <= p.right && q.top >= p.top && q.bottom <= p.bottom && q.height >= 36).length };
  }, NX);
  check('N_clasif_todos', cl.n === 6 && cl.dentro === 6, cl);
  if (shots) await A.screenshot({ path: path.join(shots, 'clasif_360.png') });
  await ev(() => window.__nexoCloseGamePicker()); await sleep(200);

  // Tetris, Reto de hoy y Tetris versus: jugando, «Cerrar» y ⏸ van ARRIBA, lejos de los botones de bajar; abajo solo al terminar. Y cabe.
  for (const [n, sel, abre, acaba, cierra] of [
    ['tetris', '#tetris-overlay', () => { window.__nexoOpenTetris(); }, () => window.__nexoTetrisAcaba(), () => window.__nexoCloseTetris()],
    ['reto', '#tetris-overlay', (id) => { window.__nexoOpenGamePicker(id); Array.from(document.querySelectorAll('.game-pick-item')).find((x) => /📅/.test(x.textContent)).click(); }, () => window.__nexoTetrisAcaba(), () => window.__nexoCloseTetris()],
    ['tvs', '#tvs-overlay', (id) => { window.__tvs = window.__nexoTvsStart(id); window.__nexoTvsOnAction(id, { g: 'tetvs', gid: window.__tvs, seq: 1, e: 'hola' }); }, () => window.__nexoTvsTopOut(window.__tvs), () => window.__nexoCloseTvs()]]) {
    const mide = () => ev((q) => { const o = document.querySelector(q), pa = o.querySelector('.tetris-panel').getBoundingClientRect(), pad = o.querySelector('.tetris-pad').getBoundingClientRect(); return { arr: pa.top, aba: pa.bottom, alto: innerHeight, pad: pad.top, bot: Array.from(o.querySelectorAll('button:not(.tetris-btn)')).map((b) => { const c = b.getBoundingClientRect(); return { t: b.textContent, a: c.top, b: c.bottom, w: c.width, h: c.height }; }).filter((b) => b.w > 0) }; }, sel);
    await ev(abre, NX); await waitFor(() => ve(sel)); await sleep(400); const j = await mide(); if (shots) await A.screenshot({ path: path.join(shots, n + '_360.png') });
    check('N_' + n + '_cerrar_lejos', j.bot.length === 2 && j.bot.some((b) => /Cerrar/.test(b.t)) && j.bot.every((b) => b.b < j.pad - 200 && b.w >= 44 && b.h >= 44) && j.arr >= 0 && j.aba <= j.alto, j);
    await ev(acaba); await sleep(1200); const f = await mide();
    check('N_' + n + '_fin', f.bot.length === 2 && f.bot.every((b) => b.a > f.pad && b.h >= 40) && f.bot.some((b) => /Cerrar/.test(b.t)) && f.arr >= 0 && f.aba <= f.alto, f);
    await ev(cierra); await sleep(300);
  }

  // Tenis (dueño 24-12 22:52 UTC): el pulgar va DEBAJO de la raqueta; ahí se mueve la raqueta y no hay ningún «Cerrar» que toque sin querer
  const tn = await ev((id) => {
    window.__nexoOpenGamePicker(id);
    const b = Array.from(document.querySelectorAll('.game-pick-item')).find((x) => /🎾/.test(x.textContent)); if (!b) return null; b.click();
    const g = window.__nexoDuelo(id); if (!g) return null;
    const pinta = document.querySelector('#duelo-overlay'); g.puede = true; g.J.arranca(g); g.fase = 'juego'; window.__nexoDueloPinta(id);
    const k = pinta.querySelector('canvas').getBoundingClientRect(), panel = pinta.querySelector('.tetris-panel').getBoundingClientRect();
    const bot = Array.from(pinta.querySelectorAll('button')).map((x) => { const q = x.getBoundingClientRect(); return { abajo: q.bottom, arriba: q.top, w: q.width, h: q.height }; });
    g.st.r = 500; return { x: k.left + 20, y: k.bottom + 55, k: k.bottom, alto: innerHeight, panel: panel.bottom, panelAlto: panel.top, bot };
  }, NX);
  check('N_tenis_cerrar_lejos', !!tn && tn.bot.length === 2 && tn.bot.every((b) => b.abajo < tn.k - 200 && b.w >= 44 && b.h >= 44), tn);
  check('N_tenis_cabe', !!tn && tn.panelAlto >= 0 && tn.panel <= tn.alto && tn.panel - tn.k >= 100, tn);
  if (tn) await dedo(tn.x, tn.x + 250, tn.y); await sleep(300);
  const rq = await ev((id) => { const g = window.__nexoDuelo(id); return g && g.st.r; }, NX);
  check('N_tenis_mando', rq > 700 && await ve('#duelo-overlay'), rq);
  // Pausa: con la partida parada el dedo no coloca la raqueta; en el 3-2-1 sí, para estar listo
  await ev((id) => { const g = window.__nexoDuelo(id); g.puede = true; window.__nexoDueloPinta(id); g.st.r = 200; document.querySelector('#duelo-overlay .duelo-p').click(); }, NX); await sleep(100);
  await dedo(tn.x, tn.x + 250, tn.y); const rp = await ev((id) => window.__nexoDuelo(id).st.r, NX); await ev(() => document.querySelector('#duelo-overlay .pausa-sigue').click()); await sleep(100);
  await dedo(tn.x, tn.x + 250, tn.y); const rc = await ev((id) => [window.__nexoDuelo(id).st.r, window.__nexoDuelo(id).cuenta], NX); check('N_tenis_cuenta', rp === 200 && rc[0] > 700, [rp, rc]);
  if (shots) await A.screenshot({ path: path.join(shots, 'tenis_360.png') });
  await ev(() => { if (document.getElementById('duelo-overlay')) window.__nexoCloseDuelo(); }); await sleep(300);

  // ---------- B: el «atrás» de Android con las capas que se saltaba ----------
  await abreChat();
  const caja = (id, hijo) => ev(([i, h]) => { const o = document.createElement('div'); o.id = i; o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#111'; if (h) { const b = document.createElement('button'); b.className = h; b.textContent = 'Cancelar'; b.onclick = () => { window.__canc = 1; o.remove(); }; o.appendChild(b); } document.body.appendChild(o); }, [id, hijo]);
  const B = {};
  for (const id of ['nexo-call-reply', 'qr-show-overlay', 'nexo-thanks', 'nexo-update-notes-sheet', 'nexo-gstatus-sheet']) {
    await caja(id); const v = await ev(() => window.__nexoHandleBack()); await sleep(380);
    B[id] = v === true && !(await ev((i) => !!document.getElementById(i), id)) && await enChat();
    await ev((i) => { const e = document.getElementById(i); if (e) e.remove(); }, id); await abreChat();
  }
  // el lector de QR y el recorte se cierran con su botón (sueltan la cámara / avisan que se canceló)
  for (const [id, h] of [['qr-scan-overlay', 'qr-cancel'], ['nexo-avatar-crop', 'nexo-av-cancel']]) {
    await ev(() => { window.__canc = 0; }); await caja(id, h); await ev(() => window.__nexoHandleBack()); await sleep(380);
    B[id] = await ev((i) => window.__canc === 1 && !document.getElementById(i), id) && await enChat();
    await ev((i) => { const e = document.getElementById(i); if (e) e.remove(); }, id); await abreChat();
  }
  check('B_atras_android', Object.values(B).every(Boolean), B);
}

(async () => {
  const browser = await PW.chromium.launch();
  await Promise.all([0, 1, 2].map((k) => corre(browser, k)));
  const err = logs.filter((l) => /PAGEERROR/.test(l));
  check('sin_errores', err.length === 0, err.slice(0, 3));
  await browser.close();
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('DESLIZARATRAS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_deslizaratras.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error('FALLO: ' + e.stack); r.fallos = fallos.concat(e.message); r.resultado = 'FALLO'; console.log('DESLIZARATRAS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_deslizaratras.txt'), logs.join('\n')); process.exit(1); });
