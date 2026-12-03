// Modo sol rehecho (dueño 02-12: «cambiar solo algunas cosas, no todo»; capturas: emojis de reacciones en negativo y burbujas propias
// LARGAS borrosas y blancas en la tablet por el filtro anidado). Ahora sin filtros: sol_pintor.js recalcula solo los colores de la
// interfaz. En Chromium (el mismo motor del WebView), chat con emojis y una burbuja propia larga, la lista y Ajustes:
//  S1  ni <html> ni ningún elemento lleva filtro de inversión;
//  S2  todo texto visible se lee: contraste ≥ 3 contra su fondo (lista de los que no, si hay) en el chat, la lista y Ajustes;
//  S3  tus burbujas, emojis y fotos no cambian: el mismo fondo/color calculado que en oscuro;
//  S4  el fondo de la app y la letra pasan a claro/oscuro (gris claro, no blanco);
//  S5  al salir del modo sol todo vuelve exactamente como estaba (estilos en línea incluidos);
//  S6  la cuenta de colores (pura): negro → gris claro 232, blanco → negro, y un color de la marca se queda en el mismo tono;
//  S8  (dueño 03-12, foto del modo concierto al sol: amarillo «intermedio» café, rojo rosa, botones perdidos en el fondo) los
//      colores con significado (.nx-sem: esferas y leyenda) quedan EXACTOS como en oscuro y con aro oscuro; una capa clara muy
//      transparente (botón de la interfaz oscura) al sol se distingue del fondo (contraste ≥ 1,4 entre botón y fondo);
//  S7  (dueño 02-12, foto: «en modo sol los mensajes recibidos ni se leen») con un FONDO ELEGIDO en el chat, la letra de lo recibido
//      y el nombre de la cabecera se leen (contraste ≥ 3 contra el fondo aclarado). Antes todo lo de dentro del fondo quedaba oscuro.
// Uso: node solcontraste.js <dir_build> [carpeta_capturas]
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { importSrc } = require('./srcmod');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist');
const out = process.argv[3] ? path.resolve(process.argv[3]) : null;
if (out) fs.mkdirSync(out, { recursive: true });
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };

// En la página: textos visibles con poco contraste contra su fondo
function scan() {
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const parse = (s) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s || ''); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const keep = '.message.own, .emoji-jumbo, .msg-sticker, .nx-btn-p, .send-btn, #ble-fab-btn, .ble-unread-badge, .nx-btn-primary, .ble-contact-avatar, .ble-online-avatar, .nx-person-av, .chat-contact-avatar'; // lo que no cambia: como en oscuro
  const bgOf = (el) => {
    // capas de fondo de abajo arriba: se mezclan los colores semitransparentes; un degradado o una imagen = no se sabe (se salta)
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') {
        // un degradado: la media de sus colores (opaca); una imagen: no se sabe
        const st = (cs.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map(parse).filter(Boolean);
        if (/url\(/.test(cs.backgroundImage) || !st.length) { bgOf.why = (e.id || e.className || e.tagName) + ': ' + cs.backgroundImage.slice(0, 80); return null; }
        layers.push([0, 1, 2].map((k) => st.reduce((a, c) => a + c[k], 0) / st.length).concat([1])); break;
      }
      const c = parse(cs.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let base = parse(getComputedStyle(document.body).backgroundColor) || [0, 0, 0, 1];
    if (base[3] < 1) base = [0, 0, 0, 1];
    let col = base.slice(0, 3);
    for (let i = layers.length - 1; i >= 0; i--) { const L = layers[i]; col = col.map((x, k) => x * (1 - L[3]) + L[k] * L[3]); }
    return col;
  };
  const bad = []; let n = 0; const skip = new Set();
  const all = document.querySelectorAll('body *');
  for (const el of all) {
    if (el.closest(keep) || /^(SCRIPT|STYLE|SVG|PATH|IMG|VIDEO|CANVAS|OPTION)$/i.test(el.tagName)) continue;
    const txt = Array.from(el.childNodes).filter((x) => x.nodeType === 3).map((x) => x.textContent).join('').trim();
    if (!txt || !/[A-Za-zÁÉÍÓÚáéíóúñÑ0-9]/.test(txt)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    let hid = false; for (let e = el; e; e = e.parentElement) { const c2 = getComputedStyle(e); if (c2.display === 'none' || +c2.opacity < 0.05) { hid = true; break; } }
    if (hid) continue;
    if (/text/.test(cs.backgroundClip + cs.webkitBackgroundClip) || /rgba\(0, 0, 0, 0\)|transparent/.test(cs.webkitTextFillColor || '')) continue; // letra con degradado
    const fg = parse(cs.color), bg = bgOf(el);
    if (!fg || !bg) { skip.add(bgOf.why || '?'); continue; }
    const f = fg.slice(0, 3).map((x, k) => x * fg[3] + bg[k] * (1 - fg[3]));
    const L1 = lum(f), L2 = lum(bg), cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    n++;
    if (cr < 3) bad.push({ t: txt.slice(0, 30), id: el.id || '', cls: String(el.className || '').slice(0, 40), cr: Math.round(cr * 10) / 10 });
  }
  return { n, bad: bad.slice(0, 12), nBad: bad.length, skip: Array.from(skip).slice(0, 5) };
}
function snapshot() {
  const own = Array.from(document.querySelectorAll('.message.own')).map((e) => { const c = getComputedStyle(e); return c.backgroundImage + '|' + c.backgroundColor + '|' + c.color; });
  // solo lo que lleva color (otras cosas en línea —tamaños, posiciones— cambian solas mientras tanto)
  const inl = Array.from(document.querySelectorAll('[style]')).map((e) => e.getAttribute('style').split(';').filter((d) => /#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b|\bblack\b/i.test(d)).join(';')).filter(Boolean).sort().join('§'); // como conjunto: entre una foto y otra pueden aparecer o irse avisos
  const filt = [getComputedStyle(document.documentElement).filter].concat(Array.from(document.querySelectorAll('body *')).map((e) => getComputedStyle(e).filter).filter((f) => /invert/.test(f)));
  return { own, inl, filt, bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color };
}
(async () => {
  const r = { prueba: 'solcontraste' };
  const { solMapColor } = await importSrc('ui/sol_pintor.js');
  const k = solMapColor(0, 0, 0), w = solMapColor(255, 255, 255), cy = solMapColor(0, 200, 255);
  r.S6_cuenta = k.join() === '232,232,232' && w.join() === '0,0,0' && cy[2] > cy[0];
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const logs = [];
  const [A, B] = (await Promise.all([bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' }), bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Beto', lang: 'es' })])).map((x) => x.page || x);
  const shot = async (name) => { if (out) { await sleep(500); await A.screenshot({ path: path.join(out, name + '.png') }); } };
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100; i++) { await sleep(150); const ok = await A.evaluate(() => !!document.querySelector('#ble-new-device button')); if (ok) break; }
  await click(A, '#ble-new-device button'); await sleep(1500);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const send = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').dispatchEvent(new MouseEvent('click', { bubbles: true })); }, t);
  await click(A, '#main-contacts-list .ble-contact-row'); await sleep(500);
  await send(A, 'Hola B, ¿qué tal? 😀'); await sleep(1500);
  await click(B, '#main-contacts-list .ble-contact-row'); await sleep(500);
  await send(B, 'Muy bien, ¿y tú? Esto es un mensaje un poco más largo para ver cómo se lee al sol. 🌞'); await sleep(1500);
  await send(A, '👍'); await sleep(300);
  await send(A, ('Una burbuja propia muy larga, como un diagnóstico pegado en el chat. ').repeat(6).trim()); await sleep(2000);
  const dark = await A.evaluate(snapshot);
  await shot('01_chat_oscuro');
  await A.evaluate(() => window.__nexoSol.setModoSol('claro')); await sleep(400);
  const sol = await A.evaluate(snapshot);
  const chat = await A.evaluate(scan);
  await shot('02_chat_sol');
  await A.evaluate(() => window.__nexoSol.setModoSol('oscuro')); await sleep(300);
  const back = await A.evaluate(snapshot);
  if (back.inl !== dark.inl) { const a = dark.inl.split('§'), b = back.inl.split('§'); r.S5_dif = a.map((x, i) => x !== b[i] ? [x, b[i]] : null).filter(Boolean).slice(0, 3).concat([a.length, b.length]); }
  r.S5_vuelve_igual = back.inl === dark.inl && back.bg === dark.bg && back.fg === dark.fg && back.own.join() === dark.own.join() && sol.inl !== dark.inl;
  await A.evaluate(() => window.__nexoSol.setModoSol('claro')); await sleep(300);
  r.S1_sin_filtros = sol.filt.length === 1 && sol.filt[0] === 'none';
  r.S3_tus_burbujas_igual = sol.own.length >= 2 && sol.own.join() === dark.own.join();
  r.S4_fondo = sol.bg + ' / ' + sol.fg;
  const bgN = (/(\d+), (\d+), (\d+)/.exec(sol.bg) || []).slice(1).map(Number), fgN = (/(\d+), (\d+), (\d+)/.exec(sol.fg) || []).slice(1).map(Number);
  r.S4_claro = bgN.length === 3 && bgN.every((x) => x >= 200 && x <= 240) && fgN.every((x) => x <= 60);
  // S7: fondo elegido oscuro (#204060) en el chat, al sol: se pinta con el velo gris claro (wallpaper.js SOL_VELO)
  const wpImg = await A.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#204060'; g.fillRect(0, 0, 64, 64); return c.toDataURL('image/png'); });
  await A.evaluate((img) => window.setChatWallpaper(img), wpImg); await sleep(800);
  await shot('02b_chat_sol_fondo');
  r.S7 = await A.evaluate(() => {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/, lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const wp = document.querySelector('[data-nexo-wp]:not([data-nexo-wp=""])'); if (!wp) return { error: 'sin fondo' };
    const v = (m.exec(wp.style.backgroundImage) || []).slice(1).map(Number); // el velo
    const bg = [0x20, 0x40, 0x60].map((x, k) => v[k] * v[3] + x * (1 - v[3]));
    const cr = (el) => { if (!el) return null; const c = (m.exec(getComputedStyle(el).color) || []).slice(1).map(Number); const a = c[3] === undefined || isNaN(c[3]) ? 1 : c[3]; const f = c.slice(0, 3).map((x, k) => x * a + bg[k] * (1 - a)); const L1 = lum(f), L2 = lum(bg); return Math.round((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) * 10) / 10; };
    const rec = Array.from(document.querySelectorAll('.message.other .msg-content')).pop();
    return { velo: v.join(), recibido: cr(rec), nombre: cr(document.getElementById('chat-contact-name') || document.querySelector('.chat-contact-name')) };
  });
  // S8: esferas del modo concierto y un botón con capa clara transparente, pintados como los pinta concierto_ui.js (estilo en línea)
  r.S8 = await A.evaluate(() => {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/, lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;padding:10px;z-index:9;background:var(--nx-bg,#0b0c1a)'; document.body.appendChild(box);
    const cols = { yellow: '#f5c400', red: '#ef4444', green: '#20c35a', blue: '#2f7bff' }, dots = {};
    Object.keys(cols).forEach((k) => { const i = document.createElement('i'); i.className = 'nx-sem'; i.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:50%'; i.style.background = cols[k]; box.appendChild(i); dots[k] = i; });
    const b = document.createElement('button'); b.style.cssText = 'display:block;padding:13px;border:none;background:rgba(255,255,255,0.10)'; b.textContent = 'Pantalla de luz'; box.appendChild(b);
    return new Promise((ok) => setTimeout(() => {
      const hex = (s) => { const c = (m.exec(s) || []).slice(1, 4).map(Number); return '#' + c.map((x) => (x < 16 ? '0' : '') + x.toString(16)).join(''); };
      const igual = Object.keys(cols).every((k) => hex(getComputedStyle(dots[k]).backgroundColor) === cols[k]);
      const aro = /rgba\(0, 0, 0/.test(getComputedStyle(dots.yellow).boxShadow);
      const fondo = (m.exec(getComputedStyle(box).backgroundColor) || []).slice(1, 4).map(Number), cb = (m.exec(getComputedStyle(b).backgroundColor) || []).slice(1).map(Number);
      const a = cb[3] === undefined || isNaN(cb[3]) ? 1 : cb[3], mez = cb.slice(0, 3).map((x, k) => x * a + fondo[k] * (1 - a));
      const L1 = lum(mez), L2 = lum(fondo), cr = Math.round((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) * 100) / 100;
      box.remove(); ok({ igual, aro, boton: cr, amarillo: getComputedStyle(dots.yellow).backgroundColor });
    }, 300));
  });
  r.S8_significado_y_botones = !!r.S8 && r.S8.igual && r.S8.aro && r.S8.boton >= 1.4;
  r.S7_fondo_se_lee = !!r.S7 && r.S7.recibido >= 3 && (r.S7.nombre === null || r.S7.nombre >= 3);
  await A.evaluate(() => window.clearChatWallpaper()); await sleep(400);
  await A.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }))); await sleep(500);
  const lista = await A.evaluate(scan);
  await shot('03_lista_sol');
  await click(A, '#nexo-profile-btn'); await sleep(700);
  const perfil = await A.evaluate(scan);
  await shot('04_perfil_sol');
  // Ajustes (la tarjeta del perfil) y, dentro, el primer apartado
  const tapText = (t) => A.evaluate((t) => { const el = Array.from(document.querySelectorAll('body *')).filter((e) => e.offsetParent && e.children.length < 6 && (e.textContent || '').trim().indexOf(t) === 0).pop(); if (el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; } return false; }, t);
  r.abre_ajustes = await tapText('Ajustes'); await sleep(800);
  const ajustes = await A.evaluate(scan);
  await shot('05_ajustes_sol');
  r.abre_apariencia = await tapText('Apariencia'); await sleep(800);
  const apariencia = await A.evaluate(scan);
  await shot('06_apariencia_sol');
  r.S2_chat = chat; r.S2_lista = lista; r.S2_perfil = perfil; r.S2_ajustes = ajustes; r.S2_apariencia = apariencia;
  r.S2_se_lee = [chat, lista, perfil, ajustes].every((x) => x.n > 3 && x.nBad === 0) && apariencia.nBad === 0;
  r.registro = logs.filter((l) => /\[SOL\]/.test(l)).slice(0, 4);
  r.errores = logs.filter((l) => / error: /i.test(l) && /sol/i.test(l)).slice(0, 4);
  r.resultado = ['S1_sin_filtros', 'S2_se_lee', 'S3_tus_burbujas_igual', 'S4_claro', 'S5_vuelve_igual', 'S6_cuenta', 'S7_fondo_se_lee', 'S8_significado_y_botones'].every((x) => r[x] === true) && !r.errores.length ? 'OK' : 'FALLO';
  console.log('SOLCONTRASTE ' + JSON.stringify(r));
  await browser.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('SOLCONTRASTE ' + JSON.stringify({ prueba: 'solcontraste', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
