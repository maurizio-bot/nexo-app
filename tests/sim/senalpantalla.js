// F-104, paso 5b: la señal en pantalla, con la app entera en Chromium y el servicio de verdad (_senalnube.js) detrás de su dirección.
//  P1 el servicio no contesta: ni fecha ni aviso, y se bloquea como siempre · P2 solicitud señalada: aviso, días y contactos en común; la otra, solo lo suyo
//  P3 al bloquear, los dos botones y la nota; «Solo bloquear» no señala · P4 «Bloquear y señalar» deja la señal apuntada con el vale de esa solicitud
//  P5 al desbloquear se dice que se quita, y se quita; a quien no señalé no se le dice nada · P6 a un contacto que trajo vale también; sin vale, no
//  P9 a quien ya es contacto o ya habló conmigo no se le pone la fecha
//  P7 repintar no vuelve a preguntar · P8 los textos están en los 29 idiomas, con su número
// Uso: node senalpantalla.js <build>   (SENAL_FOTOS=<carpeta>: capturas; SENAL_IDIOMA=<idioma>)
'use strict';
require('./solo_ci');
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const { importSrc } = require('./srcmod'), nube = require('./_senalnube');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist'), FOTOS = process.env.SENAL_FOTOS, IDIOMA = process.env.SENAL_IDIOMA || 'es';
const M = { js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2' };
const LOG = console.log, sub = globalThis.crypto.subtle, DIA = 86400000, b64 = (u) => Buffer.from(u).toString('base64'), te = (s) => new TextEncoder().encode(s);
(async () => {
  const r = { prueba: 'senalpantalla' }, fallos = [], ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 400) : '')); };
  let b;
  try {
    // P8, sin navegador
    const claves = ['senal_aviso', 'senal_hoy', 'senal_dia', 'senal_dias', 'senal_nose', 'senal_com0', 'senal_com1', 'senal_com', 'senal_si', 'senal_no', 'senal_nota', 'senal_quitara', 'senal_quito'], mal = [];
    for (const f of fs.readdirSync(path.join(__dirname, '../../src/ui/i18n')).filter((x) => /_c\.js$/.test(x))) {
      const T = (await importSrc('ui/i18n/' + f)).default;
      claves.forEach((k) => { if (!T[k] || /^senal_(dias|com)$/.test(k) !== /\{n\}/.test(T[k])) mal.push(f + ' ' + k); });
    }
    ok('P8_idiomas', mal.length === 0, mal.slice(0, 6));

    // el servicio lleva 60 días; Rubén pidió su sello hace 2 y tres personas lo señalaron; Carmen tiene cuenta de antes
    const real = Date.now, hoy = Date.UTC(2027, 0, 10, 12), en = async (t, f) => { Date.now = () => t; try { return await f(); } finally { Date.now = real; } };
    const S = await importSrc('core/senal/servicio.js'), K = await importSrc('core/senal/comun.js'), n = await nube();
    const cuenta = async (nx) => { const p = await sub.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), k = b64(await sub.exportKey('raw', p.publicKey)); return { nx, p, k, h: S.huella(k) }; };
    const vale = async (c, para, i) => { const s = b64(Buffer.alloc(16, i || 5)), m = b64(await sub.digest('SHA-256', te('nexo-vale-m|' + para + '|' + s))); return { k: c.k, s, m, f: b64(await sub.sign({ name: 'ECDSA', hash: 'SHA-256' }, c.p.privateKey, te('nexo-vale-1|' + c.k + '|' + m))) }; };
    const sello = (c, t) => en(t, async () => { const az = b64(Buffer.alloc(16, 9)), d = await (await n.pide({ fecha: Buffer.from(await sub.digest('SHA-256', te('nexo-sello-1|' + c.h + '|' + az))).toString('hex') })).json(); return { d: d.d, f: d.f, n: az }; });
    const R = await cuenta('nx4k7m2q9a'), C = await cuenta('nx8d3f6h1z'), L = await cuenta('nx2b5n8v1c');
    const sdC = await sello(C, hoy - 60 * DIA), sdR = await sello(R, hoy - 2 * DIA);
    for (let i = 1; i <= 3; i++) { const v = await vale(R, 'nxq' + i, i); await n.pide({ senal: { k: v.k, m: v.m, f: v.f }, c: b64(Buffer.alloc(32, i)) }); }

    let modo = 'sin'; const sale = [];
    b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 360, height: 760 }, deviceScaleFactor: FOTOS ? 2 : 1, isMobile: true, hasTouch: true }); p.setDefaultTimeout(8000);
    const errores = []; p.on('pageerror', (e) => errores.push(String(e).slice(0, 200)));
    await p.route('**/*', async (q) => {
      const rq = q.request(), u = new URL(rq.url());
      if (/workers\.dev$/.test(u.hostname) && rq.method() === 'POST') {
        const c = rq.postData() || ''; if (!/^\{"(fecha|mira|senal|quita)"/.test(c)) return q.abort();
        sale.push(JSON.parse(c)); if (modo === 'sin') return q.abort();
        const x = await n.pide(c); return q.fulfill({ status: x.status, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, body: await x.text() });
      }
      if (u.hostname !== 'app.test') return q.abort();
      const f = path.join(dist, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
      return fs.existsSync(f) ? q.fulfill({ body: fs.readFileSync(f), contentType: M[path.extname(f).slice(1)] || 'application/octet-stream' }) : q.fulfill({ status: 404, body: '' });
    });
    await p.addInitScript(([l, hoy]) => {
      const y = Date.now, y0 = y(); window.__mas = 0; Date.now = () => hoy + y() - y0 + window.__mas; // hora fija: los días no dependen de cuándo se corre
      window.NEXO_FORCE_LANG = l; window.NEXO_NET_RELAYS = []; localStorage.setItem('nexo_welcome_done', '1'); localStorage.setItem('nexo_display_name', 'Ana'); localStorage.setItem('nexbeat_navidad_2026', '1');
      window.CapacitorCustomPlatform = { name: 'android' }; const files = {};
      const base = { saveToFile: (a) => { files[a.filename] = a.content; return Promise.resolve({}); }, loadFromFile: (a) => Promise.resolve({ exists: a.filename in files, content: files[a.filename] }), listFiles: () => Promise.resolve({ files: [], sizes: [] }), addListener: () => ({ remove() {} }) };
      window.Capacitor = { Plugins: { NexoBLE: new Proxy(base, { get: (t, k) => t[k] || (k === 'then' ? undefined : () => Promise.resolve({ granted: true, allGranted: true, enabled: true, success: true, status: 'granted', permissions: {} })) }) } };
    }, [IDIOMA, hoy]);
    await p.goto('https://app.test/'); await p.waitForFunction(() => window.bleInterface && window.bleInterface.fenix && window.bleInterface.net && window.bleInterface.net.state && window.bleInterface.localNexoId && document.querySelector('#nexo-app, body').innerText.length > 20, null, { timeout: 20000 });
    const yo = await p.evaluate(() => window.bleInterface.net.me()), llaves = [1, 2, 3, 4].map((i) => b64(Buffer.alloc(32, i))), ts = hoy - 1000;
    const vR = await vale(R, yo), vC = await vale(C, yo), vL = await vale(L, yo);
    const entrada = (c, v, sd, comunes, name) => ({ id: c.nx, pk: c.k, name, at: hoy, sg: 1, n4: 1, va: { k: v.k, s: v.s, f: v.f }, sd, mc: { d: K.marcas(llaves.slice(0, comunes), c.nx, yo, ts), ts } });
    const eR = entrada(R, vR, sdR, 3, 'Rubén'), eC = entrada(C, vC, sdC, 0, 'Carmen');
    await p.evaluate(([ll, L, vL]) => {
      const st = window.bleInterface.net.state, cs = [['nxco000001', 'Lola'], ['nxco000002', 'Pepe'], ['nxco000003', 'Luz'], ['nxco000004', 'Iván']].map(([id, name], i) => { (st.peerPres || (st.peerPres = {}))[id] = ll[i]; (st.peerPresC || (st.peerPresC = {}))[id] = Date.now(); return { nexoId: id, name, addedAt: Date.now() }; });
      cs.push({ nexoId: L.nx, name: 'Luis', publicKey: L.k, va: { k: vL.k, s: vL.s, f: vL.f }, addedAt: Date.now() }); window.vaultSaveContacts(cs);
    }, [llaves, { nx: L.nx, k: L.k }, vL]);
    const limpia = () => p.evaluate(() => ['nexo-bat-overlay', 'nexo-permisos', 'nx-navidad', 'nexo-name-overlay', 'nexo-welcome-overlay', 'nx-guia', 'nx-espera', 'nx-pista'].forEach((i) => { const e = document.getElementById(i); if (e) e.remove(); }));
    const pinta = (l) => p.evaluate((l) => { const bi = window.bleInterface; if (l) bi._reqSave('nexo_req_in', l); bi.renderContactsList(); }, l);
    const fila = (id) => p.evaluate((id) => { const f = [...document.querySelectorAll('.ble-req-row')].find((x) => x.textContent.toLowerCase().includes(id)); const s = (q) => [...f.querySelectorAll(q)].map((x) => x.textContent); return f ? { aviso: s('.ble-req-senal'), datos: s('.ble-req-datos') } : null; }, id);
    const hoja = (id) => p.evaluate((id) => { const m = document.getElementById(id); return m ? { nota: (m.querySelector('.nx-sheet-note') || {}).textContent || '', b: [...m.querySelectorAll('.mm-item .nx-sheet-label')].map((x) => x.textContent), ancho: [...m.querySelectorAll('*')].every((x) => x.getBoundingClientRect().right <= innerWidth + 1) } : null; }, id);
    const espera = (f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
    const foto = async (k) => { if (!FOTOS) return; await limpia(); await p.waitForTimeout(3200); await p.screenshot({ path: path.join(FOTOS, k + '.png') }); };
    const bloqueaDe = async (id) => { await limpia(); await p.evaluate((id) => [...document.querySelectorAll('.ble-req-row')].find((x) => x.textContent.toLowerCase().includes(id)).querySelector('.ble-req-block').click(), id); };
    const toca = (s) => p.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, s);
    const senal = () => p.evaluate(() => (JSON.parse(localStorage.getItem('nexo_senal') || '{}').q) || {});
    const E = IDIOMA === 'es', T = E ? null : (await importSrc('ui/i18n/' + IDIOMA + '_c.js')).default, d = (es, k) => (E ? es : T[k].replace('{n}', k === 'senal_com' ? 3 : 2));
    const COM3 = d('3 contactos en común', 'senal_com'), COM0 = d('Sin contactos en común', 'senal_com0'), D2 = d('Cuenta creada hace 2 días', 'senal_dias');
    const AVISO = d('Tres personas o más señalaron esta cuenta. Confirma quién es antes de aceptar.', 'senal_aviso'), NOTA = d('Si además señalas y lo hacen tres personas, quien reciba una solicitud suya verá un aviso. No se dice quién señaló. Solo tú puedes quitar tu señal.', 'senal_nota');
    const SI = d('Bloquear y señalar', 'senal_si'), NO = d('Solo bloquear', 'senal_no'), QUITARA = d('También se quitará tu señal.', 'senal_quitara'), QUITO = d('Se quitó tu señal.', 'senal_quito');

    // P1
    await p.evaluate(() => window.bleInterface.net.senalPide()); let puesta = false; for (let i = 0; i < 40 && !puesta; i++) { await pinta([eR, eC]); puesta = await p.waitForFunction(() => document.querySelectorAll('.ble-req-row').length === 2, null, { timeout: 500 }).then(() => true, () => false); } // la app acaba de abrir: hasta que pinta
    ok('P0_solicitudes_a_la_vista', puesta); const s1 = await fila(R.nx); await bloqueaDe(R.nx); const h1 = await hoja('nexo-block-menu'); await toca('#nexo-block-menu .mm-cancel');
    ok('P1_sin_servicio', !!s1 && s1.aviso.length === 0 && s1.datos.join() === COM3 && !!h1 && h1.b.length === 2 && !h1.nota.includes(NOTA), [s1, h1]);
    // P2: ya contesta
    modo = 'bien'; await p.evaluate(() => { window.__mas = 7200000; return window.bleInterface.net.senalPide(); }); await pinta(); await espera(() => document.querySelector('.ble-req-senal')); await espera(() => /2/.test((document.querySelector('.ble-req-datos') || {}).textContent || ''));
    const s2 = await fila(R.nx), c2 = await fila(C.nx);
    ok('P2_senalada', !!s2 && s2.aviso.join() === AVISO && s2.datos.join() === D2 + ' · ' + COM3, s2); ok('P2b_la_otra', !!c2 && c2.aviso.length === 0 && c2.datos.join() === COM0, c2); await foto('1');
    // P7
    const miradas = () => sale.filter((x) => x.mira !== undefined).length, m0 = miradas(); for (let i = 0; i < 15; i++) await pinta(); ok('P7_repintar_no_pregunta', miradas() === m0 && m0 >= 1, [m0, miradas()]);
    // P9
    const V = await cuenta('nx7h7h7h7h'), eL = entrada(L, vL, await sello(L, hoy - 2 * DIA), 3, 'Luis'), eV = entrada(V, await vale(V, yo), await sello(V, hoy - 2 * DIA), 3, 'Vera');
    await p.evaluate((id) => { const f = window.vaultLoadMessages; window.vaultLoadMessages = (x, ...r) => (x === id ? Promise.resolve([{ id: 'm1', text: 'hola' }]) : f ? f(x, ...r) : Promise.resolve([])); }, V.nx);
    await pinta([eL, eV]); await p.waitForTimeout(400); await pinta(); const l9 = await fila(L.nx), v9 = await fila(V.nx); await pinta([eR, eC]); await p.waitForTimeout(400); const r9 = await fila(R.nx);
    ok('P9_conocidos_sin_fecha', !!l9 && l9.datos.join() === COM3 && !!v9 && v9.datos.join() === COM3 && r9.datos.join() === D2 + ' · ' + COM3, [l9, v9, r9]);
    // P3
    await bloqueaDe(C.nx); const h3 = await hoja('nexo-block-menu'); await foto('2'); const t3 = await toca('#nexo-block-menu .chat-block'); await espera((id) => window.__nexoBlock.isBlocked(id), C.nx);
    ok('P3_dos_botones', !!h3 && h3.b.length === 3 && h3.b[0] === SI && h3.b[1] === NO && h3.nota.includes('\n\n' + NOTA) && h3.ancho, h3);
    ok('P3b_solo_bloquear', t3 && !(await senal())[C.nx], await senal());
    // P4
    await pinta(); await bloqueaDe(R.nx); await toca('#nexo-block-menu .chat-senala'); await espera((id) => { const q = (JSON.parse(localStorage.getItem('nexo_senal') || '{}').q) || {}; return window.__nexoBlock.isBlocked(id) && q[id]; }, R.nx);
    const q4 = (await senal())[R.nx]; ok('P4_bloquear_y_senalar', !!q4 && q4.k === R.k && q4.m === vR.m && q4.e === 'va', q4);
    // P5
    const pide = async (nx) => { await p.evaluate((nx) => window.dispatchEvent(new CustomEvent('nexo:desbloquear', { detail: { nexoId: nx, name: 'Rubén' } })), nx); return hoja('nexo-unblock-menu'); };
    const hC = await pide(C.nx); await toca('#nexo-unblock-menu .mm-cancel'); const hR = await pide(R.nx); await foto('3'); await toca('#nexo-unblock-menu .chat-unblock'); await espera((id) => !window.__nexoBlock.isBlocked(id), R.nx);
    ok('P5_se_dice', !!hR && hR.nota.includes(QUITARA) && !!hC && !hC.nota.includes(QUITARA), [hR, hC]);
    ok('P5b_se_quita', !(await senal())[R.nx] && (await p.evaluate(() => document.body.textContent)).includes(QUITO));
    // P6
    const menu = async (nx) => { await p.evaluate((nx) => { document.querySelectorAll('.ble-contact-menu').forEach((x) => x.remove()); window.bleInterface._toggleContactMenu(nx, document.body); document.querySelector('.ble-contact-menu [data-action=block]').click(); }, nx); return hoja('nexo-block-menu'); };
    const h6 = await menu(L.nx); await foto('4'); await toca('#nexo-block-menu .chat-senala'); await espera((id) => ((JSON.parse(localStorage.getItem('nexo_senal') || '{}').q) || {})[id], L.nx); const q6 = (await senal())[L.nx], h6b = await menu('nxco000001'); await toca('#nexo-block-menu .mm-cancel');
    ok('P6_contacto', !!h6 && h6.b.includes(SI) && h6.nota.includes(NOTA) && !!q6 && q6.m === vL.m && !!h6b && h6b.b.length === 2 && !h6b.nota.includes(NOTA), [h6, q6, h6b]);
    ok('sin_errores', errores.length === 0, errores);
  } catch (e) { ok('sin_excepcion', false, String((e && e.stack) || e)); }
  if (b) await b.close();
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALPANTALLA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
