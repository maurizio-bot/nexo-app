// Freno de contexto (encargo coordinador 15-12 12:03): la revisora llegó a ~236k y nada la frenó a 140k propios.
// Causa raíz medida: (1) ni subir.js ni ci_aviso.js medían contexto; (2) el único freno (reglas_v3 CTX_DURO 380k, gancho_stop B10
// 330k/350k) no está cableado en .claude/settings.json y sus topes son de contexto TOTAL, muy por encima de 140k/150k propios;
// (3) si no podía leer la transcripción devolvía null y no frenaba ni avisaba (catch vacío).
// Aquí: medida desde la transcripción de la sesión (o --ctx N de get_session), propios = total − FIJOS, tope por rol
// (revisora 140k, A/B 150k) y «sin medida» NUNCA pasa callado: frena igual que el tope.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// 15-12 13:03 (dueño por coordinador): el tope es sobre el contexto TOTAL (relevo 5 llegó a 231k midiendo 136k «propios»).
const FIJOS = 0, TOPE = { revisora: 140000, trabajo: 150000 }, AVISO_ANTES = 10000;

function rutaTranscripcion(env, cwd) {
  const id = (env || process.env).CLAUDE_CODE_SESSION_ID; if (!id) return null;
  const base = path.join(os.homedir(), '.claude', 'projects');
  const f = path.join(base, String(cwd || process.cwd()).replace(/[^A-Za-z0-9]/g, '-'), id + '.jsonl');
  if (fs.existsSync(f)) return f;
  // worktree u otra carpeta: la transcripción vive bajo la carpeta donde arrancó la sesión
  try { for (const d of fs.readdirSync(base)) { const g = path.join(base, d, id + '.jsonl'); if (fs.existsSync(g)) return g; } } catch (e) { /* */ }
  return f;
}
// Tokens de contexto de la última respuesta propia (no de subagente). null si no se puede medir.
function tokens(transcript) {
  let txt; try { txt = fs.readFileSync(transcript, 'utf8'); } catch (e) { return null; }
  const ls = txt.trim().split('\n');
  for (let i = ls.length - 1; i >= 0; i--) {
    let j; try { j = JSON.parse(ls[i]); } catch (e) { continue; }
    if (j.isSidechain || !j.message || !j.message.usage) continue;
    const u = j.message.usage;
    const t = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
    if (t > 0) return t;
  }
  return null;
}
function rol(root, env) {
  const r = ((env || process.env).NEXO_ROL || '').toLowerCase();
  if (r) return r === 'revisora' ? 'revisora' : 'trabajo';
  return fs.existsSync(path.join(root || path.resolve(__dirname, '../..'), '.claude', 'rol_revisora')) ? 'revisora' : 'trabajo';
}
// o: { tokens (total), rol }
function evaluar(o) {
  const tope = TOPE[o.rol] || TOPE.revisora;
  if (!o.tokens) return { nivel: 'sin_medida', msg: 'FRENO DE CONTEXTO: no se pudo medir el contexto de esta sesión. No se sigue a ciegas: ' +
    'pasa --ctx <total de get_session> (o NEXO_CTX=<total>) y, si total ≥ ' + tope / 1000 + 'k, releva YA.' };
  const propios = o.tokens - FIJOS, k = (n) => Math.round(n / 1000) + 'k';
  if (propios >= tope) return { nivel: 'freno', propios, msg: 'FRENO DE CONTEXTO (' + o.rol + '): ' + k(propios) + ' de contexto ≥ ' + k(tope) +
    '. Prohibido seguir: TRASPASO al día, todo subido, candado suelto, abrir sucesora y archivarse en este turno.' };
  if (propios >= tope - AVISO_ANTES) return { nivel: 'aviso', propios, msg: 'Contexto ' + k(propios) + ' de contexto (tope ' + k(tope) + '): prepara el relevo.' };
  return { nivel: 'ok', propios, msg: '' };
}
// Medida completa del proceso actual. o: { ctx, transcript, root, env }
function medir(o) {
  o = o || {}; const env = o.env || process.env;
  const manual = Number(o.ctx || env.NEXO_CTX) || 0;
  const t = manual || tokens(o.transcript || rutaTranscripcion(env, o.root));
  return evaluar({ tokens: t, rol: rol(o.root, env) });
}
module.exports = { FIJOS, TOPE, AVISO_ANTES, rutaTranscripcion, tokens, rol, evaluar, medir };
if (require.main === module) {
  const a = process.argv.slice(2), i = a.indexOf('--ctx'), ri = a.indexOf('--rol');
  const env = Object.assign({}, process.env); if (ri >= 0) env.NEXO_ROL = a[ri + 1];
  const r = medir({ ctx: i >= 0 ? a[i + 1] : 0, env, root: path.resolve(__dirname, '../..') });
  console.log(r.nivel + (r.propios !== undefined ? ' ' + Math.round(r.propios / 1000) + 'k de contexto' : '') + (r.msg ? ' — ' + r.msg : ''));
  process.exit(r.nivel === 'freno' || r.nivel === 'sin_medida' ? 3 : 0);
}
