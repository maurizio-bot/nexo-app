// S2: el mínimo de atestaciones sale de los guardianes reales (registro firmado + lista firmada), nunca de cfg ni de un peer.
const path = require('path'); const fs = require('fs'); const { importSrc } = require('./srcmod');
(async () => {
  const R = await importSrc('fenix/fenix_regla.js');
  const f = []; const ok = (n, c, d) => { if (!c) f.push(n + ' ' + JSON.stringify(d)); };
  ok('A_fxMinT_existe', typeof R.fxMinT === 'function', typeof R.fxMinT);
  if (typeof R.fxMinT === 'function') {
    [[1, 1, 1], [2, 2, 2], [3, 3, 3], [5, 4, 4], [8, 4, 4], [12, 4, 4]].forEach(([n, rt, want]) => { const g = R.fxMinT(n, rt); ok('B_' + n, g === want && g <= n, [n, rt, g]); });
    ok('C_t1_con_lista_de_5_sigue_4', R.fxMinT(5, 1) === 4, R.fxMinT(5, 1));
    ok('D_nunca_1_con_n>=2', [2, 3, 4, 5, 9, 12].every((n) => R.fxMinT(n, 1) >= 2), 0);
    ok('E_peer_dice_n1_y_registro_t4_need_4', R.fxMinT(Math.max(5, 1), 4) === 4, 0);
  }
  const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'fenix', 'fenix_entorno.js'), 'utf8');
  ok('F_entorno_ya_no_fija_cfg_t_6', !/cfg\.t\) \|\| 6/.test(src) && /fxMinT\(/.test(src), 0);
  console.log('S2TROZOS ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' })); process.exit(f.length ? 1 : 0);
})();
