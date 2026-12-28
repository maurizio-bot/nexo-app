// Llamada y videollamada con SOLO Bluetooth (dueño 27-12: «hay que hacer pruebas así»). Chromium de verdad (voz Opus y cámara de prueba), sin internet.
//  J  la pieza que junta la voz (voz_bt.js): sin atraso no toca nada; con atraso, 6 tramas por escritura sin perder ni repetir; atascado, suelta lo viejo
//  V  llamada de voz por un Bluetooth flojo (~17 escrituras por segundo; la voz pide 22), los dos hablando, con mensajes, una foto y otro contacto a la
//     vez: la voz llega con menos de 1 s de retraso y sin perderse, y llegan los mensajes y la foto. Antes el retraso crecía sin fin: 12 s a los 40 s
//  W  videollamada por Wi-Fi; se va el Wi-Fi: sigue la voz sin huecos y el video chico (5 imágenes por segundo o más, ninguna foto suelta), sin dar la cámara por parada (antes: un aviso y reanudar
//     el video cada 4 s, toda la llamada); vuelve el Wi-Fi: vuelve el video solo
//  G  llamada de voz de grupo, tres teléfonos solo por ese Bluetooth flojo: lo mismo que V. Antes, 10 s de retraso a los 40 s
//  M  como W, pero el Wi-Fi lo pierde solo A y B no se entera: al volver, el video regresa solo en menos de 15 s. Antes, 38 s: B juzgaba la conexión
//     nueva con las notas de la vieja, ya muerta
// Uso: node tests/sim/zona.js llamadasolobt.js · medir: BT_CASO='<a|b|c> <segundos> <ms por escritura> <MTU> <1: solo A pierde el Wi-Fi>' SALIDA_LOG=…
'use strict';
const path = require('path'), fs = require('fs');
const { importSrc } = require('./srcmod'), { callHarness, click, waitFor, clickRowNamed, sendText, closeChat, calls, sleep } = require('./callharness');
const buildDir = path.resolve(process.argv[2]), SALIDA = process.env.SALIDA_LOG || path.join(__dirname, 'last_logs_llamadasolobt.txt');

// Apunta cada paquete de la llamada al salir y al llegar (el mismo reloj en las tres páginas)
const mide = (page) => page.evaluate(() => {
  const bi = window.bleInterface; if (window.__m) return; const m = window.__m = { tx: {}, rx: {}, cam: [] };
  // la cámara «dada por parada»: falsa si su <video> venía avanzando; si no avanzaba, se paró de verdad (la de mentira, con la máquina del CI ocupada) y avisar es lo correcto
  m.falsas = 0; m.paradas = 0; let ct = -1, ctAt = Date.now(); setInterval(() => { const c = bi.calls.call, v = c && c.media && c.media.localVideo, t = v ? v.currentTime : -1; if (t !== ct) { ct = t; ctAt = Date.now(); } }, 100);
  const w0 = console.warn; console.warn = function() { if (/Cámara sin imágenes/.test(String(arguments[0]))) { if (Date.now() - ctAt < 1500) m.falsas++; else m.paradas++; } return w0.apply(console, arguments); };
  const s0 = bi._sendMessageNative.bind(bi);
  bi._sendMessageNative = function(link, tx, x) {
    if (typeof tx === 'string' && tx.indexOf('{"type":"vf"') === 0) { const p = JSON.parse(tx); const g = bi.gcall.gc; m.tx[(g ? 'g' + p.c : '') + (p.k || 'a') + p.s] = [Date.now(), tx.length, String(link).slice(0, 3)]; }
    return s0(link, tx, x);
  };
  // voz y video chico en la misma escritura ('m', video_bt.js): cuenta como voz ('a'; llevan la misma numeración)
  const b0 = bi._sendBinaryNative.bind(bi); bi._sendBinaryNative = function(link, h, d, x) { const p = JSON.parse(h); if (p.type === 'vf') m.tx['a' + p.s] = [Date.now(), d.length, String(link).slice(0, 3)]; return b0(link, h, d, x); };
  m.vistas = []; let vg = 0; setInterval(() => { const q = bi.calls.stats.gotV || 0; for (; vg < q; vg++) m.vistas.push(Date.now()); if (q < vg) vg = q; }, 20);
  const f0 = bi.calls.onFrame.bind(bi.calls);
  const g0 = bi.gcall.onFrame.bind(bi.gcall); // en grupo, la voz va marcada ('w'); la clave lleva el tramo
  bi.gcall.onFrame = function(p, via, bin) { const k = 'g' + p.c + (p.k || 'a') + p.s; if (!m.rx[k]) m.rx[k] = [Date.now(), '']; return g0(p, via, bin); };
  bi.calls.onFrame = function(p, via, bin) { const k = (p.k === 'm' ? 'a' : p.k || 'a') + p.s; if (!m.rx[k]) m.rx[k] = [Date.now(), String(via || '').slice(0, 3)]; return f0(p, via, bin); };
});
const datos = (page) => page.evaluate(() => { const c = window.bleInterface.calls, md = c.call && c.call.media; return { m: window.__m, st: { sent: c.stats.sent, got: c.stats.got, bad: c.stats.bad, tx: c.stats.tx && { n: c.stats.tx.n }, rx: c.stats.rx && { n: c.stats.rx.n, faltan: c.stats.rx.faltan } }, media: md && md.stats ? md.stats() : null, rec: !!(c.call && c.call.reconnecting), estado: c.call ? c.call.state : null }; });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
function resume(de, a, desde, hasta) { // lo que mandó `de` y le llegó a `a`
  const r = {}; ['a', 's', 'v'].forEach((k) => {
    const ks = Object.keys(de.m.tx).filter((x) => x[0] === k && de.m.tx[x][0] >= desde && de.m.tx[x][0] < hasta); if (!ks.length) return;
    const lat = ks.filter((x) => a.m.rx[x]).map((x) => a.m.rx[x][0] - de.m.tx[x][0]), ll = Object.keys(a.m.rx).filter((x) => x[0] === k).map((x) => a.m.rx[x][0]).filter((t) => t >= desde && t < hasta).sort((x, y) => x - y);
    let hueco = 0; const huecos = []; for (let i = 1; i < ll.length; i++) { const g = ll[i] - ll[i - 1]; if (g > hueco) hueco = g; if (g > 300) huecos.push([Math.round((ll[i - 1] - desde) / 100) / 10, g]); }
    r[k] = { mandados: ks.length, perdidos: ks.length - lat.length, por_s: +(ks.length / ((hasta - desde) / 1000)).toFixed(1), bytes: Math.round(ks.reduce((n, x) => n + de.m.tx[x][1], 0) / ks.length), retraso_ms: { p50: pct(lat, 0.5), p95: pct(lat, 0.95), max: pct(lat, 1) }, hueco_max: hueco, huecos: huecos.slice(0, 12), caminos: Array.from(new Set(ks.map((x) => de.m.tx[x][2]))) };
  }); r.img_s = +(a.m.vistas.filter((t) => t >= desde && t < hasta).length * 1000 / (hasta - desde)).toFixed(1); return r;
}
async function caso(CASO, SEG, PACE, MTU, UNO) {
  const wifi = CASO === 'b' ? 'casa' : null, n = { wifi, pace: [PACE, PACE], archivoDetras: true }; if (MTU) n.mtu = MTU; if (UNO) n.lanSilent = true; // UNO: solo A se queda sin Wi-Fi y B no se entera
  const H = await callHarness({ buildDir, names: CASO === 'c' || CASO === 'g' ? ['A', 'B', 'C'] : ['A', 'B'], shots: '', nativo: { A: n, B: n, C: n }, sinReles: true });
  const { P, nat, id } = H, out = { caso: CASO, seg: SEG, pace: PACE };
  try {
    out.par_AB = await H.pair('A', 'B'); if (CASO === 'c' || CASO === 'g') out.par_AC = await H.pair('A', 'C'); if (CASO === 'g') out.par_BC = await H.pair('B', 'C');
    for (const x of Object.keys(P)) await mide(P[x]);
    out.lista = await waitFor(() => P.A.evaluate((nx) => window.bleInterface.calls.canCall(nx), id.B), 30000);
    if (CASO === 'a') {
      await clickRowNamed(P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(500);
      out.puede_video = await P.A.evaluate((nx) => window.bleInterface.calls.canVideo(nx), id.B);
      await click(P.A, '#nexo-video-btn'); await sleep(1500);
      out.llamadas = [(await calls(P.A)).uno, (await calls(P.B)).uno];
      out.aviso = await P.A.evaluate(() => Array.from(document.querySelectorAll('body *')).filter((e) => !e.children.length && /videollamada hace falta/.test(e.textContent)).map((e) => e.textContent));
    } else if (CASO === 'g') {
      await P.A.evaluate((l) => window.bleInterface.gcall.start(l, false), [id.B, id.C]);
      for (const x of ['B', 'C']) { await waitFor(async () => (await calls(P[x])).grupo === 'ringing', 20000); await P[x].evaluate(() => window.bleInterface.gcall.accept()); }
      out.activos = await waitFor(async () => { for (const x of Object.keys(P)) if (((await calls(P[x])).tramos.match(/active/g) || []).length < 2) return false; return true; }, 40000);
      const t0 = Date.now(); await sleep(SEG * 1000); const t9 = Date.now(), m = {}; for (const x of Object.keys(P)) m[x] = await P[x].evaluate(() => window.__m);
      out.grupo = {};
      for (const x of Object.keys(P)) { const ks = Object.keys(m[x].tx).filter((k) => k[0] === 'g' && m[x].tx[k][0] >= t0 && m[x].tx[k][0] < t9 - 1500), otros = Object.keys(P).filter((y) => y !== x).map((y) => m[y].rx), lat = []; let no = 0;
        ks.forEach((k) => { const q = otros.find((r) => r[k] && r[k][0] >= m[x].tx[k][0]); if (q) lat.push(q[k][0] - m[x].tx[k][0]); else no++; });
        out.grupo[x] = { mandados: ks.length, por_s: +(ks.length / SEG).toFixed(1), perdidos: no, p50: pct(lat, 0.5), p95: pct(lat, 0.95), max: pct(lat, 1) }; }
    } else {
      if (CASO === 'b') out.wifi = await H.wifiAll();
      out.conecta_s = await H.call('A', 'B', { voice: CASO === 'c' });
      if (out.conecta_s === null) throw new Error('no conecta');
      const t0 = Date.now(), n0 = {}; for (const x of Object.keys(P)) n0[x] = nat[x].calls.length;
      if (CASO === 'c') {
        const fin = t0 + SEG * 1000, ev = out.ev = []; let k = 0;
        const nota = (q) => ev.push(((Date.now() - t0) / 1000).toFixed(1) + ' ' + q);
        const foto = await P.A.evaluate(() => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1600; c.height = 1200; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 4000; i++) { x.fillStyle = 'hsl(' + r() * 360 + ',60%,' + r() * 100 + '%)'; x.fillRect(r() * 1600, r() * 1200, r() * 90, r() * 90); } return c.toDataURL('image/jpeg', 0.7).split(',')[1]; });
        while (Date.now() < fin) {
          k++;
          await P.A.evaluate(([nx, t]) => { window.bleInterface.sendChatMessage(nx, t); }, [id.B, 'de A en llamada ' + k]);
          await P.B.evaluate(([nx, t]) => { window.bleInterface.sendChatMessage(nx, t); }, [id.A, 'de B en llamada ' + k]);
          await P.C.evaluate(([nx, t]) => { window.bleInterface.sendChatMessage(nx, t); }, [id.A, 'de C ' + k]);
          if (k === 2 && PACE < 100) { nota('foto A→B'); await P.A.evaluate(([nx, b]) => { window.__foto = 'va'; const t = Date.now(); window.bleInterface.sendFile(nx, 'f_bt_1', b, { name: 'foto.jpg', type: 'image/jpeg', size: Math.round(b.length * 0.75) }).then(() => { window.__foto = 'ok ' + (Date.now() - t) / 1000 + ' s'; }, (e) => { window.__foto = 'no: ' + (e && e.message); }); }, [id.B, foto]); }
          for (const y = Math.min(fin, Date.now() + 5000); Date.now() < y;) { await sleep(Math.min(500, Math.max(50, y - Date.now()))); // ¿se le dice a la persona?
            const q = await P.A.evaluate(() => (document.querySelector('#nexo-call-screen .call-note') || {}).textContent || ''); if (q !== out.nota) { out.nota = q; (out.notas = out.notas || []).push(q); if (q && process.env.SALIDA_FOTO) await P.A.screenshot({ path: process.env.SALIDA_FOTO }); } }
        }
        out.foto = await P.A.evaluate(() => window.__foto);
      } else {
        await sleep(12000); const t1 = Date.now(); nat.A.setWifi(null); if (!UNO) nat.B.setWifi(null);
        await sleep(SEG * 1000); const t2 = Date.now(); nat.A.setWifi('casa'); nat.B.setWifi('casa');
        const v2 = () => P.B.evaluate((t) => { const r = window.__m.rx; return Object.keys(r).filter((k) => k[0] === 'v' && r[k][0] > t).length > 15; }, t2);
        out.vuelve_video_s = await waitFor(v2, 120000); await sleep(8000); out.t = [t0, t1, t2];
      }
      const t9 = Date.now(), A = await datos(P.A), B = await datos(P.B);
      const tr = CASO === 'b' ? { wifi: [out.t[0], out.t[1]], bt: [out.t[1], out.t[2]], vuelta: [out.t[2], t9] } : { todo: [t0, t9 - 1000] };
      for (const q of Object.keys(tr)) out[q] = { A_a_B: resume(A, B, tr[q][0], tr[q][1]), B_a_A: resume(B, A, tr[q][0], tr[q][1]) };
      out.estado = [A.estado, B.estado, A.rec, B.rec]; out.st = [A.st, B.st]; out.media = [A.media, B.media];
      out.nativo = {}; for (const x of Object.keys(P)) { const c = {}; nat[x].calls.slice(n0[x]).forEach((q) => { c[q.name] = (c[q.name] || 0) + 1; }); out.nativo[x] = c; out['cola_' + x] = nat[x].stats.maxQueue; }
      out.lectura = await P.B.evaluate(async (nx) => (await window.vaultLoadMessages(nx)).map((m) => (m.type || '') + ':' + String(m.content || '').slice(0, 24)).slice(-20), id.A);
      out.deC = await P.A.evaluate(async (nx) => (await window.vaultLoadMessages(nx)).filter((m) => /^de C/.test(m.content || '')).length, id.C);
      await H.hangAll(); await sleep(6000);
      out.tras_colgar = { deC: await P.A.evaluate(async (nx) => (await window.vaultLoadMessages(nx)).filter((m) => /^de C/.test(m.content || '')).length, id.C || ''), foto: await P.A.evaluate(() => window.__foto || '') };
    }
  } catch (e) { out.error = e.stack; }
  out.camara = 0; out.paradas = 0; for (const x of Object.keys(P)) { const q = await P[x].evaluate(() => [window.__m.falsas, window.__m.paradas]).catch(() => [0, 0]); out.camara += q[0]; out.paradas += q[1]; } out.errores = H.logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 4);
  fs.appendFileSync(SALIDA, JSON.stringify(out, null, 1) + '\n' + H.logs.join('\n') + '\n'); await H.close(); return out;
}
const trama = (i) => Uint8Array.from([i & 255, 7, 7]);
const paq = (ini, n) => { const b = [3, n, 0, 0, ini >> 8, ini & 255]; for (let i = 0; i < n; i++) b.push(0, 3, ...trama(ini + i)); return Uint8Array.from(b); };
const idx = (b) => { const l = []; for (let i = 0; i < b[1]; i++) { if (b[6 + i * 5 + 2] !== (((b[4] << 8) | b[5]) + i & 255)) return ['mal']; l.push(((b[4] << 8) | b[5]) + i); } return l; };
async function junta() {
  let M = null; try { M = await importSrc('ui/voz_bt.js'); } catch (e) { return false; } // versión anterior
  const v = M.crearVozBt(), sale = []; let t = 0, k = 0;
  const mete = (n) => { for (let i = 0; i < n; i++, k += 2, t += 40) { const ini = Math.max(0, k - 2), b = paq(ini, k + 2 - ini), x = v.mete(b, t); if (x) sale.push(x === b ? 'igual' : idx(x)); } };
  mete(5); const a = sale.splice(0).join() === 'igual,igual,igual,igual,igual';
  v.atraso(300, t); mete(6); const b = JSON.stringify(sale.splice(0)) === '[[10,11,12,13,14,15],[16,17,18,19,20,21]]' && v.apretado(); // sin perder ni repetir
  mete(1); const resto = v.saca(), c = JSON.stringify(idx(resto)) === '[22,23]' && v.saca() === null; // cambió de camino: lo que esperaba
  v.atraso(900, t); mete(10); const d = sale.length === 0 && v.soltadas === 14; let n = 0; while (!sale.length && n++ < 20) mete(1); const e = n === 10 && sale[0].length === 8 && sale[0][7] === k - 1; // 750 ms callado, y lo que sale es lo último
  v.atraso(0, t); t += M.CALMA_MS; v.atraso(0, t); mete(2); const f = sale[sale.length - 1] === 'igual' && !v.apretado();
  v.atraso(undefined, t); const g = !v.apretado() && v.mete(Uint8Array.from([0, 0]), t).length === 2; // un nativo que no lo dice, y un «sigo aquí»
  const w = M.crearVozBt(), p1 = (i) => Uint8Array.from([1, 2, 0, 1, i, 0, 1, i + 1]), l = []; // la de grupo: sin índice
  for (let i = 0; i < 18; i += 2) { if (i === 6) w.atraso(300, 0); const x = w.mete(p1(i), i); if (x) l.push(Array.from(x).join(' ')); }
  const h = l.length === 5 && l[2] === '1 2 0 1 4 0 1 5' && l[3] === '1 6 0 1 6 0 1 7 0 1 8 0 1 9 0 1 10 0 1 11' && l[4] === '1 6 0 1 12 0 1 13 0 1 14 0 1 15 0 1 16 0 1 17';
  // el aviso: solo soltando voz 3 s seguidos; se va a los 6 s de ir bien, o en cuanto la voz sale por otro camino
  const z = M.crearVozBt(), dice = (t) => !!(z.floja && z.floja(t)), av = []; for (const q of [0, 1000, 2000]) z.atraso(900, q); av.push(!dice(2100)); z.atraso(900, 3100); av.push(dice(3200)); z.atraso(0, 5000); av.push(dice(9000), !dice(9200));
  for (const q of [20000, 21000, 22000, 23500]) z.atraso(900, q); av.push(dice(23600)); if (z.sano) z.sano(); av.push(!dice(23601)); for (const q of [40000, 47000, 54000]) z.atraso(900, q); av.push(!dice(54100)); // fotos sueltas
  const l1 = [a, b, c, d, e, f, g, h, av.every((x) => x)]; return l1.every((x) => x) || l1.concat([av]);
}
(async () => {
  fs.writeFileSync(SALIDA, '');
  if (process.env.BT_CASO) { const o = await caso(...process.env.BT_CASO.split(' ').map((x, i) => i ? Number(x) : x)); fs.writeFileSync(SALIDA + '.json', JSON.stringify(o, null, 1)); console.log('LLAMADASOLOBT ' + JSON.stringify({ medido: !o.error })); process.exit(0); }
  const r = { J: await junta() }, [c, b] = await Promise.all([caso('c', 20, 50), caso('b', 13, 15)]), m = await caso('b', 25, 15, 0, 1), g = await caso('g', 15, 50), n = await caso('c', 16, 160); // n: 6 escrituras por segundo, ni juntando cabe la voz
  // de a pocos: con siete teléfonos a la vez, la cámara de mentira se para sola en la máquina del CI (rev/cd068af)
  const dos = (x, f) => !!x && ['A_a_B', 'B_a_A'].every((d) => x[d] && f(x[d]));
  const voz = c.todo && [c.todo.A_a_B.a, c.todo.B_a_A.a].map((x) => [x.retraso_ms.p95, x.retraso_ms.max, x.perdidos]);
  r.V = dos(c.todo, (x) => x.a.retraso_ms.p95 < 1000 && x.a.retraso_ms.max < 2000 && x.a.perdidos <= 5) && /^ok/.test(c.foto || c.tras_colgar.foto) && c.deC >= 4 && c.lectura.filter((x) => /en llamada/.test(x)).length >= 4;
  r.W = dos(b.bt, (x) => x.a.hueco_max < 1500 && x.a.perdidos <= 5 && !x.s && x.img_s >= 5) && dos(b.vuelta, (x) => x.v && x.v.mandados > 15) && b.vuelve_video_s !== null && b.camara === 0;
  r.N = (n.notas || []).includes('Tienes una señal débil') && !(c.notas || []).some((x) => x); r.notas = [c.notas, n.notas, n.error];
  r.G = !!g.grupo && Object.keys(g.grupo).length === 3 && Object.values(g.grupo).every((x) => x.mandados > 100 && x.p95 < 1000 && x.max < 2000 && x.perdidos <= 5);
  r.M = dos(m.bt, (x) => x.a.hueco_max < 5000 && x.a.perdidos <= 90) && m.vuelve_video_s !== null && m.vuelve_video_s < 15;
  console.log('LLAMADASOLOBT ' + JSON.stringify(Object.assign(r, { grupo: Object.values(g.grupo || {}).map((x) => [x.p95, x.max, x.perdidos]), vuelve_uno_s: m.vuelve_video_s, voz, foto: c.foto, camara: b.camara, paradas: b.paradas, vuelve_s: b.vuelve_video_s, img_s: b.bt && [b.bt.A_a_B.img_s, b.bt.B_a_A.img_s], errores: [c.error, b.error, m.error, g.error].concat(c.errores, b.errores, m.errores, g.errores).filter(Boolean) }))); process.exit(0);
})();
