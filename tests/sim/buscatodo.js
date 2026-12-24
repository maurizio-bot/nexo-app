// F-105 (dueño 24-12): buscar en TODOS los chats a la vez, en la barra de siempre de la pantalla Chats (antes solo encontraba nombres).
// Chromium real a 360 px, con toques y teclado de verdad; los historiales salen de los archivos del teléfono, como al abrir la app.
//  E  «estacion» encuentra «Estación» en un chat 1 a 1, en un grupo, en el texto de una foto y en un mensaje viejo (300 atrás), del más
//     nuevo al más viejo, con el nombre del chat, quién lo dijo y la palabra marcada.
//  R  NO salen: el contacto bloqueado, el chat archivado, el quitado de la lista, un mensaje eliminado, uno oculto (protocolo), el texto
//     de una foto «ver una vez» ni uno temporal ya vencido.
//  A  con la vista de archivados puesta, solo salen los archivados.
//  C  lo guardado no cambia: buscar no escribe ningún archivo ni deja el texto en localStorage; al cerrar no queda nada en memoria.
//  T  tocar un resultado viejo abre SU chat y deja ESE mensaje a la vista; en un grupo, igual.
//  N  25 chats más: los encuentra también sin haberlos abierto; una sola letra no busca mensajes; lo que no está dice «Ningún contacto coincide».
// Contraprueba (NEXOCHAT d519de59): FALLO (E: la barra solo miraba nombres).
// Uso: node buscatodo.js <dir_build>      (BUSCATODO_SHOTS=<carpeta>: capturas)
'use strict';
const fs = require('fs');
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const shots = process.env.BUSCATODO_SHOTS ? path.resolve(process.env.BUSCATODO_SHOTS) : '';
const logs = [], fallos = [];
const r = { prueba: 'buscatodo', build: path.basename(buildDir) };
const check = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info !== undefined ? ' (' + JSON.stringify(info) + ')' : '')); };
const fin = () => {
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('BUSCATODO ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_buscatodo.txt'), logs.join('\n')); } catch (e) {}
};

const now = Date.now(), MIN = 60000, DIA = 86400000;
const ID = { ana: 'nxana00001', beto: 'nxbeto0001', carla: 'nxcarla001', dora: 'nxdora0001', elena: 'nxelena001', fer: 'nxfer00001' };
const GID = 'grviaje001';
let n = 0;
const msg = (from, content, ts, extra) => { const id = 'msg_' + ts + '_' + (++n); return Object.assign({ msgId: id, messageId: id, id, content, text: content, senderNexoId: from, timestamp: ts, status: 'delivered', _own: false }, extra || {}); };
const contacto = (id, name, at) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 40 * DIA, lastSeen: 0, online: false, unreadCount: 0, lastMessage: 'Hola', lastMessageAt: at });

const viejo = msg(ID.elena, 'La llave está en la ESTACIÓN vieja, junto al reloj', now - 20 * DIA);
const enGrupo = msg(ID.ana, 'Llego a la estación a las ocho', now - 30 * MIN);
const chats = {
  [ID.ana]: [msg(ID.ana, 'Nos vemos en la Estación mañana', now - 10 * MIN), msg(ID.ana, 'Borrado: estación', now - 9 * MIN, { deleted: true }),
    msg(ID.ana, 'oculto estación', now - 8 * MIN, { hidden: true }), msg(ID.ana, JSON.stringify({ type: 'nexo_diag', t: 'estación' }), now - 7 * MIN),
    msg(ID.ana, '', now - 6 * MIN, { attachmentType: 'image', attachmentMeta: { once: true, caption: 'secreto de la estación' } })],
  [ID.beto]: [msg(ID.beto, 'Beto dice estación', now - 5 * MIN)],
  [ID.carla]: [msg(ID.carla, 'Carla dice estación', now - 4 * MIN)],
  [ID.dora]: [msg(ID.dora, 'Dora dice estación', now - 3 * MIN)],
  [ID.elena]: [viejo].concat(Array.from({ length: 300 }, (_, i) => msg(ID.elena, 'Mensaje de relleno ' + i, now - 19 * DIA + i * MIN))),
  [ID.fer]: [msg(ID.fer, 'Temporal estación', now - 2 * DIA), msg(ID.fer, '', now - 40 * MIN, { attachmentType: 'image', attachmentMeta: { caption: 'La estación de noche' } })],
  [GID]: [enGrupo],
};
const contacts = [contacto(ID.ana, 'Ana', now - 10 * MIN), contacto(ID.beto, 'Beto', now - 5 * MIN), contacto(ID.carla, 'Carla', now - 4 * MIN), contacto(ID.dora, 'Dora', now - 3 * MIN),
  contacto(ID.elena, 'Elena', now - 19 * DIA + 300 * MIN), contacto(ID.fer, 'Fer', now - 40 * MIN)];
for (let i = 0; i < 25; i++) {
  const id = 'nxotro' + String(1000 + i);
  contacts.push(contacto(id, 'Otro ' + i, now - (i + 1) * DIA));
  chats[id] = [msg(id, 'Clave limonero ' + i, now - (i + 1) * DIA)];
}

function helpers() {
  window.__bt = {
    vis(el) { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; },
    filas() { return Array.from(document.querySelectorAll('#nx-busca .nx-bus-row')).filter((e) => this.vis(e)).map((e) => ({ chat: e.querySelector('.nx-bus-chat').textContent, txt: e.querySelector('.nx-bus-txt').textContent, marca: Array.from(e.querySelectorAll('.nx-bus-hit')).map((x) => x.textContent), id: e.dataset.msgId })); },
    nomatch() { return this.vis(document.getElementById('main-contacts-nomatch')); },
    enVista(id) {
      const m = document.querySelector('.message[data-msg-id="' + id + '"]'), c = document.getElementById('messages-container'); if (!m) return false;
      const a = m.getBoundingClientRect(), b = c.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    },
    activo() { return document.body.classList.contains('chat-view-active') && window.NEXO.app.activeContact && window.NEXO.app.activeContact.nexoId; },
  };
}

(async () => {
  const browser = await PW.chromium.launch();
  try {
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true });
    const radio = new Radio(); radio.add(nA); nA.load();
    nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts, savedAt: now }));
    nA.files.set('nexo_groups.json', JSON.stringify({ groups: { [GID]: { id: GID, name: 'Viaje', members: [ID.ana, ID.fer], createdBy: ID.ana, createdAt: now - DIA, lastMessageAt: now - 30 * MIN, lastMessage: 'Ana: hola', unreadCount: 0 } }, st: {} }));
    nA.files.set('nexo_listview.json', JSON.stringify({ archived: { [ID.beto]: { at: now, m: false } }, hidden: { [ID.dora]: now }, savedAt: now }));
    Object.keys(chats).forEach((c) => nA.files.set('nexo_vault_msgs_v2_' + c + '.json', JSON.stringify({ messages: chats[c], savedAt: now })));
    const ph = await bootPhone(browser, 'A', nA, path.join(buildDir, 'dist'), { phone: true, logs, seedName: 'Yo', lang: 'es' });
    const P = ph.page, cdp = ph.cdp;
    await P.evaluate(([c, f, t]) => { localStorage.setItem('nexo_blocked', JSON.stringify({ [c]: 1 })); localStorage.setItem('nexo_disappear', JSON.stringify({ [f]: { ttl: 86400000, ts: t, by: '' } })); }, [ID.carla, ID.fer, now - 3 * DIA]);
    await P.reload();
    await P.waitForFunction(() => window.NEXO && window.NEXO.initialized, null, { timeout: 60000 });
    await P.evaluate(helpers);
    await P.waitForFunction(() => document.querySelectorAll('#main-contacts-list .ble-contact-row').length > 20, null, { timeout: 15000 });
    // el arranque lee y reordena los historiales (una vez) y borra lo vencido: se espera a que deje de escribir
    { let igual = 0, prev = ''; for (let i = 0; i < 80 && igual < 8; i++) { await sleep(250); const s = Array.from(nA.files).filter(([k]) => /msgs/.test(k)).map(([k, v]) => k + String(v).length).join(); igual = s === prev ? igual + 1 : 0; prev = s; } }

    const tap = async (sel) => {
      const c = await P.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
      if (!c) return false;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [c] }); await sleep(60);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return true;
    };
    const filas = () => P.evaluate(() => window.__bt.filas());
    const espera = async (fn, ms) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(50); } };
    const escribe = async (s) => { await tap('#nexo-contacts-search-input'); await P.keyboard.press('Control+A'); await P.keyboard.press('Backspace'); await P.keyboard.type(s, { delay: 40 }); };
    const lista = () => P.evaluate(() => document.getElementById('nx-busca') && document.getElementById('nx-busca').dataset.listo === '1');
    const foto = async (f) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await P.screenshot({ path: path.join(shots, f) }); } };

    // ---------- E y R ----------
    const antes = new Map(nA.files);
    await escribe('estacion');
    await espera(lista, 8000);
    const e = await filas(); r.E_filas = e;
    check('E_encuentra_en_orden', JSON.stringify(e.map((x) => x.chat)) === JSON.stringify(['Ana', 'Viaje', 'Fer', 'Elena']), e.map((x) => x.chat));
    if (!e.length) { fin(); await browser.close(); process.exit(1); }
    check('E_marca_la_palabra', e.every((x) => x.marca.length === 1 && x.marca[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === 'estacion'), e.map((x) => x.marca));
    check('E_dice_quien', /^Ana: /.test(e[1].txt), e[1].txt);
    check('R_nada_oculto', !e.some((x) => /Beto|Carla|Dora|Borrado|oculto|secreto|Temporal/.test(x.chat + ' ' + x.txt)), e);
    check('E_sin_ningun_contacto', (await P.evaluate(() => window.__bt.nomatch())) === false);
    await foto('buscar_estacion.png');
    // el filtro aguanta un redibujo de la lista
    await P.evaluate(() => window.bleInterface._renderContactsListNow());
    check('E_aguanta_redibujo', (await filas()).length === 4);

    // ---------- C: nada nuevo escrito ----------
    const cambios = Array.from(nA.files.keys()).filter((k) => /msgs|busca|search/i.test(k) && nA.files.get(k) !== antes.get(k));
    check('C_no_escribe', cambios.length === 0, cambios);
    check('C_no_localStorage', !(await P.evaluate(() => JSON.stringify(Object.assign({}, localStorage)).toLowerCase())).includes('estaci'));

    // ---------- N ----------
    await escribe('limonero 2');
    await espera(async () => (await lista()) && (await filas()).length === 6, 8000);
    check('N_sin_abrir', (await filas()).length === 6, (await filas()).map((x) => x.txt)); // 2 y 20-24
    await escribe('l'); await sleep(700);
    check('N_una_letra_no', (await filas()).length === 0);
    await escribe('zzqx'); await espera(lista, 8000);
    check('N_nada', (await filas()).length === 0 && (await P.evaluate(() => window.__bt.nomatch())));

    // ---------- T: el mensaje viejo ----------
    await escribe('reloj');
    await espera(async () => (await filas()).length === 1, 8000);
    await tap('#nx-busca .nx-bus-row');
    const t = await espera(() => P.evaluate(([c, i]) => window.__bt.activo() === c && window.__bt.enVista(i), [ID.elena, viejo.msgId]), 10000);
    check('T_abre_en_el_mensaje', !!t, await P.evaluate(() => window.__bt.activo()));
    await sleep(1200);
    check('T_se_queda_ahi', await P.evaluate((i) => window.__bt.enVista(i), viejo.msgId));
    await foto('buscar_salto.png');
    await P.evaluate(() => window.__nexoHandleBack());
    await espera(() => P.evaluate(() => !document.body.classList.contains('chat-view-active')), 4000);
    check('C_cerrado_sin_restos', await P.evaluate(() => { const b = document.getElementById('nx-busca'); return !b && window.NEXO_buscaMemoria() === 0; }));
    await escribe('a las ocho');
    await espera(async () => (await filas()).length === 1, 8000);
    await tap('#nx-busca .nx-bus-row');
    check('T_grupo', !!(await espera(() => P.evaluate(([c, i]) => window.__bt.activo() === c && window.__bt.enVista(i), [GID, enGrupo.msgId]), 8000)));
    await P.evaluate(() => window.__nexoHandleBack());
    await espera(() => P.evaluate(() => !document.body.classList.contains('chat-view-active')), 4000);

    // ---------- A: archivados ----------
    await escribe('estacion'); await espera(async () => (await filas()).length === 4, 8000);
    await tap('#nexo-archive-btn');
    const a = await espera(async () => { const f = await filas(); return (await lista()) && f.length === 1 ? f : null; }, 8000);
    check('A_solo_archivados', !!a && a[0].chat === 'Beto', a || await filas());
  } catch (err) { fallos.push('excepción: ' + (err && err.stack || err)); }
  await browser.close().catch(() => {});
  fin();
  process.exit(fallos.length ? 1 : 0);
})();
