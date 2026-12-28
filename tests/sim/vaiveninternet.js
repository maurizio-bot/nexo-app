// F-236 (28-12, diagnóstico de un S23 con la 3968): entre dos teléfonos con buena red, el contacto aparecía y desaparecía «en línea por
// internet» sin parar. Con su app detrás, la parte nativa repite «sigo aquí, con la app detrás» (30 s después de irse y cada 100 s: NetBgPres) y
// cada uno se leía como si se acabara de IR; el siguiente mensaje o acuse suyo lo volvía a poner en línea.
// Dos teléfonos de la build, solo por internet (relés de prueba reales); el aviso del nativo se arma con la subllave que B certifica de verdad:
//  V1  B se va y sigue mandando con la app detrás: 4 avisos de su nativo por medio y A no lo da por ido ni una vez (irse sí lo ve, una vez);
//  V2  sigue siendo verdad que se fue: canReach false en cuanto lleva 150 s sin mandar nada, aunque su nativo siga avisando;
//  V3  B vuelve a la vista y Android congela su app al irse: el primer aviso que lo cuenta es el del nativo → A lo da por ido ya (< 5 s).
//  V4  se va diciéndolo y su app saluda una vez más desde detrás: el primer aviso de su nativo no la da por ida otra vez.
// Contraprueba: 3968 → V1 falla (4 caídas).
// Uso: node vaiveninternet.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { mundo, sleep } = require('./sim_base');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));

(async () => {
  const r = { prueba: 'vaiveninternet', build: path.basename(buildDir) };
  const W = await mundo(buildDir), { A, B } = await W.pareja();
  const netA = A.net, netB = B.net, deB = () => netA.peers.get(B.id) || {};
  const upAB = () => { netA.tick(); return !!deB().up; };
  const D = path.join(__dirname, '.deps/node_modules/@noble');
  const { p256 } = await import(path.join(D, 'curves/nist.js')), { schnorr } = await import(path.join(D, 'curves/secp256k1.js'));
  const { hmac } = await import(path.join(D, 'hashes/hmac.js')), { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
  const hx = (b) => Buffer.from(b).toString('hex'), b64 = (b) => Buffer.from(b).toString('base64');
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

  // El nativo de B: guarda la subllave y la certificación que la app de B le da (netBgPres) y publica lo mismo que NetBgPres.kt
  const subSk = p256.utils.randomSecretKey ? p256.utils.randomSecretKey() : p256.utils.randomPrivateKey();
  const sub = b64(p256.getPublicKey(subSk, false)); let cfg = null;
  B.win.Capacitor.Plugins.NexoBLE.netBgPres = async (o) => { if (o && o.cert) cfg = o; return { sub }; };
  netB._presBgAt = 0; await netB._presBgSync();
  r.certificada = !!(cfg && cfg.sub === sub);
  let fue = 0; // desde cuándo está detrás (NetBgPres.desde)
  const avisoNativo = async () => {
    const now = Date.now(), w = Math.floor(now / 21600000), raw = Buffer.from(cfg.presK, 'base64');
    const sk = Buffer.from((BigInt('0x' + hx(hmac(sha256, raw, Buffer.from('pres|' + w)))) % (N - 1n) + 1n).toString(16).padStart(64, '0'), 'hex');
    const pub = hx(schnorr.getPublicKey(sk));
    let txt = JSON.stringify({ t: now, v: 0, bg: 1, pv: 2, w: 1, sub: cfg.sub, cert: cfg.cert, desde: cfg.desde, hasta: cfg.hasta, ido: fue || now });
    txt = txt.slice(0, -1) + ',"is2":"' + b64(p256.sign(Buffer.from('NEXO-PRES-ID-v1|' + w + '|' + pub + '|' + txt), subSk, { prehash: true, format: 'compact' })) + '"}';
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('NEXO-PRES|' + w) }, key, Buffer.from(txt)));
    const ev = { pubkey: pub, created_at: Math.floor(now / 1000), kind: 30078, tags: [['d', 'nx'], ['expiration', String(Math.floor(now / 1000) + 1200)]], content: Buffer.concat([Buffer.from(iv), Buffer.from(ct)]).toString('base64') };
    const h = sha256(Buffer.from(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
    ev.id = hx(h); ev.sig = hx(schnorr.sign(h, sk));
    netB.relays.forEach((x) => { if (x.open) x.ws.send(JSON.stringify(['EVENT', ev])); });
    return await W.waitFor(() => deB().presT === now, 10000) !== null; // A lo recibió y lo creyó
  };
  const caidas = (k) => W.logs.slice(k).filter((l) => /\[A\].*ya no está en línea por internet/.test(l)).length;

  r.en_linea = await W.waitFor(upAB, 30000) !== null;
  await W.openChatWith(B, ['A', 'B']);
  const k0 = W.logs.length;
  B.setVis('hidden'); fue = Date.now();
  r.V1_se_fue = await W.waitFor(() => caidas(k0) === 1, 15000) !== null;
  r.V1_avisos = 0; r.V1_vueltas = 0;
  const habla = async (i) => { const antes = deB().presT || 0; W.sendText(B, 'sigo aquí ' + i); return W.waitFor(() => upAB() && deB().lastRx > antes, 15000); };
  await habla(0);
  const k1 = W.logs.length;
  for (let i = 1; i <= 4; i++) {
    W.reloj.saltar(i === 1 ? 30000 : 100000);
    if (await avisoNativo()) r.V1_avisos++;
    await sleep(1200);
    if (await habla(i) !== null) r.V1_vueltas++;
  }
  r.V1_caidas = caidas(k1);
  // V2: ya no manda nada (con el ✓✓ de lo último llegado: si no, lo reenvía y se le oye de verdad); su nativo sigue avisando
  await sleep(6000);
  W.reloj.saltar(100000); await avisoNativo(); W.reloj.saltar(60000);
  r.V2_aviso = await avisoNativo();
  r.V2_ido_s = await W.waitFor(() => !upAB() && !netA.canReach(B.id), 8000);
  // V3: vuelve y, al irse, su app no alcanza a decirlo
  B.setVis('visible');
  r.V3_vuelve = await W.waitFor(() => upAB() && deB().presV === true, 15000) !== null;
  await sleep(6000); // lo que se dicen al volver, terminado
  netB._presMeVoy = () => {}; B.setVis('hidden'); fue = Date.now(); W.reloj.saltar(31000); const k3 = W.logs.length;
  r.V3_aviso = await avisoNativo();
  r.V3_ido_s = await W.waitFor(() => caidas(k3) >= 1, 5000);

  // V4 (F-248): vuelve, se va diciéndolo y su app, aún viva detrás, saluda una vez más: el aviso del nativo a los 30 s no es otra ida
  delete netB._presMeVoy; B.setVis('visible');
  await W.waitFor(() => upAB() && deB().presV === true, 15000); await sleep(3000); W.reloj.saltar(40000); await sleep(3000); netB._hello(A.id, true); await W.waitFor(upAB, 15000); // F-87: abrir y cerrar en 30 s no avisa
  const k4 = W.logs.length; B.setVis('hidden'); fue = Date.now();
  r.V4_se_fue = await W.waitFor(() => caidas(k4) === 1, 15000) !== null;
  await sleep(1500); netB._hello(A.id, true);
  r.V4_saluda = await W.waitFor(() => upAB() && deB().appAt > fue, 15000) !== null;
  W.reloj.saltar(30000); const k5 = W.logs.length;
  r.V4_aviso = await avisoNativo(); await sleep(1500);
  r.V4_caidas = caidas(k5);

  const ok = r.V4_se_fue && r.V4_saluda && r.V4_aviso && r.V4_caidas === 0 && r.certificada && r.en_linea && r.V1_se_fue && r.V1_avisos === 4 && r.V1_vueltas === 4 && r.V1_caidas === 0 &&
    r.V2_aviso && r.V2_ido_s !== null && r.V3_vuelve && r.V3_aviso && r.V3_ido_s !== null;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('VAIVENINTERNET ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_vaiveninternet.txt'), W.logs.join('\n'));
  await W.fin();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('VAIVENINTERNET ' + JSON.stringify({ prueba: 'vaiveninternet', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
