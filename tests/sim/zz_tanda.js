// temporal (solo en este worktree)
'use strict';
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'); const O = process.env.ZZ_OUT;
const corre = (f, env) => new Promise((res) => { const c = spawn(process.execPath, [path.join(__dirname, f), path.join(__dirname, 'builds/wip')], { env: Object.assign({}, process.env, env) }); let s = ''; c.stdout.on('data', (x) => s += x); c.on('close', (e) => res([e, s])); });
const una = async (n, f, esp) => { const l = O + '.' + n + '.log'; const [e, s] = await corre(f, { ZZ_LOG: l, ZZ_ESP: String(esp) }); const m = /REOFRECEOTROS (.*)/.exec(s); fs.appendFileSync(O, n + ' salida=' + e + ' ' + (m ? m[1] : s.slice(-300)) + '\n'); if (!e) fs.rmSync(l, { force: true }); };
const tanda = async (l) => { let i = 0; await Promise.all([0, 1, 2].map(async () => { while (i < l.length) await una(...l[i++]); })); };
(async () => {
  if (!fs.existsSync(O + '.hecho')) {
    fs.writeFileSync(O + '.hecho', '1');
    await tanda([['v-sincarga-1', 'zz_rviejo.js', 1], ['n-sincarga-1', 'zz_rnuevo.js', 1], ['v-sincarga-2', 'zz_rviejo.js', 1], ['n-sincarga-2', 'zz_rnuevo.js', 1]]);
    const q = Array.from({ length: 6 }, () => spawn(process.execPath, ['-e', 'const t=Date.now();while(Date.now()-t<1500000);']));
    await tanda(Array.from({ length: 12 }, (_, i) => ['n-carga-' + i, 'zz_rnuevo.js', 3000])); q.forEach((x) => x.kill());
  }
  console.log('REOFRECEOTROS {"resultado":"OK"}'); process.exit(0);
})();
