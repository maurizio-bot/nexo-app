// F-165/F-166: las pantallas de «buscar por correo o número», con un nativo de mentira. Chromium real a 360 px.
//  G1 apagado no sale nada y no se llama al nativo; G2 por correo se ve quién es antes de pedir, y «Enviar solicitud»; G3 por número salen dos y se avisa;
//  G4 sin respuesta: lo dice, se puede cerrar y los datos salen solos al llegar; G5 tope del día, mal escrito y teléfono que no puede; G6 «Que me encuentren»:
//  todos aparecen; dejar de aparecer se confirma, vale para correo y número a la vez y solo cuenta si el nativo lo guardó; G13 mientras no aparezca, la tarjeta
//  fija de Chats, que vuelve al reabrir; G7 la tarjeta de Chats; G8 el aviso y atrás; G9 la solicitud dice por dónde me buscó; G10 toque de 44 px, letra de 12 px y nada se sale;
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
    if (o.que === 'ajustes') return { ok: !T.falla }; if (o.que === 'estado') return T.estado; if (o.que === 'lista') return { l: T.l }; if (o.que === 'manda') { T.l.forEach((b) => b.rid === o.rid && b.hay.forEach((x) => { if (x.n === o.n) x.enviada = true; })); return { ok: true }; }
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
    T.sale = [{ n: 1, nombre: 'Ana López', foto: jpg, cm: 'a…@gmail.com', nm: '+52…78' }]; await toca('#nx-bg-ir');
    ok('G2_se_ve', !!(await hay(() => { const p = document.querySelector('.nx-bg-p'); return p && /Ana López/.test(p.textContent) && p.querySelector('.nx-person-av img'); }, null, 20000))); ok('G2_solo_nombre_y_foto', await P.evaluate(() => !/a…@|…78/.test(document.querySelector('.nx-bg-p').textContent))); mal.push(...await mide('#nx-bg, #nx-bg-sale')); await foto('2_correo');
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
    ok('G5_no_puede', !!(await hay(() => document.querySelector('#nx-bg-ir').disabled && document.querySelector('#nx-bg-nota').textContent))); await foto('4b_no_puede'); T.estado = { chip: true, pais: 'MX', correo: true, numero: true, mio: { correo: 'yo@gmail.com', numero: '+525587654321' } };
    await P.evaluate(() => window.__nexoHandleBack()); await sleep(200);

    // G6 y G8
    await P.evaluate(() => window.__nexoOpenSettings()); await toca('.nx-set-row[data-sec="busca"]'); await sleep(300);
    const ve = (s) => P.evaluate((x) => { const e = document.querySelector(x); return e && e.getBoundingClientRect().height ? e.textContent : ''; }, s), PANE = '.nx-set-pane[data-sec="busca"]', aj = () => T.pedidos.filter((o) => o.que === 'ajustes');
    ok('G6_de_fabrica', !!(await hay((s) => document.querySelectorAll(s + ' .nx-card').length === 2 && !document.querySelector(s + ' input'), PANE)) && !!(await ve('#nx-bg-dejar-l')), await ve(PANE));
    if (es) { const x = await ve(PANE); ok('G6_textos', ['Te pueden encontrar', 'Quien ya tenga tu correo o tu número puede buscarte y mandarte una solicitud. Tú decides si la aceptas.', 'Lo que ven al encontrarte', 'Tu nombre y tu foto', 'Nunca tu correo ni tu número', 'Dejar de aparecer en las búsquedas'].every((y) => x.includes(y)), x); }
    ok('G6_al_arrancar', aj().length > 0 && aj().every((o) => o.a === 1 && o.en === 1), aj()); mal.push(...await mide(PANE)); await foto('6_ajustes');
    const antesAj = aj().length; await toca('#nx-bg-dejar-l'); await sleep(200); ok('G6_confirma', !!(await ve('#nx-bg-dejar')) && aj().length === antesAj); if (es) { const x = await ve('#nx-bg-dejar'); ok('G6_confirma_textos', ['¿Dejar de aparecer?', 'Tus amigos ya no podrán encontrarte por tu correo ni por tu número. Tus contactos de ahora no cambian.', 'Seguir apareciendo', 'Dejar de aparecer'].every((y) => x.includes(y)), x); }
    mal.push(...await mide('#nx-bg-dejar')); await foto('6b_confirmar');
    await toca('.nx-bg-seguir'); ok('G6_seguir', !(await ve('#nx-bg-dejar')) && aj().length === antesAj && !(await ve('#nx-bg-tarjeta')));
    await toca('#nx-bg-dejar-l'); await P.evaluate(() => window.__nexoHandleBack()); ok('G6_atras', await P.evaluate(() => !document.querySelector('#nx-bg-dejar') && !!document.querySelector('#nexo-settings-sheet')) && aj().length === antesAj);
    T.falla = 1; await toca('#nx-bg-dejar-l'); await toca('.nx-bg-dejar'); await hay(() => !document.querySelector('#nx-bg-dejar')); ok('G6_no_guardo', !!(await ve('#nx-bg-dejar-l')) && !(await P.evaluate(() => document.querySelector('#nx-bg-tarjeta')))); T.falla = 0;
    await toca('#nx-bg-dejar-l'); await toca('.nx-bg-dejar'); ok('G6_deja', !!(await hay(() => document.querySelector('.nx-set-pane[data-sec="busca"] .nx-bg-nadie') && !document.querySelector('#nx-bg-dejar, #nx-bg-dejar-l'))) && aj().pop().a === 0 && !aj().pop().ficha && !aj().pop().bases, aj().pop());
    if (es) ok('G6_no_dice_que_te_encuentran', !/Te pueden encontrar/.test(await ve(PANE))); mal.push(...await mide(PANE)); await foto('6c_no_aparezco');
    await toca('#nx-bg-aviso'); await sleep(200); if (es) ok('G8_verdad', await P.evaluate(() => { const x = document.querySelector('#nx-bg-av').textContent; return /ver solo tu nombre y tu foto/.test(x) && !/elijas/.test(x); })); ok('G8_aviso', await P.evaluate(() => { const a = document.querySelector('#nx-bg-av'), b = a.getBoundingClientRect(); return b.height >= 740 && a.contains(document.elementFromPoint(180, 200)); })); mal.push(...await mide('#nx-bg-av')); await foto('8_aviso');
    await P.evaluate(() => window.__nexoHandleBack()); ok('G8_atras', await P.evaluate(() => !document.querySelector('#nx-bg-av') && !!document.querySelector('#nexo-settings-sheet')));
    await P.evaluate(() => { for (let i = 0; i < 3; i++) window.__nexoHandleBack(); }); await sleep(300);

    // G13
    const NADIE = '#contacts-view > #nx-bg-tarjeta.nx-bg-nadie'; ok('G13_en_chats', !!(await ve(NADIE)) && !(await P.evaluate(() => document.querySelector('#nx-bg-tarjeta .nx-bg-cierra')))); if (es) { const x = await ve(NADIE); ok('G13_textos', ['Nadie puede encontrarte', 'No apareces al buscar tu correo ni tu número.', 'Volver a aparecer'].every((y) => x.includes(y)), x); }
    mal.push(...await mide('#nx-bg-tarjeta')); const n13 = aj().length; await P.reload(); ok('G13_reabrir', !!(await hay((s) => document.querySelector(s), NADIE, 20000)) && !!(await (async () => { for (let i = 0; i < 200; i++) { if (aj().length > n13) return aj().slice(n13).every((o) => o.a === 0 && !o.ficha); await sleep(50); } })())); await foto('9_nadie');
    await toca('#nx-bg-tarjeta .nx-bg-volver'); ok('G13_vuelve', !!(await hay(() => !document.querySelector('#nx-bg-tarjeta'))) && aj().pop().a === 1);

    // G14: lo que el nativo necesita para contestar con la app cerrada
    const ult = async (f, ms) => { for (const t0 = Date.now(); Date.now() - t0 < (ms || 8000);) { const o = aj().filter(f).pop(); if (o) return o; await sleep(40); } return null; }, mas = (i) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1)).toISOString().slice(0, 7); }, meses = [-1, 0, 1, 2, 3].map(mas).join();
    const b14 = await ult((o) => o.bases, 40000); ok('G14_bases', !!b14 && ['correo', 'numero'].every((c) => Object.keys(b14.bases[c]).join() === meses && new Set(Object.values(b14.bases[c])).size === 5 && Object.values(b14.bases[c]).every((x) => /^[0-9a-f]{64}$/.test(x))), b14 && b14.bases);
    ok('G14_base_es_la_buena', !!b14 && b14.bases.correo[mas(0)] === Buffer.from(await (await require('./srcmod').importSrc('core/busca_datos.js')).buscaBase('correo', 'yo@gmail.com', mas(0) + '-01')).toString('hex')); ok('G14_nombre', !!b14 && b14.ficha.nombre === 'Yo' && Object.keys(b14.ficha).join() === 'nombre,fotos', b14 && b14.ficha);
    ok('G14_no_se_apunta', !(await P.evaluate(() => /yo@gmail|5587654321|[0-9a-f]{64}/.test(localStorage.getItem('nexo_busca_bases') || '')))); let n14 = aj().length;
    // Mi foto, por donde se pone: Perfil → «cambiar foto» (el recorte, ya hecho)
    await P.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); for (let i = 0; i < 1500; i++) { g.fillStyle = 'hsl(' + (i * 47 % 360) + ' 80% 50%)'; g.fillRect(i * 37 % 256, i * 91 % 256, 24, 24); } window.NEXO_makeAvatar = () => c.toDataURL('image/jpeg', 0.7); document.querySelector('#nexo-profile-btn').click(); });
    await hay(() => document.querySelector('#nexo-av-pick')); const [ch] = await Promise.all([P.waitForEvent('filechooser'), toca('#nexo-av-pick')]); await ch.setFiles({ name: 'yo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
    const f14 = await ult((o) => o.ficha && o.ficha.fotos.length, 8000), kb = f14 && f14.ficha.fotos.map((x) => Buffer.from(x, 'base64').length); ok('G14_foto', !!kb && kb.length === 2 && kb[0] <= 8192 && kb[1] <= 4096 && kb[1] < kb[0], kb);
    await P.evaluate(() => { window.__nexoHandleBack(); window.__nexoOpenSettings(); }); await toca('.nx-set-row[data-sec="sec"]'); await toca('#nexo-presencia'); ok('G14_en_linea', !!(await ult((o) => o.en === 0))); await toca('#nexo-presencia');
    await P.evaluate(() => { for (let i = 0; i < 3; i++) window.__nexoHandleBack(); });
    ok('G14_sin_repetir', aj().slice(n14).every((o) => !o.bases));


    // G9
    await P.evaluate(() => { const bi = window.bleInterface; bi._reqSave('nexo_req_in', [{ id: 'nx0luis001', name: 'Luis', at: Date.now(), sg: 1, bc: 'correo' }]); bi.renderContactsList(); });
    ok('G9_por_donde', !!(await hay(() => document.querySelector('#main-contacts-list .ble-req-busca') && /Luis/.test(document.querySelector('#main-contacts-list .ble-req-rech').textContent)))); mal.push(...await mide('.ble-req-busca, .ble-req-rech')); await foto('5_solicitud');

    ok('G10_medidas', mal.length === 0, Array.from(new Set(mal))); const reg = T.logs.join('\n'); ok('G11_registro', !/ana(\.|@)|55 ?1234|5512345678/i.test(reg));
  } catch (e) { fallos.push('error: ' + String(e && e.stack || e).slice(0, 400)); } finally { await browser.close().catch(() => {}); }
  console.log('BUSCAGENTE ' + JSON.stringify({ prueba: 'buscagente', fallos, r, resultado: fallos.length ? 'FALLA' : 'OK' })); process.exit(fallos.length ? 1 : 0);
})();
