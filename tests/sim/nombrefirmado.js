// F-221 (dueño 27-12: «Una vez que alguien, el que sea del grupo, agrega a una persona al grupo, en primero debe de aparecer con su nombre. Y eso lo
// tienen que ver todos para que sepan quién es»). Cuatro teléfonos con la app real por Bluetooth. A tiene de contactos a B, C y D (a D le puso un
// nombre en su libreta, «Dora plomera»); B, C y D no se conocen. A crea el grupo con B y C y luego agrega a D.
//  G1  al crear el grupo, B ve «Caro» y C ve «Beto» sin que se hayan escrito.
//  G2  a A no le consta cómo se llama D y D no ha contestado: A la ve «Pendiente» con el nombre que ella le puso; D no está dentro en ningún teléfono, ni
//      cuenta, ni se le manda nada del grupo. En cuanto se sabe entra sola: aviso «Nuevo en el grupo: Dora Ríos» y D en la lista, a la vez y en todos.
//  G3  D, antes de aceptar, ya sabe los nombres de B y C.
//  G4  el que A le puso a D en su libreta no viaja en ningún sobre ni se ve en ningún teléfono; en el grupo, tampoco en el de A.
//  G6  a A no le constaba el nombre de C (contacto de antes): se lo pide antes de crear el grupo y C entra ya con el suyo.
//  G5  un miembro no le cambia el nombre a otro (nombres firmados por él, o a nombre de otro); lo que la persona dice de sí misma manda.
//  G7  con una versión anterior en medio (C reenvía el estado sin nombres a B, que no lo tenía): B se los pide a quien los tiene.
//  G8  un grupo de antes, sin nombres guardados: al abrir la app se reparten una vez.
//  G9  grupo de antes y solo B con esta versión: quien falta no sale con el nombre de la libreta de otro; escribe y sale con el suyo.
//  G11 al actualizar, un contacto de antes que nunca escribió sigue en la lista de A, con el nombre que A le tenía (que no viaja) hasta saber el suyo;
//      los de la lista, los de la cuenta y los que reciben son los mismos.
//  G10 un miembro que no puede agregar completa los que faltan, una vez.
// Uso: node nombrefirmado.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], asymmetric: true };
const NOM = { A: 'Ana', B: 'Beto', C: 'Caro', D: 'Dora Ríos' }, APODO = 'Dora plomera';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [], ID = /NX[0-9A-Z]{8}/i;
class DL extends ResourceLoader { fetch(u) { const f = path.join(dist, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe')); } }
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const win = new JSDOM(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; w.localStorage.setItem('nexo_display_name', NOM[name]); w.NEXO_GNOM_MS = 3000; } }).window;
  if (name !== 'D') win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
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

const r = { prueba: 'nombrefirmado' };
(async () => {
  const fallos = [], ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const radio = new Radio(), L = ['A', 'B', 'C', 'D'], nat = L.map((n, i) => new NativePhone(n, 'AA:AA:AA:AA:AA:0' + (i + 1), opts)); nat.forEach((n) => { radio.add(n); n.load(); });
  const [A, B, C, D] = await Promise.all(L.map((n, i) => boot(n, nat[i])));
  A.bi.togglePanel();
  for (let k = 0; k < 3; k++) {
    let add = null; for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.bi.isScanning) click(A, A.win.document.getElementById('ble-scan-btn')); }
    click(A, add); await sleep(1500);
  }
  A.bi.togglePanel(); await sleep(500);
  const libreta = (p) => p.bi.getBLEContacts(), con = (p, q) => libreta(p).find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === q.id);
  ok('contactos', await espera(() => [B, C, D].every((q) => con(A, q) && con(q, A)), 20000), libreta(A).map((c) => c.name));
  for (const q of [B, C, D]) { await A.bi.openChat(q.id); await sleep(400); manda(A, 'hola'); await sleep(1500); await cierra(A); }
  // el apodo, por la ficha
  await A.bi.openChat(D.id); await sleep(400); const ad = A.win.document; click(A, ad.getElementById('chat-contact-name')); await sleep(300);
  const ib = ad.querySelector('.nx-info-name'); if (ib) { ib.value = APODO; ib.dispatchEvent(new A.win.Event('change')); } await sleep(300); ad.querySelectorAll('.nx-panel').forEach((p) => p.remove()); await cierra(A);
  ok('apodo', con(A, D).name === APODO, con(A, D).name);
  // crear
  const sale = [], envia = A.bi.sendChatMessage; A.bi.sendChatMessage = function () { sale.push(JSON.stringify(Array.from(arguments).map((x) => (typeof x === 'function' ? '' : x)))); return envia.apply(A.bi, arguments); };
  { const l = libreta(A), c = l.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === C.id); delete c.suyo; A.win.vaultSaveContacts(l); } ok('G6_C_no_consta', A.bi.groups.nombreQueDice(C.id) === '');
  A.win.NEXO_newGroupWith(); await sleep(400); const h = ad.getElementById('nexo-group-sheet');
  h.querySelectorAll('.nexo-pick-row input').forEach((cb) => { if (cb.dataset.nx !== D.id) { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); } });
  const nm = h.querySelector('#nexo-group-name'); nm.value = 'Amigos'; nm.dispatchEvent(new A.win.Event('input')); click(A, h.querySelector('#nexo-group-create'));
  const gid = await (async () => { let g; await espera(() => (g = Object.keys(A.bi.groups.list)[0]), 5000); return g; })(), G1 = (p) => p.bi.groups.get(gid);
  ok('G1_crear', await espera(() => (G1(B).s && G1(C).s && B.bi.groups.memberName(C.id) === 'Caro' && C.bi.groups.memberName(B.id) === 'Beto'), 40000), [B.bi.groups.memberName(C.id), C.bi.groups.memberName(B.id)]);
  ok('G6_entra_con_el_suyo', sale.some((x) => /Creó el grupo/.test(x) && /Caro/.test(x)), sale.length); await sleep(3000);
  // a A no le consta cómo se llama D (contacto de antes de esta versión)
  { const l = libreta(A), c = l.find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === D.id); delete c.suyo; A.win.vaultSaveContacts(l); } await sleep(500);
  ok('G6_no_consta', A.bi.groups.nombreQueDice(D.id) === '', A.bi.groups.nombreQueDice(D.id));
  // agregar, por los ajustes del grupo. Nadie sabe nada de D: ni B ni C lo tienen
  B.bi.removeContact(D.id); C.bi.removeContact(D.id);
  for (const p of [B, C]) { await espera(() => filas(p).some((x) => nombre(x) === G), 10000); await abre(p, G); }
  const visto = {}; for (const [k, p] of [['B', B], ['C', C]]) { const f = p.bi.groups._applied; p.bi.groups._applied = function (g, ap) { const x = f.apply(this, arguments); if (g.s && g.s.m.includes(D.id) && !visto[k]) visto[k] = [1, this.memberName(D.id)]; return x; }; }
  for (const p of [B, C]) { await p.win.NEXO_openGroupSettings(gid); p.win.document.querySelectorAll('.nx-panel').forEach((e) => e.remove()); } // F-237: se lee la primera vez
  await A.win.NEXO_openGroupSettings(gid); await sleep(300); click(A, ad.querySelector('#nexo-gset .gset-add')); await sleep(300);
  const pk = ad.querySelector('#nexo-gset-addl .gset-pick[data-nx="' + D.id + '"] input'); if (pk) { pk.checked = true; pk.dispatchEvent(new A.win.Event('change')); }
  let calla = true, dijo = null; { const f = A.bi._notePeerName; A.bi._notePeerName = function (nx, n) { if (calla && String(nx).toLowerCase() === D.id) { dijo = n; return; } return f.call(A.bi, nx, n); }; } // D aún no ha contestado
  const t0 = Date.now(); click(A, ad.querySelector('#nexo-gset-addl .gset-save'));
  const chat = (p) => p.win.document.getElementById('messages-container').textContent, cab = (p) => p.win.document.getElementById('chat-contact-subtitle').textContent, feo = /Alguien nuevo|Sin nombre|Dora/;
  const enLista = (p) => { p.win.NEXO_openGroupSettings(gid); const x = Array.from(p.win.document.querySelectorAll('#nexo-gset .gset-member')).map((e) => ({ nx: e.dataset.nx, n: e.querySelector('.gset-member-name').textContent })); const q = Array.from(p.win.document.querySelectorAll('#nexo-gset .gset-pend')).map((e) => e.textContent); p.win.document.querySelectorAll('.nx-panel').forEach((e) => e.remove()); return { x, q }; };
  await sleep(6000); await abre(A, G);
  { const l = enLista(A), alD = sale.filter((x) => /nexo_grp/.test(x) && x.toLowerCase().includes('"' + D.id + '",')).length;
    ok('G2_pendiente', l.q.length === 1 && l.q[0].includes(APODO) && /Pendiente/.test(l.q[0]) && l.x.length === 3, l);
    ok('G2_no_lee', [A, B, C].every((p) => !G1(p).s.m.includes(D.id)) && !D.bi.groups.get(gid) && !alD, alD); }
  ok('G2_aun_no_sale', [A, B, C].every((p) => !/Nuevo en el grupo/.test(chat(p)) && !feo.test(chat(p)) && /^3 /.test(cab(p)) && !feo.test(cab(p)) && !ID.test(chat(p))), [A, B, C].map((p) => cab(p) + '|' + chat(p).slice(-90)));
  calla = false; ok('G2_contesta', await espera(() => dijo, 15000), dijo); A.bi._notePeerName(D.id, dijo || 'Dora Ríos');
  ok('G2_llega', await espera(() => [B, C].every((p) => G1(p).s.m.includes(D.id)), 30000)); r.tarda_s = (Date.now() - t0) / 1000;
  ok('G2_al_llegar', !!visto.B && !!visto.C && [visto.B, visto.C].every((x) => x[1] === 'Dora Ríos'), visto); ok('G2_ya_no_pendiente', !G1(A).pa);
  ok('G2_el_suyo', await espera(() => [B, C].every((p) => p.bi.groups.memberName(D.id) === 'Dora Ríos'), 30000), [B, C].map((p) => p.bi.groups.memberName(D.id))); await sleep(500);
  ok('G2_letrero', await espera(() => [A, B, C].every((p) => (chat(p).match(/Nuevo en el grupo: Dora Ríos/g) || []).length === 1 && !/plomera|Sin nombre/.test(chat(p)) && !ID.test(chat(p))), 8000), [A, B, C].map((p) => chat(p).slice(-120)));
  B.win.NEXO_openGroupSettings(gid); await sleep(400); const lista = Array.from(B.win.document.querySelectorAll('#nexo-gset .gset-member-name')).map((e) => e.textContent); B.win.document.querySelectorAll('.nx-panel').forEach((p) => p.remove());
  ok('G2_lista', ['Ana', 'Caro', 'Dora Ríos'].every((x) => lista.includes(x)), lista);
  ok('G3_D_los_ve', await espera(() => D.bi.groups.isInvited(gid) && D.bi.groups.memberName(B.id) === 'Beto' && D.bi.groups.memberName(C.id) === 'Caro', 20000), [D.bi.groups.memberName(B.id), D.bi.groups.memberName(C.id)]);
  A.bi.groups.sendText(gid, 'ya se sabe'); A.bi.groups._pushState(gid, B.id, true); await sleep(1500);
  const gr = sale.filter((x) => /nexo_grp/.test(x)); ok('G4_apodo', gr.length >= 2 && !gr.some((x) => x.includes(APODO)) && A.bi.groups.memberName(D.id) === 'Dora Ríos' && con(A, D).name === APODO, gr.filter((x) => x.includes(APODO)).map((x) => x.slice(0, 200)));
  A.win.NEXO_openGroupSettings(gid); await sleep(400); { const l = Array.from(ad.querySelectorAll('#nexo-gset .gset-member-name')).map((e) => e.textContent); ok('G4_en_el_mio', l.includes('Dora Ríos') && !l.includes(APODO), l); } ad.querySelectorAll('.nx-panel').forEach((p) => p.remove());
  // G5: C (que también puede agregar) manda otros nombres
  const falso = async (p, by, m) => { const e = { g: gid, by, t: Date.now(), m }; const kk = await p.win.NEXO_firmaNombres(e); return kk; };
  const f1 = await falso(C, C.id, { [D.id]: 'Mentira', [A.id]: 'Mentira' }), f2 = Object.assign({}, f1, { by: A.id }), f3 = Object.assign({}, f1, { m: { [D.id]: 'Otra' } });
  for (const f of [f1, f2, f3]) C.bi.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }), null, null, [B.id], null, { nn: f }); await sleep(4000);
  ok('G5_no_se_cambia', B.bi.groups.memberName(D.id) === 'Dora Ríos' && B.bi.groups.memberName(A.id) === 'Ana', [B.bi.groups.memberName(D.id), B.bi.groups.memberName(A.id)]);
  B.bi.groups.list[gid].nomA[D.id] = 'Como la puso Ana'; D.bi.groups.acceptInvite(gid);
  ok('G5_manda_lo_suyo', await espera(() => /Dora Ríos/.test(B.bi.groups.memberName(D.id)), 20000), B.bi.groups.memberName(D.id));
  // G7: B se queda sin nada de D y con el estado de antes; C (versión anterior: no conoce los nombres) se lo reenvía
  const olvida = (p) => { const g = G1(p); g.nom = {}; g.nomA = {}; delete g.nn; const l = libreta(p); l.forEach((c) => { delete c.suyo; }); p.win.vaultSaveContacts(l); };
  B.bi.removeContact(D.id); { const g = G1(B); olvida(B); g.sl = g.sl.filter((s) => !s.m.includes(D.id)); g.s = g.sl[g.sl.length - 1]; g.members = g.s.m.slice(); }
  delete G1(C).nn; C.bi.groups._syncAt = new C.win.Map(); C.bi.groups._pushState(gid, B.id, true);
  ok('G7_estado', await espera(() => G1(B).s.m.includes(D.id), 15000)); B.bi.groups._syncAt = new B.win.Map();
  ok('G7_los_pide', await espera(() => B.bi.groups.memberName(D.id) === 'Dora Ríos' && B.bi.groups.memberName(C.id) === 'Caro', 25000), [B.bi.groups.memberName(D.id), B.bi.groups.memberName(C.id)]);
  // G8: grupo de antes en los cuatro
  await sleep(1500); [A, B, C, D].forEach((p) => { olvida(p); delete G1(p).nv; clearTimeout((p.bi.groups._nomP || {})[gid]); p.bi.groups._save(); }); const antes = sale.length;
  [A, B, C, D].forEach((p) => p.bi.groups._nombresUnaVez());
  const todos = () => [A, B, C, D].every((p) => [A, B, C, D].every((q) => p === q || p.bi.groups.nombreQueDice(q.id) === NOM[q.name]));
  ok('G8_grupo_de_antes', await espera(todos, 25000), [A, B, C, D].map((p) => [A, B, C, D].map((q) => p.bi.groups.nombreQueDice(q.id)))); await sleep(4000);
  const van = sale.slice(antes).filter((x) => /nexo_grp/.test(x)).length; r.G8_salen_de_A = van; ok('G8_una_vez', van <= 12 && [A, B, C, D].every((p) => G1(p).nv === 1), van);

  // G11
  await cierra(A); { const np = A.bi._notePeerName; A.bi._notePeerName = function (nx, n) { return String(nx).toLowerCase() === D.id ? undefined : np.call(A.bi, nx, n); };
    olvida(A); const de0 = sale.length; await abre(A, G); const l = enLista(A); ok('G11_sigue', l.x.length === 4 && l.x.some((e) => e.nx === D.id && e.n === APODO) && /^4 /.test(cab(A)) && cab(A).includes(APODO), [l, cab(A)]);
    const id = A.bi.groups.sendText(gid, 'quien recibe'); await espera(() => A.bi.groups.st[id] && Object.keys(A.bi.groups.st[id].m).length >= 3, 5000);
    ok('G11_lista_cuenta_reciben', JSON.stringify(l.x.map((e) => e.nx).filter((x) => x !== A.id).sort()) === JSON.stringify(Object.keys(A.bi.groups.st[id].m).sort()), Object.keys(A.bi.groups.st[id].m)); await A.bi.groups._nombresReparte(G1(A)); await sleep(1500);
    // el historial que A le da a uno nuevo: los avisos de su pantalla, con el nombre de su libreta (también los que guardó una versión anterior), no van
    await A.win.vaultAppendMessage(gid, { msgId: 'gm' + Date.now() + 'aviso1', messageId: 'gm' + Date.now() + 'aviso1', _own: true, status: 'sent', timestamp: Date.now(), content: JSON.stringify({ type: 'nexo_txt', t: '👥 Expulsado del grupo: ' + APODO, gs: 1 }) });
    await A.win.vaultAppendMessage(gid, { msgId: 'gm' + Date.now() + 'testig', messageId: 'gm' + Date.now() + 'testig', _own: true, status: 'sent', timestamp: Date.now(), content: 'este sí va' });
    const d1 = sale.length; C.bi.sendChatMessage(A.id, JSON.stringify({ type: 'nexo_act', act: 'ghq', g: gid, since: 0 }), 'mhq' + Date.now()); ok('G11_historial', await espera(() => sale.slice(d1).some((x) => /ghr/.test(x) && /este sí va/.test(x)), 15000) && !sale.slice(d1).some((x) => /ghr/.test(x) && x.includes(APODO)), sale.slice(d1).filter((x) => x.includes(APODO)).map((x) => x.slice(0, 200)));
    ok('G11_no_viaja', !sale.slice(de0).some((x) => /nexo_grp/.test(x) && x.includes(APODO))); A.bi._notePeerName = np; D.bi.groups.sendText(gid, 'soy yo'); ok('G11_luego_el_suyo', await espera(() => A.bi.groups.memberName(D.id) === 'Dora Ríos' && /Dora Ríos/.test(cab(A)), 20000), [A.bi.groups.memberName(D.id), cab(A)]); }
  // B y D, lejos uno del otro: enlazados, D le dice su nombre a B al conectar y ya no falta nada que completar
  radio.block(nat[1], nat[3]); await espera(() => !B.bi._resolveDeviceIdForNexoId(D.id, false, 'text'), 15000);
  // G10: solo los administradores agregan; A no los da (versión anterior); C, que no es administrador, sí los tiene
  const vieja = (p) => { p.bi.groups._nombresFirma = async () => undefined; p.bi.groups._nombresReparte = async () => {}; G1(p).nv = G1(p).nc = 1; /* sin el reloj de G8: si no, mandaba su nombre él solo */ p.bi.groups._nombresUnaVez = () => {}; p.bi.groups._nombresPide = () => {}; const c0 = p.win.NEXO_groupCards; p.win.NEXO_groupCards = (g) => c0(g).map((c) => Object.assign({}, c, { name: (con(p, { id: c.nexoId.toLowerCase() }) || {}).name || '' })); };
  await A.bi.groups.change(gid, { oa: 1 }); await espera(() => [B, C, D].every((p) => G1(p).s.oa === 1), 15000); vieja(A); vieja(D); const nada = (p) => { olvida(p); delete G1(p).nq; /* a quién le toca preguntar: empieza por A, que contesta con las tarjetas (D contesta con su nombre) */ const l = libreta(p); l.forEach((c) => { if (c.name) c.name = String(c.nexoId || c.deviceUUID); delete c.displayName; delete c.nomT; }); p.win.vaultSaveContacts(l); };
  await sleep(1500); { const l = libreta(B); l.forEach((c) => { c.displayName = c.name; }); B.win.vaultSaveContacts(l); } nada(B); G1(B).nv = G1(B).nc = 1; delete G1(C).nc; delete G1(C).nn; let deC = 0; { const f = C.bi.groups._nombresReparte; C.bi.groups._nombresReparte = function () { deC++; return f.apply(this, arguments); }; } ok('G10_antes', B.bi.groups.nombreQueDice(D.id) === '', B.bi.groups.nombreQueDice(D.id));
  C.bi.groups._nombresUnaVez(); ok('G10_un_miembro', await espera(() => B.bi.groups.memberName(D.id) === 'Dora Ríos' && B.bi.groups.memberName(A.id) === 'Ana', 45000), [B.bi.groups.memberName(D.id), B.bi.groups.memberName(A.id)]); await espera(() => deC, 5000); await sleep(3000); ok('G10_una_vez', deC === 1 && G1(C).nc === 1, deC);
  // G9: C también es de antes; solo B tiene esta versión
  vieja(C); delete G1(A).nn; delete G1(C).nn; delete G1(D).nn; await sleep(500); nada(B); delete G1(B).nv; B.bi.groups._syncAt = new B.win.Map(); B.bi.groups._nombresUnaVez();
{ const ve = new Set(); for (let k = 0; k < 60; k++) { ve.add(B.bi.groups.memberName(D.id)); await sleep(200); } // A y C contestan con las tarjetas de antes, que llevan el nombre de su libreta; a D se le pregunta el suyo
    ok('G9_no_el_de_la_libreta', !ve.has(APODO), Array.from(ve)); }
  D.bi.groups.sendText(gid, 'aquí ando'); ok('G9_con_el_suyo', await espera(() => B.bi.groups.memberName(D.id) === 'Dora Ríos', 25000), B.bi.groups.memberName(D.id));

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5); if (r.errores.length) fallos.push('errores');
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('NOMBREFIRMADO ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, 'last_logs_nombrefirmado.txt'), logs.join('\n')); } catch (e) {}
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { try { fs.writeFileSync(path.join(__dirname, 'last_logs_nombrefirmado.txt'), logs.join('\n')); } catch (x) {} console.log('NOMBREFIRMADO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: String((e && e.stack) || e) }))); process.exit(1); });
