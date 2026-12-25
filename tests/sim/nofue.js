// SEG-H (22-12): «No fue él» solo vale de un guardián de esa cuenta (lista firmada por su dueño) y sobre un teléfono que de verdad la recuperó.
// Entra por donde entra lo que llega (FenixAviso.handle con el paquete 'fn' / 'fa'), con firmas de verdad.
//  H1 contacto mío que NO es su guardián, con un teléfono inventado → nada; H2 ese mismo, con un aviso real → nada;
//  H3 un guardián, sobre un teléfono del que no hay aviso → no se aplica, y sí cuando llega su aviso;
//  H4 un guardián con el aviso dentro (aún no me había llegado) → se aplica; H5 un guardián, con el aviso ya visto → se aplica;
//  H6 una lista de guardianes firmada por otro → nada.
//  H7 un guardián, meses después, con la hora de aquellos días puesta a mano → nada; H8 el «No fue él» se repite por internet a diario.
//  H9 y H10 (dueño 25-12): a un contacto bloqueado no le llega «recuperé mi cuenta», ni al conectar ni por el buzón; a los demás sí, y a él, cuando se desbloquea.
// Uso: node nofue.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const subtle = globalThis.crypto.subtle, b64 = (u) => Buffer.from(u).toString('base64');
async function persona(nx) {
  const k = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { nx, pk: b64(await subtle.exportKey('raw', k.publicKey)), firma: async (t) => b64(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(t))) };
}
(async () => {
  global.window = { addEventListener() {}, dispatchEvent() {}, crypto: globalThis.crypto }; global.CustomEvent = class { constructor(t, o) { Object.assign(this, { type: t }, o); } };
  const lg = console.log; console.log = () => {}; console.warn = () => {};
  const { FenixAviso } = await importSrc('fenix/fenix_aviso.js'), R = await importSrc('fenix/fenix_regla.js'), V = await importSrc('fenix/fenix_rev.js');
  const D = await persona('nxduenno01'.slice(0, 10)), G = await persona('nxguarda01'), X = await persona('nxextrano1'), now = Date.now();
  const rd = (c) => c.repeat(32), espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const lista = async (q) => { const ros = { nx: D.nx, ts: now - 9e6, g: [[G.nx, G.pk]], cs: [G.nx, X.nx] }; ros.sig = await q.firma(R.fxRosBody(ros)); return ros; };
  const aviso = async (id) => { const a = { nx: D.nx, rs: now - 60000, rd: id, ms: 86400000 }; a.sig = await D.firma(R.fxAvisoBody(a)); return a; };
  const veto = async (q, id, ros, a) => { const v = { o: D.nx, rs: now - 60000, rd: id, by: q.nx, ts: Date.now(), k: 'g', ros }; v.sig = await q.firma(R.fxVetoBody(v)); if (a) v.a = a; return v; };
  const nuevo = () => { const e = new FenixAviso({ localNexoId: 'nxyosoyyo1', getBLEContacts: () => [D, G, X].map((p) => ({ nexoId: p.nx, publicKey: p.pk, name: p.nx })) }, { store: { owners: {} } });
    e.llega = async (p) => { e.handle(p, 'net:x'); await espera(150); }; e.fuera = (id) => ((e.d.rev[D.nx] || {}).rd || []).includes(id); return e; };
  const ros = await lista(D), ok = {};
  let e = nuevo(); await e.llega({ type: 'fn', v: await veto(X, rd('a'), ros) }); ok.H1_extrano_inventado = !e.fuera(rd('a')) && !V.fxRevHas(D.nx);
  e = nuevo(); await e.llega({ type: 'fa', a: await aviso(rd('b')) }); await e.llega({ type: 'fn', v: await veto(X, rd('b'), ros) }); ok.H2_no_guardian = !!e.d.seen[D.nx] && !e.fuera(rd('b'));
  e = nuevo(); await e.llega({ type: 'fn', v: await veto(G, rd('c'), ros) }); const antes = e.fuera(rd('c')); await e.llega({ type: 'fa', a: await aviso(rd('c')) }); ok.H3_guardian_espera_al_aviso = !antes && e.fuera(rd('c'));
  e = nuevo(); await e.llega({ type: 'fn', v: await veto(G, rd('d'), ros, await aviso(rd('d'))) }); ok.H4_aviso_dentro = e.fuera(rd('d'));
  e = nuevo(); await e.llega({ type: 'fa', a: await aviso(rd('e')) }); await e.llega({ type: 'fn', v: await veto(G, rd('e'), ros) }); ok.H5_guardian = e.fuera(rd('e')) && V.fxRevHas(D.nx);
  e = nuevo(); await e.llega({ type: 'fa', a: await aviso(rd('f')) }); await e.llega({ type: 'fn', v: await veto(G, rd('f'), await lista(X)) }); ok.H6_lista_ajena = !e.fuera(rd('f'));
  e = nuevo(); await e.llega({ type: 'fa', a: await aviso(rd('1')) }); e.d.seen[D.nx].at = now - 60 * 86400000;
  { const v = await veto(G, rd('1'), ros); v.ts = now - 60 * 86400000 + 3600000; v.sig = await G.firma(R.fxVetoBody(v)); await e.llega({ type: 'fn', v }); } ok.H7_meses_despues = !e.fuera(rd('1'));
  e = nuevo(); { const van = []; e.ble.net = { sendFenix: async (a, b) => { van.push(b.k); } }; const v = await veto(G, rd('2'), ros); e.d.out = [{ v, to: [X.nx], done: { [X.nx]: Date.now() - 25 * 3600000 } }]; await e._pump(); await e._pump(); ok.H8_se_repite_a_diario = van.length === 1; }
  { const B = await importSrc('ui/bloqueo.js'), hecho = async (fn) => { for (let i = 0; i < 400 && !fn(); i++) await espera(10); }, yo = 'nxyosoyyo1';
    const recuperado = () => { const f = nuevo(); f.van = []; f.fx._ctl = (dev, o) => { if (o.type === 'fa') f.van.push(dev); }; f.d.mine = { nx: yo, rs: Date.now() - 60000, rd: rd('3'), ms: 86400000, sig: 'x', done: {} }; return f; };
    B.setBlocked(X.nx, true);
    e = recuperado(); e.onPeer(X.nx, 'BT:x'); e.onPeer(G.nx, 'BT:g'); await hecho(() => e.van.includes('BT:g')); const cerca = e.van.join(); // (X va antes: cuando sale el de G, el suyo ya habría salido)
    B.setBlocked(X.nx, false); e.onPeer(X.nx, 'BT:x'); await hecho(() => e.van.includes('BT:x')); ok.H9_bloqueado_al_conectar = cerca === 'BT:g' && e.van.join() === 'BT:g,BT:x';
    B.setBlocked(X.nx, true); e = recuperado(); const red = []; e.ble.net = { sendFenix: async (a, b) => { red.push(b.k + ':' + a); } }; await e._pump(); const todos = red.slice(); B.setBlocked(X.nx, false); await e._pump();
    ok.H10_bloqueado_por_el_buzon = todos.sort().join() === ['fa:' + D.nx, 'fa:' + G.nx, 'fa:' + yo].sort().join() && red.slice(3).join() === 'fa:' + X.nx; }
  const fallan = Object.keys(ok).filter((k) => !ok[k]);
  lg('NOFUE ' + JSON.stringify({ prueba: 'nofue', ok, fallan, resultado: fallan.length ? 'FALLO' : 'OK' }));
  process.exit(fallan.length ? 1 : 0);
})().catch((e) => { process.stdout.write('NOFUE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) }) + '\n'); process.exit(1); });
