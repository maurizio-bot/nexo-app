// Gancho «dueño ausente = silencio» (dueño 11-12: «si yo no platico con cualquier sesión por más de 5 o 10 minutos, en automático
// pasan a activar esa regla»; regla permanente, CLAUDE.md «Siempre»). Vale para TODAS las sesiones (ejecutor y revisora).
//   UserPromptSubmit: si el mensaje es del dueño (no aviso del sistema, ni de otra sesión, ni send_later) apunta la hora. Si el dueño
//     lleva > AUSENTE_MIN sin escribir, inyecta MODO AUSENTE: cero texto salvo lo indispensable.
//   SessionStart: lo mismo (una sesión nueva nace sin dueño = ausente).
//   Stop (REGLA 1, dueño 13-12, manda sobre lo de 11-12): esté o no el dueño, un turno que deja texto distinto de «.» (salvo el
//     traspaso, que empieza con TRASPASO) se apunta en builds/silencio.log y se frena (exit 2); con stop_hook_active se apunta
//     «repite» y deja pasar (nunca atrapa). La revisora mira silencio.log.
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
const AVISO = (st) => 'REGLA 1 (dueño 13-12, CLAUDE.md): cero texto en el chat del dueño; todo turno termina SOLO con «.» (el dueño no escribe ' + (st.dueno ? 'desde hace ' + Math.round((Date.now() - st.dueno) / 60000) + ' min' : 'en esta sesión') +
  '). Única excepción: el traspaso al relevar (texto que empieza con «' + TRASPASO + '»). Lo demás va por send_message (al coordinador) o al repo.';
// REGLA 1 (dueño 13-12): el texto permitido al cerrar un turno es «.» (o nada); el traspaso de contexto al relevar empieza con TRASPASO.
const TRASPASO = 'Traspaso de contexto:';
const permitido = (t) => t === '' || t === '.' || t.startsWith(TRASPASO);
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
// Reglas v3 (11-12): al entrar cada turno se muestran los saltos de reglas aún no vistos (L4, builds/saltos.log) y, cuando escribe el
// dueño, los parches de bloqueos aprobados sin aplicar (L1, docs/parches/APROBADOS.json): es el único momento en que puede pasar la
// sesión a «Default» para aplicarlos.
function extrasV3(ev, entrada, root, o) {
  o = o || {}; const out = [];
  try {
    const R = require('./reglas_v3');
    const sal = o.saltos !== undefined ? o.saltos : R.saltosNuevos(root);
    if (sal.length) out.push('SALTOS DE REGLAS SIN EXPLICAR (L4): ' + sal.map((x) => new Date(Date.parse(x.at) - 6 * 3600000).toISOString().slice(11, 16) + ' México ' + x.tipo + ': ' + (x.motivos[0] || '')).join(' | ').slice(0, 900) +
      '. Arregla lo que quedó pendiente ANTES de seguir, y si el dueño está, dile en una línea qué se saltó.');
    if (ev === 'UserPromptSubmit' && esDelDueno(entrada.prompt)) {
      const av = R.avisoAprobados(R.aprobadosPendientes(o.aprobados !== undefined ? o.aprobados : R.leerAprobados(root)));
      // B32: UNA vez por sentada (revisora 11-12: límite semanal al 92 %): no se repite en 2 h por sesión
      const fa = estadoF(entrada.session_id).replace('.json', '_aprob.json'), ya = leer(fa);
      if (av && !(o.ahora && ya.at && o.ahora - ya.at < 120 * 60000)) { out.push(av); if (o.ahora) grabar(fa, { at: o.ahora }); }
    }
  } catch (e) { /* nunca tumba el gancho */ }
  return out.join('\n');
}
function manejar(ev, entrada, ahora, root, o) {
  const f = estadoF(entrada.session_id); const st = leer(f);
  const extra = extrasV3(ev, entrada, root, Object.assign({ ahora }, o || {}));
  const conExtra = (txt) => { const t = [txt, extra].filter(Boolean).join('\n'); return t ? { code: 0, out: JSON.stringify({ hookSpecificOutput: { hookEventName: ev, additionalContext: t } }) } : { code: 0 }; };
  if (ev === 'UserPromptSubmit' && esDelDueno(entrada.prompt)) { st.dueno = ahora; grabar(f, st); return conExtra(''); }
  if (ev === 'UserPromptSubmit' || ev === 'SessionStart') return conExtra(ausente(st, ahora) ? AVISO(st) : '');
  if (ev === 'Stop') {
    // REGLA 1 (dueño 13-12): esté o no el dueño, el turno cierra solo con «.». Se apunta siempre; frena salvo en la 2.ª pasada
    // (stop_hook_active: nunca atrapa en bucle; la revisora ve silencio.log con la marca «repite»).
    // Freno de contexto (coordinador 15-12 12:03): pasado el tope propio no se cierra el turno sin relevar; 2.ª pasada seguida
    // (stop_hook_active) pasa para no atrapar en bucle pero queda en builds/saltos.log (B28) y vuelve a frenar el turno siguiente.
    try {
      const fc = require('./freno_ctx').medir({ transcript: entrada.transcript_path, root, env: process.env });
      if (fc.nivel === 'freno' || fc.nivel === 'sin_medida') {
        if (!entrada.stop_hook_active) return { code: 2, err: fc.msg };
        try { const d = path.join(root, 'builds'); fs.mkdirSync(d, { recursive: true }); fs.appendFileSync(path.join(d, 'saltos.log'), new Date(ahora).toISOString() + ' ' + entrada.session_id + ' freno_ctx ' + fc.nivel + '\n'); } catch (e) { /* */ }
      }
    } catch (e) { return entrada.stop_hook_active ? { code: 0 } : { code: 2, err: 'FRENO DE CONTEXTO: falló la medida (' + e.message + '); releva o pasa NEXO_CTX.' }; }
    const t = textoTurno(entrada.transcript_path);
    if (permitido(t)) return { code: 0 };
    try { const d = path.join(root, 'builds'); fs.mkdirSync(d, { recursive: true }); fs.appendFileSync(path.join(d, 'silencio.log'), new Date(ahora).toISOString() + ' ' + entrada.session_id + ' ' + t.length + (entrada.stop_hook_active ? ' repite' : '') + (ausente(st, ahora) ? '' : ' dueño-presente') + '\n'); } catch (e) { /* */ }
    if (entrada.stop_hook_active) return { code: 0 };
    return { code: 2, err: 'REGLA 1 (dueño 13-12): este turno dejó ' + t.length + ' caracteres en el chat. Prohibido: cierra el turno escribiendo solo «.». Lo que deba saber el dueño va al coordinador por send_message; entre sesiones, send_message o el repo. Única excepción: el traspaso al relevar, empezando con «' + TRASPASO + '».' };
  }
  return { code: 0 };
}
module.exports = { esDelDueno, textoTurno, manejar, extrasV3, permitido, TRASPASO, AUSENTE_MIN, TOPE_CHARS };
if (require.main === module) {
  let raw = ''; process.stdin.on('data', (d) => { raw += d; }).on('end', () => {
    let e = {}; try { e = JSON.parse(raw); } catch (x) { /* */ }
    const r = manejar(process.argv[2] || e.hook_event_name, e, Date.now(), path.resolve(__dirname, '../..'));
    if (r.out) process.stdout.write(r.out); if (r.err) process.stderr.write(r.err); process.exit(r.code);
  });
}
