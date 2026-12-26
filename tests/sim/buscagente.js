// F-165/F-166: las pantallas de «buscar por correo o número», con un nativo de mentira. Chromium real a 360 px.
//  G1 apagado no sale nada y no se llama al nativo; G2 por correo se ve quién es antes de pedir, y «Enviar solicitud»; G3 por número salen dos y se avisa;
//  G4 sin respuesta: lo dice, se puede cerrar y los datos salen solos al llegar; G5 tope del día, mal escrito y teléfono que no puede; G6 «Que me encuentren»:
//  de fábrica y al cambiar; G7 la tarjeta de Chats; G8 el aviso y atrás; G9 la solicitud dice por dónde me buscó; G10 toque de 44 px, letra de 12 px y nada se sale;
//  G12 lo encontrado (y el «todavía no») queda a la vista sin tener que bajar;
//  G11 la base que se da es la del mes que dice el nativo, y ni el correo ni el número van al registro.
// Uso: node buscagente.js <dir_build>   (BUSCA_SHOTS=<carpeta>: capturas; BUSCA_LANG=<idioma>)
'use strict';
const path = require('path');
if (!process.env.SHOTS_VIEWPORT) process.env.SHOTS_VIEWPORT = '360x740';
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), shots = process.env.BUSCA_SHOTS || '', lang = process.env.BUSCA_LANG || 'es';
const r = {}, fallos = [], ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 200))); };

async function telefono(browser, on, est) {
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], pace: [5, 5], ioDelay: 5, noTor: true }); new Radio().add(nA); nA.load();
  const T = { nA, pedidos: [], l: [], como: null, estado: est, logs: [] };
  const busca = async (o) => {
    T.pedidos.push(o);
    if (o.que === 'estado') return T.estado; if (o.que === 'lista') return { l: T.l }; if (o.que === 'manda') { T.l.forEach((b) => b.rid === o.rid && b.hay.forEach((x) => { if (x.n === o.n) x.enviada = true; })); return { ok: true }; }
    if (o.que === 'cierra') { T.l = T.l.filter((b) => b.rid !== o.rid); return {}; } if (o.que === 'elige') { T.estado = Object.assign({}, T.estado, { [o.clase]: true }); return { ok: true }; }
    if (o.que === 'busca') { const c = T.como && T.como.shift(); if (c) return c; const rid = 'r' + T.pedidos.length; T.l.unshift({ rid, clase: o.clase, valor: o.valor, hay: T.sale || [] }); return { como: 'nueva', rid }; }
    return {};
  };
  const orig = nA.plugin.bind(nA); nA.plugin = () => Object.assign(orig(), { buscaGente: busca });
  const br = { newPage: async (o) => { const p = await browser.newPage(o); if (on) await p.addInitScript(() => { window.NEXO_BUSCA_GENTE_ON = true; }); return p; } };
  const ph = await bootPhone(br, 'A', nA, path.join(buildDir, 'dist'), { phone: true, logs: T.logs, seedName: 'Yo', lang });
  T.P = ph.page; T.P.setDefaultTimeout(5000); return T;
}

(async () => {
  const browser = await PW.chromium.launch();
  try {
    // El cálculo de la llave (hash-wasm) y las fotos son los de verdad
    const [no, T] = [await telefono(browser, false, { chip: true }), await telefono(browser, true, { chip: true, pais: 'MX', correo: false, numero: false })], P = T.P;
    const hay = async (fn, a, ms) => { const t0 = Date.now(); for (;;) { const v = await P.evaluate(fn, a).catch(() => 0); if (v) return v; if (Date.now() - t0 > (ms || 6000)) return null; await sleep(40); } };
    const foto = async (f) => { if (shots) { await sleep(500); await P.screenshot({ path: path.join(shots, f + '.png') }); } };
    // Toque de 44 px, letra de 12 px y que nada se salga, de lo que haya de esta función en la pantalla
    const mide = (sel) => P.evaluate((s) => { const mal = []; document.querySelectorAll(s).forEach((raiz) => [raiz].concat(Array.from(raiz.querySelectorAll('*'))).forEach((e) => { const b = e.getBoundingClientRect(); if (!b.width) return;
      if (b.left < -0.5 || b.right > 360.5 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline') mal.push('se sale ' + e.className);
      if (/^(BUTTON|INPUT)$/.test(e.tagName) && e.type !== 'checkbox' && b.height < 43.5) mal.push('toque ' + e.id + e.className + ' ' + b.height); if (e.tagName === 'LABEL' && e.querySelector('input') && b.height < 44) mal.push('fila ' + b.height);
      if (e.childNodes.length && Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12) mal.push('letra ' + e.className); })); return mal; }, sel);
    const aLaVista = (s) => { const e = document.querySelector(s), b = e.getBoundingClientRect(); return b.height && b.top >= 0 && b.bottom <= innerHeight && e.contains(document.elementFromPoint(b.x + b.width / 2, b.bottom - 6)); };
    const jpg = await P.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c2410c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fde68a'; x.beginPath(); x.arc(32, 26, 14, 0, 7); x.fill(); x.beginPath(); x.arc(32, 66, 24, 0, 7); x.fill(); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; });
    const teclea = async (v) => { await P.evaluate((x) => { const i = document.querySelector('#nx-bg-in'); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); i.scrollIntoView({ block: 'center' }); }, v); };
    const toca = (s) => P.evaluate((x) => { const e = document.querySelector(x); if (!e || e.disabled) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, s);
    const nota = (re) => hay((x) => new RegExp(x).test(document.querySelector('#nx-bg-nota').textContent), re), es = lang === 'es', mal = [];

    // G1
    await no.P.evaluate(() => { document.querySelector('#ble-fab-btn').click(); window.__nexoOpenSettings(); }); await sleep(600);
    ok('G1_apagado', (await no.P.evaluate(() => !document.querySelector('[id^="nx-bg"],[data-sec="busca"],[data-bg]'))) && no.pedidos.length === 0, no.pedidos);

    // G7: la tarjeta de Chats: elegir pide las dos y se va
    ok('G7_sale', !!(await hay(() => document.querySelector('#contacts-view > #nx-bg-tarjeta .nx-bg-cierra')))); mal.push(...await mide('#nx-bg-tarjeta')); await foto('7_tarjeta');
    await toca('#nx-bg-tarjeta .nx-bg-elige'); ok('G7_elegir', !!(await hay(() => !document.querySelector('#nx-bg-tarjeta'))) && T.pedidos.filter((o) => o.que === 'elige').map((o) => o.clase).join() === 'correo,numero');
    T.estado = { chip: true, pais: 'MX', correo: false, numero: false };

    // G2
    await P.evaluate(() => document.querySelector('#ble-fab-btn').click()); await hay(() => { const b = document.querySelector('#nx-bg').getBoundingClientRect(), q = window.__bgX === b.x && b.x >= 0 && b.right <= 360; window.__bgX = b.x; return q; }); await teclea('Ana.Lopez@gmail.com'); if (es) await nota('Revisa que esté bien escrito'); mal.push(...await mide('#nx-bg')); await foto('1_buscar');
    T.sale = [{ n: 1, nombre: 'Ana López', foto: jpg, cm: '', nm: '' }]; await toca('#nx-bg-ir');
    ok('G2_se_ve', !!(await hay(() => { const p = document.querySelector('.nx-bg-p'); return p && /Ana López/.test(p.textContent) && p.querySelector('.nx-person-av img'); }, null, 20000))); mal.push(...await mide('#nx-bg, #nx-bg-sale')); await foto('2_correo');
    ok('G12_a_la_vista', !!(await hay(aLaVista, '.nx-bg-manda', 1500)), await P.evaluate(() => document.querySelector('.nx-bg-manda').getBoundingClientRect().bottom)); ok('G12_titulo_quieto', await P.evaluate(() => { const h = document.querySelector('#ble-panel .ble-header'), b = h.getBoundingClientRect(); return document.querySelector('#ble-panel').scrollTop > 0 && Math.abs(b.top) < 1 && h.contains(document.elementFromPoint(60, b.top + b.height / 2)) && getComputedStyle(h).backgroundColor === 'rgb(0, 0, 0)'; })); ok('G2_no_pide_sola', !T.pedidos.some((o) => o.que === 'manda') && (await P.evaluate(() => document.querySelector('#nx-bg-ir').offsetHeight)) === 0);
    await toca('.nx-bg-manda'); ok('G2_enviada', !!(await hay(() => document.querySelector('.nx-bg-manda').disabled)) && T.pedidos.some((o) => o.que === 'manda' && o.n === 1));
    await toca('.nx-bg-cierra'); ok('G2_cierra', !!(await hay(() => !document.querySelector('.nx-bg-p'))) && T.l.length === 0);

    // G3
    T.sale = [{ n: 1, nombre: 'Ana López', foto: jpg, cm: '', nm: '' }, { n: 2, nombre: shots ? 'Raúl' : '<img src=x onerror=window.__mal=1>Raúl', foto: 'no es una foto', cm: 'r…@gmail.com', nm: '' }]; await teclea('55 1234 5678'); if (es) ok('G3_forma', !!(await nota('\\+525512345678')));
    await toca('#nx-bg-ir'); ok('G3_dos', !!(await hay(() => document.querySelectorAll('.nx-bg-p').length === 2 && document.querySelector('.nx-bg-dos'), null, 20000))); mal.push(...await mide('#nx-bg, #nx-bg-sale')); await foto('3_numero');
    if (es) ok('G3_sin_punto_suelto', !(await P.evaluate(() => /·\s*$/.test(document.querySelector('#nx-bg-nota').textContent)))); ok('G3_nombre_es_texto', await P.evaluate(() => !window.__mal && !document.querySelector('.nx-bg-n img'))); await toca('.nx-bg-cierra'); await hay(() => !document.querySelector('.nx-bg-p'));

    // G4 y G11
    T.sale = []; T.como = [{ como: 'pronto', faltaMs: 20 }, { como: 'otro mes', mes: '2031-02' }]; const antes = T.pedidos.length; await teclea('ana@gmail.com'); await toca('#nx-bg-ir'); ok('G4_nada', !!(await hay(() => document.querySelector('.nx-bg-nada'), null, 30000)) && !!(await hay(aLaVista, '.nx-bg-nada .nx-bg-cierra', 1500))); mal.push(...await mide('#nx-bg-sale')); await foto('4_sin_respuesta');
    const bs = T.pedidos.slice(antes).filter((o) => o.que === 'busca'); ok('G11_mes', bs.length === 3 && bs[2].mes === '2031-02' && bs[2].base !== bs[1].base && bs[0].base === bs[1].base && /^[0-9a-f]{64}$/.test(bs[2].base), bs.map((b) => b.mes));
    await toca('.nx-bg-nada .nx-bg-cierra'); ok('G4_sigue', (await P.evaluate(() => !document.querySelector('.nx-bg-nada'))) && T.l.length === 1);
    T.l[0].hay = [{ n: 1, nombre: '', foto: '', cm: '', nm: '' }]; T.nA.emit('buscaGente', {}); ok('G4_llega', !!(await hay(() => document.querySelector('.nx-bg-p'))));
    await toca('.nx-bg-cierra'); await hay(() => !document.querySelector('.nx-bg-p'));

    // G5
    await teclea('12'); await toca('#nx-bg-ir'); if (es) ok('G5_mal', !!(await nota('Escribe un correo o un número')));
    T.como = [{ como: 'mañana' }]; await teclea('ana@gmail.com'); await toca('#nx-bg-ir'); if (es) ok('G5_tope', !!(await hay(() => /Mañana puedes buscar más/.test(document.querySelector('#nx-bg-nota').textContent), null, 20000)));
    const vuelve = async () => { await P.evaluate(() => { window.__nexoHandleBack(); }); await sleep(200); await P.evaluate(() => document.querySelector('#ble-fab-btn').click()); await sleep(300); return P.evaluate(() => !document.querySelector('#nx-bg-ir').disabled); };
    T.estado = { como: 'no pudo', ok: false }; ok('G5_aun_no_se_sabe', await vuelve());
    T.estado = { chip: false }; await vuelve(); T.estado = { chip: true, pais: 'MX' }; ok('G5_ya_puede', await vuelve());
    T.estado = { chip: false }; await P.evaluate(() => { window.__nexoHandleBack(); }); await sleep(200); await P.evaluate(() => document.querySelector('#ble-fab-btn').click());
    ok('G5_no_puede', !!(await hay(() => document.querySelector('#nx-bg-ir').disabled && document.querySelector('#nx-bg-nota').textContent))); await foto('4b_no_puede'); T.estado = { chip: true, pais: 'MX', correo: true, numero: true };
    await P.evaluate(() => window.__nexoHandleBack()); await sleep(200);

    // G6 y G8
    await P.evaluate(() => window.__nexoOpenSettings()); await toca('.nx-set-row[data-sec="busca"]'); await sleep(300);
    const sw = () => P.evaluate(() => Array.from(document.querySelectorAll('[data-bg]')).map((i) => i.getAttribute('data-bg') + (i.checked ? 1 : 0)).join());
    ok('G6_de_fabrica', (await sw()) === 'porCorreo1,porNumero1,nombre1,foto1,correo0,numero0', await sw()); mal.push(...await mide('.nx-set-pane[data-sec="busca"]')); await foto('6_ajustes');
    await toca('[data-bg="foto"]'); const aj = await (async () => { for (let i = 0; i < 100; i++) { const o = T.pedidos.filter((x) => x.que === 'ajustes').pop(); if (o && o.a.foto === 0) return o.a; await sleep(30); } })(); ok('G6_cambia', !!aj && aj.nombre === 1 && /foto0/.test(await sw()));
    await toca('#nx-bg-aviso'); await sleep(200); ok('G8_aviso', await P.evaluate(() => { const a = document.querySelector('#nx-bg-av'), b = a.getBoundingClientRect(); return b.height >= 740 && a.contains(document.elementFromPoint(180, 200)); })); mal.push(...await mide('#nx-bg-av')); await foto('8_aviso');
    await P.evaluate(() => window.__nexoHandleBack()); ok('G8_atras', await P.evaluate(() => !document.querySelector('#nx-bg-av') && !!document.querySelector('#nexo-settings-sheet')));
    await P.evaluate(() => { for (let i = 0; i < 3; i++) window.__nexoHandleBack(); }); await sleep(300);

    // G9
    await P.evaluate(() => { const bi = window.bleInterface; bi._reqSave('nexo_req_in', [{ id: 'nx0luis001', name: 'Luis', at: Date.now(), sg: 1, bc: 'correo' }]); bi.renderContactsList(); });
    ok('G9_por_donde', !!(await hay(() => document.querySelector('#main-contacts-list .ble-req-busca') && /Luis/.test(document.querySelector('#main-contacts-list .ble-req-rech').textContent)))); mal.push(...await mide('.ble-req-busca, .ble-req-rech')); await foto('5_solicitud');

    ok('G10_medidas', mal.length === 0, Array.from(new Set(mal))); const reg = T.logs.join('\n'); ok('G11_registro', !/ana(\.|@)|55 ?1234|5512345678/i.test(reg));
  } catch (e) { fallos.push('error: ' + String(e && e.stack || e).slice(0, 400)); } finally { await browser.close().catch(() => {}); }
  console.log('BUSCAGENTE ' + JSON.stringify({ prueba: 'buscagente', fallos, r, resultado: fallos.length ? 'FALLA' : 'OK' })); process.exit(fallos.length ? 1 : 0);
})();
