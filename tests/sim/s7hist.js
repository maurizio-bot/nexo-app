// S7 texto (dueño 16-12 07:45): la burbuja de historial de grupo dice «Historial traído por [X], sin verificar».
const fs = require('fs'); const path = require('path'); const { importSrc } = require('./srcmod');
(async () => {
  const f = []; const ok = (n, c, d) => { if (!c) f.push(n + (d !== undefined ? ' ' + JSON.stringify(d) : '')); };
  const { histLabel } = await importSrc('ui/hist_label.js');
  const mn = (x) => (x === 'nxaaaaaaaa' ? 'Ana' : '');
  ok('A_con_nombre', histLabel({ hist: 1, histBy: 'nxaaaaaaaa' }, mn) === 'Historial traído por Ana, sin verificar', histLabel({ hist: 1, histBy: 'nxaaaaaaaa' }, mn));
  ok('B_mensaje_normal_nada', histLabel({ content: 'hola' }, mn) === '' && histLabel(null, mn) === '');
  ok('C_desconocido_id_en_mayusculas', /NXBBBBBBBB, sin verificar/.test(histLabel({ hist: 1, histBy: 'nxbbbbbbbb' }, mn)));
  ok('D_sin_funcion_de_nombres', /NXAAAAAAAA/.test(histLabel({ hist: 1, histBy: 'nxaaaaaaaa' }, null)));
  const render = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', 'render.js'), 'utf8');
  ok('E_render_la_pinta', /histLabel\(msg/.test(render) && /msg-hist-by/.test(render));
  console.log('S7HIST ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' })); process.exit(f.length ? 1 : 0);
})().catch((e) => { console.log('S7HIST ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
