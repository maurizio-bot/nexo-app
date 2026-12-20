// F1 E3 (B28, 20-12; diseño APR revisora 9a8e719, CONF validador pendiente): aviso de presencia NET con la app OCULTA.
// Causa: _presTick sale con la app oculta → nadie publica el aviso y a los 300 s el par nos da por «no oído» por NET. Arreglo: NetBg
// (nativo, FGS) publica el MISMO sobre firmado con una SUBLLAVE de presencia (Keystore) certificada una vez por la identidad:
//   cert = firma identidad sobre 'nexo-pres-sub|v1|' + sub + '|' + hasta ;  is2 = firma subllave sobre 'NEXO-PRES-SUB-v1|' + w + '|' + pub + '|' + txt
// Lo que prueba (receptor, _presSigOk, el ÚNICO que acepta cert/is2):
//  P1 aviso con sub+cert+hasta+is2 válidos, de quien ya firma (peerPi) → se cree (presSig, presT)            [ROJA hoy: solo conoce «is»]
//  P2 cert firmado por OTRA identidad → no                       P3 cert vencido (hasta < ahora) → no
//  P4 is2 de otra subllave (no la del cert) → no                  P5 hasta > 7 días → no (tope de vida del cert)
//  P6 separación de dominio: la firma de la SUBLLAVE puesta como «is» (identidad) → no; la firma del cert puesta como «is» → no
//  P7 app muerta (sin aviso): a los 300 s ya no se le oye por NET (oidoAhora falso), a los 200 s sí
// Uso: node presoculta.js
'use strict';
const path = require('path');
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'presoculta' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const noop = () => {};
  const NX = 'nxbbbbbbbb', MIN = 60000, DIA = 86400000;
  const store = {};
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  global.window = { NEXO_NET_RELAYS: [], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true, addEventListener: noop, dispatchEvent: () => true, localStorage: global.localStorage };
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  const olog = console.log, owarn = console.warn;
  console.log = noop; console.warn = noop;
  try {
    const { NetLink } = await importSrc('net/net_link.js');
    const D = path.join(__dirname, '.deps/node_modules/@noble');
    const { p256 } = await import(path.join(D, 'curves/nist.js')); const { schnorr } = await import(path.join(D, 'curves/secp256k1.js'));
    const { hmac } = await import(path.join(D, 'hashes/hmac.js')); const { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
    const hx = (u) => Buffer.from(u).toString('hex'), b64 = (u) => Buffer.from(u).toString('base64'), enc = (s) => new TextEncoder().encode(s);
    const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, PW = 6 * 3600000;
    const rnd = () => (p256.utils.randomSecretKey ? p256.utils.randomSecretKey() : p256.utils.randomPrivateKey());
    const sign = (sk, s) => b64(p256.sign(enc(s), sk, { prehash: true, format: 'compact' }));
    const idSk = rnd(), idPub = p256.getPublicKey(idSk, false), otroSk = rnd();
    const raw = Buffer.alloc(32, 9);
    const mk = () => {
      const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
      net._saveState = noop; net.online = () => true; net.pairs.set(NX, {});
      net._netContacts = () => [{ nexoId: NX, publicKey: b64(idPub) }];
      const p = net._peer(NX); Object.assign(p, { presT: 0, presV: false, presSig: false, lastRx: 0 });
      net.state.peerPres = { [NX]: b64(raw) }; net.state.peerPi = { [NX]: 1 }; net.state.peerPresT = {};
      net._deliver = noop; net._presAuthors(net._netContacts()); return net;
    };
    // o: { certSk, hasta, subSk (firma is2), certSub (sub que va en el cert), comoIs: 'sub'|'cert' }
    const aviso = async (net, o) => {
      const w = Math.floor(Date.now() / PW), sk = Buffer.from((BigInt('0x' + hx(hmac(sha256, raw, Buffer.from('pres|' + w)))) % (N - 1n) + 1n).toString(16).padStart(64, '0'), 'hex');
      const pub = hx(schnorr.getPublicKey(sk));
      const subSk = o.subSk || rnd(), sub = b64(p256.getPublicKey(o.certSub || subSk, false)), hasta = o.hasta || Date.now() + DIA;
      const certTxt = 'nexo-pres-sub|v1|' + sub + '|' + hasta, cert = sign(o.certSk || idSk, certTxt);
      let txt = JSON.stringify({ t: Date.now(), v: 1, pv: 2, w: 0, sub, cert, hasta });
      if (o.comoIs === 'sub') txt = txt.slice(0, -1) + ',"is":"' + sign(subSk, 'NEXO-PRES-ID-v1|' + w + '|' + pub + '|' + txt) + '"}';
      else if (o.comoIs === 'cert') txt = txt.slice(0, -1) + ',"is":"' + cert + '"}';
      else txt = txt.slice(0, -1) + ',"is2":"' + sign(subSk, 'NEXO-PRES-SUB-v1|' + w + '|' + pub + '|' + txt) + '"}';
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('NEXO-PRES|' + w) }, key, Buffer.from(txt)));
      await net._onPres({ id: 'x' + Math.random(), pubkey: pub, kind: 30078, created_at: Math.floor(Date.now() / 1000), tags: [['d', 'nx']], content: Buffer.concat([Buffer.from(iv), Buffer.from(ct)]).toString('base64') });
      return net.peers.get(NX);
    };
    const creido = (p) => p.presSig === true && p.presT > 0;
    const p1 = await aviso(mk(), {});
    ok('P1_subllave_certificada_se_cree', creido(p1), 'presSig=' + p1.presSig + ' presT=' + p1.presT);
    const p2 = await aviso(mk(), { certSk: otroSk });
    ok('P2_cert_de_otra_identidad_no', !creido(p2), 'presT=' + p2.presT);
    const p3 = await aviso(mk(), { hasta: Date.now() - MIN });
    ok('P3_cert_vencido_no', !creido(p3), 'presT=' + p3.presT);
    const p4 = await aviso(mk(), { certSub: rnd() });
    ok('P4_is2_de_otra_subllave_no', !creido(p4), 'presT=' + p4.presT);
    const p5 = await aviso(mk(), { hasta: Date.now() + 8 * DIA });
    ok('P5_cert_de_mas_de_7_dias_no', !creido(p5), 'presT=' + p5.presT);
    const p6a = await aviso(mk(), { comoIs: 'sub' });
    ok('P6_firma_de_subllave_como_identidad_no', !creido(p6a), 'presT=' + p6a.presT);
    const p6b = await aviso(mk(), { comoIs: 'cert' });
    ok('P6_firma_del_cert_como_is_no', !creido(p6b), 'presT=' + p6b.presT);
    // P7: app muerta: sin aviso ni nada que llegue, a los 300 s se deja de oír por NET (como hoy; no lo empeora)
    { const net = mk(); const p = net.peers.get(NX);
      p.lastRx = Date.now() - 200000; const a = net.oidoAhora(NX);
      p.lastRx = Date.now() - 301000; const b = net.oidoAhora(NX);
      ok('P7_app_muerta_no_oido_a_300_s', a === true && b === false, 'a200=' + a + ' a301=' + b); }
  } catch (e) { fallos.push('error ' + (e && e.stack)); }
  console.log = olog; console.warn = owarn;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('PRESOCULTA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
