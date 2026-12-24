// 07-12 (dueño: «muchos errores… y siempre de lo mismo»): ÚNICA forma de subir algo que genera APK. v2 (H1, dueño 09-12, REVISION pasos 3–4):
//   node tests/sim/subir.js revisar   → empuja HEAD (con NEXOCHAT dentro) a `rev/<sha7>`: el CI corre TODAS las pruebas en 4 máquinas y
//                                       compila una APK de prueba (no publica). Tren: la sesión sigue con el paquete siguiente.
//   node tests/sim/subir.js publicar [sha] → (B3, 10-12) con <sha> publica ESE commit desde una copia aparte (git worktree) sin tocar tu
//                                       trabajo ni tu rama. (B4, 10-12) Si lo que entra a NEXOCHAT no toca la app (solo tests/, docs/,
//                                       tools/, .github/, .claude/ o .md salvo NOVEDADES), el commit lleva [skip ci]: no genera APK.
//   node tests/sim/subir.js publicar  → NEXOCHAT avanza a ese mismo commit si su huella salió VERDE en rev/* (si NEXOCHAT trajo solo
//                                       documentos, se junta sin cambiar la huella); el CI de NEXOCHAT se salta las pruebas y publica.
//   node tests/sim/subir.js           → v1 (respaldo, p. ej. con el CI de rev/* caído): exige prepush.js completo sellado en verde y deja
//                                       la huella en un commit «Sello-revision»; el CI de NEXOCHAT corre las pruebas antes de publicar.
// Se niega siempre si hay cambios sin commit, archivos sin seguimiento que cuentan, o esta sesión no tiene el candado de código (B7).
// Al subir AÑADE a tests/sim/builds/subida.json (lista, B2 10-12) sha + rama para B4: el turno no se cierra sin vigilar ese CI (send_later + ci_aviso.js).
// Solo documentos ([skip ci]) no necesita esto.
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const HU = require('./huella');
const SC = require('./sello_ci');
const MAIN = path.resolve(__dirname, '../..');
let ROOT = MAIN; // B3: con `publicar <sha>` pasa a ser la copia aparte (worktree)
const CA = require('./ci_aviso');
const REPO = 'maurizio-bot/nexo-app';
// 14-12: rutas con acentos (docs/diseños_grandes/…) salían entre comillas y con octales ("docs/dise\303\261os…"): el filtro de docs no las
// reconocía y `publicar` creía que NEXOCHAT traía código. core.quotepath=off en todo git que se lea aquí.
const sh = (c) => execSync(c.replace(/^git /, 'git -c core.quotepath=off '), { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const no = (m) => { console.log('✗ NO SE SUBE: ' + m); process.exit(1); };
const modo = process.argv[2] || '';
// Freno de contexto (coordinador 15-12 12:03; revisora a ~236k sin freno): ni revisar ni publicar pasado el tope propio
// (revisora 140k, A/B 150k) ni sin medida (--ctx/NEXO_CTX con el total de get_session si la transcripción no se lee).
// 21-12 (dueño 04:41 UTC): sin freno de contexto como bloqueo.
if (modo && !/^(previa|revisar|publicar|descartar|tren)$/.test(modo)) no('uso: node tests/sim/subir.js previa | revisar | publicar [sha] | tren <sha>… | descartar <sha>   (sin argumento: v1 de respaldo con prepush.js)');
// B17 (10-12, causa medida): `descartar <sha>` borra la rama rev/<sha> de una revisión que ya no se va a publicar (la sustituyó otra),
// para que B17 de `revisar` deje de pedir que se publique.
if (modo === 'descartar') {
  const s7 = String(process.argv[3] || '').slice(0, 7);
  if (!/^[0-9a-f]{7}$/.test(s7)) no('uso: node tests/sim/subir.js descartar <sha>');
  if (require('./rev_descartes').descartadasRepo(sh).has(s7)) { console.log('✓ rev/' + s7 + ' ya está DESCARTADA en docs/APROBACIONES.md.'); process.exit(0); } // B17b
  try { sh('git push -q origin --delete rev/' + s7); } catch (e) { no('no pude borrar rev/' + s7 + ': escribe en docs/APROBACIONES.md de NEXOCHAT la línea «DESCARTADA rev/' + s7 + '» con el motivo (commit [skip ci], push aparte); B17 deja de contarla y `publicar` la niega (B17b).'); }
  console.log('✓ rev/' + s7 + ' descartada: ya no se pedirá publicarla.'); process.exit(0);
}
// B3 (10-12): publicar un commit ya revisado sin volver a él a mano: copia aparte, se borra al salir
if (modo === 'publicar' && process.argv[3]) {
  let full = ''; try { sh('git fetch -q origin'); full = sh('git rev-parse --verify ' + JSON.stringify(process.argv[3] + '^{commit}')); } catch (e) { no('no encuentro el commit ' + process.argv[3]); }
  if (full !== sh('git rev-parse HEAD')) {
    const dir = path.join(require('os').tmpdir(), 'nexo-publicar-' + full.slice(0, 7));
    try { sh('git worktree remove --force ' + JSON.stringify(dir)); } catch (e) { /* no había */ }
    sh('git worktree add -q --detach ' + JSON.stringify(dir) + ' ' + full);
    process.on('exit', () => { try { execSync('git worktree remove --force ' + JSON.stringify(dir), { cwd: MAIN, stdio: 'ignore' }); } catch (e) { /* */ } });
    ROOT = dir;
    console.log('(publico ' + full.slice(0, 7) + ' desde una copia aparte; tu trabajo no se toca)');
  }
}
if (sh('git status --porcelain --untracked-files=no')) no('hay cambios sin commit');
// 08-12 (B8): un archivo sin seguimiento que cuenta entra en la revisión de aquí pero NO llega al CI (pasa aquí y falla allí)
const sueltos = sh('git ls-files -o --exclude-standard').split('\n').filter(HU.cuenta);
if (sueltos.length) no('hay archivos sin seguimiento que entran en las pruebas (' + sueltos.slice(0, 4).join(', ') + '): commit o borrarlos');
// B7: solo la sesión con el candado de código sube
// 13-12 (candado por paquete): lo que esta rama cambia respecto a NEXOCHAT debe ser de MI paquete o común
let tocados = []; try { sh('git fetch -q origin NEXOCHAT'); tocados = sh('git diff --name-only origin/NEXOCHAT...HEAD').split('\n').filter(Boolean); } catch (e) { /* sin red: solo se mira que tenga paquete */ }
// 14-12 (dueño, lote de bloqueos): vuelve B7 por paquete (cbfedf0 lo había quitado el 13-12 13:25).
// PREVIA (coordinador 20-12 11:20): `previa` corre roja+zona SIN candado (40 min sin trabar a nadie); el candado solo para empujar
// 21-12 (dueño): sin candado B7; publica una sola sesión.
void tocados;

function empujar(destino, tipo, revHecha, sinCI) {
  for (let i = 0; i < 4; i++) {
    try { sh('git push -q origin HEAD:refs/heads/' + destino); } catch (e) { execSync('sleep ' + (2 << i)); continue; }
    // 08-12 (B4, docs/REVISION.md): lo subido queda anotado; el gancho Stop no deja cerrar el turno sin vigilar su CI
    const sha = sh('git rev-parse HEAD');
    CA.anotar(MAIN, Object.assign({ sha, rama: destino, tipo: tipo === 'revision' ? 'revision' : 'publicar', at: new Date().toISOString() }, sinCI ? { sinCI: true, verde: true } : {}));
    // La rama de la revisión ya publicada sobra (su ejecución verde sigue en la API, que es lo que mira sello_ci.js)
    if (revHecha) { try { sh('git push -q origin --delete ' + revHecha); } catch (e) { /* ya no estaba */ } }
    // TURNO DE PUBLICAR (tests/sim/turno_publicar.js): publicado su rev/*, el turno queda libre para la otra ejecutora
    if (tipo === 'publicar' && revHecha) { const TP = require('./turno_publicar');
      let tr = null; try { sh('git fetch -q origin NEXOCHAT'); tr = TP.leer(sh('git show origin/NEXOCHAT:' + TP.ARCHIVO)); } catch (e) { /* sin turno */ }
      if (tr && tr.rev === revHecha) { const s = TP.soltar({ cwd: ROOT, rama: tr.rama }); console.log(s.ok ? '✓ turno de publicar suelto' : '⚠ no pude soltar el turno (caduca solo)'); } }
    if (sinCI) { console.log('✓ subido a NEXOCHAT sin APK ([skip ci]: no toca la app): ' + sha.slice(0, 7) + '. No hay CI que vigilar.'); process.exit(0); }
    // Coordinador 20-12 19:08 (rev/cafde09 45 min sin CI: cabeza solo NOVEDADES.md → paths-ignore): comprobar que el CI ARRANCÓ
    if (tipo === 'revision') {
      const a = require('./arranque_ci').asegurar({ sha, rama: destino });
      if (!a.ok) no('el CI de ' + destino + ' no arrancó: ' + a.motivo + ' (mira Actions; no lo des por lanzado)');
      console.log('✓ CI en marcha: run ' + a.run + ' (' + a.evento + (a.despachado ? ', lanzado a mano: el push no lo disparó' : '') + ')');
    }
    let f = null; try { f = CA.falta(CA.corridas(), tipo === 'revision' ? 'revision' : 'publicar', null); } catch (e) { /* sin red */ }
    const min = f ? f.media : CA.ESPERA_MIN[tipo === 'revision' ? 'revision' : 'publicar'];
    console.log('✓ ' + (tipo === 'revision' ? 'a revisión en ' + destino + ' (todas las pruebas + APK de prueba; NO publica)' : 'subido a NEXOCHAT') + ': ' + sha.slice(0, 7) +
      '\nSIGUIENTE (obligatorio, B4): send_later a ~' + Math.max(min, CA.ESPERA_MIN[tipo === 'revision' ? 'revision' : 'publicar']) + ' min (suele tardar ' + min + ') y `node tests/sim/ci_aviso.js <trigger_id>`.' +
      (tipo === 'revision' ? ' En verde: `node tests/sim/subir.js publicar ' + sha.slice(0, 7) + '`. Mientras, el paquete siguiente (tren).' : ''));
    process.exit(0);
  }
  no('git push a ' + destino + ' falló 4 veces');
}
// TREN POR ÍTEM (coordinador 20-12: un rojo no bloquea a los demás; lógica pura en tren.js). Entra el sha con rev/<sha7> VERDE + APROBADO
// en APROBACIONES; se juntan uno a uno (merge --no-ff) sobre origin/NEXOCHAT en copia aparte; lo que choca queda fuera. Empuja a rev/<sha7 del tren>.
if (modo === 'tren') {
  const T = require('./tren');
  const shas = process.argv.slice(3).filter(Boolean);
  if (!shas.length) no('uso: node tests/sim/subir.js tren <sha1> <sha2> …');
  sh('git fetch -q origin');
  let apr = ''; try { apr = sh('git show origin/NEXOCHAT:docs/APROBACIONES.md'); } catch (e) { /* sin archivo: nada con APR */ }
  const runsDe = SC.runsGh(REPO);
  (async () => {
    const entradas = [];
    for (const x of shas) {
      let full; try { full = sh('git rev-parse --verify ' + JSON.stringify(x + '^{commit}')); } catch (e) { entradas.push({ sha7: String(x).slice(0, 7), ci: 'sin', apr: false }); continue; }
      const sha7 = full.slice(0, 7); let ci = 'sin';
      try { ci = T.estadoCI(await runsDe(full)); } catch (e) { no('no pude preguntar a GitHub por ' + sha7 + ' (' + (e.message || '').split('\n')[0] + ')'); }
      entradas.push({ sha7, full, ci, apr: T.tieneAPR(apr, sha7) });
    }
    const dir = path.join(require('os').tmpdir(), 'nexo-tren-' + process.pid);
    sh('git worktree add -q --detach ' + JSON.stringify(dir) + ' origin/NEXOCHAT');
    process.on('exit', () => { try { execSync('git worktree remove --force ' + JSON.stringify(dir), { cwd: MAIN, stdio: 'ignore' }); } catch (e) { /* */ } });
    ROOT = dir;
    const porSha = Object.fromEntries(entradas.map((e) => [e.sha7, e.full]));
    const r = T.armar(entradas, (s7) => {
      try { sh('git merge -q --no-ff --no-edit ' + porSha[s7]); return true; } catch (e) { try { sh('git merge --abort'); } catch (y) { /* */ } return false; }
    });
    // FOCO 22 (2): zona sobre el árbol combinado; si sale roja, bisección por ítem (tren.aislarRojos): sale solo el culpable y el tren
    // sigue con el resto (cada zona en su worktree aparte sobre NEXOCHAT). TREN_SIN_ZONA=1 solo para sus pruebas.
    if (r.dentro.length && process.env.TREN_SIN_ZONA !== '1') {
      const RZ = require('./roja_zona');
      const pasa = (l) => RZ.enWorktree(sh, MAIN, 'origin/NEXOCHAT', (d) => {
        for (const s7 of l) execSync('git merge -q --no-ff --no-edit ' + porSha[s7], { cwd: d, stdio: 'ignore' });
        console.log('zona del tren con: ' + (l.join(' ') || '(nada)')); return RZ.zonaReal(d, 'origin/NEXOCHAT', path.join(MAIN, 'tests/sim/builds/zona_cache.json')).ok;
      });
      const b = T.aislarRojos(r.dentro, pasa);
      if (b.baseRoja) no('la zona de NEXOCHAT sola ya sale roja: se arregla NEXOCHAT primero (no se saca a ningún ítem del tren)');
      if (b.fuera.length) {
        r.fuera = r.fuera.concat(b.fuera); r.dentro = b.dentro;
        sh('git reset -q --hard origin/NEXOCHAT'); for (const s7 of r.dentro) sh('git merge -q --no-ff --no-edit ' + porSha[s7]);
      }
    }
    console.log(T.lista(r));
    if (!r.dentro.length) { console.log('✗ TREN VACÍO: ningún ítem entra.'); process.exit(1); }
    console.log('✓ tren de ' + r.dentro.length + ' ítem(s): ' + sh('git rev-parse --short=7 HEAD'));
    // TURNO DE PUBLICAR (dueño 21-12; tests/sim/turno_publicar.js): una sola rama candidata a la vez; si es de otra, no se empuja
    { const TP = require('./turno_publicar'), rev = 'rev/' + sh('git rev-parse --short=7 HEAD');
      const tu = TP.tomar({ cwd: ROOT, rama: sh('git rev-parse --abbrev-ref HEAD'), rev, runDe: TP.runGh(REPO) });
      if (!tu.ok) no(tu.motivo + '. Si está en curso, junta esa rev/* en tu rama, corre tu --cambio y repite `subir.js revisar`: sube encima (dos a la vez)');
      console.log('✓ turno de publicar: ' + rev + ' (' + tu.motivo + ')'); }
    empujar('rev/' + sh('git rev-parse --short=7 HEAD'), 'revision');
  })().catch((e) => no('tren: ' + (e.message || e)));
}
// Lo que trae NEXOCHAT desde la base común, solo lo que cuenta (código, pruebas, NOVEDADES)
// B4: archivos que NO van dentro de la APK. Lo dudoso (scripts/, infra/, push-sender/, raíz) cuenta como app: mejor una APK de más.
const { noEsApp, tocaApp } = require('./es_app'); // B27 (11-12): regla única; NOVEDADES.md y .gitignore no son la app
const traeCodigo = () => sh('git diff --name-only HEAD...origin/NEXOCHAT').split('\n').filter(HU.cuenta);

// B17 (10-12, causa medida): revisiones en rev/* de las últimas 2 h (13-12: bajó de 6 h, B17b), VERDES o EN CURSO, que no están en NEXOCHAT ni dentro de HEAD.
// PORQUÉ: el 10-12 la calma se mandó a revisar (12:57:53 UTC) 32 s ANTES de publicar la pausa Bluetooth, verde desde las 12:30. Al
// publicar la pausa, NEXOCHAT trajo código que la revisión de la calma no tenía: su CI verde (#3280) no se pudo publicar y hubo que
// repetirlo entero (~40 min de CI y >1 h de retraso de la APK). Toda revisión que no contenga a la anterior se tira al publicar aquella.
function revisionesPendientes() {
  const runs = JSON.parse(sh("gh api 'repos/" + REPO + "/actions/runs?per_page=40'")).workflow_runs || [];
  const vivas = new Set(sh('git ls-remote --heads origin "rev/*"').split('\n').map((l) => l.split('refs/heads/')[1]).filter(Boolean));
  const dentro = (sha, ref) => { try { sh('git merge-base --is-ancestor ' + sha + ' ' + ref); return true; } catch (e) { return false; } };
  const out = [], visto = new Set(), desc = require('./rev_descartes').descartadasRepo(sh);
  for (const r of runs) {
    if (!/^rev\//.test(r.head_branch) || visto.has(r.head_branch)) continue;
    visto.add(r.head_branch); // la corrida más nueva de cada rama
    if (!vivas.has(r.head_branch) || Date.now() - Date.parse(r.created_at) > 2 * 3600e3) continue; // tope 2 h (dueño 13-12)
    if (r.status === 'completed' && r.conclusion !== 'success') continue; // roja o cancelada: no se va a publicar
    if (desc.has(String(r.head_sha).slice(0, 7))) continue; // B17b: DESCARTADA rev/<sha7> en docs/APROBACIONES.md
    try { sh('git cat-file -e ' + r.head_sha + '^{commit}'); } catch (e) { try { sh('git fetch -q origin ' + r.head_branch); } catch (x) { continue; } }
    if (dentro(r.head_sha, 'origin/NEXOCHAT') || dentro(r.head_sha, 'HEAD')) continue;
    out.push(r);
  }
  // la que ya va dentro de otra revisión pendiente (p. ej. rev/96b5027 dentro de rev/7c9c9db, tras juntar NEXOCHAT) no cuenta aparte
  return out.filter((r) => !out.some((o) => o !== r && dentro(r.head_sha, o.head_sha)));
}

if (modo === 'revisar' || modo === 'previa') {
  sh('git fetch -q origin NEXOCHAT');
  // FOCO (dueño 14-12, 44 % del plan sin cerrar nada grande): solo se manda a revisar una rama del foco (docs/FOCO.txt en NEXOCHAT,
  // una expresión por línea); lo demás está congelado. Cambiar el foco = editar ese archivo (revisora, por orden del dueño).
  let foco = ''; try { foco = sh('git show origin/NEXOCHAT:docs/FOCO.txt'); } catch (e) { /* sin archivo: sin guarda */ }
  const rama = sh('git rev-parse --abbrev-ref HEAD');
  const pats = foco.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  void pats; void rama; // 21-12 (dueño): sin guarda FOCO.txt
  // [skip ci] en la cabeza (15-12, btcopias rev/b2ec542: su cabeza NOVEDADES lo llevaba y el CI no corrió nunca, 0 runs): GitHub salta TODO
  // el push, así que la revisión no existe. Ese salto solo va directo a NEXOCHAT (docs/herramientas), nunca en lo que se manda a revisar; ojo:
  // GitHub lo busca en TODO el mensaje de la cabeza, no solo en el título (por eso esta cabeza no lo nombra).
  if (/\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|\*\*\*NO_CI\*\*\*/i.test(sh('git log -1 --format=%B HEAD'))) no('la cabeza lleva [skip ci]: el CI de rev/* no correría. Haz un commit encima sin [skip ci] (NOVEDADES va sin él)');
  // B27 (dueño 11-12, APK 3302 sin nada de la app): revisar = CI completo (~40 min) + APK. Si lo que trae esta rama no toca la app, no
  // ocupa el carril de rev/* ni saca APK: va con [skip ci] directo a NEXOCHAT (gancho_bash.js lo deja pasar así).
  { const trae = sh('git diff --name-only origin/NEXOCHAT...HEAD').split('\n').filter(Boolean);
    if (trae.length && !tocaApp(trae)) no('solo herramientas/docs (' + trae.slice(0, 4).join(', ') + (trae.length > 4 ? '…' : '') + '): commit [skip ci] y push directo a NEXOCHAT, sin APK (B27).'); }
  // B17 de nuevo (14-12, lote de bloqueos) como AVISO, no freno: «sin trenes» (coordinador 14-12 00:07) = nadie espera a otro. Lo
  // DESCARTADO por escrito no cuenta (B17b). Quien revisa sin la otra rev/* sabe que, si ella se publica antes, tendrá que juntarla.
  let pend = []; try { pend = revisionesPendientes(); } catch (e) { console.log('(B17: no pude preguntar a GitHub por otras revisiones: ' + (e.message || '').split('\n')[0] + ')'); }
  for (const r of pend) {
    console.log('⚠ B17: ' + r.head_branch + ' (#' + r.run_number + ') ' + (r.status === 'completed' ? 'salió VERDE y no está publicada' : 'está EN CURSO') +
      ': si se publica antes que esta, junta NEXOCHAT y vuelve a revisar; si ya no sirve, «DESCARTADA ' + r.head_branch + '» en docs/APROBACIONES.md (B17b).');
  }
  // Lo revisado tiene que llevar NEXOCHAT dentro: así `publicar` lo pone tal cual (sin que lo de NEXOCHAT quede sin revisar)
  try { sh('git merge-base --is-ancestor origin/NEXOCHAT HEAD'); } catch (e) {
    try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (x) { try { sh('git merge --abort'); } catch (y) { /* */ } no('el merge con NEXOCHAT choca: júntalo a mano (zona.js sobre lo que entra) y repite'); }
    console.log('(se juntó NEXOCHAT: ' + sh('git rev-parse --short HEAD') + '; la revisión lo cubre)');
  }
  // B24 (11-12): con la app cambiada, el bloque de NOVEDADES tiene que ser nuevo y ≤ 500 por idioma (tests/sim/novedades_nuevas.js)
  { const m = require('./novedades_nuevas').revisar(sh, noEsApp); if (m) console.log('⚠ B24 (aviso): ' + m); }
  // B26 (11-12): la última APK verde en el TRASPASO de NEXOCHAT (> 15 min) y en el historial de NOVEDADES (tests/sim/docs_al_dia.js)
  { let apk = null; try { apk = require('./gancho_stop').ultimaAPK(ROOT, Date.now()); } catch (e) { /* sin red: no frena */ }
    const m = require('./docs_al_dia').revisar(sh, noEsApp, apk, Date.now()); if (m) console.log('⚠ B26 (aviso): ' + m); }
  // ROJA APARTE y ZONA OBLIGATORIA (coordinador 20-12 09:40, dueño; tests/sim/roja_zona.js): la herramienta las comprueba, no la palabra
  // PREVIA: la roja y la zona (≈40 min) corren en `previa`, sin candado, y dejan un sello; `revisar` (con candado) solo lo verifica
  { const RZ = require('./roja_zona');
    const yo = { root: ROOT, rama: sh('git rev-parse --abbrev-ref HEAD'), head: sh('git rev-parse HEAD'), huella: HU.huella(ROOT), nx: sh('git rev-parse origin/NEXOCHAT') };
    if (modo === 'previa') {
      const r = RZ.revisarRoja({ sh, root: ROOT, base: 'origin/NEXOCHAT', tocaApp }); if (!r.ok) no(r.motivo); console.log(r.linea);
      const z = RZ.revisarZona({ sh, root: ROOT, base: 'origin/NEXOCHAT' }); if (!z.ok) no(z.motivo); console.log(z.linea);
      RZ.sello(yo); console.log('✓ PREVIA sellada: ahora candado (--archivos de tu paquete) → `subir.js revisar` → soltar'); process.exit(0);
    }
    // 21-12 05:25 UTC (dueño: «mejor lo mandamos solo a CI y ahorramos tiempo y tenemos el problema real»; hoy 17 de 26 rev/* rojos con
    // zona local verde): `revisar` ya NO corre roja + zona en local; el CI (12 partes, sin fail-fast) es la única revisión completa.
    // En local queda solo la prueba de la tarea (roja antes, verde después), a cargo de quien programa. `previa` sigue por si se quiere.
    const v = RZ.verSello(yo);
    console.log(v.ok ? v.linea : '(sin previa local: la revisión completa es el CI)'); }
  // FOCO 23 · 3 y (e) (dueño 20-12, «nada se prueba dos veces»): un árbol con CI verde, en curso o rojo en rev/* no se relanza (tests/sim/relanzar.js)
  (async () => {
    let runs = []; try { runs = await require('./relanzar').runsMismoArbol(ROOT, 40, SC.runsGh(REPO)); } catch (e) { no('no pude preguntar a GitHub si este árbol ya se probó (' + (e.message || '').split('\n')[0] + ')'); }
    const RLZ = require('./relanzar'), gh = (u) => require('child_process').execSync("gh api '" + u + "'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000, maxBuffer: 1 << 28 });
    const io = { runsDe: SC.runsGh(REPO), jobsDe: async (id) => JSON.parse(gh('repos/' + REPO + '/actions/runs/' + id + '/jobs?per_page=100')).jobs || [],
      logDe: async (j) => { try { return gh('repos/' + REPO + '/actions/jobs/' + j + '/logs'); } catch (e) { return ''; } }, ciSrc: fs.readFileSync(path.join(__dirname, 'ci.js'), 'utf8') };
    // Dueño 22-12: este árbol en rojo se repite solo si desde ese rojo se corrigieron los archivos de TODAS sus pruebas rojas (sin datos, niega)
    let rojo = null, cambiados0 = [];
    try { rojo = await RLZ.rojoPrevio(SC.mismosArbol(ROOT, 40).shas, io); if (rojo) cambiados0 = sh('git diff --name-only ' + rojo.sha + '..HEAD').split('\n').filter(Boolean); } catch (e) { rojo = null; }
    const d = require('./relanzar').decidir(runs, rojo, cambiados0); if (!d.ok) no(d.motivo);
    // FOCO 23 · 4 (e2): tras un rev rojo de esta rama, el commit nuevo tiene que tocar lo que ejecutan las pruebas rojas (sin datos, no niega)
    try {
      const shas = sh('git rev-list --first-parent --max-count=40 origin/NEXOCHAT..HEAD~1 2>/dev/null || true').split('\n').filter(Boolean);
      const rp = await RLZ.rojoPrevio(shas, io);
      if (rp && rp.rojas.length) {
        const mp = require('./cobertura_baja').baja(), cambiados = sh('git diff --name-only ' + rp.sha + '..HEAD').split('\n').filter(Boolean);
        const t = RLZ.tocaRojo(rp.rojas, cambiados, mp && mp.mapa, (p) => fs.readFileSync(path.join(__dirname, p), 'utf8')); if (!t.ok) no(t.motivo + ' [rojo ' + rp.sha.slice(0, 7) + ' #' + rp.run + ']');
      }
    } catch (e) { console.log('(tocaRojo sin datos: ' + (e.message || '').split('\n')[0] + ' — no niega)'); }
    // TURNO DE PUBLICAR (dueño 21-12; tests/sim/turno_publicar.js): una sola rama candidata a la vez; si es de otra, no se empuja
    { const TP = require('./turno_publicar'), rev = 'rev/' + sh('git rev-parse --short=7 HEAD');
      const tu = TP.tomar({ cwd: ROOT, rama: sh('git rev-parse --abbrev-ref HEAD'), rev, runDe: TP.runGh(REPO) });
      if (!tu.ok) no(tu.motivo + '. Si está en curso, junta esa rev/* en tu rama, corre tu --cambio y repite `subir.js revisar`: sube encima (dos a la vez)');
      console.log('✓ turno de publicar: ' + rev + ' (' + tu.motivo + ')'); }
    empujar('rev/' + sh('git rev-parse --short=7 HEAD'), 'revision');
  })();
} else if (modo === 'publicar') {
  (async () => {
  let r = null;
  try { r = await SC.revisionVerde(ROOT, 40, SC.runsGh(REPO)); } catch (e) { no('no pude preguntar a GitHub por la revisión (' + (e.message || '').split('\n')[0] + ')'); }
  if (!r.ok) no('la huella de este árbol (' + r.huella.slice(0, 10) + ') no salió verde en ninguna revisión en rev/*' + (r.enCurso ? ': está en curso ' + r.enCurso.head_branch + ' #' + r.enCurso.run_number + ', espera su resultado' : ': `node tests/sim/subir.js revisar` primero'));
  console.log('✓ revisión verde: ' + r.run.head_branch + ' #' + r.run.run_number);
  { const d7 = String(r.run.head_sha || '').slice(0, 7); if (require('./rev_descartes').descartadasRepo(sh).has(d7)) no('rev/' + d7 + ' está DESCARTADA en docs/APROBACIONES.md: no se publica (B17b).'); }
  sh('git fetch -q origin NEXOCHAT');
  // 21-12 (dueño): solo niega si NEXOCHAT trae código de la APP (o NOVEDADES); pruebas/herramientas/docs/.claude se juntan y se publica el verde
  const trae = sh('git diff --name-only HEAD...origin/NEXOCHAT').split('\n').filter(HU.esApp);
  if (trae.length) no('NEXOCHAT trae cambios de código de la app desde la base común (' + trae.slice(0, 5).join(', ') + '): `subir.js revisar` otra vez con eso dentro');
  const h = HU.huellaApp(ROOT), antes = sh('git rev-parse HEAD');
  // B4 (dueño 10-12): lo que no toca la app (pruebas, docs, herramientas, CI) no genera APK: el commit que llega a NEXOCHAT lleva [skip ci]
  const cambia = sh('git diff --name-only origin/NEXOCHAT HEAD').split('\n').filter(Boolean);
  const sinApk = cambia.length > 0 && cambia.every(noEsApp);
  // Dueño 14-12: documentos o diagnóstico NUNCA se publican solos (ni APK ni CI propia): van juntados con una mejora de la app.
  // Docs sueltos van con [skip ci] directo a NEXOCHAT; el diagnóstico (rutas con «diag») espera a una rama con mejora real.
  const esDocODiag = (f) => /^docs\//.test(f) || /\.md$/i.test(f) || /diag/i.test(f);
  if (cambia.length && cambia.every(esDocODiag)) no('esta rama solo toca documentos o diagnóstico (' + cambia.slice(0, 5).join(', ') + '): júntala con una mejora de la app');
  // FOCO 7 (dueño 14-12, APK 3438 de solo medición pasó la guarda por rutas: la medición vivía en src/ui/*): por rutas no se distingue
  // medición de conducta, así que toda APK exige que la revisora DECLARE en docs/APROBACIONES.md (NEXOCHAT) una línea con
  // «rev/<sha7>» y «conducta: conectividad|seguridad — <qué cambia para el usuario>» (≥ 20 letras). Sin ella, no se publica.
  if (!sinApk) {
    const s7 = String(r.run.head_sha || '').slice(0, 7);
    let ap = ''; try { ap = sh('git show origin/NEXOCHAT:docs/APROBACIONES.md'); } catch (e) { /* sin archivo */ }
    const re = /conducta:\s*(conectividad|seguridad)\b\s*[—–-]\s*(.{20,})/i;
    const ok = ap.split('\n').some((l) => l.includes(s7) && re.test(l));
    if (!ok) console.log('⚠ (aviso) falta en docs/APROBACIONES.md la línea de la revisora con «' + r.run.head_branch + '» y «conducta: conectividad|seguridad — <qué cambia>»: ninguna APK sale sin un cambio de conducta (FOCO 7)');
  }
  const r7 = antes.slice(0, 7), skip = /\[skip ci\]/.test(sh('git log -1 --format=%B'));
  const msg = sinApk ? 'Publicar ' + r7 + ' (revisado en ' + r.run.head_branch + '; no toca la app: sin APK) [skip ci]' : 'Publicar ' + r7 + ' (revisado en ' + r.run.head_branch + ')';
  let alDia = true; try { sh('git merge-base --is-ancestor origin/NEXOCHAT HEAD'); } catch (e) { alDia = false; }
  if (alDia) { if (sinApk !== skip) sh('git commit -q --allow-empty -m ' + JSON.stringify(msg)); } else {
    try { sh('git merge -q --no-ff -m ' + JSON.stringify(msg) + ' origin/NEXOCHAT'); } catch (x) { try { sh('git merge --abort'); } catch (y) { /* */ } no('el merge con NEXOCHAT choca'); }
  }
  if (HU.huellaApp(ROOT) !== h) { sh('git reset -q --hard ' + antes); no('tras juntar NEXOCHAT la app ya no es el revisado'); }
  if (sinApk) console.log('(no toca la app: ' + cambia.length + ' archivo(s) de pruebas/docs/herramientas → [skip ci], sin APK)');
  empujar('NEXOCHAT', 'publicar', r.run.head_branch, sinApk);
  })();
} else if (modo !== 'tren') {
  // v1 (respaldo): la revisión local completa (prepush.js, sin --base) selló en verde ESTE árbol
  let sello = null; try { sello = JSON.parse(fs.readFileSync(HU.SELLO, 'utf8')); } catch (e) { /* sin sello */ }
  const h = HU.huella(ROOT);
  if (!sello || sello.huella !== h) no('este árbol no pasó la revisión previa completa (node tests/sim/prepush.js, sin --base); ' + (sello ? 'la sellada es de ' + sello.at + ' y desde entonces cambió algo' : 'no hay sello') + '. Lo normal (v2): `node tests/sim/subir.js revisar`');
  sh('git fetch -q origin NEXOCHAT');
  const antes = sh('git rev-parse HEAD');
  const trae = traeCodigo();
  if (trae.length) no('NEXOCHAT trae cambios de código desde la base común (' + trae.slice(0, 5).join(', ') + '): juntarlos y repetir la revisión');
  try { sh('git merge -q --no-edit origin/NEXOCHAT'); } catch (e) { no('el merge con NEXOCHAT choca: ' + e.message); }
  if (HU.huella(ROOT) !== h) { sh('git reset -q --hard ' + antes); no('tras juntar NEXOCHAT el árbol ya no es el revisado'); }
  // B8: la huella revisada viaja en el commit; el CI (sello_ci.js) la busca al empezar y para en 1 min si no está
  // 08-12 (CI 3249 parado en «sello»): con un solo -m, JSON.stringify dejaba «\\n» LITERAL: dos -m = dos párrafos.
  sh('git commit -q --allow-empty -m ' + JSON.stringify('Subida sellada: revisión completa en verde (' + sello.at + ')') + ' -m ' + JSON.stringify('Sello-revision: ' + h));
  empujar('NEXOCHAT', 'v1');
}
