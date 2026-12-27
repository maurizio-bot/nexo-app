// F-227 (dueño 27-12: «Sí, pon así la prueba sin internet… siempre botón de omitir»): la primera vez que hay alguien cerca, una guía corta DENTRO de su
// chat: 1 apaguen Wi-Fi y datos → 2 escríbele → 3 «Llegó por Bluetooth» → 4 «Crea tu grupo». Chromium real a 360 px, dos teléfonos con la app entera.
//  G1 sale al entrar en su chat, encima de la caja de escribir y sin tapar nada; en la lista no sale nada; el botón abre el panel de internet
//  G2 pasa con el HECHO, no con el reloj: con internet se queda en el 1 aunque se escriba (y el ✓✓ por internet no vale); al quedarse sin, el 2; si vuelve, el 1
//  G3 «Llegó por Bluetooth» solo con el ✓✓ que entra por Bluetooth: ni uno por internet o por Wi-Fi, ni de otra persona, ni de algo escrito antes
//  G4 si tarda en llegar, lo dice y sigue esperando · G5 «Crear grupo» abre el grupo con esa persona ya elegida, y la guía termina
//  G6 «Omitir» está en los cuatro pasos y se la lleva para siempre, también al volver a abrir la app · G7 toque de 44 px y nada se sale (también en alemán)
//  G8 la invitación corta sale solo desde «Cerca de ti»; las demás, la de siempre
// Uso: node pruebasinnet.js <dir_build>   (BUSCA_SHOTS=<carpeta>: capturas)
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist'), shots = process.env.BUSCA_SHOTS || '';
const r = {}, fallos = [], logs = [], ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + (info === undefined ? '' : ': ' + JSON.stringify(info).slice(0, 260))); };
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return v; } catch (e) {} await sleep(80); } return false; };

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay(), RELAYS = [await r1.start(), await r2.start()], browser = await PW.chromium.launch(), radio = new Radio();
  const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
  const nat = (n, i) => { const x = new NativePhone(n, 'AA:AA:AA:AA:AA:0' + i, base); radio.add(x); x.load(); return x; };
  const abre = async (name, n, nombre, lang) => { const b2 = { newPage: async () => { const p = await browser.newPage({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await p.addInitScript((u) => { window.NEXO_NET_RELAYS = u; window.NEXO_PRUEBA_TARDA_MS = 1500; }, RELAYS); return p; } }; return (await bootPhone(b2, name, n, dist, { phone: true, logs, seedName: nombre, lang: lang || 'es' })).page; };
  try {
    const nA = nat('A', 1), nB = nat('B', 2); let A = await abre('A', nA, 'Ana'); const B = await abre('B', nB, 'Beto');
    const id = (p) => p.evaluate(() => window.bleInterface.localNexoId.toLowerCase()), idA = await id(A), idB = await id(B);
    const manda = (p, t) => p.evaluate((x) => { const i = document.getElementById('message-input'); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t);
    const llego = (p, de, t) => p.evaluate(([d, x]) => window.vaultLoadMessages(d).then((l) => l.some((m) => !m._own && m.content === x)), [de, t]);
    const entra = (p) => p.evaluate(() => { const f = document.querySelector('#main-contacts-list .ble-contact-row'); if (f) f.click(); return !!f; }), sale = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })));
    const ve = (p) => p.evaluate(() => { const e = document.getElementById('nx-prueba'); return e && e.getBoundingClientRect().height ? { paso: Number(e.dataset.paso), t: e.textContent, b: Array.from(e.querySelectorAll('button')).map((x) => x.textContent) } : null; });
    const paso = (p, n, ms) => hasta(async () => { const v = await ve(p); return v && v.paso === n && v; }, ms || 8000), toca = (p, s) => p.evaluate((x) => { const e = document.querySelector(x); if (e) e.click(); return !!e; }, s);
    const foto = async (p, n) => { if (shots) { await sleep(500); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
    const mide = (p) => p.evaluate(() => { const m = [], g = document.getElementById('nx-prueba'); if (!g) return ['no está']; const c = (i) => document.getElementById(i).getBoundingClientRect(), l = g.getBoundingClientRect(), i = c('input-area'), h = c('chat-header'), mc = c('messages-container');
      if (l.bottom > i.top + 0.5) m.push('tapa la caja'); if (l.top < h.bottom - 0.5) m.push('tapa la cabecera'); if (mc.bottom > l.top + 0.5) m.push('tapa mensajes'); if (l.left < 0 || l.right > innerWidth) m.push('se sale');
      g.querySelectorAll('*').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.left < l.left - 0.5 || b.right > l.right + 0.5 || e.scrollWidth > e.clientWidth + 1)) m.push('no cabe ' + e.textContent); if (e.tagName === 'BUTTON' && b.height < 43.5) m.push('toque ' + b.height); }); return m; });

    // Emparejar de cerca, por la pantalla
    await A.evaluate(() => window.bleInterface.togglePanel());
    await hasta(() => A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) { b.click(); return true; } if (!window.bleInterface.isScanning) document.getElementById('ble-scan-btn').click(); return false; }), 40000);
    await hasta(() => A.evaluate((x) => window.bleInterface.getBLEContacts().some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === x), idB), 40000);
    await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
    ok('G0_cerca', !!(await hasta(() => A.evaluate((x) => !!window.bleInterface._bleReadyFor(x), idB), 30000))); await sale(A); await sale(B);
    await A.evaluate(() => { localStorage.removeItem('nexbeat_prueba_sin_net'); }); await sleep(500);

    // G1
    ok('G1_en_la_lista_nada', !(await ve(A)) && !(await A.evaluate(() => /Apaga tu internet/.test(document.body.textContent))));
    await entra(A); const p1 = await paso(A, 1); ok('G1_sale', !!p1 && /está cerca: prueben sin internet/.test(p1.t) && /Apaguen el Wi-Fi y los datos/.test(p1.t) && p1.b.join() === 'Apagar internet,Omitir', p1); ok('G1_medidas', (await mide(A)).length === 0, await mide(A)); await foto(A, '1_apaguen');
    await toca(A, '#nx-prueba .g'); ok('G1_panel', !!(await hasta(() => (nA.alertOpened || []).includes('internet'), 2000)), nA.alertOpened);

    // G2
    await hasta(() => A.evaluate((x) => { window.bleInterface.net.tick(); return window.bleInterface.net.canReach(x); }, idB), 40000);
    await manda(A, 'con internet'); await hasta(() => llego(B, idA, 'con internet'), 20000); await sleep(1500); ok('G2_con_internet_sigue', !!(await paso(A, 1, 500)));
    const nB2 = B; // el otro sigue con internet: no hace falta que lo apague
    nB.offline = false; radio.block(nA, nB); await A.context().setOffline(true); const p2 = await paso(A, 2); ok('G2_sin_internet', !!p2 && /ya no tienes internet/.test(p2.t) && p2.b.join() === 'Omitir', p2); await foto(A, '2_manda'); ok('G2_medidas', (await mide(A)).length === 0, await mide(A));
    await A.context().setOffline(false); ok('G2_vuelve', !!(await paso(A, 1))); await A.context().setOffline(true); await paso(A, 2);

    // G4: lejos, no llega
    await manda(A, '¿Me lees sin internet?'); ok('G4_tarda', !!(await hasta(async () => /Todavía no llega/.test((await ve(A) || {}).t || ''), 15000)), await ve(A)); await foto(A, '2b_tarda'); ok('G4_sigue_en_el_2', !!(await paso(A, 2, 500)));
    // G3
    const falso = (d) => A.evaluate((x) => window.dispatchEvent(new CustomEvent('nexo:ble:ackPor', { detail: x })), d), ya = 'msg' + Date.now() + 'abc';
    for (const d of [{ via: 'internet', de: idB, msgId: ya }, { via: 'wifi', de: idB, msgId: ya }, { via: 'bluetooth', de: 'nx0otra0001', msgId: ya }, { via: 'bluetooth', de: idB, msgId: 'msg' + (Date.now() - 3600000) + 'abc' }]) await falso(d);
    await sleep(300); ok('G3_no_valen', !!(await paso(A, 2, 300)));
    radio.unblock(nA, nB); const p3 = await paso(A, 3, 90000); ok('G3_llego', !!p3 && /Llegó por Bluetooth/.test(p3.t) && p3.b.join() === 'Seguir,Omitir', p3); ok('G3_de_verdad', !!(await hasta(() => llego(nB2, idA, '¿Me lees sin internet?'), 3000))); await foto(A, '3_llego'); ok('G3_medidas', (await mide(A)).length === 0, await mide(A));

    // G5
    await toca(A, '#nx-prueba .g'); const p4 = await paso(A, 4); ok('G5_grupo', !!p4 && /Crea tu grupo/.test(p4.t) && p4.b.join() === 'Crear grupo,Omitir', p4); await foto(A, '4_grupo'); ok('G5_medidas', (await mide(A)).length === 0, await mide(A));
    await toca(A, '#nx-prueba .g'); ok('G5_abre', !!(await hasta(() => A.evaluate(() => { const s = document.getElementById('nexo-group-sheet'); return !!s && Array.from(s.querySelectorAll('input[type=checkbox]')).filter((x) => x.checked).length === 1; }), 4000)) && !(await ve(A)));
    await A.evaluate(() => { const s = document.getElementById('nexo-group-sheet'); if (s) s.remove(); }); await sale(A); await sleep(300); await entra(A); await sleep(1500); ok('G5_una_vez', !(await ve(A)));

    // G6: Beto, en alemán y con internet
    await B.evaluate(() => { localStorage.removeItem('nexbeat_prueba_sin_net'); }); await B.addInitScript(() => { window.NEXO_FORCE_LANG = 'de'; }); await B.reload(); await hasta(() => B.evaluate(() => window.NEXO && window.NEXO.initialized && window.bleInterface), 20000);
    await hasta(() => B.evaluate((x) => !!window.bleInterface._bleReadyFor(x), idA), 40000); await entra(B); const g6 = await paso(B, 1, 15000); ok('G7_aleman', !!g6 && !/Apag|Omitir/.test(g6.t) && (await mide(B)).length === 0, [g6, await mide(B)]); await foto(B, '5_aleman');
    await toca(B, '#nx-prueba .omitir'); ok('G6_omitir', !!(await hasta(async () => !(await ve(B)), 2000))); await sale(B); await B.reload(); await hasta(() => B.evaluate(() => window.NEXO && window.NEXO.initialized && window.bleInterface), 20000); await hasta(() => B.evaluate((x) => !!window.bleInterface._bleReadyFor(x), idA), 40000); await entra(B); await sleep(1500); ok('G6_no_vuelve', !(await ve(B)));

    // G8
    const textos = await A.evaluate(async () => { const l = [], pl = window.Capacitor.Plugins.NexoBLE, v = pl.shareText; pl.shareText = (o) => { l.push(o.text); return Promise.resolve({ via: 'menu' }); }; const bi = window.bleInterface; await window.__nexoInvite.share('more', bi.localNexoId, 'Ana'); await window.__nexoInvite.share('more', bi.localNexoId, 'Ana', true); pl.shareText = v; return l; });
    ok('G8_textos', textos.length === 2 && /^Te invito a Nexbeat/.test(textos[0]) && /^Baja Nexbeat y mándame un mensaje sin internet, estamos a dos pasos: https/.test(textos[1]), textos.map((x) => x.slice(0, 90)));
    ok('sin_errores', !logs.some((l) => /PAGEERROR/.test(l)), logs.filter((l) => /PAGEERROR/.test(l)));
  } catch (e) { fallos.push('error: ' + String(e && e.stack || e).slice(0, 500)); } finally { await browser.close().catch(() => {}); }
  console.log('PRUEBASINNET ' + JSON.stringify({ prueba: 'pruebasinnet', fallos, r, resultado: fallos.length ? 'FALLA' : 'OK' })); if (fallos.length) console.log(logs.filter((l) => /PRUEBA|PAGEERROR/.test(l)).slice(-10).join('\n')); process.exit(fallos.length ? 1 : 0);
})();
