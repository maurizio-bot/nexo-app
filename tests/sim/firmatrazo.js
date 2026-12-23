// SEG-M2 parte 3: el comparador de firmas (src/fenix/firma_trazo.js), con firmas inventadas y azar fijo. NO mide la seguridad de verdad (eso, en teléfonos): vigila que
//  F1 la propia pasa casi siempre; F2 la de otra persona, nunca; F3 la forma copiada despacio, casi nunca; F4 una raya o un toque no es una firma, y tres muestras que no se
//  parecen no valen; F5 lo guardado no lleva la posición en la pantalla ni la hora, y ocupa poco; F6 basura de fuera no rompe ni pasa.
// Uso: node firmatrazo.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const F = await importSrc('fenix/firma_trazo.js'), ok = {}, info = {};
  let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, G = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283 * R());
  const persona = () => { const n = 9 + Math.floor(R() * 7), c = []; let x = 0; for (let i = 0; i < n; i++) { x += 20 + R() * 30 * (R() < 0.2 ? -1 : 1); c.push([x, R() * 110, 60 + R() * 150]); } return { c, corte: R() < 0.5 ? 3 + Math.floor(R() * (n - 6)) : -1, pausa: 80 + R() * 200 }; };
  const firma = (p, o = {}) => {
    const j = o.j || 0.05, esc = 1 + G() * 0.08, rot = G() * 0.05, lent = (o.lento || 1) * Math.exp(G() * 0.08), c = p.c.map((q) => [q[0] + G() * 110 * j, q[1] + G() * 110 * j, q[2] * Math.exp(G() * 0.12) * lent]), ts = [[]]; let t = o.t0 || 1000;
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[Math.max(0, i - 1)], b = c[i], d = c[i + 1], e = c[Math.min(c.length - 1, i + 2)], N = Math.max(2, Math.round(d[2] / 12)); if (i === p.corte) { t += p.pausa * lent; ts.push([]); }
      for (let k = 0; k < N; k++) { const u = k / N, h = (w) => 0.5 * (2 * b[w] + (d[w] - a[w]) * u + (2 * a[w] - 5 * b[w] + 4 * d[w] - e[w]) * u * u + (3 * b[w] - a[w] - 3 * d[w] + e[w]) * u * u * u), X = h(0) * esc, Y = h(1) * esc; ts[ts.length - 1].push([(o.x0 || 0) + X * Math.cos(rot) - Y * Math.sin(rot), X * Math.sin(rot) + Y * Math.cos(rot), t]); t += d[2] / N; }
    }
    return ts;
  };
  let n = 0, mia = 0, otra = 0, lenta = 0, ult = null;
  for (let i = 0; i < 300; i++) {
    const p = persona(), ms = [0, 1, 2].map(() => F.firmaMuestra(firma(p))); if (ms.some((m) => !m) || F.firmaPerfil(ms).err) continue; n++; ult = ms;
    if (F.firmaCompara(ms, F.firmaMuestra(firma(p))).ok) mia++; if (F.firmaCompara(ms, F.firmaMuestra(firma(persona()))).ok) otra++; if (F.firmaCompara(ms, F.firmaMuestra(firma(p, { lento: 2.2, j: 0.06 }))).ok) lenta++;
  }
  info.n = n; info.mia = mia / n; info.otra = otra / n; info.lenta = lenta / n;
  ok.F1_la_propia = n > 200 && info.mia > 0.93; ok.F2_la_de_otro = otra === 0; ok.F3_copiada_despacio = info.lenta < 0.08;
  const raya = [Array.from({ length: 60 }, (_, i) => [i * 5, 10, i * 12])], tres = [persona(), persona(), persona()].map((p) => F.firmaMuestra(firma(p)));
  ok.F4_ni_raya_ni_distintas = F.firmaMuestra(raya) === null && F.firmaMuestra([[[1, 1, 1]]]) === null && !!F.firmaPerfil(tres).err && F.firmaCompara(tres, tres[0]).ok === false;
  { const p = persona(), g = firma(p), corrida = g.map((t) => t.map((q) => [q[0] + 500, q[1] + 300, q[2] + 1e12])), a = F.firmaMuestra(g), b = F.firmaMuestra(corrida); info.bytes = JSON.stringify(ult).length; ok.F5_sin_sitio_ni_hora = (!a && !b) || (JSON.stringify(a) === JSON.stringify(b)); ok.F5_pequena = info.bytes < 6000; }
  { let bien = true; [null, 7, 'x', {}, [], { v: 1 }, Object.assign({}, ult[0], { p: ult[0].p.map(() => NaN) }), Object.assign({}, ult[0], { d: 0 }), Object.assign({}, ult[0], { a: -1 }), Object.assign({}, ult[0], { u: null })].forEach((x) => { try { if (F.firmaCompara(ult, x).ok || F.firmaVale(x) || F.firmaCompara([x, x, x], ult[0]).ok) bien = false; F.firmaMuestra(x); F.firmaMuestra([[x], [[x, x, x]]]); } catch (e) { bien = false; info.F6 = String(e); } }); ok.F6_basura = bien; }
  const mal = Object.keys(ok).filter((k) => ok[k] !== true);
  console.log('FIRMATRAZO ' + JSON.stringify({ prueba: 'firmatrazo', mal, info, ok, resultado: mal.length ? 'FALLO' : 'OK' })); process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.log('FIRMATRAZO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
