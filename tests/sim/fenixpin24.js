// S7b · P-24 (seguridad 3341; diseño S7 APROBADO c25b8ea, cond. 3 de la revisora DECIDIDA en el relevo: «contador roto = bloqueado + llave
// OPRF de uso limitado `setMaxUsageCount` contada en KeyMint y rotada tras éxito; sin hardware, residual en INVESTIGACION»).
// Causa raíz: el contador de intentos del PIN del guardián (src/fenix/fenix_oprf.js `_opCont`) vive en un archivo de la app. (1) Si el
// archivo está dañado y sin copia, `_opCont` «empieza de cero» (fenix_oprf.js:104): el atacante que lo rompa recupera los 10 intentos.
// (2) Quien escribe los archivos del guardián (root, copia de seguridad repuesta) puede REPONER el contador viejo (n = 0) y seguir
// probando PINs: firmarlo no sirve contra la vuelta atrás. Lo único que el que escribe archivos no puede reponer es el contador del chip:
// KeyMint (Android 12+) cuenta los usos de una llave con `setMaxUsageCount` y la inutiliza al agotarlos (como el contador de intentos
// del Secure Element que usa Signal SVR/«PIN» con SGX, o el límite de intentos de Titan M / StrongBox Weaver).
//  R  roto: el contador dañado y sin copia → el guardián contesta 'bloq' y el Keystore NO evalúa (antes: empezaba de cero).
//  V  vuelta atrás: 10 intentos fallidos → bloqueado; se repone el archivo viejo (principal y copia, n = 0) → el teléfono nuevo no logra
//     más evaluaciones del Keystore que las que permite la llave (≤ FX_OPRF_MAX en total, contando las de antes de reponer).
//  L  la llave se pide con usos limitados: fxOprfLlave({ alias, usos }) con usos = FX_OPRF_MAX + 1 EXACTO. Causa del +1 (revisora,
//     ajuste 2): el alta del dueño ('fe' con en:1) es UNA evaluación con la MISMA llave (de ahí sale la x que el dueño guarda; no puede
//     ser otra llave); así al teléfono nuevo le quedan exactamente FX_OPRF_MAX (V lo mide: 10 y ni una más). La prueba de StrongBox del
//     Kotlin (evaluarPrueba) NO puede gastar un uso: se hace con un alias temporal y se borra antes de crear la llave limitada. El Kotlin
//     (FenixOprf.kt) la crea con setMaxUsageCount(usos) y contesta lim:true.
//  M  Android < 12 (ajuste 3): setMaxUsageCount es API 31, la MISMA que PURPOSE_AGREE_KEY: debajo de 31 no hay OPRF (opNivel 1, se sigue
//     con Argon2id solo, como hoy) y el guardián contesta 'no' sin evaluar. Si una llave sale SIN límite (lim distinto de true: KeyMint que
//     no lo aplica), se ve en el ALTA: el guardián no acepta el alta OPRF ('fr' con err 'no', sin x) y borra la llave; el dueño se queda
//     con ese guardián en opNivel 1. Al evaluar, el 'no' queda como segunda red. Con 'no' del OPRF el dueño sigue recuperando por la otra
//     vía (PIN con Argon2id + Google, o los guardianes): regla del dueño «siempre las dos vías».
//  E  rotada tras éxito: una prueba de éxito válida ('fk') renueva la llave (la vieja se borra o se crea otra con usos completos):
//     el dueño de verdad no se queda con una llave casi gastada; una prueba falsa no rota nada.
// CAMBIOS de la revisora (APROBACIONES 13-12 23:58, S7 código de A), 14-12:
//  S1 (1) pingeo con una llave de antes de P-24 (entrada sin lim:true): el guardián contesta oq = '' y BORRA esa llave (y su kid), así el
//     dueño, que está presente, la da de alta otra vez con límite; antes devolvía su kid y la vía PIN + guardián solo fallaba al recuperar.
//  S2 (2) la evaluación falla POR LA LLAVE (gastada en el chip, borrada por KeyMint): se borra llave + kid y el pingeo pide alta nueva;
//     un fallo pasajero del Keystore (no de la llave) NO la borra.
//  S3 (2) reset EN PERSONA con usos ya gastados (n > 0): los usos del chip no vuelven con el reset del archivo, así que la llave ROTA en
//     ese pingeo (oq = '') y el dueño la da de alta con usos completos; sin usos gastados la llave se queda.
//  S6 (revisora, 14-12) el fallo de llave llega TIPADO del Kotlin (call.reject(msg, "LLAVE")): el JS lo reconoce por el código, no por el
//     texto (el de una KeyPermanentlyInvalidatedException puede venir vacío); FenixOprf.kt rechaza con ese código y crea la llave en el TEE
//     si StrongBox la rechaza (FenixOprfNivel.crearConRespaldo; su prueba JVM es tests/kotlin FenixOprfNivelTest).
//  S5 (duda de la revisora) 'fe' del teléfono nuevo solo desde el MISMO enlace por el que llegó la petición (deviceId === req.deviceId).
// Réplica del Keystore con setMaxUsageCount: el mock de abajo descuenta en cada evaluación y rechaza al llegar a 0 (como KeyMint:
// «KeyPermanentlyInvalidatedException» / la llave se borra).
// Uso: node fenixpin24.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'fenixpin24' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  let clock = Date.now(); const realNow = Date.now; Date.now = () => clock;
  global.window = global;
  if (!global.crypto) global.crypto = nodeCrypto.webcrypto;
  // --- archivos de la app (lo que un atacante con root o una copia repuesta puede reescribir) ---
  const files = new Map();
  // --- Keystore con usos contados por el chip (fuera del alcance de los archivos) ---
  const ks = new Map(); // alias → { priv, usos (null = sin límite) }
  const llamadasLlave = [];
  let sinLimite = false; // M: un KeyMint que no aplica el límite
  let discoMal = false;
  let evaluadas = 0;
  let fallaCodigo = false; // S6: fallo de llave con código "LLAVE" y un texto que no dice nada
  let fallaOtroCodigo = false; // S7a: el Kotlin dio un código que NO es de la llave aunque el texto diga «not found»
  let fallaPasajera = false; // S2: un error del Keystore que no es de la llave (p. ej. «System error»)
  if (!global.CustomEvent) global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  if (!global.dispatchEvent) global.dispatchEvent = () => true;
  if (!global.addEventListener) global.addEventListener = () => {};
  const ecdh = (priv) => { const e = nodeCrypto.createECDH('prime256v1'); e.setPrivateKey(Buffer.from(priv, 'hex')); return e; };
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { if (discoMal) throw new Error('ENOSPC'); files.set(filename, content); return {}; },
    deleteFile: async ({ filename }) => { files.delete(filename); return {}; },
    fxOprfInfo: async () => ({ disponible: true, sb: false }),
    fxOprfLlave: async (a) => {
      if (a.soloLeer === true) return ks.has(a.alias) ? { existe: true, quedan: ks.get(a.alias).usos === null ? -1 : ks.get(a.alias).usos } : { existe: false }; // Kotlin 14-12
      llamadasLlave.push(JSON.parse(JSON.stringify(a)));
      if (!ks.has(a.alias)) { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); ks.set(a.alias, { priv: e.getPrivateKey('hex').padStart(64, '0'), usos: Number.isFinite(Number(a.usos)) && a.usos != null ? Number(a.usos) : null }); }
      return { pub: ecdh(ks.get(a.alias).priv).getPublicKey('hex', 'uncompressed'), sb: false, lim: !sinLimite && ks.get(a.alias).usos !== null };
    },
    fxOprfEvaluar: async (a) => {
      const k = ks.get(a.alias);
      if (fallaCodigo) { fallaCodigo = false; const e = new Error('no evaluó: KeyStoreException: null'); e.code = 'LLAVE'; throw e; }
      if (fallaPasajera) { fallaPasajera = false; throw new Error('no evaluó: System error'); }
      if (fallaOtroCodigo) { fallaOtroCodigo = false; const e = new Error('no evaluó: UnrecoverableKeyException: key not found'); e.code = 'OTRO'; throw e; } // el código real del Kotlin (FenixOprfNivel.COD_OTRO)
      if (!k) throw new Error('sin llave');
      if (k.usos !== null) { if (k.usos <= 0) { ks.delete(a.alias); throw new Error('KeyPermanentlyInvalidated: usos agotados'); } k.usos--; }
      evaluadas++;
      return { x: ecdh(k.priv).computeSecret(Buffer.from(String(a.punto), 'hex')).toString('hex') };
    },
    fxOprfBorrar: async (a) => { ks.delete(a.alias); return { ok: true }; },
  } } };
  const M = await importSrc('fenix/fenix_oprf.js');
  const { fenixOprfMixin, FX_OPRF_MAX, fxOprfPrueba } = M;
  const OWNER = 'nxaaaaaaaa', ALIAS = 'nexo_fx_oprf_' + OWNER, FILE = 'nexo_fenix_oprf.json', COPIA = 'nexo_fenix_oprf_copia.json';
  const B = () => { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); return e.getPublicKey('hex', 'uncompressed'); };
  const mkGuard = () => {
    const ctl = [];
    const g = Object.assign({}, fenixOprfMixin, {
      opNivel: 2, opPeers: new Map(), requests: new Map(),
      store: { owners: { [OWNER]: { op: true, vk: nodeCrypto.randomBytes(32).toString('hex') } } },
      _ctl(dev, o) { ctl.push(JSON.parse(JSON.stringify(o))); },
      _ctlOk: async () => true,
      _saveStore: async () => {},
    });
    g.requests.set('rq1', { answered: true, o: OWNER, net: false, direct: true, deviceId: 'AA:BB:CC:DD:EE:01' });
    return { g, ctl };
  };
  const intento = async (G) => { const n0 = G.ctl.length; await G.g._onOprfEval({ type: 'fe', rid: 'rq1', o: OWNER, B: B() }, 'nxnnnnnnnn', 'AA:BB:CC:DD:EE:01', {}); return G.ctl.slice(n0).pop() || {}; };
  // el dueño da de alta su llave (firmado): crea la llave en el Keystore
  const altaDueno = async (G) => { const b = B(); await G.g._onOprfEval({ type: 'fe', en: 1, o: OWNER, n: 'az.' + M.fxOprfHuella(b), B: b }, OWNER, 'AA:BB:CC:DD:EE:02', {}); };

  // L: la llave se pide con usos limitados
  let G = mkGuard();
  await altaDueno(G);
  const ll = llamadasLlave[0] || {};
  ok('L_llave_con_usos', Number.isFinite(Number(ll.usos)) && ll.usos != null && ll.usos === FX_OPRF_MAX + 1, JSON.stringify(ll));
  const kt = fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/FenixOprf.kt'), 'utf8');
  ok('L_kotlin_setMaxUsageCount', /setMaxUsageCount\s*\(/.test(kt) && /getInt\(\s*"usos"/.test(kt) && /"lim"/.test(kt), 'FenixOprf.kt sin setMaxUsageCount(usos) ni lim');

  // V: 10 fallos → bloqueado; reponer el archivo viejo (principal y copia) → no más evaluaciones que las de la llave
  const viejoMain = files.get(FILE), viejoCopia = files.get(COPIA);
  evaluadas = 0;
  for (let i = 0; i < FX_OPRF_MAX; i++) { await intento(G); clock += 40 * 24 * 3600 * 1000; }
  const bloq = await intento(G);
  ok('V_bloqueado_a_los_10', bloq.err === 'bloq' && evaluadas === FX_OPRF_MAX, JSON.stringify({ err: bloq.err, evaluadas }));
  // el atacante repone lo de antes (como restaurar una copia de seguridad o escribir con root) y reinicia la app
  if (viejoMain != null) files.set(FILE, viejoMain); else files.delete(FILE);
  if (viejoCopia != null) files.set(COPIA, viejoCopia); else files.delete(COPIA);
  G = Object.assign(mkGuard(), {}); G.g._opc = null;
  for (let i = 0; i < FX_OPRF_MAX; i++) { await intento(G); clock += 40 * 24 * 3600 * 1000; }
  ok('V_reponer_no_da_mas_intentos', evaluadas <= FX_OPRF_MAX, 'evaluadas en total=' + evaluadas + ' (tope ' + FX_OPRF_MAX + ')');

  // R: contador dañado y sin copia → bloqueado, sin evaluar
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G);
  files.set(FILE, '{roto'); files.delete(COPIA);
  G = mkGuard(); evaluadas = 0;
  const rr = await intento(G);
  ok('R_roto_es_bloqueado', rr.err === 'bloq' && evaluadas === 0, JSON.stringify({ err: rr.err, evaluadas }));

  // G: el intento no se pudo guardar en el disco (lleno): no se evalúa (al reiniciar la app ese intento no contaría); con disco, sí
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G); evaluadas = 0; discoMal = true;
  const g1 = await intento(G), evG = evaluadas; discoMal = false; clock += 40 * 24 * 3600 * 1000;
  const g2 = await intento(G);
  ok('G_sin_guardar_no_evalua', g1.err === 'no' && !g1.x && evG === 0 && !!g2.x, JSON.stringify({ err: g1.err, evG, luego: !!g2.x }));

  // E: rotada tras éxito (y una prueba falsa no rota)
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G);
  for (let i = 0; i < 3; i++) { await intento(G); clock += 40 * 24 * 3600 * 1000; }
  const fr = await intento(G);
  const usosAntes = ks.has(ALIAS) ? ks.get(ALIAS).usos : null;
  await G.g._onOprfProof({ type: 'fk', rid: 'rq1', o: OWNER, pr: 'ff'.repeat(32) });
  const trasFalsa = ks.has(ALIAS) ? ks.get(ALIAS).usos : null;
  G.g.requests.get('rq1').ch = fr.ch;
  await G.g._onOprfProof({ type: 'fk', rid: 'rq1', o: OWNER, pr: fr.ch ? fxOprfPrueba(G.g.store.owners[OWNER].vk, fr.ch) : '' });
  const trasBuena = ks.has(ALIAS) ? ks.get(ALIAS).usos : 'borrada';
  ok('E_falsa_no_rota', usosAntes !== null && trasFalsa === usosAntes, JSON.stringify({ usosAntes, trasFalsa }));
  ok('E_rotada_tras_exito', trasBuena === 'borrada' || (Number.isFinite(trasBuena) && trasBuena >= FX_OPRF_MAX), JSON.stringify({ usosAntes, trasBuena }));

  // M: Android < 12 (sin OPRF) y llave sin límite → 'no' sin evaluar
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); G.g.opNivel = 1; evaluadas = 0;
  const m1 = await intento(G);
  ok('M_android_menor_12_no', m1.err === 'no' && evaluadas === 0, JSON.stringify({ err: m1.err, evaluadas }));
  ks.clear(); files.clear(); llamadasLlave.length = 0; sinLimite = true;
  G = mkGuard(); const nA = G.ctl.length; await altaDueno(G);
  const resAlta = G.ctl.slice(nA).pop() || {};
  ok('M_alta_sin_limite_rechazada', resAlta.err === 'no' && !resAlta.x && !ks.has(ALIAS), JSON.stringify({ err: resAlta.err, x: !!resAlta.x, quedaLlave: ks.has(ALIAS) }));
  // segunda red: si aun así hay una llave sin límite con ese alias, al evaluar → 'no'
  if (!ks.has(ALIAS)) { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); ks.set(ALIAS, { priv: e.getPrivateKey('hex').padStart(64, '0'), usos: null }); }
  evaluadas = 0;
  const m2 = await intento(G);
  ok('M_llave_sin_limite_no', m2.err === 'no' && evaluadas === 0 && !ks.has(ALIAS), JSON.stringify({ err: m2.err, evaluadas, quedaLlave: ks.has(ALIAS) }));
  sinLimite = false;

  // ---- CAMBIOS 13-12 23:58 (S1, S2, S3, S5) ----
  const F = await importSrc('fenix/fenix.js');
  const onPing = Object.getPrototypeOf(F.createFenix({ localNexoId: 'nxgggggggg', localDeviceName: 'G', _foreground: false, getBLEContacts: () => [], ackSystem: { sendFile: async () => {} } }))._onPing;
  const DIRECTO = 'AA:BB:CC:DD:EE:02', LEJOS = 'lan:nxaaaaaaaa';
  const ping = async (G, dev) => { const n0 = G.ctl.length; await onPing.call(G.g, { type: 'fp', n: 'p' + clock }, OWNER, dev); return G.ctl.slice(n0).pop() || {}; };
  const ent = (G) => (G.g._opc && G.g._opc[OWNER]) || {};
  // S1: alta de antes de P-24 (llave sin límite en el chip, entrada sin lim)
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard();
  { const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys(); ks.set(ALIAS, { priv: e.getPrivateKey('hex').padStart(64, '0'), usos: null }); }
  { const c = await G.g._opCont(); c[OWNER] = { n: 0, until: 0, kid: '0123456789abcdef' }; await G.g._opGuardar(); }
  const p1 = await ping(G, LEJOS);
  ok('S1_ping_sin_lim_oq_vacio', p1.oq === '', JSON.stringify({ oq: p1.oq }));
  ok('S1_ping_sin_lim_borra_llave', !ks.has(ALIAS) && !ent(G).kid, JSON.stringify({ quedaLlave: ks.has(ALIAS), kid: ent(G).kid }));
  await altaDueno(G);
  const p1b = await ping(G, LEJOS);
  ok('S1_alta_nueva_con_limite', ent(G).lim === true && !!ent(G).kid && p1b.oq === ent(G).kid && ks.has(ALIAS) && ks.get(ALIAS).usos === FX_OPRF_MAX, JSON.stringify({ lim: ent(G).lim, oq: p1b.oq, usos: ks.has(ALIAS) ? ks.get(ALIAS).usos : null }));
  // S2: la llave ya no está en el chip (agotada: KeyMint la borra) → borrar kid; el pingeo pide otra alta
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G);
  ks.delete(ALIAS);
  const s2 = await intento(G);
  const p2 = await ping(G, LEJOS);
  ok('S2_llave_gastada_borra_kid', s2.err === 'no' && p2.oq === '' && !ent(G).kid, JSON.stringify({ err: s2.err, oq: p2.oq, kid: ent(G).kid }));
  // S2: fallo pasajero del Keystore (no de la llave) → la llave y su kid se quedan
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G);
  const kid2 = ent(G).kid; fallaPasajera = true;
  const s2b = await intento(G);
  const p2b = await ping(G, LEJOS);
  ok('S2_fallo_pasajero_conserva', s2b.err === 'no' && !!kid2 && p2b.oq === kid2 && ks.has(ALIAS), JSON.stringify({ err: s2b.err, oq: p2b.oq, kid2, quedaLlave: ks.has(ALIAS) }));
  // S3: reset en persona con usos gastados → rota; sin usos gastados → se queda
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G);
  const kid3 = ent(G).kid;
  const p3a = await ping(G, DIRECTO);
  ok('S3_en_persona_sin_gastar_conserva', !!kid3 && p3a.oq === kid3 && ks.has(ALIAS), JSON.stringify({ oq: p3a.oq, kid3 }));
  for (let i = 0; i < 3; i++) { await intento(G); clock += 40 * 24 * 3600 * 1000; }
  const p3 = await ping(G, DIRECTO);
  ok('S3_en_persona_con_usos_gastados_rota', p3.oq === '' && !ks.has(ALIAS) && !ent(G).kid && (Number(ent(G).n) || 0) === 0, JSON.stringify({ oq: p3.oq, quedaLlave: ks.has(ALIAS), kid: ent(G).kid, n: ent(G).n }));
  await altaDueno(G);
  ok('S3_alta_nueva_usos_completos', ks.has(ALIAS) && ks.get(ALIAS).usos === FX_OPRF_MAX && ent(G).lim === true && !!ent(G).kid && ent(G).kid !== kid3, JSON.stringify({ usos: ks.has(ALIAS) ? ks.get(ALIAS).usos : null, lim: ent(G).lim }));
  // S6: fallo de llave por código
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G); fallaCodigo = true;
  const s6 = await intento(G);
  const p6 = await ping(G, LEJOS);
  ok('S6_fallo_llave_por_codigo', s6.err === 'no' && p6.oq === '' && !ent(G).kid, JSON.stringify({ err: s6.err, oq: p6.oq, kid: ent(G).kid }));
  ok('S6_kotlin_codigo_y_tee', /reject\([^\n]*COD_LLAVE else FenixOprfNivel\.COD_OTRO\)/.test(kt) && /crearConRespaldo\(/.test(kt), 'FenixOprf.kt sin reject(…, COD_LLAVE / COD_OTRO) o sin crearConRespaldo'); // CAMBIOS 5a9fd38: siempre con código
  // CAMBIOS de la revisora 14-12 02:07 (menores): S7a con código del Kotlin manda SOLO el código (no el texto)
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G); fallaOtroCodigo = true;
  { const kidA = ent(G).kid; await intento(G); const pa = await ping(G, LEJOS);
    ok('S7a_codigo_manda_sobre_texto', !!kidA && pa.oq === kidA && ks.has(ALIAS), JSON.stringify({ oq: pa.oq, kidA, quedaLlave: ks.has(ALIAS) })); }
  // S7b contador ilegible → oq undefined (no '': el dueño no baja a solo Argon2id por un fallo de lectura)
  G = mkGuard(); G.g._opCont = async () => null;
  { const pb = await ping(G, LEJOS); ok('S7b_contador_ilegible_oq_indefinido', pb.oq === undefined, JSON.stringify({ oq: pb.oq })); }
  // S7c rotar en persona según los usos del CHIP: (1) archivo con n > 0 pero chip intacto → se queda; (2) archivo n = 0 pero chip gastado → rota
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G);
  { const kidC = ent(G).kid; ent(G).n = 2; const pc = await ping(G, DIRECTO);
    ok('S7c_chip_intacto_no_rota', !!kidC && pc.oq === kidC && ks.has(ALIAS), JSON.stringify({ oq: pc.oq, kidC }));
    ks.get(ALIAS).usos -= 2; ent(G).n = 0; const pd = await ping(G, DIRECTO);
    ok('S7c_chip_gastado_rota', pd.oq === '' && !ks.has(ALIAS) && !ent(G).kid, JSON.stringify({ oq: pd.oq, quedaLlave: ks.has(ALIAS), kid: ent(G).kid })); }
  ok('S7c_kotlin_rehace_en_tee', /limiteConRespaldo\(/.test(kt) && /soloLeer/.test(kt), 'FenixOprf.kt sin limiteConRespaldo o sin soloLeer');
  // S5: 'fe' desde otro enlace que el de la petición → 'no' sin evaluar ni contar
  ks.clear(); files.clear(); llamadasLlave.length = 0;
  G = mkGuard(); await altaDueno(G); evaluadas = 0;
  { const n0 = G.ctl.length; await G.g._onOprfEval({ type: 'fe', rid: 'rq1', o: OWNER, B: B() }, 'nxnnnnnnnn', 'AA:BB:CC:DD:EE:09', {}); const s5 = G.ctl.slice(n0).pop() || {};
    ok('S5_fe_de_otro_enlace_no', s5.err === 'no' && evaluadas === 0 && !(Number(ent(G).n) > 0), JSON.stringify({ err: s5.err, evaluadas, n: ent(G).n })); }

  Date.now = realNow;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXPIN24 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXPIN24 ' + JSON.stringify({ prueba: 'fenixpin24', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
