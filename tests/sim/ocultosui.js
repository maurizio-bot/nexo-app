// D-11, parte 1c: con un contacto y un grupo ocultos, NINGUNA pantalla los nombra (lista, buscador, archivados, enviar a…, reenviar, enviar contactos,
// crear grupo, estados, quién ve mis estados, marcas de juegos, bloqueados), y sus mensajes siguen llegando y guardándose.
// En cada pantalla se comprueba también que Ana, que no está oculta, SÍ sale (si no, la pantalla no se abrió y la prueba no diría nada).
// Chromium real a 360 px. Uso: node ocultosui.js <dir_build>
'use strict';
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const now = Date.now(), MIN = 60000, DIA = 86400000, r = {}, fallos = [], logs = [];
const ID = { ana: 'nxana00001', sec: 'nxsecre001', arc: 'nxsecre002', blo: 'nxsecre003' }, GID = 'grsecre001', GOK = 'grviaje001';
const RE = /Secret|nxsecre|grsecre/i;
const contacto = (id, name, at, un) => ({ nexoId: id, deviceUUID: id, name, addedAt: now - 40 * DIA, lastSeen: 0, online: false, unreadCount: un || 0, lastMessage: 'Hola', lastMessageAt: at });
const msg = (from, content, ts, own) => ({ msgId: 'msg_' + ts, messageId: 'msg_' + ts, id: 'msg_' + ts, content, text: content, senderNexoId: from, timestamp: ts, status: 'delivered', _own: !!own });
const grupo = (id, name) => ({ id, name, members: [ID.ana], createdBy: ID.ana, createdAt: now - DIA, lastMessageAt: now - 30 * MIN, lastMessage: 'hola', unreadCount: 2 });
(async () => {
  const browser = await PW.chromium.launch();
  try {
    const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true });
    const radio = new Radio(); radio.add(nA); nA.load();
    nA.files.set('nexo_vault_contacts.json', JSON.stringify({ contacts: [contacto(ID.ana, 'Ana', now - 10 * MIN), contacto(ID.sec, 'Secreta Uno', now - MIN, 3), contacto(ID.arc, 'Secreta Dos', now - 2 * MIN, 4), contacto(ID.blo, 'Secreto Tres', now - 3 * MIN)], savedAt: now }));
    nA.files.set('nexo_groups.json', JSON.stringify({ groups: { [GID]: grupo(GID, 'Plan Secreto'), [GOK]: grupo(GOK, 'Viaje') }, st: {} }));
    nA.files.set('nexo_listview.json', JSON.stringify({ archived: { [ID.arc]: { at: now, m: false } }, hidden: {}, savedAt: now }));
    nA.files.set('nexo_ocultos.json', JSON.stringify({ v: 1, s: 'ab'.repeat(16), g: [{ h: 'cd'.repeat(32), ids: [ID.sec, ID.arc, GID, ID.blo], vib: false }] }));
    nA.files.set('nexo_vault_msgs_v2_' + ID.ana + '.json', JSON.stringify({ messages: [msg(ID.ana, 'palabra de Ana', now - 10 * MIN), msg('yo', 'palabra mía', now - 9 * MIN, true)], savedAt: now }));
    nA.files.set('nexo_vault_msgs_v2_' + ID.sec + '.json', JSON.stringify({ messages: [msg(ID.sec, 'palabra Secreta', now - MIN)], savedAt: now }));
    const ph = await bootPhone(browser, 'A', nA, path.join(buildDir, 'dist'), { phone: true, logs, seedName: 'Yo', lang: 'es' });
    const P = ph.page; P.setDefaultTimeout(5000);
    await P.evaluate((b) => localStorage.setItem('nexo_blocked', JSON.stringify({ [b]: 1 })), ID.blo);
    // Desde el primer dibujo: si asoma un instante al arrancar, cuenta
    await P.addInitScript(() => { window.__asoma = []; const m = () => { const l = document.getElementById('main-contacts-list'); if (l && /Secret/.test(l.textContent)) window.__asoma.push(l.textContent.slice(0, 80)); }; new MutationObserver(m).observe(document, { childList: true, subtree: true }); });
    await P.reload();
    await P.waitForFunction(() => window.NEXO && window.NEXO.initialized && document.querySelector('#main-contacts-list .ble-contact-row'), null, { timeout: 60000 });
    const espera = async (fn, ms) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(50); } };
    // Mira la pantalla `sel` cuando Ana (o lo que toque) ya está en ella
    const mira = async (k, sel, debe) => {
      const txt = () => P.evaluate((s) => Array.from(document.querySelectorAll(s)).map((e) => e.textContent + ' ' + Array.from(e.querySelectorAll('[data-nx],[aria-label],[title]')).map((x) => [x.dataset.nx, x.getAttribute('aria-label'), x.title].join(' ')).join(' ')).join(' '), sel);
      const ok = await espera(async () => (debe || /Ana/).test(await txt()), 8000); await sleep(150); const t = await txt();
      r[k] = !!ok && !RE.test(t); if (!r[k]) fallos.push(k + (ok ? ': ' + (t.match(new RegExp('.{0,25}(' + RE.source + ').{0,25}', 'i')) || [''])[0] : ': no se abrió'));
    };
    const quita = (s) => P.evaluate((x) => document.querySelectorAll(x).forEach((e) => e.remove()), s);
    await mira('lista', '#main-contacts-list');
    r.no_asoma_al_arrancar = (await P.evaluate(() => window.__asoma.length)) === 0; if (!r.no_asoma_al_arrancar) fallos.push('asoma al arrancar');
    r.caja_sin_numero = await P.evaluate(() => !/4/.test((document.getElementById('nexo-archive-box') || document.querySelector('[id*="archiv"],[class*="arch"]') || { textContent: '' }).textContent)); if (!r.caja_sin_numero) fallos.push('la caja de archivados cuenta al oculto');
    r.sin_leer_no_los_cuenta = await P.evaluate((x) => !window.bleInterface.unreadSummary().some((u) => x.includes(u.chatId)), Object.values(ID).slice(1).concat(GID)); if (!r.sin_leer_no_los_cuenta) fallos.push('lo no leído los nombra');
    const tecla = (q) => P.evaluate((x) => { const e = document.querySelector('#nexo-contacts-search-input'); e.focus(); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, q);
    await tecla('a'); await mira('buscar_nombre', '#main-contacts-list'); await tecla('palabra'); await mira('buscar_mensaje', '#nx-busca', /palabra/); await tecla('nxsecre'); await sleep(500); await mira('buscar_id', '#main-contacts-list', /Ningún/);
    await tecla('');
    nA.emit('onSharedText', { text: 'compartido' }); await mira('enviar_a', '#nexo-sendto-sheet, #nexo-sendto-list, body > div:has(#nexo-sendto-search)'); await quita('body > div:has(#nexo-sendto-search)');
    await P.evaluate(() => window.NEXO_newGroupWith()); await mira('crear_grupo', '#nexo-group-sheet'); await P.evaluate(() => document.querySelector('#nexo-group-cancel').click());
    await P.evaluate(([a, b]) => { [a, b].forEach((nx) => { window.NEXO_applyStatus(nx, { op: 'add', sid: 's' + nx, text: 'mi día', ts: Date.now(), img: '' }); window.__nexoGameRecord(nx, 'c4', 'w', 5, 9); }); }, [ID.ana, ID.sec]);
    r.marcas = await P.evaluate(() => { const l = window.__nexoGameLeaderboard('c4').map((x) => x.name || ''); return l.includes('Ana') && !l.some((x) => /Secret/.test(x)); }); if (!r.marcas) fallos.push('marcas de juegos');
    await P.evaluate(() => { window.NEXO_statusPrivSheet(); const b = document.querySelector('#estado-priv input[value=except]'); if (b) b.click(); }); await mira('quien_ve_estados', '#estado-priv'); await quita('#estado-priv');
    await P.evaluate(() => { document.querySelector('#nexo-settings-btn').click(); }); await sleep(700); await P.evaluate(() => { const b = document.querySelector('#nexo-blocked-list'); if (!b) document.querySelectorAll('.nx-set-row[data-sec]').forEach((x) => { if (!document.querySelector('#nexo-blocked-list') && /seg|priv/i.test(x.dataset.sec)) x.click(); }); });
    await mira('bloqueados', '#nexo-blocked-list', /Ninguno|Secret/); await quita('#nexo-settings-sheet');
    await P.evaluate((a) => window.bleInterface.openChat(a), ID.ana); await espera(() => P.evaluate(() => !!document.querySelector('#messages-container .message.own .msg-content')), 8000);
    await P.evaluate(() => { const at = document.querySelector('.attachment-item[data-type="contact"], [data-type="contact"]'); if (at) at.click(); }); await mira('enviar_contactos', '#nexo-share-sheet', /Buscar|Enviar/); await quita('#nexo-share-sheet');
    await P.evaluate(() => document.querySelector('#messages-container .message.own .msg-content').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))); await espera(() => P.evaluate(() => !!document.querySelector('#nexo-msg-menu .mm-forward')), 5000);
    await P.evaluate(() => { const b = document.querySelector('#nexo-msg-menu .mm-forward'); if (b) b.click(); }); await mira('reenviar', '#nexo-forward-sheet'); await quita('#nexo-forward-sheet');
    // Siguen llegando: se apunta el mensaje y sube su cuenta, sin que asome
    await P.evaluate((s) => window.bleInterface.noteContactMessage(s, 'recado', Date.now(), 'msg_nuevo'), ID.sec);
    r.sigue_llegando = await P.evaluate((s) => (window.vaultLoadContacts().find((c) => c.nexoId === s) || {}).lastMessage === 'recado', ID.sec); if (!r.sigue_llegando) fallos.push('no apunta lo que llega');
    await P.evaluate(() => window.bleInterface._renderContactsListNow()); await mira('lista_tras_llegar', '#main-contacts-list');
    // Se borra el contacto (menú del contacto) o se sale del grupo: su marca de oculto se va con él y, si vuelve, vuelve a la vista. Unido a su
    // teléfono nuevo, no: el chat pasa al otro y sigue oculto, sin asomar
    const marca = () => JSON.parse(nA.files.get('nexo_ocultos.json')).g.reduce((l, g) => l.concat(g.ids), []).sort().join();
    await P.evaluate((x) => window.bleInterface.removeContact(x, 'el usuario lo borró (menú del contacto)'), ID.arc);
    r.borrado_se_quita = !!(await espera(() => !marca().includes(ID.arc) && marca().includes(ID.sec), 5000)); if (!r.borrado_se_quita) fallos.push('borrado: sigue apuntado como oculto (' + marca() + ')');
    await P.evaluate((x) => window.bleInterface.groups.leave(x), GID);
    r.grupo_dejado_se_quita = !!(await espera(() => !marca().includes(GID), 5000)); if (!r.grupo_dejado_se_quita) fallos.push('grupo dejado: sigue apuntado como oculto');
    await P.evaluate(([v, n]) => { const c = window.vaultLoadContacts(); c.push({ nexoId: n, deviceUUID: n, name: 'Secreta Uno', addedAt: Date.now() }); window.vaultSaveContacts(c); return window.bleInterface._mergeContactInto(v, n); }, [ID.sec, 'nxsecre009']);
    r.unido_sigue_oculto = !!(await espera(() => marca().includes('nxsecre009') && !marca().includes(ID.sec), 5000)); if (!r.unido_sigue_oculto) fallos.push('unido a su teléfono nuevo: no pasa (' + marca() + ')');
    await P.evaluate(() => window.bleInterface._renderContactsListNow()); await mira('lista_tras_unir', '#main-contacts-list');
  } catch (e) { fallos.push('error: ' + String(e && e.message || e).slice(0, 200)); }
  await browser.close();
  console.log('OCULTOSUI ' + JSON.stringify({ ok: !fallos.length, n: Object.keys(r).length, fallos })); process.exit(fallos.length ? 1 : 0);
})();
