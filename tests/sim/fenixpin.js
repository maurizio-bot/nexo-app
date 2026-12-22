// Fénix: estado que no se lee ≠ empezar de cero (A3), y PIN de 1 contacto más fuerte (dueño 07-12, APROBADO). Verificación del análisis
// externo del 07-12 (privado: seguridad/VERIFICACION_ANALISIS_07-12.md, A3 y punto 7).
//  U  (sin radio, fenix_regla.js): U1 Argon2id en WebAssembly = el mismo cálculo sin WebAssembly (respaldo); U2 las copias de antes
//     (PBKDF2, i = vueltas) dan la misma llave que antes; U3 PIN nuevo de 8 a 12 cifras; U4 esperas 15/30/60/120 min y el reloj
//     atrasado no las acorta; U5 un perfil que esta versión no conoce no se adivina.
//  A con 1 contacto (B). F0: un PIN de 6 cifras ya no se acepta. Copia hecha con un PIN de la app de antes (PBKDF2) → B la guarda.
//  R1 (A3): estado, PIN y segmentos del dueño con el JSON roto → se usa su copia: MISMA llave (antes: llave nueva desde cero).
//  R2 (A3): el estado no se puede LEER → Fénix en pausa, no lo pisa ni empieza de cero; al poder leer sigue con la misma llave.
//  R3 (A3): lo que guarda el guardián (B) roto → su copia; ilegible → no lo pisa (antes: lo vaciaba al guardar) y al leer lo junta.
//  F2 migración: el teléfono nuevo N abre la copia de PBKDF2 con la app nueva. PIN equivocado → espera 15 min (sobrevive a reiniciar
//     N), el 2.º → 30 min; durante la espera ni se prueba; el bueno abre (misma llave que A) y deja el contador en 0.
//  F3 PIN nuevo de 8 cifras → Argon2id (pz.kdf, perfil en i): los pedazos se rehacen y B guarda el perfil.
//  F4 guardián con una versión VIEJA de la app (solo guarda y devuelve s e i): N abre igual con Argon2id; PIN malo → espera (dos
//     toques seguidos cuentan UN intento: no se prueban dos a la vez).
//  R5 (A3): estado y su copia dañados → en pausa con aviso (no empieza de cero); «Volver a proteger» rehace con llave nueva sin perder
//     las anteriores, y como B tiene una versión más nueva, A salta por encima (antes: B la rechazaba y se reenviaba sin fin).
// Uso: node fenixpin.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 6000, lostMs: 3600000, tickMs: 2000, rebuildMs: 3000, segMin: 1, segMaxMs: 3000 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } };
      win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; win.NEXO_FENIX_TEST = FX; win.confirm = () => true;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function addFound(p, name) {
  let add = null;
  if (p.win.bleInterface.isScanning) { click(p.win, p.win.document.getElementById('ble-scan-btn')); await sleep(400); }
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(400); } return null; }
const json = (nat, f) => { try { return JSON.parse(nat.files.get(f) || 'null'); } catch (e) { return null; } };
const MIN = 60000;

(async () => {
  const r = { prueba: 'fenixpin', build: path.basename(buildDir) };
  // ---------- U: funciones del PIN ----------
  const R = await importSrc('fenix/fenix_regla.js');
  const A2 = R.FX_PIN_A2;
  const salt = nodeCrypto.randomBytes(16).toString('hex');
  if (A2) {
    let t0 = Date.now(); const kw = await R.fxPinKey('48291637', salt, A2); r.U1_argon2id_ms = Date.now() - t0;
    t0 = Date.now(); const kj = await R.fxPinKey('48291637', salt, A2, { sinWasm: true }); r.U1_sin_wasm_ms = Date.now() - t0;
    const kOtro = await R.fxPinKey('48291638', salt, A2);
    const a2 = R.FX_A2_PERFILES[A2];
    r.U1_argon2id = !!(kw && kj && kw.length === 32 && Buffer.from(kw).equals(Buffer.from(kj)) && !Buffer.from(kw).equals(Buffer.from(kOtro)) && a2.m >= 65536);
  } else r.U1_argon2id = false;
  // 3247 (decisión D): el PIN de PBKDF2 ya solo vale pasando por el guardián (OPRF); sin él, null
  const kp = await R.fxPinKey('482916', salt, 600000, { oprf: true });
  r.U2_pbkdf2_igual = (await R.fxPinKey('482916', salt, 600000)) === null && !!kp && Buffer.from(kp).equals(nodeCrypto.pbkdf2Sync(Buffer.from('NEXO-FENIX-PIN|v1|482916'), Buffer.from(salt, 'hex'), 600000, 32, 'sha256'));
  r.U3_pin_8 = R.fxPinOk('12345678') && R.fxPinOk('123456789012') && !R.fxPinOk('1234567') && !R.fxPinOk('123456') && !R.fxPinOk('1234567890123');
  r.U4_esperas = typeof R.fxPinEspera === 'function' && [1, 2, 3, 4].map((n) => R.fxPinEspera(n) / MIN).join() === '15,30,60,120' && R.fxPinEspera(0) === 0 &&
    R.fxPinFalta({ n: 1, until: 1000 + 15 * MIN, seen: 1000 }, 500) === 15 * MIN && R.fxPinFalta({ n: 1, until: 1000, seen: 0 }, 2000) === 0;
  r.U5_perfil_desconocido = A2 ? (await R.fxPinKey('12345678', salt, 1000000099)) === null : false;

  // ---------- A con 1 contacto (B) ----------
  const radio = new Radio();
  const nat = {}, P = {};
  ['A', 'B', 'N'].forEach((n, i) => { nat[n] = new NativePhone(n, n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':0' + (i + 1), Object.assign({}, opts, { sinOprf: true })); radio.add(nat[n]); nat[n].load(); });
  // (seguridad 07-12: aquí el guardián es un Android sin PURPOSE_AGREE_KEY → Argon2id/PBKDF2 solos, lo que prueba esta batería; el PIN
  // con el Keystore del guardián (OPRF) lo prueba fenixoprf.js)
  ['A', 'B'].forEach((n) => radio.block(nat.N, nat[n]));
  (await Promise.all(['A', 'B'].map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].bi.localNexoId.toLowerCase();
  const idA = id('A'), idB = id('B');
  P.A.bi.togglePanel(); const okPair = await addFound(P.A, 'B'); P.A.bi.togglePanel();
  await sleep(800);
  await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(2500);
  if (!okPair) r.error = 'no empareja AB';
  const fxA = () => P.A.bi.fenix, fxB = () => P.B.bi.fenix;
  r.F0_pin6_no = (await fxA().setPin('123456')) === false && !fxA().pz;
  // Una copia hecha con un PIN de la app de ANTES (PBKDF2 600 000, 6 cifras), como la tendría quien actualiza
  const saltOld = nodeCrypto.randomBytes(16).toString('hex');
  const kpOld = nodeCrypto.pbkdf2Sync(Buffer.from('NEXO-FENIX-PIN|v1|' + '135790'), Buffer.from(saltOld, 'hex'), 600000, 32, 'sha256').toString('hex');
  fxA().pz = { s: saltOld, i: 600000, kp: kpOld }; await fxA()._savePin(); fxA().tick();
  const recB = () => (fxB().store.owners || {})[idA] || null;
  r.F1_reparto_s = await waitFor(() => { const x = recB(); return !!(x && x.r === 2 && x.kb && x.pz && x.pz.i === 600000 && x.pz.s === saltOld); }, 150000);
  r.F1_segmento_s = await waitFor(() => { const m = fxA().msgs; return !!(m && m.segs && m.segs.some((g) => g.holders && g.holders[idB] && g.holders[idB].ok)); }, 60000);
  await sleep(3500); // (que se guarde también la copia de cada archivo)
  const stA0 = JSON.parse(JSON.stringify(fxA().state || {})), segIds0 = ((fxA().msgs || {}).segs || []).map((g) => g.id).join();
  const restartA = async (prep) => { P.A.win.close(); nat.A.destroyActivity(); await sleep(800); if (prep) prep(); nat.A.load(); P.A = await boot('A', nat.A); await fxA().init(); await sleep(500); };
  const nuevaLlave = (from) => logs.slice(from).some((l) => /\[A\].*Activado: clave maestra creada/.test(l));

  // ---------- R1: estado, PIN y segmentos con el JSON roto ----------
  let L = logs.length;
  await restartA(() => { ['nexo_fenix.json', 'nexo_fenix_pin.json', 'nexo_fenix_msgs.json'].forEach((f) => nat.A.files.set(f, '{"roto": tru')); });
  await sleep(5000);
  const stR1 = fxA().state || {};
  r.R1_misma_llave = !!stA0.k && stR1.k === stA0.k && stR1.ep >= stA0.ep && !nuevaLlave(L);
  r.R1_pin = !!(fxA().pz && fxA().pz.kp === kpOld);
  r.R1_segmentos = !!segIds0 && ((fxA().msgs || {}).segs || []).map((g) => g.id).join().indexOf(segIds0) === 0;
  r.R1_archivo_reparado = (json(nat.A, 'nexo_fenix.json') || {}).k === stA0.k;

  // ---------- R2: el estado no se puede LEER (Keystore aún no listo) ----------
  L = logs.length;
  const fileA = nat.A.files.get('nexo_fenix.json');
  await restartA(() => { nat.A.failLoads = /^nexo_fenix(_copia)?\.json$/; });
  await sleep(9000);
  const stFx = (fxA().status && fxA().status()) || {};
  r.R2_en_pausa = stFx.roto === 'fallo' && !fxA().state;
  r.R2_no_pisa = nat.A.files.get('nexo_fenix.json') === fileA && !nuevaLlave(L);
  nat.A.failLoads = null;
  r.R2_sigue_s = await waitFor(() => !!(fxA().state && fxA().state.k === stA0.k && !(fxA().roto || {}).state), 30000);
  r.R2_sin_llave_nueva = !nuevaLlave(L);

  // ---------- R3: lo que guarda el guardián ----------
  const epB0 = (recB() || {}).ep;
  const restartB = async (prep) => { P.B.win.close(); nat.B.destroyActivity(); await sleep(800); if (prep) prep(); nat.B.load(); P.B = await boot('B', nat.B); await fxB().init(); await sleep(500); };
  await restartB(() => nat.B.files.set('nexo_fenix_store.json', '{"owners": {'));
  r.R3_copia = !!(recB() && recB().ep === epB0 && recB().share);
  const storeB = nat.B.files.get('nexo_fenix_store.json');
  await restartB(() => { nat.B.failLoads = /^nexo_fenix_store(_copia)?\.json$/; });
  await sleep(15000); // A le hace el pingeo (cada 6 s) y B, sin poder leer, no debe guardar encima
  const fileB = json(nat.B, 'nexo_fenix_store.json');
  r.R3_no_pisa = !!(fileB && fileB.owners && fileB.owners[idA] && fileB.owners[idA].ep === epB0);
  nat.B.failLoads = null;
  r.R3_junta_s = await waitFor(() => { const f = json(nat.B, 'nexo_fenix_store.json'); return !!(f && f.owners && f.owners[idA] && f.owners[idA].ep >= epB0 && !(fxB().roto || {}).store); }, 30000);
  void storeB;

  // ---------- F2: migración (copia de PBKDF2) y esperas por PIN equivocado, en el teléfono nuevo N ----------
  let N = await boot('N', nat.N);
  const fxN = () => N.bi.fenix;
  const ev = [];
  const listen = () => N.win.addEventListener('nexo:fenix:recovery', (e) => ev.push(e.detail));
  listen();
  // Lo que B entrega al confirmar en persona (answerRecovery); viejo: como lo guarda y devuelve una app de antes del 07-12 (solo s e i)
  const piece = (viejo) => { const x = recB(); if (!x || !x.pz) return null; const pz = viejo ? { s: x.pz.s, i: x.pz.i } : x.pz; return { v: 1, k: 'rec', o: idA, ep: x.ep, n: x.n, t: x.t, idx: x.idx, share: x.share, bh: x.bh, by: idB, r: x.r, gs: x.gs, pz: pz, kb: x.kb, blob: x.blob }; };
  let gotK = null;
  const startN = async (viejo) => {
    fxN().cancelRecovery(); fxN().startRecovery('Nuevo');
    gotK = null; fxN()._restore = async (acc, K) => { gotK = Buffer.from(K).toString('hex'); };
    const pc = piece(viejo); // (la contraprueba puede llegar aquí sin el pedazo de A en B: entonces lo que sigue sale en rojo)
    if (pc) await fxN()._onRecoveryPiece(pc, idB);
  };
  const last = () => ev[ev.length - 1] || {};
  const lock = () => json(nat.N, 'nexo_fenix_pinlock.json') || {};
  const unlock = () => { if (fxN()._pl) { fxN()._pl.until = Date.now() - 1000; fxN()._pl.seen = 0; } };
  // 3247 (decisión D): la copia de antes (PIN de 6 cifras con PBKDF2, guardián con la app de antes) ya NO se abre sin el guardián
  // (OPRF), ni con el PIN bueno; la migración la rehace sola cuando el dueño está con su guardián (F3)
  await startN(true);
  r.F2_pide_pin = last().state === 'need_pin';
  await fxN().recoveryPin('135790');
  let t0;
  r.F2_pin_viejo_no_abre = last().state === 'pin_bad' && gotK === null;

  // ---------- F3: PIN nuevo de 8 cifras → Argon2id ----------
  const epA1 = (fxA().state || {}).ep, kA1 = (fxA().state || {}).k;
  t0 = Date.now();
  r.F3_pin8 = (await fxA().setPin('24681357')) === true;
  r.F3_setpin_ms = Date.now() - t0;
  const pzA = fxA().pz || {};
  r.F3_argon2id = pzA.kdf === 'argon2id' && pzA.i === A2 && pzA.v === 2 && !('pin' in pzA);
  r.F3_reparto_s = await waitFor(() => { const x = recB(); return !!(x && x.ep > epA1 && x.pz && x.pz.i === A2 && x.pz.kdf === 'argon2id' && fxA().state.k !== kA1); }, 90000);
  r.F3_wasm = !logs.some((l) => /Argon2id sin WebAssembly/.test(l));

  // ---------- F2b: esperas por PIN equivocado (con el PIN nuevo de 8 cifras), en el teléfono nuevo N ----------
  await startN(true);
  // S-27: «no prueba el PIN» se mide contando los intentos de abrir la copia (ahí corre Argon2id), no con el reloj
  let intentos = 0; { const f = fxN(), abrir = f._tryRestore; f._tryRestore = function () { intentos++; return abrir.apply(this, arguments); }; }
  await fxN().recoveryPin('13579135');
  r.F2_malo_si_prueba = intentos >= 1;
  const e1 = last();
  r.F2_malo_espera_15 = e1.state === 'pin_bad' && Math.abs((e1.until || 0) - Date.now() - 15 * MIN) < MIN && lock().n === 1;
  // S-27 (cobertura 3630, job 157174346930): con la máquina cargada, leer la espera del disco tarda más de 80 ms. Se fuerza siempre.
  const fN = fxN(), esperando = fN._pinEsperando;
  fN._pinEsperando = async function () { await sleep(200); return esperando.apply(this, arguments); };
  intentos = 0;
  const okDurante = await fxN().recoveryPin('24681357');
  fN._pinEsperando = esperando;
  r.F2_durante_la_espera_no_prueba = okDurante === false && last().state === 'pin_locked' && gotK === null && intentos === 0;
  // reiniciar N: la espera sigue
  N.win.close(); nat.N.destroyActivity(); await sleep(800); nat.N.load(); N = await boot('N', nat.N); ev.length = 0; listen();
  await startN(true);
  await fxN().recoveryPin('24681357');
  r.F2_espera_sobrevive_reinicio = last().state === 'pin_locked' && gotK === null;
  unlock();
  await fxN().recoveryPin('13579246');
  r.F2_segundo_malo_30 = last().state === 'pin_bad' && Math.abs((last().until || 0) - Date.now() - 30 * MIN) < MIN && lock().n === 2;
  unlock();
  await fxN().recoveryPin('24681357');
  r.F2_pin_bueno_abre = gotK === (fxA().state || {}).k && !!gotK;
  r.F2_contador_a_cero = lock().n === 0;

  // ---------- R10 (PAREJAS P1·S1, R-10): la sal del PIN va atada a su pieza; la parte en persona manda (validador r1) ----------
  // Roja F3i-b: pieza buena en persona + 3 por internet de claves distintas con la MISMA sal falsa → se usa la de la pieza en persona
  // (antes la última pisaba r.pz: el PIN bueno fallaba y gastaba un intento). Un PIN malo con varias combinaciones = 1 fallo.
  const hx = (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const falsa = (pc, i, s) => Object.assign({}, pc, { share: hx(64), kb: undefined, pz: Object.assign({}, pc.pz, { s: s }), gs: ['nxfa1se00' + i] });
  await startN(true);
  const pcR = piece(true), salF = hx(32);
  for (let i = 0; i < 3; i++) await fxN()._onRecoveryPiece(falsa(pcR, i, salF), idB, { net: true, s: 'clave' + i + hx(8) });
  const rr = fxN().recovery;
  r.R10_pz_en_persona = !!(rr.pz && rr.pz[idA] && rr.pz[idA].s === pcR.pz.s);
  r.R10_gs_sin_extranos = !Object.keys((rr.gs && rr.gs[idA]) || {}).some((g) => /^nxfa1se/.test(g));
  await fxN().recoveryPin('13579135');
  r.R10_pin_malo_un_fallo = last().state === 'pin_bad' && lock().n === 1;
  unlock();
  await fxN().recoveryPin('24681357');
  r.R10_pin_bueno_abre = gotK === (fxA().state || {}).k && !!gotK && lock().n === 0;
  // Cond. 3: ráfaga de 50 por internet de claves distintas en un minuto + la buena de cerca → entran ≤ 30, las demás con _omitido, y abre
  const omit = []; const om0 = N.bi._omitido; N.bi._omitido = function (nx, id, m, k) { omit.push(k); };
  fxN().cancelRecovery(); fxN().startRecovery('Nuevo'); gotK = null; fxN()._restore = async (acc, K) => { gotK = Buffer.from(K).toString('hex'); };
  for (let i = 0; i < 50; i++) await fxN()._onRecoveryPiece(falsa(pcR, i, hx(32)), idB, { net: true, s: 'rafaga' + i + hx(8) });
  await fxN()._onRecoveryPiece(piece(true), idB);
  N.bi._omitido = om0;
  r.R10_rafaga_tope = Object.keys(fxN().recovery.pieces[idA] || {}).length <= 31 && omit.filter((k) => k === 'fx_tope_min').length >= 19;
  await fxN().recoveryPin('24681357');
  r.R10_rafaga_abre = gotK === (fxA().state || {}).k && !!gotK && lock().n === 0;
  // CAMBIOS 08:53 (1): tope de 64 lleno por ráfagas de red (varios minutos) + un guardián real por red ⇒ entra (sale uno de la ráfaga) y abre
  fxN().cancelRecovery(); fxN().startRecovery('Nuevo'); gotK = null; fxN()._restore = async (acc, K) => { gotK = Buffer.from(K).toString('hex'); };
  await fxN()._onRecoveryPiece(piece(true), idB);
  for (let i = 0; i < 80; i++) {
    if (i % 25 === 0) fxN().recovery.rate = {}; // pasa un minuto
    const f = falsa(pcR, i, hx(32)); f.idx = 1 + (i % 40); f.ep = pcR.ep + 1; f.t = pcR.t; f.n = 255;
    await fxN()._onRecoveryPiece(f, idB, { net: true, s: 'lleno' + i + hx(8) });
  }
  fxN().recovery.rate = {};
  const lleno = Object.keys(fxN().recovery.pieces[idA] || {}).length;
  const real = Object.assign({}, piece(true)); delete real.kb;
  await fxN()._onRecoveryPiece(real, idB, { net: true, s: 'guardianReal' + hx(8) });
  const pzs = fxN().recovery.pieces[idA] || {};
  r.R10_lleno_entra_real = lleno <= 64 && Object.keys(pzs).some((k) => pzs[k].q && /^guardianReal/.test(pzs[k].q));
  await fxN().recoveryPin('24681357');
  r.R10_lleno_abre = gotK === (fxA().state || {}).k && !!gotK && lock().n === 0;
  // (4) sin kb (copias de antes de FX_RULE): la sal de cerca vence a 2 claves por red con la misma sal falsa
  fxN().cancelRecovery(); fxN().startRecovery('Nuevo');
  const sk = Object.assign({}, piece(true)); delete sk.kb;
  await fxN()._onRecoveryPiece(sk, idB);
  const salF2 = hx(32);
  for (let i = 0; i < 2; i++) await fxN()._onRecoveryPiece(falsa(pcR, i, salF2), idB, { net: true, s: 'sinkb' + i + hx(8) });
  const r4 = fxN().recovery;
  r.R10_sin_kb_gana_cerca = !!(r4.pz && r4.pz[idA] && r4.pz[idA].s === pcR.pz.s);
  // (3) cuota por clave y copia cifrada inválida
  const om2 = []; const om1 = N.bi._omitido; N.bi._omitido = function (nx, id, m, k) { om2.push(k); };
  for (let i = 0; i < 12; i++) { const f = falsa(pcR, i, salF2); f.idx = 1; f.ep = pcR.ep + 10 + i; await fxN()._onRecoveryPiece(f, idB, { net: true, s: 'unaclave' }); }
  const big = falsa(pcR, 0, salF2); big.blob = 'A'.repeat(140000); await fxN()._onRecoveryPiece(big, idB, { net: true, s: 'grande' + hx(8) });
  const mala = falsa(pcR, 0, salF2); mala.blob = '<script>'; await fxN()._onRecoveryPiece(mala, idB, { net: true, s: 'mala' + hx(8) });
  N.bi._omitido = om1;
  r.R10_cuota_clave = om2.includes('fx_tope_clave');
  r.R10_blob_tope = om2.filter((k) => k === 'fx_blob').length === 2;
  // CAMBIOS 09:03 (a): el atacante sube f de la pieza real (sola en su número) con combinaciones fallidas y llena el tope: no la desaloja
  fxN().cancelRecovery(); fxN().startRecovery('Nuevo');
  await fxN()._onRecoveryPiece(piece(true), idB);
  const realF = Object.assign({}, piece(true)); delete realF.kb;
  await fxN()._onRecoveryPiece(realF, idB, { net: true, s: 'realF' + hx(8) });
  Object.values(fxN().recovery.pieces[idA] || {}).forEach((c) => { if (/^realF/.test(c.q || '')) c.f = 99; });
  for (let i = 0; i < 80; i++) {
    if (i % 25 === 0) fxN().recovery.rate = {};
    const f = falsa(pcR, i, hx(32)); f.idx = 1 + (i % 40); f.ep = pcR.ep + 1; f.t = pcR.t; f.n = 255;
    await fxN()._onRecoveryPiece(f, idB, { net: true, s: 'subef' + i + hx(8) });
  }
  r.R10_f_no_desaloja_real = Object.values(fxN().recovery.pieces[idA] || {}).some((c) => /^realF/.test(c.q || ''));
  // (b) una pieza rechazada (tope por minuto de la cuenta) no deja una cuenta vacía que gaste uno de los 4 cupos
  fxN().recovery.rate[idB] = { t0: Date.now(), n: 999 };
  await fxN()._onRecoveryPiece(Object.assign(falsa(pcR, 0, hx(32)), { o: idB }), idA, { net: true, s: 'vacia' + hx(8) });
  r.R10_rechazo_sin_cuenta_vacia = !fxN().recovery.pieces[idB];
  // APROBADO 10:50 (menor 1): rechazos por cuota de clave para cuentas sin piezas no dejan entradas en r.rate
  fxN().recovery.rateQ = fxN().recovery.rateQ || {}; fxN().recovery.rateQ.orfana = { t0: Date.now(), n: 999 };
  for (let i = 0; i < 5; i++) await fxN()._onRecoveryPiece(Object.assign(falsa(pcR, i, hx(32)), { o: 'nxorf' + i + 'aaaa' }), idA, { net: true, s: 'orfana' });
  r.R10_rate_sin_huerfanas = !Object.keys(fxN().recovery.rate || {}).some((k) => /^nxorf/.test(k));
  // (c) r.rateQ no crece sin fin con claves elegidas por el atacante
  for (let i = 0; i < 300; i++) { fxN().recovery.rate = {}; const f = falsa(pcR, i, hx(32)); f.idx = 1 + (i % 40); f.ep = pcR.ep + 2; f.n = 255; await fxN()._onRecoveryPiece(f, idB, { net: true, s: 'rq' + i + hx(8) }); }
  r.R10_rateq_con_tope = Object.keys(fxN().recovery.rateQ || {}).length <= 256;
  // (d) kb nueva SIN pz + kb vieja con pz: el ancla (sal y guardián de la OPRF) es la que trae pz, la misma en ambos
  fxN().cancelRecovery(); fxN().startRecovery('Nuevo');
  await fxN()._onRecoveryPiece(piece(true), idB);
  const sinPz = Object.assign({}, piece(true), { idx: 2, n: 2, t: 2, share: hx(64) }); delete sinPz.pz;
  await fxN()._onRecoveryPiece(sinPz, 'nxgu4rd1an');
  const an = fxN()._recAncla(idA), pzE = fxN()._recPzGs(fxN().recovery, idA);
  r.R10_ancla_con_pz = !!(an && an.pz && an.pz.s === pcR.pz.s && pzE && pzE.s === an.pz.s);

  // ---------- R11 (SEG-M3): una pieza falsa de cerca, llegada antes o después, no gasta el PIN bueno ni las evaluaciones del guardián ----------
  const pkDeB = (P.A.win.vaultLoadContacts().find((c) => String(c.nexoId).toLowerCase() === idB) || {}).publicKey, X1 = 'nxfa1se111';
  const idDe = async (pk) => { const h = require('crypto').createHash('sha256').update('NEXO-ID-v1|' + pk).digest(); let v = 0n, o = ''; for (let i = 0; i < 6; i++) v = (v << 8n) | BigInt(h[i]); for (let k = 0; k < 8; k++) { o = '0123456789abcdefghijklmnopqrstuvwxyz'[Number(v % 36n)] + o; v /= 36n; } return 'nx' + o; };
  const nuevoN = () => { fxN().cancelRecovery(); fxN().startRecovery('Nuevo'); gotK = null; fxN()._restore = async (acc, K) => { gotK = Buffer.from(K).toString('hex'); }; };
  const cercaF = (s, op) => Object.assign({}, piece(true), { share: hx(64), kb: hx(64), pz: Object.assign({}, piece(true).pz, { s, op }), gs: Array.from({ length: 20 }, () => 'nx' + hx(8)) });
  const abrio = () => gotK === fxA().state.k && !!gotK && lock().n === 0;
  for (const orden of ['despues', 'antes']) {
    nuevoN();
    if (orden === 'antes') await fxN()._onRecoveryPiece(cercaF(hx(32)), X1, { s: 'claveX' });
    await fxN()._onRecoveryPiece(piece(true), idB, { s: pkDeB });
    if (orden === 'despues') await fxN()._onRecoveryPiece(cercaF(hx(32)), X1, { s: 'claveX' });
    await fxN().recoveryPin('13579135'); r['R11_' + orden + '_malo_un_fallo'] = last().state === 'pin_bad' && lock().n === 1 && gotK === null; unlock();
    await fxN().recoveryPin('24681357'); r['R11_' + orden + '_bueno_abre'] = abrio(); unlock();
  }
  // Su guardián falso contesta «bloqueado»: se sigue con la pieza buena
  const pedir0 = fxN()._opPedir, pedidas = [];
  fxN()._opPedir = async (dev) => { pedidas.push(dev); return { err: 'bloq' }; };
  nuevoN(); fxN().recovery.askedDev = { [idB]: 'devB', [X1]: 'devX' };
  await fxN()._onRecoveryPiece(piece(true), idB, { s: pkDeB });
  await fxN()._onRecoveryPiece(cercaF(hx(32), hx(16)), X1, { s: 'claveX' });
  await fxN().recoveryPin('24681357'); r.R11_guardian_falso_bloqueado_abre = abrio(); unlock();
  // Quien dice ser B con otra clave no le gasta evaluaciones a B: con el PIN escrito una vez, B recibe UNA, y la de la sal buena
  nuevoN(); fxN().recovery.askedDev = { [idB]: 'devB' }; pedidas.length = 0;
  await fxN()._onRecoveryPiece(Object.assign({}, piece(true), { pz: Object.assign({}, piece(true).pz, { op: 'ab'.repeat(8) }) }), idB, { s: pkDeB });
  for (let i = 0; i < 3; i++) await fxN()._onRecoveryPiece(cercaF(hx(32), 'ab'.repeat(8)), idB, { s: 'claveY' + i });
  const pzB = fxN().recovery.pz[idA];
  await fxN().recoveryPin('24681357'); r.R11_guardian_una_evaluacion = pedidas.length === 1 && !!pzB && pzB.s === piece(true).pz.s;
  fxN()._opPedir = pedir0; unlock();
  // La lista de guardianes: con 4 piezas falsas de cerca llenándola antes, los de la pieza buena también están
  nuevoN(); for (let i = 0; i < 4; i++) await fxN()._onRecoveryPiece(cercaF(hx(32)), 'nxfa1se22' + i, { s: 'claveZ' + i });
  await fxN()._onRecoveryPiece(Object.assign({}, piece(true), { gs: ['nxbueno001', 'nxbueno002'] }), idB, { s: pkDeB });
  r.R11_gs_buenos_entran = ['nxbueno001', 'nxbueno002'].every((g) => ((fxN().recovery.gs || {})[idA] || {})[g]);
  // (revisión en frío) 4 falsas de cerca de quien sí prueba su ID, que no llegan a t: no ocupan el sitio de la buena
  const atk = []; for (let i = 0; i < 5; i++) { const k = Buffer.from('atacante' + i + hx(8)).toString('base64'); atk.push({ k, id: await idDe(k) }); }
  nuevoN(); for (let i = 0; i < 4; i++) await fxN()._onRecoveryPiece(Object.assign(cercaF(hx(32)), { n: 3, t: 3 }), atk[i].id, { s: atk[i].k });
  await fxN()._onRecoveryPiece(piece(true), idB, { s: pkDeB });
  await fxN().recoveryPin('24681357'); r.R11_incompletas_no_tapan = abrio(); await fxN()._pinBien();
  // La buena es de un guardián de los de antes (su ID no sale de su clave) y 5 falsas sí lo prueban y se renuevan tras cada fallo: al 2.º intento abre
  nuevoN(); const cinco = atk.map(() => cercaF(hx(32)));
  const mandan = async () => { for (let i = 0; i < 5; i++) await fxN()._onRecoveryPiece(cinco[i], atk[i].id, { s: atk[i].k }); };
  await mandan(); await fxN()._onRecoveryPiece(piece(true), idB, { s: 'claveVieja' });
  await fxN().recoveryPin('24681357'); unlock(); await mandan();
  await fxN().recoveryPin('24681357'); r.R11_la_que_falla_pasa_atras = gotK === fxA().state.k && !!gotK; await fxN()._pinBien();
  // El guardián de la buena no contesta y una falsa sin guardián sí se prueba: no cuenta como PIN malo (con tope: a la 4.ª, sí)
  fxN()._opPedir = async () => ({ err: 'tiempo' });
  nuevoN(); fxN().recovery.askedDev = { [idB]: 'devB' };
  await fxN()._onRecoveryPiece(Object.assign({}, piece(true), { pz: Object.assign({}, piece(true).pz, { op: 'ab'.repeat(8) }) }), idB, { s: pkDeB });
  await fxN()._onRecoveryPiece(cercaF(hx(32)), X1, { s: 'claveX' });
  const cuenta = []; for (let i = 0; i < 4; i++) { await fxN().recoveryPin('24681357'); cuenta.push(lock().n || 0); }
  r.R11_sin_respuesta_no_cuenta = cuenta.join() === '0,0,0,1' && gotK === null;
  fxN()._opPedir = pedir0; await fxN()._pinBien();
  // SEG-M3b: la falsa de cerca junta sus piezas antes que la buena (que aún espera otra): el PIN bueno no cuenta como malo (con el mismo
  // tope), y al llegar lo que faltaba abre
  const media = () => Object.assign({}, piece(true), { n: 2, t: 2 }), cuentaB = [];
  nuevoN(); await fxN()._onRecoveryPiece(cercaF(hx(32)), X1, { s: 'claveX' }); await fxN()._onRecoveryPiece(media(), idB, { s: pkDeB });
  await fxN().recoveryPin('24681357'); r.R11_buena_a_medias_no_cuenta = !(lock().n > 0) && last().state !== 'pin_bad' && gotK === null;
  await fxN()._onRecoveryPiece(piece(true), idB, { s: pkDeB }); await fxN().recoveryPin('24681357'); r.R11_buena_completa_abre = abrio(); await fxN()._pinBien(); unlock();
  nuevoN(); await fxN()._onRecoveryPiece(cercaF(hx(32)), X1, { s: 'claveX' }); await fxN()._onRecoveryPiece(media(), idB, { s: pkDeB });
  for (let i = 0; i < 4; i++) { await fxN().recoveryPin('13579135'); cuentaB.push(lock().n || 0); }
  r.R11_a_medias_con_tope = cuentaB.join() === '0,0,0,1'; unlock(); await fxN()._pinBien();
  // La respuesta del guardián solo vale por el enlace por el que se le preguntó
  let resp = null; const ctl0 = fxN()._ctl; fxN()._ctl = async () => true;
  fxN()._opPedir('AA:01', { type: 'fe' }, 'r:prueba', false).then((x) => { resp = x; });
  fxN()._onOprfResp({ type: 'fr', rid: 'prueba', x: 'falsa' }, 'AA:02'); await sleep(50); const antes = resp;
  fxN()._onOprfResp({ type: 'fr', rid: 'prueba', x: 'buena' }, 'AA:01'); await sleep(50);
  r.R11_respuesta_de_otro_no_vale = antes === null && !!resp && resp.x === 'buena'; fxN()._ctl = ctl0;
  await fxN()._pinBien();

  // ---------- F4: guardián con la app de antes (solo s e i) ----------
  await startN(true);
  r.F4_pide_pin = last().state === 'need_pin';
  await Promise.all([fxN().recoveryPin('24681358'), fxN().recoveryPin('24681359')]); // dos toques seguidos: UN intento (no dos a la vez)
  r.F4_malo_espera = ev.some((e) => e.state === 'pin_bad') && last().state === 'pin_locked' && lock().n === 1 && gotK === null;
  unlock();
  await fxN().recoveryPin('24681357');
  r.F4_guardian_viejo_abre = !!gotK && gotK === fxA().state.k;

  // ---------- R5: estado y su copia dañados ----------
  L = logs.length;
  const kR5 = fxA().state.k, epR5 = (recB() || {}).ep;
  await restartA(() => { nat.A.files.set('nexo_fenix.json', 'xx'); nat.A.files.set('nexo_fenix_copia.json', 'yy'); });
  await sleep(6000);
  const st5 = (fxA().status && fxA().status()) || {};
  r.R5_en_pausa_sin_empezar = st5.roto === 'roto' && !fxA().state && !nuevaLlave(L) && nat.A.files.get('nexo_fenix_roto.json') === 'xx';
  r.R5_rehacer = typeof fxA().fenixRehacer === 'function' && fxA().fenixRehacer() === true;
  r.R5_llave_nueva_s = await waitFor(() => !!(fxA().state && fxA().state.k && fxA().state.k !== kR5), 30000);
  // S7b · P-18 (Prueba-cambiada): ya no se guardan TODAS las llaves viejas (como mucho 1 anterior; las demás solo mientras quede un
  // segmento cifrado con ellas): se pide la de antes de rehacer y que TODOS los segmentos de A sigan abriendo (lo que las llaves cuidaban)
  let segsAbren = false;
  try { const ks = await fxA()._segKeys(), sg = (fxA().msgs || {}).segs || []; let n = 0; for (const g of sg) { const b = g.med ? nat.A.files.get(g.ref) : g.blob; try { await fxA()._segOpen(ks, b, g.id); n++; } catch (e) { /* no abre */ } } segsAbren = sg.length > 0 && n === sg.length; } catch (e) { segsAbren = false; }
  r.R5_llaves_viejas = !!(fxA().state && (fxA().state.oldKs || []).indexOf(kR5) >= 0) && segsAbren;
  // B tiene una versión más nueva que la de A recién rehecho: A salta por encima y B acepta lo nuevo (antes: lo rechazaba para siempre)
  r.R5_salto_version_s = await waitFor(() => { const x = recB(); return !!(x && x.ep > epR5 && fxA().state && x.ep === fxA().state.ep); }, 90000);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const keys = Object.keys(r).filter((k) => /^(U\d|F\d|R\d)/.test(k) && !/_s$|_ms$/.test(k));
  const timed = Object.keys(r).filter((k) => /_s$/.test(k));
  r.fallan = keys.filter((k) => r[k] !== true).concat(timed.filter((k) => r[k] === null));
  r.resultado = r.fallan.length || r.errores.length || r.error ? 'FALLO' : 'OK';
  console.log('FENIXPIN ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fenixpin.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_fenixpin.txt'), logs.join('\n')); process.exit(1); });
