// Una roja que pasa al repetirla dejaba sin registro la causa (T-REOF, 24-12: dos veces en --cambio): la repetición escribe el mismo
// last_logs_<prueba>.txt. ci.js guarda antes el de la roja en last_logs_<prueba>.roja.txt, con su resultado (JSON) y lo que falló.
// Camino real: se lanza ci.js con esta misma prueba como caso (RG_DIR), que cae la primera vez y pasa sola la segunda.
// Uso: node rojaguarda.js <dir_build>
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
require('./solo_ci');
const LOG = path.join(__dirname, 'last_logs_rojaguarda.txt'), ROJA = path.join(__dirname, 'last_logs_rojaguarda.roja.txt');
const di = (r) => { console.log('ROJAGUARDA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1); };
if (process.env.RG_DIR) {
  const marca = path.join(process.env.RG_DIR, 'ya'), segunda = fs.existsSync(marca);
  fs.writeFileSync(marca, '1');
  if (segunda || !process.env.RG_SIN_LOG) fs.writeFileSync(LOG, segunda ? 'registro de la segunda\n' : 'registro de la primera\n');
  di({ prueba: 'rojaguarda', dato: segunda ? 2 : 1, resultado: segunda ? 'OK' : 'FALLO' });
} else {
  const lee = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };
  const corre = (mas) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nx_rg_'));
    const env = Object.assign({}, process.env, { RG_DIR: dir, CI_ONLY: 'rojaguarda.js' }, mas);
    ['CI_SHARD', 'CI_RESUME', 'CI_LISTA', 'CI_ORDEN', 'CI_PARA', 'CI_TOPE_HASTA', 'CI_COBERTURA', 'GITHUB_STEP_SUMMARY'].forEach((k) => delete env[k]);
    const p = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'ci.js')].concat(process.argv.slice(2, 3)), { cwd: __dirname, env, encoding: 'utf8', timeout: 180000 });
    fs.rmSync(dir, { recursive: true, force: true });
    return { status: p.status, out: (p.stdout || '') + (p.stderr || '') };
  };
  const r = { prueba: 'rojaguarda', resultado: 'FALLO' };
  fs.rmSync(ROJA, { force: true });
  const a = corre({}), roja = lee(ROJA);
  r.G0_paso_sola = a.status === 0 && /INESTABLE/.test(a.out);
  r.G1_registro_de_la_roja = /registro de la primera/.test(roja) && !/registro de la segunda/.test(roja);
  r.G2_su_resultado = /ROJAGUARDA \{.*"dato":1/.test(roja) && /resultado = "FALLO"/.test(roja);
  r.G3_dice_donde = a.out.includes('last_logs_rojaguarda.roja.txt');
  // Si la roja no llegó a escribir su registro, el que hay es de otra corrida: no se da por suyo
  fs.writeFileSync(LOG, 'registro de otro dia\n'); const v = new Date(Date.now() - 3600000); fs.utimesSync(LOG, v, v);
  corre({ RG_SIN_LOG: '1' }); const otra = lee(ROJA);
  r.G4_no_toma_uno_viejo = /"dato":1/.test(otra) && !/registro de otro dia/.test(otra);
  if (Object.keys(r).filter((k) => /^G/.test(k)).every((k) => r[k])) r.resultado = 'OK'; else r.salida = a.out.slice(-500);
  [LOG, ROJA].forEach((f) => fs.rmSync(f, { force: true }));
  di(r);
}
