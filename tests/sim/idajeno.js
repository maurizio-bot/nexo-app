// SEG-M5b: cada mensaje es de quien lo escribió. El id lo elige quien manda: otro contacto (o miembro del grupo) que cifra lo suyo con el
// mismo id no tapa el de verdad, ni al revés: los dos quedan, con su texto y su foto, por Bluetooth, Wi-Fi e internet, corto y por trozos.
// Uso: node idajeno.js <dir_build> <bt|net|lan|foto|grupo>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native, ls) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}

const PARTE = process.argv[3] || 'bt';
(async () => {
  const radio = new Radio(), nat = {}, P = {}, NS = ['A', 'B', 'C'];
  NS.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(NS.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const r = {}, wait = async (f, s) => { for (let k = 0; k < s * 10; k++) { if (await f()) return true; await sleep(100); } return false; };
  const bi = P.A.win.bleInterface, id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase(), idA = id('A'), idB = id('B'), idC = id('C');
  for (const n of ['B', 'C']) { bi.togglePanel(); r['empareja_' + n] = await addFound(P.A, n); bi.togglePanel(); await sleep(800); await openChatWith(P.A, n); await sendText(P.A, 'hola ' + n); await sleep(2500); await closeChat(P.A); }
  // por dónde le entra a A lo que mandan B y C
  let via = 'bt'; const oe = nat.A.emit;
  nat.A.emit = function (ev, d) {
    if (via !== 'bt' && ev === 'onPayloadReceived' && d && typeof d.content === 'string') { const q = [...bi._macToNexoId.entries()].find((e) => e[0] === String(d.deviceId).replace(/[^0-9a-z]/gi, '').toUpperCase() || e[0] === d.deviceId); const nx = q ? String(q[1]).toLowerCase() : null; if (nx) { (via === 'net' ? bi._onNetPayload : bi._onLanPayload).call(bi, nx, d.content); return; } }
    return oe.apply(this, arguments);
  };
  const lee = (cid) => P.A.win.vaultLoadMessages(cid), manda = (n, a, txt, mid) => Promise.resolve(P[n].win.bleInterface.sendChatMessage(a, txt, mid)).catch(() => {});
  const nid = (() => { let k = 0; return () => 'msg' + Date.now() + 'aj' + (k++); })();
  const tiene = (cid, txt, s) => wait(async () => (await lee(cid)).some((m) => !m._own && m.content === txt), s || 12);
  const largo = (t) => t + ' ' + 'z'.repeat(700);
  const muyLargo = (t) => t + ' ' + 'z'.repeat(6000);
  const foto = (n, mid, t) => { const w = P[n].win.bleInterface; Promise.resolve(w.sendFile(idA, mid, Buffer.from(t + ' ' + 'q'.repeat(6000)).toString('base64'), { type: 'image', name: 'f.jpg', mime: 'image/jpeg', to: idA })).catch(() => {}); };
  const suFoto = async (cid, mid) => { const l = await lee(cid), m = l.find((x) => x.attachmentType === 'image' && String(x.msgId).indexOf(mid) === 0); if (!m) return ''; const b = m.attachmentPayload && m.attachmentPayload.length > 16 ? m.attachmentPayload : m.attachmentRef ? await P.A.win.vaultLoadFile(m.attachmentRef) : ''; return Buffer.from(b || '', 'base64').toString().split(' ')[0]; };

  for (const v of ['bt', 'net', 'lan'].filter((x) => x === PARTE)) {
    via = v;
    for (const [que, f] of [['corto', (t) => t], ['largo', largo]]) {
      const x = nid(), c = f(v + que + 'C'), b = f(v + que + 'B');
      await openChatWith(P.A, 'B'); // el chat de B abierto mientras llega lo de C
      await manda('C', idA, c, x); r[v + '_' + que + '_C'] = await tiene(idC, c);
      await manda('B', idA, b, x); r[v + '_' + que + '_B'] = await tiene(idB, b);
      await closeChat(P.A);
    }
  }
  via = 'bt';
  if (PARTE === 'net') { // 51 de quien no es contacto, retenidos en memoria (tope 50): el que salió se sabe perdido por su autor y su id (sin ✓✓)
    const pk = Buffer.concat([Buffer.from([48, 89]), Buffer.alloc(63, 5)]).toString('base64'); for (let k = 0; k < 51; k++) bi._msgRequest('nxzzzz9999', 'X', pk, () => {}, 'msgret' + k);
    r.retenidos_50 = (bi._held || []).length === 50; r.el_que_salio = !!bi._heldFuera && bi._heldFuera.has('nxzzzz9999|msgret0');
  }
  if (PARTE === 'foto') {
  const f1 = nid(), f2 = nid();
  foto('C', f1, 'fotoC1'); await wait(async () => (await suFoto(idC, f1)) === 'fotoC1', 20); foto('B', f1, 'fotoB1');
  r.foto_B_despues = await wait(async () => (await suFoto(idB, f1)) === 'fotoB1', 20); r.foto_C_sigue = (await suFoto(idC, f1)) === 'fotoC1';
  foto('B', f2, 'fotoB2'); await wait(async () => (await suFoto(idB, f2)) === 'fotoB2', 20); foto('C', f2, 'fotoC2');
  await wait(async () => (await suFoto(idC, f2)) === 'fotoC2', 20); await sleep(500); r.foto_B_antes = (await suFoto(idB, f2)) === 'fotoB2';

  // Al borrar una foto se va también su miniatura con el nombre de antes (solo el id)
  const mini = 'nexo_thumb_' + f1 + '.b64'; nat.A.files.set(mini, 'bWluaQ==');
  r.borra_foto = await P.A.win.vaultDeleteMessage(idC, f1); await sleep(500); r.borra_miniatura_vieja = !nat.A.files.has(mini);

  // C contesta con el id de un mensaje MÍO de su chat: el mío no cambia
  const mio = nid(); await manda('A', idC, 'esto lo dije yo', mio);
  P.A.win.vaultAppendMessage && await P.A.win.vaultAppendMessage(idC, { msgId: mio, content: 'esto lo dije yo', _own: true, status: 'sent', timestamp: Date.now() });
  await manda('C', idA, 'nunca lo dijiste', mio); r.suyo_entra = await tiene(idC, 'nunca lo dijiste');
  r.el_mio_sigue = (await lee(idC)).some((m) => m._own && m.content === 'esto lo dije yo');

  }
  // Grupo: C se adelanta con el id de un mensaje de B, y después repite el de otro que ya estaba
  if (PARTE === 'grupo') {
  NS.forEach((n) => { const w = P[n].win; w.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { w.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50)); });
  const gid = bi.groups.create('Tres', [idB, idC]).id;
  bi.groups.sendText(gid, 'hola grupo');
  r.grupo = await wait(() => ['B', 'C'].every((n) => { const g = P[n].win.bleInterface.groups.get(gid); return g && !g.invited && !g.pending; }), 20); await sleep(1500);
  if (!r.grupo) { console.log('IDAJENO_GRUPO ' + JSON.stringify({ resultado: 'FALLO', error: 'sin grupo', r })); if (process.env.DBG) console.log(logs.filter((l) => /GROUP|GRUPO/i.test(l)).slice(-20).join('\n')); process.exit(0); }
  const gm = (n, t, mid) => { try { return Promise.resolve(P[n].win.bleInterface.groups.sendText(gid, t, mid, null, [idA])).catch(() => {}); } catch (e) { return null; } };
  const enG = (t, de, s) => wait(async () => (await lee(gid)).some((m) => m.content === t && String(m.senderNexoId).toLowerCase() === de), s || 15);
  const g1 = 'gm' + Date.now() + 'aja1', g2 = 'gm' + Date.now() + 'aja2';
  r.abre_grupo = await openChatWith(P.A, '👥 Tres');
  gm('C', 'grupoC1', g1); r.grupo_C1 = await enG('grupoC1', idC); gm('B', 'grupoB1', g1); r.grupo_B1 = await enG('grupoB1', idB);
  gm('B', 'grupoB2', g2); r.grupo_B2 = await enG('grupoB2', idB); gm('C', 'grupoC2', g2); r.grupo_C2 = await enG('grupoC2', idC); r.grupo_B2_sigue = await enG('grupoB2', idB, 2); r.grupo_C1_sigue = await enG('grupoC1', idC, 2);
  const enPantalla = () => Array.from(P.A.win.document.querySelectorAll('#messages-container .message')).map((e) => e.textContent).join('|');
  r.se_ven_los_dos = await wait(() => ['grupoC1', 'grupoB1', 'grupoB2', 'grupoC2'].every((t) => enPantalla().includes(t)), 10);
  // B elimina el suyo para todos: se va el de B y queda el de C
  await manda('B', idA, JSON.stringify({ type: 'nexo_act', act: 'del', id: g1, g: gid }), nid()); await sleep(3000);
  r.borra_solo_el_suyo = !(await enG('grupoB1', idB, 1)) && await enG('grupoC1', idC, 1);

  // Dos textos largos con el mismo id mientras A aún no pudo leer sus grupos: los dos esperan en el disco y salen al volver a abrir
  const g3 = 'gm' + Date.now() + 'aja3', esperan = () => Array.from(nat.A.files.keys()).filter((k) => /^nexo_grpw_/.test(k)).length;
  const reabre = async () => { const ls = Object.keys(P.A.win.localStorage).map((k) => [k, P.A.win.localStorage.getItem(k)]); P.A.win.close(); nat.A.moveFrozen = false; nat.A.restartWanted = false; nat.A.destroyActivity(); await sleep(1500); nat.A.load(); P.A = await boot('A', nat.A, ls); };
  nat.A.failLoads = /^nexo_groups/; await reabre();
  const enlace = (n) => wait(() => { const b = P[n].win.bleInterface; return b.connectedDevices && b.connectedDevices.size > 0; }, 30); r.enlaces = [await enlace('B'), await enlace('C')].every(Boolean);
  gm('C', muyLargo('grupoC3'), g3); r.espera_uno = await wait(() => esperan() === 1, 40); gm('B', muyLargo('grupoB3'), g3); r.esperan_los_dos = await wait(() => esperan() === 2, 40);
  nat.A.failLoads = null; await reabre();
  r.espera_C3 = await enG(muyLargo('grupoC3'), idC); r.espera_B3 = await enG(muyLargo('grupoB3'), idB);
  if (!r.espera_B3) console.log('EN_A ' + JSON.stringify((await lee(gid)).slice(-4).map((m) => [m.msgId, m.senderNexoId, m.attachmentType, String(m.content).length, String(m.content).substring(0, 60)])));
  r.espera_se_limpia = await wait(() => esperan() === 0, 15);

  }
  r.fallan = Object.keys(r).filter((k) => r[k] !== true);
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('IDAJENO_' + PARTE.toUpperCase() + ' ' + JSON.stringify(r));
  if (process.env.DBGF) fs.writeFileSync(process.env.DBGF + PARTE, logs.join('\n'));
  if (process.env.DBG) console.log(logs.filter((l) => /\[A\]/.test(l)).slice(-80).join('\n'));
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
