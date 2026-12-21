// ROJA APARTE y ZONA OBLIGATORIA de `subir.js revisar` (coordinador 20-12 09:40, aprobado por el dueño; prueba: rojazona.test.js).
// PORQUÉ: el 20-12 rojas y zonas se aceptaron de palabra: CI #91/#95/#96 rojos por lanzarse sin zona sobre el árbol combinado, y una
// roja (fenixs1put.js) vino en el mismo commit que su arreglo. Ahora lo comprueba la herramienta, no la palabra:
//  (1) el último commit de la rama que toca la app (el arreglo) va precedido de un commit que SOLO toca tests/ (la prueba), y esa zona
//      FALLA sobre él → «ROJA OK <sha7> <prueba>»;
//  (2) la zona de TODO lo de la rama, sobre el árbol ya combinado con NEXOCHAT, sale verde → «ZONA OK <sha7>».
// Cómo corre la zona sin tocar la carpeta de trabajo: worktree aparte en el commit X, `git reset --soft <base>` (lo de X queda «sin
// commit») y zona.js de ese árbol, que prueba justo la zona de lo sin commit (funciona con cualquier versión de zona.js).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const soloPrueba = (files) => files.length > 0 && files.every((f) => /^tests\//.test(f));

// commits: [{ sha, files }] del más viejo al más nuevo (sin merges)
function elegirRoja(todos, tocaApp) {
  // par (X, revert de X) dentro de la rama: se anulan y no cuentan (tren s20-tren2: el strip quitado con revert)
  const anulados = new Set();
  for (const c of todos) if (c.revierte && todos.some((o) => o.sha === c.revierte || (o.sha.startsWith(c.revierte) && c.revierte.length >= 7))) {
    anulados.add(c.sha); for (const o of todos) if (o.sha === c.revierte || o.sha.startsWith(c.revierte)) anulados.add(o.sha);
  }
  const commits = todos.filter((c) => !anulados.has(c.sha));
  const app = commits.map((c, i) => (tocaApp(c.files) ? i : -1)).filter((i) => i >= 0);
  if (!app.length) return { ok: false, motivo: 'ROJA: la rama no trae ningún commit de la app (nada que arreglar)' };
  const f = app[app.length - 1];
  const desde = app.length > 1 ? app[app.length - 2] + 1 : 0;
  for (let i = f - 1; i >= desde; i--) if (soloPrueba(commits[i].files)) return { ok: true, prueba: commits[i], arreglo: commits[f].sha };
  return { ok: false, motivo: 'ROJA: el arreglo ' + commits[f].sha.slice(0, 7) + ' no va precedido de un commit que SOLO agregue la prueba (tests/): ' +
    'haz commit de la prueba sola (que falle), luego el arreglo encima' };
}

// salida de zona.js → { ok, valida }: «valida» = la zona corrió sus pruebas (una roja solo por estáticas u «otra zona» no prueba nada)
function leerZona(status, txt) {
  const ok = status === 0 && /ZONA EN VERDE/.test(txt);
  const valida = ok || (/ZONA EN ROJO/.test(txt) && !/✗ estática/.test(txt));
  return { ok, valida };
}

function zonaReal(dir, base, cache) {
  spawnSync('git', ['reset', '-q', '--soft', base], { cwd: dir });
  const env = cache ? Object.assign({}, process.env, { ZONA_CACHE: cache }) : process.env; // FOCO 23·2: caché de veredictos compartida
  const r = spawnSync(process.execPath, [path.join(dir, 'tests/sim/zona.js')], { cwd: dir, env, encoding: 'utf8', timeout: 40 * 60e3, maxBuffer: 64e6 });
  const txt = (r.stdout || '') + (r.stderr || '');
  console.log(txt.split('\n').filter((l) => /^[✓✗⚠]|falla|FAIL/.test(l)).slice(-12).join('\n'));
  return leerZona(r.status, txt);
}

function enWorktree(sh, root, commit, fn) {
  require('./zona_deps').asegura(root); // «sin deps»: se instala en la principal y el worktree lo enlaza abajo
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rojazona-wt-'));
  sh('git worktree add -q --detach ' + JSON.stringify(dir) + ' ' + commit);
  try {
    const nm = path.join(root, 'node_modules');
    if (fs.existsSync(nm) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.symlinkSync(nm, path.join(dir, 'node_modules'));
    // 20-12 (B36, previa f1e3b: «✗ estática undef.js» sin salida): .deps está en .gitignore y el worktree nuevo no lo trae; undef.js
    // lo requiere. Se enlaza igual que node_modules (nunca se commitea: el enlace absoluto en la carpeta principal se apunta a sí mismo).
    for (const d of ['tests/sim/.deps', 'tools/.deps']) {
      const src = path.join(root, d), dst = path.join(dir, d);
      try { if (fs.existsSync(path.join(src, 'node_modules')) && !fs.existsSync(dst)) fs.symlinkSync(src, dst); } catch (e) { /* sin deps: la estática lo dirá */ }
    }
    // el .gitignore del commit viejo ignora «.deps/» (solo carpetas): sin esto zona.js hace `git add -N` del enlace y git cae con
    // «Unable to hash tests/sim/.deps». info/exclude es común a todos los worktrees.
    try {
      const ex = path.resolve(root, String(sh('git rev-parse --git-common-dir')).trim(), 'info', 'exclude');
      const txt = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
      const falta = ['tests/sim/.deps', 'tools/.deps'].filter((l) => !txt.split('\n').includes(l));
      if (falta.length) { fs.mkdirSync(path.dirname(ex), { recursive: true }); fs.appendFileSync(ex, (txt && !txt.endsWith('\n') ? '\n' : '') + falta.join('\n') + '\n'); }
    } catch (e) { /* sin exclude: zona.js lo dirá */ }
    return fn(dir);
  } finally {
    try { sh('git worktree remove --force ' + JSON.stringify(dir)); } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); try { sh('git worktree prune'); } catch (x) { /* */ } }
  }
}

function commitsDe(sh, base) {
  return sh('git rev-list --reverse --no-merges ' + base + '..HEAD').split('\n').filter(Boolean)
    .map((sha) => {
      const m = /This reverts commit ([0-9a-f]{7,40})/.exec(sh('git log -1 --format=%B ' + sha));
      return { sha, files: sh('git diff-tree --no-commit-id --name-only -r ' + sha).split('\n').filter(Boolean), revierte: m ? m[1] : null };
    });
}

function revisarRoja({ sh, root, base, tocaApp, correrZona = zonaReal }) {
  const e = elegirRoja(commitsDe(sh, base), tocaApp);
  if (!e.ok) return e;
  const T = e.prueba.sha;
  const nombre = e.prueba.files.map((f) => path.basename(f)).join(',');
  const z = enWorktree(sh, root, T, (dir) => correrZona(dir, T + '^'));
  if (z.ok || z.valida === false) return { ok: false, motivo: 'ROJA: la prueba ' + nombre + ' (' + T.slice(0, 7) + ') no falla sobre su commit' +
    (z.ok ? '' : ' (la zona no llegó a correrla: estáticas u otra zona)') + ': no demuestra el fallo que arregla ' + e.arreglo.slice(0, 7) };
  return { ok: true, linea: 'ROJA OK ' + T.slice(0, 7) + ' ' + nombre };
}

function revisarZona({ sh, root, base, correrZona = zonaReal }) {
  const head = sh('git rev-parse HEAD');
  const z = enWorktree(sh, root, head, (dir) => correrZona(dir, base));
  if (!z.ok) return { ok: false, motivo: 'ZONA: zona.js en ROJO sobre el árbol combinado (rama + NEXOCHAT, ' + head.slice(0, 7) + '): arréglalo y repite' };
  return { ok: true, linea: 'ZONA OK ' + head.slice(0, 7) };
}

// PREVIA (coordinador 20-12 11:20, opción A): `subir.js previa` (sin candado) deja este sello tras ROJA OK + ZONA OK; `subir.js revisar`
// (con candado, segundos) solo lo verifica. Vale para la MISMA rama y la misma HUELLA del árbol combinado (docs de NEXOCHAT no la cambian).
const rutaSello = (root) => path.join(root, 'tests/sim/builds/previa.json');
function sello({ root, rama, head, huella, nx }) {
  fs.mkdirSync(path.dirname(rutaSello(root)), { recursive: true });
  fs.writeFileSync(rutaSello(root), JSON.stringify({ rama, head, huella, nx, at: new Date().toISOString() }) + '\n');
}
function verSello({ root, rama, head, huella, nx }) {
  let s = null; try { s = JSON.parse(fs.readFileSync(rutaSello(root), 'utf8')); } catch (e) { /* sin sello */ }
  const corto = (x) => String(x || '').slice(0, 7);
  if (!s) return { ok: false, motivo: 'sin previa: corre antes `node tests/sim/subir.js previa` (sin candado)' };
  if (s.rama !== rama) return { ok: false, motivo: 'la previa es de otra rama (' + s.rama + '): corre `subir.js previa` en esta' };
  // CAMBIOS revisora 11:35: `revisar` junta NEXOCHAT (que avanza cada pocos minutos con docs [skip ci]) antes de verificar: HEAD y nx
  // cambian casi siempre. Lo que manda es la HUELLA del árbol combinado (excluye docs/ y .md salvo NOVEDADES), como en `publicar`.
  if (s.huella !== huella) {
    if (s.head === head && s.nx === nx) return { ok: false, motivo: 'el árbol de trabajo cambió desde la previa (cambio sin commit): rehaz la previa' };
    return { ok: false, motivo: (s.nx !== nx ? 'NEXOCHAT trajo código' : 'la rama trajo código') + ': rehaz la previa (' + corto(s.head) + ' → ' + corto(head) + ', NEXOCHAT ' + corto(s.nx) + ' → ' + corto(nx) + ')' };
  }
  const solo = s.head !== head || s.nx !== nx ? ' (NEXOCHAT solo trajo docs: misma huella)' : '';
  return { ok: true, linea: 'PREVIA OK ' + corto(head) + ' sobre NEXOCHAT ' + corto(nx) + solo + ' (' + s.at + ')' };
}

module.exports = { elegirRoja, leerZona, revisarRoja, revisarZona, soloPrueba, sello, verSello, rutaSello, enWorktree, zonaReal };
