// PLAN_CAPACIDAD_27-11 §1 (aprobado 27-11; hecho el domingo 06-12): «mensajes sin tope de 2000». PRUEBA «ROJA ANTES» (04-12).
// ANTES vault_messages guardaba cada chat ENTERO en un archivo y lo recortaba a los últimos 2000 (`slice(-2000)` en _persistMessages
// y _saveMessagesNow): al pasar de 2000, los más viejos se BORRABAN sin avisar, y cada mensaje reescribía el archivo entero (692 KB).
// AHORA: archivo VIVO chico + HISTÓRICO en bloques + índice (vault_messages.js, cabecera de _msgFileName). Esta prueba usa la API real
// del vault (almacén nativo simulado en memoria), suelta la caché y vuelve a leer del «disco».
//  T1  los N mensajes siguen ahí (antes: FALLA con 2000 de N);
//  T2  el más viejo (#1) sigue ahí;
//  T3  añadir 1 mensaje a un chat de N escribe < 64 KB (antes: el archivo completo, ~700 KB);
//  T4  cambiar un mensaje VIEJO (estado, reacción, edición, eliminar para todos, eliminar para mí) reescribe solo su bloque y el cambio
//      sigue ahí al releer desde el disco con el módulo recién cargado (como al reiniciar la app);
//  T5  un historial del formato viejo (2000 en un archivo + su cola) se lee entero, pasa a vivo + bloques y la cola vieja se borra;
//  T6  si la app murió a medias (un mensaje en un bloque Y en el vivo) no sale repetido;
//  T7  vaultLoadRecent en frío: los últimos 60 en orden, leyendo poco del disco;
//  T8  vaultSaveMessages(cid, []) (unir contactos) vacía también los bloques y borra sus archivos;
//  T9  un fallo al escribir un bloque se reintenta solo y nada se pierde;
//  T10 la memoria queda acotada: la caché de historiales no pasa de su tope de mensajes (sin contar el chat en uso).
// Uso: node chat2000.js [dir_build] [--n=2100]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { importSrc, buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
(async () => {
  const nArg = process.argv.find((a) => a.startsWith('--n='));
  const N = nArg ? Number(nArg.split('=')[1]) : 2100;
  const r = { prueba: 'chat2000', n: N };
  const disk = new Map(); let written = 0, readBytes = 0, failRe = null, failCount = 0;
  const plugin = {
    saveToFile(o) {
      if (failRe && failRe.test(o.filename)) { failCount++; failRe = null; return Promise.reject(new Error('Keystore no disponible (simulado)')); }
      disk.set(o.filename, o.content); written += o.content.length; return Promise.resolve({ ok: true });
    },
    loadFromFile(o) { if (disk.has(o.filename)) { readBytes += disk.get(o.filename).length; return Promise.resolve({ exists: true, content: disk.get(o.filename) }); } return Promise.resolve({ exists: false }); },
    deleteFile(o) { disk.delete(o.filename); return Promise.resolve({}); },
  };
  global.window = { Capacitor: { Plugins: { NexoBLE: plugin } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  global.document = global.document || { addEventListener() {}, getElementById() { return null; }, hidden: false };
  const V = await importSrc('vault/vault_messages.js');
  const SH = await importSrc('vault/vault_shared.js');
  let fresh = 0;
  // «Reiniciar la app»: caché soltada y vault_messages recién cargado (sin su estado en memoria); el «disco» sigue
  const restart = async () => { SH._msgCache.clear(); if (SH._msgLoading && SH._msgLoading.clear) SH._msgLoading.clear(); return import(pathToFileURL(path.join(buildDir, 'src', 'vault/vault_messages.js')).href + '?r=' + (++fresh)); };
  const files = (cid) => Array.from(disk.keys()).filter((k) => k.indexOf(cid) >= 0);
  const NX = 'nxchat2000';
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  const mk = (i, extra) => Object.assign({ msgId: 'm' + i, text: 'mensaje número ' + i + ' del chat largo', timestamp: t0 + i * 1000, _own: i % 2 === 0, status: 'delivered' }, extra || {});
  for (let i = 1; i <= N; i++) await V.vaultAppendMessage(NX, mk(i));
  await sleep(500);
  const before = written;
  await V.vaultAppendMessage(NX, { msgId: 'mx', text: 'uno más', timestamp: t0 + (N + 1) * 1000, _own: true, status: 'sent' });
  await sleep(500);
  r.bytesUnoMas = written - before;
  r.archivos = files(NX).length;
  let V2 = await restart();
  let tA = Date.now();
  const back = await V2.vaultLoadMessages(NX);
  r.ms_abrir_entero = Date.now() - tA;
  r.leidos = back.length;
  const ok = { T1: back.length === N + 1, T2: back.some((m) => m.msgId === 'm1'), T3: r.bytesUnoMas < 64 * 1024 };

  // T4: cambios en mensajes viejos (en bloques)
  let w0 = written;
  await V2.vaultUpdateMessageStatus(NX, 'm4', 'read'); await sleep(450);
  r.bytesEstadoViejo = written - w0;
  await V2.vaultReactMessage(NX, 'm7', 'nxotro0001', '❤️');
  await V2.vaultEditMessage(NX, 'm9', 'editado en el bloque');
  await V2.vaultBlankMessage(NX, 'm11');
  await V2.vaultDeleteMessage(NX, 'm13');
  await V2.vaultSetMessageFields(NX, 'm15', { starred: 1 });
  await sleep(450);
  V2 = await restart();
  const b4 = await V2.vaultLoadMessages(NX), by = (id) => b4.find((m) => m.msgId === id);
  r.t4 = { m4: by('m4') && by('m4').status, m7: by('m7') && by('m7').reactions, m9: by('m9') && by('m9').content, m11: !!(by('m11') && by('m11').deleted), m13: !by('m13'), m15: !!(by('m15') && by('m15').starred), total: b4.length };
  ok.T4 = r.t4.m4 === 'read' && r.t4.m7 && r.t4.m7.nxotro0001 === '❤️' && r.t4.m9 === 'editado en el bloque' && r.t4.m11 && r.t4.m13 && r.t4.m15 && b4.length === N && r.bytesEstadoViejo < 250 * 1024;

  // T5: formato viejo (todo en un archivo, ≤ 2000, con su cola) → se lee entero y se pasa
  const OLD = 'nxviejo0001', pre = 'nexo_vault_msgs_v2_';
  const oldList = []; for (let i = 1; i <= 2000; i++) oldList.push(mk(i));
  disk.set(pre + OLD + '.json', JSON.stringify({ messages: oldList, savedAt: 1 }));
  disk.set(pre + OLD + '.tail.json', JSON.stringify({ messages: oldList.slice(-80), savedAt: 1, tail: true }));
  V2 = await restart();
  const o1 = await V2.vaultLoadMessages(OLD);
  await sleep(450);
  await V2.vaultAppendMessage(OLD, mk(2001)); await sleep(300);
  V2 = await restart();
  const o2 = await V2.vaultLoadMessages(OLD);
  let vivoOld = []; try { vivoOld = JSON.parse(disk.get(pre + OLD + '.json')).messages; } catch (e) {}
  r.t5 = { leidos: o1.length, tras: o2.length, indice: disk.has(pre + OLD + '.idx.json'), cola_vieja: disk.has(pre + OLD + '.tail.json'), vivo: vivoOld.length };
  ok.T5 = o1.length === 2000 && o2.length === 2001 && r.t5.indice && !r.t5.cola_vieja && vivoOld.length < 120 && o2[0].msgId === 'm1';

  // T6: muerte a medias: el mismo mensaje en un bloque y en el vivo
  if (!disk.has(pre + NX + '.idx.json')) { r.t6 = 'sin índice (formato viejo)'; ok.T6 = false; } else {
    const idx = JSON.parse(disk.get(pre + NX + '.idx.json'));
    const blk = JSON.parse(disk.get(idx.blocks[0].f)).messages;
    const liveF = JSON.parse(disk.get(pre + NX + '.json'));
    liveF.messages.push(Object.assign({}, blk[0], { status: 'read' }));
    disk.set(pre + NX + '.json', JSON.stringify(liveF));
    V2 = await restart();
    const b6 = await V2.vaultLoadMessages(NX);
    const ids6 = new Set(b6.map((m) => m.msgId));
    r.t6 = { total: b6.length, distintos: ids6.size };
    ok.T6 = b6.length === ids6.size && b6.length === N;
  }

  // T7: lectura rápida en frío
  V2 = await restart();
  let rb0 = readBytes; tA = Date.now();
  const rec = await V2.vaultLoadRecent(NX, 60);
  r.t7 = { n: rec && rec.length, ultimo: rec && rec[rec.length - 1] && rec[rec.length - 1].msgId, ms: Date.now() - tA, bytes: readBytes - rb0 };
  rb0 = readBytes; await V2.vaultLoadMessages(NX); r.t7.bytes_entero = readBytes - rb0;
  const ordenado = rec && rec.every((m, i) => !i || (rec[i - 1].timestamp || 0) <= (m.timestamp || 0));
  ok.T7 = !!rec && rec.length === 60 && r.t7.ultimo === 'mx' && ordenado && r.t7.bytes < r.t7.bytes_entero / 5;

  // T8: vaciar (unir contactos) borra también los bloques
  await V2.vaultSaveMessages(OLD, []);
  V2 = await restart();
  const o8 = await V2.vaultLoadMessages(OLD);
  r.t8 = { total: o8.length, archivos: files(OLD) };
  ok.T8 = o8.length === 0 && files(OLD).every((f) => /\.(idx\.)?json$/.test(f) && !/\.b\d+\.json$/.test(f));

  // T9: fallo al escribir un bloque (Keystore un instante) → reintento solo
  const F9 = 'nxfallo0001';
  for (let i = 1; i <= 119; i++) await V2.vaultAppendMessage(F9, mk(i));
  await sleep(300);
  failRe = /\.b\d+\.json$/;
  await V2.vaultAppendMessage(F9, mk(120)); // sella el primer bloque → falla → reintenta
  await sleep(1500);
  V2 = await restart();
  const o9 = await V2.vaultLoadMessages(F9);
  r.t9 = { fallos: failCount, total: o9.length };
  ok.T9 = failCount === 1 && o9.length === 120;

  // T10: memoria acotada
  for (let c = 0; c < 4; c++) {
    const big = []; for (let i = 1; i <= 15000; i++) big.push(mk(i, { msgId: 'g' + c + '_' + i }));
    await V2.vaultSaveMessages('nxgrande00' + c, big);
  }
  await sleep(300);
  const tope = 40000;
  r.t10 = { peso_cache: SH._msgCache.weight ? SH._msgCache.weight() : -1 };
  ok.T10 = r.t10.peso_cache >= 0 && r.t10.peso_cache <= tope + 15000;
  V2 = await restart();
  const g0 = await V2.vaultLoadMessages('nxgrande000');
  r.t10.releido = g0.length;
  ok.T10 = ok.T10 && g0.length === 15000;

  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  console.log('CHAT2000 ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CHAT2000 ' + JSON.stringify({ prueba: 'chat2000', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
