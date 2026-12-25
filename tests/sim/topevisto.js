// D-13, 3.ª lectura en frío (25-12): el tope quita SOLO lo que consta que se vio. B tiene archivos viejos de A (60 MB cada uno en el disco de la prueba):
//  V1 abrir el chat no es ver: una foto por encima de los últimos 60 mensajes sigue, y un vídeo o un documento que solo se dibujó, también;
//  V2 con la app bloqueada nada cuenta como visto; al desbloquear, sí, y un día después se quita (contraprueba); vídeo reproducido, documento abierto y
//     audio oído, también; V3 el HD que llega después de ver la previa no se ha visto; V4 lo que devuelve Fénix, tampoco;
//  V5 un archivo de nombre viejo cuyo borrado se cortó se recoge en la pasada siguiente; V6 lo quitado de un historial sin comprobar no tapa el
//     mensaje de verdad; V7 subir el tope a media limpieza la frena; V8 el desatasco del cifrado no vuelve a mandar lo mío quitado;
//  V9 al unir el contacto a su NEXO ID nuevo el tope pasa; V10 unir y Fénix no pierden la marca de lo que se quita entretanto;
//  V12 lo fijado sigue fijado al unir; V13 en una llamada nada cuenta como visto;
//  V11 eliminar un contacto antes de leer los topes no deja el suyo puesto.
// Uso: node topevisto.js <dir_build>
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
const logs = [], r = { build: path.basename(buildDir) }, H = 3600000, D = 24 * H, MB = 1048576;
let topesTarde = false;
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); ojos(win);
      const pl = native.plugin(), lf = pl.listFiles, ld = pl.loadFromFile;
      pl.listFiles = async (x) => { const q = await lf(x); return { files: q.files, sizes: q.files.map((f, i) => (/^nexo_att_/.test(f) ? 60 * MB : q.sizes ? q.sizes[i] : 0)) }; };
      pl.loadFromFile = (x) => (topesTarde && x.filename === 'nexo_topes.json' ? Promise.reject(new Error('aún no')) : ld(x));
      pl.openFile = async () => ({ opened: true });
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; }
function fin() {
  r.errores = logs.filter((l) => /TypeError|undefined is not|\[TOPE\] .*: (?!\d+ archivo)/.test(l)).slice(0, 4);
  const ok = !r.error && !r.errores.length && Object.keys(r).every((k) => r[k] !== false);
  r.resultado = ok ? 'OK' : 'FALLO'; console.log('TOPEVISTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_topevisto.txt'), logs.join('\n')); process.exit(ok ? 0 : 1);
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const A = await boot('A', nA), B = await boot('B', nB);
  B.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = B.win.document.querySelector('#ble-new-device > div button'); if (!add && !B.win.bleInterface.isScanning) click(B.win, B.win.document.getElementById('ble-scan-btn')); }
  if (!add) { r.error = 'no empareja'; fin(); }
  click(B.win, add); await sleep(2500); B.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), otro = 'nxotro0001';
  A.win.close(); nA.destroyActivity(); radio.phones && radio.phones.delete && radio.phones.delete(nA);
  const ahora = Date.now(), datos = Buffer.alloc(3000, 7).toString('base64'), T = () => B.win.NEXO_tope;
  const real = () => Date.now(); let corre = 0; B.win.Date.now = () => real() + corre;
  const conReloj = async (ms, fn) => { const c = corre; corre = ms; try { return await fn(); } finally { corre = c; } };
  const pon = (cid, id, dias, x) => conReloj(-dias * D, () => B.win.vaultAppendMessage(cid, Object.assign({ msgId: id, messageId: id, _own: false, senderNexoId: idA, status: 'delivered', timestamp: ahora - dias * D, content: '[adjunto]', attachmentType: 'image', attachmentPayload: datos, attachmentMeta: { format: 'jpeg', size: 2250 } }, x)));
  const lee = (cid) => B.win.vaultLoadMessages(cid || idA), de = async (id, cid) => (await lee(cid)).find((m) => m.msgId === id) || {};
  const quitados = async (cid) => (await lee(cid)).filter((m) => m.attQuitado).map((m) => m.msgId).sort().join();
  const abre = async (cid) => { try { await B.win.bleInterface.openChat(cid); } catch (e) {} B.win.NEXO_notifier.unreadIds.delete(cid) };
  const cierra = async () => { B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); };
  const bub = (id) => B.win.document.querySelector('.message[data-msg-id="' + id + '"]');
  const texto = { content: 'texto', attachmentType: null, attachmentPayload: null, attachmentMeta: null };
  const sonar = () => { const v = B.win.document.querySelector('#fullscreen-media-overlay video'); if (v) v.dispatchEvent(new B.win.Event('playing')); };
  const espera = () => sleep(5500); // lo visto se apunta junto, a los pocos segundos
  const limpia = async (cid, mb) => { T().pon(cid || idA, (mb || 1) * MB); await conReloj(3 * D, () => T().aplica(cid || idA)); await sleep(300); T().pon(cid || idA, 0); };

  // V1 y V2
  await pon(idA, 'vfarriba', 30);
  for (let i = 0; i < 65; i++) await pon(idA, 'vtx' + i, 20 - i / 100, texto);
  await pon(idA, 'vfoto', 10);
  await pon(idA, 'vvideo', 9, { attachmentType: 'video', attachmentMeta: { format: 'mp4', mime: 'video/mp4', size: 2250, thumb: datos } });
  await pon(idA, 'vdoc', 8, { attachmentType: 'file', attachmentMeta: { name: 'a.txt', mime: 'text/plain', size: 2250 } });
  await pon(idA, 'vaudio', 7, { attachmentType: 'audio', attachmentMeta: { format: 'webm', size: 2250, duration: 3 } });
  await sleep(600);
  const cerrojo = B.win.document.createElement('div'); cerrojo.id = 'nexo-lock'; B.win.document.body.appendChild(cerrojo);
  await abre(idA); r.pintada = await waitFor(() => !!bub('vfoto') && !!bub('vaudio'), 8000); r.arriba_sin_pintar = !bub('vfarriba');
  await espera(); await limpia(); r.v2_bloqueada = (await quitados()) === ''; r.v2_quito = await quitados();
  cerrojo.remove(); await espera(); await limpia();
  r.v1_solo_la_vista = (await quitados()) === 'vfoto'; r.v1_quito = await quitados();
  if (r.v1_solo_la_vista) {
    click(B.win, bub('vvideo').querySelector('.video-attachment')); await waitFor(() => !!B.win.document.querySelector('#fullscreen-media-overlay video'), 4000);
    sonar(); B.win.__nexoCloseMedia();
    click(B.win, bub('vdoc').querySelector('.file-attachment')); await sleep(500);
    click(B.win, bub('vaudio').querySelector('button')); await sleep(300);
    await espera();
    T().pon(idA, MB); await T().aplica(idA); r.v2_no_el_mismo_dia = (await quitados()) === 'vfoto';
    await limpia(); r.v2_abiertos = (await quitados()) === 'vaudio,vdoc,vfoto,vvideo'; r.v2_abiertos_quito = await quitados();
  }
  // V3: previa vista; después llega su HD
  await cierra();
  await pon(idA, 'vprevia', 6, { attachmentType: 'video', attachmentMeta: { format: 'mp4', mime: 'video/mp4', size: 2250, thumb: datos, preview: true } }); await sleep(400);
  await abre(idA); await waitFor(() => !!bub('vprevia'), 8000);
  click(B.win, bub('vprevia') && bub('vprevia').querySelector('.video-attachment')); await waitFor(() => !!B.win.document.querySelector('#fullscreen-media-overlay video'), 4000);
  sonar(); B.win.__nexoCloseMedia(); await espera();
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:fileComplete', { detail: { fileId: 'vprevia_hd', data: datos, senderNexoId: idA, meta: { hdFor: 'vprevia', mime: 'video/mp4', type: 'video', fr: idA, senderNexoId: idA } } }));
  r.v3_llega_hd = await waitFor(async () => ((await de('vprevia')).attachmentMeta || {}).hd === true, 6000);
  await limpia(); r.v3_hd_sigue = !(await de('vprevia')).attQuitado;
  await cierra();
  // V4: Fénix devuelve un mensaje viejo y su foto
  const fx = B.win.bleInterface.fenix, H64 = 'a'.repeat(64), seg = { sabcdef1: { id: 'sabcdef1', items: [{ c: idA, m: { msgId: 'vfenix', content: '[adjunto]', timestamp: ahora - 40 * D, _own: false, senderNexoId: idA, status: 'delivered', attachmentType: 'image', attachmentMeta: { mime: 'image/jpeg', size: 2250 } } }] }, dabcdef1: { id: 'dabcdef1', kind: 'med', c: idA, msgId: 'vfenix', payload: datos, meta: { format: 'jpeg' } } };
  fx.state = Object.assign(fx.state || {}, { k: H64 }); fx._segOpen = async (k, b, id) => seg[id];
  await abre(idA); await sleep(400); await cierra();
  await fx._onSegsBack({ o: B.win.bleInterface.localNexoId.toLowerCase(), list: Object.keys(seg).map((id) => ({ id, blob: 'x' + id, ts: ahora })) }, idA);
  r.v4_vuelve = !!(await de('vfenix')).attachmentRef;
  await limpia(); r.v4_fenix_sigue = r.v4_vuelve && !(await de('vfenix')).attQuitado;
  // V5: nombre viejo; la app muere antes de borrar (el borrado falla)
  const viejo = 'nexo_att_nombre_viejo.b64', pl = B.win.Capacitor.Plugins.NexoBLE, df = pl.deleteFile, mio = { _own: true, senderNexoId: undefined };
  await pon(otro, 'vmio1', 12, mio); await sleep(300); nB.files.set(viejo, datos); await B.win.vaultPatchMessage(otro, 'vmio1', { attachmentRef: viejo });
  pl.deleteFile = () => Promise.reject(new Error('murió'));
  await limpia(otro); r.v5_marcado = !!(await de('vmio1', otro)).attQuitado; pl.deleteFile = df;
  await limpia(otro); r.v5_recoge = await waitFor(() => !nB.files.has(viejo), 2000);
  // V6
  const gid = 'grprueba01', hist = { groupId: gid, hist: 1, histBy: 'nxmiembro1' };
  await pon(gid, 'gmv6', 5, hist); await B.win.vaultPatchMessage(gid, 'gmv6', { attQuitado: { t: 1, s: 2 }, attachmentRef: null, attachmentPayload: null });
  await pon(gid, 'gmv6', 5, { groupId: gid, directo: 1 }); const v6 = await de('gmv6', gid);
  r.v6_el_de_verdad = !v6.attQuitado && !!v6.attachmentRef && !v6.hist;
  // V7: tres míos; al borrar el primero se sube el tope
  for (const n of [2, 3, 4]) await pon(otro, 'vmio' + n, 12 - n, mio);
  await sleep(400); pl.deleteFile = (x) => { if (T().de(otro) === MB) T().pon(otro, 2048 * MB); return df(x); };
  await limpia(otro); pl.deleteFile = df; r.v7_se_frena = (await quitados(otro)) === 'vmio1,vmio2'; r.v7_quito = await quitados(otro);
  // V8
  const parches = [], vp = B.win.vaultPatchMessage; B.win.vaultPatchMessage = (c, id, p) => { parches.push(id); return vp(c, id, p); };
  await pon(idA, 'vq8', 3, mio); await pon(idA, 'vt8', 3, Object.assign({}, texto, mio)); await vp(idA, 'vq8', { attQuitado: { t: 1, s: 2 }, attachmentRef: null, attachmentPayload: null });
  B.win.NEXO_resyncOnAct(idA, { st: 'ok', need: ['vq8', 'vt8'] }); r.v8_manda_el_texto = await waitFor(() => parches.includes('vt8'), 5000); r.v8_no_el_quitado = !parches.includes('vq8');
  B.win.vaultPatchMessage = vp;
  // V9 y V10: unir; entre leer y guardar, el tope quita uno
  T().pon(otro, 100 * MB); T().pon(idA, 0); await pon(idA, 'vmio10', 11, mio); await sleep(300);
  const vl = B.win.vaultLoadMessages; let dentro = false;
  const lento = async (c) => { const l = await vl(c); if (c === idA && !dentro) { dentro = true; await conReloj(3 * D, () => T().aplica(idA)); } return l; };
  T().pon(idA, 250 * MB); await pon(idA, 'vmio11', 10, mio); T().pon(idA, MB);
  B.win.vaultLoadMessages = lento; await B.win.bleInterface._mergeContactInto(otro, idA); B.win.vaultLoadMessages = vl;
  await sleep(500); if (!dentro) await conReloj(3 * D, () => T().aplica(idA));
  r.v10_unir_guarda_la_marca = !!(await de('vmio10')).attQuitado && !(await de('vmio10')).attachmentRef;
  await pon(idA, 'vmio12', 10, mio); await sleep(300); dentro = false; seg.sabcdef2 = { id: 'sabcdef2', items: [{ c: idA, m: { msgId: 'vfenix2', content: 'hola', timestamp: ahora - 41 * D, _own: false, senderNexoId: idA } }] };
  B.win.vaultLoadMessages = lento; await fx._onSegsBack({ o: B.win.bleInterface.localNexoId.toLowerCase(), list: [{ id: 'sabcdef2', blob: 'y', ts: ahora }] }, idA); B.win.vaultLoadMessages = vl;
  await sleep(500); if (!dentro) await conReloj(3 * D, () => T().aplica(idA));
  r.v10_fenix_guarda_la_marca = !!(await de('vmio12')).attQuitado && !!(await de('vfenix2')).msgId;
  r.v9_no_pisa_el_suyo = T().de(idA) === MB && T().de(otro) === 0;
  T().pon(idA, 0); T().pon(otro, 100 * MB); await pon(otro, 'vt9', 2, texto); await B.win.bleInterface._mergeContactInto(otro, idA); await sleep(300);
  r.v9_pasa_el_tope = T().de(idA) === 100 * MB && T().de(otro) === 0;
  // V12: lo fijado sigue fijado (y a salvo del tope) en el chat unido; V13: en una llamada (el teléfono puede ir a la oreja) nada cuenta como visto
  await pon(otro, 'vfija', 4, mio); B.win.__nexoPins.toggle(otro, await de('vfija', otro)); await B.win.bleInterface._mergeContactInto(otro, idA); await sleep(300);
  await limpia(); r.v12_fijado_pasa = B.win.__nexoPins.isPinned(idA, 'vfija') && !(await de('vfija')).attQuitado && !!(await de('vfija')).attachmentRef;
  const bi = B.win.bleInterface, c2 = bi.calls2; await pon(idA, 'vllama', 1.5); await sleep(300); bi.calls2 = { call: {} };
  await abre(idA); r.v13_pintada = await waitFor(() => !!bub('vllama'), 8000); await espera(); r.v13_en_llamada_no = !(await de('vllama')).attVisto;
  bi.calls2 = c2; await espera(); r.v13_despues_si = !!(await de('vllama')).attVisto; await cierra();
  // V11
  T().pon(idA, 500 * MB); await sleep(400);
  B.win.close(); nB.destroyActivity(); await sleep(300); nB.load(); topesTarde = true; const B2 = await boot('B', nB); B.win = B2.win;
  r.v11_sin_leer = T().de(idA) === 0; B.win.bleInterface.removeContact(idA); await sleep(300); topesTarde = false;
  await waitFor(() => logs.some((l) => /nexo_topes\.json leído/.test(l)), 40000); await sleep(400);
  r.v11_olvidado = T().de(idA) === 0 && !(JSON.parse(nB.files.get('nexo_topes.json') || '{}').topes || {})[idA];
  fin();
})().catch((e) => { r.error = String(e && e.stack).slice(0, 400); fin(); });
