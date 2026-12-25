// D-18 (dueño 22-12): captura larga: un tramo del chat en UNA sola imagen, más alta que la pantalla.
//  C1 «Información» → «Captura larga» abre la selección con el último mensaje marcado y dice cómo elegir el tramo dentro de la barra de abajo, sin tapar nada
//  C2 marcados el primero y el último, la barra ofrece «Captura larga» y sale una imagen más alta que la pantalla, al ancho del chat
//  C3 está lo de dentro del tramo (la foto roja, la azul y el texto) y nada de lo de fuera (la foto verde de antes y la de después)
//  C4 un bloque de burbujas recibidas cortado por el tramo conserva su fondo
//  C5 nada se guarda solo; «Guardar» la deja en la galería y «Compartir» la entrega entera al teléfono; atrás la cierra y el chat queda como estaba
//  C6 un tramo que no cabe en una imagen lo dice y no enseña nada
//  C7 con las capturas bloqueadas en Ajustes no se ofrece ni en el menú ni en la barra
//  C9 mientras se hace, ningún mensaje está dos veces en la página · C10 un medio emoji en un mensaje no la impide
//  C11 memoria (24-12): en un teléfono modesto la imagen sale con menos puntos, no se rechaza, y las fotos entran a su tamaño a la vista
//  C12 la vista previa tiene una salida a la vista («Cerrar», 44 px, arriba a la derecha)
//  C13 mientras se prepara dice «Preparando…», y se quita al enseñarla · C14 dos toques seguidos en «Guardar» o «Compartir» = una sola vez
//  C15 si una imagen no acaba de cargar, se rinde y lo dice; otro toque mientras tanto contesta, y la siguiente captura sale
//  C16 un vídeo o un lienzo grande entra a su tamaño a la vista
//  C17 una llamada que entra (la capa más baja de las suyas) queda encima de la vista previa: se puede contestar y colgar
//  C8 un «ver una vez» sin abrir sale tapado: nunca su contenido
// Uso: node captlarga.js <dir_build>
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), shots = path.join(__dirname, 'shots_revision');
const out = (r, c) => { console.log('CAPTLARGA ' + JSON.stringify(r)); process.exit(c); };
(async () => {
  const r = { prueba: 'captlarga' }, mal = [], ok = (k, v, info) => { r[k] = v ? true : (info === undefined ? false : info); if (!v) mal.push(k); };
  const browser = await PW.chromium.launch(), radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' });
  await page.waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.vaultAppendMessage && window.NEXO_openGroupChat), null, { timeout: 30000 });
  const gid = await page.evaluate(async () => {
    const g = window.bleInterface.groups, beto = 'nxbbbbbbbb', caro = 'nxcccccccc', o = g.memberName.bind(g);
    g.memberName = (x) => ({ nxbbbbbbbb: 'Beto', nxcccccccc: 'Caro' })[String(x).toLowerCase()] || o(x);
    const id = g.create('Viaje a la playa', [beto, caro]).id, base = Date.now() - 3 * 3600e3;
    const foto = (c) => { const v = document.createElement('canvas'); v.width = 800; v.height = 600; const x = v.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 800, 600); return v.toDataURL('image/jpeg', 0.95).split(',')[1]; };
    let i = 0;
    const pon = (m) => { const n = i++; return window.vaultAppendMessage(id, Object.assign({ messageId: 'cl' + n + '_abcdefgh', timestamp: base + (n === 2 || n === 3 ? 60e3 + n * 1000 : n * 60e3), seq: n, groupId: id, status: 'read' }, m), true); };
    const mio = { _own: true, status: 'delivered' }, de = (q) => ({ _own: false, senderNexoId: q === 'b' ? beto : caro, senderName: q === 'b' ? 'Beto' : 'Caro' });
    const im = (c, x, mas) => { const p = foto(c); return Object.assign({ content: '[adjunto]', attachmentType: 'image', attachmentPayload: p, attachmentMeta: Object.assign({ format: 'jpeg', size: p.length }, mas || {}) }, x); };
    await pon(im('#00ff00', mio));                                                              // 0: fuera, antes
    await pon(Object.assign({ content: 'Esto queda fuera de la captura' }, de('b')));           // 1: fuera, mismo bloque que el 2
    await pon(Object.assign({ content: '¿Quién lleva la hielera el sábado?' }, de('b')));       // 2: PRIMERO del tramo
    await pon(Object.assign({ content: 'Yo puedo pasar por ella temprano 🚗' }, de('b')));         // 3
    await pon(im('#ff0000', mio));                                                              // 4
    for (let k = 0; k < 14; k++) await pon(Object.assign({ content: k % 3 ? 'Mensaje largo número ' + k + ' para que el tramo no quepa en la pantalla ni de lejos 🌊' : 'Va 👍' }, k % 2 ? mio : de(k % 4 ? 'c' : 'b'))); // 5-18
    await pon(im('#ff00ff', de('c'), { once: true }));                                          // 19: ver una vez, sin abrir
    await pon(im('#0000ff', de('c')));                                                          // 20
    await pon(Object.assign({ content: 'Listo, nos vemos allá' }, mio));                        // 21: ÚLTIMO del tramo
    await pon(Object.assign({ content: 'Esto también queda fuera' }, mio));                     // 22
    await pon(im('#00ff00', de('b')));                                                          // 23: fuera, después
    window.NEXO_openGroupChat(id); return id;
  });
  await page.waitForFunction(() => document.querySelectorAll('#messages-container .message[data-msg-id]').length >= 24, null, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('#messages-container img').length >= 4 && Array.from(document.querySelectorAll('#messages-container img')).every((i) => i.complete), null, { timeout: 20000 }); await sleep(500);
  const menu = () => page.evaluate(() => { document.getElementById('chat-contact-name').click(); return new Promise((res) => setTimeout(() => { const b = document.querySelector('.nx-info-opt.chat-capl'); if (b) b.click(); else { const p = document.querySelector('.nx-panel'); if (p) p.remove(); } res(!!b); }, 700)); });
  const barra = () => page.evaluate(() => ({ n: document.querySelectorAll('#messages-container .msg-selected').length, capl: !!document.getElementById('nexo-select-capl'), marcados: Array.from(document.querySelectorAll('#messages-container .msg-selected')).map((e) => e.dataset.msgId) }));
  const hasta = async (fn, ms, arg) => page.waitForFunction(fn, arg, { timeout: ms || 8000 }).then(() => true, () => false);
  const toca = async (n) => { await page.evaluate((x) => { const m = document.querySelector('.message[data-msg-id="cl' + x + '_abcdefgh"]'); m.click(); }, n); await hasta((x) => document.querySelector('.message[data-msg-id="cl' + x + '_abcdefgh"]').classList.contains('msg-selected'), 4000, n); };

  const abrio = await menu(); await hasta(() => !!document.getElementById('nexo-select-bar'));
  const b1 = await barra();
  // el aviso va una sola vez, dentro de la barra y entero: ni sobre el nombre del chat ni sobre los mensajes
  const aviso = await page.evaluate(() => { const T = 'Marca el primer y el último mensaje', es = Array.from(document.querySelectorAll('body *')).filter((e) => !e.children.length && e.textContent.includes(T) && e.getClientRects().length), q = document.getElementById('nexo-select-bar').getBoundingClientRect(), b = es[0] && es[0].getBoundingClientRect(); return es.length === 1 && b.height > 0 && b.top >= q.top && b.bottom <= q.bottom && b.left >= 0 && b.right <= innerWidth && es[0].scrollWidth <= es[0].clientWidth + 1 ? true : { n: es.length, b, q }; });
  ok('C1_menu', abrio && b1.n === 1 && b1.marcados[0] === 'cl23_abcdefgh' && aviso === true, { abrio, b1, aviso });

  // el tramo: 2 … 21 (se quita el 23, que ya venía marcado)
  await sleep(900); await toca(21); await toca(2); await page.evaluate(() => document.querySelector('.message[data-msg-id="cl23_abcdefgh"]').click());
  ok('C2_boton', await hasta(() => !!document.getElementById('nexo-select-capl') && document.querySelectorAll('#messages-container .msg-selected').length === 2));
  fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'captlarga_barra.png') });
  await page.evaluate(() => document.getElementById('nexo-select-capl').click());
  const doble = await page.evaluate(() => new Promise((res) => { let n = 0; window.__prep = 0; const f = () => { const q = document.getElementById('nexo-captura-prep'); if (q && /Preparando/.test(q.textContent) && q.getBoundingClientRect().height > 0) window.__prep++; n = Math.max(n, document.querySelectorAll('.message[data-msg-id="cl2_abcdefgh"]').length); if (document.getElementById('nexo-captura') || performance.now() - t0 > 20000) res(n); else requestAnimationFrame(f); }, t0 = performance.now(); f(); }));
  ok('C9_sin_mensajes_dobles', doble === 1, doble); // la copia no se confunde con el mensaje de verdad
  const sale = await hasta(() => { const i = document.querySelector('#nexo-captura .nx-capl-img'); return i && i.complete && i.naturalWidth > 0; }, 20000);
  ok('C2_sale', sale);
  ok('C13_preparando', await page.evaluate(() => window.__prep > 0 && !document.getElementById('nexo-captura-prep')));
  if (sale) {
    const m = await page.evaluate(async () => {
      const i = document.querySelector('#nexo-captura .nx-capl-img'), c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, n = { rojo: 0, azul: 0, verde: 0, magenta: 0 };
      for (let k = 0; k < d.length; k += 4) { const R = d[k] > 200, G = d[k + 1] > 200, B = d[k + 2] > 200, r0 = d[k] < 60, g0 = d[k + 1] < 60, b0 = d[k + 2] < 60; if (R && g0 && b0) n.rojo++; else if (r0 && g0 && B) n.azul++; else if (r0 && G && b0) n.verde++; else if (R && g0 && B) n.magenta++; }
      const mc = document.getElementById('messages-container'), e = c.width / mc.clientWidth, q = (id) => document.querySelector('#messages-container .message[data-msg-id="cl' + id + '_abcdefgh"]').getBoundingClientRect();
      // el fondo del bloque cortado: cerca de su borde izquierdo, a la altura del 2.º mensaje del tramo (el 3), no puede ser el fondo pelado
      const a = q(2), b = q(3), z = q(21), x = Math.round((b.left - mc.getBoundingClientRect().left + 5) * e);
      let claro = 0, filas = 0; for (let y = Math.round(45 * e); y < Math.round((45 + b.bottom - a.top) * e); y++) { const k = (y * c.width + x) * 4; filas++; if (d[k] + d[k + 1] + d[k + 2] > 30) claro++; }
      // y acaba donde acaba su último mensaje: queda aire hasta la foto roja
      const luz = (px, y) => { const k = (y * c.width + px) * 4; return d[k] + d[k + 1] + d[k + 2] > 30; }, xr = Math.round((q(4).right - mc.getBoundingClientRect().left - 30) * e);
      let fin = Math.round(100 * e); while (luz(x, fin)) fin++; let foto = Math.round(100 * e); while (!luz(xr, foto)) foto++;
      return { aire: (foto - fin) / e, w: c.width, h: c.height, e, n, alto: z.bottom - a.top, pantalla: innerHeight, cw: mc.clientWidth, claro, filas };
    });
    ok('C2_sin_aviso', await page.evaluate(() => !document.body.innerText.includes('Marca el primer y el último mensaje')));
    // lo que se ve es la captura, encima de todo, con sus dos botones enteros
    ok('C2_a_la_vista', await page.evaluate(() => ['.nx-capl-img', '#nexo-captura-guarda', '#nexo-captura-comparte'].every((s) => { const e = document.querySelector('#nexo-captura ' + s), b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = Math.min(innerHeight / 2, b.top + b.height / 2), t = document.elementFromPoint(x, s[0] === '#' ? b.top + b.height / 2 : y); return b.left >= 0 && b.right <= innerWidth && t === e; })));
    ok('C4_hay_bloque', await page.evaluate(() => ['1', '2', '3'].every((n) => document.querySelector('#messages-container .message[data-msg-id="cl' + n + '_abcdefgh"]').classList.contains('nx-blk'))));
    ok('C12_salida', await page.evaluate(() => { const e = document.getElementById('nexo-captura-cierra'); if (!e) return false; const b = e.getBoundingClientRect(); return b.width >= 44 && b.height >= 44 && b.right <= innerWidth && b.right > innerWidth - 40 && b.top >= 0 && b.bottom < 90 && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === e && e.textContent.trim() === 'Cerrar'; }));
    ok('C17_llamada_encima', await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;z-index:2147483600;'; document.body.insertBefore(d, document.body.firstChild); const v = document.elementFromPoint(innerWidth / 2, innerHeight / 2) === d; d.remove(); return v; }));
    r.medidas = m; const px = m.w * m.h;
    // de más: el nombre del chat, los márgenes y el nombre de quien escribe, que pasa a verse en el primer mensaje de un bloque cortado
    ok('C2_alta', m.h / m.e > m.pantalla * 1.3 && m.h / m.e - m.alto > 0 && m.h / m.e - m.alto < 130 && m.e >= 1, m);
    ok('C3_dentro', m.n.rojo > px * 0.01 && m.n.azul > px * 0.01, m.n); ok('C3_fuera', m.n.verde === 0, m.n); ok('C8_ver_una_vez', m.n.magenta === 0, m.n);
    ok('C4_aire', m.aire >= 4 && m.aire <= 9, m.aire); ok('C4_bloque', m.claro > m.filas * 0.6, [m.claro, m.filas]);
    await sleep(300); await page.screenshot({ path: path.join(shots, 'captlarga_vista.png') });
    ok('C5_nada_solo', !(nA.gallery || []).length && !(nA.shared || []).length);
    await page.evaluate(() => { for (const x of ['guarda', 'comparte']) for (let i = 0; i < 2; i++) document.getElementById('nexo-captura-' + x).click(); });
    for (let i = 0; i < 40 && !((nA.gallery || []).length && (nA.shared || []).length); i++) await sleep(100);
    await sleep(500); await page.evaluate(() => document.getElementById('nexo-captura-guarda').click()); await sleep(700);
    ok('C14_una_vez', (nA.gallery || []).length === 1 && (nA.shared || []).length === 1, [(nA.gallery || []).length, (nA.shared || []).length]);
    const gal = (nA.gallery || [])[0], sh = (nA.shared || [])[0], url = await page.evaluate(() => document.querySelector('#nexo-captura .nx-capl-img').src);
    ok('C5_guarda', !!gal && /^image\//.test(gal.mime) && url.endsWith(gal.base64)); ok('C5_comparte', !!sh && /^image\/(png|jpeg)$/.test(sh.mime) && url.endsWith(sh.base64));
    if (gal) fs.writeFileSync(path.join(shots, 'captlarga_imagen.' + (gal.mime === 'image/png' ? 'png' : 'jpg')), Buffer.from(gal.base64, 'base64'));
    await page.evaluate(() => window.__nexoHandleBack());
    ok('C5_atras', await hasta(() => !document.getElementById('nexo-captura') && document.body.classList.contains('chat-view-active') && document.querySelectorAll('[id="messages-container"]').length === 1 && !document.querySelector('.msg-selected')));
  }
  // C6: un tramo enorme
  const g2 = await page.evaluate(async () => { const id = window.bleInterface.groups.create('Largo', ['nxbbbbbbbb', 'nxcccccccc']).id, t0 = Date.now() - 3600e3; for (let n = 0; n < 40; n++) await window.vaultAppendMessage(id, { messageId: 'lg' + n + '_abcdefgh', content: ('Línea ' + n + ' ').repeat(110), _own: n % 2 === 0, senderNexoId: 'nxbbbbbbbb', status: 'read', timestamp: t0 + n * 1000, seq: n, groupId: id }, true); window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })); window.NEXO_openGroupChat(id); return id; });
  await hasta(() => document.querySelectorAll('#messages-container .message[data-msg-id^="lg"]').length >= 40, 20000); await sleep(500);
  await menu(); await hasta(() => !!document.getElementById('nexo-select-bar')); await sleep(900);
  await page.evaluate(() => document.querySelector('.message[data-msg-id="lg0_abcdefgh"]').click()); await hasta(() => !!document.getElementById('nexo-select-capl'));
  await page.evaluate(() => { const b = document.getElementById('nexo-select-capl'); if (b) b.click(); });
  ok('C6_largo', await hasta(() => document.body.innerText.includes('Es demasiado largo para una sola imagen')) && await page.evaluate(() => !document.getElementById('nexo-captura') && document.querySelectorAll('[id="messages-container"]').length === 1), g2);
  // C10 y C11: un chat con un medio emoji, un texto muy alto y doce fotos de 2000 × 1500, en un teléfono de 2 GB
  const g3 = await page.evaluate(async () => {
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, get: () => 2 });
    const id = window.bleInterface.groups.create('Modesto', ['nxbbbbbbbb', 'nxcccccccc']).id, t0 = Date.now() - 3600e3, v = document.createElement('canvas'); v.width = 2000; v.height = 1500;
    const x = v.getContext('2d'); for (let k = 0; k < 4000; k++) { x.fillStyle = 'hsl(' + (k * 47 % 360) + ',80%,50%)'; x.fillRect((k * 131) % 2000, (k * 71) % 1500, 60, 40); }
    const f = v.toDataURL('image/jpeg', 0.9).split(',')[1], pon = (n, m) => window.vaultAppendMessage(id, Object.assign({ messageId: 'md' + n + '_abcdefgh', _own: n % 2 === 0, senderNexoId: 'nxbbbbbbbb', status: 'read', timestamp: t0 + n * 1000, seq: n, groupId: id }, m), true);
    await pon(0, { content: 'Cortado aquí \ud83d' }); for (let n = 1; n < 13; n++) await pon(n, { content: '[adjunto]', attachmentType: 'image', attachmentPayload: f, attachmentMeta: { format: 'jpeg', size: f.length } });
    for (let n = 13; n < 25; n++) await pon(n, { content: ('Línea ' + n + ' ').repeat(110) });
    window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })); window.NEXO_openGroupChat(id); return id;
  });
  await hasta(() => document.querySelectorAll('#messages-container .message[data-msg-id^="md"]').length >= 25 && Array.from(document.querySelectorAll('#messages-container img')).filter((i) => i.naturalWidth > 1000 && i.complete).length >= 12, 20000); await sleep(500);
  await menu(); await hasta(() => !!document.getElementById('nexo-select-bar')); await sleep(900);
  // C16: un lienzo de 3000 × 2000 (el mismo camino que el cuadro de un vídeo) que se ve a 240 px
  await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; c.id = 'lienzo-grande'; c.style.cssText = 'width:240px;height:160px;display:block;'; const x = c.getContext('2d'); for (let k = 0; k < 3000; k++) { x.fillStyle = 'hsl(' + (k * 53 % 360) + ',80%,50%)'; x.fillRect((k * 137) % 3000, (k * 91) % 2000, 50, 40); } document.querySelector('.message[data-msg-id="md1_abcdefgh"]').appendChild(c); });
  // C15: la imagen no acaba nunca de cargar
  const marca = async () => { await page.evaluate(() => document.querySelector('.message[data-msg-id="md20_abcdefgh"]').click()); return hasta(() => !!document.getElementById('nexo-select-capl')); };
  const otra = async () => { await menu(); await hasta(() => !!document.getElementById('nexo-select-bar')); await sleep(900); const si = await marca(); await page.evaluate(() => { const b = document.getElementById('nexo-select-capl'); if (b) b.click(); }); return si; };
  await marca();
  await page.evaluate(() => { window.__desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); window.NEXO_CAP_TOPE_MS = 6000; window.__avisos = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => window.__avisos.push(n.textContent || '')))).observe(document.body, { childList: true });
    Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, get: window.__desc.get, set(u) { if (/^data:image\/svg/.test(u) && u.length > 5000) return; window.__desc.set.call(this, u); } }); });
  await page.evaluate(() => document.getElementById('nexo-select-capl').click()); await sleep(300);
  const n1 = await page.evaluate(() => window.__avisos.filter((x) => /Preparando/.test(x)).length), t15 = Date.now(), toco = await otra(); await sleep(200);
  const n2 = await page.evaluate(() => window.__avisos.filter((x) => /Preparando/.test(x)).length), rinde = await hasta(() => window.__avisos.some((x) => /No se pudo hacer la captura/.test(x)) && !document.getElementById('nexo-captura-prep'), 12000);
  await page.evaluate(() => { Object.defineProperty(HTMLImageElement.prototype, 'src', window.__desc); delete window.NEXO_CAP_TOPE_MS; });
  ok('C15_no_se_atora', n1 >= 1 && toco && n2 > n1 && rinde, { n1, toco, n2, rinde, ms: Date.now() - t15 });
  await menu(); await hasta(() => !!document.getElementById('nexo-select-bar')); await sleep(900);
  // lo que entra en la imagen: el tamaño de cada foto dentro del SVG
  await page.evaluate(() => { const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); window.__svgs = []; Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, get: d.get, set(u) { if (/^data:image\/svg/.test(u) && u.length > 20000) window.__svgs.push(u); d.set.call(this, u); } }); });
  await page.evaluate(() => document.querySelector('.message[data-msg-id="md0_abcdefgh"]').click()); await hasta(() => !!document.getElementById('nexo-select-capl'));
  // memoria de los procesos que pintan, antes y en el peor momento (solo se apunta: depende de la máquina)
  const mem = () => { let t = 0; for (const p of fs.readdirSync('/proc')) { if (!/^\d+$/.test(p)) continue; try { if (/--type=(renderer|gpu-process)/.test(fs.readFileSync('/proc/' + p + '/cmdline', 'utf8'))) t += +(/RssAnon:\s+(\d+)/.exec(fs.readFileSync('/proc/' + p + '/status', 'utf8')) || [0, 0])[1] / 1024; } catch (e) { /* ya no está */ } } return Math.round(t); };
  const m0 = fs.existsSync('/proc') ? mem() : 0, t11 = Date.now(); let pico = m0; const iv = m0 ? setInterval(() => { pico = Math.max(pico, mem()); }, 20) : 0;
  await page.evaluate(() => { const b = document.getElementById('nexo-select-capl'); if (b) b.click(); });
  ok('C10_medio_emoji', await hasta(() => { const i = document.querySelector('#nexo-captura .nx-capl-img'); return i && i.complete && i.naturalWidth > 0; }, 20000), g3);
  clearInterval(iv); r.memoria_MB = { antes: m0, pico, de_mas: pico - m0, ms: Date.now() - t11 };
  const c11 = await page.evaluate(async () => {
    const i = document.querySelector('#nexo-captura .nx-capl-img'), e = i ? i.naturalWidth / document.getElementById('messages-container').clientWidth : 0, fs = [];
    for (const u of window.__svgs) for (const x of decodeURIComponent(u).match(/data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{2000,}/g) || []) { const y = new Image(); y.src = x; await y.decode(); fs.push(y.naturalWidth); }
    return { puntos: i ? i.naturalWidth * i.naturalHeight : 0, e, fs, dpr: devicePixelRatio, ancho: innerWidth };
  });
  r.C11 = c11; ok('C11_puntos', c11.puntos > 0 && c11.puntos <= 8e6 && c11.e >= 1, c11);
  ok('C11_fotos', c11.fs.length >= 12 && c11.fs.every((x) => x >= c11.ancho * 0.5 && x <= c11.ancho * c11.dpr * 1.1), c11);
  await page.evaluate(() => { const b = document.getElementById('nexo-captura-cierra'); if (b) b.click(); }); ok('C12_cierra', await hasta(() => !document.getElementById('nexo-captura'), 3000));
  // C7: con las capturas bloqueadas
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })); window.dispatchEvent(new CustomEvent('nexo:ui:profile')); setTimeout(() => { const b = document.getElementById('nexo-open-settings'); if (b) b.click(); }, 500); });
  const caja = await hasta(() => !!document.getElementById('nexo-sec-secure')); await sleep(500);
  if (caja) await page.evaluate(() => { const c = document.getElementById('nexo-sec-secure'); c.checked = true; c.dispatchEvent(new Event('change')); });
  await sleep(800); await page.evaluate((x) => { for (let i = 0; i < 6 && (document.getElementById('nexo-settings-sheet') || document.getElementById('nexo-profile-sheet')); i++) window.__nexoHandleBack(); window.NEXO_openGroupChat(x); }, gid);
  await hasta(() => !!document.querySelector('.message[data-msg-id="cl21_abcdefgh"]'), 15000); await sleep(800);
  const m7 = await menu();
  ok('C7_menu', caja && m7 === false, { caja, m7 });
  r.resultado = mal.length ? 'FALLO' : 'OK'; r.mal = mal; out(r, mal.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 400) }, 1));
