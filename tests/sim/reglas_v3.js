// «Reglas v3» (dueño 11-12 16:00: «quiero que las reglas se cumplan siempre y que no haya huecos»). Lógica pura (con fuentes
// inyectables para la prueba) que usan gancho_stop.js, gancho_bash.js, gancho_silencio.js y gancho_sesiones.js.
// Causas medidas en docs/parches/huecos_reglas_11-12.md (L1–L8), huecos_flujo_11-12.md (K1–K10) y apk_9h_raiz_11-12.md (A–I).
//   L4  Todo freno de Stop se saltaba cerrando dos veces (stop_hook_active): ahora los duros frenan hasta TOPE_FRENOS veces seguidas
//       y el salto queda apuntado en builds/saltos.log, que se muestra al entrar el turno siguiente (no se pierde en silencio).
//   L3  B10 «cerrar al terminar el paquete» no terminaba nunca: pasados CTX_DURO tokens no se cierra el turno sin TRASPASO reciente
//       en NEXOCHAT y el candado soltado; pasados CTX_CIERRE no se empieza trabajo nuevo.
//   C   Pasadas 3 h sin APK verde con código listo y sin revisión en curso, no se cierra el turno; commits de herramientas negados.
//   D   Con un rojo abierto solo entra su arreglo («Arreglo-rojo: <causa>») o un `git revert`.
//   K1  B22: el trabajo que cuenta es el POSTERIOR a la última subida (el commit del propio paquete no es relleno).
//   L1  Parches de bloqueos aprobados sin aplicar (docs/parches/APROBADOS.json): se le recuerda al ejecutor cuando el dueño escribe.
// Prueba: node tests/sim/reglas_v3.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const TOPE_FRENOS = 3, CTX_CIERRE = 350000, CTX_DURO = 380000, TRASPASO_MIN = 30, TOPE_H = 3;
const sh = (c, cwd) => execSync(c, { cwd: cwd || ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
const builds = (root) => path.dirname(require('./huella').SUBIDA(root || ROOT));
const leerJ = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const grabarJ = (f, o) => { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); } catch (e) { /* */ } };

// Código de la APP (lo que genera una APK distinta). Lo demás (tests/, tools/, docs) es herramienta o documento.
// Regla única de B27 (es_app.js): lo dudoso cuenta como app.
const esApp = (f) => !!f && !require('./es_app').noEsApp(String(f).replace(/\\/g, '/'));

// ── L4: frenos seguidos y saltos ─────────────────────────────────────────────────────────────────────────────────────────────────
const frenosF = (root) => path.join(builds(root), 'frenos.json');
function frenos(root, sid) { const m = leerJ(frenosF(root)) || {}; return m.sesion === (sid || '') ? m : { sesion: sid || '', n: 0 }; }
const grabarFrenos = (root, m) => grabarJ(frenosF(root), m);
function anotarSalto(root, sid, tipo, motivos, ahora) {
  try {
    fs.mkdirSync(builds(root), { recursive: true });
    fs.appendFileSync(path.join(builds(root), 'saltos.log'), JSON.stringify({ at: new Date(ahora || Date.now()).toISOString(), sesion: sid || '', tipo,
      motivos: (motivos || []).map((x) => String(x).slice(0, 200)) }) + '\n');
  } catch (e) { /* */ }
}
// Saltos aún no mostrados (los marca como vistos). Se muestran al entrar el turno siguiente: quedan a la vista de la sesión y del dueño.
function saltosNuevos(root) {
  const f = path.join(builds(root), 'saltos.log'), v = path.join(builds(root), 'saltos_vistos.json');
  let l = []; try { l = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)); } catch (e) { return []; }
  const visto = (leerJ(v) || {}).n || 0; if (l.length <= visto) return [];
  grabarJ(v, { n: l.length });
  return l.slice(visto);
}
// Decide el cierre del turno. duros: motivos que no dejan cerrar; blando: el aviso B22 (frena una vez; si se cierra igual, salto).
// → { code, err } ; code 2 = sigue trabajando.
function decidirCierre(root, entrada, duros, blandos, parado, ahora) {
  const sid = (entrada && entrada.session_id) || ''; const m = frenos(root, sid);
  if (!entrada || !entrada.stop_hook_active) m.n = 0;
  if (duros.length) {
    if (m.n < TOPE_FRENOS) { m.n++; grabarFrenos(root, m); return { code: 2, err: '✗ No se cierra el turno todavía (B4, docs/REVISION.md' + (m.n > 1 ? '; freno ' + m.n + ' de ' + TOPE_FRENOS + ', luego queda apuntado como salto' : '') + '):\n- ' + duros.concat(blandos).join('\n- ') + '\n' }; }
    anotarSalto(root, sid, 'duro', duros, ahora); m.n = 0; m.parado = null; grabarFrenos(root, m); return { code: 0 };
  }
  // 2.º cierre sin motivos duros: pasa (el salto «parado», si lo hay, lo apunta gancho_stop.apuntarParado)
  if (entrada && entrada.stop_hook_active) { m.n = 0; m.parado = null; grabarFrenos(root, m); return { code: 0 }; }
  const a = blandos.concat(parado ? [parado] : []);
  if (a.length) { m.parado = parado || null; m.n = 0; grabarFrenos(root, m); return { code: 2, err: '⏱ Antes de cerrar (B9/B10/B22, docs/REVISION.md):\n- ' + a.join('\n- ') + '\n' }; }
  m.n = 0; m.parado = null; grabarFrenos(root, m); return { code: 0 };
}

// ── L3: contexto ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// o: { tokens, traspasoAt (ms del último commit de TRASPASO.md en origin/NEXOCHAT), candadoMio (bool), ahora }
function cierreContexto(o) {
  if (!o || !o.tokens || o.tokens < CTX_DURO) return null;
  const reciente = o.traspasoAt && (o.ahora - o.traspasoAt) < TRASPASO_MIN * 60000;
  if (reciente && !o.candadoMio) return null;
  return 'Contexto (B10/L3): ~' + Math.round(o.tokens / 1000) + ' 000 tokens, pasó ' + (CTX_DURO / 1000) + ' 000: cierra YA, sin otro paquete: ' +
    (reciente ? '' : 'TRASPASO.md reescrito y en NEXOCHAT, ') + (o.candadoMio ? '`node tests/sim/candado.js soltar`, ' : '') +
    'create_session «Sigue» (si el linaje lo niega, send_message a la revisora para que la cree) y aviso en una línea.';
}
const EMPIEZA = /\bcandado(\.js)?\s+tomar\b|\bgit\s+(-C\s+\S+\s+)?worktree\s+add\b|\bgit\s+(-C\s+\S+\s+)?(checkout|switch)\s+(-b|-B|-c|-C|--create)\b/;
function empiezaTrabajo(cmd, tokens) {
  if (!tokens || tokens < CTX_CIERRE || !EMPIEZA.test(String(cmd || ''))) return null;
  return 'trabajo nuevo negado (B10/L3): esta sesión va en ~' + Math.round(tokens / 1000) + ' 000 tokens (cierre a 350 000). Termina el paquete en curso y releva: ' +
    'TRASPASO.md, todo subido, candado soltado, create_session «Sigue».';
}
function traspasoAt(root) {
  try { sh('git fetch -q origin NEXOCHAT', root); } catch (e) { /* sin red: lo último traído */ }
  try { return Number(sh('git log -1 --format=%ct origin/NEXOCHAT -- TRASPASO.md', root)) * 1000 || null; } catch (e) { return null; }
}

// ── C: tope de 3 h que obliga ────────────────────────────────────────────────────────────────────────────────────────────────────
// Horas desde la última APK verde según el caché de gancho_stop (builds/ultima_apk.json); null sin dato (no frena).
function horasAPK(root, ahora) { const c = leerJ(path.join(builds(root), 'ultima_apk.json')); return c && c.at ? ((ahora || Date.now()) - c.at) / 3600000 : null; }
// o: { horas, codigoListo (n), revisionEnCurso (bool) }
function topeCierre(o) {
  if (!o || o.horas === null || o.horas === undefined || o.horas < TOPE_H || !o.codigoListo || o.revisionEnCurso) return null;
  return 'Pasaron ' + Math.floor(o.horas) + ' h sin APK verde (tope 3 h, C) con código listo y sin revisión en curso: `node tests/sim/subir.js revisar` con lo que está verde YA ' +
    '(lo rojo se revierte y va en la siguiente).';
}
const ARREGLO = /Arreglo-rojo:\s*\S[^\n]{9,}/;
// K6 (dueño 13-12): pasadas las 3 h sí entra el commit de HERRAMIENTA que quita la causa de un atasco, si el mensaje cita la falla
// («Atasco: <falla medida>») y trae su prueba («Prueba: <archivo o comando de la prueba>»).
const ATASCO = /Atasco:\s*\S[^\n]{9,}/, PRUEBA = /Prueba:\s*\S[^\n]{4,}/;
const quitaAtasco = (m) => ATASCO.test(m || '') && PRUEBA.test(m || '');
// Commit en el repo de la app. o: { archivos (con código), mensaje, horas, rojo ({sha, run} | null), guardados (n) }
function commitPermitido(o) {
  const cod = o.archivos || []; if (!cod.length) return null;
  if (o.guardados && o.guardados === cod.length) return null; // solo bloqueos: B5 pregunta al dueño
  const arreglo = ARREGLO.test(o.mensaje || '');
  if (o.rojo && !arreglo) {
    return 'commit negado (D, rojo abierto): el CI de ' + String(o.rojo.sha).slice(0, 7) + (o.rojo.run ? ' (#' + o.rojo.run + ')' : '') + ' está ROJO. Solo entra su arreglo de raíz ' +
      '(-m "…" -m "Arreglo-rojo: <causa medida>") o `git revert` del culpable y `subir.js revisar` del resto. Si la roja falla igual sobre NEXOCHAT, su arreglo va primero (I).';
  }
  if (o.horas !== null && o.horas !== undefined && o.horas >= TOPE_H && !arreglo && !quitaAtasco(o.mensaje) && !cod.some(esApp)) {
    return 'commit de herramientas negado (C/K6): ' + Math.floor(o.horas) + ' h sin APK verde (tope 3 h). Ahora solo entra código de la app lista, el arreglo de un rojo ' +
      '(«Arreglo-rojo: …»), un revert o la herramienta que quita un atasco (-m "Atasco: <falla>" -m "Prueba: <prueba>"); lo demás va tras la APK.';
  }
  return null;
}

// ── K1: trabajo POSTERIOR a la última subida ─────────────────────────────────────────────────────────────────────────────────────
// Desde cuándo cuenta el trabajo para B22: lo más reciente entre «hace 20 min» y la hora de la última subida pendiente.
function desdeTrabajo(subidas, ahora, min) {
  let d = ahora - min * 60000;
  for (const s of subidas || []) { const t = Date.parse(s.at || ''); if (!s.verde && t && t > d && t <= ahora) d = t; }
  return d;
}

// ── L1: parches de bloqueos aprobados sin aplicar ────────────────────────────────────────────────────────────────────────────────
function aprobadosPendientes(texto) {
  let l = []; try { l = JSON.parse(texto || '[]'); } catch (e) { return []; }
  return (Array.isArray(l) ? l : []).filter((x) => x && x.parche && x.estado !== 'aplicado');
}
function avisoAprobados(pend, ahora) {
  if (!pend.length) return '';
  return 'BLOQUEOS APROBADOS SIN APLICAR (L1): ' + pend.map((p) => p.parche + (p.aprobado ? ' (aprobado ' + p.aprobado + ')' : '')).join(', ') +
    '. Si eres la sesión de trabajo (la del candado) y el dueño está escribiendo ahora: pídele en una línea, YA, pasar esta sesión al modo «Default» ' +
    'para aplicarlos (B5) y aplícalos antes que la Cola; luego vuelve a «auto».';
}
function leerAprobados(root) { try { return sh('git show origin/NEXOCHAT:docs/parches/APROBADOS.json', root); } catch (e) { return '[]'; } }

module.exports = { esApp, frenos, anotarSalto, saltosNuevos, decidirCierre, cierreContexto, empiezaTrabajo, traspasoAt, horasAPK, topeCierre,
  commitPermitido, desdeTrabajo, aprobadosPendientes, avisoAprobados, leerAprobados, TOPE_FRENOS, CTX_CIERRE, CTX_DURO, TOPE_H };
