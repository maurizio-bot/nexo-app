// Análisis del 07-12, punto A2 (PÉRDIDA DE DATOS): «chat ilegible = vacío y lo nuevo se pierde». PRUEBA «ROJA ANTES».
// ANTES vault_messages: si el índice, el vivo o un bloque no se podían leer (el plugin rechaza: Keystore aún no listo, error de E/S) o
// no eran JSON, _readDisk lanzaba y _loadMessagesFromDisk devolvía [] (chat vacío); lo nuevo se apuntaba sobre esa lista vacía y la
// escritura releía el disco: si seguía fallando, el mensaje quedaba solo en memoria (perdido al reiniciar); si YA funcionaba, armaba los
// bloques con msgs=[nuevo] → bloques «vacíos» BORRADOS y el vivo grabado como [nuevo] = HISTORIAL BORRADO. Igual vaultSaveMessages
// (Fénix, unir contactos) sobre un chat que no se pudo leer.
// AHORA: el chat queda marcado «no leído» (vaultChatUnreadable), no se escribe nada sobre sus archivos; lo nuevo va a un archivo de
// pendientes que se mezcla al poder leer (reintento solo); un bloque o un vivo que no es JSON se conserva tal cual (opaco).
//  C1 la lectura falla SOLO al cargar y ya funciona al escribir (Keystore que tarda): llega 1 nuevo → tras reiniciar están los 250 + 1;
//  C2 la lectura falla un rato: chat «no leído» (y aviso), sus archivos no se tocan, 2 nuevos sobreviven a un reinicio aún fallando
//     y al volver la lectura están los 250 + 2 (sin archivo de pendientes);
//  C3 un bloque que no es JSON: el resto del chat se lee, el bloque se conserva intacto y en el índice, y lo nuevo se guarda;
//  C4 el vivo no es JSON: los bloques se leen, su contenido se conserva en otro archivo y lo nuevo se guarda;
//  C5 vaultSaveMessages (Fénix / unir contactos) sobre un chat cuya carga falló NO borra su historial;
//  C6 (hermano, mismo patrón) las marcas de «eliminar para mí» de la sincronía: si su archivo no se pudo leer, no se pisa.
// Uso: node chatilegible.js [dir_build]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { importSrc, buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
(async () => {
  const r = { prueba: 'chatilegible' };
  const disk = new Map(); let failRe = null; const failOnce = new Set(); const symptoms = [];
  const plugin = {
    saveToFile(o) { disk.set(o.filename, o.content); return Promise.resolve({ ok: true }); },
    loadFromFile(o) {
      if ((failRe && failRe.test(o.filename)) || failOnce.delete(o.filename)) return Promise.reject(new Error('cifrado no disponible (simulado)'));
      return Promise.resolve(disk.has(o.filename) ? { exists: true, content: disk.get(o.filename) } : { exists: false, content: '' });
    },
    deleteFile(o) { disk.delete(o.filename); return Promise.resolve({}); },
  };
  global.window = { Capacitor: { Plugins: { NexoBLE: plugin } }, addEventListener() {}, removeEventListener() {},
    dispatchEvent(e) { if (e && e.type === 'nexo:diag:symptom') symptoms.push(e.detail && e.detail.kind); return true; } };
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  global.document = global.document || { addEventListener() {}, getElementById() { return null; }, hidden: false };
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  const out = (s) => process.stdout.write(s + '\n');
  let V = await importSrc('vault/vault_messages.js');
  const SH = await importSrc('vault/vault_shared.js');
  let fresh = 0;
  const restart = async () => { SH._msgCache.clear(); if (SH._msgLoading && SH._msgLoading.clear) SH._msgLoading.clear(); V = await import(pathToFileURL(path.join(buildDir, 'src', 'vault/vault_messages.js')).href + '?r=' + (++fresh)); return V; };
  const pre = 'nexo_vault_msgs_v2_';
  const files = (cid) => Array.from(disk.keys()).filter((k) => k.indexOf(pre + cid + '.') === 0).sort();
  const snap = (cid) => JSON.stringify(files(cid).filter((f) => !/\.pend/.test(f)).map((f) => [f, disk.get(f)]));
  const blocks = (cid) => files(cid).filter((f) => /\.b\d+\.json$/.test(f));
  const pend = (cid) => files(cid).filter((f) => /\.pend/.test(f));
  const unreadable = (cid) => (typeof V.vaultChatUnreadable === 'function' ? V.vaultChatUnreadable(cid) : null);
  const settle = async (cid) => { for (let i = 0; i < 40; i++) { await sleep(150); if (!unreadable(cid) && !pend(cid).length) break; } await sleep(400); };
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  const mk = (i, extra) => Object.assign({ msgId: 'm' + i, text: 'mensaje ' + i, timestamp: t0 + i * 1000, _own: i % 2 === 0, status: 'delivered' }, extra || {});
  async function chat(cid, n) { for (let i = 1; i <= n; i++) await V.vaultAppendMessage(cid, mk(i)); await sleep(400); }
  const ok = {};

  // C1: falla solo al cargar
  const N1 = 'nxilegib01';
  await chat(N1, 250);
  const blk1 = blocks(N1).length;
  await restart();
  failOnce.add(pre + N1 + '.json');
  await V.vaultAppendMessage(N1, mk(251));
  await settle(N1);
  await restart();
  const l1 = await V.vaultLoadMessages(N1);
  r.c1 = { bloques_antes: blk1, bloques: blocks(N1).length, leidos: l1.length, pendientes: pend(N1) };
  ok.C1 = blk1 >= 2 && l1.length === 251 && l1.some((m) => m.msgId === 'm1') && l1.some((m) => m.msgId === 'm251');

  // C2: falla un rato (y reinicio en medio)
  const N2 = 'nxilegib02';
  await chat(N2, 250);
  await restart();
  const s2 = snap(N2);
  failRe = new RegExp('^' + pre + N2 + '\\.(json|idx\\.json)$');
  const l2a = await V.vaultLoadMessages(N2);
  const marc = unreadable(N2);
  await V.vaultAppendMessage(N2, mk(251));
  await V.vaultAppendMessage(N2, mk(252));
  await sleep(2500);
  const intacto = snap(N2) === s2;
  await restart();
  const l2b = await V.vaultLoadMessages(N2);
  failRe = null;
  await settle(N2);
  await restart();
  const l2c = await V.vaultLoadMessages(N2);
  r.c2 = { al_fallar: l2a.length, marcado: marc, archivos_intactos: intacto, tras_reinicio_fallando: l2b.length, final: l2c.length, pendientes: pend(N2), sintomas: symptoms.slice() };
  ok.C2 = marc === true && intacto && l2c.length === 252 && l2c.some((m) => m.msgId === 'm252') && l2c.some((m) => m.msgId === 'm1') && !pend(N2).length && symptoms.indexOf('chat_ilegible') >= 0;

  // C3: un bloque que no es JSON
  const N3 = 'nxilegib03';
  await chat(N3, 250);
  const b3 = blocks(N3)[0], roto3 = '{"messages":[{"msgId":"m1","text":"cort';
  disk.set(b3, roto3);
  await restart();
  const l3a = await V.vaultLoadMessages(N3);
  await V.vaultAppendMessage(N3, mk(251));
  await settle(N3);
  await restart();
  const l3b = await V.vaultLoadMessages(N3);
  let idx3 = []; try { idx3 = JSON.parse(disk.get(pre + N3 + '.idx.json')).blocks.map((b) => b.f); } catch (e) {}
  r.c3 = { al_abrir: l3a.length, tras: l3b.length, bloque_conservado: disk.get(b3) === roto3, en_indice: idx3.indexOf(b3) >= 0 };
  ok.C3 = l3a.length === 150 && l3b.length === 151 && disk.get(b3) === roto3 && idx3.indexOf(b3) >= 0;

  // C4: el vivo no es JSON
  const N4 = 'nxilegib04';
  await chat(N4, 250);
  const roto4 = '{"messages":[{"msgId":"m201"';
  disk.set(pre + N4 + '.json', roto4);
  await restart();
  const l4a = await V.vaultLoadMessages(N4);
  await V.vaultAppendMessage(N4, mk(251));
  await settle(N4);
  await restart();
  const l4b = await V.vaultLoadMessages(N4);
  const copia4 = files(N4).filter((f) => disk.get(f) === roto4);
  r.c4 = { al_abrir: l4a.length, tras: l4b.length, copia_del_vivo: copia4 };
  ok.C4 = l4a.length === 200 && l4b.length === 201 && l4b.some((m) => m.msgId === 'm251') && copia4.length === 1;

  // C5: vaultSaveMessages (Fénix / unir contactos) sobre un chat cuya carga falló
  const N5 = 'nxilegib05';
  await chat(N5, 250);
  await restart();
  failOnce.add(pre + N5 + '.json');
  const cur = await V.vaultLoadMessages(N5);
  await V.vaultSaveMessages(N5, cur.concat([mk(251, { fenix: 1 })]));
  await settle(N5);
  await restart();
  const l5 = await V.vaultLoadMessages(N5);
  r.c5 = { cargados: cur.length, final: l5.length, bloques: blocks(N5).length };
  ok.C5 = l5.length === 251 && l5.some((m) => m.msgId === 'm1') && l5.some((m) => m.msgId === 'm251');

  // C6 (hermano, mismo patrón): las marcas de «eliminar para mí» (sincronía) no se pierden si su archivo no se pudo leer
  const N6 = 'nxilegib06', TOMB = 'nexo_sync_tombs.json';
  for (let i = 1; i <= 3; i++) await V.vaultAppendMessage(N6, mk(i, { msgId: 'msg_' + (t0 + i) }));
  await V.vaultDeleteMessage(N6, 'msg_' + (t0 + 1));
  await sleep(400);
  await restart();
  failOnce.add(TOMB);
  await V.vaultDeleteMessage(N6, 'msg_' + (t0 + 2));
  await sleep(1600); // el reintento (1 s) ya pudo leer el archivo y unir la marca
  await restart();
  const tb = await V.vaultSyncTombs(N6);
  r.c6 = { marcas: tb };
  ok.C6 = tb.indexOf('msg_' + (t0 + 1)) >= 0 && tb.indexOf('msg_' + (t0 + 2)) >= 0;

  // C7 (prueba destructiva 3247, zona 1): un bloque JSON VÁLIDO con otra forma ({"messages":123}, {"foo":1}, {"messages":"hola"},
  // [1,2]) se tomaba como LISTA VACÍA → al escribir, el bloque «vacío» se BORRABA. Ahora se conserva opaco (como el que no es JSON).
  const raros = ['{"messages":123}', '{"foo":1}', '{"messages":"hola"}', '[1,2]'];
  r.c7 = [];
  ok.C7 = true;
  for (let q = 0; q < raros.length; q++) {
    const N7 = 'nxilegib7' + q;
    await chat(N7, 250);
    const b7 = blocks(N7)[0];
    disk.set(b7, raros[q]);
    await restart();
    const l7a = await V.vaultLoadMessages(N7);
    await V.vaultAppendMessage(N7, mk(251));
    await settle(N7);
    await restart();
    const l7b = await V.vaultLoadMessages(N7);
    let idx7 = []; try { idx7 = JSON.parse(disk.get(pre + N7 + '.idx.json')).blocks.map((b) => b.f); } catch (e) {}
    const c = { forma: raros[q], al_abrir: l7a.length, tras: l7b.length, bloque_conservado: disk.get(b7) === raros[q], en_indice: idx7.indexOf(b7) >= 0 };
    r.c7.push(c);
    if (!(c.bloque_conservado && c.en_indice && l7b.length === 151)) ok.C7 = false;
  }
  // C8 (ídem): el VIVO con JSON válido de otra forma se tomaba como vacío y se reescribía (se perdían sus mensajes): se conserva su copia
  const N8 = 'nxilegib08', raro8 = '{"messages":{"m201":1}}';
  await chat(N8, 250);
  disk.set(pre + N8 + '.json', raro8);
  await restart();
  await V.vaultLoadMessages(N8);
  await V.vaultAppendMessage(N8, mk(251));
  await settle(N8);
  const copia8 = files(N8).filter((f) => disk.get(f) === raro8);
  r.c8 = { copia_del_vivo: copia8 };
  ok.C8 = copia8.length === 1;
  // C9 (ídem): un bloque que FALTA del disco se quitaba del índice al reescribirlo (si vuelve, p. ej. de una copia, ya no se leía):
  // se conserva en el índice como incompleto (y al volver el archivo se lee)
  const N9 = 'nxilegib09';
  await chat(N9, 250);
  const b9 = blocks(N9)[0], cont9 = disk.get(b9);
  disk.delete(b9);
  await restart();
  await V.vaultLoadMessages(N9);
  for (let i = 251; i <= 370; i++) await V.vaultAppendMessage(N9, mk(i)); // sella un bloque nuevo → se reescribe el índice
  await settle(N9);
  let idx9 = []; try { idx9 = JSON.parse(disk.get(pre + N9 + '.idx.json')).blocks.map((b) => b.f); } catch (e) {}
  disk.set(b9, cont9); // vuelve el archivo
  await restart();
  const l9 = await V.vaultLoadMessages(N9);
  r.c9 = { en_indice: idx9.indexOf(b9) >= 0, al_volver: l9.length };
  ok.C9 = idx9.indexOf(b9) >= 0 && l9.length === 370;

  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  out('CHATILEGIBLE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('CHATILEGIBLE ' + JSON.stringify({ prueba: 'chatilegible', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
