// SEG-F (22-12): lo que promete «firmado por quien lo escribió», con el recibo real del historial, de la sincronía y de la salida.
//  F1 un texto con la firma de su autor → comprobado y con la hora FIRMADA aunque quien lo trae la mueva.
//  F2 el mismo, con el texto cambiado → «sin verificar».
//  F3 firmado con una clave que otro miembro me dio a nombre del autor (su ID no sale de ella) → «sin verificar».
//  F4 lo que llega por la sincronía guarda la firma para poder pasarla.
//  F5 al salir de un grupo sin estado firmado, el aviso lleva la lista en la que aún estoy (si no, los demás lo descartan).
// Uso: node grupofirma.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const noop = () => {}, store = {};
global.window = global;
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
window.addEventListener = noop; window.removeEventListener = noop; window.dispatchEvent = noop;
global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
global.document = { addEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop, addEventListener: noop }), body: { appendChild: noop } };
if (!global.navigator) global.navigator = { userAgent: 'node' };
const LOG = console.log.bind(console); ['log', 'warn', 'error'].forEach((l) => { console[l] = process.env.VERBOSE ? (...a) => LOG(...a) : noop; });
const fin = (r) => { LOG('GRUPOFIRMA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1); };
const espera = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await new Promise((r) => setTimeout(r, 20)); } return false; };
(async () => {
  const fallos = [], ok = (n, c, d) => { if (!c) fallos.push(n + (d === undefined ? '' : ' ' + JSON.stringify(d))); };
  const HI = await importSrc('ui/group_history.js'), SY = await importSrc('ui/group_sync.js'), GR = await importSrc('ui/groups.js'), BH = await importSrc('ui/ble_helpers.js');
  const nueva = async () => {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = Buffer.from(await crypto.subtle.exportKey('raw', k.publicKey)).toString('base64');
    return { k: k.privateKey, pub, nx: String(await BH.nexoIdFromPk(pub)).toLowerCase() };
  };
  const sha = async (x) => Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(x, 'utf8'))).toString('hex');
  const autor = await nueva(), malo = await nueva(), ME = 'nxbbbbbbb2', TRAE = 'nxccccccc3', GID = 'grfirma001';
  const firma = async (quien, id, t, texto) => ({ s: Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, quien.k, Buffer.from(['nexo-gm-1', GID, id, autor.nx, t, await sha(texto)].join('|'), 'utf8'))).toString('base64'), t });
  const now = Date.now(), H = 3600e3, claves = {}; claves[autor.nx] = autor.pub;
  const s0 = { g: GID, v: 1, p: '', cr: TRAE, ad: [TRAE], md: 'o', ow: 0, oa: 0, m: [autor.nx, ME, TRAE], bl: [], n: 'G', ph: '', by: TRAE, t: now - 48 * H, sg: 'x' };
  const g = { id: GID, name: 'G', members: s0.m.slice(), createdBy: TRAE, joinBy: TRAE, joinedAt: now - 60e3, s: s0, sl: [s0] };
  const guardado = {};
  window.vaultLoadMessages = () => Promise.resolve(Object.values(guardado));
  window.vaultAppendMessage = (gid, m) => { guardado[String(m.messageId).split('_')[0]] = m; return Promise.resolve(); };
  window.bleInterface = { localNexoId: ME, sendChatMessage: () => Promise.resolve(), getNextSeq: () => 0, linkOf: () => 'ble',
    groups: { get: (x) => (x === GID ? g : null), isGroup: (x) => x === GID, state: () => s0, memberName: (x) => x, _save: noop, _keyOf: (nx, c, estricta) => (estricta ? null : claves[nx] || null) } };
  const ids = [1, 2, 3].map((i) => 'gm' + (now - 5 * H + i * 60e3) + 'abc' + i).concat('gm' + (now - 10e3) + 'abc4'), hora = now - 5 * H;
  const trae = async (its) => { await HI.requestHistory(GID); await espera(() => false, 100); HI.onHistoryReply(TRAE, { g: GID, it: its, p: 1, n: 1 }); };
  // F1–F3 (la clave del autor es «de oídas»: vale si su ID sale de ella)
  await trae([{ i: ids[0], f: autor.nx, ts: hora + 3 * H, c: 'hola', gf: await firma(autor, ids[0], hora, 'hola') }, { i: ids[1], f: autor.nx, ts: hora, c: 'cambiado', gf: await firma(autor, ids[1], hora, 'original') }]);
  ok('F1_llega', await espera(() => guardado[ids[0]] && guardado[ids[1]]), Object.keys(guardado));
  const m1 = guardado[ids[0]] || {}, m2 = guardado[ids[1]] || {};
  ok('F1_comprobado', m1.histOk === 1 && !!m1.gf, m1.histOk); ok('F1_hora_firmada', m1.timestamp === hora, m1.timestamp - hora);
  ok('F2_cambiado_sin_verificar', !!m2.hist && !m2.histOk);
  claves[autor.nx] = malo.pub; delete g.histGot;
  await trae([{ i: ids[2], f: autor.nx, ts: hora, c: 'falso', gf: await firma(malo, ids[2], hora, 'falso') }]);
  ok('F3_llega', await espera(() => guardado[ids[2]])); ok('F3_clave_ajena_sin_verificar', !!guardado[ids[2]] && !guardado[ids[2]].histOk);
  // F4
  const gf4 = await firma(autor, ids[3], hora, 'por sincronía');
  await SY.onGroupSyncItems(autor.nx, { g: GID, it: [{ i: ids[3], f: autor.nx, ts: hora, c: 'por sincronía', gf: gf4 }] });
  ok('F4_guarda_la_firma', !!guardado[ids[3]] && JSON.stringify(guardado[ids[3]].gf) === JSON.stringify(gf4));
  // F5
  const sale = []; const C = GR.Groups || GR.GroupManager || Object.values(GR).find((x) => typeof x === 'function' && x.prototype && x.prototype.leave);
  const gs = Object.create(C.prototype);
  Object.assign(gs, { list: {}, st: {}, ble: { localNexoId: ME, getNextSeq: () => 0, sendChatMessage: (nx, txt) => { sale.push({ nx, env: String(txt) }); return Promise.resolve(true); } }, _me: () => ME, _save: noop, _sobreFields: () => '', _sobreCubiertos: () => [] });
  gs.list.grviejo001 = { id: 'grviejo001', name: 'Viejo', members: [ME, autor.nx], createdBy: ME };
  window.vaultAppendMessage = (nx, m) => { sale.push({ nx, env: m.content }); return Promise.resolve(); };
  gs.leave('grviejo001');
  await espera(() => sale.length > 0);
  const env = sale.map((x) => { try { return JSON.parse(x.env); } catch (e) { return {}; } }).find((x) => x.type === 'nexo_grp');
  ok('F5_salida_con_la_lista_donde_estoy', !!env && env.m.indexOf(ME) >= 0 && /"gl":1/.test(env.c), env && env.m);
  fin({ fallos, resultado: fallos.length ? 'FALLO' : 'OK' });
})().catch((e) => fin({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) }));
