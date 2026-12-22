// SEG-F (22-12): lo que promete «firmado por quien lo escribió», con el recibo real del historial, de la sincronía y de la salida.
//  F1 un texto con la firma de su autor → comprobado y con la hora FIRMADA aunque quien lo trae la mueva.
//  F2 el mismo, con el texto cambiado → «sin verificar».
//  F3 firmado con una clave que otro miembro me dio a nombre del autor (su ID no sale de ella) → «sin verificar».
//  F4 lo que llega por la sincronía guarda la firma para poder pasarla.
//  F9 el mismo mensaje dos veces en lo que trae (el bueno y otro con texto o autor cambiado), en cualquier orden y en dos partes → queda el bueno.
//  F10 lo guardado «sin verificar» se corrige con la copia comprobada, la del autor en vivo o la de la sincronía; guardarlo otra vez no lo da por bueno.
//  F11 la copia Fénix conserva la marca.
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
  // F6: el estado del envío existe al momento (el vídeo HD se apunta justo después de mandar la previa)
  gs.list.grviejo002 = { id: 'grviejo002', name: 'Dos', members: [ME, autor.nx], createdBy: ME };
  const t1 = gs.sendText('grviejo002', 'hola'), a1 = gs.sendText('grviejo002', '{"type":"attachment","t":"video"}');
  ok('F6_estado_al_momento', !!gs.st[t1] && !!gs.st[a1] && gs.st[a1].m[autor.nx] === 'sending', Object.keys(gs.st));
  if (gs.st[a1]) gs.st[a1].hd = { n: {} };
  const deId = (id) => sale.filter((x) => { try { return JSON.parse(x.env).i === id; } catch (e) { return false; } });
  await espera(() => deId(a1).length >= 2); ok('F6_el_hd_sigue_apuntado', !!(gs.st[a1] && gs.st[a1].hd));
  // F7: con las claves lentas, la copia para cada miembro queda guardada antes de tener la firma (si la app muere, se reenvía)
  const S = crypto.subtle, firmar = S.sign; let suelta; const puerta = new Promise((r) => { suelta = r; });
  Object.defineProperty(S, 'sign', { configurable: true, value: async (...a) => { await puerta; return firmar.apply(S, a); } });
  const t2 = gs.sendText('grviejo002', 'lento'); await espera(() => deId(t2).length > 0, 1000);
  ok('F7_guardada_antes_de_firmar', deId(t2).length === 1 && !JSON.parse(deId(t2)[0].env).gf, deId(t2).length);
  suelta(); await espera(() => deId(t2).length >= 3); delete S.sign;
  ok('F7_sale_firmado', deId(t2).some((x) => !!JSON.parse(x.env).gf));
  // F8: un texto editado por su autor no conserva la firma del texto de antes, aunque llegue otra copia del original; sigue comprobado (la
  // edición solo entra de quien lo escribió, por su canal cifrado)
  const V = await importSrc('vault/vault_messages.js'), mv = (x) => Object.assign({ msgId: 'gm1797000000000zz1_bbbbbbb2', senderNexoId: autor.nx, content: 'original', hist: 1, histBy: TRAE, histOk: 1, gf: gf4, timestamp: now - H }, x);
  await V.vaultAppendMessage(GID, mv()); let g8 = (await V.vaultLoadMessages(GID))[0] || {}; ok('F8_guarda_la_firma', g8.histOk === 1 && !!g8.gf);
  await V.vaultEditMessage(GID, g8.msgId, 'editado', { fromPeer: true, author: autor.nx, ts: now }); await V.vaultAppendMessage(GID, mv());
  g8 = (await V.vaultLoadMessages(GID))[0] || {}; ok('F8_editado_sin_firma', g8.content === 'editado' && g8.histOk === 1 && !g8.gf, [g8.content, g8.histOk]);
  // F9–F10: con la bóveda de verdad
  const G2 = 'grfirma002', g2 = Object.assign({}, g, { id: G2, sl: [Object.assign({}, s0, { g: G2 })], s: Object.assign({}, s0, { g: G2 }) }), gsv = window.bleInterface.groups;
  gsv.get = (x) => (x === GID ? g : x === G2 ? g2 : null); gsv.isGroup = (x) => x === GID || x === G2; gsv.state = (x) => (x === G2 ? g2.s : s0); claves[autor.nx] = autor.pub;
  window.vaultAppendMessage = V.vaultAppendMessage; window.vaultLoadMessages = V.vaultLoadMessages;
  const firma2 = async (id, t, x) => ({ s: Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, autor.k, Buffer.from(['nexo-gm-1', G2, id, autor.nx, t, await sha(x)].join('|'), 'utf8'))).toString('base64'), t });
  const idn = (n) => 'gm' + (now - 6 * H + n * 60e3) + 'dup' + n, ver = async (n) => (await V.vaultLoadMessages(G2)).filter((m) => String(m.msgId).split('_')[0] === idn(n));
  const bueno = async (n) => ({ i: idn(n), f: autor.nx, ts: hora, c: 'bueno' + n, gf: await firma2(idn(n), hora, 'bueno' + n) }), falso = (n, x) => Object.assign({ i: idn(n), f: autor.nx, ts: hora, c: 'falso' + n }, x);
  const traen = async (partes) => { delete g2.histGot; await HI.requestHistory(G2); partes.forEach((it, k) => HI.onHistoryReply(TRAE, { g: G2, it, p: k + 1, n: partes.length })); await espera(() => g2.histGot); await espera(() => false, 150); };
  const bien = (n, l) => ok(n, l.length === 1 && /^bueno/.test(l[0].content) && l[0].histOk === 1 && l[0].senderNexoId === autor.nx && !l[0].attachmentType, l.map((m) => [m.content, m.histOk, m.senderNexoId, m.attachmentType]));
  await traen([[await bueno(1), falso(1), await bueno(2), falso(2, { f: TRAE }), await bueno(3), falso(3, { at: 'image', ap: 'AAAA' }), falso(4), await bueno(4)]]);
  bien('F9_texto', await ver(1)); bien('F9_autor', await ver(2)); bien('F9_adjunto', await ver(3)); bien('F9_el_falso_primero', await ver(4));
  await traen([[await bueno(5)], [falso(5)]]); { const l = await ver(5); ok('F9_dos_partes', l.length >= 1 && l.every((m) => (m.histOk === 1) === /^bueno/.test(m.content)), l.map((m) => [m.content, m.histOk])); }
  await traen([[falso(6), falso(7), falso(8), falso(9)]]); { const l = await ver(6); ok('F10_antes_sin_verificar', l.length === 1 && l[0].hist === 1 && !l[0].histOk); }
  await traen([[await bueno(6)]]); bien('F10_otro_historial', await ver(6));
  const directo = (n) => ({ messageId: idn(n) + '_bbbbbbb2', content: 'bueno' + n, _own: false, status: 'delivered', timestamp: now, senderNexoId: autor.nx, seq: 1 });
  await V.vaultAppendMessage(G2, Object.assign(directo(7), { directo: 1 })); { const m = (await ver(7))[0] || {}; ok('F10_en_vivo', m.content === 'bueno7' && !m.hist && !m.directo, m); }
  await V.vaultAppendMessage(G2, directo(8)); { const m = (await ver(8))[0] || {}; ok('F10_guardarlo_otra_vez_no_lo_da_por_bueno', m.hist === 1 && !m.histOk, m); }
  const j = g2.joinedAt; g2.joinedAt = now - 12 * H; await SY.onGroupSyncItems(autor.nx, { g: G2, it: [{ i: idn(9), f: autor.nx, ts: hora, c: 'bueno9' }] }); g2.joinedAt = j;
  { const m = (await ver(9))[0] || {}; ok('F10_sincronia', m.content === 'bueno9' && !m.hist, m); }
  const FX = await importSrc('fenix/fenix.js'), FC = Object.values(FX).find((x) => typeof x === 'function' && x.prototype && x.prototype._slim), sl = FC.prototype._slim(mv({ histOk: undefined }));
  ok('F11_copia_fenix', sl.hist === 1 && sl.histBy === TRAE && !sl.histOk && FC.prototype._slim(mv()).histOk === 1, sl);
  fin({ fallos, resultado: fallos.length ? 'FALLO' : 'OK' });
})().catch((e) => fin({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) }));
