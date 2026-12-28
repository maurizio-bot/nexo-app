// D-20 (dueño 26-12, «Solo app»): Ajustes → «Apoya a Nexbeat», en Chromium con la app entera y un Google Play de mentira:
//  A  apagado no sale; encendido, tampoco en la APK de GitHub (ni lleva el código nativo ni la biblioteca de cobro)
//  B  los montos son los que dice Google (los que haya, ordenados, en su moneda), ninguno escrito en la app; caben en un teléfono estrecho
//  C  paga el elegido, una sola vez aunque se toque dos; hecho, cancelado, pendiente, fallo, sin internet (con Reintentar), sin Google Play, sin productos
//  D  un pago a medias se confirma al abrir la app; sin nada a medias no se pregunta a Google; no se guarda monto ni recibo
//  E  dice «No es deducible de impuestos» y en ningún idioma se habla de donación
// Uso: node apoyopant.js <dir_build>   (SALIDA_FOTO=<carpeta>: capturas)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist'), FOTO = process.env.SALIDA_FOTO, ROOT = path.join(__dirname, '../..');
const lee = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
(async () => {
  const mal = [], chk = (k, v) => { if (v !== true) mal.push(k); };
  const tienda = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-tienda-')); fs.cpSync(dist, tienda, { recursive: true });
  fs.writeFileSync(path.join(tienda, 'index.html'), fs.readFileSync(path.join(dist, 'index.html'), 'utf8').replace(/__NEXO_STORE__/g, '1'));
  const browser = await PW.chromium.launch(), logs = [];
  const abre = async (dir, on, seed) => {
    const radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true }), g = { pide: [], di: {} }, p0 = n.plugin.bind(n);
    n.plugin = () => Object.assign(p0(), { apoyo: async (a) => { g.pide.push(a.que + (a.id ? ':' + a.id : '')); const r = g.di[a.que]; return typeof r === 'function' ? r(a) : r || { estado: 'error' }; } });
    radio.add(n); n.load();
    const nueva = browser.newPage.bind(browser), b = { newPage: async (o) => { const p = await nueva(o); await p.addInitScript(([si, s]) => { if (si) window.NEXO_APOYO = true; if (s) localStorage.setItem('nexo_apoyo_medias', '1'); }, [on, seed]); return p; } };
    const { page } = await bootPhone(b, 'A', n, dir, { phone: true, logs, seedName: 'Laura', lang: 'es' });
    return { page, g };
  };
  const hoja = (p) => p.evaluate(() => { const h = document.getElementById('nexo-settings-sheet'); if (h) h.remove(); window.__nexoOpenSettings(); return !!document.querySelector('.nx-set-row[data-sec="apoyo"]'); });
  const ve = (p) => p.evaluate(() => { const c = document.querySelector('.nx-set-pane[data-sec="apoyo"]'), v = (e) => !!e && e.checkVisibility(), b = c.querySelector('.nx-apoyo-paga'), W = innerWidth;
    return { montos: Array.from(c.querySelectorAll('.nx-apoyo-m')).filter(v).map((x) => (x.getAttribute('aria-checked') === 'true' ? '*' : '') + x.textContent).join(' '), boton: v(b) ? b.textContent + (b.disabled ? ' (no)' : '') : '', aviso: (c.querySelector('.nx-apoyo-aviso') || {}).textContent || '', logo: (() => { const l = c.querySelector('.nx-apoyo-pulpo'); return l && l.naturalWidth ? Math.min(l.offsetWidth, l.offsetHeight) : 0; })(), titulo: (c.querySelector('h2') || {}).textContent || '', texto: c.innerText, cabe: Array.from(c.querySelectorAll('*')).every((x) => { const r = x.getBoundingClientRect(); return !r.width || (r.left >= -0.5 && r.right <= W + 0.5 && x.scrollWidth <= x.clientWidth + 1); }) }; });
  const espera = async (p, f) => { let v; for (let i = 0; i < 60; i++) { v = await ve(p); if (f(v)) return v; await sleep(50); } return v; };
  const seccion = async (p) => { await hoja(p); await p.evaluate(() => document.querySelector('.nx-set-row[data-sec="apoyo"]').click()); return espera(p, (v) => v.logo && !/Consultando/.test(v.boton)); };
  const toca = (p, sel, veces) => p.evaluate(([s, n]) => { for (let i = 0; i < n; i++) document.querySelector('.nx-set-pane[data-sec="apoyo"] ' + s).click(); }, [sel, veces || 1]);
  const foto = async (p, x) => { if (FOTO) { await sleep(300); await p.screenshot({ path: path.join(FOTO, x + '.png') }); } };
  try {
    // A y D (nada a medias: a los 12 s no se pregunta nada)
    const [gh, off, T, R] = await Promise.all([abre(dist, true, true), abre(tienda, false, true), abre(tienda, true, false), abre(tienda, true, true)]);
    chk('A_github', !(await hoja(gh.page))); chk('A_apagado', !(await hoja(off.page))); chk('A_encendido', await hoja(T.page));
    const kt = (v) => fs.readdirSync(path.join(ROOT, 'plugins/nexo-ble/android/src', v, 'java/com/nexo/ble')).map((f) => lee('plugins/nexo-ble/android/src/' + v + '/java/com/nexo/ble/' + f)).join('\n'), gr = lee('plugins/nexo-ble/android/build.gradle');
    chk('A_nativo_solo_tienda', /billingclient/.test(kt('release')) && !/billingclient|apoyoImpl/.test(kt('debug') + kt('main')) && /releaseImplementation 'com\.android\.billingclient:billing:/.test(gr) && (gr.match(/billingclient/g) || []).length === 1);
    chk('A_interruptor', /export var APOYO_ON = false;/.test(lee('src/ui/store_flag.js')));
    R.g.di.recoge = { estado: 'hecho' };
    const { page: p, g } = T; await foto(p, '1_ajustes');
    // B
    const M = [{ id: 'apoyo_3', precio: 'MX$101.00', micros: 101e6 }, { id: 'apoyo_1', precio: 'MX$21.00', micros: 21e6 }, { id: 'apoyo_2', precio: 'MX$51.00', micros: 51e6 }];
    g.di.precios = { estado: 'ok', montos: M }; let v = await seccion(p);
    chk('B_los_de_google ' + v.montos, v.montos === 'MX$21.00 *MX$51.00 MX$101.00' && v.boton === 'Apoyar con MX$51.00' && v.cabe && v.logo === 84);
    chk('B_ninguno_escrito', !/\$\s?\d|MXN|pesos/i.test(lee('src/ui/apoyo.js') + kt('release')));
    chk('E_deducible', /No es deducible de impuestos\./.test(v.texto) && /Google se queda una parte/.test(v.texto) && /funciona igual si apoyas o no/.test(v.texto));
    // C
    g.di.paga = { estado: 'cancelado' }; await toca(p, '.nx-apoyo-m:first-child'); await toca(p, '.nx-apoyo-paga', 2); v = await espera(p, (x) => !/\(no\)/.test(x.boton));
    chk('C_cancela ' + JSON.stringify([g.pide, v.aviso, v.boton]), g.pide.filter((x) => /^paga/.test(x)).join() === 'paga:apoyo_1' && v.aviso === '' && v.boton === 'Apoyar con MX$21.00');
    g.di.paga = { estado: 'error' }; await toca(p, '.nx-apoyo-paga'); v = await espera(p, (x) => !!x.aviso); chk('C_falla ' + v.aviso, /No se pudo hacer el pago/.test(v.aviso) && v.boton === 'Apoyar con MX$21.00');
    let suelta; g.di.paga = () => new Promise((ok) => { suelta = ok; }); await toca(p, '.nx-apoyo-m:last-child'); await toca(p, '.nx-apoyo-paga', 2); await sleep(150); await toca(p, '.nx-apoyo-m:first-child'); v = await ve(p);
    chk('C_una_vez ' + v.boton, g.pide.filter((x) => x === 'paga:apoyo_3').length === 1 && v.boton === 'Apoyar con MX$101.00 (no)' && v.montos.endsWith('*MX$101.00'));
    suelta({ estado: 'hecho' }); v = await espera(p, (x) => x.titulo === 'Gracias'); chk('C_gracias ' + v.titulo, v.titulo === 'Gracias' && /siga gratis para todos/.test(v.texto) && v.cabe); await foto(p, '3_gracias');
    const alm = await p.evaluate(() => JSON.stringify(Object.assign({}, localStorage))); chk('D_no_guarda', !/101\.00|apoyo_3|MX\$/.test(alm));
    await toca(p, '.nx-apoyo-cierra'); chk('C_cierra', await p.evaluate(() => !document.querySelector('.nx-set-pane.on') && document.querySelector('.nx-set-list').checkVisibility()));
    g.di.paga = { estado: 'pendiente' }; await seccion(p); await toca(p, '.nx-apoyo-paga'); v = await espera(p, (x) => x.titulo === 'Pago pendiente'); chk('C_pendiente ' + v.titulo, v.titulo === 'Pago pendiente' && !/Gracias/.test(v.texto));
    g.di.precios = { estado: 'red' }; v = await seccion(p); chk('C_sin_red ' + JSON.stringify([v.aviso, v.boton]), /Revisa tu internet/.test(v.aviso) && v.boton === 'Reintentar' && !v.montos);
    g.di.precios = { estado: 'ok', montos: [{ id: 'apoyo_1', precio: 'Rp1.234.567.890', micros: 9 }, { id: 'apoyo_2', precio: 'Rp2.234.567.890', micros: 10 }, { id: 'apoyo_3', precio: 'Rp3.234.567.890', micros: 11 }] };
    await p.setViewportSize({ width: 320, height: 640 }); await toca(p, '.nx-apoyo-paga'); v = await espera(p, (x) => !!x.montos); chk('B_estrecho ' + v.montos, v.cabe && /\*Rp2/.test(v.montos)); await p.setViewportSize({ width: 393, height: 851 });
    g.di.precios = { estado: 'sin_tienda' }; v = await seccion(p); chk('C_sin_google ' + v.aviso, /no se puede pagar con Google Play/.test(v.aviso) && v.boton === '');
    g.di.precios = { estado: 'ok', montos: [] }; v = await seccion(p); chk('C_sin_productos ' + v.aviso, /Todavía no está disponible/.test(v.aviso) && v.boton === 'Reintentar');
    if (FOTO) { g.di.precios = { estado: 'ok', montos: [20, 50, 100].map((x, i) => ({ id: 'apoyo_' + (i + 1), precio: '$' + x + '.00', micros: x })) }; await seccion(p); await foto(p, '2_apoya'); }
    // D
    for (let i = 0; i < 150 && !R.g.pide.length; i++) await sleep(100); await sleep(200);
    chk('D_confirma ' + R.g.pide, R.g.pide.join() === 'recoge' && await R.page.evaluate(() => localStorage.getItem('nexo_apoyo_medias') === null));
    chk('D_nada_que_preguntar', !T.g.pide.includes('recoge') && !gh.g.pide.length && !off.g.pide.length);
    // E: cada idioma tiene sus textos y ninguno habla de donación
    const dir = path.join(ROOT, 'src/ui/i18n'), ap = fs.readdirSync(dir).filter((f) => /_c\.js$/.test(f)).map((f) => [f, (fs.readFileSync(path.join(dir, f), 'utf8').match(/^ {2}ap_\w+: .*$/gm) || [])]);
    chk('E_idiomas', ap.length === 29 && ap.every((x) => x[1].length === 15 && /\{p\}/.test(x[1].join())) && !ap.some((x) => /donaci|donat|donaz|doaç|\bun don\b|spende|пожертв|bağış|تبرع|捐|寄付|기부/i.test(x[1].join(' '))));
  } catch (e) { mal.push(String(e && e.stack).slice(0, 400)); }
  logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3).forEach((l) => mal.push(l));
  mal.forEach((m) => console.log('MAL ' + m)); console.log('APOYOPANT ' + JSON.stringify({ fallos: mal, resultado: mal.length ? 'FALLO' : 'OK' }));
  await browser.close(); fs.rmSync(tienda, { recursive: true, force: true }); process.exit(mal.length ? 1 : 0);
})();
