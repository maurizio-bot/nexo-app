// Gancho «dueño ausente = silencio» (dueño 11-12: «si yo no platico con cualquier sesión por más de 5 o 10 minutos, en automático
// pasan a activar esa regla»; regla permanente, CLAUDE.md «Siempre»). Vale para TODAS las sesiones (ejecutor y revisora).
//   UserPromptSubmit: si el mensaje es del dueño (no aviso del sistema, ni de otra sesión, ni send_later) apunta la hora. Si el dueño
//     lleva > AUSENTE_MIN sin escribir, inyecta MODO AUSENTE: cero texto salvo lo indispensable.
//   SessionStart: lo mismo (una sesión nueva nace sin dueño = ausente).
//   Stop: con el dueño ausente, si el turno dejó más de TOPE_CHARS de texto, lo apunta (builds/silencio.log) y frena UNA vez (exit 2)
//     para que la sesión lo vea; con stop_hook_active deja pasar (nunca atrapa). La revisora mira silencio.log.
// Prueba: node tests/sim/gancho_silencio.test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const AUSENTE_MIN = 10, TOPE_CHARS = 280;
const estadoF = (sid) => path.join(process.env.NEXO_SILENCIO_DIR || os.tmpdir(), 'nexo_silencio_' + String(sid || 'x').replace(/[^\w-]/g, '') + '.json');
const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return {}; } };
const grabar = (f, o) => { try { fs.writeFileSync(f, JSON.stringify(o)); } catch (e) { /* */ } };
// Del dueño = texto escrito por una persona. Los avisos del sistema, de otra sesión o programados llegan envueltos o marcados.
function esDelDueno(p) {
  const t = String(p || '').trim();
  if (!t) return false;
  if (/^</.test(t)) return false;
  return !/SYSTEM NOTIFICATION|<system-reminder>|<task-notification|<other-session|<cross-session|<webhook-payload|<wake\b|scheduled task|Vuelta revisora|^Revisora[ :(]|^Ejecutor[ :(]/i.test(t);
}
const ausente = (st, ahora) => !st.dueno || (ahora - st.dueno) > AUSENTE_MIN * 60000;
const AVISO = (st) => 'MODO AUSENTE (regla permanente del dueño, CLAUDE.md): el dueño no escribe ' + (st.dueno ? 'desde hace ' + Math.round((Date.now() - st.dueno) / 60000) + ' min' : 'en esta sesión') +
  '. Cero texto en el chat: sin resúmenes, estados ni confirmaciones. Solo lo indispensable (algo que se sale o una decisión suya), en una línea. Trabajar en silencio.';
// Texto del último turno (desde el último mensaje de usuario) en la transcripción jsonl.
function textoTurno(transcript) {
  let lineas; try { lineas = fs.readFileSync(transcript, 'utf8').trim().split('\n'); } catch (e) { return ''; }
  let txt = '';
  for (let i = lineas.length - 1; i >= 0; i--) {
    let j; try { j = JSON.parse(lineas[i]); } catch (e) { continue; }
    const m = j.message || {};
    if (j.type === 'user' && typeof m.content === 'string') break;
    if (j.type === 'user' && Array.isArray(m.content) && m.content.some((c) => c.type === 'text')) break;
    if (j.type === 'assistant' && Array.isArray(m.content)) txt = m.content.filter((c) => c.type === 'text').map((c) => c.text).join('') + txt;
  }
  return txt.trim();
}
function manejar(ev, entrada, ahora, root) {
  const f = estadoF(entrada.session_id); const st = leer(f);
  if (ev === 'UserPromptSubmit' && esDelDueno(entrada.prompt)) { st.dueno = ahora; grabar(f, st); return { code: 0 }; }
  if (ev === 'UserPromptSubmit' || ev === 'SessionStart') {
    if (!ausente(st, ahora)) return { code: 0 };
    return { code: 0, out: JSON.stringify({ hookSpecificOutput: { hookEventName: ev, additionalContext: AVISO(st) } }) };
  }
  if (ev === 'Stop') {
    if (entrada.stop_hook_active || !ausente(st, ahora)) return { code: 0 };
    const n = textoTurno(entrada.transcript_path).length;
    if (n <= TOPE_CHARS) return { code: 0 };
    try { const d = path.join(root, 'builds'); fs.mkdirSync(d, { recursive: true }); fs.appendFileSync(path.join(d, 'silencio.log'), new Date(ahora).toISOString() + ' ' + entrada.session_id + ' ' + n + '\n'); } catch (e) { /* */ }
    return { code: 2, err: 'MODO AUSENTE: este turno dejó ' + n + ' caracteres de texto con el dueño ausente (tope ' + TOPE_CHARS + '). No escribas más: cierra sin texto y en adelante trabaja en silencio.' };
  }
  return { code: 0 };
}
module.exports = { esDelDueno, textoTurno, manejar, AUSENTE_MIN, TOPE_CHARS };
if (require.main === module) {
  let raw = ''; process.stdin.on('data', (d) => { raw += d; }).on('end', () => {
    let e = {}; try { e = JSON.parse(raw); } catch (x) { /* */ }
    const r = manejar(process.argv[2] || e.hook_event_name, e, Date.now(), path.resolve(__dirname, '../..'));
    if (r.out) process.stdout.write(r.out); if (r.err) process.stderr.write(r.err); process.exit(r.code);
  });
}
