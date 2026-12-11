// Gancho Stop (.claude/settings.json), docs/REVISION.md bloqueo B4 (dueño 08-12: «reglas inquebrantables… bloqueos reales»).
// NO deja cerrar el turno (sale con 2: Claude sigue trabajando con el motivo) si:
//   1. hay código cambiado sin commit en el repo o en un worktree (se perdería al reciclarse el contenedor);
//   2. hay commits locales que no están en ninguna rama de GitHub (05-12 y 06-12 se perdió trabajo así);
//   3. lo último que subió subir.js tiene el CI en rojo, o en curso sin revisión programada (node tests/sim/ci_aviso.js <trigger_id>);
//   4. (B22, dueño 10-12) hay una espera en curso (zona o CI vigilado) y nada nuevo en 20 min: «Nunca parado», tomar el Relleno.
// L4 (reglas v3, 11-12): los motivos DUROS (1–3, B26, L3 contexto > 230 000, C tope de 3 h) frenan hasta 3 veces seguidas aunque se
// cierre de nuevo; al 4.º se deja pasar (nunca atrapa) y queda en builds/saltos.log, que se muestra al entrar el turno siguiente.
// El aviso B22 frena una vez por cierre (stop_hook_active): si tras el aviso se vuelve a cerrar, deja pasar; K1 (11-12):
// si pasa así estando parada, queda apuntado en builds/parado.log (la revisora lo ve y despierta a la sesión, K3).
// Prueba: node tests/sim/ganchos.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');
const sh = (c, cwd) => execSync(c, { cwd: cwd || ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }).trim();

function carpetas(root) {
  try { return sh('git worktree list --porcelain', root).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9)).filter((d) => fs.existsSync(d)); } catch (e) { return [root]; }
}
// 11-12 (ejecutor: el cierre gastaba turnos en vacío mientras su zona corría en fondo): carpetas con una zona.js VIVA. Su código sin
// commit es justo lo que esa zona prueba (el commit se niega hasta que selle, B1): no frena el cierre por eso y se dice en una línea.
function zonasVivas() {
  const out = new Map();
  let ps = []; try { ps = sh('pgrep -f "tests/sim/zona\\.js"').split('\n').filter((x) => x && Number(x) !== process.pid); } catch (e) { return out; }
  for (const pid of ps) {
    try {
      const args = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0');
      const z = args.find((a) => /(^|\/)tests\/sim\/zona\.js$/.test(a)); if (!z) continue;
      const cwd = fs.readlinkSync('/proc/' + pid + '/cwd');
      out.set(path.resolve(cwd, z, '../../..'), Number(pid));
    } catch (e) { /* ya terminó */ }
  }
  return out;
}
function problemas(root, estadoCI, o) {
  root = root || ROOT; const p = []; o = o || {};
  const vivas = new Map(); for (const [k, v] of (o.zonas || zonasVivas())) { let r = k; try { r = fs.realpathSync(k); } catch (e) { /* */ } vivas.set(r, v); }
  for (const d of carpetas(root)) {
    let cod = [];
    try { cod = sh('git status --porcelain --untracked-files=all', d).split('\n').map((l) => l.replace(/^\s*\S{1,2}\s+/, '').replace(/^.* -> /, '').trim()).filter(HU.cuenta); } catch (e) { /* no es repo */ }
    let real = d; try { real = fs.realpathSync(d); } catch (e) { /* */ }
    if (cod.length && vivas.has(real)) { if (o.notas) o.notas.push('Zona viva (pid ' + vivas.get(real) + ') probando ' + cod.length + ' archivo(s) sin commit en ' + d + ': se suben al salir verde.'); continue; }
    if (cod.length) p.push('Código sin commit en ' + d + ' (' + cod.slice(0, 3).join(', ') + (cod.length > 3 ? '…' : '') + '): `node tests/sim/zona.js`, commit y push a tu rama (o descártalo si no sirve).');
  }
  try {
    const sueltos = sh('git log --branches --not --remotes --format=%h%x20%s', root).split('\n').filter(Boolean);
    if (sueltos.length) p.push(sueltos.length + ' commit(s) locales que no están en GitHub (' + sueltos.slice(0, 2).map((s) => s.slice(0, 60)).join(' | ') + '): empújalos a tu rama. Si es una rama vieja sin trabajo tuyo, bórrala (git branch -D).');
  } catch (e) { /* sin git */ }
  // B2 (10-12): subida.json es una lista; se vigila CADA subida sin resolver (el tren ya no pisa la anterior)
  const CA = require('./ci_aviso'); const lista = CA.leer(root); let cambio = false;
  for (const sub of lista.filter((s) => !s.verde)) {
    const e = sub.sinCI ? { estado: 'verde' } : (estadoCI || CA.estadoCI)(sub.sha, sub.rama);
    if (e.estado === 'verde') { sub.verde = true; cambio = true; }
    else if (e.estado === 'rojo') { if (!CA.superado(lista, sub)) p.push('El CI de lo subido (' + sub.sha.slice(0, 7) + ' a ' + sub.rama + (e.run ? ', #' + e.run : '') + ') salió ROJO: arréglalo ya (zona → `subir.js revisar` otra vez, o revertir), sin esperar al dueño.'); }
    else if ((e.estado === 'en_curso' || e.estado === 'sin_run') && !sub.trigger) {
      p.push('El CI de lo subido (' + sub.sha.slice(0, 7) + ' a ' + sub.rama + ') sigue en curso y no hay revisión programada: send_later a ~' + CA.ESPERA_MIN[sub.tipo || CA.tipoDe(sub.rama)] + ' min y `node tests/sim/ci_aviso.js <trigger_id>`.');
    }
  }
  if (cambio) try { CA.grabar(root, lista); } catch (x) { /* */ }
  return p;
}
// ── H3 (dueño 09-12, docs/REVISION.md B9 y B10) ─────────────────────────────────────────────────────────────────────────────────
// B9 reloj: horas desde la última APK verde (la release nightly-N más reciente: el CI solo la crea si todo salió verde). A las 2 h con
// código listo (commits de código en la rama que no están en NEXOCHAT) se pide cerrar el paquete con lo verde; tope 3 h.
// B10 contexto: lee el uso de la transcripción; a ~180 000 tokens avisa, pasados ~200 000 pide cerrar al terminar el paquete.
// En el cierre frenan una vez (exit 2, como B4) y no repiten: el reloj cada 30 min, el contexto al cruzar 180k, 200k y cada +20k.
const RELOJ_PIDE_H = 2, RELOJ_TOPE_H = 3, RELOJ_REPITE_MIN = 30, CTX_AVISO = 180000, CTX_CIERRE = 200000, CTX_PASO = 20000;
const BUILDS = (root) => path.dirname(HU.SUBIDA(root));
const leerJ = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const grabarJ = (f, o) => { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); } catch (e) { /* */ } };
function apkDeGitHub() {
  const j = JSON.parse(execSync("gh api 'repos/maurizio-bot/nexo-app/releases?per_page=5'", { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }));
  const r = (j || []).filter((x) => /^nightly-\d+$/.test(x.tag_name || '')).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  return r ? { at: Date.parse(r.published_at || r.created_at), tag: r.tag_name } : null;
}
// Última APK verde; se guarda 10 min en builds/ultima_apk.json para no llamar a GitHub en cada cierre.
function ultimaAPK(root, ahora, fuente) {
  const f = path.join(BUILDS(root), 'ultima_apk.json'); const c = leerJ(f);
  if (c && c.at && ahora - c.leido < 10 * 60000) return c;
  try { const r = (fuente || apkDeGitHub)(); if (r && r.at) { const o = Object.assign({ leido: ahora }, r); grabarJ(f, o); return o; } } catch (e) { /* sin red */ }
  return c && c.at ? c : null;
}
// Archivos de código en la rama que aún no están en NEXOCHAT (los que cuentan para la huella: todo menos docs y .md).
function codigoListo(root) {
  try { return [...new Set(sh('git log origin/NEXOCHAT..HEAD --name-only --format=', root).split('\n').filter(HU.cuenta))]; } catch (e) { return []; }
}
function reloj(root, o) {
  o = o || {}; const ahora = o.ahora || Date.now();
  const apk = ultimaAPK(root, ahora, o.fuenteAPK);
  if (!apk) return { texto: 'Reloj (B9): no pude leer la última APK verde (sin red); la cadencia es APK verde cada 1–2 h, tope 3 h.', pide: false };
  const horas = (ahora - apk.at) / 3600000, listo = codigoListo(root);
  const hm = Math.floor(horas) + ' h ' + String(Math.floor((horas % 1) * 60)).padStart(2, '0') + ' min';
  let texto = 'Reloj (B9): última APK verde ' + apk.tag + ' hace ' + hm + (listo.length ? '; código listo sin publicar: ' + listo.length + ' archivo(s)' : '') + '.';
  const pide = horas >= RELOJ_PIDE_H && listo.length > 0;
  if (pide) texto += (horas >= RELOJ_TOPE_H ? ' PASÓ EL TOPE DE 3 h:' : ' Ya son 2 h:') + ' cierra el paquete con lo que está verde (zona → `node tests/sim/subir.js revisar`) y lo demás va en el siguiente.';
  return { texto, pide, horas };
}
// Tokens de contexto de la última respuesta del hilo principal (no de subagentes), leyendo solo la cola de la transcripción.
function tokensTranscripcion(file) {
  let fd; try {
    fd = fs.openSync(file, 'r'); const tam = fs.fstatSync(fd).size, n = Math.min(tam, 4 << 20), b = Buffer.alloc(n);
    fs.readSync(fd, b, 0, n, tam - n);
    const lineas = b.toString('utf8').split('\n');
    for (let i = lineas.length - 1; i >= 0; i--) {
      let e; try { e = JSON.parse(lineas[i]); } catch (x) { continue; }
      const u = e && !e.isSidechain && e.message && e.message.usage;
      if (u) return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
    }
  } catch (e) { /* sin transcripción */ } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (x) { /* */ } }
  return null;
}
function contexto(tokens) {
  if (!tokens || tokens < CTX_AVISO) return { nivel: 0, texto: tokens ? 'Contexto (B10): ~' + Math.round(tokens / 1000) + ' 000 tokens.' : '' };
  const k = Math.round(tokens / 1000) + ' 000';
  if (tokens < CTX_CIERRE) return { nivel: 1, texto: 'Contexto (B10): ~' + k + ' tokens; al llegar a ~200 000 se cierra la sesión: no empieces un paquete grande.' };
  return { nivel: 2, texto: 'Contexto (B10): ~' + k + ' tokens (pasó ~200 000): al terminar el paquete en curso, cierra la sesión: TRASPASO.md, todo subido, `candado.js soltar`, create_session «Sigue» y aviso en una línea.' };
}
// Para el gancho de cierre: lo que hay que decir AHORA (respetando cuándo se dijo antes, en builds/avisos_h3.json).
function avisosH3(root, entrada, o) {
  o = o || {}; root = root || ROOT; entrada = entrada || {};
  const ahora = o.ahora || Date.now(), f = path.join(BUILDS(root), 'avisos_h3.json');
  let m = leerJ(f) || {}; if (m.sesion !== (entrada.session_id || '')) m = { sesion: entrada.session_id || '' };
  const out = [];
  const r = reloj(root, Object.assign({}, o, { ahora }));
  if (r.pide && (!m.reloj || ahora - m.reloj >= RELOJ_REPITE_MIN * 60000)) { out.push(r.texto); m.reloj = ahora; }
  const tok = o.tokens !== undefined ? o.tokens : (entrada.transcript_path ? tokensTranscripcion(entrada.transcript_path) : null);
  const c = contexto(tok);
  const marca = c.nivel === 2 ? CTX_CIERRE + Math.floor((tok - CTX_CIERRE) / CTX_PASO) * CTX_PASO : c.nivel === 1 ? CTX_AVISO : 0;
  if (marca && marca > (m.ctx || 0)) { out.push(c.texto); m.ctx = marca; }
  if (out.length) grabarJ(f, m);
  return out;
}
// ── B22 «Nunca parado» (dueño 10-12: «siempre hay algo que hacer; que se queden parados no me parece»; docs/REVISION.md) ─────────
// Causa medida: 10-12 12:58 una sesión cerró el turno con «espero la zona (~1 h)» y no hizo nada en esa hora; B4 la dejaba pasar.
// Si hay una espera en curso (zona.js corriendo, o un CI en curso con su revisión programada) y en 20 min no hubo trabajo nuevo
// (ningún archivo cambiado ni commit, en el repo o en un worktree), no deja cerrar el turno: frena una vez y repite a los 30 min.
// K1 (dueño 11-12 15:55, docs/parches/huecos_flujo_11-12.md; medido: 15:20–15:50 quieto con #3305 corriendo porque acababa de hacer
// commit de su paquete y B22 callaba 30 min tras avisar): el trabajo que cuenta es un RELLENO VIVO: otra carpeta (worktree o rama del
// paquete siguiente) con cambios de hace < 20 min o un commit suyo de hace < 20 min. La carpeta donde corre la zona y lo que ya está
// en revisión (subidas sin verde) NO cuentan. Y frena en cada cierre (sin los 30 min de silencio).
const PARADO_MIN = 20;
function pidsZona() {
  try { return sh('pgrep -f "tests/sim/zona\\.js"').split('\n').filter((p) => p && Number(p) !== process.pid); } catch (e) { return []; }
}
function zonaCorriendo() { return pidsZona().length > 0; }
function carpetasZona() { return pidsZona().map((p) => { try { return fs.realpathSync('/proc/' + p + '/cwd'); } catch (e) { return null; } }).filter(Boolean); }
function esperasEnCurso(root, o) {
  const out = [];
  if (o.zona !== undefined ? o.zona : zonaCorriendo()) out.push('una zona.js corriendo');
  const CA = require('./ci_aviso');
  for (const sub of CA.leer(root).filter((s) => !s.verde && !s.sinCI && s.trigger)) {
    let e = { estado: '' }; try { e = (o.estadoCI || CA.estadoCI)(sub.sha, sub.rama); } catch (x) { /* sin red */ }
    if (e.estado === 'en_curso' || e.estado === 'sin_run') out.push('el CI de ' + String(sub.sha).slice(0, 7) + ' en ' + sub.rama);
  }
  return out;
}
// K1: ¿hay un relleno vivo? En una carpeta que no es la de la zona ni tiene en su HEAD lo que está en revisión: un archivo cambiado sin
// commit modificado hace < `min` minutos, o su último commit de hace < `min` minutos.
function rellenoVivo(root, ahora, min, o) {
  const desde = ahora - min * 60000, real = (d) => { try { return fs.realpathSync(d); } catch (e) { return d; } };
  const zonas = (o.zonaDir !== undefined ? [o.zonaDir] : carpetasZona()).map(real);
  const enRevision = require('./ci_aviso').leer(root).filter((s) => !s.verde && s.sha).map((s) => s.sha);
  for (const d of carpetas(root)) {
    if (zonas.includes(real(d))) continue;
    let head = ''; try { head = sh('git rev-parse HEAD', d); } catch (e) { continue; }
    if (enRevision.some((x) => { try { sh('git merge-base --is-ancestor ' + head + ' ' + x, d); return true; } catch (e) { return false; } })) continue;
    try { const t = Number(sh('git log -1 --format=%ct', d)) * 1000; if (t >= desde && t <= ahora) return true; } catch (e) { /* */ }
    let l = []; try { l = sh('git status --porcelain --untracked-files=all', d).split('\n').filter(Boolean).map((x) => x.replace(/^\s*\S{1,2}\s+/, '').replace(/^.* -> /, '').trim()); } catch (e) { continue; }
    for (const f of l) { try { const m = fs.statSync(path.join(d, f)).mtimeMs; if (m >= desde && m <= ahora) return true; } catch (e) { /* borrado */ } }
  }
  return false;
}
function parado(root, entrada, o) {
  o = o || {}; root = root || ROOT; entrada = entrada || {};
  const ahora = o.ahora || Date.now(), f = path.join(BUILDS(root), 'avisos_h3.json');
  const esperas = esperasEnCurso(root, o);
  if (!esperas.length || rellenoVivo(root, ahora, PARADO_MIN, o)) return null;
  let m = leerJ(f) || {}; if (m.sesion !== (entrada.session_id || '')) m = { sesion: entrada.session_id || '' };
  m.parado = ahora; grabarJ(f, m);
  return 'Hay una espera en curso (' + esperas.join('; ') + ') y nada nuevo en ' + PARADO_MIN + ' min: toma el siguiente punto del Relleno (R1–R6, docs/REVISION.md «Nunca parado») o di cuál excepción aplica (decisión del dueño que frena todo o cierre por contexto). El límite semanal NO es excepción (dueño 11-12): se ahorra trabajando, no parando.';
}
// ── B26 (dueño 11-12: «en cuanto sale una APK verde se actualicen los documentos»; docs/REVISION.md Paso 4.3) ─────────────────────
// Misma fuente que el reloj B9. Lógica en docs_al_dia.js (puro). Sin dato de APK o sin TRASPASO legible no frena.
function docsAlDia(root, o) {
  o = o || {}; root = root || ROOT; const ahora = o.ahora || Date.now();
  const apk = ultimaAPK(root, ahora, o.fuenteAPK);
  let tr = o.traspaso; if (tr === undefined) { try { tr = sh('git show origin/NEXOCHAT:TRASPASO.md', root); } catch (e) { tr = null; } }
  let ar = o.areas; if (ar === undefined) { try { ar = sh('git show origin/NEXOCHAT:docs/AREAS.md', root); } catch (e) { ar = null; } }
  return require('./docs_al_dia').motivoTraspaso(apk, tr, ahora, ar);
}
// K1: la salida de emergencia (2.º cierre, stop_hook_active) no frena, pero si la sesión está parada lo deja apuntado
function apuntarParado(root, entrada, o) {
  root = root || ROOT; o = o || {};
  const q = parado(root, entrada, o); if (!q) return false;
  try { fs.mkdirSync(BUILDS(root), { recursive: true }); fs.appendFileSync(path.join(BUILDS(root), 'parado.log'), new Date(o.ahora || Date.now()).toISOString() + ' ' + ((entrada || {}).session_id || '?') + ' cerró parada: ' + q.slice(0, 200) + '\n'); } catch (e) { /* */ }
  return true;}
module.exports = { problemas, zonasVivas, reloj, contexto, tokensTranscripcion, avisosH3, codigoListo, parado, apuntarParado, ultimaAPK, docsAlDia };
if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let j = {}; try { j = JSON.parse(raw || '{}'); } catch (e) { /* */ }
    const R = require('./reglas_v3'), ahora = Date.now();
    if (!process.env.CLAUDE_CODE_SESSION_ID && j.session_id) process.env.CLAUDE_CODE_SESSION_ID = j.session_id;
    // K7 (11-12): cada cierre de turno refresca el candado de esta sesión (si es suyo)
    let mio = false;
    try { const C = require('./candado'), d = C.leer(ROOT).datos; mio = !!(d && d.sesion && d.sesion === process.env.CLAUDE_CODE_SESSION_ID); if (mio) require('./candado').refrescar(ROOT); } catch (e) { /* */ }
    const notas = [];
    let p = []; try { p = problemas(ROOT, undefined, { notas }); } catch (e) { p = []; }
    try { const d = docsAlDia(ROOT); if (d) p.push(d); } catch (e) { /* B26: sin red no frena */ }
    const tok = j.transcript_path ? tokensTranscripcion(j.transcript_path) : null;
    try { const c = R.cierreContexto({ tokens: tok, traspasoAt: tok >= R.CTX_DURO ? R.traspasoAt(ROOT) : null, candadoMio: mio, ahora }); if (c) p.push(c); } catch (e) { /* */ }
    try {
      const CA = require('./ci_aviso');
      const enCurso = CA.leer(ROOT).some((s) => !s.verde && !s.sinCI && /^rev\//.test(s.rama || '') && ahora - Date.parse(s.at || 0) < 90 * 60000);
      const t = R.topeCierre({ horas: R.horasAPK(ROOT, ahora), codigoListo: codigoListo(ROOT).filter(R.esApp).length, revisionEnCurso: enCurso });
      if (t) p.push(t);
    } catch (e) { /* */ }
    // K1: la salida de emergencia (2.º cierre) sin motivos duros no frena, pero si la sesión está parada queda apuntado
    if (j.stop_hook_active && !p.length) { try { apuntarParado(ROOT, j); } catch (e) { /* */ } }
    let a = []; try { a = j.stop_hook_active ? [] : avisosH3(ROOT, j); } catch (e) { a = []; }
    let q = null; try { q = p.length || j.stop_hook_active ? null : parado(ROOT, j); } catch (e) { q = null; }
    const r = R.decidirCierre(ROOT, j, p, a, q, ahora);
    if (r.err) process.stderr.write(r.err);
    else if (notas.length) process.stdout.write(JSON.stringify({ systemMessage: notas[0] }) + '\n'); // una línea, sin frenar
    process.exit(r.code);
  });
}
