// PLAN_CAPACIDAD_27-11 §1 (aprobado 27-11; se hace el domingo 06-12): «mensajes sin tope de 2000». PRUEBA «ROJA ANTES» (04-12).
// Hoy vault_messages guarda cada chat ENTERO en un archivo y lo recorta a los últimos 2000 (`slice(-2000)` en _persistMessages y
// _saveMessagesNow): al pasar de 2000, los más viejos se BORRAN sin avisar. Esta prueba escribe N mensajes con la API real del vault
// (almacén nativo simulado en memoria), suelta la caché y vuelve a leer del «disco».
//  T1  los N mensajes siguen ahí (hoy: FALLA con 2000 de N);
//  T2  el más viejo (#1) sigue ahí;
//  T3  ningún archivo se reescribe entero en cada mensaje nuevo: bytes escritos al añadir 1 mensaje a un chat de N < 64 KB
//      (hoy: se reescribe el archivo completo, cientos de KB) — es la otra mitad del arreglo (archivo vivo chico + histórico en bloques).
// Uso: node chat2000.js [dir_build] [--n=2100]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const nArg = process.argv.find((a) => a.startsWith('--n='));
  const N = nArg ? Number(nArg.split('=')[1]) : 2100;
  const r = { prueba: 'chat2000', n: N };
  const disk = new Map(); let written = 0;
  const plugin = {
    saveToFile(o) { disk.set(o.filename, o.content); written += o.content.length; return Promise.resolve({ ok: true }); },
    loadFromFile(o) { return Promise.resolve(disk.has(o.filename) ? { exists: true, content: disk.get(o.filename) } : { exists: false }); },
    deleteFile(o) { disk.delete(o.filename); return Promise.resolve({}); },
  };
  global.window = { Capacitor: { Plugins: { NexoBLE: plugin } }, addEventListener() {}, removeEventListener() {} };
  global.document = global.document || { addEventListener() {}, getElementById() { return null; }, hidden: false };
  const V = await importSrc('vault/vault_messages.js');
  const SH = await importSrc('vault/vault_shared.js');
  const NX = 'NXCHAT2000';
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  for (let i = 1; i <= N; i++) {
    await V.vaultAppendMessage(NX, { msgId: 'm' + i, text: 'mensaje número ' + i + ' del chat largo', timestamp: t0 + i * 1000, _own: i % 2 === 0, status: 'delivered' });
  }
  await new Promise((res) => setTimeout(res, 500));
  const before = written;
  await V.vaultAppendMessage(NX, { msgId: 'mx', text: 'uno más', timestamp: t0 + (N + 1) * 1000, _own: true, status: 'sent' });
  await new Promise((res) => setTimeout(res, 500));
  r.bytesUnoMas = written - before;
  SH._msgCache.clear(); if (SH._msgLoading && SH._msgLoading.clear) SH._msgLoading.clear();
  const back = await V.vaultLoadMessages(NX);
  r.leidos = back.length;
  const ok = { T1: back.length === N + 1, T2: back.some((m) => m.msgId === 'm1'), T3: r.bytesUnoMas < 64 * 1024 };
  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  console.log('CHAT2000 ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CHAT2000 ' + JSON.stringify({ prueba: 'chat2000', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
