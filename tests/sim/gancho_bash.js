// Gancho PreToolUse de Bash (.claude/settings.json). docs/REVISION.md: los pasos obligatorios no dependen de que la sesión se acuerde.
// 08-12 (dueño: «en cada revisión quiero que ya apliques la seguridad… con instrucciones que te impidan» saltarte los pasos; y luego:
// «reglas inquebrantables… bloqueos reales… sin brincarse nada»). NIEGA (sale con 2 y el motivo por stderr):
//   B1 `git commit` con código si la carpeta no pasó las pruebas de su ZONA (node tests/sim/zona.js) o cambió después;
//   B2 todo `git push` a NEXOCHAT salvo solo documentos con [skip ci] en el último commit (lo que genera APK sube SOLO con
//      `node tests/sim/subir.js revisar|publicar`: publica solo lo que salió verde en la revisión del CI en rev/*: B3);
//   B18 esperas con bucles de `sleep` o sleep ≥ 30 s (se espera con tests/sim/espera.js);
//   B23 `espera.js` en primer plano (va con run_in_background: avisa al terminar y la sesión sigue trabajando);
//   B19 `git commit` que cambia comprobaciones de pruebas existentes sin «Prueba-cambiada: <porqué medido>» en el mensaje;
//   B7 `git commit` con código si esta sesión no tiene el candado de código (tests/sim/candado.js: una sola sesión toca código);
//   B6 envolver git en `bash -c`/`sh -c`/`eval` (el gancho no podría ver qué hace);
//   D  (reglas v3, B31) `git commit` con código mientras lo subido está ROJO, salvo «Arreglo-rojo: <causa>» en el mensaje (o git revert);
//   C  (reglas v3, B30) `git commit` de herramientas (sin código de la app) pasadas 3 h sin APK verde;
//   L3 (reglas v3, B29) empezar trabajo nuevo (candado tomar, worktree add, checkout -b) pasados ~350 000 tokens de contexto;
//   y `npm run build:web` en el repo (borra dist/, que tiene archivos versionados).
// PIDE PERMISO AL DUEÑO (B5): un comando que escribe en los archivos de los bloqueos (tests/sim/guardas.js) o en un sello.
// H0 (09-12): en modo automático lo que pediría permiso se NIEGA (guardas.segunModo): ahí el «ask» se aprobaba solo.
// Prueba: node tests/sim/ganchos.test.js
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const HU = require('./huella');
const { noEsApp } = require('./es_app');
const G = require('./guardas');
const C = require('./candado');
const ROOT = path.resolve(__dirname, '../..');

function sh(c, cwd) { return execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
const quita = (x) => String(x || '').replace(/^["']|["']$/g, '');
const partesDe = (cmd) => String(cmd).split(/&&|\|\||;|\n|\|/);

// Cada `git <sub>` del comando con su carpeta (siguiendo `cd` y `git -C`) y si antes, en el MISMO comando, hubo otro git que cambia
// el árbol o la historia (el gancho corre antes de todo: no puede ver lo que ese otro dejará).
function gits(cmd, cwd) {
  const out = []; let dir = cwd || ROOT, antes = false;
  for (const p of partesDe(cmd)) {
    const t = p.trim().split(/\s+/);
    if (t[0] === 'cd' && t[1]) { dir = path.resolve(dir, quita(t[1])); continue; }
    const g = t[0] === 'git' ? 0 : (t[0] === 'command' && t[1] === 'git' ? 1 : -1);
    if (g < 0) continue;
    let i = g + 1, d = dir;
    while (i < t.length && t[i].startsWith('-')) { if (t[i] === '-C') d = path.resolve(dir, quita(t[i + 1])); i += (t[i] === '-C' || t[i] === '-c') ? 2 : 1; }
    const sub = t[i] || '';
    out.push({ sub, dir: d, args: t.slice(i + 1), antes });
    if (/^(commit|merge|cherry-pick|am|rebase|reset|pull|revert|checkout|switch|add|rm|mv|stash|restore)$/.test(sub)) antes = true;
  }
  return out;
}
function ramaDe(d) { try { return sh('git rev-parse --abbrev-ref HEAD', d); } catch (e) { return ''; } }
function raizDe(d) { try { return sh('git rev-parse --show-toplevel', d); } catch (e) { return null; } }

// B2: ¿push a NEXOCHAT? → { src, dir, antes } o null
function pushANexochat(cmd, rama, cwd) {
  for (const x of gits(cmd, cwd)) {
    if (x.sub !== 'push') continue;
    if (x.args.some((a) => a === '--all' || a === '--mirror')) return { src: 'HEAD', dir: x.dir, antes: x.antes };
    const refs = x.args.filter((a) => !a.startsWith('-')).slice(1);
    if (!refs.length) { if ((x.dir === (cwd || ROOT) ? rama : ramaDe(x.dir)) === 'NEXOCHAT') return { src: 'HEAD', dir: x.dir, antes: x.antes }; continue; }
    for (const r of refs) {
      const limpio = r.replace(/^\+/, '');
      const [src, dst] = limpio.includes(':') ? limpio.split(':') : [limpio, limpio];
      if (/(^|\/)NEXOCHAT$/.test(dst || '')) return { src: src || 'HEAD', dir: x.dir, antes: x.antes };
    }
  }
  return null;
}

// Código cambiado y sin commit en la carpeta (incluye lo nuevo sin seguimiento)
// 13-12: sin slice(3): sh() recorta el espacio inicial de la 1.ª línea (« M a» → «M a») y slice(3) se comía 1 letra del 1.er archivo
function codigoSinCommit(raiz) {
  return sh('git status --porcelain --untracked-files=all', raiz).split('\n').map((l) => l.replace(/^[MADRCUT?! ]{1,2} /, '').replace(/^.* -> /, '').replace(/^"|"$/g, '').trim()).filter(HU.cuenta);
}

// B19 (10-12, causa medida): comprobaciones de pruebas que YA existían cambiadas o quitadas. PORQUÉ: el 10-12 una sesión cambió
// `=== 3` por `>= 3` en bgcupo.js para verla verde, sin buscar de dónde salía el 4.º sobre (14:13 UTC). Cambiar una comprobación puede
// ser correcto (el dueño cambió el comportamiento, la prueba medía mal), pero entonces el porqué MEDIDO va en el commit, a la vista.
const CHECK = /===|!==|<=|>=|[^=!<>]==[^=]|\bok\s*\(|\bassert|\bexpect\(|\bchecks\s*:|\.test\(|\bresultado\b|\bfallos\b/;
function pruebasCambiadas(raiz) {
  let out = ''; try { out = sh('git diff HEAD -U0 --diff-filter=M -- tests/sim tests/kotlin tests/kotlin-android tests/vectores', raiz); } catch (e) { return []; }
  const res = []; let f = '';
  for (const l of out.split('\n')) {
    if (l.startsWith('+++ ')) { f = l.replace(/^\+\+\+ b\//, ''); continue; }
    if (!l.startsWith('-') || l.startsWith('---')) continue;
    const t = l.slice(1).trim();
    if (!t || t.startsWith('//') || t.startsWith('#') || t.startsWith('*')) continue;
    if (CHECK.test(t)) res.push(f + ': ' + t.slice(0, 90));
  }
  return res;
}
function mensajeDe(x, cmd) {
  const i = x.args.findIndex((a) => a === '-F' || a === '--file');
  if (i >= 0 && x.args[i + 1]) { try { return fs.readFileSync(path.resolve(x.dir, quita(x.args[i + 1])), 'utf8'); } catch (e) { /* */ } }
  return String(cmd || '');
}

// B1: commit con código sin la zona sellada
// D (reglas v3): ¿hay una subida en ROJO sin otra más nueva que la supere? → { sha, run } o null. Sin red no frena.
function rojoAbierto(raiz) {
  const CA = require('./ci_aviso'); const l = CA.leer(raiz);
  for (const s of l.filter((x) => !x.verde && !x.sinCI)) {
    if (CA.superado(l, s)) continue;
    let e = { estado: '' }; try { e = CA.estadoCI(s.sha, s.rama); } catch (x) { /* */ }
    if (e.estado === 'rojo') return { sha: s.sha, run: e.run };
  }
  return null;
}
function revisarCommit(x, cmd, o) {
  o = o || {};
  const raiz = raizDe(x.dir); if (!raiz) return null;
  // Dueño 09-12 (B5, autorizado): B1 es del repo de la app; en otro repo (el privado: diagnósticos, plan) no hay zona que correr
  if (!fs.existsSync(path.join(raiz, 'tests', 'sim', 'zona.js'))) return null;
  let cod; try { cod = codigoSinCommit(raiz); } catch (e) { return null; }
  const guard = cod.filter(G.esGuardado);
  if (!cod.length) return null;
  let sello = null; try { sello = JSON.parse(fs.readFileSync(HU.ZONA(raiz), 'utf8')); } catch (e) { /* sin sello */ }
  const h = HU.huella(raiz);
  if (!sello || sello.huella !== h) {
    return { no: 'commit con código negado (B1, docs/REVISION.md paso 2): ' + cod.length + ' archivo(s) (' + cod.slice(0, 4).join(', ') + (cod.length > 4 ? '…' : '') +
      ') sin las pruebas de su zona. Corre `node tests/sim/zona.js` en ' + raiz + ' hasta que salga ✓ ZONA EN VERDE y luego el commit sin tocar nada más.' +
      (sello ? ' (La zona sellada es de ' + sello.at + '; desde entonces cambió algo.)' : '') };
  }
  const sinCandado = C.motivoNo(raiz, null, cod); // 13-12: candado por paquete (lo del commit debe ser de MI paquete o común)
  if (sinCandado) return { no: 'commit con código negado: ' + sinCandado + '.' };
  const aflojadas = pruebasCambiadas(raiz);
  if (aflojadas.length && !/Prueba-cambiada:\s*\S[^\n]{19,}/.test(mensajeDe(x, cmd))) {
    return { no: 'commit negado (B19, docs/REVISION.md): cambia o quita comprobaciones de pruebas que ya existían (' + aflojadas.slice(0, 2).join(' · ') +
      (aflojadas.length > 2 ? ' …' : '') + '). Una prueba NO se afloja para que pase: busca la causa del valor que da. Si de verdad cambió el comportamiento ' +
      '(decisión del dueño) o la prueba medía mal, pon el porqué MEDIDO en el mensaje: -m "…" -m "Prueba-cambiada: <qué se midió y por qué el valor nuevo es el correcto>".' };
  }
  const R = require('./reglas_v3');
  let rojo = null; try { rojo = o.rojo !== undefined ? o.rojo : rojoAbierto(raiz); } catch (e) { rojo = null; }
  const horas = o.horas !== undefined ? o.horas : R.horasAPK(raiz);
  const v3 = R.commitPermitido({ archivos: cod, mensaje: mensajeDe(x, cmd), horas, rojo, guardados: guard.length });
  if (v3) return { no: v3 };
  if (guard.length) return { pedir: 'El commit incluye cambios en los archivos de los bloqueos (' + guard.join(', ') + '): solo con permiso del dueño (B5).' };
  return null;
}

// B5: ¿el comando escribe en un archivo guardado o en un sello?
function escribeGuardado(cmd) {
  for (const p of partesDe(cmd)) {
    const seg = p.trim(); if (!seg) continue;
    const menciona = G.nombres.filter((n) => seg.includes(n));
    if (!menciona.length) continue;
    const red = [...seg.matchAll(/(?:\d?>>?|\btee\s+(?:-a\s+)?)\s*("[^"]+"|'[^']+'|[^\s;&|]+)/g)].map((m) => quita(m[1]));
    if (red.some((r) => G.esGuardado(r) || G.esSello(r) || G.nombres.some((n) => r.endsWith(n)))) return menciona;
    const t = seg.split(/\s+/);
    if (/^(rm|mv|cp|truncate|ln|install|dd|chmod|touch|unlink)$/.test(t[0])) return menciona;
    if (/^(sed|perl)$/.test(t[0]) && t.some((a) => /^-[a-zA-Z]*i/.test(a))) return menciona;
    if (t[0] === 'git' && /^(checkout|restore|rm|mv|stash|reset|apply)$/.test(t.find((a, i) => i > 0 && !a.startsWith('-')) || '')) return menciona;
    if (/^(python3?|node|ruby|awk)$/.test(t[0]) && t.some((a) => /^-[a-zA-Z]*[ce]$/.test(a) || a === '-')) return menciona;
  }
  return null;
}

// Devuelve null (pasa), { no: motivo } (niega) o { pedir: motivo } (pregunta al dueño).
function decidir(cmd, cwd, o) {
  cmd = String(cmd || '');
  if (/\b(bash|sh|zsh|dash)\s+-[a-z]*c\b|\beval\b|\bxargs\b[^|;&]*\bgit\b/.test(cmd) && /\bgit\b/.test(cmd) && /\b(commit|push)\b/.test(cmd)) {
    return { no: 'git dentro de bash -c / sh -c / eval / xargs negado (B6): el gancho no puede ver qué hace. Escríbelo directo.' };
  }
  if (/\bnpm\s+run(-script)?\s+build:web\b/.test(cmd)) {
    const dirs = (cmd.match(/\bcd\s+("[^"]+"|'[^']+'|\S+)/g) || []).map((x) => quita(x.replace(/^cd\s+/, '')));
    const aparte = dirs.some((d) => path.isAbsolute(d) && path.resolve(d) !== ROOT && !path.resolve(d).startsWith(ROOT + path.sep));
    if (!aparte) return { no: 'npm run build:web en el repo borra dist/ (archivos versionados): compilar en una copia aparte (cd /ruta/copia && npm run build:web).' };
  }
  // B7: quitarle el candado a otra sesión antes de que caduque, o escribir la rama del candado a mano, lo decide el dueño
  if (/candado(\.js)?\b[^;&|]*\btomar\b[^;&|]*--forzar/.test(cmd)) return { pedir: 'Quitarle el candado de código a otra sesión (B7): ¿esa sesión ya cerró? Solo con permiso del dueño.' };
  if (/\bgit\b[^;&|]*\bpush\b[^;&|]*candado-codigo/.test(cmd)) return { pedir: 'Push a mano a la rama del candado (B7): se usa `node tests/sim/candado.js`; a mano, solo con permiso del dueño.' };
  // B18 (10-12, causa medida): esperar con bucles de `sleep` hacía ver el aviso del CI hasta 19 min tarde; se espera con espera.js,
  // que corta en cuanto la zona o el CI terminan
  if (/\b(for|while|until)\b[\s\S]*\bsleep\s+\d/.test(cmd) || /\bsleep\s+(\d{3,}|[3-9]\d)\b/.test(cmd)) {
    return { no: 'espera negada (B18, docs/REVISION.md): no se espera con bucles de sleep ni sleep ≥ 30 s. Usa `node tests/sim/espera.js [--log <registro de la zona>]`: ' +
      'corta en cuanto termina la zona o un CI (y dice qué hacer), con tope de 9 min. Mientras corre la zona, adelanta el paquete siguiente.' };
  }
  // B23 (11-12, causa medida): `espera.js` en primer plano deja la sesión parada hasta 9 min por llamada (10-12 17:43: zona de (b)9 sin
  // mapa, P7 listo para adelantar). En segundo plano avisa igual al terminar (la herramienta despierta a la sesión) y no frena nada.
  if (o && o.fondo === false && /\bespera\.js\b/.test(cmd)) {
    return { no: 'espera en primer plano negada (B23, docs/REVISION.md): lanza `node tests/sim/espera.js …` con run_in_background: true. ' +
      'Te avisa al terminar la zona o el CI; mientras, adelanta el paquete siguiente en otra carpeta (B22), sin correr pruebas.' };
  }
  const nuevo = require('./reglas_v3').empiezaTrabajo(cmd, o && o.tokens);
  if (nuevo) return { no: nuevo };
  const gs = gits(cmd, cwd);
  for (const x of gs) if (x.sub === 'commit') { const r = revisarCommit(x, cmd, o); if (r) return r; }
  const pu = pushANexochat(cmd, ramaDe(cwd), cwd);
  if (pu) {
    const NO = 'push a NEXOCHAT negado (B2): lo que genera APK sube SOLO con `node tests/sim/subir.js revisar` y, en verde, `node tests/sim/subir.js publicar`. ';
    if (pu.antes) return { no: NO + 'El push va en el mismo comando que un commit/merge/…: el gancho no puede ver qué subirá. Haz el commit y luego el push en otro comando.' };
    try { sh('git fetch -q origin NEXOCHAT', pu.dir); } catch (e) { return { no: NO + 'No pude traer origin/NEXOCHAT para comprobar.' }; }
    let commits, archivos;
    try {
      commits = sh('git log --format=%H%x09%s%x09%b%x1e origin/NEXOCHAT..' + pu.src, pu.dir).split('\x1e').map((s) => s.trim()).filter(Boolean);
      archivos = sh('git diff --name-only origin/NEXOCHAT...' + pu.src, pu.dir).split('\n').filter(Boolean);
    } catch (e) { return { no: NO + 'No pude calcular qué sube (' + (e.message || '').split('\n')[0] + ').' }; }
    if (commits.length) {
      // Arreglo B (11-12, contradicción medida): subir.js revisar NIEGA lo que no toca la app (B27) y aquí se negaba todo push con
      // herramientas → lo de tests/sim no podía subir por ningún lado. Regla única de «qué es la app»: es_app.js (la misma de subir.js).
      const codigo = archivos.filter((f) => !noEsApp(f));
      if (codigo.length) return { no: NO + 'Trae código: ' + codigo.slice(0, 5).join(', ') + (codigo.length > 5 ? '…' : '') + '.' };
      // GitHub decide por el ÚLTIMO commit del push: sin [skip ci] ahí, el CI genera APK aunque solo sean documentos o herramientas
      if (!/\[skip ci\]/i.test(commits[0])) return { no: NO + 'Sin cambios de la app, pero el último commit no lleva [skip ci] (generaría APK).' };
    }
  }
  const g = escribeGuardado(cmd);
  if (g) return { pedir: 'El comando escribe en archivos de los bloqueos o en un sello (' + g.join(', ') + '): solo con permiso del dueño (B5, docs/REVISION.md). Los sellos no se escriben a mano nunca.' };
  return null;
}
// Compatibilidad: motivo de negación o null
const revisar = (cmd, cwd) => { const r = decidir(cmd, cwd); return r && r.no ? r.no : null; };

module.exports = { decidir, revisar, pushANexochat, gits, escribeGuardado };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let cmd = '', cwd = process.env.CLAUDE_PROJECT_DIR || ROOT, modo = '', fondo = false, tokens = null;
    try { const j = JSON.parse(raw || '{}'); modo = j.permission_mode || ''; cmd = (j.tool_input && j.tool_input.command) || ''; fondo = !!(j.tool_input && j.tool_input.run_in_background); if (j.cwd) cwd = j.cwd; if (!process.env.CLAUDE_CODE_SESSION_ID && j.session_id) process.env.CLAUDE_CODE_SESSION_ID = j.session_id;
      if (j.transcript_path && require('./reglas_v3').empiezaTrabajo(cmd, Infinity)) tokens = require('./gancho_stop').tokensTranscripcion(j.transcript_path); } catch (e) { process.exit(0); }
    let r = null;
    try { r = G.segunModo(decidir(cmd, cwd, { fondo, tokens }), modo); } catch (e) { r = null; }
    if (r && r.no) { process.stderr.write('✗ ' + r.no + '\n'); process.exit(2); }
    if (r && r.pedir) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: r.pedir } }));
    // K7 (11-12): cada commit que pasa refresca el candado de esta sesión (si es suyo); nunca frena
    if (!r && /\bgit\s+commit\b/.test(cmd)) { try { require('./candado').refrescar(cwd); } catch (e) { /* */ } }
    process.exit(0);
  });
}
