// SEG-PQ1: renovación poscuántica DURANTE la conversación (src/vault/e2e_ratchet.js), sin la app: dos «teléfonos» en el mismo proceso.
// La «app» de la prueba hace lo que hará la de verdad: manda, por la sesión que toca, lo que el cifrado le pide (evento nexo:e2e:pqr).
// Uso: node ratchet_pq.js [semilla]   (RATCHET_ANTES=<e2e_ratchet.js de una versión publicada>: el caso 4 habla con ella de verdad)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), C = require('crypto');
const { pathToFileURL } = require('url');
const SRC = path.resolve(__dirname, '../../src/vault'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-pqr-'));
const ANTES = process.env.RATCHET_ANTES || '';
const stores = {}, eventos = {};
let current = null, copies = 0, desfase = 0;
const ahoraReal = Date.now; Date.now = () => ahoraReal() + desfase;
globalThis.window = {
  crypto: globalThis.crypto,
  dispatchEvent: (e) => { (eventos[current] = eventos[current] || []).push(e); return true; },
  Capacitor: { Plugins: { get NexoBLE() {
    const st = stores[current];
    return {
      loadFromFile: async ({ filename }) => (filename in st ? { exists: true, content: st[filename] } : { exists: false }),
      saveToFile: async ({ filename, content }) => { st[filename] = content; return { success: true }; },
    };
  } } },
};
const di = console.log; console.log = () => {}; console.warn = () => {};
async function phone(name) {
  stores[name] = stores[name] || {}; eventos[name] = [];
  const dir = path.join(tmp, name + '-' + (++copies)); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'e2e_crypto.mjs'), fs.readFileSync(path.join(SRC, 'e2e_crypto.js'), 'utf8').replace(/'(\.\.\/[^']+\.js)'/g, (_, f) => "'" + pathToFileURL(path.join(SRC, f)).href + "'"));
  fs.writeFileSync(path.join(dir, 'e2e_ratchet.mjs'), fs.readFileSync(ANTES && /^VIEJO/.test(name) ? ANTES : path.join(SRC, 'e2e_ratchet.js'), 'utf8').replace("'./e2e_crypto.js'", "'./e2e_crypto.mjs'")
    .replace("'@noble/post-quantum/ml-kem.js'", "'" + pathToFileURL(path.join(__dirname, '.deps/node_modules/@noble/post-quantum/ml-kem.js')).href + "'"));
  const m = await import(pathToFileURL(path.join(dir, 'e2e_ratchet.mjs')).href), c = await import(pathToFileURL(path.join(dir, 'e2e_crypto.mjs')).href);
  const p = { name, nx: 'nx' + name.toLowerCase(), m, c };
  p.run = async (fn) => { current = name; try { return await fn(m, c); } finally { current = null; } };
  await p.run((m) => m.ratchetInit());
  p.ik = await p.run((m, c) => c.e2eMyPublicKey());
  p.bundle = await p.run((m) => m.ratchetMyBundle());
  return p;
}
const ad = (a, b, id) => a.nx + '|' + b.nx + '|' + id;
const enc = (a, b, t, id) => a.run((m) => m.ratchetEncryptText(b.nx, b.ik, t, ad(a, b, id)));
const dec = async (b, a, pk, id) => { try { return await b.run((m) => m.ratchetDecryptText(a.nx, pk, ad(a, b, id))); } catch (e) { return { err: e.code || e.message }; } };
const est = (p) => JSON.parse(stores[p.name]['nexo_ratchet.json']);
const ses = (p, q) => est(p).sessions[q.nx][0];
const cab = (pk) => pk.split(':')[1].split('.');
let nId = 0;
// Lo que el cifrado pidió mandar (sin mandarlo): textos ocultos
const pide = (p) => { const l = eventos[p.name].filter((e) => e.type === 'nexo:e2e:pqr').map((e) => e.detail); eventos[p.name] = []; return l; };
// La app: manda lo pedido y entrega, hasta que nadie pide nada
async function servicio(A, B, quitar) {
  let v = 0;
  for (let i = 0; i < 12; i++) {
    let algo = false;
    for (const [a, b] of [[A, B], [B, A]]) for (const d of pide(a)) {
      const t = JSON.stringify(d.msg); if (quitar && quitar(d.msg, a)) continue;
      const id = 'q' + (++nId), pk = await enc(a, b, t, id); algo = true; v++;
      const r = await dec(b, a, pk, id); if (r.text !== t) throw new Error('oculto sin abrir: ' + JSON.stringify(r).slice(0, 200));
    }
    if (!algo) return v;
  }
  throw new Error('la renovación no se para sola');
}
async function charla(A, B, n, quitar) {
  for (let i = 0; i < n; i++) {
    const [a, b] = i % 2 ? [B, A] : [A, B], id = 'c' + (++nId), t = 'texto ' + id, pk = await enc(a, b, t, id), r = await dec(b, a, pk, id);
    if (r.text !== t) throw new Error('charla rota en ' + i + ': ' + JSON.stringify(r));
    await servicio(A, B, quitar);
  }
}
const pareja = async (x, y) => {
  const A = await phone(x), B = await phone(y);
  await A.run((m) => m.ratchetNotePeerBundle(B.nx, B.bundle)); await B.run((m) => m.ratchetNotePeerBundle(A.nx, A.bundle));
  return [A, B];
};
const res = []; const check = (n, ok, d) => { res.push(!!ok); di((ok ? 'OK   ' : 'FALLO') + ' ' + n + (d ? ' — ' + d : '')); };

// ---- el que robó un estado y rompe TODOS los DH de después (el ordenador cuántico) ----
const hkdf = (ikm, sal, info, n) => Buffer.from(C.hkdfSync('sha256', ikm, sal, info, n)), hm = (k, d) => C.createHmac('sha256', k).update(d).digest();
const b64 = (s) => Buffer.from(s, 'base64');
function dh(jwk, pub) { const e = C.createECDH('prime256v1'); e.setPrivateKey(Buffer.from(jwk.d, 'base64url')); return e.computeSecret(b64(pub)); }
function abre(ck, n, desde, pk, s, a) {
  for (let i = desde; i < n; i++) ck = hm(ck, Buffer.from([2]));
  const o = hkdf(hm(ck, Buffer.from([1])), Buffer.alloc(32), 'NEXO-MK-v2', 44), ct = b64(pk.split(':')[2]);
  const d = C.createDecipheriv('aes-256-gcm', o.subarray(0, 32), o.subarray(32)); d.setAAD(Buffer.from('NEXO2|' + s.ad + '|' + pk.split(':')[1] + '|' + a)); d.setAuthTag(ct.subarray(-16));
  try { return Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]).toString('utf8'); } catch (e) { return null; }
}

(async () => {
  // 1. Robo del estado de B tras 10 mensajes; el ladrón conoce además todas las claves DH de después
  {
    const [A, B] = await pareja('A', 'B');
    await charla(A, B, 10);
    const robo = ses(B, A); let rks = [b64(robo.rk)], dhr = robo.dhr, priv = robo.dhs.priv, leidos = 0, ultimo = null;
    for (let i = 0; i < 70; i++) {
      // A escribe, el ladrón lo tiene grabado; B lo lee y su privada nueva «se rompe»
      const id = 'x' + i, t = 'secreto ' + i, pk = await enc(A, B, t, id), h = cab(pk);
      let ck = null, sig = [];
      if (h[0] !== dhr) for (const rk of rks) for (const et of ['NEXO-RK-v2', 'NEXO-RK-PQ-v1']) { const o = hkdf(dh(priv, h[0]), rk, et, 64); sig.push([o.subarray(0, 32), o.subarray(32)]); }
      ultimo = null;
      for (const [, k] of sig) { const x = abre(k, +h[2], 0, pk, robo, ad(A, B, id)); if (x && x.startsWith(t)) { ultimo = i; leidos++; ck = k; break; } }
      const r = await dec(B, A, pk, id); if (r.text !== t) throw new Error('1: B no lee');
      const s = ses(B, A); priv = s.dhs.priv; dhr = s.dhr;
      const base = ck ? sig.filter((x) => x[1] === ck) : sig;
      rks = base.slice(0, 4).map((x) => hkdf(dh(priv, dhr), x[0], 'NEXO-RK-v2', 64).subarray(0, 32));
      const pb = await enc(B, A, 'sí', 'y' + i); await dec(A, B, pb, 'y' + i);
      await servicioLadron(A, B, (p) => { priv = p; });
    }
    // lo oculto también lo lee el ladrón: aquí basta con que siga el paso de raíz (ver servicioLadron)
    async function servicioLadron(A, B) {
      for (let v = 0; v < 6; v++) {
        let algo = false;
        for (const [a, b] of [[A, B], [B, A]]) for (const d of pide(a)) {
          algo = true; const id = 'q' + (++nId), pk = await enc(a, b, JSON.stringify(d.msg), id), h = cab(pk);
          if (b === B && h[0] !== dhr) rks = rks.flatMap((rk) => ['NEXO-RK-v2', 'NEXO-RK-PQ-v1'].map((et) => hkdf(dh(priv, h[0]), rk, et, 64).subarray(0, 32)));
          const antes = dhr, r = await dec(b, a, pk, id); if (!r.text) throw new Error('1: oculto');
          const s = ses(B, A); if (b === B && s.dhr !== antes) { priv = s.dhs.priv; dhr = s.dhr; rks = rks.slice(0, 8).map((rk) => hkdf(dh(priv, dhr), rk, 'NEXO-RK-v2', 64).subarray(0, 32)); }
        }
        if (!algo) return;
      }
    }
    check('1a el ladrón lee lo de antes de la renovación (la prueba ataca de verdad)', leidos >= 10, 'leídos ' + leidos + ' de 70');
    check('1b tras una época ya no lee nada, aunque rompa todos los DH', ultimo === null, 'último leído: ' + ultimo);
    check('1c la época quedó hecha en los dos', ((ses(A, B).q || {}).e || 0) >= 1 && (ses(B, A).q || {}).e === (ses(A, B).q || {}).e, JSON.stringify([ses(A, B).q, ses(B, A).q]).slice(0, 200));
    check('1d usados y borrados: ni semilla, ni moneda, ni secreto', !['sem', 'm', 'S', 'h'].some((k) => (ses(A, B).q || { [k]: 1 })[k] || (ses(B, A).q || { [k]: 1 })[k]));
  }
  await require('./ratchet_pq_casos.js')({ phone, pareja, enc, dec, ses, est, cab, ANTES, pide, servicio, charla, check, stores, eventos, ad, adelanta: (ms) => { desfase += ms; }, C, semilla: Number(process.argv[2]) || 7 });
  const mal = res.filter((x) => !x).length;
  di('RESULTADO ' + (mal ? 'FALLO ' + mal + ' de ' + res.length : 'OK ' + res.length + ' comprobaciones'));
  fs.rmSync(tmp, { recursive: true, force: true }); process.exit(mal ? 1 : 0);
})().catch((e) => { di('ERROR', e && e.stack); process.exit(2); });
