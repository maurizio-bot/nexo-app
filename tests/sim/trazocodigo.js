// D-11: el dibujo que abre los chats ocultos da siempre el mismo código aunque cambien el tamaño, el sitio, la prisa y el pulso; otro dibujo u otro
// lugar dan otro, y lo que se hace sin querer (tocar, deslizar) no da ninguno. Pura; el temblor es una cuenta fija, sin azar.
'use strict';
(async () => {
  const { trazoCodigo } = await import('../../src/core/trazo_codigo.js');
  const linea = (vs, { x = 0, y = 0, k = 1, n = 14, tiembla = 0, gira = 0 } = {}) => { const r = []; let j = 0; const c = Math.cos(gira), s = Math.sin(gira);
    for (let i = 1; i < vs.length; i++) for (let q = 0; q <= n; q++) { const a = vs[i - 1], b = vs[i], px = a[0] + (b[0] - a[0]) * q / n, py = a[1] + (b[1] - a[1]) * q / n; j++;
      r.push({ x: x + k * (px * c - py * s) + tiembla * k * Math.sin(j * 2.3), y: y + k * (px * s + py * c) + tiembla * k * Math.cos(j * 1.7) }); } return r; };
  // OJO: un tramo casi a medio camino entre dos direcciones (una W estrecha, 63°) sí cambia con el pulso; queda para la pantalla (ver la cola, D-11)
  const D = { zeta: [[0, 0], [100, 0], [0, 100], [100, 100]], uve_doble: [[0, 0], [100, 100], [200, 0], [300, 100], [400, 0]], cuadro: [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]], cuadro_al_reves: [[0, 0], [0, 100], [100, 100], [100, 0], [0, 0]] };
  const fallos = [], cod = {}; let iguales = 0, total = 0;
  for (const [n, v] of Object.entries(D)) {
    cod[n] = trazoCodigo('foto', [linea(v)]); if (!cod[n]) fallos.push(n + ' sin código');
    for (const k of [0.3, 1, 2.7]) for (const pts of [4, 14, 60]) for (const tiembla of [0, 3, 6]) for (const gira of n === 'uve_doble' ? [0] : [-0.2, 0, 0.2]) { total++; if (trazoCodigo('foto', [linea(v, { x: 37, y: -12, k, n: pts, tiembla, gira })]) === cod[n]) iguales++; else fallos.length < 6 && fallos.push([n, k, pts, tiembla, gira].join(' ')); }
  }
  if (new Set(Object.values(cod)).size !== 4) fallos.push('dos dibujos con el mismo código');
  if (trazoCodigo('titulo', [linea(D.zeta)]) === cod.zeta) fallos.push('el lugar no cuenta');
  if (trazoCodigo('foto', [linea(D.zeta.slice(0, 2)), linea(D.zeta.slice(1))]) === cod.zeta) fallos.push('levantar el dedo no cuenta');
  for (const [n, t] of Object.entries({ toque: [[{ x: 5, y: 5 }]], quieto: [[{ x: 5, y: 5 }, { x: 5, y: 5 }]], desliza: [linea([[0, 0], [0, 300]], { tiembla: 5 })], esquina: [linea([[0, 0], [0, 100], [100, 100]])], nada: [], roto: [[{ x: NaN, y: 1 }, null, { x: 1 }]] })) if (trazoCodigo('foto', t)) fallos.push('sin querer: ' + n);
  if (trazoCodigo('', [linea(D.zeta)]) || trazoCodigo('foto', null)) fallos.push('sin lugar o sin trazo da código');
  console.log('TRAZOCODIGO ' + JSON.stringify({ ok: !fallos.length, iguales: iguales + ' de ' + total, cod, fallos }));
  process.exit(fallos.length ? 1 : 0);
})();
