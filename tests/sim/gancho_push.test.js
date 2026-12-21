// Prueba del gancho PreToolUse «push solo por subir.js» (tests/sim/gancho_push.js; revisora 20-12, saltos vistos ese día:
// push a rev/* a mano y CI lanzado con gh sin pasar por subir.js; app en NEXOCHAT sin publicar). Repo git de juguete en /tmp.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');
const RAIZ = path.join(__dirname, '..', '..');
const G = require('./gancho_push');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gpush-'));
const sh = (c, cwd) => execSync(c, { cwd: cwd || tmp, stdio: 'pipe', encoding: 'utf8' });
sh('git init -q --bare origen.git');
sh('git clone -q origen.git w');
const w = path.join(tmp, 'w');
sh('git config user.email t@t && git config user.name t && git checkout -q -b NEXOCHAT', w);
fs.writeFileSync(path.join(w, 'a.md'), 'x'); sh('git add -A && git commit -q -m "base [skip ci]" && git push -q origin NEXOCHAT', w);
const commit = (f, msg) => { fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true }); fs.appendFileSync(path.join(w, f), 'x\n'); sh('git add -A && git commit -q -m "' + msg + '"', w); };
const niega = (cmd) => { const r = G.manejar({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: w }); return !!(r && r.hookSpecificOutput && r.hookSpecificOutput.permissionDecision === 'deny'); };

// 1. rev/* y CI solo por subir.js
assert.ok(niega('git push origin HEAD:rev/abc1234'), 'push a rev/* a mano: niega');
assert.ok(niega('git push -q origin HEAD:refs/heads/rev/abc1234'), 'push a refs/heads/rev/*: niega');
assert.ok(niega('cd /x && git push origin rev/abc1234'), 'push a rev/* tras cd: niega');
assert.ok(niega('gh workflow run build-apk.yml --ref rev/abc'), 'gh workflow run: niega');
assert.ok(niega('gh api -X POST repos/o/r/actions/workflows/build-apk.yml/dispatches -f ref=rev/abc'), 'dispatches por gh api: niega');
assert.ok(niega('gh run rerun 123 --failed'), 'relanzar CI con gh run rerun: niega (tras rojo, commit nuevo + subir.js)');
assert.ok(niega('node tests/sim/subir.js revisar; git push origin HEAD:rev/x'), 'subir.js no cubre otro push pegado');
assert.ok(!niega('node tests/sim/subir.js revisar claude/s20-x'), 'subir.js revisar: pasa');
assert.ok(!niega('cd /home/user/nexo-app && node tests/sim/subir.js publicar abc1234'), 'subir.js publicar: pasa');
assert.ok(!niega('git push origin --delete rev/abc1234'), 'borrar un rev/* no lanza CI: pasa');
assert.ok(!niega('git push -u origin claude/s20-x'), 'rama de trabajo: pasa');
assert.ok(!niega('git status && git log -3'), 'comandos ajenos: pasa');
// 2. NEXOCHAT solo recibe directo lo que no es app
commit('docs/x.md', 'docs [skip ci]'); commit('tests/sim/t.js', 'prueba [skip ci]');
assert.ok(!niega('git push origin NEXOCHAT'), 'docs/tests con [skip ci]: pasa');
assert.ok(!niega('git push'), 'git push sin refspec (docs): pasa');
commit('src/ui/a.js', 'arreglo sin skip');
assert.ok(niega('git push origin NEXOCHAT'), 'src/ sin [skip ci] a NEXOCHAT: niega');
assert.ok(niega('git push'), 'git push sin refspec desde NEXOCHAT con src/: niega');
assert.ok(niega('git push origin HEAD:NEXOCHAT'), 'HEAD:NEXOCHAT con src/: niega');
assert.ok(!niega('git push origin HEAD:claude/s20-x'), 'la misma app a una rama de trabajo: pasa');
sh('git reset -q --hard HEAD~1', w);
commit('plugins/nexo-ble/A.kt', 'kotlin [skip ci]');
assert.ok(niega('git push origin NEXOCHAT'), 'plugins/ con [skip ci] también: la app solo entra por subir.js publicar');
sh('git reset -q --hard HEAD~1', w);
commit('android/app/build.gradle', 'gradle'); assert.ok(niega('git push origin NEXOCHAT'), 'android/: niega');
sh('git reset -q --hard HEAD~1', w);
commit('tools/x.cjs', 'herramienta'); assert.ok(niega('git push origin NEXOCHAT'), 'tools/ sin [skip ci] lanzaría el CI de NEXOCHAT (rojo #3526): niega');
sh('git commit -q --amend -m "herramienta [skip ci]"', w); assert.ok(!niega('git push origin NEXOCHAT'), 'tools/ con [skip ci]: pasa');
commit('docs/y.md', 'solo doc'); assert.ok(niega('git push origin NEXOCHAT'), 'punta sin [skip ci] con tools/ en el mismo push: el CI corre (GitHub mira la punta): niega');
sh('git reset -q --hard HEAD~1 && git push -q origin NEXOCHAT', w); commit('docs/y.md', 'solo doc'); assert.ok(!niega('git push origin NEXOCHAT'), 'punta sin [skip ci] pero solo docs/md (paths del CI lo salta): pasa');
assert.ok(niega('git push --all origin'), 'push --all: niega (se empuja rama por rama)');

// 3. registrado en .claude/settings.json (PreToolUse Bash)
const st = JSON.parse(fs.readFileSync(path.join(RAIZ, '.claude', 'settings.json'), 'utf8'));
const pre = (st.hooks.PreToolUse || []).filter((h) => h.matcher === 'Bash').flatMap((h) => h.hooks.map((x) => x.command));
assert.ok(pre.some((c) => /tests\/sim\/gancho_push\.js/.test(c)), 'gancho_push.js no está registrado en PreToolUse (Bash) de .claude/settings.json');
console.log('GANCHOPUSH ' + JSON.stringify({ resultado: 'OK' }));
