// F-221 (dueño 27-12: «el ID ya no debe de aparecer»): en un grupo, quien no es mi contacto sale con el nombre que dice tener, no con su ID.
// Tres teléfonos con la app real por Bluetooth. B crea el grupo con A y C; A no tiene a C en su libreta.
//  N1  un grupo de antes en el que C aún no ha dicho nada: en la cabecera del grupo y en la lista de personas de A sale «Contacto de B» (B creó el grupo), nunca un ID ni «Alguien nuevo»; si
//      quien lo agregó fue A, «Contacto de Ana»; y si tampoco se sabe el nombre de quien lo agregó, el del creador.
//  N2  C escribe: su mensaje, la cabecera, la lista de chats y la hoja «Llegó a N de M» dicen «Carla».
//  N3  su ficha enseña el nombre y, ahí sí, el ID.
//  N4  un contacto de A (B) también se llama Carla en su libreta: C sale con «~» delante.
//  N5  A menciona a C: ni en su teléfono ni en el de C sale el ID.
//  N6  sin nombre aún, su círculo es la silueta y no unas iniciales («AN»): en el chat del grupo, en la lista de miembros, en su ficha y en la
//      llamada de grupo (lista y baldosa); al saberse el nombre, la del chat ya pintado cambia a sus iniciales.
//  N7  B le tiene puesto un apodo a C y lo expulsa, lo vuelve a agregar y lo hace administrador: nada de lo que sale de su teléfono lleva el apodo
//      (ni el aviso ni las tarjetas de los miembros), también para quien tenga una versión de antes; en el suyo sí se lee.
// Uso: node nombregrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [], ID = /NX[0-9A-Z]{8}/i;
class DL extends ResourceLoader { fetch(u) { const f = path.join(dist, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe')); } }
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const win = new JSDOM(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; if (name !== 'B') w.localStorage.setItem('nexo_display_name', name === 'C' ? 'Carla' : 'Ana'); } }).window;
  win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800); return { name, native, win, bi: win.bleInterface, id: win.bleInterface.localNexoId.toLowerCase() };
}
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const espera = async (fn, ms) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { try { if (await fn()) return true; } catch (e) {} await sleep(150); } return false; };
const filas = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')), G = '👥 Amigos';
const nombre = (r) => (r.querySelector('.ble-contact-name') || {}).textContent;
async function abre(p, n) { await espera(() => filas(p).some((r) => nombre(r) === n), 15000); click(p, filas(p).find((r) => nombre(r) === n)); await sleep(700); }
function manda(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p, p.win.document.getElementById('send-btn')); }
const cierra = async (p) => { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); };

(async () => {
  const r = { prueba: 'nombregrupo' }, fallos = [], ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const radio = new Radio(), nat = ['A', 'B', 'C'].map((n, i) => new NativePhone(n, 'AA:AA:AA:AA:AA:0' + (i + 1), opts)); nat.forEach((n) => { radio.add(n); n.load(); });
  const [A, B, C] = await Promise.all(['A', 'B', 'C'].map((n, i) => boot(n, nat[i])));
  const d = A.win.document, burbujas = () => Array.from(d.querySelectorAll('#messages-container .msg-group-from[data-nx="' + C.id + '"] .msg-group-sender')).map((e) => e.textContent);
  B.bi.togglePanel();
  for (let k = 0; k < 2; k++) {
    let add = null; for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = B.win.document.querySelector('#ble-new-device > div button'); if (!add && !B.bi.isScanning) click(B, B.win.document.getElementById('ble-scan-btn')); }
    click(B, add); await sleep(2000);
  }
  B.bi.togglePanel(); await sleep(1000);
  for (const n of ['A', 'Ana', 'C', 'Carla']) if (filas(B).some((x) => nombre(x) === n)) { await abre(B, n); manda(B, 'hola ' + n); await sleep(2000); await cierra(B); }
  B.win.NEXO_newGroupWith(); await sleep(400);
  const h = B.win.document.getElementById('nexo-group-sheet');
  h.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new B.win.Event('change')); });
  const nm = h.querySelector('#nexo-group-name'); nm.value = 'Amigos'; nm.dispatchEvent(new B.win.Event('input')); click(B, h.querySelector('#nexo-group-create'));
  ok('grupo', await espera(() => [A, C].every((p) => filas(p).some((x) => nombre(x) === G)), 60000)); await sleep(2500);
  const gs = A.bi.groups, gid = Object.keys(gs.list)[0];
  A.bi.removeContact(C.id); await sleep(800);
  ok('C_no_es_contacto', !A.win.vaultLoadContacts().some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === C.id) && gs.get(gid).members.includes(C.id));

  // N1: como llega quien aún no ha dicho su nombre
  { const g0 = gs.list[gid]; g0.nom = {}; g0.nomA = {}; delete g0.nn; clearTimeout((gs._nomP || {})[gid]); gs._nomP = { [gid]: 1 }; } // un grupo de antes: nadie ha dado aún su nombre
  await abre(A, G); const cab = () => d.getElementById('chat-contact-subtitle').textContent;
  const deB = 'Contacto de ' + gs.memberName(B.id); ok('N1_cabecera', cab().includes(deB) && !/Alguien nuevo/.test(cab()) && !ID.test(cab()), cab());
  { const g0 = gs.list[gid], p0 = g0.por; g0.por = { [C.id]: A.id }; const x = gs.memberName(C.id); g0.por = { [C.id]: 'nxqqqqqqqq' }; const y = gs.memberName(C.id); g0.por = p0; ok('N1_quien_lo_agrego', x === 'Contacto de Ana' && y === deB, [x, y]); }
  // N6
  const sil = (raiz, sel) => { const l = Array.from(raiz ? raiz.querySelectorAll(sel) : []); return l.length > 0 && l.every((e) => !!e.querySelector('svg.nx-silueta') && !e.textContent.trim()); };
  const suAv = '#messages-container .msg-group-from[data-nx="' + C.id + '"] .msg-group-av';
  ok('N6_chat', sil(d, suAv), Array.from(d.querySelectorAll(suAv)).map((e) => e.textContent));
  A.win.NEXO_openGroupSettings(gid); await sleep(400);
  const fm = d.querySelector('#nexo-gset .gset-member[data-nx="' + C.id + '"]'); ok('N6_miembros', sil(fm, '.ble-contact-avatar') && fm.textContent.includes(deB), fm && fm.textContent);
  click(A, fm); await sleep(300); const f0 = d.getElementById('nexo-member-card');
  ok('N6_ficha', sil(f0, '.nx-mcard-av') && f0.querySelector('.nx-mcard-name').textContent === deB, f0 && f0.textContent); if (f0) f0.remove(); d.querySelectorAll('.nx-panel').forEach((p) => p.remove());
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:gcall', { detail: { gid: 'gcprueba01', cg: gid, dir: 'out', state: 'active', video: true, cameraOn: true, muted: false, host: A.id, members: [A.id, B.id, C.id], startedAt: Date.now(), since: Date.now(), legs: [{ nx: B.id, state: 'active' }, { nx: C.id, state: 'active' }] } })); await sleep(300);
  const ll = d.getElementById('nexo-gcall-screen'), av3 = ll && ll.querySelectorAll('.gc-members .ble-contact-avatar'), bal = ll && ll.querySelector('.gcs-tile[data-nx="' + C.id + '"]');
  ok('N6_llamada', !!av3 && av3.length === 3 && !!av3[2].querySelector('svg.nx-silueta') && sil(bal, '.nx-person-av') && !ID.test(ll.textContent), ll && ll.textContent);
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:gcall', { detail: null })); await sleep(300);
  // N2
  await abre(C, G); manda(C, 'soy yo');
  ok('N2_llega', await espera(() => /soy yo/.test(d.getElementById('messages-container').textContent), 30000));
  ok('N2_burbuja', burbujas().length >= 2 && burbujas().every((x) => x === 'Carla'), burbujas()); // también «Se unió al grupo», ya pintada sin su nombre
  { const l = Array.from(d.querySelectorAll(suAv)); ok('N6_cambia', l.length >= 2 && l.every((e) => !e.querySelector('svg') && e.textContent === l[l.length - 1].textContent), l.map((e) => e.textContent)); }
  await cierra(A); const fila = () => { const f = filas(A).find((x) => nombre(x) === G); return f ? f.textContent : ''; };
  ok('N2_lista', await espera(() => /Carla: soy yo/.test(fila()), 5000), fila());
  await abre(A, G); ok('N2_cabecera', /Carla/.test(cab()) && !ID.test(cab()), cab());
  manda(A, 'hola a todos'); await sleep(2500);
  const pal = Array.from(d.querySelectorAll('#messages-container .message.own')).pop(); click(A, pal && pal.querySelector('.msg-status')); await sleep(300);
  const hoja = d.getElementById('nexo-gstatus-sheet'); ok('N2_llego_a', !!hoja && /Carla/.test(hoja.textContent) && !ID.test(hoja.textContent), hoja && hoja.textContent); if (hoja) hoja.remove();
  // N3
  click(A, d.querySelector('.msg-group-from[data-nx="' + C.id + '"]')); await sleep(300);
  const f = d.getElementById('nexo-member-card');
  ok('N3_ficha', !!f && f.querySelector('.nx-mcard-name').textContent === 'Carla' && ID.test(f.querySelector('.nx-mcard-id').textContent), f && f.textContent); if (f) f.remove();
  // N5
  manda(A, 'oye @Carla ven'); await sleep(200);
  const mio = Array.from(d.querySelectorAll('#messages-container .message.own')).pop().textContent;
  await espera(() => /ven/.test(C.win.document.getElementById('messages-container').textContent), 20000);
  const suyo = Array.from(C.win.document.querySelectorAll('#messages-container .message:not(.own) .msg-content')).map((x) => x.textContent).filter((x) => /oye/.test(x)).join();
  ok('N5_mencion', /@Carla/.test(mio) && !ID.test(mio) && /@Carla/.test(suyo) && !ID.test(suyo), [mio, suyo]);
  // N4
  await cierra(A); await abre(A, 'B'); click(A, d.getElementById('chat-contact-name')); await sleep(300);
  const i = d.querySelector('.nx-info-name'); if (i) { i.value = 'Carla'; i.dispatchEvent(new A.win.Event('change')); } await sleep(300); d.querySelectorAll('.nx-panel').forEach((p) => p.remove());
  await cierra(A); await abre(A, G);
  ok('N4_no_se_confunde', gs.memberName(B.id) === 'Carla' && burbujas().length > 0 && burbujas().every((x) => x === '~Carla'), [gs.memberName(B.id), burbujas()]);

  // N7
  const APODO = 'Zutano Pesado', sale = [], envia = B.bi.sendChatMessage; B.bi.sendChatMessage = function (a) { sale.push(JSON.stringify(Array.from(arguments).map((x) => (typeof x === 'function' ? '' : x)))); return envia.apply(B.bi, arguments); };
  const bd = B.win.document, bgs = B.bi.groups; await B.bi.openChat(C.id); await sleep(500); click(B, bd.getElementById('chat-contact-name')); await sleep(300);
  const ib = bd.querySelector('.nx-info-name'); if (ib) { ib.value = APODO; ib.dispatchEvent(new B.win.Event('change')); } await sleep(300); bd.querySelectorAll('.nx-panel').forEach((p) => p.remove());
  await cierra(B); await abre(B, G); ok('N7_apodo', bgs.memberName(C.id) === APODO, bgs.memberName(C.id));
  const enB = () => bd.getElementById('messages-container').textContent;
  bgs.setAdmins(gid, [C.id]); ok('N7_admin', await espera(() => gs.state(gid).ad.includes(C.id), 30000));
  bgs.kick(gid, C.id); ok('N7_expulsa', await espera(() => gs.state(gid).m.indexOf(C.id) < 0, 30000));
  bgs.addMembers(gid, [C.id], B.win.NEXO_groupCards({ members: bgs.state(gid).m.concat(C.id) })); ok('N7_agrega', await espera(() => gs.state(gid).m.includes(C.id), 30000)); await sleep(1500);
  const avisos = sale.filter((x) => /nexo_grp/.test(x)), con = avisos.filter((x) => x.includes(APODO)); r.N7_salen = avisos.length;
  ok('N7_no_sale', avisos.length >= 5 && !con.length, con.map((x) => x.replace(/\\+/g, '').replace(new RegExp('^.*(.{60}' + APODO + '.{20}).*$'), '$1')));
  ok('N7_tarjeta', avisos.some((x) => /publicKey/.test(x) && /Carla/.test(x)));
  ok('N7_en_el_mio', ['Ahora es admin: ', 'Expulsado del grupo: ', 'Nuevo en el grupo: '].every((x) => enB().includes(x + APODO)), enB().slice(-300));
  const copias = (await B.win.vaultLoadMessages(A.id)).concat(await B.win.vaultLoadMessages(C.id)).filter((m) => /nexo_grp/.test(m.content || '') && m.content.includes(APODO)); ok('N7_ni_en_las_copias', !copias.length, copias.length);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5); if (r.errores.length) fallos.push('errores');
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('NOMBREGRUPO ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_nombregrupo.txt'), logs.join('\n')); } catch (e) {}
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('NOMBREGRUPO ' + JSON.stringify({ prueba: 'nombregrupo', resultado: 'FALLO', error: String((e && e.stack) || e) })); process.exit(1); });
