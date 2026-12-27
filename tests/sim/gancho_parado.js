// CANDADO «NADIE PARADO» (dueño 24-12 11:01 UTC): gancho Stop. Mientras corren pruebas en esta máquina (zona.js), una ejecutora no cierra el
// turno: toma la tarea siguiente en otro worktree. PORQUÉ: la regla 13 a) de docs/TANDAS.md estaba escrita y leída, y aun así una sesión cerró
// tres turnos seguidos sin tomar otra tarea (32 min, 24-12). Se puede cerrar si:
//  - no corre ninguna prueba; - desde que empezaron se avisó a otra sesión (send_message: el freno se dice, no se espera callado);
//  - ya se le negó 2 veces seguidas sin que cambiara ningún archivo (tope: no deja a nadie dando vueltas gastando tokens).
// Cada vez que niega (y cuando deja cerrar por el tope) AVISA a coordinación (dueño 24-12 11:04 UTC: «el candado también te tiene que avisar a
// ti»): un commit vacío en la rama aviso/parado-<sesión>, que coordinación vigila cada minuto para darle la orden directa.
// No vale para la coordinación: su copia lleva .git/nexo_coordinacion.
'use strict';
const fs = require('fs'), path = require('path');
const { execSync, spawn } = require('child_process');
const sh = (c, cwd) => { try { return execSync(c, { cwd, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', timeout: 8000 }).trim(); } catch (e) { return ''; } };
const VUELTAS_SIN_TRABAJO = 2;

// ms en que empezó la tanda de pruebas más antigua que sigue viva (0 = ninguna)
function pruebasDesde(ps, ahora) {
  let max = -1;
  for (const l of String(ps || '').split('\n')) {
    const m = /^\s*(\d+)\s+(\S*node\S*)\s+(.*)$/.exec(l);
    if (m && /(^|\/)tests\/sim\/zona\.js(\s|$)/.test(m[3].split(/\s+/).slice(0, 3).join(' ') + ' ')) max = Math.max(max, Number(m[1]));
  }
  return max < 0 ? 0 : ahora - max * 1000;
}
// Último cambio de verdad (código, pruebas o documentos) en cualquiera de los worktrees: archivo tocado sin guardar o commit
function ultimoTrabajo(cwd) {
  let t = 0;
  const arboles = sh('git worktree list --porcelain', cwd).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
  for (const w of arboles) {
    t = Math.max(t, (Number(sh('git log -1 --format=%ct', w)) || 0) * 1000);
    for (const l of sh('git status --porcelain --untracked-files=all', w).split('\n')) {
      const f = l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, '');
      if (!/^(src|plugins|tests|docs|web|android)\/|^NOVEDADES\.md$/.test(f)) continue;
      try { t = Math.max(t, fs.statSync(path.join(w, f)).mtimeMs); } catch (e) { /* borrado */ }
    }
  }
  return t;
}
function avisoDesde(transcript, desde) {
  let txt = ''; try { txt = fs.readFileSync(transcript, 'utf8'); } catch (e) { return false; }
  return txt.split('\n').some((l) => {
    if (!l.includes('send_message')) return false;
    try { const j = JSON.parse(l), c = j.message && j.message.content; return Date.parse(j.timestamp) >= desde && Array.isArray(c) && c.some((p) => p && p.type === 'tool_use' && /send_message$/.test(p.name)); } catch (e) { return false; }
  });
}
// Pura: qué hacer. est = { tanda, negadas, trabajo } de la vez anterior (o null)
function decide(o) {
  if (o.coordinacion || !o.desde || o.aviso) return { cierra: true, est: null };
  const e = o.est && Math.abs(o.est.tanda - o.desde) < 5000 ? o.est : { tanda: o.desde, negadas: 0, trabajo: 0 };
  const negadas = o.trabajo > e.trabajo ? 0 : e.negadas;
  if (negadas >= VUELTAS_SIN_TRABAJO) return { cierra: true, est: { tanda: o.desde, negadas, trabajo: o.trabajo } };
  return { cierra: false, est: { tanda: o.desde, negadas: negadas + 1, trabajo: o.trabajo } };
}
// Sin esperar: el turno no se retrasa por la red
function avisa(cwd, texto) {
  const id = String(process.env.CLAUDE_CODE_REMOTE_SESSION_ID || '').replace(/^cse_/, '').replace(/[^0-9A-Za-z]/g, ''); if (!id) return;
  const orden = 'T=$(git hash-object -t tree -w /dev/null) && C=$(git -c user.name=candado -c user.email=candado@nexbeat commit-tree "$T" -m "$1") && git push -q -f origin "$C:refs/heads/aviso/parado-$2"';
  try { spawn('sh', ['-c', orden, 'aviso', texto + ' [skip ci]', id], { cwd, detached: true, stdio: 'ignore' }).unref(); } catch (e) { /* el candado sigue valiendo */ }
}
function manejar(ent) {
  const cwd = (ent && ent.cwd) || process.cwd(), g = sh('git rev-parse --git-common-dir', cwd);
  if (!g) return null;
  const git = path.resolve(cwd, g), f = path.join(git, 'nexo_parado.json');
  const desde = pruebasDesde(sh('ps -eo etimes=,args=', cwd), Date.now());
  let est = null; try { est = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* primera vez */ }
  const r = decide({ coordinacion: fs.existsSync(path.join(git, 'nexo_coordinacion')), desde, aviso: !!desde && !!ent.transcript_path && avisoDesde(ent.transcript_path, desde), trabajo: desde ? ultimoTrabajo(cwd) : 0, est });
  try { if (r.est) fs.writeFileSync(f, JSON.stringify(r.est)); else fs.rmSync(f, { force: true }); } catch (e) { /* solo cuenta */ }
  const min = Math.round((Date.now() - desde) / 60000);
  if (r.est) avisa(cwd, r.cierra ? 'PARADA: cierra sin tomar otra tarea tras ' + VUELTAS_SIN_TRABAJO + ' avisos; pruebas corriendo desde hace ' + min + ' min' : 'INTENTÓ PARARSE: pruebas corriendo desde hace ' + min + ' min; el candado no la dejó');
  return r.cierra ? null : { decision: 'block', reason: 'NADIE PARADO (regla del dueño, TANDAS 13 a): hay pruebas corriendo desde hace ' + min + ' min y no se cierra el turno. Toma YA la tarea siguiente de tu columna en otro worktree (que no toque los mismos archivos) y prográmala; entre paso y paso mira si acabaron las pruebas. Si algo te lo impide de verdad (tope de 13 d, sin tareas libres), díselo ahora a coordinación con send_message, con la causa, y podrás cerrar.' };
}
module.exports = { avisa, pruebasDesde, ultimoTrabajo, avisoDesde, decide, manejar };
if (require.main === module) {
  let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    let r = null; try { r = manejar(JSON.parse(s || '{}')); } catch (e) { r = null; } // un fallo del candado nunca deja colgada a la sesión
    if (!r) try { r = require('./gancho_dueno').manejar(JSON.parse(s || '{}')); } catch (e) { r = null; } // candados del dueño (26-12)
    if (!r) try { r = require('./gancho_callado').manejar(JSON.parse(s || '{}')); } catch (e) { r = null; } // candado de silencio (dueño 27-12)
    if (r) process.stdout.write(JSON.stringify(r));
  });
}
