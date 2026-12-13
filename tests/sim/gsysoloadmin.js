// S3 (cola de seguridad 3341, E-5 + `ghr`; privado seguridad/COLA_3341.md): en un grupo «solo los administradores escriben» (ow = 1)
// el camino directo descarta lo de un no-admin (group_admin.js `_adminReceive`, gsCan 'write'), pero la sincronía de mensajes
// que faltan (`gsy`, group_sync.js onGroupSyncItems) y el historial para los nuevos (`ghr`, group_history.js onHistoryReply) solo
// miran pertenencia: un no-admin mete sus mensajes (también con fecha atrasada) y quedan en el grupo de cada miembro como legítimos.
// Raíz: UN solo filtro de escritura para todo alta de mensaje de grupo (directo, sobre, gsy y ghr), con el estado vigente.
//  Y1 gsy de C (no admin, ow = 1) con hora de ahora → 0 guardados.
//  Y2 gsy de A (admin) → se guarda (contraprueba).
//  Y3 gsy de C con la hora atrasada a ANTES de que A pusiera ow = 1 → 0 guardados (lo vivo se juzga con el estado de hoy, como el directo).
//  Y4 grupo con ow = 0: gsy de C → se guarda (contraprueba).
//  H1 ghr que pedí a C: mensaje de C (no admin) con hora tras ow = 1 → fuera.
//  H2 ghr: mensaje de A (admin) → se guarda (contraprueba; la autoría de un tercero en el historial no se puede probar: va marcado hist/histBy).
//  H3 ghr: mensaje con autor D que nunca fue miembro → fuera.
//  H4 ghr: mensaje de C con hora de cuando todos escribían (ow = 0) → se guarda (historial = estado de SU hora, no el de hoy).
//  H5 ghr: mensaje con hora POSTERIOR a mi alta en el grupo (o futuro + 2 min) no es historial → fuera (condición 1 de la revisora, 0cb0fa0).
//  Y5 gsy de C (no admin) con ADJUNTO (at/ap) → 0 guardados (condición 2: todo alta de mensaje/adjunto de grupo pasa por el filtro).
//  Acciones de grupo por el 1 a 1 (act.g, chat_actions.js `_applyChatAction`; inventario de la condición 2):
//  E1 edición de C (no admin, ow = 1) → ni se aplica ni queda en espera · E2 la de A (admin) sí queda (contraprueba).
//  P1 fijar de C (no admin) → no se aplica · D1 mensajes temporales de C → no se aplican · D2 en el grupo ow = 0, los de C sí (contraprueba).
// Uso: node gsysoloadmin.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

const noop = () => {};
const store = {};
global.window = global;
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
window.addEventListener = noop; window.removeEventListener = noop; window.dispatchEvent = noop;
global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
global.document = { addEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop, addEventListener: noop }), body: { appendChild: noop } };
if (!global.navigator) global.navigator = { userAgent: 'node' };
global.btoa = global.btoa || ((s) => Buffer.from(s, 'binary').toString('base64'));
global.atob = global.atob || ((s) => Buffer.from(s, 'base64').toString('binary'));
const logs = [];
['log', 'warn', 'error'].forEach((l) => { const o = console[l].bind(console); console[l] = (...a) => { logs.push(l + ': ' + a.map(String).join(' ')); if (process.env.VERBOSE) o(...a); }; });

const A = 'nxaaaaaaa1', B = 'nxbbbbbbb2', C = 'nxccccccc3', D = 'nxddddddd4';
const now = Date.now(), MIN = 60000;
const T0 = now - 60 * MIN, T1 = now - 30 * MIN;   // T0: A crea el grupo (todos escriben) · T1: A pone «solo administradores»
const st = (v, ow, t) => ({ g: '', v, p: '', cr: A, ad: [A], md: 'o', ow, oa: 0, m: [A, B, C], bl: [], n: 'G', ph: '', by: A, t, sg: 'x' });
function mkGroup(id, ow) {
  const s0 = st(1, 0, T0), s1 = st(2, ow, T1); s0.g = s1.g = id;
  return { id, name: 'G', members: [A, B, C], createdBy: A, joinedAt: T0 - MIN, s: s1, sl: [s0, s1] };
}
const groups = { grsolo0001: mkGroup('grsolo0001', 1), grtodos001: mkGroup('grtodos001', 0) };
const vault = {};
window.vaultLoadMessages = (gid) => Promise.resolve((vault[gid] || []).slice());
window.vaultAppendMessage = (gid, m) => { (vault[gid] = vault[gid] || []).push(m); return Promise.resolve(); };
window.bleInterface = {
  localNexoId: B,
  sendChatMessage: () => Promise.resolve(), getNextSeq: () => 0, linkOf: () => 'ble',
  groups: { get: (gid) => groups[gid] || null, isGroup: (gid) => !!groups[gid], state: (gid) => (groups[gid] ? groups[gid].s : null), memberName: (x) => x, _save: noop },
};
const gm = (ts, tag) => 'gm' + ts + tag;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const has = (gid, id) => (vault[gid] || []).some((m) => String(m.messageId).indexOf(id) === 0);

(async () => {
  const SY = await importSrc('ui/group_sync.js');
  const HI = await importSrc('ui/group_history.js');
  const r = { prueba: 'gsysoloadmin', build: path.basename(buildDir) };
  const G = 'grsolo0001';
  // --- gsy ---
  const y1 = gm(now - MIN, 'yc1'), y2 = gm(now - MIN, 'ya2'), y3 = gm(T0 + MIN, 'yc3'), y4 = gm(now - MIN, 'yc4');
  await SY.onGroupSyncItems(C, { type: 'nexo_act', act: 'gsy', g: G, it: [{ i: y1, f: C, ts: now - MIN, c: 'de C sin ser admin' }] });
  r.Y1_noadmin_gsy_fuera = !has(G, y1);
  await SY.onGroupSyncItems(A, { type: 'nexo_act', act: 'gsy', g: G, it: [{ i: y2, f: A, ts: now - MIN, c: 'de A admin' }] });
  r.Y2_admin_gsy_entra = has(G, y2);
  await SY.onGroupSyncItems(C, { type: 'nexo_act', act: 'gsy', g: G, it: [{ i: y3, f: C, ts: T0 + MIN, c: 'de C con fecha atrasada' }] });
  r.Y3_atrasado_gsy_fuera = !has(G, y3);
  await SY.onGroupSyncItems(C, { type: 'nexo_act', act: 'gsy', g: 'grtodos001', it: [{ i: y4, f: C, ts: now - MIN, c: 'de C, todos escriben' }] });
  r.Y4_todos_escriben_entra = has('grtodos001', y4);
  const y5 = gm(now - MIN, 'yc5');
  await SY.onGroupSyncItems(C, { type: 'nexo_act', act: 'gsy', g: G, it: [{ i: y5, f: C, ts: now - MIN, c: '', at: 'image', ap: 'iVBORw0KGgo=', am: { name: 'f.png' } }] });
  r.Y5_noadmin_adjunto_gsy_fuera = !has(G, y5);
  // --- ghr (lo pedí yo, a C) ---
  groups[G].joinBy = C; groups[G].joinedAt = now - 3 * MIN;   // soy nuevo: entré hace 3 min (el historial es lo de ANTES)
  r.H0_pedido = HI.requestHistory(G) === true;
  const h5 = gm(now - MIN, 'ha5'), h6 = gm(now + 5 * MIN, 'ha6');
  const h1 = gm(now - 5 * MIN, 'hc1'), h2 = gm(now - 5 * MIN, 'ha2'), h3 = gm(now - 5 * MIN, 'hd3'), h4 = gm(T0 + 5 * MIN, 'hc4');
  HI.onHistoryReply(C, { type: 'nexo_act', act: 'ghr', g: G, p: 1, n: 1, it: [
    { i: h1, f: C, ts: now - 5 * MIN, c: 'C tras solo-admin' },
    { i: h2, f: A, ts: now - 5 * MIN, c: 'A admin' },
    { i: h3, f: D, ts: now - 5 * MIN, c: 'D nunca fue miembro' },
    { i: h4, f: C, ts: T0 + 5 * MIN, c: 'C cuando todos escribían' },
    { i: h5, f: A, ts: now - MIN, c: 'A, después de que entré' },
    { i: h6, f: A, ts: now + 5 * MIN, c: 'A, del futuro' },
  ] });
  await sleep(200);
  r.H1_noadmin_ghr_fuera = !has(G, h1);
  r.H2_admin_ghr_entra = has(G, h2);
  r.H3_no_miembro_ghr_fuera = !has(G, h3);
  r.H4_antes_de_soloadmin_entra = has(G, h4);
  r.H5_tras_mi_alta_ghr_fuera = !has(G, h5) && !has(G, h6);
  // --- acciones de grupo por el 1 a 1 ---
  const CA = await importSrc('ui/chat_actions.js');
  const mark = logs.length, after = () => logs.slice(mark).join('\n');
  const eid = gm(now - 2 * MIN, 'ec1'), aid = gm(now - 2 * MIN, 'ea2'), pid = gm(now - 2 * MIN, 'pc1');
  const run = (who, act) => { try { CA._applyChatAction(who, Object.assign({ type: 'nexo_act' }, act)); } catch (e) { logs.push('THROW ' + e.message); } };
  run(C, { act: 'edit', id: eid, t: 'editado por C', ts: now, g: G });
  run(A, { act: 'edit', id: aid, t: 'editado por A', ts: now, g: G });
  run(C, { act: 'pin', id: pid, on: 1, ts: now, g: G });
  run(C, { act: 'dsp', ttl: 86400000, ts: now, g: G });
  run(C, { act: 'dsp', ttl: 86400000, ts: now, g: 'grtodos001' });
  await sleep(600);
  const L = after(), dsp = JSON.parse(store.nexo_disappear || '{}');
  r.E1_edicion_noadmin_fuera = !new RegExp(C + ' editó[^\\n]*' + eid).test(L);
  r.E2_edicion_admin_entra = new RegExp(A + ' editó[^\\n]*' + aid).test(L);
  r.P1_fijar_noadmin_fuera = !new RegExp(C + ' fijó[^\\n]*' + pid).test(L);
  r.D1_temporales_noadmin_fuera = !dsp[G];
  r.D2_temporales_todos_escriben_entra = !!dsp.grtodos001;
  const keys = Object.keys(r).filter((k) => /^[YHEPD]\d/.test(k));
  r.resultado = keys.every((k) => r[k] === true) ? 'OK' : 'FALLA';
  if (r.resultado !== 'OK') r.registro = logs.filter((l) => /SYNC|GROUP/.test(l)).slice(-12);
  console.info('GSYSOLOADMIN ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.info('GSYSOLOADMIN ' + JSON.stringify({ prueba: 'gsysoloadmin', resultado: 'ERROR', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
