// S7b · P-18 interino (prueba destructiva 3341: «trozos viejos v1 + blob viejo se descifran offline»; diseño S7 APROBADO c25b8ea; la
// corrección completa, rotar identidad al recuperar, es Fénix Entorno = P-19, decisión del dueño).
// Causa raíz: el dueño guarda hasta 8 llaves de épocas anteriores (fenix.js:365/382 `oldKs.slice(0, 8)`, fenix_archivo.js:97 al cargar,
// :109 hasta 16 en KEYS_FILE) y las mete en la cuenta que viaja cifrada a cada guardián (`acc.ks`, fenix.js:424). Quien junte trozos de
// una época vieja abre esa copia y con ella TODAS las llaves anteriores: una época vieja comprometida no caduca nunca. Interino pedido:
// solo la llave de la época ANTERIOR, y con caducidad (después, fuera de todos lados), como la ventana de retención de claves viejas de
// Signal (sender keys / SPK anterior que se borra tras un plazo) y MLS (epoch secrets anteriores se borran: forward secrecy por época).
//  Q1 tras 3 rotaciones (_resplit) el estado guarda como mucho 1 llave anterior (oldKs ≤ 1).
//  Q2 la cuenta que va en la copia (acc.ks) lleva como mucho 1 llave anterior.
//  Q3 el archivo de llaves (KEYS_FILE) guarda como mucho la actual y la anterior.
//  Q4 caducidad: pasado el plazo del diseño (constante FX_OLDK_TTL de fenix_regla.js; el reloj se adelanta eso + 1 min), al guardar el
//     estado la anterior desaparece del estado y del archivo de llaves (queda solo la actual).
//  Q6 (revisora, ajuste 4) re-cifrado A PRUEBA DE CORTE: con 1 sola llave anterior, los segmentos de mensajes de épocas más viejas se
//     re-cifran con la llave vigente (contrato: `fenix._segRecifrar()`, idempotente, lo llama la vuelta tras rotar). Si la app muere a la
//     mitad (el guardado de los segmentos falla), al volver (cargar de los archivos) TODOS los segmentos se abren; y tras otra rotación
//     y el re-cifrado completo, también (la llave vieja no se suelta mientras quede un segmento cifrado con ella; misma regla que I2).
//  Q7 (CAMBIOS de la revisora 13-12 23:58, (3); 14-12) corte ENTRE reescribir el archivo de un medio y guardar los segmentos: al volver,
//     el medio ya abre con la llave vigente, pero los segmentos guardados aún tienen su bh viejo y sus guardianes con ok = true; sin
//     arreglo nadie le reenvía la copia nueva y el guardián se queda con la de la llave vieja (que luego se suelta). Tras el re-cifrado
//     de la vuelta: bh = el del archivo vigente y los guardianes con ok = false (reciben la nueva).
//  Q5 al cargar con un archivo de llaves viejo de 8 (de antes del arreglo), el estado no recupera más de 1 anterior.
// Uso: node fenixp18.js <dir_build>
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixp18' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  let clock = Date.now(); const realNow = Date.now; Date.now = () => clock;
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  if (!global.crypto) global.crypto = nodeCrypto.webcrypto;
  const files = new Map();
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    deleteFile: async ({ filename }) => { files.delete(filename); return {}; },
  } } };
  const F = await importSrc('fenix/fenix.js');
  const A = await importSrc('fenix/fenix_archivo.js');
  const G1 = 'nxg1111111', G2 = 'nxg2222222';
  const contacto = (nx) => ({ nexoId: nx, publicKey: 'pk', proto: 2, fx: 1 });
  const ble = { localNexoId: 'nxdddddddd', localDeviceName: 'Dueño', _foreground: false, getBLEContacts: () => [contacto(G1), contacto(G2)], ackSystem: { sendFile: async () => {} } };
  const f = F.createFenix(ble); f.roto = {}; f._ros = async () => null;
  let accs = [];
  f._account = async () => ({ identity: { pub: 'x' }, contacts: [], salt: String(clock) + Math.random() });
  const origMB = f._maybeBackup.bind(f);
  f._maybeBackup = async function () { const s = this.state; const kk = s.oldKs ? s.oldKs.slice() : []; accs.push(kk); return origMB(); };
  await f._start(2);
  const el = [contacto(G1), contacto(G2)];
  const ks0 = [];
  for (let i = 0; i < 3; i++) { ks0.push(f.state.k); f.state.ep = i + 1; await f._resplit(el, 'prueba P-18 ' + i); await f._saveState(); clock += 3600 * 1000; }
  const s = f.state;
  ok('Q1_estado_una_anterior', (s.oldKs || []).length <= 1, 'oldKs=' + (s.oldKs || []).length);
  ok('Q1_la_anterior_es_la_ultima', (s.oldKs || []).length === 0 || s.oldKs[0] === ks0[2], 'no es la de la época anterior');
  const accKs = accs.length ? accs[accs.length - 1] : [];
  ok('Q2_copia_una_anterior', accKs.length <= 1, 'acc.ks=' + accKs.length);
  const kf = () => { try { return JSON.parse(files.get(A.KEYS_FILE) || '{}').ks || []; } catch (e) { return []; } };
  ok('Q3_archivo_llaves_actual_y_anterior', kf().length <= 2, 'KEYS_FILE ks=' + kf().length);
  // Q4: caducidad (con la constante del diseño)
  const R = await importSrc('fenix/fenix_regla.js');
  ok('Q4_constante_del_diseno', Number(R.FX_OLDK_TTL) > 0, 'falta FX_OLDK_TTL en fenix_regla.js');
  clock += (Number(R.FX_OLDK_TTL) > 0 ? Number(R.FX_OLDK_TTL) : 400 * 24 * 3600 * 1000) + 60000;
  await f._saveState();
  ok('Q4_caduca_estado', (f.state.oldKs || []).length === 0, 'oldKs tras el plazo=' + (f.state.oldKs || []).length);
  ok('Q4_caduca_archivo', kf().length === 1 && kf()[0] === f.state.k, 'KEYS_FILE ks tras el plazo=' + kf().length);
  // Q5: un archivo de llaves viejo con 8 → al cargar, como mucho 1 anterior
  const g = F.createFenix(ble); g.roto = {};
  const ocho = Array.from({ length: 8 }, () => nodeCrypto.randomBytes(32).toString('hex'));
  const k = nodeCrypto.randomBytes(32).toString('hex');
  g._fxCargar({ keys: { st: 'ok', v: { v: 1, ks: [k].concat(ocho) } }, state: { st: 'ok', v: { v: 1, r: 2, k, kb: k, n: 2, t: 2, shares: [], ep: 5, nodes: {}, oldKs: ocho.slice(0, 3) } } }, g._fxFiles);
  ok('Q5_cargar_no_recupera_mas', (g.state.oldKs || []).length <= 1, 'oldKs al cargar=' + (g.state.oldKs || []).length);

  // Q6: re-cifrado a prueba de corte
  files.clear();
  const ME = 'nxdddddddd', subtle = nodeCrypto.webcrypto.subtle;
  const sellar = async (kHex, id, obj) => { const key = await subtle.importKey('raw', Buffer.from(kHex, 'hex'), 'AES-GCM', false, ['encrypt']); const iv = nodeCrypto.randomBytes(12);
    const ct = Buffer.from(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('NEXO-FENIX|v1|' + ME + '|seg:' + id) }, key, Buffer.from(JSON.stringify(obj)))); return Buffer.concat([iv, ct]).toString('base64'); };
  const h = F.createFenix(ble); h.roto = {}; h._ros = async () => null;
  h._account = async () => ({ identity: { pub: 'x' }, contacts: [], salt: String(clock) + Math.random() });
  await h._start(2);
  const k0 = h.state.k;
  h.msgs = { v: 1, lastTs: clock, recent: [], segs: [], lastSegAt: clock };
  for (let i = 0; i < 3; i++) { const id = 's' + i; h.msgs.segs.push({ id, ts: clock, n: 1, blob: await sellar(k0, id, [{ msgId: 'm' + i, content: 'hola ' + i }]), bh: 'x', holders: {} }); }
  await h._saveMsgs(); await h._saveState();
  const recarga = async () => { const g2 = F.createFenix(ble); g2.roto = {}; const fl = g2._fxFiles;
    g2._fxCargar({ state: await A.fxLeerJson(fl.state), msgs: await A.fxLeerJson(fl.msgs), keys: await A.fxLeerJson(A.KEYS_FILE) }, fl);
    let abren = 0; try { const keys = await g2._segKeys(); for (const sg of (g2.msgs && g2.msgs.segs) || []) { try { await g2._segOpen(keys, sg.blob, sg.id); abren++; } catch (e) { /* no abre */ } } } catch (e) { /* sin estado */ }
    return { g2, abren, total: ((g2.msgs && g2.msgs.segs) || []).length }; };
  const tieneRecifrar = typeof h._segRecifrar === 'function';
  // rotación 1 y la app muere a la mitad del re-cifrado (el guardado de los segmentos falla)
  ble.getBLEContacts = () => [contacto(G1), contacto(G2)];
  h.state.ep = 1; await h._resplit(el, 'Q6 rotación 1'); await h._saveState();
  const saveOrig = global.Capacitor.Plugins.NexoBLE.saveToFile; let muerta = false;
  global.Capacitor.Plugins.NexoBLE.saveToFile = async (a) => { if (String(a.filename) === h._fxFiles.msgs || String(a.filename).indexOf(String(h._fxFiles.msgs).replace(/\.json$/, '')) === 0) { muerta = true; throw new Error('la app murió'); } return saveOrig(a); };
  if (tieneRecifrar) { try { await h._segRecifrar(); } catch (e) { /* murió */ } }
  global.Capacitor.Plugins.NexoBLE.saveToFile = saveOrig;
  let rc = await recarga();
  ok('Q6_corte_todos_abren', tieneRecifrar && muerta && rc.total === 3 && rc.abren === 3, JSON.stringify({ metodo: tieneRecifrar, muerta, abren: rc.abren, total: rc.total }));
  // al volver: otra rotación y el re-cifrado completo → todos abren y como mucho 1 anterior
  const g2 = rc.g2; g2._ros = async () => null; g2._account = h._account;
  if (g2.state) { g2.state.ep = 2; await g2._resplit(el, 'Q6 rotación 2'); await g2._saveState(); if (typeof g2._segRecifrar === 'function') await g2._segRecifrar(); await g2._saveState(); }
  rc = await recarga();
  ok('Q6_tras_otra_rotacion_todos_abren', tieneRecifrar && rc.total === 3 && rc.abren === 3 && ((rc.g2.state && rc.g2.state.oldKs) || []).length <= 1, JSON.stringify({ abren: rc.abren, total: rc.total, oldKs: ((rc.g2.state && rc.g2.state.oldKs) || []).length }));

  // Q7: corte entre el archivo del medio y el guardado de los segmentos
  files.clear();
  const U = await importSrc('fenix/fenix_util.js');
  const m = F.createFenix(ble); m.roto = {}; m._ros = async () => null;
  m._account = async () => ({ identity: { pub: 'x' }, contacts: [], salt: String(clock) + Math.random() });
  await m._start(2);
  const km = m.state.k, idm = 'dq7medio01', ref = U._medFile(idm);
  const blobM = await sellar(km, idm, { v: 1, kind: 'med', msgId: 'mq7', payload: 'aGVsbG8=' });
  files.set(ref, blobM);
  m.msgs = { v: 1, lastTs: clock, recent: [], segs: [{ id: idm, ts: clock, n: 1, med: 1, ref, size: blobM.length, bh: await U._sha(blobM), holders: { [G1]: { ok: true } } }], lastSegAt: clock };
  await m._saveMsgs(); await m._saveState();
  m.state.ep = 3; await m._resplit(el, 'Q7 rotación'); await m._saveState();
  global.Capacitor.Plugins.NexoBLE.saveToFile = async (a) => { if (String(a.filename).indexOf(String(m._fxFiles.msgs).replace(/\.json$/, '')) === 0) throw new Error('la app murió'); return saveOrig(a); };
  try { await m._segRecifrar(); } catch (e) { /* murió */ }
  global.Capacitor.Plugins.NexoBLE.saveToFile = saveOrig;
  const medioReescrito = files.get(ref) !== blobM;
  const rm = await recarga(); const m2 = rm.g2; m2._ros = async () => null; m2._account = m._account; m2.roto = {};
  if (m2.state) await m2._segRecifrar();
  const gm = ((m2.msgs && m2.msgs.segs) || []).find((x) => x.id === idm) || {};
  const bhArchivo = files.has(ref) ? await U._sha(files.get(ref)) : null;
  ok('Q7_corte_medio_guardian_recibe_la_nueva', medioReescrito && !!bhArchivo && gm.bh === bhArchivo && gm.holders && gm.holders[G1] && gm.holders[G1].ok === false,
    JSON.stringify({ medioReescrito, bhAlDia: gm.bh === bhArchivo, ok: gm.holders && gm.holders[G1] && gm.holders[G1].ok }));

  Date.now = realNow;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXP18 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXP18 ' + JSON.stringify({ prueba: 'fenixp18', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
