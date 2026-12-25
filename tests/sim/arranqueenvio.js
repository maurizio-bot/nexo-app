// F-ROTID2 (24-12): lo que se manda o llega en el rato en que la app aún no leyó su propio Nexbeat ID (arranque con el almacén lento).
// El ID propio va en los datos autenticados del cifrado, en el remitente de cada paquete y en «¿esto es para mí?». Sin él, el texto salía
// sellado con remitente vacío (el otro no lo abría), en un grupo salía también para uno mismo, la sincronía iba de «unknown» y lo que
// llegaba con destino se tomaba por ajeno (de paso). La app real (dist), A y B por Bluetooth:
//  E0  A se cierra y se abre en frío con el ID tardando 6 s; se escribe a B antes de tenerlo: llega y queda ✓✓.
//  E1  texto corto escrito con el ID sin leer (1,5 s): B lo recibe a la primera (sin «No se pudo descifrar») y A ve ✓✓.
//  E2  lo mismo con un texto largo (por trozos).
//  E2b borrado «para mí» mientras esperaba el ID: no sale.
//  E3  un paquete con destino («to») que llega a A mientras arranca es suyo: se abre, no se guarda para reenviarlo.
//  E3b lo mismo por trozos (texto largo por un puente): ni se guarda para reenviarlo ni se confirma sin mostrarlo.
//  E4  texto a un grupo (escrito en su chat): no dice «sin permiso», sus copias quedan ya en disco, le llega a B y A no se cuenta a sí mismo.
//  E4b borrado antes de que saliera: no sale.
//  E4c en un grupo donde no puedo escribir, no sale ni quedan copias que salgan luego.
//  E5  sincronía pedida y contestada en ese rato: nada sale de A con remitente vacío o «unknown».
//  E6  el ID tarda más de 40 s: lo que llega no se abre sin él ni se pierde.
//  E7  la app se cierra mientras un mensaje de grupo espera el ID: al abrirla llega y queda ✓✓.
// Uso: node arranqueenvio.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(p, guardado) {
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); Object.keys(guardado || {}).forEach((k) => win.localStorage.setItem(k, guardado[k]));
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.WebSocket = function (u) { return new NoNetWS(u); };
    },
  });
  const win = dom.window; p.win = win;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  p.win = win;
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(200); } return null; }
const vis = (c) => { const s = String(c == null ? '' : c); if (s.charAt(0) === '{') { try { const o = JSON.parse(s); if (o && typeof o.t === 'string') return o.t; } catch (e) {} } return s; };
const own = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).find((m) => m._own && vis(m.content).trim() === text);
const stOf = async (p, chat, text) => { const m = await own(p, chat, text); return m ? m.status : null; };
const sinAbrir = (who, from) => logs.slice(from).filter((l) => l.indexOf('[' + who + '] ') >= 0 && /No se pudo descifrar/.test(l)).length;

// El teléfono `p` «arranca»: su NEXO ID no está cargado durante `ms` (como entre el inicio y la lectura del NEXO ID del almacén)
function startingUp(p, ms) {
  const bi = p.win.bleInterface, id = bi.localNexoId;
  bi.localNexoId = null;
  bi._nexoIdP = new Promise((res) => setTimeout(() => { bi.localNexoId = id; res(id); }, ms));
}

const recibido = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).some((m) => !m._own && vis(m.content).trim() === text);
// Lo que manda A con el remitente vacío o «unknown» (se mira en la puerta del nativo)
const malos = [];
function vigila(p) {
  const pl = p.win.bleInterface.nativePlugin, orig = pl.sendMessage;
  pl.sendMessage = function (o) {
    const s = String((o && (o.message || o.content)) || '');
    if (/"(fr|from)":"(unknown)?"/.test(s)) malos.push(s.substring(0, 140));
    return orig.apply(this, arguments);
  };
}

(async () => {
  const r = { prueba: 'arranqueenvio', build: path.basename(buildDir) }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', base) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', base) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const bi = () => A.win.bleInterface;
  const idA = bi().localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  bi().togglePanel(); const paired = await addFound(A, 'B'); bi().togglePanel();
  if (!paired) throw new Error('no empareja');
  const visto = async (t) => /delivered|read/.test(String(await stOf(A, idB, t)));
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B');
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A');
  ok('E_saludos', (await waitFor(async () => (await visto('hola B')) && /delivered|read/.test(String(await stOf(B, idA, 'hola A'))), 15000)) !== null);
  vigila(A);
  const sinId = () => !bi().localNexoId;

  let mark = logs.length;
  startingUp(A, 1500); sendText(A, 'corto al arrancar');
  ok('E1_sin_id_al_escribir', sinId());
  r.E1_s = await waitFor(() => visto('corto al arrancar'), 6000);
  ok('E1_entregado', r.E1_s !== null && await recibido(B, idA, 'corto al arrancar'));
  ok('E1_a_la_primera', sinAbrir('B', mark) === 0, sinAbrir('B', mark));

  await waitFor(() => !sinId(), 5000); mark = logs.length;
  const largo = 'largo al arrancar ' + 'abcdefghi '.repeat(60).trim();
  startingUp(A, 1500); sendText(A, largo);
  r.E2_s = await waitFor(() => visto(largo), 10000);
  ok('E2_entregado', r.E2_s !== null && await recibido(B, idA, largo));
  ok('E2_a_la_primera', sinAbrir('B', mark) === 0, sinAbrir('B', mark));

  // E2b (F-ROTID3): un texto 1 a 1 que borro «para mí» mientras espera el ID no sale al tenerlo; el siguiente sí
  await waitFor(() => !sinId(), 5000);
  startingUp(A, 1500); sendText(A, 'borrado antes de salir');
  await waitFor(() => own(A, idB, 'borrado antes de salir'), 1000);
  const mb = ((await own(A, idB, 'borrado antes de salir')) || {}).msgId || '';
  ok('E2b_sin_id_al_borrar', !!mb && sinId());
  const burb = A.win.document.querySelector('.message[data-msg-id="' + mb + '"]');
  if (burb) burb.dispatchEvent(new A.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await waitFor(() => A.win.document.querySelector('.mm-del-me'), 1000);
  const bdel = A.win.document.querySelector('.mm-del-me'); ok('E2b_menu_borrar', !!bdel); click(A.win, bdel);
  sendText(A, 'el siguiente al borrado');
  ok('E2b_el_siguiente_llega', (await waitFor(() => recibido(B, idA, 'el siguiente al borrado'), 10000)) !== null); await sleep(1500);
  ok('E2b_el_borrado_no', !(await recibido(B, idA, 'borrado antes de salir')));

  await waitFor(() => !sinId(), 5000);
  const devA = B.win.bleInterface._resolveDeviceIdForNexoId(idA, false, 'text');
  startingUp(A, 1500);
  B.win.bleInterface.ackSystem.sendWithRetry(devA, 'con destino', 'msgdestino0001', 7, { dst: idA }).catch(() => {});
  r.E3_s = await waitFor(() => recibido(A, idB, 'con destino'), 6000);
  ok('E3_es_suyo', r.E3_s !== null);
  ok('E3_no_lo_guarda_de_paso', !bi().relay.queue.some((q) => q.dst === idA), bi().relay.queue.map((q) => q.dst));

  await waitFor(() => !sinId(), 5000);
  const largo3 = 'con destino largo ' + 'jklmnopqr '.repeat(60).trim(); let dado = null;
  startingUp(A, 3000);
  B.win.bleInterface.ackSystem.sendChunkedMessage(devA, largo3, { dst: idA }, 'msgdestino0002', 8).then(() => { dado = 'si'; }, () => { dado = 'no'; });
  r.E3b_s = await waitFor(() => recibido(A, idB, largo3), 12000);
  ok('E3b_largo_es_suyo', r.E3b_s !== null && !bi().relay.queue.some((q) => q.dst === idA), { dado, cola: bi().relay.queue.map((q) => q.kind + ' ' + q.dst) });

  await waitFor(() => !sinId(), 5000);
  const gs = bi().groups, gid = gs.create('Familia', [idB]).id;
  gs.sendText(gid, 'primero al grupo');
  const enGrupo = (t) => waitFor(async () => (await B.win.vaultLoadMessages(gid)).some((m) => vis(m.content).trim() === t), 10000);
  ok('E4_grupo_listo', (await enGrupo('primero al grupo')) !== null);
  await bi().openChat(gid); await sleep(600);
  ok('E4_chat_abierto', bi()._activeChatDeviceId === gid);
  startingUp(A, 1500);
  sendText(A, 'al grupo al arrancar');
  await waitFor(() => own(A, gid, 'al grupo al arrancar'), 1000);
  const gm = ((await own(A, gid, 'al grupo al arrancar')) || {}).msgId || null;
  ok('E4_copia_en_disco_ya', (await waitFor(async () => !sinId() || (await A.win.vaultLoadMessages(idB)).some((m) => m.hidden && String(m.content).indexOf('al grupo al arrancar') >= 0), 1400)) !== null && sinId());
  r.E4_s = gm ? await enGrupo('al grupo al arrancar') : null;
  ok('E4_llega', r.E4_s !== null);
  const est = gm && gs.st[gm] ? Object.keys(gs.st[gm].m) : null;
  ok('E4_no_a_mi_mismo', !!est && est.length === 1 && est[0] === idB, est);
  ok('E4_sin_chat_conmigo', !(await A.win.vaultLoadMessages(idA)).length);
  await waitFor(() => !sinId(), 5000);
  startingUp(A, 1500);
  const g2 = gs.sendText(gid, 'borrado a tiempo'); await sleep(300); gs.olvidaEnvio(g2);
  gs.sendText(gid, 'el de después');
  ok('E4b_el_siguiente_llega', (await enGrupo('el de después')) !== null);
  ok('E4b_el_borrado_no', !(await B.win.vaultLoadMessages(gid)).some((m) => vis(m.content).trim() === 'borrado a tiempo'));

  // E4c: B crea un grupo donde solo él escribe; A escribe ahí antes de saber quién es: al saberlo no sale, ni queda una copia que salga al reconectar
  await waitFor(() => !sinId(), 5000);
  B.win.NEXO_newGroupWith(); await sleep(400);
  const hoja = B.win.document.querySelector('#nexo-group-sheet');
  hoja.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new B.win.Event('change')); });
  B.win.__nexoGrpOpts = { md: 'c', ow: 1, oa: 1, ad: [] };
  const antesB = Object.keys(B.win.bleInterface.groups.list); click(B.win, hoja.querySelector('#nexo-group-create')); await sleep(800); B.win.__nexoGrpOpts = null;
  const gid2 = Object.keys(B.win.bleInterface.groups.list).find((x) => antesB.indexOf(x) < 0);
  await waitFor(() => gs.get(gid2) && gs.state(gid2), 20000);
  if (gs.isInvited(gid2)) gs.acceptInvite(gid2);
  ok('E4c_grupo_solo_admins', !!gs.state(gid2) && gs.state(gid2).ow === 1 && !gs.canWrite(gid2));
  startingUp(A, 1500);
  const w4c = gs.sendText(gid2, 'no me dejan escribir');
  await waitFor(() => !sinId(), 5000); await sleep(1500);
  ok('E4c_sin_copias', !!w4c && !(await A.win.vaultLoadMessages(idB)).some((m) => m.hidden && String(m.content).indexOf('no me dejan escribir') >= 0));
  ok('E4c_fallido', !!gs.st[w4c] && gs.st[w4c].m[idB] === 'failed', gs.st[w4c]);

  await waitFor(() => !sinId(), 5000);
  startingUp(A, 1500);
  const devB = bi()._resolveDeviceIdForNexoId(idB, false, 'text');
  bi().ackSystem.sendSessionSync(devB, idB);
  B.win.bleInterface.ackSystem.sendSessionSync(devA, idA);
  await waitFor(() => !sinId(), 5000); await sleep(1500);
  ok('E5_remitente_siempre', !malos.length, malos.slice(0, 4));

  // E6: el ID tarda más que las dos esperas de 20 s: lo que llega no se intenta abrir sin él (se daba por visto y se perdía): entra al tenerlo
  await waitFor(() => !sinId(), 5000); mark = logs.length;
  await openChatWith(B, ['A', 'B']); // B tenía abierto el grupo que creó
  startingUp(A, 43000);
  sendText(B, 'con el ID muy lento');
  await waitFor(() => !sinId(), 50000);
  ok('E6_no_lo_abre_sin_id', sinAbrir('A', mark) === 0, sinAbrir('A', mark));
  r.E6_s = await waitFor(() => recibido(A, idB, 'con el ID muy lento'), 60000);
  ok('E6_entra', r.E6_s !== null);

  // E7: escrito a un grupo sin el ID y Android cierra la app en ese rato: al abrirla sale, y A no cuenta como destinatario (nunca pasaba a ✓✓)
  await bi().openChat(gid); await sleep(600);
  startingUp(A, 120000); sendText(A, 'cerrada a medias'); await sleep(900);
  ok('E7_sin_id', sinId());

  // E0, al final: A se cierra y se abre en frío
  const guardado = Object.assign({}, A.win.localStorage);
  A.win.close(); A.native.listeners = new Map();
  A.native.slowLoads = { re: /nexo_advertising_id/, ms: 6000 };
  const abre = boot(A, guardado);
  await waitFor(() => A.win !== undefined && A.win.bleInterface && A.win.document.querySelector('#main-contacts-list .ble-contact-row'), 20000);
  await openChatWith(A, ['B', 'A']);
  mark = logs.length; sendText(A, 'en frío');
  ok('E0_sin_id_al_escribir', sinId());
  r.E0_s = await waitFor(() => visto('en frío'), 30000);
  ok('E0_entregado', r.E0_s !== null && await recibido(B, idA, 'en frío'));
  ok('E0_a_la_primera', sinAbrir('B', mark) === 0, sinAbrir('B', mark));
  await abre;
  r.E7_s = await waitFor(async () => /delivered|read/.test(String(await stOf(A, gid, 'cerrada a medias'))), 60000);
  ok('E7_doble_palomita', r.E7_s !== null, [await stOf(A, gid, 'cerrada a medias'), Object.values(bi().groups.st).filter((e) => e.g === gid && idA in e.m).length]);
  ok('E7_sin_chat_conmigo', !(await A.win.vaultLoadMessages(idA)).length);

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('ARRANQUEENVIO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_arranqueenvio.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ARRANQUEENVIO ' + JSON.stringify({ prueba: 'arranqueenvio', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); fs.writeFileSync(path.join(__dirname, 'last_logs_arranqueenvio.txt'), logs.join('\n')); process.exit(1); });
