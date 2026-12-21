// B7 (dueño 08-12: «si realmente limitan los errores, aplícalas»): CANDADO (de sesión única hasta el 13-12; hoy POR PAQUETE, abajo). Solo la sesión que tiene el candado puede
// hacer commit con código (gancho_bash.js, junto con B1) y subir (subir.js). PORQUÉ: el 07-12 dos sesiones hicieron 2 h el mismo plan y
// chocaron al subir; el 08-12 tres sesiones a la vez se rompían pruebas entre sí. «Una sola sesión toca código» era regla escrita.
// El candado vive en GitHub, rama `candado-codigo`, archivo candado.json { sesion, at, vivo, nota }. Se toma y se refresca con un push
// «con contrato» (--force-with-lease sobre lo leído): si dos sesiones lo toman a la vez, una sola gana.
// Caduca a las CADUCA_H horas sin refrescar (zona.js y subir.js lo refrescan): una sesión que se cerró sin soltarlo no traba a la
// siguiente más que eso; antes de eso, quitárselo a otra sesión pide permiso al dueño (el gancho de Bash pregunta por --forzar).
// Uso: node tests/sim/candado.js [estado|tomar <tema> --archivos a,b [--forzar]|soltar|refrescar]
'use strict';
const { execSync } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
// K7 (dueño 11-12, huecos_flujo_11-12.md: el candado de una sesión muerta trabó 2 h): caduca a los 45 min sin refrescar; lo refrescan
// zona.js, subir.js, cada commit (gancho_bash.js) y cada cierre de turno (gancho_stop.js)
const RAMA = 'candado-codigo', ARCH = 'candado.json', CADUCA_H = 0.75;
const sh = (c, o) => execSync(c, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 30000 }, o || {})).trim();
const yo = () => process.env.CLAUDE_CODE_SESSION_ID || '';

// Dueño 13-12 («Dos ejecutores»): candado POR PAQUETE. candado.json = { paquetes: [{ sesion, tema, archivos, at, vivo }] }: hasta
// MAX_PAQ sesiones a la vez, cada una con ≤ MAX_PAT patrones (archivo o carpeta/) que no se solapan con los de otra (como los bloqueos
// por ruta de Git LFS / Perforce). Lo COMUN lo pueden tocar todos (choques triviales al juntar). El formato viejo { sesion, … } se lee
// como un paquete con archivos ['*'] (traba todo, como antes).
const MAX_PAQ = 2, MAX_PAT = 3; // MAX_PAT 3: dueño 20-12 12:30 por coordinador (#95b android/app/ + plugins/ + src/ui/); el solape sigue negado
// tests/ comunes (revisora 20-12 11:20): sin «*», una rama plugins/ + src/net/ + tests/ cabe en 2 patrones; el choque real lo atrapa el merge
const COMUNES = [/^NOVEDADES\.md$/, /^tests\//, /^src\/i18n\/[a-z-]+_b\.js$/i, /^docs\//, /^TRASPASO\.md$/, /^\.gitignore$/]; // .gitignore: revisora XEtKe 21-12 (tren4: src/+plugins/+android/ + .gitignore = 4 patrones)
const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');
const cubre = (pat, f) => { pat = norm(pat); f = norm(f); return pat === '*' || f === pat || (pat.endsWith('/') && f.startsWith(pat)); };
const solapan = (a, b) => { a = norm(a); b = norm(b); return a === '*' || b === '*' || cubre(a, b) || cubre(b, a) || (a.endsWith('/') && b.endsWith('/') && (a.startsWith(b) || b.startsWith(a))); };
const comun = (f) => COMUNES.some((re) => re.test(norm(f)));

// Lee el candado de GitHub: { sha, datos: { paquetes: [...] } } (paquetes vacío si no hay rama o está suelto)
function leer(root) {
  root = root || ROOT;
  let sha = '';
  try { sha = (sh('git ls-remote origin refs/heads/' + RAMA, { cwd: root }).split(/\s+/)[0] || ''); } catch (e) { throw new Error('no pude leer el candado en GitHub (' + (e.message || '').split('\n')[0] + ')'); }
  if (!sha) return { sha: '', datos: null, paquetes: [] };
  sh('git fetch -q origin ' + RAMA, { cwd: root });
  let datos = null; try { datos = JSON.parse(sh('git show ' + sha + ':' + ARCH, { cwd: root })); } catch (e) { datos = null; }
  let paquetes = [];
  if (datos && Array.isArray(datos.paquetes)) paquetes = datos.paquetes.filter((p) => p && p.sesion);
  else if (datos && datos.sesion) paquetes = [{ sesion: datos.sesion, tema: datos.nota || '', archivos: ['*'], at: datos.at, vivo: datos.vivo }];
  const mio = (s) => paquetes.find((p) => p.sesion === s) || null;
  // `datos` (compatibilidad: gancho_stop y el estado): el paquete de ESTA sesión si tiene, si no el primero
  return { sha, paquetes, datos: mio(yo()) || paquetes[0] || null };
}
const caducado = (d, ahora) => !d || !d.vivo || ((ahora || Date.now()) - Date.parse(d.vivo)) > CADUCA_H * 3600000;
const vivos = (c, ahora) => c.paquetes.filter((p) => !caducado(p, ahora));
// hora de México (UTC−6, CLAUDE.md) de un ISO: «desde hh:mm» para salir al instante sabiendo de quién es
const hhmm = (iso) => { const d = new Date(Date.parse(iso) - 6 * 3600e3); return isNaN(d) ? '??:??' : d.toISOString().slice(11, 16) + ' MX'; };
const desc = (p) => p.sesion.slice(0, 8) + (p.tema ? ' «' + p.tema + '»' : '') + ' [' + (p.archivos || []).join(', ') + ']';
// ¿Puede esta sesión tocar estos archivos? → null (sí) o el motivo (no). Sin archivos: ¿tiene un paquete vivo?
function motivoNo(root, sesion, archivos) {
  sesion = sesion || yo();
  if (!sesion) return 'no sé qué sesión soy (falta CLAUDE_CODE_SESSION_ID)';
  let c; try { c = leer(root); } catch (e) { return e.message; }
  const p = c.paquetes.find((x) => x.sesion === sesion);
  if (p && caducado(p)) return 'tu candado caducó (' + Math.round(CADUCA_H * 60) + ' min sin refrescar): vuelve a tomarlo con `node tests/sim/candado.js tomar <tema> --archivos a,b`';
  if (!p) {
    const otros = vivos(c);
    return 'no tienes candado de paquete (B7): tómalo con `node tests/sim/candado.js tomar <tema> --archivos a,b` (máx. ' + MAX_PAT + ' patrones, sin solaparse)' +
      (otros.length ? '; ocupado por ' + otros.map((o) => desc(o) + ' desde ' + hhmm(o.at)).join(' · ') : '; está libre');
  }
  // un archivo común es libre salvo que otro paquete vivo lo nombre (p. ej. quien arregla tests/sim/candado.js lo toma explícito)
  const deOtro = (f) => vivos(c).some((o) => o.sesion !== sesion && (o.archivos || []).some((pat) => pat !== '*' && cubre(pat, f)));
  const fuera = (archivos || []).filter((f) => !(p.archivos || []).some((pat) => cubre(pat, f)) && (!comun(f) || deOtro(f)));
  if (fuera.length) return 'estos archivos no son de tu paquete «' + (p.tema || '') + '» [' + (p.archivos || []).join(', ') + ']: ' + fuera.slice(0, 4).join(', ') +
    (fuera.length > 4 ? '…' : '') + ' (amplía con `candado.js tomar <tema> --archivos …` si no los tiene otro)';
  return null;
}
function escribir(root, prev, paquetes) {
  root = root || ROOT;
  const blob = sh('git hash-object -w --stdin', { cwd: root, input: JSON.stringify({ paquetes }, null, 1) + '\n' });
  const tree = sh('git mktree', { cwd: root, input: '100644 blob ' + blob + '\t' + ARCH + '\n' });
  const msg = 'candado: ' + (paquetes.length ? paquetes.map(desc).join(' · ') : 'suelto') + ' [skip ci]';
  const commit = sh('git commit-tree ' + tree + (prev ? ' -p ' + prev : '') + ' -m ' + JSON.stringify(msg), { cwd: root });
  sh('git push -q --force-with-lease=refs/heads/' + RAMA + ':' + (prev || '') + ' origin ' + commit + ':refs/heads/' + RAMA, { cwd: root });
}
function tomar(root, opt) {
  opt = opt || {}; const sesion = opt.sesion || yo();
  if (!sesion) throw new Error('falta CLAUDE_CODE_SESSION_ID');
  const c = leer(root), ahora = new Date().toISOString();
  const mio = c.paquetes.find((p) => p.sesion === sesion);
  const archivos = (opt.archivos && opt.archivos.length ? opt.archivos : (mio ? mio.archivos : [])).map(norm).filter(Boolean);
  if (!archivos.length) throw new Error('di qué archivos toca el paquete: `candado.js tomar <tema> --archivos a,b` (archivo o carpeta/)');
  // revisora 20-12 11:20: «*» trababa TODO el repo durante 40 min de subir.js (A27 parada, #91 sin publicar): solo patrones del paquete
  if (archivos.includes('*')) throw new Error('«*» traba todo el repo: exige --archivos de tu paquete (archivo o carpeta/, máx. ' + MAX_PAT + ')');
  if (archivos.length > MAX_PAT) throw new Error('máx. ' + MAX_PAT + ' patrones por paquete (dueño 13-12; 3 desde 20-12); usa una carpeta/ si son más');
  const otros = c.paquetes.filter((p) => p.sesion !== sesion && (opt.forzar ? false : !caducado(p)));
  if (otros.length >= MAX_PAQ) throw new Error('ya hay ' + otros.length + ' paquetes vivos (máx. ' + MAX_PAQ + '): ' + otros.map(desc).join(' · '));
  const choca = otros.find((p) => (p.archivos || []).some((a) => archivos.some((b) => solapan(a, b))));
  if (choca) throw new Error('se solapa con el paquete de otra sesión: ' + desc(choca) + '. Si esa sesión ya cerró, `--forzar` (pide permiso al dueño) o espera a que caduque');
  const nuevo = { sesion, tema: opt.tema || opt.nota || (mio ? mio.tema : '') || '', archivos, at: mio ? mio.at : ahora, vivo: ahora };
  escribir(root, c.sha, otros.concat([nuevo]));
}
function refrescar(root, sesion) {
  sesion = sesion || yo();
  try { const c = leer(root); const p = c.paquetes.find((x) => x.sesion === sesion); if (p && (p.archivos || [])[0] !== '*') tomar(root, { sesion }); else if (p) escribirViejo(root, c, sesion); } catch (e) { /* refrescar no debe tumbar nada */ }
}
// (el paquete de formato viejo, ['*'], se refresca como paquete con '*': la sesión que lo tenía sigue tapando todo hasta soltarlo)
function escribirViejo(root, c, sesion) { const ahora = new Date().toISOString(); escribir(root, c.sha, c.paquetes.map((p) => p.sesion === sesion ? Object.assign({}, p, { vivo: ahora }) : p).filter((p) => p.sesion === sesion || !caducado(p))); }
function soltar(root, sesion) {
  sesion = sesion || yo();
  const c = leer(root);
  if (!c.paquetes.some((p) => p.sesion === sesion)) { if (!c.paquetes.length) return false; throw new Error('no tienes paquete en el candado (vivos: ' + c.paquetes.map(desc).join(' · ') + ')'); }
  escribir(root, c.sha, c.paquetes.filter((p) => p.sesion !== sesion && !caducado(p)));
  return true;
}
module.exports = { leer, motivoNo, tomar, refrescar, soltar, caducado, comun, cubre, solapan, RAMA, CADUCA_H, MAX_PAQ, MAX_PAT };
if (require.main === module) {
  const [acc = 'estado', ...resto] = process.argv.slice(2);
  try {
    if (acc === 'tomar') {
      const i = resto.indexOf('--archivos'), archivos = i >= 0 ? String(resto[i + 1] || '').split(',').filter(Boolean) : [];
      const tema = resto.filter((x, k) => x !== '--forzar' && k !== i && k !== i + 1).join(' ');
      tomar(ROOT, { forzar: resto.includes('--forzar'), tema, archivos });
      console.log('✓ candado de paquete tomado por esta sesión (' + yo().slice(0, 8) + '); caduca a los ' + Math.round(CADUCA_H * 60) + ' min sin refrescar.');
    }
    else if (acc === 'soltar') console.log(soltar() ? '✓ candado soltado' : 'el candado ya estaba suelto');
    else if (acc === 'refrescar') { refrescar(); console.log('✓ refrescado (si era tuyo)'); }
    else { const c = leer(); console.log(c.paquetes.length ? c.paquetes.map((p) => 'Paquete: ' + desc(p) + ', desde ' + p.at + ', vivo ' + p.vivo + (caducado(p) ? ' (CADUCADO)' : '') + (p.sesion === yo() ? ' — ES DE ESTA SESIÓN' : '')).join('\n') : 'Candado suelto.'); }
  } catch (e) { console.log('✗ ' + e.message); process.exit(1); }
}
