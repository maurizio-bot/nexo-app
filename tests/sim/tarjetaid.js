// F-222 (dueño 27-12): «cuando yo busco a alguien por su ID, cuando me aparece la tarjeta ya tiene que venir con el nombre y la foto… el ID ya no
// debe de aparecer». Chromium real a 360 px, teléfonos con la app entera y relés de mentira; se escribe y se toca como una persona.
//  T1 al buscar un ID sale quién es (foto, nombre, últimos 4 dígitos y un pedazo del correo) SIN haber mandado nada; el ID no sale en la tarjeta
//  T2 «Enviar solicitud» la manda; en mi lista sale con su nombre y su foto · T3 con el teléfono del otro apagado se dice, y se puede mandar igual:
//     la fila dice «Alguien nuevo» (el ID, solo al tocarla) y, cuando el otro enciende, cambia sola al nombre y la foto
//  T4 a quien tiene bloqueado no le contesta · T5 no vale una respuesta de otra clave, de otra pregunta, cambiada, repetida o sin sellar
//  T6 nunca salen el número ni el correo completos, y lo vacío no sale · T7 frenos: la misma pregunta una vez; muchas seguidas esperan
//  T12 a la parte nativa (que contesta con la app cerrada: NetBgFichaTest.kt) se le da lo mío ya en pedazos, con permiso firmado, y se renueva al cambiar
//  T8 una solicitud sin nombre tampoco enseña el ID · T9 con «en línea» apagado no contesta al momento · T10 toque de 44 px y nada se sale
// Uso: node tarjetaid.js <dir_build>   (BUSCA_SHOTS=<carpeta>: capturas)
'use strict';
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), shots = process.env.BUSCA_SHOTS || '';
const r = {}, fallos = [], ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 300))); };
const ID = /NX[0-9A-Z]{8}/i, logs = [];

(async () => {
  const browser = await PW.chromium.launch(), r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  const RELAYS = [await r1.start(), await r2.start()], radio = new Radio();
  const nat = (n, i) => { const x = new NativePhone(n, 'AA:AA:AA:AA:AA:0' + i, { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true, wifi: 'red' + n }); radio.add(x); x.load(); return x; };
  const abre = async (n, x, nombre) => {
    const br = { newPage: async (o) => { const p = await browser.newPage(o); await p.addInitScript((l) => { window.NEXO_NET_RELAYS = l; }, RELAYS); return p; } };
    const ph = await bootPhone(br, n, x, path.join(buildDir, 'dist'), { phone: true, logs, seedName: nombre, lang: 'es' }); ph.P = ph.page; ph.P.setDefaultTimeout(5000);
    ph.id = (await ph.P.evaluate(() => window.bleInterface.localNexoId)).toUpperCase(); ph.nx = ph.id.toLowerCase(); return ph;
  };
  const hay = async (p, fn, a, ms) => { const t0 = Date.now(); for (;;) { const v = await p.P.evaluate(fn, a).catch(() => 0); if (v) return v; if (Date.now() - t0 > (ms || 12000)) return null; await sleep(60); } };
  const toca = (p, s) => p.P.evaluate((x) => { const e = document.querySelector(x); if (!e || e.disabled) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, s);
  const foto = async (p, f) => { if (shots) { await sleep(500); await p.P.screenshot({ path: path.join(shots, f + '.png') }); } };
  const lee = (p, k) => p.P.evaluate((x) => window.bleInterface._reqStore(x), k), online = (p) => hay(p, () => window.bleInterface.net && window.bleInterface.net.online(), null, 20000);
  const busca = async (p, id) => { await p.P.evaluate(() => { if (!document.querySelector('#ble-panel').classList.contains('active')) document.querySelector('#ble-fab-btn').click(); }); await p.P.evaluate((v) => { const i = document.querySelector('#ble-addid-input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, id); return toca(p, '#ble-addid-btn'); };
  const tarjeta = (p, ms) => hay(p, () => { const c = document.querySelector('#nx-id-sale .nx-bg-p'); return c && c.textContent; }, null, ms), nada = (p, ms) => hay(p, () => { const c = document.querySelector('#nx-id-sale .nx-bg-nada'); return c && c.textContent; }, null, ms);
  const cierraPanel = (p) => p.P.evaluate(() => { if (document.querySelector('#ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const fila = (p, id) => p.P.evaluate((x) => { window.bleInterface.renderContactsList(); const f = document.querySelector('.nx-enviada[data-id="' + x + '"]'); return f && { t: f.textContent, img: !!f.querySelector('.nx-person-av img') }; }, id);
  // Mi foto, por donde se pone: Perfil → «cambiar foto» (el recorte, ya hecho)
  const pinta = async (p, tono) => {
    const jpg = await p.P.evaluate((h) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = 'hsl(' + h + ' 70% 45%)'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#fde68a'; x.beginPath(); x.arc(128, 104, 54, 0, 7); x.fill(); x.beginPath(); x.arc(128, 264, 96, 0, 7); x.fill(); const d = c.toDataURL('image/jpeg', 0.85); window.NEXO_makeAvatar = () => d; document.querySelector('.ble-nav-item[data-tab="profile"]').click(); return d.split(',')[1]; }, tono);
    await hay(p, () => document.querySelector('#nexo-av-pick')); const [ch] = await Promise.all([p.P.waitForEvent('filechooser'), toca(p, '#nexo-av-pick')]); await ch.setFiles({ name: 'yo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
    const ya = await hay(p, () => window.NEXO_avatarOf('me')); await p.P.evaluate(() => { for (let i = 0; i < 3; i++) window.__nexoHandleBack(); }); return !!ya;
  };
  try {
    const nat0 = (x) => { const p0 = x.plugin.bind(x), k = require('crypto').createECDH('prime256v1'); x.rk = k.generateKeys('base64'); x.pon = []; x.cola = []; x.plugin = () => Object.assign(p0(), { ficha: async (o) => { if (o.que === 'llave') return { rk: x.rk }; if (o.que === 'encola') { x.cola.push(o); return { ok: true }; } x.pon.push(o); return { ok: true }; } }); return x; };
    const nA = nat('A', 1), nB = nat0(nat('B', 2)), nC = nat0(nat('C', 3)), nD = nat('D', 4);
    const [A, B, C0, D] = await Promise.all([abre('A', nA, 'Ana'), abre('B', nB, 'Beto Ruiz'), abre('C', nC, 'Carla Soto'), abre('D', nD, 'Dani')]); let C = C0;
    ok('T0_en_internet', (await Promise.all([A, B, C, D].map(online))).every(Boolean));
    await Promise.all([pinta(B, 14), pinta(C, 200)]);
    await B.P.evaluate(() => window.NEXO_setMyProfile({ phone: '+525512345678', email: 'beto.ruiz@gmail.com' })); await sleep(700);

    // T1
    await busca(A, B.id); const t1 = await tarjeta(A);
    ok('T1_quien_es', !!t1 && /Beto Ruiz/.test(t1) && /Termina en 56 78/.test(t1) && /be…/.test(t1), t1); ok('T1_foto', !!(await hay(A, () => document.querySelector('#nx-id-sale .nx-bg-p .nx-person-av img'), null, 3000)));
    ok('T1_sin_id', !!t1 && !ID.test(t1), t1); await sleep(600); ok('T1_sin_mandar', (await lee(B, 'nexo_req_in')).length === 0 && (await lee(A, 'nexo_req_out')).length === 0);
    const mal = () => A.P.evaluate(() => { const m = []; document.querySelectorAll('#nx-id-sale *').forEach((e) => { const b = e.getBoundingClientRect(); if (!b.width) return; if (b.left < -0.5 || b.right > 360.5) m.push('se sale ' + e.className); if (e.tagName === 'BUTTON' && b.height < 43.5) m.push('toque ' + e.className); }); return m; });
    const m1 = await mal(); await foto(A, '1_tarjeta');
    ok('T6_nada_completo', !/5512345678|512345|beto\.ruiz|gmail/.test(await A.P.evaluate(() => JSON.stringify(localStorage) + document.body.textContent)));

    // T2
    await toca(A, '#nx-id-sale .nx-bg-manda'); ok('T2_llega', !!(await hay(B, (x) => window.bleInterface._reqStore('nexo_req_in').some((q) => q.id === x && q.name === 'Ana' && q.sg), A.nx)), await lee(B, 'nexo_req_in'));
    ok('T2_boton', !!(await hay(A, () => { const b = document.querySelector('#nx-id-sale .nx-bg-manda'); return b && b.disabled && /enviada/.test(b.textContent); }))); await cierraPanel(A);
    await sleep(300); const f2 = await fila(A, B.nx); ok('T2_fila', !!f2 && /Beto Ruiz/.test(f2.t) && !ID.test(f2.t), f2); ok('T2_fila_foto', !!(await hay(A, (x) => { const i = document.querySelector('.nx-enviada[data-id="' + x + '"] .nx-person-av img'), b = i && i.getBoundingClientRect(); return b && b.width > 20 && b.width < 60; }, B.nx, 3000)));

    // T3: Carla, apagada
    await C.P.close(); nC.listeners = new Map(); await busca(A, C.id); const t3 = await nada(A, 20000); ok('T3_lo_dice', !!t3 && /Todavía no hay respuesta/.test(t3) && !ID.test(t3), t3); const m3 = await mal(); await foto(A, '2_no_contesta');
    ok('T3_mandar_igual', await toca(A, '#nx-id-sale .nx-bg-manda') === true); ok('T3_sale', !!(await hay(A, (x) => window.bleInterface._reqStore('nexo_req_out').some((q) => q.id === x), C.nx))); await sleep(500); await cierraPanel(A);
    const f3 = await fila(A, C.nx); ok('T3_silueta', await A.P.evaluate((x) => { const s = document.querySelector('.nx-enviada[data-id="' + x + '"] .nx-person-av svg'); return !!s && s.getBoundingClientRect().width > 15; }, C.nx)); ok('T3_alguien_nuevo', !!f3 && /Alguien nuevo/.test(f3.t) && !ID.test(f3.t), f3); await foto(A, '3_esperando_sin_nombre');
    await toca(A, '.nx-enviada[data-id="' + C.nx + '"]'); ok('T3_id_en_su_ficha', !!(await hay(A, (x) => { const e = document.querySelector('#nx-env-ficha'); return e && e.textContent.indexOf(x) >= 0; }, C.id, 3000))); await toca(A, '#nx-env-ficha button');
    C = await abre('C', nC, 'Carla Soto'); await online(C);
    ok('T3_cambia_sola', !!(await hay(A, (x) => { const f = document.querySelector('.nx-enviada[data-id="' + x + '"]'); return f && /Carla Soto/.test(f.textContent) && f.querySelector('.nx-person-av img') && f.querySelector('.nx-person-av img').getBoundingClientRect().width < 60; }, C.nx, 25000)), await fila(A, C.nx)); await foto(A, '4_esperando_con_nombre');
    const c3 = await A.P.evaluate((x) => JSON.stringify(JSON.parse(localStorage.getItem('nexo_fichas') || '[]').filter((q) => q.id === x)), C.nx); ok('T6_vacio_no_sale', c3.length > 10 && !/"(tel|co)":"[^"]/.test(c3), c3.slice(0, 120));

    // T4 y T9
    await D.P.evaluate((x) => localStorage.setItem('nexo_blocked', JSON.stringify({ [x]: Date.now() })), B.nx); await D.P.reload(); await hay(D, () => window.NEXO && window.NEXO.initialized && window.bleInterface); await online(D);
    await busca(B, D.id); ok('T4_bloqueado', !!(await nada(B, 20000)) && !(await tarjeta(B, 1500))); await cierraPanel(B);
    await C.P.evaluate(() => localStorage.setItem('nexo_presencia', '0')); await busca(D, C.id); ok('T9_sin_en_linea', !!(await nada(D, 20000)) && !(await tarjeta(D, 1500))); await cierraPanel(D);

    const pb = nB.pon[nB.pon.length - 1] || {}; ok('T12_en_pedazos', pb.me === B.nx && pb.rk === nB.rk && pb.tel === '5678' && Buffer.from(pb.co || '', 'base64').toString() === 'be' && Buffer.from(pb.nm || '', 'base64').toString() === 'Beto Ruiz' && (pb.foto || '').length > 100 && pb.en === 1 && pb.ha > Date.now() + 20 * 86400000 && !/5512345678|gmail/.test(JSON.stringify(nB.pon)), Object.assign({}, pb, { foto: (pb.foto || '').length }));
    ok('T12_lo_que_no_toca_ahora', nC.cola.length === 1 && nC.cola[0].id === D.nx, nC.cola);
    // T5: respuestas que no valen, por el buzón de verdad. K es otra persona; O, quien se hace pasar por ella
    const { importSrc } = require('./srcmod'), wc = require('crypto').webcrypto; if (!global.window) global.window = { crypto: globalThis.crypto || wc };
    const N = await importSrc('net/net_req.js').catch(() => null), S = await importSrc('net/net_link_shared.js'), E = await importSrc('vault/e2e_crypto.js'), H = await importSrc('ui/ble_helpers.js');
    const yo = async () => { const k = await wc.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']), pk = Buffer.from(await wc.subtle.exportKey('raw', k.publicKey)).toString('base64'); return { pk, id: (await H.nexoIdFromPk(pk)).toLowerCase(), firma: async (o) => Object.assign({}, o, { sg: Buffer.from(await wc.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, Buffer.from(N.fichaTexto(o)))).toString('base64') }) }; };
    if (N) {
      const K = await yo(), O = await yo(), pkA = (await lee(B, 'nexo_req_in')).find((q) => q.id === A.nx).pk, pkB = (await lee(A, 'nexo_req_out')).find((q) => q.id === B.nx).k;
      await A.P.evaluate((d) => { window.__c = []; window.addEventListener('nexo:ficha', (e) => { if (e.detail.id === d) window.__c.push(1); }); return window.bleInterface.net.fichaPide(d); }, K.id);
      const n = await A.P.evaluate((d) => JSON.parse(localStorage.getItem('nexo_idq_mias')).find((x) => x.id === d).n, K.id), b64 = (x) => Buffer.from(x).toString('base64');
      const o = { v: 1, t: 'ir', from: K.id, to: A.nx, pk: K.pk, ts: Date.now(), n, nm: b64('Kike'), tel: '4321', co: b64('ki'), foto: '' }, buena = await K.firma(o);
      const manda = async (m) => A.P.evaluate((x) => window.bleInterface.net._onReq(x).then(() => window.__c.length), await E.e2eSealAnon(pkA, JSON.stringify(m)));
      const suelta = async (a, m) => { const k = await wc.subtle.importKey('raw', S._reqAesKey(a), 'AES-GCM', false, ['encrypt']), iv = wc.getRandomValues(new Uint8Array(12)); return b64(Buffer.concat([iv, Buffer.from(await wc.subtle.encrypt({ name: 'AES-GCM', iv }, k, Buffer.from(JSON.stringify(m))))])); };
      const l5 = [await manda(await O.firma(o)), await manda(await O.firma(Object.assign({}, o, { pk: O.pk }))), await manda(await K.firma(Object.assign({}, o, { n: '0'.repeat(32) }))), await manda(await K.firma(Object.assign({}, o, { to: B.nx }))), await manda(await K.firma(Object.assign({}, o, { ts: Date.now() - 9 * 86400000 })))];
      for (const m of [{ nm: b64('Otro') }, { tel: '9999' }, { co: b64('xx') }, { foto: 'AAAA' }, { ts: o.ts + 1 }]) l5.push(await manda(Object.assign({}, buena, m)));
      l5.push(await A.P.evaluate((x) => window.bleInterface.net._onReq(x).then(() => window.__c.length), await suelta(A.nx, buena)));
      const cp = await require('crypto').webcrypto.subtle.importKey('raw', Buffer.from(pb.pk || pkA, 'base64'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); ok('T12_permiso', await wc.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cp, Buffer.from(pb.cd || '', 'base64'), Buffer.from(N.fichaPermiso(B.nx, pb.pk, pb.rk, pb.ha))));
      ok('T5_no_valen', l5.every((x) => x === 0), l5); ok('T5_la_buena', await manda(buena) === 1 && await manda(buena) === 1);
      // T7: la misma pregunta otra vez, y muchas distintas de la misma persona; una sin firmar o de otro, ninguna
      const pre = async (q, m) => suelta(B.nx, Object.assign(await q.firma(Object.assign({ v: 1, t: 'iq', from: K.id, to: B.nx, pk: K.pk, ts: Date.now(), n: Buffer.from(wc.getRandomValues(new Uint8Array(16))).toString('hex') }, m || {})), {}));
      const una = await pre(K), otras = []; for (let i = 0; i < 9; i++) otras.push(await pre(K)); const falsas = [await pre(O), await pre(K, { to: A.nx }), await pre(K, { ts: Date.now() - 9 * 86400000 })];
      const t7 = await B.P.evaluate(async ([u, l, f]) => { const net = window.bleInterface.net, p0 = net._publish, espera = () => new Promise((s) => setTimeout(s, 500)); let c = 0; const v = []; net._publish = () => { c++; return Promise.resolve(true); };
        for (const x of f) await net._onReq(x); await espera(); v.push(c); await net._onReq(u); await net._onReq(u); await espera(); v.push(c); for (const x of l) await net._onReq(x); await espera(); v.push(c); net._publish = p0; return v; }, [una, otras, falsas]);
      ok('T7_falsas_una_vez_y_freno', t7[0] === 0 && t7[1] === 1 && t7[2] >= 2 && t7[2] <= 5, t7); ok('T2_sellada', /^[A-Za-z0-9+/=]{80,100}$/.test(pkB || ''), pkB);
    } else ok('T5_no_valen', false, 'no existe');

    // T8: sin nombre, y con otro que ya tiene su nombre
    await D.P.evaluate(() => { const bi = window.bleInterface; bi._reqSave('nexo_req_in', [{ id: 'nx0sin0001', name: '', at: Date.now(), sg: 1 }, { id: 'nx0luis001', name: 'Luis', at: Date.now(), sg: 1 }]); bi.renderContactsList(); bi.renderRequests(); });
    const t8 = await D.P.evaluate(() => (document.querySelector('#ble-req-banner') || {}).textContent || ''); ok('T8_silueta', await D.P.evaluate(() => { const f = Array.from(document.querySelectorAll('#ble-req-banner .ble-req-row')), s = f.map((x) => [!!x.querySelector('.nx-person-av svg'), x.querySelector('.nx-person-av').textContent, !!x.querySelector('.ble-req-nameunv')].join()); return s.join('|') === 'true,,false|false,L,true'; })); ok('T8_solicitudes', /Alguien nuevo/.test(t8) && /Luis/.test(t8) && !ID.test(t8), t8); await foto(D, '5_solicitudes');
    ok('T10_medidas', m1.concat(m3).length === 0, m1.concat(m3)); ok('T11_registro', !/beto\.ruiz|12345678/.test(logs.join('\n')));
  } catch (e) { fallos.push('error: ' + String(e && e.stack || e).slice(0, 500)); } finally { await browser.close().catch(() => {}); }
  console.log('TARJETAID ' + JSON.stringify({ prueba: 'tarjetaid', fallos, r, resultado: fallos.length ? 'FALLA' : 'OK' })); if (fallos.length) console.log(logs.filter((l) => /FICHA|PAGEERROR|\[REQ\]/.test(l)).slice(-15).join('\n'));
  process.exit(fallos.length ? 1 : 0);
})();
