// Prueba de los bloqueos de docs/REVISION.md (B1, B4–B8) en un repo de juguete. Uso: node tests/sim/ganchos.test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const B = require('./gancho_bash');
const E = require('./gancho_edit');
const S = require('./gancho_stop');
const HU = require('./huella');
const C = require('./candado');
const SC = require('./sello_ci');
const G = require('./guardas');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ganchos-'));
const repo = path.join(tmp, 'r'), bare = path.join(tmp, 'b.git');
const sh = (c, cwd) => execSync(c, { cwd: cwd || repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const fails = []; let n = 0;
const ok = (c, m) => { n++; if (!c) fails.push(m); };
let h1 = null; // H1: commits del repo de juguete para las pruebas asíncronas
const tipo = (r) => (r ? (r.no ? 'no' : 'pedir') : 'pasa');
try {
  fs.mkdirSync(repo); sh('git init -q -b main'); sh('git config user.email t@t; git config user.name t');
  fs.mkdirSync(path.join(repo, 'src')); fs.mkdirSync(path.join(repo, 'docs')); fs.mkdirSync(path.join(repo, 'tests/sim/builds'), { recursive: true });
  fs.writeFileSync(path.join(repo, '.gitignore'), 'tests/sim/builds/\n');
  fs.writeFileSync(path.join(repo, 'src/a.js'), '1\n'); fs.writeFileSync(path.join(repo, 'docs/x.md'), 'x\n');
  fs.writeFileSync(path.join(repo, 'tests/sim/zona.js'), '// juguete: B1 solo rige en el repo de la app (el que tiene zona.js)\n');
  sh('git add -A && git commit -qm base'); sh('git init -q --bare ' + bare, tmp); sh('git remote add origin ' + bare); sh('git push -q origin main');
  // B7: candado de sesión única (en el «GitHub» de juguete)
  process.env.CLAUDE_CODE_SESSION_ID = 'sesion-uno';
  fs.writeFileSync(path.join(repo, 'src/a.js'), '2\n'); fs.writeFileSync(HU.ZONA(repo), JSON.stringify({ huella: HU.huella(repo), at: 'ahora' }));
  ok(tipo(B.decidir('git commit -am x', repo)) === 'no' && /candado/.test(B.decidir('git commit -am x', repo).no), 'B7: sin candado (suelto) el commit de código se niega');
  C.tomar(repo, { sesion: 'sesion-dos', nota: 'otra' });
  ok(/otra sesión/.test(C.motivoNo(repo, 'sesion-uno')), 'B7: con el candado de otra sesión vivo, esta no toca código');
  let quitado = true; try { C.tomar(repo, { sesion: 'sesion-uno' }); } catch (e) { quitado = false; }
  ok(!quitado, 'B7: tomar el candado vivo de otra sesión se niega sin --forzar');
  ok(tipo(B.decidir('node tests/sim/candado.js tomar --forzar', repo)) === 'pedir', 'B7: --forzar pide permiso al dueño');
  ok(tipo(B.decidir('git push origin x:candado-codigo', repo)) === 'pedir', 'B7: push a mano a la rama del candado pide permiso');
  const viejo = C.leer(repo);
  ok(!C.caducado(viejo.datos) && C.caducado(Object.assign({}, viejo.datos, { vivo: new Date(Date.now() - (C.CADUCA_H + 0.1) * 3600000).toISOString() })), 'B7: caduca a las ' + C.CADUCA_H + ' h sin refrescar');
  C.tomar(repo, { sesion: 'sesion-uno', forzar: true });
  ok(C.motivoNo(repo, 'sesion-uno') === null && tipo(B.decidir('git commit -am x', repo)) === 'pasa', 'B7: con el candado propio y la zona sellada el commit pasa');
  sh('git checkout -q src/a.js'); fs.unlinkSync(HU.ZONA(repo));
  // B1
  fs.writeFileSync(path.join(repo, 'src/a.js'), '2\n');
  ok(tipo(B.decidir('git commit -am x', repo)) === 'no', 'B1: commit de código sin zona debe negarse');
  ok(tipo(B.decidir('cd ' + repo + ' && git add -A && git commit -m x', '/')) === 'no', 'B1: siguiendo cd');
  fs.writeFileSync(HU.ZONA(repo), JSON.stringify({ huella: HU.huella(repo), at: 'ahora' }));
  ok(tipo(B.decidir('git commit -am x', repo)) === 'pasa', 'B1: con zona sellada del mismo árbol debe pasar');
  fs.writeFileSync(path.join(repo, 'src/b.js'), 'nuevo\n');
  ok(tipo(B.decidir('git add -A; git commit -m x', repo)) === 'no', 'B1: archivo nuevo tras sellar debe negarse');
  fs.unlinkSync(path.join(repo, 'src/b.js')); sh('git checkout -q src/a.js');
  fs.writeFileSync(path.join(repo, 'docs/x.md'), 'y\n');
  ok(tipo(B.decidir('git commit -am docs', repo)) === 'pasa', 'B1: solo documentos debe pasar');
  sh('git checkout -q docs/x.md');
  // B1 (dueño 09-12, B5): en un repo sin tests/sim/zona.js (el privado) no rige: ahí no hay zona que correr
  const priv = path.join(tmp, 'priv'); fs.mkdirSync(path.join(priv, 'tools'), { recursive: true });
  sh('git init -q -b main && git config user.email t@t && git config user.name t', priv);
  fs.writeFileSync(path.join(priv, 'tools/a.js'), '1\n'); sh('git add -A && git commit -qm base', priv);
  fs.writeFileSync(path.join(priv, 'tools/a.js'), '2\n');
  ok(tipo(B.decidir('git commit -am x', priv)) === 'pasa', 'B1: en el repo privado (sin zona.js) el commit de código pasa');
  // B5 en commit
  fs.mkdirSync(path.join(repo, 'tests/sim'), { recursive: true }); fs.writeFileSync(path.join(repo, 'tests/sim/subir.js'), 'x\n');
  fs.writeFileSync(HU.ZONA(repo), JSON.stringify({ huella: HU.huella(repo), at: 'ahora' }));
  ok(tipo(B.decidir('git add -A && git commit -m g', repo)) === 'pedir', 'B5: commit que toca un archivo de los bloqueos pide permiso');
  fs.unlinkSync(path.join(repo, 'tests/sim/subir.js'));
  // B6
  ok(tipo(B.decidir("bash -c 'git commit -am x'", repo)) === 'no', 'B6: git dentro de bash -c');
  ok(tipo(B.decidir('eval "git push origin HEAD:NEXOCHAT"', repo)) === 'no', 'B6: git dentro de eval');
  // B5 en Bash
  ok(tipo(B.decidir('node tests/sim/prepush.js > /tmp/x.log 2>&1', repo)) === 'pasa', 'B5: correr prepush con salida a un log NO pide permiso');
  ok(tipo(B.decidir('cat tests/sim/subir.js | head', repo)) === 'pasa', 'B5: leer no pide permiso');
  ok(tipo(B.decidir('sed -i s/a/b/ tests/sim/subir.js', repo)) === 'pedir', 'B5: sed -i sobre subir.js pide permiso');
  ok(tipo(B.decidir('echo {} > tests/sim/builds/prepush_sello.json', repo)) === 'pedir', 'B5: escribir un sello a mano pide permiso');
  ok(tipo(B.decidir("python3 -c \"open('.claude/settings.json','w')\"", repo)) === 'pedir', 'B5: python -c sobre settings.json');
  ok(tipo(B.decidir('rm tests/sim/gancho_stop.js', repo)) === 'pedir', 'B5: borrar un gancho');
  // B2 (análisis del comando)
  ok(!!B.pushANexochat('git push origin HEAD:NEXOCHAT', 'x', repo), 'B2: push a NEXOCHAT detectado');
  ok(!B.pushANexochat('git push -u origin ccr-x', 'x', repo), 'B2: push a la rama propia no es NEXOCHAT');
  // B5 en Edit/Write
  ok(tipo(E.decidir('/home/user/nexo-app/tests/sim/huella.js')) === 'pedir', 'B5: editar huella.js pide permiso');
  ok(tipo(E.decidir('/home/user/apk2/.claude/settings.json')) === 'pedir', 'B5: editar settings.json de un worktree pide permiso');
  ok(tipo(E.decidir('/home/user/nexo-app/tests/sim/builds/zona_sello.json')) === 'no', 'B5: escribir un sello con Write se niega');
  ok(tipo(E.decidir('/home/user/nexo-app/src/net/net_link.js')) === 'pasa', 'B5: código normal pasa');
  // H0 (09-12): en los modos que aprueban solos, lo que pediría permiso se NIEGA (el «ask» se aprobaba sin que el dueño lo viera)
  const subirE = E.decidir('/home/user/nexo-app/tests/sim/subir.js'), sedB = B.decidir('sed -i s/a/b/ tests/sim/subir.js', repo);
  ok(tipo(G.segunModo(subirE, 'auto')) === 'no' && tipo(G.segunModo(sedB, 'auto')) === 'no' && /Default/.test(G.segunModo(sedB, 'auto').no), 'H0: en modo auto tocar los bloqueos se niega y pide el modo que pregunta');
  ok(tipo(G.segunModo(subirE, 'bypassPermissions')) === 'no' && tipo(G.segunModo(subirE, 'dontAsk')) === 'no', 'H0: también en bypassPermissions y dontAsk');
  ok(tipo(G.segunModo(subirE, 'default')) === 'pedir' && tipo(G.segunModo(sedB, 'acceptEdits')) === 'pedir' && tipo(G.segunModo(subirE, undefined)) === 'pedir', 'H0: en default/acceptEdits/sin modo sigue preguntando');
  ok(tipo(G.segunModo(E.decidir('/home/user/nexo-app/tests/sim/builds/zona_sello.json'), 'default')) === 'no' && G.segunModo(null, 'auto') === null, 'H0: lo negado sigue negado y lo que pasa sigue pasando');
  // B8: el CI acepta solo un árbol cuya huella está en un «Sello-revision» (los commits de solo documentos encima no la cambian)
  ok(!SC.revisar(repo, 40).ok, 'B8: sin sello el CI para');
  sh('git commit -q --allow-empty -m "Subida sellada" -m "Sello-revision: ' + HU.huella(repo) + '"');
  fs.writeFileSync(path.join(repo, 'docs/x.md'), 'z\n'); sh('git commit -qam docs');
  ok(SC.revisar(repo, 40).ok, 'B8: árbol sellado (con docs encima) pasa');
  fs.writeFileSync(path.join(repo, 'src/a.js'), '9\n'); sh('git commit -qam codigo-sin-revisar');
  ok(!SC.revisar(repo, 40).ok, 'B8: código cambiado después del sello para el CI');
  // H1: huella de un commit = la del checkout limpio de ese commit
  ok(HU.huellaDe(repo, 'HEAD') === HU.huella(repo) && HU.huellaDe(repo, 'HEAD~1') !== HU.huella(repo), 'H1: huellaDe(commit) = huella() del árbol limpio');
  h1 = { revisado: sh('git rev-parse HEAD') };
  fs.writeFileSync(path.join(repo, 'docs/x.md'), 'w\n'); sh('git commit -qam docs2'); h1.docs = sh('git rev-parse HEAD');
  sh('git push -q origin main');
  // B4
  ok(S.problemas(repo, () => ({ estado: 'verde' })).length === 0, 'B4: limpio y empujado no debe frenar');
  fs.writeFileSync(path.join(repo, 'src/a.js'), '3\n');
  ok(S.problemas(repo, () => ({ estado: 'verde' })).some((p) => /sin commit/.test(p)), 'B4: código sin commit frena');
  sh('git commit -qam c3');
  ok(S.problemas(repo, () => ({ estado: 'verde' })).some((p) => /no están en GitHub/.test(p)), 'B4: commit sin empujar frena');
  sh('git push -q origin main');
  const sha = sh('git rev-parse HEAD');
  fs.writeFileSync(HU.SUBIDA(repo), JSON.stringify({ sha, at: 'ahora' }));
  ok(S.problemas(repo, () => ({ estado: 'rojo' })).some((p) => /ROJO/.test(p)), 'B4: CI rojo frena');
  ok(S.problemas(repo, () => ({ estado: 'en_curso' })).some((p) => /revisión programada/.test(p)), 'B4: CI en curso sin aviso frena');
  fs.writeFileSync(path.join(repo, 'tests/sim/builds/ci_aviso.json'), JSON.stringify({ sha, trigger: 'trig_x' }));
  ok(S.problemas(repo, () => ({ estado: 'en_curso' })).length === 0, 'B4: CI en curso con aviso programado no frena');
  ok(S.problemas(repo, () => ({ estado: 'verde' })).length === 0 && JSON.parse(fs.readFileSync(HU.SUBIDA(repo), 'utf8')).verde, 'B4: CI verde lo marca y no frena');
} catch (e) { fails.push('excepción: ' + (e.stack || e.message)); }
// H1 (asíncrono): el CI de NEXOCHAT se salta las pruebas solo si el MISMO árbol salió verde en rev/* (ejecuciones simuladas)
async function pruebasH1() {
  if (!h1) { fails.push('H1: sin repo de juguete'); return; }
  sh('git checkout -q ' + h1.docs);
  const runs = (mapa) => async (sha) => mapa[sha] || [];
  const verde = (rama) => [{ head_branch: rama, status: 'completed', conclusion: 'success', path: SC.FLUJO, run_number: 7 }];
  let r = await SC.revisionVerde(repo, 40, runs({ [h1.revisado]: verde('rev/abc1234') }));
  n++; if (!(r.ok && r.sha === h1.revisado)) fails.push('H1: revisión verde en rev/* del mismo árbol (con docs encima) → se saltan las pruebas');
  r = await SC.revisionVerde(repo, 40, runs({ [h1.revisado]: verde('NEXOCHAT') }));
  n++; if (r.ok) fails.push('H1: una ejecución verde en NEXOCHAT (no rev/*) no cuenta como revisión');
  r = await SC.revisionVerde(repo, 40, runs({ [h1.revisado]: [{ head_branch: 'rev/abc1234', status: 'completed', conclusion: 'failure', path: SC.FLUJO }] }));
  n++; if (r.ok) fails.push('H1: revisión roja no cuenta');
  r = await SC.revisionVerde(repo, 40, runs({ [h1.revisado]: [{ head_branch: 'rev/abc1234', status: 'in_progress', path: SC.FLUJO, run_number: 8 }] }));
  n++; if (r.ok || !r.enCurso) fails.push('H1: revisión en curso no cuenta y se dice que está en curso');
  r = await SC.revisionVerde(repo, 40, runs({ [h1.revisado]: [{ head_branch: 'rev/abc1234', status: 'completed', conclusion: 'success', path: '.github/workflows/otro.yml' }] }));
  n++; if (r.ok) fails.push('H1: una ejecución verde de otro flujo no cuenta');
  fs.writeFileSync(path.join(repo, 'src/a.js'), 'cambio sin revisar\n'); sh('git commit -qam codigo');
  r = await SC.revisionVerde(repo, 40, runs({ [h1.revisado]: verde('rev/abc1234') }));
  n++; if (r.ok) fails.push('H1: código cambiado después de la revisión verde → no se publica sin pruebas');
}
(async () => {
try { await pruebasH1(); } catch (e) { fails.push('excepción H1: ' + (e.stack || e.message)); }
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ }
fails.forEach((f) => console.log('✗ ' + f));
console.log((fails.length ? '✗ ' : '✓ ') + (n - fails.length) + '/' + n + ' comprobaciones de los bloqueos');
console.log('GANCHOS ' + JSON.stringify({ resultado: fails.length ? 'FALLO' : 'OK', fallos: fails.length }));
process.exit(fails.length ? 1 : 0);
})();
