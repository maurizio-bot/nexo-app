// #41 (crítica, prueba real del dueño 17-12; diseño docs/diseños_grandes/41_fenix_aviso_guardianes.md): «Recuperar cuenta» desde la
// tablet reinstalada y los guardianes cercanos (Vivo, S24) no vieron NINGÚN aviso. Causas: (1) el aviso era solo una tarjeta dentro
// de la app (guardián con la app en segundo plano = nada); (2) un solo 'fq' por guardián, sin reintento (r.asked[nx] para siempre);
// (3) descartes mudos en ambos lados.
//  R1 guardián con la app en segundo plano y petición nueva → aviso del sistema (notifyMessage) UNA vez; la misma petición otra vez
//     (código que llega, repetida) → ninguno más; con la app a la vista → ninguno (ya ve la tarjeta); petición cerrada → ninguno.
//  R1w el listener de 'nexo:fenix:request' (fenix_aviso_ui.js) llama al aviso del sistema.
//  R2 'fq' perdido → la tablet lo reenvía (mismo rid y pk) pasados 30 s, no antes; para al llegar el compromiso (fqc) de ese guardián;
//     máximo 6 envíos. El bucle de búsqueda no se salta al guardián ya preguntado (si no, nunca se reenvía).
//  R3 cada descarte del guardián deja registro [FENIX] con su motivo (sin cuentas, formato, repetida).
//  R4 el aviso del sistema no lleva pk, rid, código ni NEXO ID de quien pide.
// Uso: node fenix41.js
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenix41' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const disk = {};
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  global.window = global; global.Capacitor = { Plugins: { NexoBLE: plug } };
  global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  const logs = [], log0 = console.log, warn0 = console.warn;
  console.log = (...a) => logs.push(a.join(' ')); console.warn = (...a) => logs.push(a.join(' '));
  const C = await importSrc('vault/e2e_crypto.js');
  await C.initE2E().catch(() => null);
  const PK = C.e2eMyPublicKey();
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js');
  let notif = null;
  try { notif = await importSrc('fenix/fenix_notif.js'); } catch (e) { notif = null; }

  // ---------- R1 + R4: aviso del sistema en el guardián ----------
  const calls = [];
  const pl = { notifyMessage: async (o) => { calls.push(o); return {}; } };
  const fn = notif && notif.fenixReqNotify;
  ok('R1_existe', typeof fn === 'function');
  if (typeof fn === 'function') {
    const d = { rid: 'abc123', from: 'nxcccccccc', choices: [{ nx: 'nxaaaaaaaa', name: 'Ana' }], net: false, direct: true, sas: null, void: false, done: false };
    fn(d, pl, true);
    fn(Object.assign({}, d, { sas: '123456' }), pl, true); // llega el código: la misma petición
    ok('R1_una_vez', calls.length === 1, calls.length);
    fn(Object.assign({}, d, { rid: 'zzz999' }), pl, false); // a la vista: ya ve la tarjeta
    ok('R1_no_si_visible', calls.length === 1, calls.length);
    fn(Object.assign({}, d, { rid: 'yyy888', done: true }), pl, true);
    ok('R1_no_si_cerrada', calls.length === 1, calls.length);
    fn(Object.assign({}, d, { rid: 'xxx777' }), pl, true);
    ok('R1_otra_peticion_otro_aviso', calls.length === 2, calls.length);
    const txt = JSON.stringify(calls);
    ok('R4_sin_secretos', calls.length > 0 && !/abc123|xxx777|123456|nxcccccccc/.test(txt) && txt.indexOf(PK || '@@') < 0, txt);
    ok('R4_dice_algo', calls.length > 0 && typeof calls[0].text === 'string' && calls[0].text.length > 10, txt);
    let tiro = false; try { fn(d, null, true); fn(d, {}, true); } catch (e) { tiro = true; }
    ok('R1_sin_plugin_no_tira', !tiro);
  }
  const ui = fs.readFileSync(path.join(__dirname, '../../src/ui/fenix_aviso_ui.js'), 'utf8');
  ok('R1w_listener', /fenixReqNotify\s*\(/.test(ui) && /from '\.\.\/fenix\/fenix_notif\.js'/.test(ui));

  // ---------- R2: reenvío del 'fq' ----------
  let now = 1000000; const dn0 = Date.now; Date.now = () => now;
  const ctl = [];
  const tab = Object.assign({}, fenixRecMixin, { recovery: { rid: 'tab1', name: 'T', asked: {}, askedNet: {}, pieces: {}, kbs: {}, kws: {}, gs: {}, pz: {}, fq: {}, sas: {}, startedAt: now, done: false },
    ent: null, _recoveryEvent() {}, _ctl(dev, o) { ctl.push({ dev, o: JSON.parse(JSON.stringify(o)) }); } });
  const G1 = 'nxgggggggg', fqs = () => ctl.filter((c) => c.o.type === 'fq');
  ok('R2_hay_pk', !!PK);
  tab._askForRecovery(G1, 'GG:01');
  now += 10000; tab._askForRecovery(G1, 'GG:01');
  ok('R2_no_antes_de_30s', fqs().length === 1, fqs().length);
  now += 21000; tab._askForRecovery(G1, 'GG:01');
  ok('R2_reenvia_a_30s', fqs().length === 2 && fqs()[1].o.rid === 'tab1' && fqs()[1].o.pk === fqs()[0].o.pk, fqs().length);
  for (let i = 0; i < 10; i++) { now += 31000; tab._askForRecovery(G1, 'GG:01'); }
  ok('R2_max_6', fqs().length === 6, fqs().length);
  const G2 = 'nxhhhhhhhh';
  tab._askForRecovery(G2, 'HH:01');
  tab.recovery.fq[G2] = { c: 'x' }; // llegó su compromiso (fqc): ya contestó
  now += 31000; tab._askForRecovery(G2, 'HH:01');
  ok('R2_para_con_fqc', ctl.filter((c) => c.o.type === 'fq' && c.dev === 'HH:01').length === 1);
  Date.now = dn0;
  const rec = fs.readFileSync(path.join(__dirname, '../../src/fenix/fenix_rec.js'), 'utf8');
  ok('R2_bucle_no_salta_preguntados', !/if \(self\.recovery\.asked\[nx\] \|\| Date\.now\(\) - n\.ts/.test(rec));

  // ---------- R3: descartes con registro ----------
  const mkG = (owners) => Object.assign({}, fenixRecMixin, { store: { owners }, cfg: {}, requests: new Map(), ent: null, me: () => 'nxgggggggg', _contacts: () => [], _ctl() {} });
  const motivo = (g, p, re) => { logs.length = 0; g._onRecoveryRequest(p, 'nxcccccccc', 'CC:01', {}); return logs.some((l) => /\[FENIX\]/.test(l) && re.test(l)); };
  ok('R3_sin_cuentas', motivo(mkG({}), { rid: 'q1', pk: PK }, /no guardo|ninguna cuenta|sin cuentas/i));
  const own = { nxaaaaaaaa: { name: 'Ana', ep: 1, n: 2, t: 2, idx: 1, share: 'c2hhcmU=', bh: 'aa' } };
  ok('R3_formato', motivo(mkG(own), { rid: 'q 1', pk: PK }, /formato|inválid/i));
  const g3 = mkG(own); g3._fqCommitSeguro = async () => {};
  g3._onRecoveryRequest({ rid: 'q2', pk: PK }, 'nxcccccccc', 'CC:01', {});
  ok('R3_repetida', motivo(g3, { rid: 'q2', pk: PK }, /repetid/i));

  console.log = log0; console.warn = warn0;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIX41 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIX41 ' + JSON.stringify({ prueba: 'fenix41', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
