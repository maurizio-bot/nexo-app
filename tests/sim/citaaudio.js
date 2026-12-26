// F-198 (dueño 26-12): la respuesta a un audio dice a cuál contesta: su duración y su hora, la misma que pinta la burbuja del audio citado; de otro
// día, con el día. Dos teléfonos por Bluetooth: deslizar para responder, con texto y con nota de voz, en 1 a 1 y en un grupo; también la barra
// «Respondiendo a». Si el audio ya no está, vale lo que trae la cita, si es creíble. Uso: node citaaudio.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 10, asymmetric: true, noTor: true, wifi: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      win.localStorage.setItem('nexo_welcome_done', '1');
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
const $$ = (p, sel) => Array.from(p.win.document.querySelectorAll(sel));
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(900); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
const bubble = (p, id) => $(p, '#messages-container .message[data-msg-id="' + id + '"]');
function swipe(p, id, x0, x1) {
  const el = bubble(p, id); if (!el) return false;
  const pe = (type, x) => el.dispatchEvent(new p.win.MouseEvent(type, { bubbles: true, clientX: x, clientY: 300 }));
  pe('pointerdown', x0); pe('pointermove', x0 + (x1 - x0) / 2); pe('pointermove', x1); pe('pointerup', x1);
  return true;
}
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }

(async () => {
  const r = { prueba: 'citaaudio', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('CITAAUDIO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_citaaudio.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  if (!okB) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); await sleep(2000); await closeChat(A);
  await openChat(B, idA); typeSend(B, 'hola A'); await sleep(2000); await closeChat(B);
  await sleep(1500);

  const now = new Date(), dia = (n, h, m) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, h, m, 0).getTime();
  const T = Math.max(dia(0, 0, 0), Date.now() - 20 * 60000), VOZ = Buffer.from('nota de voz de mentira '.repeat(9)).toString('base64');
  const audio = (id, t, dur, deQuien, extra) => Object.assign({ msgId: id, messageId: id, content: '', timestamp: t, status: 'read', attachmentType: 'audio', attachmentPayload: VOZ, attachmentMeta: { format: 'webm', mimeType: 'audio/webm', duration: dur } }, deQuien ? { _own: false, senderNexoId: deQuien } : { _own: true }, extra || {});
  // Los mismos audios en los dos: los mandó A. En B, el segundo tiene otra hora: vale la de cada teléfono
  const pon = async (chatA, chatB, x) => {
    const l = [[x + '1', T, 12], [x + '2', T + 180000, 31], [x + '3', dia(1, 23, 40), 75], [x + '4', dia(40, 9, 5), 8]];
    for (const [id, t, d] of l) { await A.win.vaultAppendMessage(chatA, audio(id, t, d, '', chatA !== idB && { groupId: chatA })); await B.win.vaultAppendMessage(chatB, audio(id, t, d, idA, chatA !== idB && { groupId: chatB })); }
  };
  const hora = (p, id) => { const b = bubble(p, id); return b && b.querySelector('.msg-time').textContent; };
  const cita = (p, id) => { const q = bubble(p, id) && bubble(p, id).querySelector('.msg-quote'); return q ? q.lastChild.textContent : null; };
  const corto = (t) => new Date(t).toLocaleDateString('es', Object.assign({ day: 'numeric', month: 'short' }, new Date(t).getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}));
  const falla = []; const igual = (k, es, debe) => { r[k] = es; if (es !== debe) falla.push(k + ': ' + JSON.stringify(es) + ' y debe ser ' + JSON.stringify(debe)); };
  const nuevo = async (p, chat, antes) => { let m = null; await waitFor(async () => { m = (await msgsOf(p, chat)).find((x) => !antes.has(x.msgId || x.messageId) && (/"rp"/.test(x.content || '') || (x.attachmentMeta && x.attachmentMeta.rp))); return m; }, 30000); return m && (m.msgId || m.messageId); };
  const ids = async (p, chat) => new Set((await msgsOf(p, chat)).map((x) => x.msgId || x.messageId));

  // B responde a [id] deslizando; se mira la barra, lo que B ve en su burbuja y lo que ve A en la suya
  async function responde(k, chatA, chatB, id, debe, conVoz) {
    swipe(B, id, 40, 200); await waitFor(() => $(B, '#reply-bar'), 5000); await sleep(200);
    igual(k + '_barra', $(B, '#reply-bar') && $(B, '#reply-bar').firstChild.lastChild.textContent, debe(B));
    const aA = await ids(A, chatA), aB = await ids(B, chatB);
    if (conVoz) B.win.__nexoSendAttachment('audio', VOZ, { format: 'webm', duration: 8, mimeType: 'audio/webm' }); else typeSend(B, 'respuesta ' + k);
    const mB = await nuevo(B, chatB, aB), mA = await nuevo(A, chatA, aA); await waitFor(() => cita(A, mA) && cita(B, mB), 8000); await sleep(200);
    igual(k + '_enB', cita(B, mB), debe(B)); igual(k + '_enA', cita(A, mA), debe(A));
    return { mA, mB };
  }
  const deHoy = (id, d) => (p) => '🎤 Audio · ' + d + ' · ' + hora(p, id);

  await pon(idB, idA, 'ca'); await openChat(A, idB); await openChat(B, idA);
  const uno = await responde('uno', idB, idA, 'ca1', deHoy('ca1', '0:12')); await responde('dos', idB, idA, 'ca2', deHoy('ca2', '0:31'), true);
  await responde('ayer', idB, idA, 'ca3', (p) => '🎤 Audio · 1:15 · Ayer, ' + hora(p, 'ca3')); await responde('antes', idB, idA, 'ca4', (p) => '🎤 Audio · 0:08 · ' + corto(dia(40, 9, 5)) + ', ' + hora(p, 'ca4'));
  // Uno que no es audio sigue igual
  const texto = (await msgsOf(B, idA)).find((m) => m.content === 'hola A'); swipe(B, texto.msgId || texto.messageId, 40, 200); await sleep(600);
  igual('texto_barra', $(B, '#reply-bar') && $(B, '#reply-bar').firstChild.lastChild.textContent, 'hola A'); click(B.win, $(B, '#reply-bar .reply-cancel'));

  // Citas que llegan de otra versión o que mienten: manda el audio que hay aquí. Las dos primeras se dibujan ANTES que el audio (reloj atrasado)
  const rp = (id, t, x) => ({ msgId: id, messageId: id, content: JSON.stringify({ type: 'nexo_txt', t: id, rp: Object.assign({ id: 'ca1', a: idA, s: 'texto que pone el otro', k: 'audio' }, x) }), timestamp: t, _own: false, senderNexoId: idB, status: 'read' });
  await closeChat(A);
  for (const m of [rp('vieja', T - 5000), rp('miente', T - 4000, { d: 999, h: dia(9, 1, 1) }), rp('sinaudio', T + 1000, { id: 'no_esta', d: 12, h: T }), rp('sinnada', T + 2000, { id: 'no_esta' }),
    rp('loca', T + 3000, { id: 'no_esta', d: -4, h: 'x<b>' }), rp('futura', T + 4000, { id: 'no_esta', d: 1e9, h: Date.now() + 9e9 })]) await A.win.vaultAppendMessage(idB, m);
  await openChat(A, idB); await waitFor(() => cita(A, 'futura'), 8000); await sleep(500);
  igual('vieja', cita(A, 'vieja'), deHoy('ca1', '0:12')(A)); igual('miente', cita(A, 'miente'), deHoy('ca1', '0:12')(A)); igual('sin_audio', cita(A, 'sinaudio'), deHoy('ca1', '0:12')(A));
  for (const k of ['sinnada', 'loca', 'futura']) igual(k, cita(A, k), '🎤 Audio');
  // El audio se borra aquí: la cita que mandó B sigue diciendo cuál era
  const antes = cita(A, uno.mA); await closeChat(A); await A.win.vaultDeleteMessage(idB, 'ca1'); await openChat(A, idB); await waitFor(() => cita(A, uno.mA), 8000); await sleep(300);
  igual('borrado', cita(A, uno.mA), antes); r.borrado_no_esta = !bubble(A, 'ca1'); if (!r.borrado_no_esta) falla.push('el audio sigue');

  // En un grupo
  await closeChat(A); await closeChat(B);
  B.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { B.win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  A.win.NEXO_newGroupWith(); await sleep(400); const hoja = $(A, '#nexo-group-sheet');
  hoja.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nom = hoja.querySelector('#nexo-group-name'); nom.value = 'Citas'; nom.dispatchEvent(new A.win.Event('input')); click(A.win, hoja.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_s = await waitFor(() => { const g = B.win.bleInterface.groups.get(gid); return g && !g.inv; }, 60000);
  await pon(gid, gid, 'cg'); await openChat(A, gid); await openChat(B, gid);
  await responde('grupo', gid, gid, 'cg1', deHoy('cg1', '0:12')); await responde('grupo_voz', gid, gid, 'cg2', deHoy('cg2', '0:31'), true);
  r.falla = falla; fin(!falla.length);
})().catch((e) => { console.log('CITAAUDIO ' + JSON.stringify({ prueba: 'citaaudio', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
