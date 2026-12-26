// Confirmar desde el teléfono de siempre: por el camino entero (pregunta del guardián → pantalla → nativo → contactos).
//  S1 con la huella, la confirmación sale y el contacto la guarda;  S2 con otra forma de desbloqueo, no sale nada;
//  S4 «no fui yo» sigue saliendo en un teléfono sin huella;  S5 sin confirmación no cambia nada;  S6 en un Android sin esa llave el
//  desbloqueo de la app no confirma, y «no fui yo» sí;  S7 si el teléfono dice que la huella no vale todavía, no sale nada y se explica.
// Uso: node fenixsi.js
'use strict';
const fsn = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
const subtle = globalThis.crypto.subtle, b64 = (u) => Buffer.from(u).toString('base64');
const KT = fsn.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble/FenixVeto.kt'), 'utf8');
async function phone() {
  const dh = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const sg = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const raw = async (k) => b64(new Uint8Array(await subtle.exportKey('raw', k)));
  return { ik: await raw(dh.publicKey), sk: await raw(sg.publicKey), sign: async (t) => b64(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sg.privateKey, new TextEncoder().encode(t)))) };
}
const hasta = async (f) => { for (let i = 0; i < 400; i++) { if (f()) return true; await new Promise((r) => setTimeout(r, 5)); } return false; };
(async () => {
  const r = { prueba: 'fenixsi' }, oLog = console.log; console.log = console.warn = () => {};
  global.window = global.window || {}; window.crypto = globalThis.crypto; window.NEXO_FENIX_ENTORNO = true;  window.vaultSaveContacts = () => {};
  const disco = {}, VK = await phone();
  let desbloquea = 'huella', pedidas = 0, sinLlave = false, estado = 'lista', avisos = []; // con qué desbloquea quien tiene el teléfono
  // El nativo, con lo que FenixVeto.kt deja usar: la lista de la petición (o la general si la petición no pide otra cosa)
  const general = (/VK_AUTH = ([^\n]+)/.exec(KT) || [])[1] || '';
  const soloHuella = /"soloHuella"/.test(KT);
  window.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename: f }) => (disco[f] != null ? { exists: true, content: disco[f] } : { exists: false }),
    saveToFile: async ({ filename: f, content }) => { disco[f] = content; return {}; }, deleteFile: async () => ({}),
    feVetoLlave: async () => { if (sinLlave) throw new Error('Android < 11'); return { pub: VK.sk }; },
    feVetoFirmar: async (p) => {
      pedidas++; if (p.soloHuella && estado !== 'lista') return { ok: false, huella: estado, reason: 'huella' };
      const vale = desbloquea === 'huella' || (/DEVICE_CREDENTIAL/.test(general) && !(soloHuella && p.soloHuella));
      return vale ? { ok: true, sig: await VK.sign(p.text) } : { ok: false, reason: 'cancel' };
    } } } };
  window.alert = (x) => { avisos.push(String(x)); };
  const { FenixEntorno, feBuildRecord } = await importSrc('fenix/fenix_entorno.js');
  const A = 'nxaaaaaaa1', B = 'nxbbbbbbb1', C = 'nxccccccc1', D = 'nxddddddd1', E = 'nxeeeeeee1';
  const K = { [A]: await phone(), [B]: await phone(), [C]: await phone(), [D]: await phone(), [E]: await phone() }, N = await phone();
  const mk = (me, listado, sale) => {
    const list = listado.map((x) => ({ nexoId: x, publicKey: K[x].ik }));
    const e = new FenixEntorno({ localNexoId: me, getBLEContacts: () => list, _sendMessageNative: async (dev, s) => { sale.push({ a: dev.slice(4), p: JSON.parse(s) }); } },
      { cfg: { t: 3 }, state: { nodes: {} }, _readyDevice: (nx) => 'dev-' + nx });
    e.signer = K[me]; e.keys = (nx) => K[nx] && { ik: K[nx].ik, sk: K[nx].sk }; e.ready = Promise.resolve(); e.gate = async () => { pedidas++; return { need: true, ok: true }; }; e.list = list;
    return e;
  };
  const vuelta = async (con, toca) => {
    desbloquea = con; pedidas = 0; avisos = []; const sale = [];
    const a = mk(A, [B, C, D, E], sale), b = mk(B, [A], sale), c = mk(C, [A, B], sale);
    await a.ensureVk(); const w = await a._vkAnn(); if (w) await c.onVkAnn(w);
    const acc = { nexoId: A, identity: JSON.stringify({ v: 1, pub: K[A].ik }), nodes: { [B]: 1, [C]: 2, [D]: 3, [E]: 4 } }; await a.decorateAccount(acc);
    const req = { pk: N.ik, fe: { n: 'ab'.repeat(16), nk: N.sk } }, fa = await b.attest(A, req);
    let i = 0; window.confirm = () => toca[i++];
    let fin = null; for (const k of ['approve', 'veto']) { const f = a[k].bind(a); a[k] = (n) => (fin = f(n)); }
    await b.ask(A, req, fa); const fc = sale.find((s) => s.p.type === 'fc');
    const pregunta = await a.onClaim(fc && fc.p.r);
    await hasta(() => i >= (toca[0] ? 1 : 2) && !a._asking && (fin || i >= toca.length));
    const dicho = () => sale.find((s) => s.a === C && (s.p.type === 'fy' || s.p.type === 'fv'));
    if (toca.some(Boolean) && await hasta(() => fin)) { await fin; await new Promise((r) => setImmediate(r)); }
    const d = dicho(); let guardado = null;
    if (d) guardado = d.p.type === 'fy' ? await c.onYes(d.p.r) : await c.onVeto(d.p.r, 'dev-' + A);
    const reg = await feBuildRecord(N.sign, { nx: A, ep: 1, ts: Date.now(), n: req.fe.n, old: { ik: K[A].ik, sk: K[A].sk }, nw: { ik: N.ik, sk: N.sk }, t: 1, att: [fa], ros: acc.ros });
    const registro = await c.onRecord(reg, 'devN');
    return { pregunta, avisos: avisos.length, sale: d ? d.p.type : 'nada', guardado, registro, llave: c.list[0].publicKey === K[A].ik ? 'la de siempre' : 'otra' };
  };
  r.con_huella = await vuelta('huella', [true]);
  r.con_otra = await vuelta('otra', [true]);
  r.no_sin_huella = await vuelta('otra', [false, true]);
  r.nada = await vuelta('huella', [false, false]);
  estado = 'espera'; r.reciente = await vuelta('huella', [true]); estado = 'lista';
  sinLlave = true; r.viejo_si = await vuelta('huella', [true]); r.viejo_no = await vuelta('otra', [false, true]); sinLlave = false;
  r.S1 = r.con_huella.pregunta === 'claim' && r.con_huella.sale === 'fy' && r.con_huella.guardado === 'stored';
  r.S2 = r.con_otra.sale === 'nada' && r.con_otra.llave === 'la de siempre';
  r.S4 = r.no_sin_huella.sale === 'fv' && r.no_sin_huella.guardado === 'store';
  r.S5 = r.nada.sale === 'nada' && r.nada.llave === 'la de siempre';
  r.S6 = r.viejo_si.pregunta === 'claim' && r.viejo_si.sale === 'nada' && r.viejo_si.avisos === 1 && r.viejo_no.sale === 'fv';
  r.S7 = r.reciente.pregunta === 'claim' && r.reciente.sale === 'nada' && r.reciente.avisos === 1 && r.con_huella.avisos === 0;
  r.FALLOS = ['S1', 'S2', 'S4', 'S5', 'S6', 'S7'].filter((k) => !r[k]).length; r.resultado = r.FALLOS ? 'FALLO' : 'OK';
  oLog('FENIXSI ' + JSON.stringify(r)); process.exit(r.FALLOS ? 1 : 0);
})().catch((e) => { process.stdout.write('FENIXSI FALLO ' + (e && e.stack) + '\n'); process.exit(1); });
