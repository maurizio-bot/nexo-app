// Pérdida de datos, mismo patrón que A2 (análisis 07-12): archivos pequeños del usuario pisados. PRUEBA «ROJA ANTES».
// ANTES chat_mute, chat_pin, bloqueo, stickers y los contactos fijados (ble_helpers): si su archivo no se podía LEER (el plugin rechaza:
// Keystore aún no listo, error de E/S) se seguía como si estuviera vacío y el siguiente cambio lo escribía encima = todo lo anterior
// perdido (silencios, mensajes fijados, BLOQUEADOS, stickers propios, chats fijados).
// AHORA (vault/carga_segura.js): sin poder leerlo, el guardado espera; se reintenta solo y lo cambiado entretanto se une a lo leído.
//  S1 silenciados · S2 mensajes fijados · S3 bloqueados · S4 stickers propios · S5 chats fijados: la lectura falla al arrancar, se hace un
//     cambio, y al reintentar el archivo tiene lo de antes + lo nuevo;
//  S6 contraprueba: un archivo que no es JSON se guarda aparte (.roto) y los cambios se guardan (no se queda esperando).
// Uso: node ajustespisados.js [dir_build]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM } = require('jsdom');
const { buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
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

  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  out('AJUSTESPISADOS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { out('AJUSTESPISADOS ' + JSON.stringify({ prueba: 'ajustespisados', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
