// Pérdida de datos, mismo patrón que A2 (análisis 07-12): archivos pequeños del usuario pisados. PRUEBA «ROJA ANTES».
// ANTES chat_mute, chat_pin, bloqueo, stickers y los contactos fijados (ble_helpers): si su archivo no se podía LEER (el plugin rechaza:
// Keystore aún no listo, error de E/S) se seguía como si estuviera vacío y el siguiente cambio lo escribía encima = todo lo anterior
// perdido (silencios, mensajes fijados, BLOQUEADOS, stickers propios, chats fijados).
// AHORA (vault/carga_segura.js): sin poder leerlo, el guardado espera; se reintenta solo y lo cambiado entretanto se une a lo leído.
//  S1 silenciados · S2 mensajes fijados · S3 bloqueados · S4 stickers propios · S5 chats fijados: la lectura falla al arrancar, se hace un
//     cambio, y al reintentar el archivo tiene lo de antes + lo nuevo;
//  S6 contraprueba: un archivo que no es JSON se guarda aparte (.roto) y los cambios se guardan (no se queda esperando);
//  S7 contador de secuencia: sin poder leerlo NO vuelve a 0 (sigue desde la hora, más alto que lo guardado), no se escribe encima y al
//     leerlo tarde se avisa con lo guardado (gana el mayor);
//  S8 no leídos de los avisos · S10 transferencias que llegan · S11 transferencias que salen · S12 acciones que llegan antes que su
//     mensaje (lápidas de «eliminar para todos»): la lectura falla, hay un cambio, y al reintentar el archivo tiene lo de antes + lo nuevo;
//  S13 archivados · S14 ocultar el texto en los avisos · S15 capturas bloqueadas · S16 mis estados · S17 y S18 recuperación (Entorno y aviso)
//     · S19 notas de voz escuchadas (S-28, 22-12): lo mismo;
//  S9 nombre: sin poder leer el archivo no se pisa el nombre FIJADO; al leerlo, manda el fijado.
// Uso: node ajustespisados.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM } = require('jsdom');
const { buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const hasta = async (c, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { let v = false; try { v = c(); } catch (e) {} if (v) return true; await sleep(20); } return false; };
const out = (s) => process.stdout.write(s + '\n');
(async () => {
  const r = { prueba: 'ajustespisados' }, ok = {};
  const disk = new Map(); const failOnce = new Set();
  const plugin = {
    saveToFile(o) { disk.set(o.filename, o.content); return Promise.resolve({ ok: true }); },
    loadFromFile(o) {
      if (failOnce.delete(o.filename)) return Promise.reject(new Error('cifrado no disponible (simulado)'));
      return Promise.resolve(disk.has(o.filename) ? { exists: true, content: disk.get(o.filename) } : { exists: false, content: '' });
    },
    deleteFile(o) { disk.delete(o.filename); return Promise.resolve({}); },
  };
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://nexo.test/' });
  const w = dom.window;
  w.__nexoNoHeardBoot = true;
  w.Capacitor = { Plugins: { NexoBLE: plugin } }; w.NEXO = { app: {} };
  global.window = w; global.document = w.document; global.localStorage = w.localStorage; global.CustomEvent = w.CustomEvent;
  global.HTMLElement = w.HTMLElement;
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  const imp = (rel) => import(pathToFileURL(path.join(buildDir, 'src', rel)).href);
  const js = (f) => { try { return JSON.parse(disk.get(f)); } catch (e) { return null; } };

  // S1 silenciados
  const MU = await imp('ui/chat_mute.js');
  disk.set('nexo_muted.json', JSON.stringify({ muted: { nxaaaaaaa1: 0 } })); failOnce.add('nexo_muted.json');
  await MU.loadMuted();
  MU.setMuted('nxaaaaaaa2', 0);
  await sleep(1600);
  const m1 = Object.keys((js('nexo_muted.json') || {}).muted || {}).sort();
  r.s1 = { archivo: m1 };
  ok.S1 = JSON.stringify(m1) === JSON.stringify(['nxaaaaaaa1', 'nxaaaaaaa2']);

  // S2 mensajes fijados
  const PN = await imp('ui/chat_pin.js');
  disk.set('nexo_pins.json', JSON.stringify({ pins: { nxaaaaaaa1: { msg_0001: { on: 1, ts: 5, by: '' } } } })); failOnce.add('nexo_pins.json');
  await PN.loadPins();
  PN.togglePin('nxaaaaaaa1', { msgId: 'msg_0002' });
  await sleep(1600);
  const p2 = Object.keys((((js('nexo_pins.json') || {}).pins || {}).nxaaaaaaa1) || {}).sort();
  r.s2 = { archivo: p2 };
  ok.S2 = JSON.stringify(p2) === JSON.stringify(['msg_0001', 'msg_0002']);

  // S3 bloqueados (la vista web sin su copia en localStorage)
  const BL = await imp('ui/bloqueo.js');
  disk.set('nexo_blocked.json', JSON.stringify({ nxbbbbbbb1: 5 })); failOnce.add('nexo_blocked.json');
  await BL.loadBlocked();
  BL.setBlocked('nxbbbbbbb2', true);
  await sleep(1600);
  const b3 = Object.keys(js('nexo_blocked.json') || {}).sort();
  r.s3 = { archivo: b3, en_memoria: BL.blockedIds() };
  ok.S3 = JSON.stringify(b3) === JSON.stringify(['nxbbbbbbb1', 'nxbbbbbbb2']);

  // S4 stickers propios
  const ST = await imp('ui/stickers.js');
  const img = (n) => 'data:image/png;base64,' + Buffer.from('sticker' + n).toString('base64').replace(/=+$/, '');
  disk.set('nexo_my_stickers.json', JSON.stringify([{ id: 'u1', img: img(1), ts: 1 }, { id: 'u2', img: img(2), ts: 2 }])); failOnce.add('nexo_my_stickers.json');
  await ST.loadUserStickers();
  ST.addUserSticker(img(3));
  await sleep(1600);
  const s4 = (js('nexo_my_stickers.json') || []).length;
  r.s4 = { archivo: s4 };
  ok.S4 = s4 === 3;

  // S5 chats fijados
  const BH = await imp('ui/ble_helpers.js');
  disk.set('nexo_ble_pinned.json', JSON.stringify({ pinned: ['nxppppppp1'] }));
  const PF = BH.BLE_PINNED_VAULT_FILE || 'nexo_ble_pinned.json';
  if (PF !== 'nexo_ble_pinned.json') { disk.set(PF, disk.get('nexo_ble_pinned.json')); disk.delete('nexo_ble_pinned.json'); }
  failOnce.add(PF);
  await BH._loadPinnedFromVault();
  BH._togglePinnedContact('nxppppppp2');
  await sleep(1600);
  const p5 = ((js(PF) || {}).pinned || []).slice().sort();
  r.s5 = { archivo: p5 };
  ok.S5 = JSON.stringify(p5) === JSON.stringify(['nxppppppp1', 'nxppppppp2']);

  // S6 contraprueba: no es JSON → aparte, y lo nuevo se guarda
  const MU2 = await import(pathToFileURL(path.join(buildDir, 'src', 'ui/chat_mute.js')).href + '?r=2');
  disk.set('nexo_muted.json', '{"muted":{"nxaaa');
  await MU2.loadMuted();
  MU2.setMuted('nxaaaaaaa3', 0);
  await sleep(200);
  const roto = Array.from(disk.keys()).filter((k) => disk.get(k) === '{"muted":{"nxaaa');
  r.s6 = { archivo: Object.keys((js('nexo_muted.json') || {}).muted || {}), copia_de_lo_danado: roto };
  ok.S6 = ((js('nexo_muted.json') || {}).muted || {}).nxaaaaaaa3 === 0 && roto.length === 1 && roto[0] !== 'nexo_muted.json';

  // S7 contador de secuencia
  const BH7 = await import(pathToFileURL(path.join(buildDir, 'src', 'ui/ble_helpers.js')).href + '?r=7');
  const SQ = BH7.BLE_SEQ_COUNTER_FILE || 'nexo_seq_counter.json';
  disk.set(SQ, JSON.stringify({ seq: 500 })); failOnce.add(SQ);
  let late7 = null;
  const s7 = await BH7._loadSeqCounter((v) => { late7 = v; });
  await BH7._saveSeqCounter(3);
  const intacto7 = (js(SQ) || {}).seq === 500;
  await sleep(1600);
  r.s7 = { al_arrancar: s7, archivo_intacto: intacto7, leido_tarde: late7 };
  ok.S7 = s7 > 500 && intacto7 && late7 === 500;

  // S8 no leídos de los avisos
  const NT = await imp('ui/notify.js');
  disk.set('nexo_notify_unread.json', JSON.stringify({ nxaaaaaaa1: ['msg_0001'] })); failOnce.add('nexo_notify_unread.json');
  const nt = new NT.Notifier({});
  await sleep(50);
  nt._keepUnread('nxaaaaaaa1', 'msg_0002');
  await sleep(2600);
  const u8 = ((js('nexo_notify_unread.json') || {}).nxaaaaaaa1 || []).slice().sort();
  r.s8 = { archivo: u8 };
  ok.S8 = JSON.stringify(u8) === JSON.stringify(['msg_0001', 'msg_0002']);

  // S9 nombre fijado
  const DN = await imp('ui/display_name.js');
  try { w.localStorage.removeItem('nexo_display_name'); } catch (e) {}
  disk.set('nexo_display_name.json', JSON.stringify({ name: 'Ana', locked: true })); failOnce.add('nexo_display_name.json');
  await DN.loadDisplayName();
  DN.setDisplayNameOnce(null, 'Otro');
  const intacto9 = (js('nexo_display_name.json') || {}).name === 'Ana';
  await sleep(1600);
  r.s9 = { archivo_intacto: intacto9, nombre: DN.myDisplayName(), archivo: (js('nexo_display_name.json') || {}).name };
  ok.S9 = intacto9 && DN.myDisplayName() === 'Ana' && (js('nexo_display_name.json') || {}).name === 'Ana';

  // S10 / S11 transferencias
  const SH = await imp('vault/vault_shared.js');
  const TR = await imp('vault/vault_transfers.js');
  const CT = 'nxttttttt1', fIn = SH.VAULT_TRANSFERS_PREFIX + CT + '.json', fOut = SH.VAULT_OUTGOING_PREFIX + CT + '.json';
  disk.set(fIn, JSON.stringify({ transfers: [{ transferId: 't1', type: 'file', totalChunks: 2, chunks: {}, createdAt: Date.now() }] })); failOnce.add(fIn);
  await TR.vaultCreateTransfer(CT, 't2', 'file', 3, {});
  await sleep(1600);
  const t10 = ((js(fIn) || {}).transfers || []).map((x) => x.transferId).sort();
  r.s10 = { archivo: t10 };
  ok.S10 = JSON.stringify(t10) === JSON.stringify(['t1', 't2']);
  disk.set(fOut, JSON.stringify({ outgoing: [{ transferId: 'o1', type: 'text', totalChunks: 1, chunks: ['a'], createdAt: Date.now() }] })); failOnce.add(fOut);
  await TR.vaultCreateOutgoingTransfer(CT, 'o2', 'text', 2, ['a', 'b'], {}, null);
  await sleep(1600);
  const o11 = ((js(fOut) || {}).outgoing || []).map((x) => x.transferId).sort();
  r.s11 = { archivo: o11 };
  ok.S11 = JSON.stringify(o11) === JSON.stringify(['o1', 'o2']);

  // S12 acciones que llegan antes que su mensaje
  const EA = await imp('vault/vault_early_acts.js');
  disk.set('nexo_early_acts.json', JSON.stringify({ v: 1, w: { 'nxaaaaaaa1|msg_0001': { t: Date.now(), d: 1 } } })); failOnce.add('nexo_early_acts.json');
  await EA.vaultEarlyReady();
  EA.vaultEarlyQueue('nxaaaaaaa1', 'msg_0002', 'del');
  await sleep(1800);
  const e12 = Object.keys(((js('nexo_early_acts.json') || {}).w) || {}).sort();
  r.s12 = { archivo: e12 };
  ok.S12 = JSON.stringify(e12) === JSON.stringify(['nxaaaaaaa1|msg_0001', 'nxaaaaaaa1|msg_0002']);

  // S-28 (22-12), los que quedaban con el mismo defecto: la lectura falla al arrancar, hay un cambio, y al reintentar el archivo tiene todo
  // S13 archivados y quitados de la lista
  const LV = await imp('ui/contacts_listview.js');
  disk.set('nexo_listview.json', JSON.stringify({ archived: { nxaaaaaaa1: { at: 5, m: false } }, hidden: {} })); failOnce.add('nexo_listview.json');
  await LV.loadListView();
  LV.setArchived('nxaaaaaaa2', true);
  await hasta(() => LV.isArchived('nxaaaaaaa1') && Object.keys((js('nexo_listview.json') || {}).archived || {}).length === 2);
  r.s13 = { archivo: Object.keys((js('nexo_listview.json') || {}).archived || {}).sort() };
  ok.S13 = JSON.stringify(r.s13.archivo) === JSON.stringify(['nxaaaaaaa1', 'nxaaaaaaa2']) && LV.isArchived('nxaaaaaaa1');

  // S14 «Ocultar el texto en los avisos» por chat
  const HP = await imp('ui/chat_hide_preview.js');
  disk.set(HP.HIDE_PREVIEW_FILE, JSON.stringify({ hidden: ['nxaaaaaaa1'] })); failOnce.add(HP.HIDE_PREVIEW_FILE);
  await HP.loadHidePreview();
  HP.setPreviewHidden('nxaaaaaaa2', true);
  await hasta(() => ((js(HP.HIDE_PREVIEW_FILE) || {}).hidden || []).length === 2);
  r.s14 = { archivo: ((js(HP.HIDE_PREVIEW_FILE) || {}).hidden || []).slice().sort() };
  ok.S14 = JSON.stringify(r.s14.archivo) === JSON.stringify(['nxaaaaaaa1', 'nxaaaaaaa2']) && HP.isPreviewHidden('nxaaaaaaa1');

  // S15 seguridad: capturas bloqueadas. Al poder leerlo se bloquean, y un cambio de otro ajuste hecho antes no las quita del archivo
  const LK = await imp('ui/app_lock.js');
  w.document.body.innerHTML = '<div id="nexo-sec-msg"></div><div id="nexo-sec-atrest"></div><input type="checkbox" id="nexo-sec-lock"><select id="nexo-sec-after"><option value="0"></option><option value="60000"></option></select><div id="nexo-sec-after-row"></div><input type="checkbox" id="nexo-sec-secure"><input type="checkbox" id="nexo-sec-facefast"><div id="nexo-sec-facefast-row"></div>';
  let capturas = null; plugin.setSecureScreen = (o) => { capturas = o.on; return Promise.resolve({}); };
  disk.set('nexo_security.json', JSON.stringify({ v: 1, lock: false, lockAfterMs: 0, secure: true, faceFast: false })); failOnce.add('nexo_security.json');
  LK.initAppLock({});
  await sleep(100);
  LK.renderSecuritySection();
  const ff = w.document.getElementById('nexo-sec-facefast');
  r.s15 = { hay_interruptor: typeof ff.onchange === 'function' };
  ff.checked = true; if (ff.onchange) await ff.onchange();
  await hasta(() => capturas === true && (js('nexo_security.json') || {}).faceFast === true);
  Object.assign(r.s15, { capturas_bloqueadas: capturas, archivo: js('nexo_security.json') });
  ok.S15 = capturas === true && r.s15.archivo.secure === true && r.s15.archivo.faceFast === true;

  // S16 mis estados
  const ES = await imp('ui/estados.js');
  disk.set('nexo_status_me.json', JSON.stringify({ v: 3, items: [{ sid: 'stviejo01', t: 'el de antes', ts: Date.now() - 60000, likes: {}, comments: [] }] }));
  const MY = (fs.readFileSync(path.join(buildDir, 'src/ui/estados.js'), 'utf8').match(/MY_FILE = '([^']+)'/) || [])[1];
  if (MY !== 'nexo_status_me.json') { disk.set(MY, disk.get('nexo_status_me.json')); disk.delete('nexo_status_me.json'); }
  failOnce.add(MY);
  ES.estadosInit();
  await sleep(100);
  ES.addMyStatus('el nuevo');
  await hasta(() => ((js(MY) || {}).items || []).length === 2);
  r.s16 = { archivo: ((js(MY) || {}).items || []).map((x) => x.t).sort() };
  ok.S16 = JSON.stringify(r.s16.archivo) === JSON.stringify(['el de antes', 'el nuevo']) && ES.myStatuses().length === 2;

  // S17 recuperación (Entorno): lo apuntado de mi cuenta
  const FE = await imp('fenix/fenix_entorno.js');
  const FF = 'nexo_fenix_entorno.json';
  disk.set(FF, JSON.stringify({ v: 1, mine: { n: 'mio' }, out: [{ n: 'veto1' }], claims: { n1: { n: 'n1' } }, yes: [{ n: 'si1' }] })); failOnce.add(FF);
  const fe = new FE.FenixEntorno({ localNexoId: 'nxaaaaaaa1', getBLEContacts: () => [] }, null);
  await fe.init();
  fe.claims.n2 = { n: 'n2' }; await fe._save();
  await hasta(() => Object.keys((js(FF) || {}).claims || {}).length === 2);
  const a17 = js(FF) || {};
  r.s17 = { archivo: a17 };
  ok.S17 = Object.keys(a17.claims || {}).sort().join() === 'n1,n2' && !!a17.mine && a17.mine.n === 'mio' && (a17.out || []).length === 1 && (a17.yes || []).length === 1 && !!fe.claims.n1;

  // S18 recuperación (aviso a los guardianes)
  const FA = await imp('fenix/fenix_aviso.js');
  const AF = 'nexo_fenix_aviso.json', rd = 'ab'.repeat(16);
  disk.set(AF, JSON.stringify({ mine: { nx: 'nxaaaaaaa1', rd: rd, done: {} }, seen: { a: 1 }, claims: {}, rev: {}, out: [{ n: 'x' }] })); failOnce.add(AF);
  const fa = new FA.FenixAviso({ localNexoId: 'nxaaaaaaa1', getBLEContacts: () => [] }, null);
  await fa.init();
  fa.d.seen.b = 2; await fa._save();
  await hasta(() => Object.keys((js(AF) || {}).seen || {}).length === 2);
  const a18 = js(AF) || {};
  r.s18 = { archivo: a18 };
  ok.S18 = Object.keys(a18.seen || {}).sort().join() === 'a,b' && !!a18.mine && a18.mine.rd === rd && (a18.out || []).length === 1;

  // S20 un teléfono ya rechazado («No fue él») lo sigue estando aunque, sin poder leer la lista, llegue otro rechazo de la misma cuenta
  const RV = await imp('fenix/fenix_rev.js'), R1 = '11'.repeat(16), R2 = '22'.repeat(16);
  disk.set(AF, JSON.stringify({ mine: null, seen: {}, claims: {}, rev: { nxbbbbbbb1: { rd: [R1], at: 1, by: 'nxccccccc1' } }, out: [] })); failOnce.add(AF);
  const fb = new FA.FenixAviso({ localNexoId: 'nxaaaaaaa1', getBLEContacts: () => [] }, null);
  await fb.init();
  await fb._apply({ o: 'nxbbbbbbb1', rd: R2, by: 'nxccccccc1' });
  await hasta(() => ((((js(AF) || {}).rev || {}).nxbbbbbbb1 || {}).rd || []).length === 2);
  RV.fxRevNoteLink('nxbbbbbbb1', 'enlace1', R1);
  r.s20 = { archivo: (((js(AF) || {}).rev || {}).nxbbbbbbb1 || {}).rd };
  ok.S20 = JSON.stringify((r.s20.archivo || []).slice().sort()) === JSON.stringify([R1, R2]) && RV.fxRevoked('nxbbbbbbb1', 'enlace1') === true;

  // S19 notas de voz escuchadas: sin poder leerlo se escribía «todo escuchado hasta ahora» encima, sin tocar nada
  const VH = await imp('ui/voice_heard.js');
  disk.set('nexo_heard.json', JSON.stringify({ since: 1000, ids: { v1: 1 } })); failOnce.add('nexo_heard.json');
  VH._heardReset(null); VH.loadHeard(); VH.markHeard('v2');
  await hasta(() => { const h = js('nexo_heard.json') || {}; return h.since === 1000 && h.ids && h.ids.v2; });
  const a19 = js('nexo_heard.json') || {};
  r.s19 = { archivo: a19 };
  ok.S19 = a19.since === 1000 && !!a19.ids.v1 && !!a19.ids.v2 && VH.isUnheard('v3', 2000);

  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  out('AJUSTESPISADOS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { out('AJUSTESPISADOS ' + JSON.stringify({ prueba: 'ajustespisados', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
