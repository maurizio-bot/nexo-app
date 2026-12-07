// Pérdida de datos, mismo patrón que A1 (análisis 07-12): «NEXO ID pisado». PRUEBA «ROJA ANTES».
// ANTES ble_helpers._loadNexoIdFromVault daba null con CUALQUIER fallo al leer el archivo del NEXO ID (el plugin rechaza porque la clave
// del Keystore aún no está lista o hay un error de E/S) y _getOrCreateNexoId creaba un NEXO ID NUEVO y lo GUARDABA encima, sin copia:
// la cuenta cambiaba de identidad (los contactos ya no la reconocen, sus chats quedan con el ID viejo).
// AHORA: solo se crea si no existen ni el archivo ni su copia (.bak); si no se puede leer, el NEXO ID queda en pausa (la promesa espera),
// se avisa (síntoma al diagnóstico) y se reintenta solo; nunca se escribe encima. Un archivo dañado se arregla con su copia (o con el ID
// que aún se lee dentro) y lo dañado se guarda aparte (.roto).
//  N1 la lectura falla SOLO al arrancar (Keystore que tarda) → se reintenta: el MISMO NEXO ID y el archivo intacto;
//  N2 la lectura falla un rato → no hay NEXO ID nuevo (en pausa) ni se toca el archivo; al volver, el MISMO; aviso al diagnóstico;
//  N3 con el NEXO ID ya leído, queda su copia .bak;
//  N4 el archivo está dañado (no es JSON) → se usa la copia: el MISMO NEXO ID, el archivo se rehace y lo dañado queda en .roto;
//  N5 el archivo está cortado pero el ID se lee dentro → el MISMO (sin copia);
//  N6 el archivo no existe y su copia sí → el MISMO (y se repone el archivo);
//  N7 Fénix/copia recupera una cuenta (cuenta_datos): su copia .bak queda con el ID recuperado (no con el viejo);
//  N8 contraprueba: primera instalación (sin archivo ni copia) → NEXO ID nuevo, guardado con su copia;
//  N9 archivo dañado y sin copia (no se puede recuperar): NEXO ID nuevo, lo dañado aparte y queda el AVISO para el usuario y el
//     diagnóstico (nexoIdNotice; ble_startup lo muestra). En la contraprueba N8 no hay aviso.
// Uso: node nexoidpisado.js [dir_build]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const F = 'nexo_advertising_id.json', BAK = 'nexo_advertising_id.bak.json';
(async () => {
  const r = { prueba: 'nexoidpisado' };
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
  const lsm = new Map(); global.localStorage = { getItem: (k) => (lsm.has(k) ? lsm.get(k) : null), setItem: (k, v) => lsm.set(k, String(v)), removeItem: (k) => lsm.delete(k) };
  const out = (s) => process.stdout.write(s + '\n');
  let fresh = 0;
  // Cada «arranque» = una copia nueva del módulo (su estado en memoria vacío)
  const start = async () => import(pathToFileURL(path.join(buildDir, 'src', 'ui/ble_helpers.js')).href + '?r=' + (++fresh));
  // La promesa del NEXO ID, sin esperar más de ms
  const within = (p, ms) => Promise.race([p, sleep(ms).then(() => 'PENDIENTE')]);
  const idOf = (txt) => { try { return JSON.parse(txt).nexoId; } catch (e) { return null; } };
  const A = 'NXAB12CD34', B = 'NXZZ98YY76';
  const put = (id) => JSON.stringify({ nexoId: id, createdAt: 1 });
  const ok = {};

  // N1: falla solo al arrancar
  disk.clear(); disk.set(F, put(A));
  failOnce.add(F);
  let H = await start();
  const n1 = await within(H._getOrCreateNexoId(), 4000);
  r.n1 = { id: n1, archivo: idOf(disk.get(F)) };
  ok.N1 = n1 === A && idOf(disk.get(F)) === A;

  // N2: falla un rato (el archivo y su copia)
  disk.clear(); disk.set(F, put(A)); symptoms.length = 0;
  failRe = /^nexo_advertising_id/;
  H = await start();
  const p2 = H._getOrCreateNexoId();
  const n2a = await within(p2, 2500);
  const intacto = disk.get(F) === put(A) && !disk.has(BAK);
  failRe = null;
  const n2b = await within(p2, 6000);
  r.n2 = { mientras: n2a, intacto, despues: n2b, sintomas: symptoms.slice() };
  ok.N2 = n2a === 'PENDIENTE' && intacto && n2b === A && symptoms.some((k) => /nexoid/.test(k || ''));

  // N3: la copia .bak
  await sleep(200);
  r.n3 = { bak: idOf(disk.get(BAK)) };
  ok.N3 = idOf(disk.get(BAK)) === A;

  // N4: el archivo dañado, con copia
  disk.clear(); disk.set(F, '\u0000\u0013basura'); disk.set(BAK, put(A));
  H = await start();
  const n4 = await within(H._getOrCreateNexoId(), 3000);
  await sleep(200);
  const roto4 = Array.from(disk.keys()).filter((k) => disk.get(k) === '\u0000\u0013basura');
  r.n4 = { id: n4, archivo: idOf(disk.get(F)), copia_de_lo_danado: roto4 };
  ok.N4 = n4 === A && idOf(disk.get(F)) === A && roto4.length === 1 && roto4[0] !== F;

  // N5: el archivo cortado (sin copia), el ID se lee dentro
  disk.clear(); disk.set(F, '{"nexoId":"' + A + '","creat');
  H = await start();
  const n5 = await within(H._getOrCreateNexoId(), 3000);
  r.n5 = { id: n5 };
  ok.N5 = n5 === A;

  // N6: sin archivo, con copia
  disk.clear(); disk.set(BAK, put(A));
  H = await start();
  const n6 = await within(H._getOrCreateNexoId(), 3000);
  await sleep(200);
  r.n6 = { id: n6, archivo: idOf(disk.get(F)) };
  ok.N6 = n6 === A && idOf(disk.get(F)) === A;

  // N7: cuenta recuperada (Fénix / copia): la copia .bak queda con el ID recuperado
  disk.clear(); disk.set(F, put(A)); disk.set(BAK, put(A));
  const CD = await import(pathToFileURL(path.join(buildDir, 'src', 'fenix/cuenta_datos.js')).href);
  const save = (f, c) => plugin.saveToFile({ filename: f, content: c });
  await CD.cuentaEscribirLlaves({ nexoId: B.toLowerCase(), identity: '{}' }, save, { sinLlaves: true });
  failOnce.add(F); // y al arrancar, el archivo tarda en leerse
  H = await start();
  const n7 = await within(H._getOrCreateNexoId(), 4000);
  r.n7 = { id: n7, archivo: idOf(disk.get(F)), bak: idOf(disk.get(BAK)) };
  ok.N7 = n7 === B && idOf(disk.get(F)) === B && idOf(disk.get(BAK)) === B;

  // N8: contraprueba, primera instalación
  disk.clear();
  H = await start();
  const n8 = await within(H._getOrCreateNexoId(), 3000);
  await sleep(200);
  r.n8 = { id: n8, archivo: idOf(disk.get(F)), bak: idOf(disk.get(BAK)) };
  ok.N8 = /^NX[0-9A-Z]{8}$/.test(n8 || '') && idOf(disk.get(F)) === n8 && idOf(disk.get(BAK)) === n8;

  const aviso8 = typeof H.nexoIdNotice === 'function' ? H.nexoIdNotice() : 'sin función';

  // N9: dañado y sin copia
  disk.clear(); disk.set(F, 'basura sin id');
  H = await start();
  const n9 = await within(H._getOrCreateNexoId(), 3000);
  await sleep(200);
  const aviso9 = typeof H.nexoIdNotice === 'function' ? H.nexoIdNotice() : null;
  const roto9 = Array.from(disk.keys()).filter((k) => disk.get(k) === 'basura sin id' && k !== F);
  r.n9 = { id: n9, aviso: aviso9, aviso_en_N8: aviso8, copia_de_lo_danado: roto9 };
  ok.N9 = /^NX[0-9A-Z]{8}$/.test(n9 || '') && !!aviso9 && aviso9.nx === n9 && roto9.length === 1 && aviso8 === null;

  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  out('NEXOIDPISADO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('NEXOIDPISADO ' + JSON.stringify({ prueba: 'nexoidpisado', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
