// D-8 (dueño 22-12): el aviso del teléfono con la app congelada o cerrada dice el TEXTO del mensaje (antes, «Mensaje nuevo» sin nada).
// A y B por Bluetooth, textos escritos y enviados de verdad; B los abre después con la app:
//  V   el gemelo del simulador da lo mismo que el Kotlin en los vectores comunes;
//  T1  congelada: dos textos seguidos, cada aviso con el suyo;
//  T2  al volver, la app los tiene, una vez cada uno (el nativo no gastó la sesión);
//  T3  «Ocultar el texto» del chat: genérico;
//  T4  cerrada, otra vez con el texto a la vista: el aviso lo dice; al abrir, el mensaje está.
//  D-8b, con la app congelada y cerrada (por Bluetooth, todo mensaje de grupo o de más de 180 letras llega en trozos):
//  G   en un grupo, el aviso dice «A: texto» en el chat del grupo y suena una vez; oculto en ese grupo, genérico;
//  L   un mensaje largo: sus primeras 80 letras; al abrir, cada uno está una vez.
// El gemelo solo abre el texto si el Kotlin lo hace. Uso: node avisotexto.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const has = async (p, cid, txt) => (await msgsOf(p, cid)).some((m) => !m.hidden && String(m.content).indexOf(txt) >= 0);
// avisos de mensaje (no de llamada) de un chat desde la marca n0
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);

(async () => {
  const r = { prueba: 'avisotexto', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { console.log('AVISOTEXTO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); fs.writeFileSync(path.join(__dirname, 'last_logs_avisotexto.txt'), logs.join('\n')); process.exit(1); }
  await openChat(A, idB); typeSend(A, 'hola B');
  r.emparejados_s = await waitFor(() => has(B, idA, 'hola B'), 30000);
  await closeChat(A);
  await sleep(1500);
  const nameOfA = ((B.win.vaultLoadContacts() || []).find((c) => String(c.nexoId || '').toLowerCase() === idA) || {}).name || '';
  const V = JSON.parse(fs.readFileSync(path.join(__dirname, '../vectores/aviso_descifra.json'), 'utf8')), AD = require('./aviso_descifra');
  r.V_mal = V.casos.filter((c) => AD.texto(c.estado, V.de, V.para, c.id, c.packed, V.clave, c.grupo, V.grupos) !== c.texto).map((c) => c.nombre);
  // B dormida: A escribe y envía; el texto del aviso que puso el NATIVO (null = no hubo aviso)
  async function avisoDe(txt) {
    const n0 = nB.notifLog.length;
    await openChat(A, idB); typeSend(A, txt);
    await waitFor(() => msgNotifs(nB, idA, n0).length > 0, 40000);
    await closeChat(A);
    const x = msgNotifs(nB, idA, n0)[0];
    return x ? String(x.text || '') : null;
  }
  const congelar = () => { setVisible(B, false); nB.setFrozen(true); };
  const volver = async () => { nB.setFrozen(false); setVisible(B, true); await sleep(2500); };
  const copias = async (txt) => (await msgsOf(B, idA)).filter((m) => !m.hidden && String(m.content) === txt).length;
  async function menu(accion) { // tocar la foto del contacto en la lista → la opción
    B.win.bleInterface.renderContactsList(); await sleep(300);
    const row = Array.from(B.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === nameOfA);
    click(B.win, row && row.querySelector('.ble-contact-avatar')); await sleep(300);
    const b = $(B, '.ble-contact-menu [data-action="' + accion + '"]'); click(B.win, b); await sleep(500);
    return !!b;
  }
  await openChat(B, idA); typeSend(B, 'hola A'); r.vuelta_s = await waitFor(() => has(A, idB, 'hola A'), 30000); await closeChat(B);
  await sleep(1500);
  const X = ['¿Cenamos hoy? 🍕', 'a las nueve', 'esto es privado', 'ya estoy abajo'];
  congelar(); r.T1 = [await avisoDe(X[0]), await avisoDe(X[1])]; await volver();
  r.T2_s = await waitFor(async () => (await copias(X[0])) > 0 && (await copias(X[1])) > 0, 30000);
  r.T3_menu = await menu('hidetext');
  congelar(); r.T3 = await avisoDe(X[2]); await volver(); await waitFor(async () => (await copias(X[2])) > 0, 30000);
  r.T4_menu = await menu('hidetext');
  B.win.close(); nB.destroyActivity(); await sleep(1500);
  r.T4 = await avisoDe(X[3]);
  vis.B = 'visible'; nB.setAppActive(true); nB.load(); B = await boot('B', nB);
  r.T4_abre_s = await waitFor(async () => (await copias(X[3])) > 0, 30000);
  r.copias = []; for (const x of X) r.copias.push(await copias(x));
  r.V_ok = !r.V_mal.length; r.T1_ok = r.T1[0] === X[0] && r.T1[1] === X[1]; r.T2_ok = r.T2_s !== null && r.copias.every((n) => n === 1);
  r.T3_ok = r.T3_menu && r.T3 === ''; r.T4_ok = r.T4_menu && r.T4 === X[3] && r.T4_abre_s !== null;
  // ---- D-8b: grupo y largo ----
  await sleep(1500);
  const gid = A.win.bleInterface.groups.create('Familia', [idB]).id;
  const enGrupo = async (t) => { A.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(A, t); }, enChat = async (t) => { await openChat(A, idB); typeSend(A, t); };
  const texto = (m) => { const c = String(m.content); try { return JSON.parse(c).t || c; } catch (e) { return c; } };
  const copiasEn = async (cid, t) => (await msgsOf(B, cid)).filter((m) => !m.hidden && texto(m) === t).length;
  // manda y espera a que el aviso de ese chat diga [quiere]; quiere = null: a que B lo tenga entero (✓✓ en A). Devuelve lo que dice y cuántas veces sonó
  async function aviso(chat, manda, t, quiere) {
    const n0 = nB.notifLog.length, dice = () => { const l = nB.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call); return l.length ? String(l[l.length - 1].text || '') : null; };
    await manda(t);
    if (quiere !== null) await waitFor(() => dice() === quiere, 30000);
    else { await waitFor(async () => dice() !== null && (await msgsOf(A, chat === gid ? gid : idB)).some((m) => m._own && texto(m) === t && /delivered|read/.test(m.status)), 40000); await sleep(800); }
    await closeChat(A);
    return [dice(), msgNotifs(nB, chat, n0).length];
  }
  const cerrar = async () => { B.win.close(); nB.destroyActivity(); await sleep(1500); };
  const abrir = async () => { vis.B = 'visible'; nB.setAppActive(true); nB.load(); B = await boot('B', nB); };
  const largo = (a) => (a + ': ' + 'esto es un mensaje largo que no cabe en el aviso, '.repeat(9)).trim(), corto80 = (t) => t.slice(0, 80);
  await enGrupo('hola grupo'); r.G0_s = await waitFor(async () => (await copiasEn(gid, 'hola grupo')) > 0, 30000); await closeChat(A);
  B.win.bleInterface.groups.acceptInvite(gid); r.G0_acepta = await waitFor(async () => !B.win.bleInterface.groups.isInvited(gid) && (await msgsOf(A, gid)).some((m) => !m._own), 30000); await sleep(2500); // sin aceptar, un grupo no avisa
  const Y = ['¿quién lleva el pan? 🥖', 'yo llevo el vino', 'sorpresa para Ana'], Z = [largo('uno'), largo('dos')];
  const bien = (x, quiere) => x[0] === quiere && x[1] === 1;
  congelar();
  r.G1 = await aviso(gid, enGrupo, Y[0], nameOfA + ': ' + Y[0]); r.L1 = await aviso(idA, enChat, Z[0], corto80(Z[0]));
  await volver(); r.vuelve_s = await waitFor(async () => (await copiasEn(gid, Y[0])) > 0 && (await copiasEn(idA, Z[0])) > 0, 30000);
  await cerrar();
  r.G2 = await aviso(gid, enGrupo, Y[1], nameOfA + ': ' + Y[1]); r.L2 = await aviso(idA, enChat, Z[1], corto80(Z[1]));
  await abrir(); r.abre_s = await waitFor(async () => (await copiasEn(gid, Y[1])) > 0 && (await copiasEn(idA, Z[1])) > 0, 30000);
  const oculta = async () => { B.win.NEXO_openGroupMenu(gid); await sleep(300); const b = $(B, '.gm-hidetext'); click(B.win, b); await sleep(500); return !!b; };
  await sleep(1500); r.G3_menu = await oculta();
  congelar(); r.G3 = await aviso(gid, enGrupo, Y[2], null); await volver(); await waitFor(async () => (await copiasEn(gid, Y[2])) > 0, 30000);
  r.copias_b = []; for (const x of Y.slice(0, 3)) r.copias_b.push(await copiasEn(gid, x)); for (const x of Z) r.copias_b.push(await copiasEn(idA, x));
  r.G_ok = r.G0_s !== null && bien(r.G1, nameOfA + ': ' + Y[0]) && bien(r.G2, nameOfA + ': ' + Y[1]) && r.G3_menu && bien(r.G3, nameOfA + ': Mensaje nuevo');
  r.L_ok = bien(r.L1, corto80(Z[0])) && bien(r.L2, corto80(Z[1])); r.D8b_copias_ok = r.copias_b.every((n) => n === 1);
  const ok = r.G_ok && r.L_ok && r.D8b_copias_ok && r.V_ok && r.T1_ok && r.T2_ok && r.T3_ok && r.T4_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('AVISOTEXTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_avisotexto.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('AVISOTEXTO ' + JSON.stringify({ prueba: 'avisotexto', resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
