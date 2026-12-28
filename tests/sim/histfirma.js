// SEG-F (dueño 22-12): en el chat del grupo, lo que trajo otro miembro y no se pudo comprobar va entre dos avisos centrados, uno por serie:
// «Estos mensajes están sin verificar» antes del primero y «Desde aquí, mensajes verificados» donde vuelven los comprobados. Nada en cada burbuja.
//  L1 comprobados → sin verificar → comprobados: los dos avisos, en su sitio (captura histfirma.png).
//  L2 todo comprobado: ningún aviso · L3 un solo mensaje · L4 la serie es lo último: solo el primero · L5 cambio de día dentro de la serie.
//  L6 al cargar los anteriores · L7 uno que llega tarde dentro y fuera de una serie · L8 al borrar el primero, el último y la serie entera · L9 buscando: el aviso de cada serie con resultados, y solo ese.
//  L10 lo que ya estaba de antes de entrar al grupo y no dice de dónde vino: ni «sin verificar» ni «verificados» · L11 llega el bueno con el chat abierto.
// En cada paso: cada mensaje (los de prueba empiezan por S: sin verificar, V: comprobado) queda en su serie y ningún aviso sobra.
// Uso: node histfirma.js <dir_build>
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), shots = path.join(__dirname, 'shots_revision');
const out = (r, c) => { console.log('HISTFIRMA ' + JSON.stringify(r)); process.exit(c); };
(async () => {
  const fallos = [], browser = await PW.chromium.launch();
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true });
  radio.add(nA); nA.load();
  const { page } = await bootPhone(browser, 'A', nA, dist, { phone: true, logs: [], seedName: 'Ana', lang: 'es' });
  await page.setViewportSize({ width: 393, height: 700 });
  await page.waitForFunction(() => !!(window.NEXO && window.NEXO.initialized && window.vaultAppendMessage && window.NEXO_openGroupChat), null, { timeout: 30000 });
  await page.evaluate(() => {
    const g = window.bleInterface.groups, beto = 'nxbbbbbbbb', caro = 'nxcccccccc', o = g.memberName.bind(g);
    g.memberName = (x) => ({ nxbbbbbbbb: 'Beto', nxcccccccc: 'Caro' })[String(x).toLowerCase()] || o(x);
    window.HF = {
      nuevo: (n) => g.create(n, [beto, caro]).id,
      // c: «V …» comprobado, «S …» sin verificar, «D …» recibido directo (no es del historial)
      pon: (gid, id, c, ts, quien) => window.vaultAppendMessage(gid, Object.assign({ messageId: 'hf' + id + '_abcdefgh', content: c, _own: false, status: 'read', timestamp: ts, senderName: quien === 'b' ? 'Beto' : 'Caro', senderNexoId: quien === 'b' ? beto : caro, seq: 0, groupId: gid }, c[0] === 'D' ? {} : { hist: 1, histBy: beto }, c[0] === 'V' ? { histOk: 1 } : {})),
      ve: () => {
        const UNO = 'Estos mensajes están sin verificar', DOS = 'Desde aquí, mensajes verificados', l = [], mal = [];
        let serie = false, aviso = 0;
        document.querySelectorAll('#messages-container > *').forEach((e) => {
          if (e.classList.contains('nx-ver-sep')) { const t = e.textContent; l.push(t === UNO ? '[S]' : t === DOS ? '[V]' : '[?' + t + ']'); if ((t === UNO) === serie) mal.push('aviso repetido'); if (aviso) mal.push('dos avisos juntos'); serie = t === UNO; aviso = 1; return; }
          if (e.classList.contains('nx-day-sep')) { l.push('·'); if (aviso) mal.push('el día después del aviso'); return; }
          if (!e.classList.contains('message') || !e.dataset.msgId) return;
          const c = (e.querySelector('.msg-content') || e).textContent.trim(); aviso = 0; l.push(c.slice(0, 1));
          if ((c[0] === 'S') !== serie) mal.push('fuera de su serie: ' + c);
        });
        if (aviso) mal.push('aviso al final sin mensaje');
        if (/Historial traído|firmado por quien/.test(document.getElementById('messages-container').textContent)) mal.push('texto en la burbuja');
        return { l: l.join(''), mal };
      },
    };
  });
  const abre = (gid) => page.evaluate((x) => { window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })); window.NEXO_openGroupChat(x); }, gid);
  const hasta = async (n, quiero) => {
    let v = null; const t0 = Date.now();
    while (Date.now() - t0 < 8000) { v = await page.evaluate(() => window.HF.ve()); if (!v.mal.length && (quiero instanceof RegExp ? quiero.test(v.l) : v.l === quiero)) return; await sleep(100); }
    fallos.push(n + ' ' + JSON.stringify(v).slice(0, 300));
  };
  const foto = async (n) => { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, n) }); };
  const grupo = async (nombre, filas) => page.evaluate(async ([n, f]) => { const gid = window.HF.nuevo(n); for (const [i, c, ts, q] of f) await window.HF.pon(gid, i, c, ts, q); return gid; }, [nombre, filas]);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0); const D = hoy.getTime() - 5 * 86400e3 + 12 * 3600e3, M = 60e3;

  const g1 = await grupo('Familia', [['a1', 'V ¿A qué hora nos vemos el sábado?', D, 'c'], ['a2', 'V A las cinco en la casa', D + M, 'b'], ['a3', 'S Yo llevo el pastel', D + 2 * M, 'c'], ['a4', 'S Entonces yo pongo la música', D + 3 * M, 'b'], ['a5', 'V Perfecto, allá nos vemos', D + 4 * M, 'c'], ['a6', 'V Lleguen puntuales', D + 5 * M, 'b']]);
  await abre(g1); await hasta('L1', '·VV[S]SS[V]VV'); await sleep(400);
  // (la captura, sin la letra de la prueba)
  await page.evaluate(() => document.querySelectorAll('#messages-container .msg-content').forEach((e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const n = w.nextNode(); if (n) n.nodeValue = n.nodeValue.replace(/^[VS] /, ''); }));
  await foto('histfirma.png');
  const g2 = await grupo('Dos', [['b1', 'V uno', D, 'c'], ['b2', 'D dos', D + M, 'b']]); await abre(g2); await hasta('L2', '·VD');
  const g3 = await grupo('Tres', [['c1', 'V uno', D, 'c'], ['c2', 'S dos', D + M, 'b'], ['c3', 'D tres', D + 2 * M, 'b']]); await abre(g3); await hasta('L3', '·V[S]S[V]D');
  const g4 = await grupo('Cuatro', [['d1', 'V uno', D, 'c'], ['d2', 'S dos', D + M, 'b'], ['d3', 'S tres', D + 86400e3, 'c']]); await abre(g4); await hasta('L4_L5', '·V[S]S·S');
  // L7: llegan tarde, en medio (otra parte del historial)
  const tarde = (id, c, ts) => page.evaluate(async ([g, i, x, t]) => { await window.HF.pon(g, i, x, t, 'c'); window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: g, history: 1 } })); }, [g4, id, c, ts]);
  await tarde('d4', 'V en medio', D + 2 * M); await hasta('L7_comprobado_dentro', '·V[S]S[V]V·[S]S');
  await tarde('d5', 'S antes', D - M); await hasta('L7_sin_verificar_al_principio', '·[S]S[V]V[S]S[V]V·[S]S');
  // L8: borrar para mí, por el menú de la app no (es otra prueba): lo que deja, la burbuja fuera
  const quita = (c) => page.evaluate((x) => { const e = Array.from(document.querySelectorAll('#messages-container > .message')).find((m) => m.textContent.indexOf(x) >= 0); if (e) e.remove(); }, c);
  await quita('S antes'); await hasta('L8_la_serie_del_principio', '·V[S]S[V]V·[S]S');
  await quita('S tres'); await hasta('L8_la_serie_del_final', '·V[S]S[V]V');
  await quita('V en medio'); await hasta('L8_lo_de_despues', '·V[S]S');
  // L6: 150 mensajes en series de 7: se pintan los últimos y se cargan los anteriores hasta el primero
  const filas = []; for (let i = 0; i < 150; i++) filas.push(['e' + i, (Math.floor(i / 7) % 2 ? 'S' : 'V') + ' n' + i, D + i * M, i % 2 ? 'b' : 'c']);
  const g6 = await grupo('Seis', filas); await abre(g6); await hasta('L6_al_abrir', /^·(\[S\]|V)/);
  const cuantos = () => page.evaluate(() => document.querySelectorAll('#messages-container > .message[data-msg-id]').length);
  const c0 = await cuantos(); if (!(c0 > 0 && c0 < 150)) fallos.push('L6_no_hay_anteriores_que_cargar ' + c0);
  for (let i = 0; i < 40 && (await cuantos()) < 150; i++) { await page.evaluate(() => { const m = document.getElementById('messages-container'); m.scrollTop = 200; m.scrollTop = 0; m.dispatchEvent(new Event('scroll')); }); await sleep(150); const v = await page.evaluate(() => window.HF.ve()); if (v.mal.length) { fallos.push('L6_a_mitad ' + v.mal[0]); break; } }
  if ((await cuantos()) !== 150) fallos.push('L6_no_cargó_todo ' + (await cuantos()));
  await hasta('L6_todo', /^·V{7}\[S\]S{7}\[V\]V{7}/);
  // L9: buscando (con el buscador del chat), cada resultado sigue bajo el aviso que le toca y no quedan avisos sin resultados
  const g9 = await grupo('Nueve', [['i1', 'V pan', D, 'c'], ['i2', 'S luz', D + M, 'b'], ['i3', 'V sol', D + 2 * M, 'c'], ['i4', 'S pan', D + 3 * M, 'b'], ['i5', 'V pan', D + 4 * M, 'c'], ['i6', 'S luz', D + 5 * M, 'c']]);
  await abre(g9); await hasta('L9_antes', '·V[S]S[V]V[S]S[V]V[S]S');
  const busca = async (q, quiero) => {
    await page.evaluate(async (x) => { const b = document.createElement('i'); if (!window.HF.b) { window.HF.b = 1; (document.querySelector('[data-type="search"]') || b).click(); } let i; for (let k = 0; k < 100 && !(i = document.getElementById('nexo-search-input')); k++) await new Promise((z) => setTimeout(z, 50)); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); }, q);
    let v = ''; const t0 = Date.now();
    while (Date.now() - t0 < 5000) { v = await page.evaluate(() => Array.from(document.querySelectorAll('#messages-container > .message[data-msg-id], #messages-container > .nx-ver-sep')).filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.classList.contains('nx-ver-sep') ? (e.dataset.unv === '1' ? '[S]' : '[V]') : (e.querySelector('.msg-content') || e).textContent.trim().slice(0, 1)).join('')); if (v === quiero) return; await sleep(100); }
    fallos.push('L9 «' + q + '» ' + v + ' ≠ ' + quiero);
  };
  await busca('pan', 'V[S]S[V]V'); await busca('luz', '[S]SS'); await busca('sol', 'V'); await busca('nada de nada', ''); await busca('', 'V[S]S[V]V[S]S[V]V[S]S');
  await page.evaluate(() => document.getElementById('nexo-search-close').click());
  // L10
  const g10 = await grupo('Diez', [['j1', 'D viejo', D, 'c'], ['j2', 'S traído', D + M, 'b'], ['j3', 'D viejo también', D + 2 * M, 'c'], ['j4', 'D ya dentro', D + 10 * M, 'c']]);
  await page.evaluate(([x, t]) => { window.bleInterface.groups.get(x).joinedAt = t; }, [g10, D + 5 * M]);
  await abre(g10); { let v = null; const t0 = Date.now(); while (Date.now() - t0 < 8000) { v = await page.evaluate(() => window.HF.ve().l); if (v === '·D[S]SD[V]D') break; await sleep(100); } if (v !== '·D[S]SD[V]D') fallos.push('L10 ' + v); }
  // L11
  const g11 = await grupo('Once', [['k1', 'V uno', D, 'c'], ['k2', 'S inventado', D + M, 'c']]); await abre(g11); await hasta('L11_antes', '·V[S]S');
  await page.evaluate(async (x) => { await window.vaultAppendMessage(x, { messageId: 'hfk2_abcdefgh', content: 'V de verdad', _own: false, status: 'read', timestamp: Date.now(), senderNexoId: 'nxcccccccc', seq: 0, groupId: x, directo: 1 }); window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: x, history: 1 } })); }, g11);
  { let v = ''; const t0 = Date.now(); while (Date.now() - t0 < 8000) { v = await page.evaluate(() => document.getElementById('messages-container').textContent); if (/de verdad/.test(v) && !/inventado|sin verificar/.test(v)) break; await sleep(100); } if (!/de verdad/.test(v) || /inventado|sin verificar/.test(v)) fallos.push('L11 ' + v.slice(-120)); }
  await browser.close();
  out({ fallos, resultado: fallos.length ? 'FALLO' : 'OK' }, fallos.length ? 1 : 0);
})().catch((e) => out({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) }, 1));
