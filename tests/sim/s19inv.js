// S19 (P-30, auditoría 3464): el secreto de la invitación ya no se guarda en claro en el almacenamiento (solo su hash).
//  I1 tras createInvite ningún valor guardado contiene el secreto (ni «s») y sí un hash (sh) · I2 el secreto bueno de ese código vale, uno malo no
//  I3 una invitación vieja con el secreto en claro (s) se migra al cargar: sigue valiendo y deja de guardar s · I4 sin secreto (enlace viejo) no valida nada
'use strict';
const LOG = console.log;
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 's19inv' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const mem = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {} };
  if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  const I = await importSrc('ui/invite.js');
  const C = await importSrc('vault/e2e_crypto.js'); await C.initE2E().catch(() => null);
  const pk = C.e2eMyPublicKey();
  const inv = I.createInvite('nx1a2b3c4d', 'Ana', pk);
  const code = inv.code, sec = (/&2\.\d{80}\.(\d{39})/.exec(inv.link) || [])[1];
  ok('I0_enlace_lleva_secreto', !!sec, inv.link);
  ok('I1_no_guarda_el_secreto', !!sec && !String(mem.nexo_invites).includes(sec) && /"sh":"[0-9a-f]{64}"/.test(String(mem.nexo_invites)) && !/"s":/.test(String(mem.nexo_invites)), mem.nexo_invites);
  ok('I2_hash_cuadra_con_secreto', I.inviteEntry(code).sh === I.inviteSecretHash(code, sec) && I.inviteSecretHash(code, '0'.repeat(39)) !== I.inviteEntry(code).sh);
  // I3: entrada vieja con s en claro
  const viejo = '123456789012345678901234567890123456789';
  mem.nexo_invites = JSON.stringify({ ABCDEFGH: { at: Date.now(), used: 0, s: viejo } });
  const e = I.inviteEntry('ABCDEFGH');
  ok('I3_migra_vieja', !!e && e.sh === I.inviteSecretHash('ABCDEFGH', viejo) && e.s === undefined && !String(mem.nexo_invites).includes(viejo), mem.nexo_invites);
  const e4 = I.createInvite('nx1a2b3c4d', 'Ana', '');
  ok('I4_sin_secreto_sin_hash', I.inviteEntry(e4.code).sh === undefined);
  console.log = LOG;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('S19INV ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { LOG('S19INV ' + JSON.stringify({ prueba: 's19inv', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
