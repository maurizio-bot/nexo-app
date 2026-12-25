// D-13 (dueño 22-12: «tope de espacio por contacto: borra primero archivos viejos ya vistos, nunca textos»). B tiene en el chat de A ocho archivos (60 MB
// cada uno en el disco de la prueba) y un texto. T5: sin tope no se quita nada. T3: con algo sin leer, de lo recibido nada. Desde «Información» →
// «Espacio de este chat» → 250 MB dice cuántos se van y, al aceptar, se van SOLO los vistos y viejos, del más viejo al más nuevo, y cabe. T2: textos
// y pies intactos. T4: una copia repetida o un HD tardío no lo devuelven, y el ✓✓ no se queda pidiéndolo. T10: el archivo suelto de una muerte a
// medias se recoge. T8: Notas para ti no tiene la opción. 2.ª lectura en frío (25-12): un grande cuyo borrado falla (o la app muere antes) se recoge en
// la pasada siguiente; al quitar con el chat abierto la respuesta citada sigue; lo que llegó con «cita» no se baja otra vez. (Grupos: topegrupo.js)
// Uso: node tope.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const ojos = require('./tope_ojos');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); ojos(win); const pl = native.plugin(), lf = pl.listFiles; pl.listFiles = async (x) => { const r = await lf(x); return { files: r.files, sizes: r.files.map((f, i) => (/^nexo_att_/.test(f) ? 60 * 1048576 : r.sizes ? r.sizes[i] : 0)) }; }; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChat(p) { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150); } return false; }

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load(); nB.files.set('nexo_heard.json', JSON.stringify({ since: 1, ids: {} }));
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const r = { build: path.basename(buildDir) };

  // Emparejar por Bluetooth
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { console.log('TOPE ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(0); }
  click(A.win, add); await sleep(2500);
  A.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  await openChat(A);
  // una foto de verdad de A, con el paquete que llegó guardado (para que llegue repetido más abajo)
  let paq = null; const ackB = B.win.bleInterface.ackSystem, dfc = ackB._dispatchFileComplete;
  ackB._dispatchFileComplete = function (id, d, m) { if (!paq && m && m.type === 'image') paq = [id, d, JSON.parse(JSON.stringify(m))]; return dfc.apply(this, arguments); };
  A.win.NEXO_sendAttachment('image', Buffer.alloc(3000, 9).toString('base64'), { format: 'jpeg', mime: 'image/jpeg' }, { contactId: B.win.bleInterface.localNexoId.toLowerCase() });
  r.foto_real = await waitFor(async () => !!paq && ((await B.win.vaultLoadMessages(idA)).find((m) => m.msgId === paq[0]) || {}).attachmentRef, 40000);

  const H = 3600000, D = 24 * H, ahora = Date.now(), datos = Buffer.alloc(3000, 7).toString('base64');
  // (con el reloj de entonces: el almacén apunta cuándo llegó cada uno)
  const reloj = B.win.Date.now, conReloj = async (ms, fn) => { B.win.Date.now = () => Date.now() + ms; try { return await fn(); } finally { B.win.Date.now = reloj; } };
  const pon = (id, dias, x) => conReloj(-dias * D, () => B.win.vaultAppendMessage(idA, Object.assign({ msgId: id, messageId: id, _own: false, senderNexoId: idA, status: 'delivered', timestamp: ahora - dias * D, content: '[adjunto]', attachmentType: 'image', attachmentPayload: datos, attachmentMeta: { format: 'jpeg', size: 2250, caption: 'pie de ' + id } }, x)));
  await pon('msgtexto1', 14, { content: 'un texto viejo', attachmentType: null, attachmentPayload: null, attachmentMeta: null });
  await pon('msgaudio1', 13, { attachmentType: 'audio' });
  await pon('msgmiosin', 12, { _own: true, senderNexoId: undefined, status: 'sent' });
  await pon('msgmio1', 11, { _own: true, senderNexoId: undefined });
  await pon('msgfoto1', 10); await pon('msgfoto2', 9, { attachmentMeta: { format: 'jpeg', size: 2250, rp: { id: 'msgtexto1', a: idA, s: 'lo que cita' } } });
  await pon('msgdoc1', 8, { attachmentType: 'file', attachmentMeta: { name: 'contrato.pdf', size: 2250, caption: 'pie de msgdoc1' } });
  await pon('msgestre', 7.5); await B.win.vaultPatchMessage(idA, 'msgestre', { starred: true });
  await pon('msghoy', 1 / 24);
  // grandes (van aparte de su mensaje): uno que recibí y aún no bajé, y uno mío que el otro aún puede pedir: ni cuentan ni se quitan
  const grande = (id, dias, x) => pon(id, dias, Object.assign({ attachmentType: null, attachmentPayload: null, attachmentMeta: null, content: JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: { name: id + '.zip', size: 900 * 1048576, big: { id: id, key: 'k' } } }) }, x));
  await grande('msggrande1', 20); await grande('msggrande2', 19, { _own: true, senderNexoId: undefined });
  await sleep(1000);
  // hace dos días abrí el chat: las fotos se vieron y el documento se abrió; el audio no se oyó (visto_archivo.js; lo que no se vio: topevisto.js)
  B.win.Capacitor.Plugins.NexoBLE.openFile = async () => ({ opened: true });
  await conReloj(-2 * D, async () => {
    await openChat(B); await waitFor(() => !!B.win.document.querySelector('.message[data-msg-id="msgfoto1"] img'), 5000);
    click(B.win, B.win.document.querySelector('.message[data-msg-id="msgdoc1"] .file-attachment')); await sleep(5500);
    B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300);
  });
  const lee = async () => B.win.vaultLoadMessages(idA), de = async (id) => (await lee()).find((m) => m.msgId === id) || {};
  const quitados = async () => (await lee()).filter((m) => m.attQuitado).map((m) => m.msgId).join();
  const suyos = (id) => Array.from(nB.files.keys()).filter((f) => /^nexo_(att|thumb)_/.test(f) && f.includes(id)).length;
  r.guardados = ['msgaudio1', 'msgmiosin', 'msgmio1', 'msgfoto1', 'msgfoto2', 'msgdoc1', 'msgestre', 'msghoy'].every((id) => suyos(id) > 0);
  const T = () => B.win.NEXO_tope;
  await T().aplica(idA); r.sin_tope_nada = (await quitados()) === '';
  // con algo sin leer
  B.win.NEXO_notifier.unreadIds.set(idA, ['msgotro']);
  T().pon(idA, 250 * 1048576); await T().aplica(idA);
  r.con_sin_leer = await quitados();
  T().pon(idA, 0); B.win.NEXO_notifier.unreadIds.delete(idA);
  // por la pantalla: Información → Espacio de este chat → 250 MB → aceptar
  await openChat(B); await sleep(500);
  click(B.win, B.win.document.getElementById('chat-contact-subtitle')); // (el nombre abre «Información»)
  if (!B.win.document.querySelector('.chat-tope') && B.win.NEXO_openChatInfo) B.win.NEXO_openChatInfo(idA);
  r.hay_opcion = await waitFor(() => !!B.win.document.querySelector('.chat-tope'), 3000);
  click(B.win, B.win.document.querySelector('.chat-tope'));
  r.hoja = await waitFor(() => !!B.win.document.querySelector('#nexo-tope-sheet .tope-250'), 3000);
  r.dice_lo_que_ocupa = /MB/.test((B.win.document.querySelector('#nexo-tope-sheet .nx-sheet-note') || {}).textContent || '');
  click(B.win, B.win.document.querySelector('#nexo-tope-sheet .tope-250'));
  r.avisa = await waitFor(() => !!B.win.document.querySelector('#nexo-tope-ok .tope-ok'), 3000);
  r.avisa_cuantos = /: 3$/.test((B.win.document.querySelector('#nexo-tope-ok .nx-sheet-title') || {}).textContent || '');
  r.antes_de_aceptar = await quitados();
  click(B.win, B.win.document.querySelector('#nexo-tope-ok .tope-ok'));
  r.se_van = await waitFor(async () => (await quitados()) === 'msgmio1,msgfoto1,msgfoto2,msgdoc1', 5000);
  r.quitados = await quitados(); await sleep(800);
  const cita = () => !!B.win.document.querySelector('.message[data-msg-id="msgfoto2"] .nx-quitado') && /lo que cita/.test((B.win.document.querySelector('.message[data-msg-id="msgfoto2"] .msg-quote') || {}).textContent || '');
  r.cita_sigue = cita();
  r.archivos_fuera = ['msgmio1', 'msgfoto1', 'msgfoto2', 'msgdoc1'].every((id) => suyos(id) === 0);
  r.los_demas_siguen = ['msgaudio1', 'msgmiosin', 'msgestre', 'msghoy'].every((id) => suyos(id) > 0);
  r.texto_intacto = (await de('msgtexto1')).content === 'un texto viejo' && ((await de('msgfoto1')).attachmentMeta || {}).caption === 'pie de msgfoto1';
  // una copia repetida, un HD tardío y el ✓✓
  await pon('msgfoto1', 10); B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:fileComplete', { detail: { fileId: 'msgfoto2_hd', data: datos, senderNexoId: idA, meta: { hdFor: 'msgfoto2', mime: 'video/mp4', type: 'video', fr: idA, senderNexoId: idA } } })); await sleep(1000);
  r.no_vuelve = suyos('msgfoto1') === 0 && suyos('msgfoto2') === 0 && !!(await de('msgfoto1')).attQuitado && !(await de('msgfoto1')).attachmentRef && !(await de('msgfoto2')).attachmentRef && logs.some((l) => /HD de msgfoto2 descartado: su archivo/.test(l));
  r.durable = await B.win.vaultMessagesDurable(idA, 'msgfoto1');
  const burbuja = (id) => (B.win.document.querySelector('.message[data-msg-id="' + id + '"]') || {}).textContent || '';
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); await openChat(B); await sleep(800);
  r.burbuja = /Se quitó para liberar espacio/.test(burbuja('msgfoto1')) && /pie de msgfoto1/.test(burbuja('msgfoto1')) && /contrato\.pdf/.test(burbuja('msgdoc1')) && !/adjunto\]/.test(burbuja('msgfoto1'));
  // la app muere entre marcar y borrar: queda su archivo suelto
  const suelto = 'nexo_att_msgfoto1_' + idA + '.b64'; nB.files.set(suelto, datos);
  B.win.close(); nB.destroyActivity(); await sleep(300); nB.load(); const B2 = await boot('B', nB); B.win = B2.win;
  r.tope_sigue = T().de(idA) === 250 * 1048576;
  await T().aplica(idA); r.recoge_suelto = await waitFor(() => !nB.files.has(suelto), 3000);
  r.tras_reabrir = (await quitados()) === 'msgmio1,msgfoto1,msgfoto2,msgdoc1';
  await openChat(B); await sleep(500);
  // el grande que sí bajé cuenta y se quita, con su archivo
  const bd = [], pl = B.win.Capacitor.Plugins.NexoBLE, bd0 = pl.bigDelete; let falla = true; pl.bigDelete = (x) => { if (falla) return Promise.reject(new Error('la app murió')); bd.push(x.id + '|' + x.from); return bd0(x); };
  B.win.bleInterface.bigFiles.saved.msggrande1 = 'got'; pl.bigOpen = async () => ({ opened: true });
  await T().aplica(idA); r.grande_sin_abrir = !(await de('msggrande1')).attQuitado;
  await conReloj(-2 * D, async () => { click(B.win, B.win.document.querySelector('.message[data-msg-id="msggrande1"] .file-attachment')); await sleep(4000); });
  await T().aplica(idA); await sleep(800); r.grande_pendiente = !!(await de('msggrande1')).attQuitado && !bd.length;
  falla = false; await T().aplica(idA); await sleep(800); await T().aplica(idA); await sleep(300); // la pasada siguiente lo recoge, una vez
  r.grande_bajado = !!(await de('msggrande1')).attQuitado && bd.join() === 'msggrande1|' + idA && !(await de('msggrande2')).attQuitado && /"big"/.test((await de('msggrande2')).content);
  // la foto de verdad, que además tuvo su aviso de «cita»: se quita a los tres días y ni el aviso ni el paquete repetidos la piden otra vez
  const fid = paq[0], marca = JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'cita', meta: {} });
  await B.win.vaultAppendMessage(idA, { msgId: fid, messageId: fid, _own: false, senderNexoId: idA, status: 'delivered', timestamp: ahora, content: marca, attachmentType: 'image', attachmentMeta: { format: 'jpeg' } });
  await openChat(B); await sleep(5500); B.win.NEXO_notifier.unreadIds.delete(idA);
  T().pon(idA, 1048576); await conReloj(3 * D, () => T().aplica(idA));
  r.cita_quitada = !!(await de(fid)).attQuitado && String((await de(fid)).content).includes('"cita"');
  const otraVez = []; B.win.addEventListener('nexo:ble:messageReceived', (e) => { if (e.detail && e.detail.messageId === fid) otraVez.push(1); });
  B.win.bleInterface._citaReceived('x', idA, fid + '_c', { type: 'attachment', attachmentType: 'image', payload: 'cita', cita: { v: 1, id: fid, bytes: 9000000 }, meta: {} }, { timestamp: Date.now() }, null); await sleep(1200);
  r.cita_no_vuelve = !otraVez.length;
  const conf = await new Promise((ok) => { B.win.bleInterface.ackSystem._dispatchFileComplete(paq[0], paq[1], paq[2], ok); setTimeout(() => ok('nada'), 8000); });
  r.repetido_confirmado = conf === true && !logs.some((l) => l.includes(fid + ' llega repetido y no'));
  T().pon(B.win.bleInterface.localNexoId, 250 * 1048576); r.notas_no = T().de(B.win.bleInterface.localNexoId) === 0;
  r.errores = logs.filter((l) => /TypeError|undefined is not|\[TOPE\] .*: (?!\d+ archivo)/.test(l)).slice(0, 4);
  const ok = r.con_sin_leer === 'msgmio1' && r.antes_de_aceptar === 'msgmio1' && !r.errores.length && Object.keys(r).every((k) => r[k] !== false);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('TOPE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_tope.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('TOPE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); console.error(e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_tope.txt'), logs.join('\n')); process.exit(1); });
