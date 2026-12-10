// docs/REVISION.md paso 6 (bloqueo B4): tras `node tests/sim/subir.js revisar|publicar`, el turno NO se cierra hasta que el CI de esa APK salga verde o
// haya una revisión programada. Programar primero con send_later (45 min revisión, 10 min publicar) y luego anotarla aquí:
//   node tests/sim/ci_aviso.js <trigger_id>      (sin argumento: muestra el estado de lo subido y de los CI en curso en GitHub)
// PORQUÉ: 04-12 la 3219 salió roja a las 16:52 y nadie la vio hasta las 19:13 (dueño: «2 horas perdidas»).
// 10-12 (soluciones B1, B2, B5 del privado):
//  B1 subida.json no se sube a GitHub: la sesión nueva no sabía qué vigilar. Sin lista (o además de ella) se pregunta a GitHub por los CI
//     en curso o rojos de rev/* y NEXOCHAT de las últimas 12 h; con <trigger_id> quedan anotados y el gancho de cierre los vigila.
//  B2 subida.json es una LISTA: mandar P2 a revisión ya no borra la vigilancia de P1 (el tren la pisaba).
//  B5 la espera fija de 35 min no alcanzaba: se dice cuánto falta según el promedio de las últimas 5 corridas verdes del mismo tipo.
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');
const REPO = 'maurizio-bot/nexo-app';
const ESPERA_MIN = { revision: 45, publicar: 10 };
const gh = (url) => JSON.parse(execSync("gh api '" + url + "'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }));

// ── Lista de subidas (B2) ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Cada entrada: { sha, rama, tipo, at, trigger?, verde?, sinCI? }. El formato viejo (un objeto) se lee como lista de uno.
function leer(root) {
  let j = null; try { j = JSON.parse(fs.readFileSync(HU.SUBIDA(root || ROOT), 'utf8')); } catch (e) { return []; }
  const l = Array.isArray(j) ? j : j && j.sha ? [j] : [];
  // aviso viejo (ci_aviso.json, una sola subida)
  let av = null; try { av = JSON.parse(fs.readFileSync(path.join(path.dirname(HU.SUBIDA(root || ROOT)), 'ci_aviso.json'), 'utf8')); } catch (e) { /* */ }
  if (av) l.forEach((s) => { if (!s.trigger && av.sha === s.sha) s.trigger = av.trigger; });
  return l;
}
function grabar(root, l) { fs.writeFileSync(HU.SUBIDA(root || ROOT), JSON.stringify(l.slice(-12))); }
function anotar(root, e) { const l = leer(root).filter((s) => !(s.sha === e.sha && s.rama === e.rama)); l.push(e); grabar(root, l); }
const tipoDe = (rama) => (/^rev\//.test(rama || '') ? 'revision' : 'publicar');
// Un rojo deja de frenar cuando hay una subida más nueva del mismo tipo (el arreglo ya va en camino y se vigila ésa).
const superado = (l, s) => l.some((o) => o !== s && (o.tipo || tipoDe(o.rama)) === (s.tipo || tipoDe(s.rama)) && Date.parse(o.at) > Date.parse(s.at));

// H1 (09-12): el mismo commit puede tener dos ejecuciones (la revisión en rev/* y la publicación en NEXOCHAT): se mira la de `rama`.
function estadoCI(sha, rama) {
  try {
    const j = gh('repos/' + REPO + '/actions/runs?head_sha=' + sha + '&per_page=5');
    const runs = (j.workflow_runs || []).filter((w) => !rama || w.head_branch === rama);
    const r = runs.find((w) => /apk/i.test(w.name || w.path || '')) || runs[0];
    if (!r) return { estado: 'sin_run' };
    return { estado: r.status === 'completed' ? (r.conclusion === 'success' ? 'verde' : 'rojo') : 'en_curso', run: r.run_number, url: r.html_url, inicio: r.run_started_at || r.created_at };
  } catch (e) { return { estado: 'desconocido' }; }
}

// ── GitHub (B1, B5) ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const esApk = (w) => /build-apk/.test(w.path || '') || /apk/i.test(w.name || '');
function corridas(fuente) { return ((fuente || (() => gh('repos/' + REPO + '/actions/runs?per_page=60')))().workflow_runs || []).filter(esApk); }
// Lo que hay que vigilar según GitHub: por rama (rev/* o NEXOCHAT), su corrida más reciente de las últimas 12 h si está en curso o roja.
function pendientesGitHub(runs, ahora) {
  ahora = ahora || Date.now(); const vistas = new Set(), out = [];
  for (const w of runs) {
    const rama = w.head_branch || '';
    if (!(rama === 'NEXOCHAT' || /^rev\//.test(rama)) || vistas.has(rama)) continue;
    vistas.add(rama);
    if (ahora - Date.parse(w.created_at) > 12 * 3600000) continue;
    const estado = w.status === 'completed' ? (w.conclusion === 'success' ? 'verde' : w.conclusion === 'cancelled' ? 'cancelado' : 'rojo') : 'en_curso';
    // un rojo de rev/* con una revisión más nueva detrás ya está superado (el arreglo va en ésa; mismo criterio que la lista)
    const superadoRev = estado === 'rojo' && /^rev\//.test(rama) && runs.some((o) => /^rev\//.test(o.head_branch || '') && Date.parse(o.created_at) > Date.parse(w.created_at));
    if (estado === 'en_curso' || (estado === 'rojo' && !superadoRev)) out.push({ sha: w.head_sha, rama, tipo: tipoDe(rama), estado, run: w.run_number, inicio: w.run_started_at || w.created_at });
  }
  return out;
}
// Minutos que tarda de promedio una corrida verde de ese tipo (últimas 5); null si no hay datos.
function duracionMedia(runs, tipo) {
  const d = runs.filter((w) => w.status === 'completed' && w.conclusion === 'success' && tipoDe(w.head_branch) === tipo && (tipo === 'publicar' ? w.head_branch === 'NEXOCHAT' : true))
    .slice(0, 5).map((w) => (Date.parse(w.updated_at) - Date.parse(w.run_started_at || w.created_at)) / 60000).filter((m) => m > 0);
  return d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : null;
}
function falta(runs, tipo, inicio, ahora) {
  const m = duracionMedia(runs, tipo) || ESPERA_MIN[tipo];
  const pasado = inicio ? ((ahora || Date.now()) - Date.parse(inicio)) / 60000 : 0;
  return { media: m, faltan: Math.max(1, Math.round(m - pasado)) };
}
module.exports = { estadoCI, leer, grabar, anotar, superado, tipoDe, pendientesGitHub, duracionMedia, falta, corridas, ESPERA_MIN };

if (require.main === module) {
  const id = process.argv[2];
  if (id && !/^trig_/.test(id)) { console.log('✗ Eso no es un trigger_id de send_later (trig_…).'); process.exit(1); }
  let runs = []; try { runs = corridas(); } catch (e) { console.log('(no pude preguntar a GitHub: ' + (e.message || '').split('\n')[0] + ')'); }
  const lista = leer(ROOT), ahora = Date.now();
  for (const s of lista.filter((x) => !x.verde)) {
    const e = s.sinCI ? { estado: 'verde' } : estadoCI(s.sha, s.rama);
    if (e.estado === 'verde') s.verde = true;
    const f = e.estado === 'en_curso' ? falta(runs, s.tipo || tipoDe(s.rama), e.inicio, ahora) : null;
    console.log('Subida ' + s.sha.slice(0, 7) + ' a ' + s.rama + ': CI ' + e.estado + (e.run ? ' #' + e.run : '') + (f ? ' (faltan ~' + f.faltan + ' min; suele tardar ' + f.media + ')' : '') +
      (e.estado === 'rojo' && superado(lista, s) ? ' (ya hay una subida más nueva)' : '') + (s.trigger ? ' · vigilada ' + s.trigger : ''));
    if (id && !s.verde && !s.trigger) s.trigger = id;
  }
  // B1: lo que GitHub tiene en curso o rojo y la lista no conoce (otra sesión lo subió)
  for (const p of pendientesGitHub(runs, ahora).filter((p) => !lista.some((s) => s.sha === p.sha && s.rama === p.rama))) {
    const f = p.estado === 'en_curso' ? falta(runs, p.tipo, p.inicio, ahora) : null;
    console.log('GitHub: ' + p.rama + ' (' + p.sha.slice(0, 7) + ') CI ' + p.estado + ' #' + p.run + (f ? ' (faltan ~' + f.faltan + ' min)' : '') + (p.estado === 'rojo' ? ': ROJO, arreglar ya' : ''));
    if (id && p.estado === 'en_curso') lista.push({ sha: p.sha, rama: p.rama, tipo: p.tipo, at: p.inicio, trigger: id, deGitHub: true });
  }
  if (!lista.length && !pendientesGitHub(runs, ahora).length) console.log('Nada pendiente de vigilar (ni subidas de esta sesión ni CI en curso o rojo en GitHub).');
  if (lista.length) grabar(ROOT, lista);
  if (id) console.log('✓ Revisión del CI anotada (' + id + ') para lo que está en curso.');
}
