// MODO CONCIERTO (dueño 25-11, docs/MODO_CONCIERTO.md; la app 02-12) en tres teléfonos (jsdom + radio simulada + GPS de mentira).
// A conoce a B y a C; B y C no se conocen.
//  0. Sin el modo no existe: en el chat normal A↔B no hay «Buscar a…»; una acción vieja 'fnd' (hacer sonar) se ignora.
//  1. «Nuevo grupo» es UNA pantalla (sin las dos opciones de antes): interruptor «Modo concierto» APAGADO arriba; al encenderlo, el
//     aviso amarillo. A crea «EDC» con B y C con el modo encendido: A queda en el modo.
//  2. B recibe la invitación con el MISMO aviso amarillo en «Solicitudes para ti»; «Aceptar» = entra al grupo y al modo. C acepta solo
//     el grupo (desde otro lado): en el chat del grupo le sale la franja amarilla y entra con «Entrar».
//  3. A: franja «Modo concierto» en el chat del grupo y «¿Dónde están todos?» en sus opciones: B y C con su esfera de color.
//  4. A busca a B: B ve «A te está buscando» (fijo y SILENCIOSO: sin vibrar, sin aviso, sin nada en los chats), su teléfono manda su
//     ubicación sola; la señal guía (🟡 → 🔵 «sigue el color»); sin Bluetooth, 🔴 con distancia y flecha por GPS.
//  5. «Muy cerca» 10 s → azul y «¡Ya estás con B! ¿Quieres salir del modo concierto?» → Seguir no vuelve a preguntar; Salir: A deja el modo, B ve «A te encontró», su aviso se va y su GPS se apaga; A olvida la ubicación.
//  6. B responde «Estoy cerca de …» desde el aviso: llega al chat del grupo.
//  7. Recíproco: C sale del modo (sin salir del grupo): A ya no lo ve ni lo puede buscar; un 'seek' de C a B se ignora.
//  8. «¿Sigues en modo concierto?» 15 min antes; «Sí» renueva 12 h; al vencer se apaga solo y los demás lo saben.
// Uso: node concierto.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
function geo(pos) {
  const w = { cbs: [], pos, cleared: 0, watches: 0 };
  w.plugin = {
    checkPermissions: () => Promise.resolve({ location: 'granted' }),
    requestPermissions: () => Promise.resolve({ location: 'granted' }),
    watchPosition: (o, cb) => { w.watches++; w.cbs.push(cb); setTimeout(() => cb({ coords: { latitude: w.pos[0], longitude: w.pos[1], accuracy: 6 } }), 50); return Promise.resolve('w' + w.cbs.length); },
    clearWatch: () => { w.cleared++; return Promise.resolve(); },
  };
  return w;
}
async function boot(name, native, g) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin(), Geolocation: g.plugin } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 150 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => ((r.querySelector('.ble-contact-name') || {}).textContent || '').indexOf(name) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(200); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return !!(await c()); };
const menuItem = async (p, cls) => { click(p.win, $(p, '#chat-contact-name')); await sleep(300); const it = $(p, '.nx-panel .nx-info-opt.' + cls); return it; };
const closeMenu = (p) => { const m = $(p, '.nx-panel'); if (m) m.remove(); };
const cc = (p) => p.win.bleInterface.groups;

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({ rssi: -82 }, opts)), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({ rssi: -80 }, opts));
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const gA = geo([19.4326, -99.1332]), gB = geo([19.4317, -99.1343]), gC = geo([19.4330, -99.1330]); // B ~150 m al suroeste de A
  const [A, B, C] = await Promise.all([boot('A', nA, gA), boot('B', nB, gB), boot('C', nC, gC)]);
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'concierto', build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); r.agrega_B = await addFound(A, 'B'); r.agrega_C = await addFound(A, 'C'); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2500); await closeChat(A);
  await openChatWith(A, 'C'); sendText(A, 'hola C'); await sleep(2500); await closeChat(A);
  r.contactos = await wait(async () => (await B.win.vaultLoadMessages(id(A))).some((m) => m.content === 'hola B') && (await C.win.vaultLoadMessages(id(A))).some((m) => m.content === 'hola C'), 40);

  // 0. sin el modo no existe
  await openChatWith(A, 'B');
  r.chat_normal_sin_buscar = !(await menuItem(A, 'chat-find')); closeMenu(A);
  { const vib = []; B.win.navigator.vibrate = (p) => { vib.push(p); return true; };
    await A.win.bleInterface.sendChatMessage(id(B), JSON.stringify({ type: 'nexo_act', act: 'fnd', op: 'ring', ts: Date.now() }), 'fdviejo1').catch(() => {});
    await sleep(3000);
    r.fnd_viejo_ignorado = !$(B, '#nexo-find-rang') && !vib.length; }
  await closeChat(A);

  // 1. «Nuevo grupo»: una pantalla, interruptor apagado, aviso amarillo al encender
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = $(A, '#nexo-group-sheet');
  const sw = $(A, '#nexo-group-cc-sw');
  r.una_pantalla = !!sheet && !$(A, '#nexo-group-mode') && !!$(A, '#nexo-group-name') && !!$(A, '#nexo-group-list');
  r.interruptor_apagado = !!sw && sw.getAttribute('aria-checked') === 'false' && !$(A, '#nexo-group-sheet .cc-sw-note');
  r.interruptor_arriba = !!sw && sheet.querySelector('#nexo-group-body').firstElementChild.contains(sw);
  click(A.win, sw); await sleep(100);
  r.aviso_amarillo = sw.getAttribute('aria-checked') === 'true' && /Estás activando el modo concierto/.test(($(A, '#nexo-group-sheet .cc-sw-note') || {}).textContent || '');
  r.palomita_derecha = Array.from(sheet.querySelectorAll('.nexo-pick-row')).every((row) => row.lastElementChild && row.lastElementChild.type === 'checkbox');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nm = $(A, '#nexo-group-name'); nm.value = 'EDC'; nm.dispatchEvent(new A.win.Event('input'));
  click(A.win, $(A, '#nexo-group-create')); await sleep(1200);
  const gid = Object.keys(cc(A).list)[0];
  const gA0 = cc(A).get(gid);
  r.A_en_el_modo = !!gA0 && !!gA0.cc && gA0.cc.me > Date.now() + 11.9 * 3600000;
  r.grupo_todos_pueden = !!gA0 && (!gA0.s || (gA0.s.md === 'o' && !gA0.s.ow && !gA0.s.oa));

  // 2. B: invitación con el aviso amarillo; Aceptar = grupo + modo
  r.B_invitacion = await wait(() => { const g = cc(B).get(gid); return g && g.inv && g.cc && g.cc.inv; }, 40);
  B.win.bleInterface.renderContactsList(); if (B.win.bleInterface.renderRequests) B.win.bleInterface.renderRequests(); await sleep(400);
  const rowB = $(B, '.ble-group-invite');
  r.B_aviso_en_invitacion = !!rowB && /activó el modo concierto/.test(((rowB.querySelector('.grp-inv-cc')) || {}).textContent || '');
  click(B.win, rowB && rowB.querySelector('.grp-inv-accept')); await sleep(800);
  r.B_en_el_modo = await wait(() => { const g = cc(B).get(gid); return g && !g.inv && g.cc && g.cc.me > Date.now(); }, 10);
  r.A_ve_a_B = await wait(() => (A.win.__nexoCC && cc(A).get(gid).cc.mem[id(B)] > Date.now()), 30);
  // C acepta el grupo por otro lado: la franja amarilla en el chat del grupo
  r.C_invitacion = await wait(() => { const g = cc(C).get(gid); return g && g.inv && g.cc && g.cc.inv; }, 40);
  cc(C).acceptInvite(gid); await sleep(300);
  await openChatWith(C, 'EDC');
  r.C_franja_amarilla = await wait(() => { const b = $(C, '#nexo-cc-bar'); return b && b.classList.contains('cc-inv') && /activó el modo concierto/.test(b.textContent); }, 10);
  click(C.win, $(C, '#nexo-cc-bar .cc-inv-yes')); await sleep(500);
  r.C_en_el_modo = !!(cc(C).get(gid).cc && cc(C).get(gid).cc.me > Date.now()) && !!$(C, '#nexo-cc-bar.cc-on');
  await closeChat(C);
  r.A_ve_a_C = await wait(() => cc(A).get(gid).cc.mem[id(C)] > Date.now(), 30);
  r.B_ve_a_C = await wait(() => cc(B).get(gid).cc && cc(B).get(gid).cc.mem[id(C)] > Date.now(), 30);

  // 03-12 (dueño): fuera del chat del grupo, barra arriba «Modo concierto activo» (como la de llamada) y el grupo en ámbar en la lista
  A.win.__nexoHandleBack(); await sleep(800); A.win.bleInterface.renderContactsList(); await sleep(300); // atrás de verdad (chat_nav suelta el contacto activo)
  r.barra_arriba_dat = { cur: String((A.win.NEXO.app.activeContact || {}).nexoId || ''), top: !!$(A, '#nexo-cc-top') };
  r.barra_arriba = await wait(() => { const t = $(A, '#nexo-cc-top'); return !!t && t.style.display !== 'none' && /Modo concierto activo/.test(t.textContent) && /EDC/.test(t.textContent); }, 5);
  r.fila_ambar = await wait(() => { const x = $(A, '.ble-contact-row.nx-cc-row'); return !!x && !!x.querySelector('.nx-cc-tag'); }, 5);
  // 3. A: franja y «¿Dónde están todos?»
  await openChatWith(A, 'EDC');
  r.A_franja = await wait(() => !!$(A, '#nexo-cc-bar.cc-on'), 5);
  r.barra_arriba_oculta_en_su_chat = await wait(() => { const t = $(A, '#nexo-cc-top'); return !t || t.style.display === 'none'; }, 5);
  const it = await menuItem(A, 'chat-find');
  r.A_opcion_todos = !!it && /Dónde están todos/.test(it.textContent);
  click(A.win, it); await sleep(400); closeMenu(A);
  const rowOf = (p, nx) => $(p, '#nexo-cc-all .cc-row[data-nx="' + nx + '"]');
  r.todos_B_amarillo = await wait(() => { const x = rowOf(A, id(B)); return x && x.dataset.color === 'yellow'; }, 15);
  r.todos_C = !!rowOf(A, id(C));
  // 03-12 (dueño: «no quiero "x" en ninguna pantalla», salir con gestos): el atrás de Android cierra «¿Dónde están todos?» y se reabre
  r.todos_atras_cierra = A.win.__nexoHandleBack() === true && !$(A, '#nexo-cc-all');
  { const it2 = await menuItem(A, 'chat-find'); click(A.win, it2); await sleep(400); closeMenu(A); }
  r.todos_reabre = await wait(() => !!rowOf(A, id(B)), 15);

  // 4. A busca a B
  let foundB = false; B.win.addEventListener('nexo:cc', (e) => { if (e.detail && e.detail.found && e.detail.sought === id(A)) foundB = true; });
  const vibB = []; B.win.navigator.vibrate = (p) => { vibB.push(p); return true; };
  const notesB0 = nB.notifLog.length;
  // nativo (propuesta A): la marca firmada sale POR FUERA del sobre (env.cs) y dentro del 'seek'
  const envCs = []; { const bi = A.win.bleInterface, orig = bi._chatEnv; bi._chatEnv = function () { const e = orig.apply(this, arguments); if (e && e.cs) envCs.push(e.cs); return e; }; }
  click(A.win, rowOf(A, id(B))); await sleep(300);
  r.A_pantalla = !!$(A, '#nexo-find') && !$(A, '#nexo-cc-all');
  r.sin_hacer_sonar_ni_compartir = !$(A, '#nexo-find .find-ring') && !$(A, '#nexo-find .find-share');
  r.buscar_atras_cierra = (() => { const ok1 = A.win.__nexoHandleBack() === true && !$(A, '#nexo-find'); click(A.win, null); return ok1; })();
  { const it3 = await menuItem(A, 'chat-find'); click(A.win, it3); await sleep(400); closeMenu(A); await wait(() => !!rowOf(A, id(B)), 15); click(A.win, rowOf(A, id(B))); await sleep(300); }
  r.B_te_busca = await wait(() => /A te está buscando/.test(($(B, '#nexo-cc-sought') || {}).textContent || ''), 30);
  r.B_gps_encendido = await wait(() => gB.watches >= 1, 10);
  { // ─── parte NATIVA (docs/MODO_CONCIERTO.md, propuesta A): claves repartidas, marca firmada y ubicación del nativo ───
    const crypto = require('crypto');
    const kA = cc(A).get(gid).cc.k, kB = cc(B).get(gid).cc.k;
    const mac = (k, g, f, t, u) => crypto.createHmac('sha256', Buffer.from(k, 'base64')).update('nexo-cc-seek|' + g + '|' + f + '|' + t + '|' + u).digest().subarray(0, 12).toString('base64');
    const seal = (k, g, f, t, txt) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', Buffer.from(k, 'base64'), iv); c.setAAD(Buffer.from('NEXO-CC|' + g + '|' + f + '|' + t)); return Buffer.concat([iv, c.update(txt), c.final(), c.getAuthTag()]).toString('base64'); };
    const modeOf = (n, g) => ((n.ccModes && n.ccModes.modes) || []).find((m) => m.g === g);
    r.nativo_claves = await wait(() => { const ma = modeOf(nA, gid), mb = modeOf(nB, gid); return !!(kA && kB && kA !== kB && ma && mb && ma.k === kA && mb.k === kB &&
      ma.mem.some((x) => x.nx === id(B) && x.k === kB) && mb.mem.some((x) => x.nx === id(A) && x.k === kA)); }, 10);
    const okMark = (cs) => { const p = String(cs || '').split('.'); return p.length === 3 && p[0] === gid && p[2] === mac(kA, gid, id(A), id(B), p[1]); };
    r.nativo_marca_por_fuera = envCs.some(okMark);
    r.nativo_marca_al_nativo_de_B = await wait(() => (nB.ccMarks || []).some((m) => m.from === id(A) && okMark(m.cs) && m.cs.split('.')[1] !== '0'), 10);
    // mismas coordenadas que el GPS simulado de B (:73): el ts decide cuál gana (find_near.js locNote) y el texto no debe depender de esa carrera (rojo #3521)
    const loc = JSON.stringify({ la: 19.4317, lo: -99.1343, ac: 9, ts: Date.now() });
    r.nativo_ubicacion_abre = (await A.win.__nexoCCLoc(id(B), gid + '.' + seal(kA, gid, id(B), id(A), loc))) === true;
    r.nativo_ubicacion_ajena_no = (await A.win.__nexoCCLoc(id(B), gid + '.' + seal(kB, gid, id(B), id(A), loc))) === false;
  }
  r.A_recibe_ubicacion = await wait(() => gA.watches >= 1, 30); // A solo enciende su GPS (para la distancia) cuando llega la ubicación de B
  const lvl = () => { const e = $(A, '#nexo-find .find-level'); return e ? e.dataset.color : ''; };
  r.amarillo_por_senal = await wait(() => lvl() === 'yellow' && ($(A, '#nexo-find .find-dist') || {}).textContent === 'Intermedio' && /Camina despacio/.test($(A, '#nexo-find .find-level').textContent), 15);
  // sin Bluetooth: 🔴 con la distancia y la flecha por GPS
  radio.block(nA, nB);
  r.rojo_gps = await wait(() => lvl() === 'red' && /A unos 1[0-9]0 m hacia el suroeste/.test(($(A, '#nexo-find .find-level') || {}).textContent || '') && /^1[0-9]0 m$/.test($(A, '#nexo-find .find-dist').textContent) && $(A, '#nexo-find .find-arrow').style.display === 'none', 30);
  r.rojo_texto = ($(A, '#nexo-find .find-level') || {}).textContent;
  radio.unblock(nA, nB);
  nB.opts.rssi = -55;
  r.azul_juntos = await wait(() => lvl() === 'blue', 20);
  r.silencioso = !vibB.length && !nB.notifLog.slice(notesB0).some((n) => /nexo_act|"cc"/.test(n.text || ''));
  const hiddenActs = async (p, nx) => (await p.win.vaultLoadMessages(nx)).filter((m) => /"act":"cc"/.test(m.content || '')).length;
  r.nada_en_chats = (await hiddenActs(A, id(B))) + (await hiddenActs(B, id(A))) + (await hiddenActs(A, gid)) === 0;

  // 6. B responde desde el aviso (va al grupo)
  click(B.win, $(B, '#nexo-cc-sought .cc-s-head')); await sleep(100);
  click(B.win, $(B, '#nexo-cc-sought .cc-s-near')); await sleep(100);
  { const i = $(B, '#nexo-cc-sought .cc-s-input'); r.B_respuesta_rapida = !!i && i.value === 'Estoy cerca de '; if (i) i.value = 'Estoy cerca de la torre de sonido'; }
  click(B.win, $(B, '#nexo-cc-sought .cc-s-send'));
  r.A_recibe_respuesta = await wait(async () => (await A.win.vaultLoadMessages(gid)).some((m) => /torre de sonido/.test(m.content || '')), 30);

  // 5. encontrado
  r.ya_estan_juntos = await wait(() => /¡Ya estás con .+!¿Quieres salir del modo concierto\?SalirSeguir$/.test(($(A, '#nexo-find-found') || {}).textContent || ''), 25);
  { const st = A.win.__nexoFind(); click(A.win, $(A, '#nexo-find-found .find-found-more')); st.askAt = 0; await sleep(2500); // pasó el minuto: siguen juntos, no pregunta
    r.seguir_no_repite = !$(A, '#nexo-find-found') && !!$(A, '#nexo-find') && st.dicho === true;
    st.dicho = false; await wait(() => !!$(A, '#nexo-find-found'), 10); }
  click(A.win, $(A, '#nexo-find-found .find-found-end')); await sleep(300);
  r.A_sale_del_modo = !(cc(A).get(gid).cc.me > Date.now()) && !cc(A).get(gid).left;
  r.A_cerrada = !$(A, '#nexo-find');
  r.B_aviso_se_va = await wait(() => !$(B, '#nexo-cc-sought'), 30);
  r.B_gps_apagado = await wait(() => gB.cleared >= 1, 10);
  r.A_olvida_ubicacion = !A.win.__nexoCC.seeking().length;
  r.nativo_fin_al_nativo_de_B = await wait(() => (nB.ccMarks || []).some((m) => m.from === id(A) && /^gr[0-9a-z]{8}\.0\./.test(m.cs || '')), 10);
  r.B_sabe_que_lo_encontro = foundB; // y le sale «A te encontró 🎉»
  r.B_ve_que_A_salio = await wait(() => !(cc(B).get(gid).cc.mem[id(A)] > Date.now()), 30);
  A.win.__nexoCC.accept(gid); await wait(() => cc(B).get(gid).cc.mem[id(A)] > Date.now(), 30); // A vuelve para lo que sigue
  await closeChat(A);

  // 7. recíproco: C sale del modo
  await openChatWith(C, 'EDC');
  click(C.win, $(C, '#nexo-cc-bar')); await sleep(400);
  click(C.win, $(C, '#nexo-cc-all .cc-leave')); await sleep(400);
  r.C_fuera = !(cc(C).get(gid).cc.me > Date.now()) && !cc(C).get(gid).left;
  r.A_ya_no_ve_a_C = await wait(() => !(cc(A).get(gid).cc.mem[id(C)] > Date.now()), 30);
  await closeChat(C);
  { // C (fuera del modo) manda un 'seek' a B a mano: se ignora
    await C.win.bleInterface.sendChatMessage(id(B), JSON.stringify({ type: 'nexo_act', act: 'cc', g: gid, op: 'seek', u: Date.now() + 600000 }), 'ccforja1').catch(() => {});
    await sleep(4000);
    r.seek_sin_modo_ignorado = !B.win.__nexoCC.sought().some((s) => s.nx === id(C)); }

  // 7b. F-135: A busca otra vez a B y B lo BLOQUEA a media búsqueda: su nativo se queda sin A en el acto (seguiría mandándole la ubicación
  //     con la app oculta), se va el aviso y se apaga su GPS. Al desbloquear, A vuelve al modo de B
  { const conA = () => ((nB.ccModes && nB.ccModes.modes) || []).some((m) => m.g === gid && m.mem.some((x) => x.nx === id(A)));
    await openChatWith(A, 'EDC'); click(A.win, await menuItem(A, 'chat-find')); await sleep(400); closeMenu(A);
    await wait(() => !!rowOf(A, id(B)), 15); click(A.win, rowOf(A, id(B)));
    const antes = gB.cleared;
    r.bloq_buscando = await wait(() => B.win.__nexoCC.sought().some((s) => s.nx === id(A)) && conA(), 30);
    B.win.__nexoBlock.set(id(A), true); // lo que llama el menú (bloqueo_ui.js)
    r.bloq_nativo_sin_A = await wait(() => !conA(), 5);
    r.bloq_aviso_se_va = await wait(() => !B.win.__nexoCC.sought().length && !$(B, '#nexo-cc-sought'), 5);
    r.bloq_gps_apagado = await wait(() => gB.cleared > antes, 5);
    B.win.__nexoBlock.set(id(A), false);
    r.bloq_vuelve = await wait(() => conA(), 5);
    A.win.__nexoHandleBack(); await closeChat(A); }

  // 8. ¿Sigues? y vencimiento
  cc(A).get(gid).cc.me = Date.now() + 10 * 60000; A.win.__nexoCC.tick(); await sleep(300);
  r.sigues = !!$(A, '#nexo-cc-ask');
  click(A.win, $(A, '#nexo-cc-ask .cc-ask-yes')); await sleep(200);
  r.renovado = cc(A).get(gid).cc.me > Date.now() + 11.9 * 3600000;
  cc(B).get(gid).cc.me = Date.now() - 1; B.win.__nexoCC.tick(); await sleep(300);
  r.B_vencio = !(cc(B).get(gid).cc.me > Date.now()) && !cc(B).get(gid).left;
  r.A_sabe_que_B_salio = await wait(() => !(cc(A).get(gid).cc.mem[id(B)] > Date.now()), 30);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const keys = Object.keys(r).filter((k) => !['prueba', 'build', 'rojo_texto', 'errores', 'barra_arriba_dat'].includes(k));
  const bad = keys.filter((k) => r[k] !== true);
  const ok = !bad.length && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  if (!ok) { r.fallan = bad; r.log = logs.filter((l) => /\[CC\]|FIND|error/.test(l)).slice(-25); }
  console.log('CONCIERTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_concierto.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('CONCIERTO ' + JSON.stringify({ prueba: 'concierto', resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
