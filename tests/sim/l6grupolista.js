// L6 F16 (16-12): groups.memberStatus(msgId) → «llegó a N de M» con la lista por miembro (la palomita de la burbuja no cambia).
//  1 un leído, un entregado, un pendiente → total 3, entregado 2, leído 1, orden leído→entregado→pendiente;  2 sin `st` → null;
//  3 el miembro que salió del grupo queda fuera de M;  4 fallo/enviado cuentan como no llegados;  5 yo no cuento;
//  6 la hoja (group_estado_ui.js) existe y se instala desde main.js; claves i18n gst_* en los 18 idiomas.
'use strict';
const fs = require('fs'); const path = require('path'); const { importSrc } = require('./srcmod');
(async () => {
  const f = []; const ok = (n, c, d) => { if (!c) f.push(n + ' ' + JSON.stringify(d)); };
  global.window = global.window || {}; window.crypto = globalThis.crypto; window.addEventListener = window.addEventListener || (() => {}); window.dispatchEvent = () => true; global.document = global.document || { addEventListener() {}, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), getElementById: () => null, readyState: 'complete', head: { appendChild() {} }, body: { appendChild() {} }, documentElement: { style: {} } }; global.localStorage = global.localStorage || { getItem: () => null, setItem() {} };
  const o = [console.log, console.warn]; console.log = () => {}; console.warn = () => {};
  let G; try { G = await importSrc('ui/groups.js'); } finally { console.log = o[0]; console.warn = o[1]; }
  const me = 'nxaaaaaaa1', B = 'nxbbbbbbb1', C = 'nxccccccc1', D = 'nxddddddd1', E = 'nxeeeeeee1';
  const g = Object.create(G.Groups.prototype);
  g.ble = { localNexoId: me };
  g.list = { grp1: { id: 'grp1', members: [me, B, C, D] } };
  g.st = { m1: { g: 'grp1', m: { [B]: 'read', [C]: 'delivered', [D]: 'pending' } },
    m2: { g: 'grp1', m: { [B]: 'read', [C]: 'delivered', [E]: 'delivered', [me]: 'read' } },
    m3: { g: 'grp1', m: { [B]: 'failed', [C]: 'sent', [D]: 'sending' } } };
  const a = g.memberStatus('m1');
  ok('1_N_de_M', a && a.total === 3 && a.entregado === 2 && a.leido === 1 && a.lista.map((x) => x.nx).join() === [B, C, D].join(), a);
  ok('2_sin_st_null', g.memberStatus('nope') === null, 0);
  const b = g.memberStatus('m2');
  ok('3_salido_fuera_y_5_yo_no_cuento', b && b.total === 2 && !b.lista.some((x) => x.nx === E || x.nx === me), b);
  const c = g.memberStatus('m3');
  ok('4_fallo_enviado_no_llegaron', c && c.total === 3 && c.entregado === 0 && c.leido === 0, c);
  const root = path.resolve(__dirname, '..', '..');
  ok('6a_hoja_existe', fs.existsSync(path.join(root, 'src/ui/group_estado_ui.js')), 0);
  ok('6b_main_la_instala', /installGroupStatusSheet\(\)|installGroupStatusSheet\);/.test(fs.readFileSync(path.join(root, 'src/main.js'), 'utf8')), 0);
  const langs = fs.readdirSync(path.join(root, 'src/ui/i18n')).filter((x) => /_b\.js$/.test(x));
  ok('6c_18_idiomas', langs.length === 18 && langs.every((x) => /gst_title/.test(fs.readFileSync(path.join(root, 'src/ui/i18n', x), 'utf8'))), langs.length);
  process.stdout.write('L6GRUPOLISTA ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' }) + '\n'); process.exit(f.length ? 1 : 0);
})().catch((e) => { process.stdout.write('L6GRUPOLISTA FALLO ' + (e && e.stack) + '\n'); process.exit(1); });
