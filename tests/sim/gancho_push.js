// Gancho PreToolUse (matcher Bash), revisora 20-12 (saltos vistos ese día): la regla «rev/* y el CI solo por subir.js» y «la app solo
// entra a NEXOCHAT por subir.js publicar» eran texto. Niega:
//  · `git push` a rev/* (subir.js empuja él mismo por child_process: no pasa por aquí), `gh workflow run`, `gh api …/dispatches`,
//    `curl …/dispatches` y `gh run rerun` (tras un rojo: commit NUEVO + subir.js revisar, FOCO 23 · 4);
//  · `git push` a NEXOCHAT con un commit nuevo que toque src/, plugins/, android/ o ios/ (con o sin [skip ci]);
//  · `git push` a NEXOCHAT cuya punta no lleva [skip ci] y trae algo que el CI no salta (todo lo que no es docs/** ni *.md: rojo #3526);
//  · `git push --all/--mirror`.
// Borrar un rev/* (`--delete`) y empujar ramas de trabajo pasa. Prueba: tests/sim/gancho_push.test.js.
'use strict';
const path = require('path');
const { execFileSync } = require('child_process');

const APP = /^(src|plugins|android|ios)\//;
const SALTA_CI = (f) => !/^(src|plugins|tests|android|ios)\//.test(f) && (/^docs\//.test(f) || /\.md$/i.test(f)); // = paths del CI (build-apk.yml, ci_docs.js)
const SKIP = /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]/i;
const ENV = '^(?:[A-Za-z_]\\w*=\\S*\\s+)*';
const RE_GIT_PUSH = new RegExp(ENV + 'git\\s+(?:-C\\s+(\\S+)\\s+)?(?:-c\\s+\\S+\\s+)*push\\b(.*)$');

function segmentos(cmd) { return String(cmd || '').split(/\n|;|&&|\|\||\||&/).map((s) => s.trim()).filter(Boolean); }
const sinComillas = (s) => s.replace(/^['"]|['"]$/g, '');

function git(cwd, args) { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }).trim(); }

// Lo que la push mandaría a NEXOCHAT desde `src` (en cwd). Devuelve motivo de negación o null.
function revisarNexochat(cwd, src) {
  let base, revs;
  try { base = git(cwd, ['rev-parse', '--verify', 'origin/NEXOCHAT']); revs = git(cwd, ['rev-list', base + '..' + src]); }
  catch (e) { return 'no pude comprobar qué va a NEXOCHAT (¿falta `git fetch origin`?); trae origin/NEXOCHAT y repite'; }
  const shas = revs ? revs.split('\n') : [];
  if (!shas.length) return null;
  const todos = new Set();
  for (const s of shas) {
    const padres = git(cwd, ['rev-list', '--parents', '-n', '1', s]).split(' ').length - 1;
    const fs = (padres > 1 ? git(cwd, ['diff-tree', '-c', '--no-commit-id', '--name-only', '-r', s])
      : git(cwd, ['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', s])).split('\n').filter(Boolean);
    const app = fs.filter((f) => APP.test(f));
    if (app.length) return 'el commit ' + s.slice(0, 7) + ' toca la app (' + app.slice(0, 3).join(', ') + '): la app solo entra a NEXOCHAT por `node tests/sim/subir.js publicar <sha>` tras su rev/* verde + APROBADO';
    fs.forEach((f) => todos.add(f));
  }
  if (todos.has('docs/APROBACIONES.md')) { // APR de código con roja y zona (tests/sim/aprobaciones.js), en toda línea añadida
    const A = require('./aprobaciones');
    const nuevas = git(cwd, ['diff', '-U0', base, src, '--', 'docs/APROBACIONES.md']).split('\n').filter((l) => /^\+(?!\+\+)/.test(l)).map((l) => l.slice(1));
    for (const l of nuevas) { const f = A.revisarLinea(l); if (f) return 'docs/APROBACIONES.md: ' + f + ' (plantilla: skill subir)'; }
  }
  const punta = git(cwd, ['log', '-1', '--format=%B', shas[0]]);
  const corre = [...todos].filter((f) => !SALTA_CI(f));
  if (!SKIP.test(punta) && corre.length) return 'la punta ' + shas[0].slice(0, 7) + ' no lleva [skip ci] y trae ' + corre.slice(0, 3).join(', ') + ' (el CI de NEXOCHAT correría sin revisión: rojo #3526). Docs/herramientas: commit con «[skip ci]»';
  return null;
}

function decidir(cmd, cwd0) {
  let cwd = cwd0 || process.cwd();
  // `bash -c "git push … rev/x"` y similares: cualquier git push con destino rev/* que no sea borrar
  const evasion = segmentos(cmd).find((s) => /\bgit\s+(?:-C\s+\S+\s+)?push\b[^\n]*(?:[\s:]|refs\/heads\/)rev\//.test(s) && !/--delete\b|\s:rev\//.test(s));
  if (evasion) return 'push a rev/* a mano: el rev/* lo empuja solo `node tests/sim/subir.js revisar` (sello, candado, reuso del CI)';
  for (const s0 of segmentos(cmd)) {
    const s = s0.replace(/^\(+\s*/, '');
    const cd = s.match(/^cd\s+(\S+)$/);
    if (cd) { cwd = path.resolve(cwd, sinComillas(cd[1])); continue; }
    if (new RegExp(ENV + 'node\\s+\\S*tests/sim/subir\\.js\\b').test(s)) continue;
    if (new RegExp(ENV + 'gh\\s+workflow\\s+run\\b').test(s) || (/\bgh\s+api\b|\bcurl\b/.test(s) && /\/dispatches\b/.test(s)))
      return 'lanzar el CI a mano: solo `node tests/sim/subir.js revisar` (y su arranque_ci.js si el run no aparece)';
    if (new RegExp(ENV + 'gh\\s+run\\s+rerun\\b').test(s)) return 'relanzar un CI: prohibido (FOCO 23 · 3–4). Tras un rojo, causa raíz + commit NUEVO + `node tests/sim/subir.js revisar`';
    const m = s.match(RE_GIT_PUSH);
    if (!m) continue;
    const dir = m[1] ? path.resolve(cwd, sinComillas(m[1])) : cwd;
    const toks = m[2].trim().split(/\s+/).filter(Boolean).map(sinComillas);
    if (toks.some((t) => t === '--all' || t === '--mirror')) return 'push --all/--mirror: empuja rama por rama';
    if (toks.includes('--delete') || toks.includes('-d')) continue;
    const pos = toks.filter((t) => !t.startsWith('-'));
    const refs = pos.slice(1);
    const pares = [];
    if (!refs.length) {
      let rama = '', up = '';
      try { rama = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']); } catch (e) { /* */ }
      try { up = git(dir, ['rev-parse', '--abbrev-ref', '@{u}']); } catch (e) { /* */ }
      pares.push(['HEAD', (up ? up.replace(/^[^/]+\//, '') : rama)]);
    } else {
      for (const r0 of refs) {
        const r = r0.replace(/^\+/, ''), i = r.indexOf(':');
        const src = i < 0 ? r : r.slice(0, i), dst = (i < 0 ? r : r.slice(i + 1)).replace(/^refs\/heads\//, '');
        if (!src) continue; // :rama = borrar
        pares.push([src, dst === 'HEAD' ? (() => { try { return git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']); } catch (e) { return ''; } })() : dst]);
      }
    }
    for (const [src, dst] of pares) {
      if (/^rev\//.test(dst)) return 'push a rev/* a mano: el rev/* lo empuja solo `node tests/sim/subir.js revisar` (sello, candado, reuso del CI)';
      if (dst === 'NEXOCHAT') { const no = revisarNexochat(dir, src); if (no) return no; }
    }
  }
  return null;
}

function manejar(entrada) {
  if (!entrada || (entrada.tool_name && entrada.tool_name !== 'Bash')) return null;
  const cmd = (entrada.tool_input || {}).command;
  if (typeof cmd !== 'string' || !/\b(git|gh|curl)\b/.test(cmd)) return null;
  const no = decidir(cmd, entrada.cwd);
  if (!no) return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'CANDADO (docs/CANDADOS.md): ' + no } };
}
module.exports = { manejar, decidir, revisarNexochat };
if (require.main === module) {
  let s = '';
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => {
    let r = null;
    try { r = manejar(JSON.parse(s)); } catch (e) { /* entrada rara: no estorba */ }
    if (!r) try { r = require('./gancho_dueno').manejar(JSON.parse(s)); } catch (e) { /* candados del dueño (26-12): un fallo suyo no estorba */ }
    if (r) process.stdout.write(JSON.stringify(r));
    process.exit(0);
  });
}
