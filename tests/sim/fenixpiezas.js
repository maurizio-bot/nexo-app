// Fénix (estudio del 02-12, hueco «un trozo malo bloquea»; 03-12): al recuperar una cuenta se usaban SIEMPRE los t primeros trozos que
// llegaban. Si uno venía dañado (o de una copia anterior), la cuenta no se descifraba NUNCA, aunque llegaran más trozos buenos. Prueba
// (un teléfono, sin radio): reparto 3 de 5 en GF(256) como ShardCrypto y copia cifrada con AES-GCM como Fénix; el trozo 1 llega dañado.
//  P1 con 3 trozos (uno malo) no se recupera ni se rompe nada; P2 al llegar el 4.º se recupera con otra combinación (antes: nunca);
//  P3 la llave es la buena y los trozos que se reparten de nuevo son los del reparto bueno (el 1 sale reparado); P4 una sola recuperación.
// Uso: node fenixpiezas.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [];
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base);
  radio.add(nA); nA.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[A] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nA.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const bi = win.bleInterface, fx = bi.fenix;
  const r = { prueba: 'fenixpiezas', build: path.basename(buildDir) };
  const crypto = require('crypto');
  // GF(2^8) con 0x11b (el mismo de shard_crypto.js)
  const mul = (a, b) => { let p = 0; for (let i = 0; i < 8; i++) { if (b & 1) p ^= a; const hi = a & 0x80; a = (a << 1) & 0xff; if (hi) a ^= 0x1b; b >>= 1; } return p; };
  const T = 3, N = 5, o = 'nxdueno001', EP = 7;
  // 3247 (decisión D): sin la parte en persona (K_bt) ya no se abre: la llave es lo interpolado ⊕ K_bt, y K_bt llega con un trozo dado en persona
  const S = crypto.randomBytes(32), KBT = crypto.randomBytes(32), K = Buffer.from(S.map((x, i) => x ^ KBT[i])), coef = [S, crypto.randomBytes(32), crypto.randomBytes(32)];
  const share = (x) => { const out = Buffer.alloc(32); for (let b = 0; b < 32; b++) { let acc = 0, xp = 1; for (let j = 0; j < T; j++) { acc ^= mul(coef[j][b], xp); xp = mul(xp, x); } out[b] = acc; } return out.toString('hex'); };
  const acc = { nexoId: o, n: N, t: T, contacts: [], nodes: {}, identity: '{}' };
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', K, iv);
  c.setAAD(Buffer.from('NEXO-FENIX|v1|' + o + '|' + EP));
  const ct = Buffer.concat([c.update(JSON.stringify(acc)), c.final(), c.getAuthTag()]);
  const blob = Buffer.concat([iv, ct]).toString('base64');
  let restored = [];
  fx._restore = async (a, k, shares, ep) => { restored.push({ a, k: Buffer.from(k).toString('hex'), shares, ep }); };
  fx.recovery = { rid: 'r1', pieces: {}, asked: {}, done: false, timer: null };
  const piece = (idx, bad) => ({ o, idx, share: bad ? crypto.randomBytes(32).toString('hex') : share(idx), blob, ep: EP, n: N, t: T, ...(idx === 2 ? { kb: KBT.toString('hex') } : {}) });
  await fx._onRecoveryPiece(piece(1, true), 'nxguard001');
  await fx._onRecoveryPiece(piece(2), 'nxguard002');
  await fx._onRecoveryPiece(piece(3), 'nxguard003');
  r.p1_tres_con_uno_malo_espera = restored.length === 0 && !fx.recovery.done;
  await fx._onRecoveryPiece(piece(4), 'nxguard004');
  r.p2_con_el_cuarto_se_recupera = restored.length === 1 && fx.recovery.done === true;
  const got = restored[0] || {};
  r.p3_llave_buena = got.k === K.toString('hex') && got.ep === EP && got.a && got.a.nexoId === o;
  r.p3_trozos_buenos = !!got.shares && got.shares.length === N && got.shares.every((s, i) => s === share(i + 1));
  await fx._onRecoveryPiece(piece(5), 'nxguard005');
  r.p4_una_sola_vez = restored.length === 1;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = Object.keys(r).filter((k) => /^p\d_/.test(k)).every((k) => r[k] === true) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FENIXPIEZAS ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
