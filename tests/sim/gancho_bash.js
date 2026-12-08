// 08-12 (dueño: «en cada revisión quiero que ya apliques la seguridad que usaste para la última revisión, pero con instrucciones que te
// impidan trabajar» saltándote los pasos): gancho PreToolUse de Bash (.claude/settings.json). No confía en que la sesión se acuerde:
//   - niega todo `git push` (siguiendo `cd` y `git -C`) que llegue a NEXOCHAT salvo que TODO lo que sube sea solo documentos y el último commit lleve [skip ci]
//     (lo que genera APK sube solo con `node tests/sim/subir.js`, que hace el push por su cuenta, no por este Bash);
//   - niega `npm run build:web` en el repo (borra dist/, que tiene archivos versionados): compilar en una copia aparte.
// Sale con 2 y el motivo por stderr para negar (Claude Code lo devuelve a la sesión); 0 para dejar pasar.
// Prueba: node tests/sim/gancho_bash.test.js
'use strict';
const { execSync } = require('child_process');
const path = require('path');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');

function sh(c, cwd) { return execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }

// ¿Este comando hace push a NEXOCHAT? Devuelve { src (lo que sube), dir (carpeta del repo, siguiendo `cd` y `git -C`), antes (un
// commit/merge/… en el MISMO comando antes del push: el gancho corre antes de todo y no puede ver lo que sube) } o null.
function pushANexochat(cmd, rama, cwd) {
  const partes = String(cmd).split(/&&|\|\||;|\n|\|/);
  let dir = cwd || ROOT, antes = false;
  const quita = (x) => String(x || '').replace(/^["']|["']$/g, '');
  for (const p of partes) {
    const t = p.trim().split(/\s+/);
    if (t[0] === 'cd' && t[1]) { dir = path.resolve(dir, quita(t[1])); continue; }
    const g = t[0] === 'git' ? 0 : (t[0] === 'command' && t[1] === 'git' ? 1 : -1);
    if (g < 0) continue;
    let i = g + 1, d = dir;
    while (i < t.length && t[i].startsWith('-')) { if (t[i] === '-C') d = path.resolve(dir, quita(t[i + 1])); i += (t[i] === '-C' || t[i] === '-c') ? 2 : 1; }
    if (/^(commit|merge|cherry-pick|am|rebase|reset|pull|revert|checkout|switch)$/.test(t[i] || '')) { antes = true; continue; }
    if (t[i] !== 'push') continue;
    const resto = t.slice(i + 1);
    if (resto.some((x) => x === '--all' || x === '--mirror')) return { src: 'HEAD', dir: d, antes };
    const refs = resto.filter((x) => !x.startsWith('-')).slice(1);
    if (!refs.length) { if ((d === (cwd || ROOT) ? rama : ramaDe(d)) === 'NEXOCHAT') return { src: 'HEAD', dir: d, antes }; continue; }
    for (const r of refs) {
      const limpio = r.replace(/^\+/, '');
      const [src, dst] = limpio.includes(':') ? limpio.split(':') : [limpio, limpio];
      if (/(^|\/)NEXOCHAT$/.test(dst || '')) return { src: src || 'HEAD', dir: d, antes };
    }
  }
  return null;
}
function ramaDe(d) { try { return sh('git rev-parse --abbrev-ref HEAD', d); } catch (e) { return ''; } }

function revisar(cmd, cwd) {
  if (/\bnpm\s+run(-script)?\s+build:web\b/.test(cmd)) {
    const dirs = (cmd.match(/\bcd\s+("[^"]+"|'[^']+'|\S+)/g) || []).map((x) => x.replace(/^cd\s+/, '').replace(/^["']|["']$/g, ''));
    const aparte = dirs.some((d) => path.isAbsolute(d) && path.resolve(d) !== ROOT && !path.resolve(d).startsWith(ROOT + path.sep));
    if (!aparte) return 'npm run build:web en el repo borra dist/ (archivos versionados): compilar en una copia aparte (cd /ruta/copia && npm run build:web).';
  }
  const pu = pushANexochat(cmd, ramaDe(cwd), cwd);
  if (!pu) return null;
  const NO = 'push a NEXOCHAT negado: lo que genera APK sube SOLO con `node tests/sim/subir.js` (revisión sellada en verde). ';
  if (pu.antes) return NO + 'El push va en el mismo comando que un commit/merge/…: el gancho no puede ver qué subirá. Haz el commit y luego el push en otro comando.';
  const src = pu.src; cwd = pu.dir;
  try { sh('git fetch -q origin NEXOCHAT', cwd); } catch (e) { return NO + 'No pude traer origin/NEXOCHAT para comprobar.'; }
  let commits, archivos;
  try {
    commits = sh('git log --format=%H%x09%s%x09%b%x1e origin/NEXOCHAT..' + src, cwd).split('\x1e').map((s) => s.trim()).filter(Boolean);
    archivos = sh('git diff --name-only origin/NEXOCHAT...' + src, cwd).split('\n').filter(Boolean);
  } catch (e) { return NO + 'No pude calcular qué sube (' + (e.message || '').split('\n')[0] + ').'; }
  if (!commits.length) return null; // nada que subir
  const codigo = archivos.filter(HU.cuenta);
  if (codigo.length) return NO + 'Trae código: ' + codigo.slice(0, 5).join(', ') + (codigo.length > 5 ? '…' : '') + '.';
  // GitHub decide por el ÚLTIMO commit del push: sin [skip ci] ahí, el CI genera APK aunque solo sean documentos
  if (!/\[skip ci\]/i.test(commits[0])) return NO + 'Solo documentos, pero el último commit no lleva [skip ci] (generaría APK).';
  return null;
}

module.exports = { revisar, pushANexochat };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let cmd = '', cwd = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '../..');
    try { const j = JSON.parse(raw || '{}'); cmd = (j.tool_input && j.tool_input.command) || ''; if (j.cwd) cwd = j.cwd; } catch (e) { process.exit(0); }
    let motivo = null;
    try { motivo = revisar(cmd, cwd); } catch (e) { motivo = null; }
    if (motivo) { process.stderr.write('✗ ' + motivo + '\n'); process.exit(2); }
    process.exit(0);
  });
}
