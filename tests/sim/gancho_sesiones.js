// B25 (11-12, causa medida): la sesión de TRABAJO (la que empezó con «Sigue…») no lee transcripciones de otras sesiones
// (list_events / get_event). El estado sale del TRASPASO y de GitHub; para cerrar la sesión anterior basta `get_session`.
// PORQUÉ: CLAUDE.md lo decía («ni transcripciones de otras sesiones») y no había gancho: el 10-12 17:29 la sesión de trabajo leyó
// 76 KB de la transcripción de la anterior al empezar (tokens de contexto que luego arrastra en cada paso). Las sesiones que el dueño
// abre para revisar o platicar no empiezan con «Sigue» y siguen pudiendo leerlas.
'use strict';
const fs = require('fs');

// Primer mensaje escrito (no de herramienta) de la transcripción .jsonl
function primerMensaje(file) {
  let txt = '';
  try { txt = fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
  for (const l of txt.split('\n')) {
    if (!l.includes('"user"')) continue;
    let j; try { j = JSON.parse(l); } catch (e) { continue; }
    if (j.type !== 'user' || j.isMeta || !j.message || j.message.role !== 'user') continue;
    const c = j.message.content;
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) { const t = c.find((p) => p && p.type === 'text'); if (t) return t.text; if (c.some((p) => p && p.type === 'tool_result')) continue; }
  }
  return null;
}
const esDeTrabajo = (primero) => typeof primero === 'string' && /^\s*sigue\b/i.test(primero);

function decidir(entrada) {
  entrada = entrada || {};
  if (!/^mcp__claude-code-remote__(list_events|get_event)$/.test(entrada.tool_name || '')) return null;
  if (!entrada.transcript_path || !esDeTrabajo(primerMensaje(entrada.transcript_path))) return null;
  return { no: 'transcripción de otra sesión negada (B25, docs/REVISION.md): la sesión de trabajo no lee transcripciones. El estado sale del ' +
    'TRASPASO (origin/NEXOCHAT), de `git ls-remote` y de la lista del CI; para cerrar la sesión anterior basta `get_session` (unpushed_work, estado).' };
}

module.exports = { decidir, primerMensaje, esDeTrabajo };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let r = null;
    try { r = decidir(JSON.parse(raw || '{}')); } catch (e) { r = null; }
    if (r && r.no) { process.stderr.write('✗ ' + r.no + '\n'); process.exit(2); }
    process.exit(0);
  });
}
