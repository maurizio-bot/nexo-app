// Candado POR PAQUETE (dueño 13-12, CLAUDE.md «Dos ejecutores»): hasta 2 sesiones tocan código a la vez, cada una con su tema y sus
// archivos (≤ 2 patrones: archivo o carpeta/), sin solaparse. Hoy candado.json guarda UNA sesión y motivoNo() solo pregunta «¿eres tú?».
// Como Git LFS / Perforce (bloqueo por ruta) con lease y compare-and-swap (force-with-lease, caduca a los 45 min). Sin GitHub: un repo
// local hace de origin.
//  K1 A toma «puente» [src/ui/gcall_mark.js, tests/sim/gcpuente9.js] y B toma «candado» [tests/sim/candado.js, tests/sim/gancho_bash.js]: los dos
//  K2 C quiere [src/ui/] (se solapa con A) → negado; con [src/net/] también negado: ya hay 2 paquetes vivos
//  K3 A con archivos suyos o COMUNES (NOVEDADES.md, tests/sim/ci.js, src/i18n/xx_b.js, docs/…) → sí; con uno de B o de nadie → no
//  K4 B suelta: su paquete sale, el de A sigue; C ya puede tomar [src/net/]
//  K5 formato viejo { sesion, … } = un paquete con archivos ['*']: traba a todos los demás (como hoy)
//  K6 más de 3 patrones → negado (3 sí: dueño 20-12)
// Uso: node candadopaq.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { execSync } = require('child_process');
const C = require('./candado');
const r = { prueba: 'candadopaq' }, fallos = [];
const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'candadopaq-'));
const sh = (c, cwd) => execSync(c, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const intenta = (f) => { try { f(); return null; } catch (e) { return String(e.message || e); } };
try {
  sh('git init -q --bare origen.git', tmp); sh('git init -q trabajo', tmp);
  const w = path.join(tmp, 'trabajo');
  sh('git config user.email p@p && git config user.name p && git remote add origin ' + path.join(tmp, 'origen.git') + ' && git commit -q --allow-empty -m 0', w);
  const A = 'sesion-aaaa', B = 'sesion-bbbb', X = 'sesion-cccc';
  const eA = intenta(() => C.tomar(w, { sesion: A, tema: 'puente', archivos: ['src/ui/gcall_mark.js', 'tests/sim/gcpuente9.js'] }));
  const eB = intenta(() => C.tomar(w, { sesion: B, tema: 'candado', archivos: ['tests/sim/candado.js', 'tests/sim/gancho_bash.js'] }));
  ok('K1_dos_paquetes', !eA && !eB && C.motivoNo(w, A, []) === null && C.motivoNo(w, B, []) === null, eA || eB);
  ok('K2_solape_negado', !!intenta(() => C.tomar(w, { sesion: X, tema: 'x', archivos: ['src/ui/'] })));
  ok('K2_tercero_negado', !!intenta(() => C.tomar(w, { sesion: X, tema: 'x', archivos: ['src/net/'] })));
  ok('K3_suyos_y_comunes', C.motivoNo(w, A, ['src/ui/gcall_mark.js', 'NOVEDADES.md', 'tests/sim/ci.js', 'src/i18n/es_b.js', 'docs/AREAS.md']) === null);
  ok('K3_de_otro_negado', C.motivoNo(w, A, ['tests/sim/candado.js']) !== null && C.motivoNo(w, A, ['src/net/relay.js']) !== null);
  const eS = intenta(() => C.soltar(w, B));
  ok('K4_suelta_uno', !eS && C.motivoNo(w, A, []) === null && C.motivoNo(w, B, []) !== null && !intenta(() => C.tomar(w, { sesion: X, tema: 'x', archivos: ['src/net/'] })), eS);
  C.soltar(w, A); C.soltar(w, X);
  // K5: alguien con el candado de hoy (formato viejo)
  const viejo = JSON.stringify({ sesion: 'sesion-vieja', at: new Date().toISOString(), vivo: new Date().toISOString(), nota: '' });
  const blob = sh('git hash-object -w --stdin <<\'J\'\n' + viejo + '\nJ', w), tree = sh('printf "100644 blob ' + blob + '\\tcandado.json\\n" | git mktree', w);
  const prev = sh('git ls-remote origin refs/heads/' + C.RAMA, w).split(/\s+/)[0];
  const cm = sh('git commit-tree ' + tree + (prev ? ' -p ' + prev : '') + ' -m v', w); sh('git push -q -f origin ' + cm + ':refs/heads/' + C.RAMA, w);
  ok('K5_formato_viejo_traba', !!intenta(() => C.tomar(w, { sesion: A, tema: 'puente', archivos: ['src/ui/gcall_mark.js'] })) && C.motivoNo(w, 'sesion-vieja', ['src/net/x.js']) === null);
  sh('git push -q -f origin --delete ' + C.RAMA, w);
  // K8 (revisora 20-12 11:20): «*» traba TODO el repo (A27 21 min parada, #91 sin publicar): se exige --archivos del paquete
  ok('K8_estrella_negada', /archivos/.test(intenta(() => C.tomar(w, { sesion: X, tema: 'x', archivos: ['*'] })) || ''));
  // K9: con el candado de otro, el motivo dice quién y desde qué hora (hh:mm), para salir al instante sin esperar
  { const eO = intenta(() => C.tomar(w, { sesion: A, tema: 'puente', archivos: ['src/ui/'] }));
    const m = C.motivoNo(w, X, ['src/ui/a.js']) || '';
    ok('K9_ocupado_con_hora', !eO && /ocupado por/.test(m) && /desde \d\d:\d\d/.test(m)); C.soltar(w, A); }
  // K10 (revisora 20-12 11:20): tests/, docs/ y NOVEDADES.md son comunes (sin «*», una rama plugins/ + src/net/ + tests/ cabe en 2 patrones)
  { const eT = intenta(() => C.tomar(w, { sesion: X, tema: 'f1', archivos: ['plugins/nexo-ble/', 'src/net/'] }));
    ok('K10_tests_comunes', !eT && C.motivoNo(w, X, ['plugins/nexo-ble/a.kt', 'src/net/b.js', 'tests/kotlin/src/test/kotlin/C.kt', 'tests/sim/d.js', 'docs/e.md', 'NOVEDADES.md', '.gitignore']) === null); C.soltar(w, X); }
  // K6 (dueño 20-12 12:30 por coordinador, opción a): máx. 3 patrones (#95b: android/app/ + plugins/ + src/ui/); 4 → negado; el solape sigue negado
  { const e3 = intenta(() => C.tomar(w, { sesion: A, tema: '95b', archivos: ['android/app/', 'plugins/', 'src/ui/'] }));
    ok('K6_tres_patrones_si', !e3 && C.motivoNo(w, A, ['android/app/x.kt', 'plugins/nexo-ble/y.kt', 'src/ui/z.js']) === null, e3);
    ok('K6_solape_con_tres_negado', !!intenta(() => C.tomar(w, { sesion: X, tema: 'x', archivos: ['src/ui/a.js'] }))); C.soltar(w, A); }
  ok('K6_cuatro_patrones_negado', !!intenta(() => C.tomar(w, { sesion: A, tema: 'x', archivos: ['a.js', 'b.js', 'c.js', 'd.js'] })));
} catch (e) { fallos.push('error ' + String(e && e.stack || e).slice(0, 300)); }
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ }
// K7 (14-12, cbfedf0 quitó la llamada): subir.js vuelve a negar subir lo que no es de MI paquete ni común (B7 por paquete)
{ const sub = fs.readFileSync(path.join(__dirname, 'subir.js'), 'utf8');
  ok('K7_subir_pide_paquete', /require\('\.\/candado'\)\.motivoNo\(ROOT, null, tocados\)/.test(sub) && /require\('\.\/candado'\)\.refrescar\(ROOT\)/.test(sub)); }
r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
console.log('CANDADOPAQ ' + JSON.stringify(r));
process.exit(fallos.length ? 1 : 0);
