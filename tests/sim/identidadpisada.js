// Análisis del 07-12, punto A1 (PÉRDIDA DE DATOS): «identidad E2E pisada». PRUEBA «ROJA ANTES».
// ANTES e2e_crypto.initE2E caía en el MISMO catch con cualquier error al leer la identidad (el plugin rechaza porque la clave del
// Keystore aún no está lista o hay un error de E/S, JSON roto, importKey) y entonces creaba un par NUEVO y lo guardaba ENCIMA, sin
// copia: todos los contactos tienen la pública vieja → todos los chats rotos. Y e2e_ratchet.ratchetInit rehacía TODO el estado del
// protocolo 2 (clave de firma, claves previas, sesiones) si fallaba su lectura o si la identidad había cambiado (que es lo que pasaba).
// AHORA: la identidad solo se crea si el archivo NO existe; si existe y no se puede leer, se prueba su copia (.bak) y, si tampoco,
// el cifrado queda EN PAUSA (no se escribe nada), se avisa (síntoma al diagnóstico) y se reintenta. El protocolo 2 igual: lectura que
// falla = pausa; solo un estado que ya no sirve (JSON roto, de otra identidad) se rehace, y antes se guarda su copia .bak.
//  I1 arranque limpio: se crea la identidad y su copia;
//  I2 la identidad no se puede leer (rechazo del plugin) → el archivo NO se toca y no hay identidad nueva (en pausa) + aviso;
//  I3 … y el estado del protocolo 2 NO se rehace (misma clave de firma, misma identidad);
//  I4 cuando la lectura vuelve, se reintenta solo: la MISMA identidad y el MISMO paquete de claves;
//  I5 el estado del protocolo 2 no se puede leer (rechazo) → no se toca, protocolo 2 en pausa (sin paquete) + aviso;
//  I6 … cuando vuelve, el MISMO paquete (misma clave de firma);
//  I7 la identidad está dañada (JSON cortado) → se usa la copia .bak: MISMA identidad, el archivo dañado no se pisa;
//  I8 contraprueba: el estado del protocolo 2 dañado (JSON roto) sí se rehace, pero antes se guarda su copia .bak intacta.
// Uso: node identidadpisada.js [dir_build]
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { buildDir } = require('./srcmod');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const ID = 'nexo_e2e_identity.json', RAT = 'nexo_ratchet.json';
(async () => {
  const r = { prueba: 'identidadpisada' };
  const disk = {};
  let failRead = null; // nombres cuya lectura RECHAZA (Keystore aún no listo / error de E/S)
  const symptoms = [];
  const plugin = {
    loadFromFile: async ({ filename }) => {
      if (failRead && failRead.test(filename)) throw new Error('cifrado no disponible (simulado)');
      return filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' };
    },
    saveToFile: async ({ filename, content }) => { disk[filename] = content; return { success: true }; },
  };
  globalThis.window = {
    crypto: globalThis.crypto,
    Capacitor: { Plugins: { NexoBLE: plugin } },
    addEventListener() {}, removeEventListener() {},
    dispatchEvent(e) { if (e && e.type === 'nexo:diag:symptom') symptoms.push(e.detail && e.detail.kind); return true; },
  };
  const quiet = console.log; console.log = () => {}; console.warn = () => {};
  // Un «arranque de la app» = copia nueva de los dos módulos (sin su estado en memoria); el «disco» sigue
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-idpisada-'));
  const SRC = path.join(buildDir, 'src', 'vault');
  const MLKEM = pathToFileURL(path.join(buildDir, 'node_modules', '@noble', 'post-quantum', 'ml-kem.js')).href;
  let n = 0;
  async function app() {
    const dir = path.join(tmp, 'a' + (++n)); fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'e2e_crypto.mjs'), fs.readFileSync(path.join(SRC, 'e2e_crypto.js'), 'utf8').replace(/'(\.\.\/[^']+\.js)'/g, (_, f) => "'" + pathToFileURL(path.join(SRC, f)).href + "'"));
    fs.writeFileSync(path.join(dir, 'e2e_ratchet.mjs'), fs.readFileSync(path.join(SRC, 'e2e_ratchet.js'), 'utf8')
      .replace("'./e2e_crypto.js'", "'./e2e_crypto.mjs'").replace("'@noble/post-quantum/ml-kem.js'", "'" + MLKEM + "'"));
    const c = await import(pathToFileURL(path.join(dir, 'e2e_crypto.mjs')).href);
    const m = await import(pathToFileURL(path.join(dir, 'e2e_ratchet.mjs')).href);
    return { c, m };
  }
  const start = async (A) => { await A.c.initE2E().catch(() => null); await A.m.ratchetInit().catch(() => null); };
  const signOf = () => { try { return JSON.parse(disk[RAT]).sign.pub; } catch (e) { return null; } };
  const ok = {};

  // I1: arranque limpio
  const A = await app(); await start(A);
  const pk1 = A.c.e2eMyPublicKey(), id1 = disk[ID], sk1 = signOf();
  r.copia_identidad = Object.keys(disk).filter((f) => /identity/.test(f) && f !== ID);
  ok.I1 = !!pk1 && !!id1 && !!sk1 && JSON.parse(disk[RAT]).ik === pk1;

  // I2/I3: la identidad no se puede leer al arrancar
  failRead = /^nexo_e2e_identity/;
  const ratBefore = disk[RAT];
  const B = await app(); await start(B);
  r.i2 = { pk: B.c.e2eMyPublicKey() === null ? null : (B.c.e2eMyPublicKey() === pk1 ? 'la de siempre' : 'NUEVA'), archivo_igual: disk[ID] === id1, sintomas: symptoms.slice() };
  const pkB = B.c.e2eMyPublicKey();
  ok.I2 = disk[ID] === id1 && (pkB === null ? symptoms.indexOf('e2e_pausa') >= 0 : pkB === pk1);
  r.i3 = { estado_igual: disk[RAT] === ratBefore, firma_igual: signOf() === sk1 };
  ok.I3 = disk[RAT] === ratBefore && signOf() === sk1;

  // I4: la lectura vuelve → reintento solo (temporizador)
  failRead = null;
  let b4 = null;
  for (let i = 0; i < 40 && !(B.c.e2eMyPublicKey()); i++) await sleep(200);
  try { b4 = await B.m.ratchetMyBundle(); } catch (e) { b4 = null; }
  r.i4 = { pk: B.c.e2eMyPublicKey() === pk1 ? 'la de siempre' : String(B.c.e2eMyPublicKey()).slice(0, 12), firma_igual: !!(b4 && b4.sk === sk1) };
  ok.I4 = B.c.e2eMyPublicKey() === pk1 && !!b4 && b4.sk === sk1 && b4.ik === pk1;

  // I5/I6: el estado del protocolo 2 no se puede leer al arrancar (la identidad sí)
  symptoms.length = 0;
  failRead = /^nexo_ratchet\.json$/;
  const rat5 = disk[RAT];
  const C = await app(); await start(C);
  let b5 = null; try { b5 = await C.m.ratchetMyBundle(); } catch (e) { b5 = null; }
  r.i5 = { pk: C.c.e2eMyPublicKey() === pk1, estado_igual: disk[RAT] === rat5, paquete: b5 ? (b5.sk === sk1 ? 'el de siempre' : 'NUEVO') : null, sintomas: symptoms.slice() };
  ok.I5 = C.c.e2eMyPublicKey() === pk1 && disk[RAT] === rat5 && (b5 ? b5.sk === sk1 : symptoms.indexOf('e2e_pausa') >= 0);
  failRead = null;
  await sleep(2600);
  let b6 = null; try { b6 = await C.m.ratchetMyBundle(); } catch (e) { b6 = null; }
  r.i6 = { paquete: b6 ? (b6.sk === sk1 ? 'el de siempre' : 'NUEVO') : null };
  ok.I6 = !!b6 && b6.sk === sk1 && signOf() === sk1;

  // I7: identidad dañada (JSON cortado a la mitad: p. ej. una escritura vieja interrumpida)
  const broken = id1.slice(0, Math.floor(id1.length / 2));
  disk[ID] = broken;
  const D = await app(); await start(D);
  r.i7 = { pk: D.c.e2eMyPublicKey() === null ? null : (D.c.e2eMyPublicKey() === pk1 ? 'la de siempre' : 'NUEVA'), danado_conservado: disk[ID] === broken || disk[ID] === id1 };
  ok.I7 = D.c.e2eMyPublicKey() === pk1 && (disk[ID] === broken || disk[ID] === id1) && signOf() === sk1;

  // I8 (contraprueba): estado del protocolo 2 dañado (no es JSON) → se rehace, con su copia .bak intacta
  disk[ID] = id1;
  disk[RAT] = '{"v":1,"ik":"' + pk1.slice(0, 20);
  const E = await app(); await start(E);
  let b8 = null; try { b8 = await E.m.ratchetMyBundle(); } catch (e) { b8 = null; }
  const bak8 = Object.keys(disk).filter((f) => f !== RAT && /^nexo_ratchet/.test(f) && disk[f] === '{"v":1,"ik":"' + pk1.slice(0, 20));
  r.i8 = { paquete_nuevo: !!b8 && b8.ik === pk1, copia: bak8 };
  ok.I8 = !!b8 && b8.ik === pk1 && bak8.length === 1;

  r.ok = ok;
  r.resultado = Object.values(ok).every(Boolean) ? 'OK' : 'FALLO';
  quiet('IDENTIDADPISADA ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.stdout.write('IDENTIDADPISADA ' + JSON.stringify({ prueba: 'identidadpisada', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
