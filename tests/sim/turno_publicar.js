// TURNO DE PUBLICAR (dueño 21-12 08:33 UTC). S y F revisaban en paralelo, cada una contra su foto de NEXOCHAT; el CI tarda 25–45 min
// y si la otra publicaba código de la app en medio, el verde quedaba viejo y `subir.js publicar` lo negaba (F-11a #3587, F-7a #3582):
// otra vuelta de CI, y en esa vuelta podía volver a pasar. Ahora hay UN turno, guardado en NEXOCHAT (ARCHIVO: «rama rev hora»).
// `subir.js revisar` lo toma antes de empujar el rev/* (commit atómico encima de origin/NEXOCHAT: si el push es rechazado, otra avanzó:
// se vuelve a leer y a decidir) y `subir.js publicar` lo suelta. Así, mientras corre un CI candidato, nadie cambia la app en NEXOCHAT
// y su verde se publica tal cual. Se libera solo: CI rojo o cancelado, verde sin publicar > 30 min, sin CI a los 15 min, o 150 min.
// 24-12 (dueño: «se están retrasando mucho… de raíz»; medido 23-12: en 23 h, la mitad del tiempo no había ninguna revisión corriendo): la
// siguiente ya NO espera parada. Si lleva dentro la que está en CI (o publicándose), sube encima: hasta DOS a la vez. El verde de la segunda vale
// tras publicar la primera, porque ya la contiene. Si la primera sale roja, su arreglo no espera a la que iba encima.
// Prueba: tests/sim/turno_publicar.test.js (TURNO en ci.js).
'use strict';
const { execSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ARCHIVO = 'docs/TURNO_PUBLICAR.txt';
const MIN = 60000;
const CADUCA_MS = 150 * MIN, SIN_CI_MS = 15 * MIN, VERDE_SIN_PUBLICAR_MS = 30 * MIN;

function leer(texto) {
  const l = String(texto || '').split('\n').map((x) => x.trim()).find((x) => x && !x.startsWith('#'));
  if (!l) return null;
  const [rama, rev, hora, sobre] = l.split(/\s+/);
  const at = Date.parse(hora || '');
  return rama && rev && at ? Object.assign({ rama, rev, at }, sobre ? { sobre } : {}) : null;
}

// run: la ejecución de GitHub Actions del rev/* del turno (o null si aún no hay); runSobre: la de la revisión que lleva debajo (turno.sobre)
// yo.contiene(rev): ¿mi rama lleva dentro esa revisión?
function decidir(turno, yo, run, now, runSobre) {
  if (!turno) return { libre: true, motivo: 'sin turno' };
  if (turno.rama === yo.rama) return { libre: true, motivo: 'es mío' };
  const edad = now - turno.at, quien = turno.rama + ' (' + turno.rev + ')';
  if (edad > CADUCA_MS) return { libre: true, motivo: 'caducado: ' + quien + ' lleva ' + Math.round(edad / MIN) + ' min' };
  if (!run) return edad > SIN_CI_MS ? { libre: true, motivo: quien + ' sin CI a los ' + Math.round(edad / MIN) + ' min' } : { libre: false, motivo: 'turno de ' + quien + ': su CI está arrancando' };
  const abajo = turno.sobre && runSobre && runSobre.status === 'completed' ? runSobre.conclusion : null;
  if (run.status !== 'completed' && abajo && abajo !== 'success') return { libre: true, motivo: quien + ' va sobre ' + turno.sobre + ', que salió ' + abajo };
  const encima = !!(yo.contiene && yo.contiene(turno.rev));
  if (run.status !== 'completed') {
    if (run.status === 'desconocido') return { libre: false, motivo: 'turno de ' + quien + ': no pude preguntar por su CI' };
    if (encima && (!turno.sobre || abajo === 'success')) return { libre: true, motivo: 'va encima de ' + quien, sobre: turno.rev };
    return { libre: false, motivo: 'turno de ' + quien + ': su CI está en curso' + (encima ? ' y ya hay otra debajo (dos a la vez como mucho)' : '; para no esperar, junta ' + turno.rev + ' en tu rama y sube encima') };
  }
  if (run.conclusion !== 'success') return { libre: true, motivo: quien + ' salió ' + run.conclusion };
  const desde = now - (Date.parse(run.updated_at || '') || turno.at);
  if (desde > VERDE_SIN_PUBLICAR_MS) return { libre: true, motivo: quien + ' verde sin publicar hace ' + Math.round(desde / MIN) + ' min' };
  if (encima) return { libre: true, motivo: 'lleva dentro ' + quien + ', verde' };
  return { libre: false, motivo: 'turno de ' + quien + ': salió verde y se está publicando' };
}

const git = (cwd, c, extra) => execSync('git ' + c, Object.assign({ cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }, extra || {})).trim();

// Un commit encima de origin/NEXOCHAT que solo cambia ARCHIVO, sin tocar el árbol de trabajo ni el índice (índice temporal)
function escribir(cwd, base, texto, msg) {
  const idx = path.join(os.tmpdir(), 'turno-idx-' + process.pid + '-' + Date.now());
  const env = Object.assign({}, process.env, { GIT_INDEX_FILE: idx });
  try {
    const blob = git(cwd, 'hash-object -w --stdin', { input: texto });
    git(cwd, 'read-tree ' + base, { env });
    git(cwd, 'update-index --add --cacheinfo 100644,' + blob + ',' + ARCHIVO, { env });
    const tree = git(cwd, 'write-tree', { env });
    const c = git(cwd, 'commit-tree ' + tree + ' -p ' + base + ' -F -', { input: msg });
    git(cwd, 'push -q origin ' + c + ':refs/heads/NEXOCHAT');
    return true;
  } catch (e) { return false; } finally { try { fs.unlinkSync(idx); } catch (e) { /* */ } }
}

function foto(cwd, fetch) {
  if (fetch) git(cwd, 'fetch -q origin NEXOCHAT');
  const base = git(cwd, 'rev-parse origin/NEXOCHAT');
  let texto = ''; try { texto = git(cwd, 'show ' + base + ':' + ARCHIVO); } catch (e) { /* no existe: libre */ }
  return { base, turno: leer(texto) };
}

// ¿HEAD lleva dentro rev/<sha7>? Ante la duda, no
function contieneDe(cwd) {
  return (rev) => { try { git(cwd, 'fetch -q origin ' + rev); git(cwd, 'merge-base --is-ancestor FETCH_HEAD HEAD'); return true; } catch (e) { return false; } };
}

// Archivos de mi árbol que cambian de verdad al juntar origin/NEXOCHAT (no los que cambiaron desde una base común: con dos revisiones, una
// encima de la otra, hay varias bases y salían los de la primera, que ya llevo). Choque → todo lo que difiere.
function trae(cwd) {
  let arbol; try { arbol = git(cwd, 'merge-tree --write-tree HEAD origin/NEXOCHAT').split('\n')[0]; } catch (e) { arbol = 'origin/NEXOCHAT'; }
  return git(cwd, 'diff --name-only HEAD ' + arbol).split('\n').filter(Boolean);
}

// o: { cwd, rama, rev, now?, runDe(rev) → run|null, sinFetch? (solo pruebas: decide con la foto que ya tiene) }
function tomar(o) {
  for (let i = 0; i < 4; i++) {
    const now = o.now || Date.now();
    const f = foto(o.cwd, !(o.sinFetch && i === 0));
    const otra = f.turno && f.turno.rama !== o.rama ? f.turno : null;
    const d = decidir(f.turno, { rama: o.rama, contiene: contieneDe(o.cwd) }, otra ? o.runDe(otra.rev) : null, now, otra && otra.sobre ? o.runDe(otra.sobre) : null);
    if (!d.libre) return { ok: false, motivo: d.motivo };
    const linea = o.rama + ' ' + o.rev + ' ' + new Date(now).toISOString() + (d.sobre ? ' ' + d.sobre : '') + '\n';
    if (escribir(o.cwd, f.base, linea, 'Turno de publicar: ' + o.rama + ' ' + o.rev + (f.turno && f.turno.rama !== o.rama ? ' (antes ' + f.turno.rama + ': ' + d.motivo + ')' : '') + ' [skip ci]')) return { ok: true, motivo: d.motivo };
  }
  return { ok: false, motivo: 'no pude escribir el turno en NEXOCHAT (4 intentos)' };
}

// Tras publicar: suelta el turno si es suyo (si es de otra, no lo toca)
function soltar(o) {
  for (let i = 0; i < 4; i++) {
    const f = foto(o.cwd, true);
    if (!f.turno || f.turno.rama !== o.rama) return { ok: true };
    if (escribir(o.cwd, f.base, '', 'Turno de publicar libre: ' + o.rama + ' publicó [skip ci]')) return { ok: true };
  }
  return { ok: false };
}

// La ejecución de CI de un rev/* (la más nueva), por la API de GitHub
function runGh(repo) {
  return (rev) => {
    try {
      const out = execSync("gh api 'repos/" + repo + '/actions/runs?per_page=5&branch=' + encodeURIComponent(rev) + "'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 });
      return (JSON.parse(out).workflow_runs || [])[0] || null;
    } catch (e) { return { status: 'desconocido' }; } // sin red: no se pisa un turno ajeno
  };
}

module.exports = { trae, ARCHIVO, leer, decidir, tomar, soltar, runGh, CADUCA_MS, SIN_CI_MS, VERDE_SIN_PUBLICAR_MS };
