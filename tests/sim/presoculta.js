// F1 E3 (B28, 20-12; diseño APR revisora 9a8e719, CONF validador pendiente): aviso de presencia NET con la app OCULTA.
// Causa: _presTick sale con la app oculta → nadie publica el aviso y a los 300 s el par nos da por «no oído» por NET. Arreglo: NetBg
// (nativo, FGS) publica el MISMO sobre firmado con una SUBLLAVE de presencia (Keystore) certificada una vez por la identidad:
//   cert = firma identidad sobre 'nexo-pres-sub|v1|' + nx + '|' + sub + '|' + desde + '|' + hasta   (CONF validador n1)
//   is2  = firma subllave sobre el MISMO texto que «is» ('NEXO-PRES-ID-v1|' + w + '|' + pub + '|' + txt)  (n3); cuerpo v:0, bg:1 (n4)
// Lo que prueba (receptor, _presSigOk, el ÚNICO que acepta cert/is2):
//  P1 aviso bg con sub+cert+is2 válidos, de quien ya firma (peerPi) → se cree (presSig, presT), presV falso   [ROJA hoy: solo conoce «is»]
//  P2 cert firmado por OTRA identidad → no         P3 cert vencido → no         P4 is2 de otra subllave → no
//  P5 hasta − desde > 7 días → no                  P5b cert de OTRO nx (de otro contacto) → no
//  P6 la firma de la SUBLLAVE puesta como «is» → no; la del cert como «is» → no
//  P8 n2 rollback: tras ver un cert con desde D, uno con desde < D → no;  P9 n2 Fénix: cert de la identidad anterior → no
//  P10 n4: 10 min de avisos bg → alcanza sigue true y presV falso
//  P11 único consumidor: «cert»/«is2» solo aparecen en net_pres.js dentro de _presSigOk
//  P12 r2: aviso bg no se entrega como saludo · P13 r1: contacto borrado → presK nueva al nativo ya · P14 r3: sin identidad → borra config nativa · P15 r3′: lo mismo por _bgConfig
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
    const fs = require('fs'), { buildDir } = require('./srcmod');
    const D = path.join(__dirname, '.deps/node_modules/@noble');
    const { p256 } = await import(path.join(D, 'curves/nist.js')); const { schnorr } = await import(path.join(D, 'curves/secp256k1.js'));
    const { hmac } = await import(path.join(D, 'hashes/hmac.js')); const { sha256 } = await import(path.join(D, 'hashes/sha2.js'));
    const hx = (u) => Buffer.from(u).toString('hex'), b64 = (u) => Buffer.from(u).toString('base64'), enc = (s) => new TextEncoder().encode(s);
    const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, PW = 6 * 3600000;
    const rnd = () => (p256.utils.randomSecretKey ? p256.utils.randomSecretKey() : p256.utils.randomPrivateKey());
    const sign = (sk, s) => b64(p256.sign(enc(s), sk, { prehash: true, format: 'compact' }));
    const idSk = rnd(), idPub = p256.getPublicKey(idSk, false), otroSk = rnd();
    const raw = Buffer.alloc(32, 9);
    const mk = (pubId) => {
      const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
      net._saveState = noop; net.online = () => true; net.pairs.set(NX, {});
      net._netContacts = () => [{ nexoId: NX, publicKey: b64(pubId || idPub) }];
      const p = net._peer(NX); Object.assign(p, { presT: 0, presV: false, presSig: false, lastRx: 0 });
      net.state.peerPres = { [NX]: b64(raw) }; net.state.peerPi = { [NX]: 1 }; net.state.peerPresT = {};
      net._deliver = noop; net._presAuthors(net._netContacts()); return net;
    };
    // o: { certSk, desde, hasta, nx, subSk (firma is2), certSub (sub que va en el cert), comoIs: 'sub'|'cert', t }
    const aviso = async (net, o) => {
      const w = Math.floor(Date.now() / PW), sk = Buffer.from((BigInt('0x' + hx(hmac(sha256, raw, Buffer.from('pres|' + w)))) % (N - 1n) + 1n).toString(16).padStart(64, '0'), 'hex');
      const pub = hx(schnorr.getPublicKey(sk));
      const subSk = o.subSk || rnd(), sub = b64(p256.getPublicKey(o.certSub || subSk, false));
      const desde = o.desde || Date.now() - MIN, hasta = o.hasta || Date.now() + DIA;
      const certTxt = 'nexo-pres-sub|v1|' + (o.nx || NX) + '|' + sub + '|' + desde + '|' + hasta, cert = sign(o.certSk || idSk, certTxt);
      let txt = JSON.stringify({ t: o.t || Date.now(), v: 0, bg: 1, pv: 2, w: 0, sub, cert, desde, hasta });
      if (o.comoIs === 'sub') txt = txt.slice(0, -1) + ',"is":"' + sign(subSk, 'NEXO-PRES-ID-v1|' + w + '|' + pub + '|' + txt) + '"}';
      else if (o.comoIs === 'cert') txt = txt.slice(0, -1) + ',"is":"' + cert + '"}';
      else txt = txt.slice(0, -1) + ',"is2":"' + sign(subSk, 'NEXO-PRES-ID-v1|' + w + '|' + pub + '|' + txt) + '"}';
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: Buffer.from('NEXO-PRES|' + w) }, key, Buffer.from(txt)));
      await net._onPres({ id: 'x' + Math.random(), pubkey: pub, kind: 30078, created_at: Math.floor(Date.now() / 1000), tags: [['d', 'nx']], content: Buffer.concat([Buffer.from(iv), Buffer.from(ct)]).toString('base64') });
      return net.peers.get(NX);
    };
    const creido = (p) => p.presSig === true && p.presT > 0;
    const p1 = await aviso(mk(), {});
    ok('P1_subllave_certificada_se_cree', creido(p1) && p1.presV === false, 'presSig=' + p1.presSig + ' presT=' + p1.presT + ' presV=' + p1.presV);
    const p2 = await aviso(mk(), { certSk: otroSk });
    ok('P2_cert_de_otra_identidad_no', !creido(p2), 'presT=' + p2.presT);
    const p3 = await aviso(mk(), { hasta: Date.now() - MIN });
    ok('P3_cert_vencido_no', !creido(p3), 'presT=' + p3.presT);
    const p4 = await aviso(mk(), { certSub: rnd() });
    ok('P4_is2_de_otra_subllave_no', !creido(p4), 'presT=' + p4.presT);
    const p5 = await aviso(mk(), { desde: Date.now() - MIN, hasta: Date.now() + 7 * DIA });
    ok('P5_cert_de_mas_de_7_dias_no', !creido(p5), 'presT=' + p5.presT);
    const p5b = await aviso(mk(), { nx: 'nxcccccccc' });
    ok('P5b_cert_de_otro_nx_no', !creido(p5b), 'presT=' + p5b.presT);
    { const net = mk(), subSk = rnd(), t0 = Date.now() - 5000;
      await aviso(net, { subSk, desde: Date.now() - 10 * MIN, t: t0 });
      const p8 = await aviso(net, { desde: Date.now() - 20 * MIN, t: t0 + 1000 });
      ok('P8_rollback_cert_mas_viejo_no', p8.presT === t0, 'presT=' + p8.presT + ' t0=' + t0); }
    { const nuevoSk = rnd(), net = mk(p256.getPublicKey(nuevoSk, false));
      const p9 = await aviso(net, {}); // cert firmado con la identidad ANTERIOR (idSk) tras Fénix
      ok('P9_fenix_cert_identidad_anterior_no', !creido(p9), 'presT=' + p9.presT); }
    { const net = mk(), t0 = Date.now() - 10 * MIN; let pe;
      for (let i = 0; i <= 6; i++) pe = await aviso(net, { t: t0 + i * 100000 });
      pe.lastRx = Date.now() - 11 * MIN; pe.fcmToken = 'F'.repeat(40);
      const al = typeof net.alcanza === 'function' ? !!net.alcanza(NX) : null;
      ok('P10_bg_10_min_alcanza_y_no_a_la_vista', al === true && pe.presV === false, 'alcanza=' + al + ' presV=' + pe.presV); }
    { const src = fs.readFileSync(path.join(buildDir, 'src', 'net', 'net_pres.js'), 'utf8');
      const ini = src.indexOf('_presSigOk('), fin = src.indexOf('\n  },', ini), fuera = src.slice(0, ini) + src.slice(fin);
      ok('P11_cert_is2_solo_en_presSigOk', ini > 0 && /is2/.test(src.slice(ini, fin)) && !/\bis2\b|\.cert\b/.test(fuera), 'ini=' + ini); }
    // P12 (CAMBIOS r2): el aviso bg lo arma el nativo SIN los campos del saludo → no se entrega como saludo (borraría gw, pk, lr… del par);
    // solo renueva presT/presBgT
    { const net = mk(); let entregas = 0; net._deliver = () => { entregas++; };
      const pe = await aviso(net, {});
      ok('P12_aviso_bg_no_se_entrega_como_saludo', entregas === 0 && pe.presT > 0 && pe.presBgT > 0, 'entregas=' + entregas + ' presT=' + pe.presT + ' bgT=' + pe.presBgT); }
    // P13 (CAMBIOS r1): contacto borrado con la app oculta → el nativo recibe la presK NUEVA en ese mismo evento (no hasta 30 min después)
    { const ls = {}, oadd = global.window.addEventListener;
      global.window.addEventListener = (t, f) => { ls[t] = f; };
      const net = mk(); net._presEv = false; net._presInit(); global.window.addEventListener = oadd;
      const vieja = net._presKey().b64; net._presBgAt = Date.now(); let conK = null;
      net._presBgSync = async function () { conK = this.state.presK; };
      if (ls['nexo:ble:contactRemoved']) ls['nexo:ble:contactRemoved']({ detail: { nexoId: NX } });
      await new Promise((res) => setTimeout(res, 0));
      ok('P13_contacto_borrado_reenvia_presK_nueva', !!conK && conK !== vieja && net._presBgAt === 0, 'conK=' + !!conK + ' cambio=' + (conK !== vieja) + ' at=' + net._presBgAt); }
    // P14 (CAMBIOS r3): sin identidad (cuenta borrada/movida, Fénix a medias) la app BORRA la config del nativo (no sigue publicando)
    { const net = mk(), llam = []; const ocap = global.window.Capacitor;
      global.window.Capacitor = { Plugins: { NexoBLE: { netBgPres: async (o) => { llam.push(o); return { sub: 'S' }; } } } };
      net.state.presSub = { nx: 'nxa0000001', idp: 'X', sub: 'S', desde: 1, hasta: Date.now() + 3 * DIA, cert: 'C' };
      try { await net._presBgSync(); } finally { global.window.Capacitor = ocap; }
      ok('P14_sin_identidad_borra_config_nativa', llam.some((o) => o && o.borrar === true) && !llam.some((o) => o && o.presK), JSON.stringify(llam).slice(0, 200)); }
    // P15 (CAMBIOS r3′ validador): por el camino REAL (_bgConfig, que sale antes si no hay identidad) el nativo también se borra
    { const net = mk(), llam = []; const ocap = global.window.Capacitor;
      global.window.Capacitor = { Plugins: { NexoBLE: { netBgPres: async (o) => { llam.push(o); return { sub: 'S' }; }, netBgConfig: async () => ({}) } } };
      net.state.presSub = { nx: 'nxa0000001', idp: 'X', sub: 'S', desde: 1, hasta: Date.now() + 3 * DIA, cert: 'C' };
      net.me = () => null;
      try { await net._bgConfig(); await new Promise((r) => setTimeout(r, 20)); } finally { global.window.Capacitor = ocap; }
      ok('P15_bgConfig_sin_identidad_borra_config_nativa', llam.some((o) => o && o.borrar === true), JSON.stringify(llam).slice(0, 200)); }
    // P16 (CAMBIOS r3′ c2 revisora): camino Fénix: la identidad cambió (mismo nx, otra idp) y _bgConfig (lo llama Fénix) re-sincroniza:
    // el nativo BORRA lo certificado con la identidad vieja ANTES de recibir la config nueva (net_presbg.js:29), y la nueva lleva cert nuevo
    { if (!global.window.crypto || !global.window.crypto.subtle) global.window.crypto = require('crypto').webcrypto;
      const E = await importSrc('vault/e2e_crypto.js'); await E.initE2E();
      for (let i = 0; i < 50 && !E.e2eMyPublicKey(); i++) await new Promise((r) => setTimeout(r, 20));
      const net = mk(), llam = []; const ocap = global.window.Capacitor;
      global.window.Capacitor = { Plugins: { NexoBLE: { netBgPres: async (o) => { llam.push(o); return { sub: 'S' }; }, netBgConfig: async () => ({}) } } };
      net.state.presSub = { nx: 'nxa0000001', idp: 'IDP_VIEJA', sub: 'S', desde: 1, hasta: Date.now() + 3 * DIA, cert: 'C_VIEJO' };
      try { await net._bgConfig(); await new Promise((r) => setTimeout(r, 50)); } finally { global.window.Capacitor = ocap; }
      const ib = llam.findIndex((o) => o && o.borrar === true), ik = llam.findIndex((o) => o && o.presK);
      ok('P16_fenix_identidad_nueva_borra_antes_de_config_nueva', !!E.e2eMyPublicKey() && ib >= 0 && ik > ib && llam[ik].cert !== 'C_VIEJO' && net.state.presSub.idp === E.e2eMyPublicKey(),
        'pub=' + !!E.e2eMyPublicKey() + ' me=' + (net.me && net.me()) + ' ib=' + ib + ' ik=' + ik + ' ' + JSON.stringify(llam).slice(0, 200)); }
    const p6a = await aviso(mk(), { comoIs: 'sub' });
    ok('P6_firma_de_subllave_como_identidad_no', !creido(p6a), 'presT=' + p6a.presT);
    const p6b = await aviso(mk(), { comoIs: 'cert' });
    ok('P6_firma_del_cert_como_is_no', !creido(p6b), 'presT=' + p6b.presT);
    // P7: app muerta: sin aviso ni nada que llegue, a los 300 s se deja de oír por NET (como hoy; no lo empeora)
    { const net = mk(); const p = net.peers.get(NX);
      p.lastRx = Date.now() - 200000; const a = net.oidoAhora(NX);
      p.lastRx = Date.now() - 301000; const b = net.oidoAhora(NX);
      ok('P7_app_muerta_no_oido_a_300_s', a === true && b === false, 'a200=' + a + ' a301=' + b); }
    // P17 (P5·S5 #13, CONF p1/p3): tras el corte del protocolo 1 (se decide AL RECIBIR), presencia sin firma o de un contacto sin clave
    // → descartada aunque nunca lo haya visto firmar; antes del corte, como antes; la firmada con su identidad vale tras el corte.
    { const W = 7, SP = 'ab'.repeat(32), txt = JSON.stringify({ t: Date.now(), v: 1, pv: 2, w: 0 });
      const firmado = txt.slice(0, -1) + ',"is":"' + sign(idSk, 'NEXO-PRES-ID-v1|' + W + '|' + SP + '|' + txt) + '"}';
      const sinPi = (pubId) => { const n = mk(pubId); n.state.peerPi = {}; return n; };
      const nSin = sinPi(); nSin._netContacts = () => [{ nexoId: NX }];
      global.window.NEXO_E1_CUTOFF = Date.now() - 1000;
      const d1 = sinPi()._presSigOk(NX, W, SP, txt), d2 = nSin._presSigOk(NX, W, SP, txt), d3 = sinPi()._presSigOk(NX, W, SP, firmado);
      global.window.NEXO_E1_CUTOFF = Date.now() + DIA;
      const a1 = sinPi()._presSigOk(NX, W, SP, txt), a2 = nSin._presSigOk(NX, W, SP, txt);
      delete global.window.NEXO_E1_CUTOFF;
      ok('P17_corte_sin_firma_descartada', d1 === false && d2 === false, 'sinFirma=' + d1 + ' sinClave=' + d2);
      ok('P17_corte_firmada_vale', d3 === true, 'firmada=' + d3);
      ok('P17_antes_del_corte_igual', a1 === true && a2 === true, 'sinFirma=' + a1 + ' sinClave=' + a2); }
  } catch (e) { fallos.push('error ' + (e && e.stack)); }
  console.log = olog; console.warn = owarn;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('PRESOCULTA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
