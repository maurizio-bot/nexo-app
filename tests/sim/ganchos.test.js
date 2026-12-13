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
  C.tomar(repo, { sesion: 'sesion-dos', nota: 'otra', archivos: ['src/'] });
  ok(/otra sesión/.test(C.motivoNo(repo, 'sesion-uno')), 'B7: con el candado de otra sesión vivo, esta no toca código');
  let quitado = true; try { C.tomar(repo, { sesion: 'sesion-uno', archivos: ['src/a.js'] }); } catch (e) { quitado = false; }
  ok(!quitado, 'B7: tomar el candado vivo de otra sesión se niega sin --forzar');
  ok(tipo(B.decidir('node tests/sim/candado.js tomar --forzar', repo)) === 'pedir', 'B7: --forzar pide permiso al dueño');
  ok(tipo(B.decidir('git push origin x:candado-codigo', repo)) === 'pedir', 'B7: push a mano a la rama del candado pide permiso');
  const viejo = C.leer(repo);
  ok(!C.caducado(viejo.datos) && C.caducado(Object.assign({}, viejo.datos, { vivo: new Date(Date.now() - (C.CADUCA_H + 0.1) * 3600000).toISOString() })), 'B7: caduca a las ' + C.CADUCA_H + ' h sin refrescar');
  ok(Math.round(C.CADUCA_H * 60) === 45, 'K7: el candado caduca a los 45 min sin refrescar (antes 2 h)');
  ok(/candado'\)\.refrescar/.test(fs.readFileSync(path.join(__dirname, 'gancho_bash.js'), 'utf8')) && /candado'\)\.refrescar/.test(fs.readFileSync(path.join(__dirname, 'gancho_stop.js'), 'utf8')), 'K7: cada commit (gancho_bash) y cada cierre de turno (gancho_stop) refrescan el candado');
  C.tomar(repo, { sesion: 'sesion-uno', forzar: true, archivos: ['src/', 'tests/'] }); // (13-12: candado por paquete)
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
  // B18 (10-12): esperas con sleep
  ok(tipo(B.decidir('for i in $(seq 1 57); do pgrep -f x || break; sleep 10; done', repo)) === 'no', 'B18: bucle con sleep se niega');
  ok(tipo(B.decidir('sleep 570', repo)) === 'no', 'B18: sleep largo se niega');
  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo)) === 'pasa', 'B18: espera.js pasa');
  // B23 (11-12): espera.js solo en segundo plano
  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo, { fondo: false })) === 'no', 'B23: espera.js en primer plano se niega');
  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo, { fondo: true })) === 'pasa', 'B23: espera.js en segundo plano pasa');
  ok(tipo(B.decidir('node tests/sim/zona.js', repo, { fondo: false })) === 'pasa', 'B23: lo que no es espera.js no cambia');
  // B24 (11-12): NOVEDADES nuevas y ≤ 500
  { const NV = require('./novedades_nuevas'), noApp = (f) => /^(tests|docs)\//.test(f) || (/\.md$/.test(f) && f !== 'NOVEDADES.md');
    const md = (t) => 'x\n<!-- APK -->\n<es-419>\n' + t + '\n</es-419>\n<!-- /APK -->\n';
    ok(/MISMO/.test(NV.motivo(['src/a.js'], md('- Arreglado: uno.'), md('- Arreglado: uno.'), noApp) || ''), 'B24: app cambiada con el bloque de la APK anterior se niega');
    ok(NV.motivo(['src/a.js', 'NOVEDADES.md'], md('- Arreglado: dos.'), md('- Arreglado: uno.'), noApp) === null, 'B24: bloque nuevo pasa');
    ok(NV.motivo(['tests/sim/x.js', 'docs/y.md'], md('- uno'), md('- uno'), noApp) === null, 'B24: sin app (sin APK) no pide novedades');
    ok(/501/.test(NV.motivo(['src/a.js'], md('a'.repeat(501)), md('- uno'), noApp) || ''), 'B24: más de 500 se niega');
    ok(NV.motivo(['src/a.js'], md('a'.repeat(500)), md('- uno'), noApp) === null, 'B24: 500 justos pasa'); }
  // B25 (11-12): la sesión de trabajo no lee transcripciones de otras
  { const GS = require('./gancho_sesiones'), tr = (txt) => { const f = path.join(tmp, 'tr-' + n + '.jsonl'); fs.writeFileSync(f, JSON.stringify({ type: 'user', message: { role: 'user', content: txt } }) + '\n'); return f; };
    const le = { tool_name: 'mcp__claude-code-remote__list_events' };
    ok(tipo(GS.decidir(Object.assign({ transcript_path: tr('Sigue') }, le))) === 'no', 'B25: sesión «Sigue» no lee transcripciones');
    ok(tipo(GS.decidir(Object.assign({ transcript_path: tr('Revisa la sesión que está trabajando') }, le))) === 'pasa', 'B25: sesión de revisión del dueño sí puede');
    ok(tipo(GS.decidir({ tool_name: 'mcp__claude-code-remote__get_session', transcript_path: tr('Sigue') })) === 'pasa', 'B25: get_session sigue permitido');
    ok(tipo(GS.decidir(Object.assign({ transcript_path: tr('Releva el ejecutor actual'), cwd: repo, session_id: 'sesion-uno' }, le))) === 'no', 'K8: la sesión con el candado es la de trabajo aunque no empiece con «Sigue»');
    ok(tipo(GS.decidir(Object.assign({ transcript_path: tr('Revisa la sesión que está trabajando'), cwd: repo, session_id: 'sesion-otra' }, le))) === 'pasa', 'K8: otra sesión sin candado sí puede'); }
  // B26 (11-12): documentos al día tras la APK verde. Textos reales del «Ahora» de TRASPASO (NEXOCHAT eff83aa, f888096, 5f118c0)
  { const DA = require('./docs_al_dia'), M = 60000, t = Date.parse('2026-12-11T00:30:00Z'), ap = (n, min) => ({ tag: 'nightly-' + n, at: t - min * M });
    const tr3283 = '## Ahora\n- Publicadas y verdes: pausa BT 2→5→10 (APK 3281) y calma de llegadas (APK 3283).';
    const tr3285 = '## Ahora\n- APK 3285 (hora en la lista) publicada y verde. (b)8: rama `rafaga-abrir` juntada con NEXOCHAT.';
    const tr3288 = '## Ahora\n- APK 3288 = (b)8 publicada y verde. Candado suelto.';
    const noApp = (f) => /^(tests|docs|tools|\.github|\.claude)\//.test(f) || (/\.md$/i.test(f) && f !== 'NOVEDADES.md');
    const nov = (h) => 'x\n<!-- APK -->\n<es-419>\n- uno\n</es-419>\n<!-- /APK -->\n' + h.map((n) => '### APK ' + n + ' (10-12-2026)\n- algo\n').join('');
    ok(/3285/.test(DA.motivoTraspaso(ap(3285, 40), tr3283, t) || ''), 'B26: 3285 verde hace 40 min con el TRASPASO de la 3283 frena (caso real)');
    ok(DA.motivoTraspaso(ap(3285, 40), tr3285, t) === null, 'B26: 3285 en el TRASPASO pasa');
    ok(DA.motivoTraspaso(ap(3288, 60), tr3288, t) === null, 'B26: 3288 en el TRASPASO pasa (caso real)');
    ok(/3290/.test(DA.motivoTraspaso(ap(3290, 20), tr3288, t) || ''), 'B26: 3290 (P6) verde hace 20 min sin TRASPASO frena (caso real)');
    ok(DA.motivoTraspaso(ap(3290, 10), tr3288, t) === null, 'B26: dentro de los 15 min no frena');
    ok(DA.motivoTraspaso(ap(3290, 60), 'APK 32900 y nightly-32901', t) !== null, 'B26: 32900 no cuenta como 3290');
    ok(DA.motivoTraspaso(null, tr3288, t) === null && DA.motivoTraspaso(ap(3290, 60), null, t) === null, 'B26: sin APK o sin TRASPASO no frena');
    ok(/### APK 3290/.test(DA.motivoNovedades(['src/a.js', 'NOVEDADES.md'], nov([3288]), ap(3290, 60), noApp) || ''), 'B26: app cambiada sin «### APK 3290» se niega');
    ok(DA.motivoNovedades(['src/a.js', 'NOVEDADES.md'], nov([3290, 3288]), ap(3290, 60), noApp) === null, 'B26: con «### APK 3290» pasa');
    ok(DA.motivoNovedades(['src/a.js'], nov([3288]), ap(3288, 60), noApp) === null, 'B26: P6 (98f1d25) con «### APK 3288» pasa (caso real)');
    ok(DA.motivoNovedades(['tests/sim/x.js', 'docs/y.md'], nov([3288]), ap(3290, 60), noApp) === null, 'B26: sin app (sin APK) no pide historial'); }
  // B19 (10-12): comprobación de una prueba existente aflojada sin «Prueba-cambiada:»
  fs.writeFileSync(path.join(repo, 'tests/sim/p19.js'), "ok(n === 3, 'tres');\n"); sh('git add -A && git commit -qm p19');
  fs.writeFileSync(path.join(repo, 'tests/sim/p19.js'), "ok(n >= 3, 'tres');\n");
  fs.writeFileSync(HU.ZONA(repo), JSON.stringify({ huella: HU.huella(repo), at: 'ahora' }));
  ok(tipo(B.decidir('git commit -am x', repo)) === 'no', 'B19: aflojar === 3 → >= 3 sin porqué se niega');
  ok(tipo(B.decidir('git commit -am x -m "Prueba-cambiada: el dueño cambió la pausa; medidos 4 sobres, el 4.º es el saludo"', repo)) === 'pasa', 'B19: con el porqué medido pasa');
  fs.writeFileSync(path.join(repo, 'tests/sim/p19.js'), "ok(n === 3, 'tres');\nok(m === 1, 'uno');\n");
  fs.writeFileSync(HU.ZONA(repo), JSON.stringify({ huella: HU.huella(repo), at: 'ahora' }));
  ok(tipo(B.decidir('git commit -am x', repo)) === 'pasa', 'B19: añadir comprobaciones nuevas pasa');
  sh('git checkout -q tests/sim/p19.js');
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
  // 11-12 (el cierre gastaba turnos en vacío mientras la zona corría en fondo): con SU zona viva no frena, y lo dice en una línea
  { const notas = []; ok(S.problemas(repo, () => ({ estado: 'verde' }), { zonas: new Map([[repo, 4242]]), notas }).length === 0 && /Zona viva \(pid 4242\)/.test(notas[0] || ''), 'B4 (11-12): código sin commit con su zona VIVA no frena el cierre y lo dice en una línea'); }
  ok(S.problemas(repo, () => ({ estado: 'verde' }), { zonas: new Map([['/otra/carpeta', 1]]) }).some((p) => /sin commit/.test(p)), 'B4 (11-12): una zona viva de OTRA carpeta no lo libra');
  sh('git commit -qam c3');
  ok(S.problemas(repo, () => ({ estado: 'verde' })).some((p) => /no están en GitHub/.test(p)), 'B4: commit sin empujar frena');
  sh('git push -q origin main');
  const sha = sh('git rev-parse HEAD');
  fs.writeFileSync(HU.SUBIDA(repo), JSON.stringify({ sha, at: 'ahora' }));
  ok(S.problemas(repo, () => ({ estado: 'rojo' })).some((p) => /ROJO/.test(p)), 'B4: CI rojo frena');
  ok(S.problemas(repo, () => ({ estado: 'en_curso' })).some((p) => /revisión programada/.test(p)), 'B4: CI en curso sin aviso frena');
  fs.writeFileSync(path.join(repo, 'tests/sim/builds/ci_aviso.json'), JSON.stringify({ sha, trigger: 'trig_x' }));
  ok(S.problemas(repo, () => ({ estado: 'en_curso' })).length === 0, 'B4: CI en curso con aviso programado no frena');
  ok(S.problemas(repo, () => ({ estado: 'verde' })).length === 0 && [].concat(JSON.parse(fs.readFileSync(HU.SUBIDA(repo), 'utf8')))[0].verde, 'B4: CI verde lo marca y no frena');
  // B2 (10-12): lista: una revisión nueva no borra la vigilancia de la anterior; un rojo superado por una subida más nueva no frena
  const CA = require('./ci_aviso');
  CA.grabar(repo, [{ sha: 'a1', rama: 'rev/a1', tipo: 'revision', at: '2026-12-10T01:00:00Z', trigger: 'trig_1' }]);
  CA.anotar(repo, { sha: 'b2', rama: 'rev/b2', tipo: 'revision', at: '2026-12-10T02:00:00Z' });
  ok(CA.leer(repo).length === 2, 'B2: subida.json guarda las dos revisiones');
  ok(S.problemas(repo, () => ({ estado: 'en_curso' })).length === 1, 'B2: solo frena la que no tiene revisión programada');
  CA.grabar(repo, [{ sha: 'a1', rama: 'rev/a1', tipo: 'revision', at: '2026-12-10T01:00:00Z', trigger: 't' }, { sha: 'b2', rama: 'rev/b2', tipo: 'revision', at: '2026-12-10T02:00:00Z', trigger: 't' }]);
  ok(!S.problemas(repo, (sha) => ({ estado: sha === 'a1' ? 'rojo' : 'en_curso' })).some((p) => /ROJO/.test(p)), 'B2: rojo con subida más nueva del mismo tipo no frena');
  ok(S.problemas(repo, (sha) => ({ estado: sha === 'b2' ? 'rojo' : 'en_curso' })).some((p) => /ROJO/.test(p)), 'B2: rojo de la más nueva frena');
  CA.grabar(repo, [{ sha: 'c3', rama: 'NEXOCHAT', tipo: 'publicar', at: 'x', sinCI: true }]);
  ok(S.problemas(repo, () => ({ estado: 'sin_run' })).length === 0, 'B4: publicar sin APK ([skip ci]) no espera CI');
  // B1/B5: lo que GitHub tiene en curso o rojo, y el promedio de duración
  const T = Date.parse('2026-12-10T06:00:00Z'), w = (rama, st, con, ini, fin) => ({ path: '.github/workflows/build-apk.yml', head_branch: rama, head_sha: rama + 's', status: st, conclusion: con, run_number: 1, created_at: ini, run_started_at: ini, updated_at: fin });
  const runs = [w('rev/x', 'in_progress', null, '2026-12-10T05:50:00Z'), w('NEXOCHAT', 'completed', 'failure', '2026-12-10T05:00:00Z', '2026-12-10T05:07:00Z'), w('rev/y', 'completed', 'success', '2026-12-10T04:00:00Z', '2026-12-10T04:40:00Z'), w('rev/z', 'completed', 'success', '2026-12-10T03:00:00Z', '2026-12-10T03:42:00Z'), w('rev/v', 'in_progress', null, '2026-12-09T10:00:00Z'), w('rev/q', 'completed', 'failure', '2026-12-10T02:00:00Z', '2026-12-10T02:30:00Z')];
  const pg = CA.pendientesGitHub(runs, T);
  ok(pg.length === 2 && pg.some((p) => p.rama === 'rev/x' && p.estado === 'en_curso') && pg.some((p) => p.rama === 'NEXOCHAT' && p.estado === 'rojo'), 'B1: GitHub da lo en curso y lo rojo de las últimas 12 h (no un rojo de rev/* con revisión más nueva)');
  ok(CA.duracionMedia(runs, 'revision') === 41 && CA.falta(runs, 'revision', '2026-12-10T05:50:00Z', T).faltan === 31, 'B5: cuánto falta según el promedio');
  ok(CA.falta([], 'publicar', null, T).media === 10, 'B5: sin datos usa 10 min para publicar');
  try { fs.unlinkSync(HU.SUBIDA(repo)); } catch (e) { /* */ }
  // B9 (H3): reloj desde la última APK verde; pide cerrar a las 2 h solo con código listo (rama por delante de NEXOCHAT en código)
  const H = 3600000, T0 = Date.parse('2026-12-09T12:00:00Z');
  const apk = (h) => () => ({ at: T0 - h * H, tag: 'nightly-9' });
  const sinCache = () => { try { fs.unlinkSync(path.join(repo, 'tests/sim/builds/ultima_apk.json')); } catch (e) { /* */ } };
  sh('git update-ref refs/remotes/origin/NEXOCHAT HEAD');
  sinCache(); let rl = S.reloj(repo, { ahora: T0, fuenteAPK: apk(2.5) });
  ok(/nightly-9 hace 2 h 30 min/.test(rl.texto) && !rl.pide, 'B9: muestra las horas; sin código listo no pide cerrar');
  fs.writeFileSync(path.join(repo, 'src/a.js'), '4\n'); sh('git commit -qam c4');
  sinCache(); rl = S.reloj(repo, { ahora: T0, fuenteAPK: apk(1.5) });
  ok(!rl.pide && /código listo/.test(rl.texto), 'B9: con código listo antes de 2 h solo informa');
  sinCache(); rl = S.reloj(repo, { ahora: T0, fuenteAPK: apk(2.1) });
  ok(rl.pide && /2 h/.test(rl.texto) && /subir\.js revisar/.test(rl.texto), 'B9: a las 2 h con código listo pide cerrar el paquete');
  sinCache(); ok(/TOPE/.test(S.reloj(repo, { ahora: T0, fuenteAPK: apk(3.2) }).texto), 'B9: pasado el tope de 3 h lo dice');
  ok(S.reloj(repo, { ahora: T0 + 11 * 60000, fuenteAPK: () => { throw new Error('sin red'); } }).pide, 'B9: sin red usa la última APK guardada');
  sinCache(); ok(!S.reloj(repo, { ahora: T0, fuenteAPK: () => null }).pide, 'B9: sin dato de APK no frena');
  // B26: el gancho de cierre usa la misma fuente que el reloj
  sinCache(); ok(/APK 9 /.test(S.docsAlDia(repo, { ahora: T0, fuenteAPK: apk(0.5), traspaso: '## Ahora\n- APK 8 publicada.' }) || ''), 'B26: gancho de cierre frena con la APK 9 fuera del TRASPASO');
  sinCache(); ok(S.docsAlDia(repo, { ahora: T0, fuenteAPK: apk(0.5), traspaso: '## Ahora\n- APK 9 publicada y verde.' }) === null, 'B26: gancho de cierre pasa con la APK en el TRASPASO');
  sinCache(); ok(/AREAS/.test(S.docsAlDia(repo, { ahora: T0, fuenteAPK: apk(0.5), traspaso: '- APK 9 publicada y verde.', areas: '**En prueba (APK 8):** x' }) || ''), 'B26: AREAS sin la APK verde frena el cierre (revisora 11-12)');
  sinCache(); ok(S.docsAlDia(repo, { ahora: T0, fuenteAPK: apk(0.5), traspaso: '- APK 9 publicada y verde.', areas: '**En prueba (APK 8–9):** botón (APK 9)' }) === null, 'B26: AREAS con la APK verde pasa');
  sinCache();
  const ent = { session_id: 'sesion-h3' };
  sinCache(); ok(S.avisosH3(repo, ent, { ahora: T0, fuenteAPK: apk(2.2), tokens: 1000 }).length === 1, 'B9: el cierre avisa una vez');
  ok(S.avisosH3(repo, ent, { ahora: T0 + 10 * 60000, fuenteAPK: apk(2.2), tokens: 1000 }).length === 0, 'B9: no repite antes de 30 min');
  ok(S.avisosH3(repo, ent, { ahora: T0 + 31 * 60000, fuenteAPK: apk(2.2), tokens: 1000 }).length === 1, 'B9: repite a los 30 min');
  sh('git update-ref refs/remotes/origin/NEXOCHAT HEAD');
  // B10 (H3): contexto leído de la transcripción (la última respuesta del hilo principal; las de subagentes no cuentan)
  const tr = path.join(tmp, 't.jsonl');
  const lin = (u, side) => JSON.stringify({ type: 'assistant', isSidechain: !!side, message: { usage: u } });
  fs.writeFileSync(tr, [lin({ input_tokens: 5, cache_read_input_tokens: 150000, cache_creation_input_tokens: 2000, output_tokens: 500 }), lin({ input_tokens: 9, cache_read_input_tokens: 999999 }, true), '{roto'].join('\n') + '\n');
  ok(S.tokensTranscripcion(tr) === 152505, 'B10: suma el uso de la última respuesta principal (salta subagentes y líneas rotas)');
  ok(S.tokensTranscripcion(path.join(tmp, 'no-existe.jsonl')) === null, 'B10: sin transcripción no falla');
  ok(S.contexto(300000).nivel === 0 && S.contexto(335000).nivel === 1 && S.contexto(355000).nivel === 2 && /TRASPASO/.test(S.contexto(355000).texto), 'B10: niveles 330 000 / 350 000');
  const e2 = { session_id: 'sesion-b10' }, sinApk = () => null;
  ok(S.avisosH3(repo, e2, { ahora: T0, fuenteAPK: sinApk, tokens: 300000 }).length === 0, 'B10: debajo de 330 000 no frena');
  ok(S.avisosH3(repo, e2, { ahora: T0, fuenteAPK: sinApk, tokens: 331000 }).length === 1, 'B10: a 330 000 avisa');
  ok(S.avisosH3(repo, e2, { ahora: T0, fuenteAPK: sinApk, tokens: 340000 }).length === 0, 'B10: no repite el aviso de 330 000');
  ok(S.avisosH3(repo, e2, { ahora: T0, fuenteAPK: sinApk, tokens: 351000 }).length === 1, 'B10: pasado 350 000 pide cerrar');
  ok(S.avisosH3(repo, e2, { ahora: T0, fuenteAPK: sinApk, tokens: 365000 }).length === 0 && S.avisosH3(repo, e2, { ahora: T0, fuenteAPK: sinApk, tokens: 371000 }).length === 1, 'B10: vuelve a pedir cada +20 000');
  ok(S.avisosH3(repo, { session_id: 'otra' }, { ahora: T0, fuenteAPK: sinApk, tokens: 335000 }).length === 1, 'B10: otra sesión empieza de cero');
  // B22 (dueño 10-12, «Nunca parado»): con una espera en curso (zona o CI vigilado) y sin trabajo nuevo en 20 min, no se cierra el turno
  const M = 60000, e3 = { session_id: 'sesion-b22' }, enCurso = () => ({ estado: 'en_curso' });
  const ahoraR = Date.now(); // los commits del repo de juguete son de ahora mismo
  ok(S.parado(repo, e3, { ahora: ahoraR + 60 * M, zona: true, estadoCI: enCurso }) !== null, 'B22 (a): zona corriendo y nada nuevo en 20 min frena');
  // K1 (dueño 11-12 15:55, huecos_flujo_11-12.md): el commit del propio paquete (la carpeta de la zona o lo que está en revisión) NO
  // cuenta como trabajo; hace falta un RELLENO VIVO: otra carpeta (worktree) con cambios de hace < 20 min o un commit suyo sin subir
  ok(S.parado(repo, { session_id: 'b22b' }, { ahora: ahoraR + 5 * M, zona: true, zonaDir: repo, estadoCI: enCurso }) !== null, 'K1 (b): un commit de hace 5 min en la carpeta de la zona (su paquete) NO deja pasar');
  const wtR = path.join(tmp, 'wt-relleno'); sh('git worktree add -q -b relleno ' + JSON.stringify(wtR));
  fs.writeFileSync(path.join(wtR, 'src/r.js'), 'relleno\n'); const tR = Math.floor((ahoraR + 5 * M) / 1000); fs.utimesSync(path.join(wtR, 'src/r.js'), tR, tR);
  ok(S.parado(repo, { session_id: 'b22g' }, { ahora: ahoraR + 8 * M, zona: true, zonaDir: repo, estadoCI: enCurso }) === null, 'K1 (g): relleno vivo (otro worktree con cambios de hace 3 min) deja pasar');
  ok(S.parado(repo, { session_id: 'b22h' }, { ahora: ahoraR + 60 * M, zona: true, zonaDir: repo, estadoCI: enCurso }) !== null, 'K1 (h): el relleno de hace 55 min ya no cuenta');
  sh('git worktree remove --force ' + JSON.stringify(wtR)); sh('git branch -D relleno');
  ok(S.parado(repo, { session_id: 'b22c' }, { ahora: ahoraR + 60 * M, zona: false, estadoCI: () => ({ estado: 'verde' }) }) === null, 'B22 (c): sin espera deja pasar');
  ok(S.parado(repo, e3, { ahora: ahoraR + 70 * M, zona: true, estadoCI: enCurso }) !== null, 'K1 (e): avisado hace 10 min vuelve a frenar (cada cierre exige relleno vivo; antes callaba 30 min)');
  { const plog = path.join(path.dirname(HU.SUBIDA(repo)), 'parado.log'); try { fs.unlinkSync(plog); } catch (e) { /* */ }
    S.apuntarParado(repo, { session_id: 'b22i' }, { ahora: ahoraR + 60 * M, zona: true, zonaDir: repo, estadoCI: enCurso });
    ok(fs.existsSync(plog) && /b22i/.test(fs.readFileSync(plog, 'utf8')), 'K1 (i): la salida de emergencia (2.º cierre) deja el turno apuntado en builds/parado.log'); }
  CA.grabar(repo, [{ sha: 'd4', rama: 'rev/d4', tipo: 'revision', at: 'x', trigger: 'trig_d4' }]);
  ok(/CI/.test(S.parado(repo, { session_id: 'b22f' }, { ahora: ahoraR + 60 * M, zona: false, estadoCI: enCurso }) || ''), 'B22: el CI en curso con su revisión programada también es espera');
  try { fs.unlinkSync(HU.SUBIDA(repo)); } catch (e) { /* */ }
  // corre sobre la carpeta REAL: desde reglas v3 (L4) los motivos duros de esa carpeta (código sin commit) frenan aunque venga
  // stop_hook_active; lo que se mide aquí es que el aviso B22 NO frena en el 2.º cierre (sesión propia: no toca los frenos de otra)
  let salida = 0, err = ''; try { execSync('node ' + JSON.stringify(path.join(__dirname, 'gancho_stop.js')), { input: '{"stop_hook_active":true,"session_id":"ganchos-test-b22d"}', stdio: ['pipe', 'ignore', 'pipe'] }); } catch (e) { salida = e.status; err = String(e.stderr || ''); }
  ok(salida === 0 || (/B4/.test(err) && !/B22/.test(err)), 'B22 (d): stop_hook_active deja pasar (salvo un motivo duro de la carpeta real)');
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
// settings.json: JSON.parse se queda con la última clave repetida y la 1.ª deja de correr sin aviso
// (así gancho_edit.js no corría: «PreToolUse» estaba dos veces). Cada clave, una vez por objeto.
function clavesRepetidas(txt) {
  const rep = []; const pila = []; const re = /"((?:[^"\\]|\\.)*)"(\s*:)?|[{}[\]]/g; let m;
  while ((m = re.exec(txt))) {
    const t = m[0];
    if (t === '{') pila.push(new Set()); else if (t === '[') pila.push(null);
    else if (t === '}' || t === ']') pila.pop();
    else if (m[2] && pila.length && pila[pila.length - 1]) {
      const s = pila[pila.length - 1]; if (s.has(m[1])) rep.push(m[1]); s.add(m[1]);
    }
  }
  return rep;
}
{
  const txt = fs.readFileSync(path.join(__dirname, '../../.claude/settings.json'), 'utf8');
  const rep = clavesRepetidas(txt);
  ok(rep.length === 0, 'settings.json: claves repetidas (la última pisa a la primera): ' + rep.join(', '));
  ok(clavesRepetidas('{"a":{"PreToolUse":[1],"PreToolUse":[2]}}').length === 1, 'detector de claves repetidas');
  const pre = (JSON.parse(txt).hooks || {}).PreToolUse || [];
  ok(pre.some((h) => /Edit/.test(h.matcher || '') && JSON.stringify(h).includes('gancho_edit.js')), 'B5: gancho_edit.js registrado en PreToolUse');
  ok(pre.some((h) => h.matcher === 'Bash' && JSON.stringify(h).includes('gancho_bash.js')), 'B5: gancho_bash.js registrado en PreToolUse');
  ok(pre.some((h) => /list_events/.test(h.matcher || '') && JSON.stringify(h).includes('gancho_sesiones.js')), 'B25: gancho_sesiones.js registrado en PreToolUse');
}
(async () => {
try { await pruebasH1(); } catch (e) { fails.push('excepción H1: ' + (e.stack || e.message)); }
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ }
fails.forEach((f) => console.log('✗ ' + f));
console.log((fails.length ? '✗ ' : '✓ ') + (n - fails.length) + '/' + n + ' comprobaciones de los bloqueos');
console.log('GANCHOS ' + JSON.stringify({ resultado: fails.length ? 'FALLO' : 'OK', fallos: fails.length }));
process.exit(fails.length ? 1 : 0);
})();
