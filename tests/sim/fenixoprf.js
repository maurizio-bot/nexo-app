// Seguridad 07-12 (APROBADO por el dueño): Fénix con 1 guardián — el PIN pasa por un OPRF con una llave del Keystore del guardián
// (src/fenix/fenix_oprf.js, FenixOprf.kt; simulador tests/sim/mock_oprf.js) y, al rotar de época, TODOS los guardianes viejos borran (C).
//  U  (sin radio): U1 cegar → ECDH (solo la x) → descegar = x(k·P) exacta (sin ambigüedad de signo) y otro PIN da otra; U2 dos
//     cegados del mismo PIN no se parecen (el guardián no aprende nada); U3 cuenta 15/30/60 min… y bloqueo a los 10; U4 fecha de corte:
//     PBKDF2 y PIN de 6 ya no valen sin OPRF (sí con OPRF, y antes del corte); U5 B fuera de la curva o neutro → rechazado.
//  M  migración: B con un Android sin OPRF (fo=1) → A reparte con Argon2id solo (como antes). B se actualiza (fo=2) → A da de alta el
//     PIN con la llave del Keystore de B y RE-CIFRA solo (época nueva, sin pedir el PIN); B guarda op + vk; la llave no sale de B.
//  X  CONTRAPRUEBA del ataque: con TODO lo que guarda B (trozo, K_bt, sal, copia) y el PIN BUENO, sin el Keystore la copia NO abre
//     (antes de este cambio, sí: era probar PINs en una GPU); con la llave del Keystore (lo que no sale) sí: la construcción es correcta.
//  R  recuperación en N: PIN malo → B cuenta (n=1, 15 min) y N dice pin_bad; en la espera, B ni evalúa; reiniciar B no borra la cuenta;
//     PIN bueno → abre (misma llave que A) y la prueba de éxito pone a B a cero; una prueba falsa no; 10 fallos → bloqueo (ni el PIN
//     bueno abre) hasta que A vuelve a estar con B en persona (pingeo firmado por Bluetooth directo) → a cero; R8b (14-12) y como los
//     usos del chip ya se gastaron, B rota la llave en ese pingeo y A la da de alta otra vez.
//  C  rotación: A pide 'fd' con `hasta` a los guardianes de la época vieja; con la época nueva ya entregada, B la conserva; un 'fd'
//     que sí la cubre borra lo guardado Y la llave del Keystore de esa cuenta.
// Uso: node fenixoprf.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const FX = { pingMs: 6000, lostMs: 3600000, tickMs: 2000, rebuildMs: 3000, segMin: 50, segMaxMs: 3600000 };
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
  // lote #3520: el NEXO ID llega tras initialized (E2E + archivo); con más CSS el jsdom tarda ~1 s más: se espera a que esté, no 800 ms fijos
  for (let i = 0; i < 150 && !(win.bleInterface && win.bleInterface.localNexoId); i++) await sleep(100);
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
const hexU8 = (h) => new Uint8Array(Buffer.from(h, 'hex'));

(async () => {
  const r = { prueba: 'fenixoprf', build: path.basename(buildDir) };
  const R = await importSrc('fenix/fenix_regla.js');
  let O = null;
  try { O = await importSrc('fenix/fenix_oprf.js'); } catch (e) { O = null; }
  const salt = nodeCrypto.randomBytes(16).toString('hex');
  // ---------- U ----------
  if (O) {
    const a2 = await R.fxPinKey('48291637', salt, R.FX_PIN_A2), a2b = await R.fxPinKey('48291638', salt, R.FX_PIN_A2);
    const k = nodeCrypto.randomBytes(32).toString('hex'), owner = 'nxabcdefgh';
    const xP = O.fxOprfEvalRef(k, O.fxOprfPunto(a2, owner).toHex(false));
    const c1 = O.fxOprfCegar(a2, owner), c2 = O.fxOprfCegar(a2, owner), c3 = O.fxOprfCegar(a2b, owner);
    // ECDH de Node (lo que hace el Keystore): solo la x
    const ecdh = nodeCrypto.createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(k, 'hex'));
    const x1 = ecdh.computeSecret(Buffer.from(c1.B, 'hex')).toString('hex'), x3 = ecdh.computeSecret(Buffer.from(c3.B, 'hex')).toString('hex');
    r.U1_descegar = O.fxOprfDescegar(x1, c1.r) === xP && O.fxOprfDescegar(x3, c3.r) !== xP && O.fxOprfEvalRef(k, c1.B) === x1;
    r.U2_cegado = c1.B !== c2.B && c1.B.slice(2, 66) !== c2.B.slice(2, 66);
    let c = null; const now = 1e12, w = [];
    for (let i = 0; i < 4; i++) { c = O.fxOprfCuenta(c, now); w.push((c.until - now) / MIN); }
    let c10 = null; for (let i = 0; i < 10; i++) c10 = O.fxOprfCuenta(c10, now);
    r.U3_contador = w.join() === '15,30,60,120' && !!O.fxOprfPuede(c, now).espera && !!O.fxOprfPuede(c10, now + 1e13).bloq && !!O.fxOprfPuede({ n: 3, until: now - 1 }, now).ok;
    const tarde = R.FX_PIN_CORTE + 1000, antes = R.FX_PIN_CORTE - 1000;
    r.U4_corte = R.fxPinViejoFuera('135790', 600000, { now: tarde }) && R.fxPinViejoFuera('135790', R.FX_PIN_A2, { now: tarde }) && !R.fxPinViejoFuera('13579024', R.FX_PIN_A2, { now: tarde }) &&
      !R.fxPinViejoFuera('135790', 600000, { now: tarde, oprf: true }) && R.fxPinViejoFuera('135790', 600000, { now: antes }); // 3248: sin fecha (un reloj atrasado no lo reabre)
    r.U5_punto = O.fxOprfPuntoOk(c1.B) && !O.fxOprfPuntoOk('04' + '00'.repeat(64)) && !O.fxOprfPuntoOk(c1.B.slice(0, 120) + 'ffffffffff');
  } else ['U1_descegar', 'U2_cegado', 'U3_contador', 'U4_corte', 'U5_punto'].forEach((k) => { r[k] = false; });

  // ---------- A con 1 contacto (B), B empieza SIN OPRF (Android < 12) ----------
  const radio = new Radio();
  const nat = {}, P = {};
  ['A', 'B', 'N'].forEach((n, i) => { nat[n] = new NativePhone(n, n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':' + n.repeat(2) + ':0' + (i + 1), Object.assign({}, opts, n === 'B' ? { sinOprf: true } : {})); radio.add(nat[n]); nat[n].load(); });
  ['A', 'B'].forEach((n) => radio.block(nat.N, nat[n]));
  (await Promise.all(['A', 'B'].map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].bi.localNexoId.toLowerCase();
  const idA = id('A'), idB = id('B');
  P.A.bi.togglePanel(); const okPair = await addFound(P.A, 'B'); P.A.bi.togglePanel();
  await sleep(800);
  await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(2500);
  if (!okPair) r.error = 'no empareja AB';
  const fxA = () => P.A.bi.fenix, fxB = () => P.B.bi.fenix;
  const recB = () => (fxB().store.owners || {})[idA] || null;
  r.M0_pin = (await fxA().setPin('24681357')) === true;
  r.M1_sin_oprf_s = await waitFor(() => { const x = recB(); return !!(x && x.r === 2 && x.pz && x.pz.i === R.FX_PIN_A2 && !x.op); }, 150000);
  const epM1 = (recB() || {}).ep, kM1 = (fxA().state || {}).k;
  // B se actualiza a un Android con PURPOSE_AGREE_KEY
  const restartB = async () => { P.B.win.close(); nat.B.destroyActivity(); await sleep(800); nat.B.load(); P.B = await boot('B', nat.B); await fxB().init(); await sleep(500); };
  nat.B.opts.sinOprf = false;
  await restartB();
  const alias = 'nexo_fx_oprf_' + idA;
  r.M2_migra_s = await waitFor(() => { const x = recB(); return !!(x && x.ep > epM1 && x.op && /^[0-9a-f]{64}$/.test(x.vk || '') && fxA().pz && fxA().pz.op && fxA().state.op === x.op && fxA().state.k !== kM1); }, 150000);
  r.M3_llave_en_keystore = !!(nat.B.keystore && nat.B.keystore.has(alias)) && !JSON.stringify(Array.from(nat.B.files.values())).includes((nat.B.keystore && nat.B.keystore.get(alias)) || 'zz');
  r.M4_sin_pedir_pin = !logs.some((l) => /\[A\].*need_pin/.test(l));

  // ---------- X: el guardián intenta abrir con lo suyo y el PIN BUENO ----------
  const openBlob = async (K, x) => {
    try {
      const raw = Buffer.from(x.blob, 'base64');
      const key = await nodeCrypto.webcrypto.subtle.importKey('raw', K, 'AES-GCM', false, ['decrypt']);
      await nodeCrypto.webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: new TextEncoder().encode('NEXO-FENIX|v1|' + idA + '|' + x.ep) }, key, raw.subarray(12));
      return true;
    } catch (e) { return false; }
  };
  const xorAll = (...a) => { const o = new Uint8Array(32); a.forEach((b) => { for (let i = 0; i < 32; i++) o[i] ^= b[i]; }); return o; };
  { const x = recB() || {};
    const a2 = x.pz ? await R.fxPinKey('24681357', x.pz.s, x.pz.i) : null;
    // S7b · P-25 (Prueba-cambiada): la kb del guardián va atada a su trozo; el guardián la quita con lo suyo (el ataque más fuerte)
    const kbX = x.share && x.kb ? hexU8((await R.fxKbGuardian(x.kb, idA, x.idx, x.share)) || x.kb) : null;
    const sinKs = a2 && x.share ? await openBlob(xorAll(hexU8(x.share), kbX, a2), x) : true;
    let conKs = false;
    if (O && a2 && nat.B.keystore && nat.B.keystore.has(alias)) { const xp = O.fxOprfEvalRef(nat.B.keystore.get(alias), O.fxOprfPunto(a2, idA).toHex(false)); conKs = await openBlob(xorAll(hexU8(x.share), kbX, O.fxOprfKpin(a2, xp)), x); }
    r.X1_sin_keystore_no_abre = !sinKs;
    r.X2_con_keystore_abre = conKs; }

  // ---------- R: recuperación en el teléfono nuevo N ----------
  let N = await boot('N', nat.N);
  const fxN = () => N.bi.fenix, idN = N.bi.localNexoId.toLowerCase();
  const macN = 'a0:00:00:00:00:0e', macB = 'a0:00:00:00:00:0b';
  // Enlace directo N ↔ B (Bluetooth de cerca) para los paquetes de control; B ya confirmó en pantalla «Es A»
  const enlazar = () => {
    fxN()._ctl = (dev, obj) => { obj.v = 1; obj.from = idN; const o = JSON.parse(JSON.stringify(obj)); setTimeout(() => fxB().handle(o, macN, {}), 5); return Promise.resolve(); };
    const orig = fxB()._ctl.bind(fxB());
    fxB()._ctl = (dev, obj) => { if (dev !== macN) return orig(dev, obj); obj.v = 1; obj.from = idB; const o = JSON.parse(JSON.stringify(obj)); setTimeout(() => fxN().handle(o, macB, {}), 5); return Promise.resolve(); };
  };
  const ev = []; N.win.addEventListener('nexo:fenix:recovery', (e) => ev.push(e.detail));
  const last = () => ev[ev.length - 1] || {};
  let gotK = null;
  const startN = async () => {
    enlazar();
    fxN().cancelRecovery(); fxN().startRecovery('Nuevo');
    gotK = null; fxN()._restore = async (acc, K) => { gotK = Buffer.from(K).toString('hex'); };
    const x = recB(); if (!x) return;
    const rid = fxN().recovery.rid;
    fxB().requests.set(rid, { from: idN, deviceId: macN, pk: 'x', ts: Date.now(), answered: true, net: false, direct: true, o: idA });
    fxN().recovery.askedDev = { [idB]: macB };
    await fxN()._onRecoveryPiece({ v: 1, k: 'rec', o: idA, ep: x.ep, n: x.n, t: x.t, idx: x.idx, share: x.share, bh: x.bh, by: idB, r: x.r, gs: x.gs, pz: x.pz, kb: x.kb, blob: x.blob }, idB);
  };
  const cont = () => ((json(nat.B, 'nexo_fenix_oprf.json') || {})[idA]) || {};
  const unlockN = () => { if (fxN()._pl) { fxN()._pl.until = Date.now() - 1000; fxN()._pl.seen = 0; } };
  const unlockB = () => { const c = fxB()._opc && fxB()._opc[idA]; if (c) { c.until = Date.now() - 1000; c.seen = 0; } };
  // S-14: A está al lado de B y su pingeo (cada 6 s) pone la cuenta a cero, como debe; con la máquina cargada caía a mitad de R2–R4 o de R6–R7
  // y daba una roja falsa. Mientras N prueba PINs, A está lejos; vuelve donde la prueba lo espera (R5b y R8)
  let lejos = false; const pingA = fxA()._ping;
  fxA()._ping = function (...a) { return lejos ? undefined : pingA.apply(this, a); };
  lejos = true;
  await startN();
  r.R0_pide_pin = last().state === 'need_pin';
  await fxN().recoveryPin('24681350');
  r.R1_malo_cuenta_en_B = last().state === 'pin_bad' && cont().n === 1 && Math.abs((cont().until || 0) - Date.now() - 15 * MIN) < MIN && gotK === null;
  unlockN();
  const evalAntes = nat.B.oprfStats.evaluadas;
  await fxN().recoveryPin('24681357');
  r.R2_en_espera_B_no_evalua = last().state === 'pin_locked' && nat.B.oprfStats.evaluadas === evalAntes && gotK === null;
  if (process.env.LENTA) await sleep(9000); // S-14: máquina cargada: pasa el plazo del pingeo de A (6 s) a mitad de la recuperación
  await restartB(); enlazar();
  r.R3_reinicio_no_borra = cont().n === 1 && fxB().store.owners[idA] && (await fxB()._opCont())[idA].n === 1;
  // vuelve a empezar N con B reiniciado (B confirma otra vez)
  await startN(); unlockN(); unlockB();
  // 21-12 (rojo CI #3561): el kid se lee ANTES del PIN bueno, como kidR8; leído tras R5, con B rotando y A re-dando de alta en < 0,4 s
  // (18,8 s → 19,1 s en el log) ya era el kid nuevo y R5b esperaba 150 s un cambio que ya había pasado
  const kidR4 = (fxA().pz && fxA().pz.op && fxA().pz.op.kid) || '';
  await fxN().recoveryPin('24681357');
  r.R4_bueno_abre = !!gotK && gotK === fxA().state.k;
  r.R5_prueba_pone_a_cero_s = await waitFor(() => cont().n === 0, 5000);
  lejos = false;
  // P-24: tras la prueba de éxito B rota la llave (la borra); el pingeo le pide a A otra alta con usos completos y A rehace los pedazos
  r.R5b_rota_y_realta_s = await waitFor(() => !!(fxA().pz && fxA().pz.op && fxA().pz.op.kid !== kidR4 && recB() && recB().op === fxA().pz.op.kid && nat.B.keystore.has(alias)), 150000);
  lejos = true;
  // prueba de éxito falsa
  await startN(); unlockN(); unlockB();
  await fxN().recoveryPin('24681351');
  const nF = cont().n;
  const rid = fxN().recovery.rid, req = fxB().requests.get(rid);
  await fxB().handle({ v: 1, type: 'fk', from: idN, rid, o: idA, pr: 'ab'.repeat(32) }, macN, {}); await sleep(200);
  r.R6_prueba_falsa_no = nF === 1 && cont().n === 1 && !!req;
  // 10 fallos → bloqueo
  if (process.env.LENTA) await sleep(9000);
  if (fxB()._opc && fxB()._opc[idA]) { fxB()._opc[idA].n = 9; unlockB(); await fxB()._opGuardar(); }
  await startN(); unlockN();
  await fxN().recoveryPin('24681352');
  unlockN(); unlockB();
  await fxN().recoveryPin('24681357');
  r.R7_bloqueo = cont().n === 10 && last().state === 'pin_blocked' && gotK === null;
  lejos = false;
  // A con B en persona (pingeo firmado por Bluetooth directo) → a cero
  const kidR8 = (fxA().pz && fxA().pz.op && fxA().pz.op.kid) || '';
  r.R8_dueno_en_persona_s = await waitFor(() => cont().n === 0, 40000);
  // 14-12 (CAMBIOS de la revisora): el reset en persona no devuelve los usos que el chip ya gastó (10 aquí): B rota la llave en ese
  // pingeo y A la da de alta otra vez con usos completos (como R5b)
  r.R8b_rota_y_realta_s = await waitFor(() => !!(fxA().pz && fxA().pz.op && fxA().pz.op.kid !== kidR8 && recB() && recB().op === fxA().pz.op.kid && nat.B.keystore.has(alias)), 150000);

  // ---------- C: rotación ----------
  r.C1_fd_hasta_a_todos = logs.some((l) => /\[A\].*le pido borrar lo de la época vieja.*ya tiene la nueva/.test(l)) && logs.some((l) => /\[B\].*rotó de época: ya tengo la v/.test(l));
  const xC = recB();
  await fxB()._onDelete(idA, { n: "hasta:" + (xC.ep - 1) });
  r.C2_conserva_la_nueva = !!recB() && recB().ep === xC.ep && nat.B.keystore.has(alias);
  await fxB()._onDelete(idA, { n: "hasta:" + xC.ep });
  await sleep(300);
  r.C3_borra_y_llave = !recB() && !nat.B.keystore.has(alias) && !((json(nat.B, 'nexo_fenix_store_copia.json') || {}).owners || {})[idA];

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const keys = Object.keys(r).filter((k) => /^(U\d|M\d|X\d|R\d|C\d)/.test(k) && !/_s$|_ms$/.test(k));
  const timed = Object.keys(r).filter((k) => /_s$/.test(k));
  r.fallan = keys.filter((k) => r[k] !== true).concat(timed.filter((k) => r[k] === null));
  r.resultado = r.fallan.length || r.errores.length || r.error ? 'FALLO' : 'OK';
  console.log('FENIXOPRF ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fenixoprf.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_fenixoprf.txt'), logs.join('\n')); process.exit(1); });
