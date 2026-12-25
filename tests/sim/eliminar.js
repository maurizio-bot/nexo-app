// F-90 (dueño 23-12): ELIMINAR a un contacto. A y B se tienen y están cerca; A elimina a B desde el menú de la lista:
//  E1  el aviso dice que se borra la conversación y que no se puede deshacer; después no queda nada de B en el teléfono de A: ni
//      mensajes, ni el archivo que mandó, ni la sesión de cifrado, ni un archivo con su NEXO ID en el nombre;
//  E2  con A abierta, B escribe (corto y largo): no entra, no abre una solicitud, no vuelve a la libreta y B no ve ✓✓;
//  E3  con A en segundo plano (congelada): ni aviso, ni se guarda, ni ✓✓;   E4  con A cerrada: igual, y al abrirla tampoco está;
//  E5  A lo vuelve a agregar: se escriben con ✓✓ y la conversación de antes no vuelve.
// Imprime ELIMINAR {json} y escribe last_logs_eliminar.txt. Uso: node eliminar.js <dir_build>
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
const vis = {}, preguntas = [];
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
      win.confirm = (q) => { preguntas.push(String(q)); return true; };
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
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
const statusOf = async (p, cid, txt) => { const m = (await msgsOf(p, cid)).find((x) => String(x.content).indexOf(txt) >= 0); return m ? m.status : null; };
const delivered = (st) => st === 'delivered' || st === 'read';
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);
const out = (r, code) => { console.log('ELIMINAR ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_eliminar.txt'), logs.join('\n')); process.exit(code); };

async function sendFile(p, name, bytes) {
  const b = Buffer.alloc(bytes); for (let i = 0; i < b.length; i++) b[i] = (i * 31 + name.length * 7) & 255;
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
const tiene = (p, nx) => p.win.bleInterface.getContacts().some((c) => String(c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
// La app abierta, detrás (el JS congelado: lo que llega lo atiende el nativo) o a la vista
const activa = (p, on) => { vis[p.name] = on ? 'visible' : 'hidden'; p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); p.native.setAppActive(on); };

(async () => {
  const r = { prueba: 'eliminar', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) out(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }), 1);
  await openChat(A, idB); typeSend(A, 'secreto de A');
  r.B_recibe_s = await waitFor(() => has(B, idA, 'secreto de A'), 30000);
  await openChat(B, idA); typeSend(B, 'secreto de B');
  r.A_recibe_s = await waitFor(() => has(A, idB, 'secreto de B'), 30000);
  await sendFile(B, 'contrato.bin', 60000);
  const adj = async () => (await msgsOf(A, idB)).find((m) => m.attachmentRef && !m._own);
  r.A_archivo_s = await waitFor(async () => { const m = await adj(); return !!m && nA.files.has(m.attachmentRef); }, 60000);
  const ref = ((await adj()) || {}).attachmentRef;
  await closeChat(A); await sleep(1500);
  const nombreB = ((A.win.vaultLoadContacts() || []).find((c) => String(c.nexoId || '').toLowerCase() === idB) || {}).name || '';

  // ---------- E1: eliminar desde el menú de la lista ----------
  A.win.bleInterface.renderContactsList(); await sleep(200);
  const fila = Array.from(A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === nombreB);
  click(A.win, fila && fila.querySelector('.ble-contact-avatar')); await sleep(300);
  click(A.win, $(A, '.ble-contact-menu [data-action="delete"]'));
  r.E1_pregunta = preguntas[preguntas.length - 1] || '';
  r.E1_borrado_s = await waitFor(async () => !tiene(A, idB) && !(await msgsOf(A, idB)).length && !nA.files.has(ref), 15000);
  await sleep(1500);
  r.E1_archivos_suyos = Array.from(nA.files.keys()).filter((f) => f.toLowerCase().indexOf(idB) >= 0);
  r.E1_adjunto_queda = nA.files.has(ref);
  r.E1_texto_queda = Array.from(nA.files.entries()).filter(([, t]) => /secreto de [AB]/.test(String(t))).map(([f]) => f);
  const ses = () => { try { return ((JSON.parse(nA.files.get('nexo_ratchet.json') || '{}').sessions || {})[idB] || []).length; } catch (e) { return -1; } };
  r.E1_sesiones = ses();
  r.E1_ok = r.B_recibe_s !== null && r.A_recibe_s !== null && r.A_archivo_s !== null && /conversación/.test(r.E1_pregunta) && /no se puede deshacer/i.test(r.E1_pregunta) &&
    r.E1_borrado_s !== null && !r.E1_archivos_suyos.length && !r.E1_adjunto_queda && !r.E1_texto_queda.length && r.E1_sesiones === 0;

  // ---------- E2: B escribe con A abierta ----------
  const pide = () => (A.win.bleInterface.pendingRequests() || []).some((x) => x.id === idB);
  const fuera = async (t) => !(await has(A, idB, t)) && !tiene(A, idB) && !pide() && !delivered(await statusOf(B, idA, t));
  const largo = '[E2L] ' + 'texto largo '.repeat(400);
  typeSend(B, '[E2] corto'); await sleep(500); typeSend(B, largo);
  await sleep(12000);
  r.E2_corto_fuera = await fuera('[E2] corto'); r.E2_largo_fuera = await fuera('[E2L]'); r.E2_solicitud = pide(); r.E2_estado = await statusOf(B, idA, '[E2] corto');
  r.E2_ok = r.E2_corto_fuera && r.E2_largo_fuera;

  // ---------- E3: A detrás ----------
  activa(A, false); await sleep(500);
  const n3 = nA.notifLog.length, b3 = (nA.bgInbox || []).length;
  typeSend(B, '[E3] detras');
  await sleep(9000);
  r.E3_avisos = nA.notifLog.slice(n3).map((x) => x.name + ': ' + x.text); r.E3_buzon = (nA.bgInbox || []).length - b3; r.E3_estado = await statusOf(B, idA, '[E3]');
  r.E3_ok = !r.E3_avisos.length && r.E3_buzon <= 0 && !delivered(r.E3_estado);

  // ---------- E4: A cerrada ----------
  A.win.close(); nA.destroyActivity(); await sleep(1500);
  const n4 = nA.notifLog.length, b4 = (nA.bgInbox || []).length;
  typeSend(B, '[E4] cerrada');
  await sleep(9000);
  r.E4_avisos = nA.notifLog.slice(n4).map((x) => x.name + ': ' + x.text); r.E4_buzon = (nA.bgInbox || []).length - b4; r.E4_estado = await statusOf(B, idA, '[E4]');
  vis.A = 'visible'; nA.setAppActive(true); nA.load(); A = await boot('A', nA); await sleep(5000);
  r.E4_fuera = await fuera('[E4]') && await fuera('[E3]') && await fuera('[E2]');
  r.E4_ok = !r.E4_avisos.length && r.E4_buzon <= 0 && !delivered(r.E4_estado) && r.E4_fuera;

  // ---------- E5: volver a agregarlo ----------
  A.win.bleInterface.togglePanel(); r.E5_agregado = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  r.E5_en_lista_s = await waitFor(() => tiene(A, idB), 30000);
  await openChat(A, idB); typeSend(A, '[E5] de nuevo'); typeSend(B, '[E5] hola otra vez');
  r.E5_B_recibe_s = await waitFor(() => has(B, idA, '[E5] de nuevo'), 60000);
  r.E5_A_recibe_s = await waitFor(() => has(A, idB, '[E5] hola otra vez'), 60000);
  r.E5_dos_palomitas_s = await waitFor(async () => delivered(await statusOf(B, idA, '[E5] hola')) && delivered(await statusOf(A, idB, '[E5] de nuevo')), 40000);
  await sleep(6000);
  r.E5_lo_de_antes = (await msgsOf(A, idB)).filter((m) => /secreto/.test(String(m.content)) || m.attachmentRef).length;
  r.E5_ok = r.E5_agregado && r.E5_en_lista_s !== null && r.E5_B_recibe_s !== null && r.E5_A_recibe_s !== null && r.E5_dos_palomitas_s !== null && r.E5_lo_de_antes === 0;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  const ok = r.E1_ok && r.E2_ok && r.E3_ok && r.E4_ok && r.E5_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  out(r, ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); out({ prueba: 'eliminar', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") }, 1); });
