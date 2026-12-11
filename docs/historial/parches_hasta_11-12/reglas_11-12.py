#!/usr/bin/env python3
# Reglas B23–B25 (11-12): aplica los cambios a los archivos de los bloqueos (B5: el dueño aprueba en pantalla, modo «Default»).
# Uso (en la carpeta del repo, rama con B16–B22): python3 docs/parches/reglas_11-12.py   → luego node tests/sim/ganchos.test.js
# Cada cambio busca un texto exacto: si no está (ya aplicado o el archivo cambió), lo dice y no toca ese archivo.
import json, sys, pathlib

R = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
fallos = []

# Archivos nuevos (viven aquí como .txt hasta que el dueño aprueba)
import shutil
for txt, dst in (('b24_novedades_nuevas.js.txt', 'tests/sim/novedades_nuevas.js'), ('b25_gancho_sesiones.js.txt', 'tests/sim/gancho_sesiones.js')):
    shutil.copyfile(R / 'docs/parches' / txt, R / dst); print('✓', dst)

def cambia(ruta, pares):
    p = R / ruta
    s = p.read_text(encoding='utf-8')
    for viejo, nuevo in pares:
        if s.count(viejo) != 1:
            fallos.append(f'{ruta}: no encuentro una sola vez «{viejo[:70]}…»'); return
        s = s.replace(viejo, nuevo)
    p.write_text(s, encoding='utf-8')
    print('✓', ruta)

# ── B23: espera.js solo en segundo plano ────────────────────────────────────────────────────────────────────────────────────────
cambia('tests/sim/gancho_bash.js', [
    ("//   B18 esperas con bucles de `sleep` o sleep ≥ 30 s (se espera con tests/sim/espera.js);",
     "//   B18 esperas con bucles de `sleep` o sleep ≥ 30 s (se espera con tests/sim/espera.js);\n"
     "//   B23 `espera.js` en primer plano (va con run_in_background: avisa al terminar y la sesión sigue trabajando);"),
    ("function decidir(cmd, cwd) {\n  cmd = String(cmd || '');",
     "function decidir(cmd, cwd, o) {\n  cmd = String(cmd || '');"),
    ("'corta en cuanto termina la zona o un CI (y dice qué hacer), con tope de 9 min. Mientras corre la zona, adelanta el paquete siguiente.' };\n  }",
     "'corta en cuanto termina la zona o un CI (y dice qué hacer), con tope de 9 min. Mientras corre la zona, adelanta el paquete siguiente.' };\n  }\n"
     "  // B23 (11-12, causa medida): `espera.js` en primer plano deja la sesión parada hasta 9 min por llamada (10-12 17:43: zona de (b)9 sin\n"
     "  // mapa, P7 listo para adelantar). En segundo plano avisa igual al terminar (la herramienta despierta a la sesión) y no frena nada.\n"
     "  if (o && o.fondo === false && /\\bespera\\.js\\b/.test(cmd)) {\n"
     "    return { no: 'espera en primer plano negada (B23, docs/REVISION.md): lanza `node tests/sim/espera.js …` con run_in_background: true. ' +\n"
     "      'Te avisa al terminar la zona o el CI; mientras, adelanta el paquete siguiente en otra carpeta (B22), sin correr pruebas.' };\n"
     "  }"),
    ("let cmd = '', cwd = process.env.CLAUDE_PROJECT_DIR || ROOT, modo = '';",
     "let cmd = '', cwd = process.env.CLAUDE_PROJECT_DIR || ROOT, modo = '', fondo = false;"),
    ("cmd = (j.tool_input && j.tool_input.command) || '';",
     "cmd = (j.tool_input && j.tool_input.command) || ''; fondo = !!(j.tool_input && j.tool_input.run_in_background);"),
    ("r = G.segunModo(decidir(cmd, cwd), modo);",
     "r = G.segunModo(decidir(cmd, cwd, { fondo }), modo);"),
])

# ── B24: NOVEDADES nuevas y ≤ 500 antes de revisar ─────────────────────────────────────────────────────────────────────────────
cambia('tests/sim/subir.js', [
    ("    console.log('(se juntó NEXOCHAT: ' + sh('git rev-parse --short HEAD') + '; la revisión lo cubre)');\n  }\n",
     "    console.log('(se juntó NEXOCHAT: ' + sh('git rev-parse --short HEAD') + '; la revisión lo cubre)');\n  }\n"
     "  // B24 (11-12): con la app cambiada, el bloque de NOVEDADES tiene que ser nuevo y ≤ 500 por idioma (tests/sim/novedades_nuevas.js)\n"
     "  { const m = require('./novedades_nuevas').revisar(sh, noEsApp); if (m) no(m); }\n"),
])

# ── B25: registrar el gancho de transcripciones y proteger los archivos nuevos ─────────────────────────────────────────────────
cambia('tests/sim/guardas.js', [
    ("'tests/sim/candado.js', 'tests/sim/sello_ci.js',",
     "'tests/sim/candado.js', 'tests/sim/sello_ci.js', 'tests/sim/gancho_sesiones.js', 'tests/sim/novedades_nuevas.js',"),
])
p = R / '.claude/settings.json'
cfg = json.loads(p.read_text(encoding='utf-8'))
pre = cfg['hooks']['PreToolUse']
if not any('gancho_sesiones.js' in json.dumps(h) for h in pre):
    pre.append({'matcher': 'mcp__claude-code-remote__list_events|mcp__claude-code-remote__get_event',
                'hooks': [{'type': 'command', 'command': 'node "$CLAUDE_PROJECT_DIR/tests/sim/gancho_sesiones.js"', 'timeout': 10}]})
    p.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('✓ .claude/settings.json')

# ── Pruebas de los bloqueos (casos nuevos; no cambia ninguno existente) ───────────────────────────────────────────────────────
cambia('tests/sim/ganchos.test.js', [
    ("  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo)) === 'pasa', 'B18: espera.js pasa');",
     "  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo)) === 'pasa', 'B18: espera.js pasa');\n"
     "  // B23 (11-12): espera.js solo en segundo plano\n"
     "  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo, { fondo: false })) === 'no', 'B23: espera.js en primer plano se niega');\n"
     "  ok(tipo(B.decidir('node tests/sim/espera.js --log z.log', repo, { fondo: true })) === 'pasa', 'B23: espera.js en segundo plano pasa');\n"
     "  ok(tipo(B.decidir('node tests/sim/zona.js', repo, { fondo: false })) === 'pasa', 'B23: lo que no es espera.js no cambia');\n"
     "  // B24 (11-12): NOVEDADES nuevas y ≤ 500\n"
     "  { const NV = require('./novedades_nuevas'), noApp = (f) => /^(tests|docs)\\//.test(f) || (/\\.md$/.test(f) && f !== 'NOVEDADES.md');\n"
     "    const md = (t) => 'x\\n<!-- APK -->\\n<es-419>\\n' + t + '\\n</es-419>\\n<!-- /APK -->\\n';\n"
     "    ok(/MISMO/.test(NV.motivo(['src/a.js'], md('- Arreglado: uno.'), md('- Arreglado: uno.'), noApp) || ''), 'B24: app cambiada con el bloque de la APK anterior se niega');\n"
     "    ok(NV.motivo(['src/a.js', 'NOVEDADES.md'], md('- Arreglado: dos.'), md('- Arreglado: uno.'), noApp) === null, 'B24: bloque nuevo pasa');\n"
     "    ok(NV.motivo(['tests/sim/x.js', 'docs/y.md'], md('- uno'), md('- uno'), noApp) === null, 'B24: sin app (sin APK) no pide novedades');\n"
     "    ok(/501/.test(NV.motivo(['src/a.js'], md('a'.repeat(501)), md('- uno'), noApp) || ''), 'B24: más de 500 se niega');\n"
     "    ok(NV.motivo(['src/a.js'], md('a'.repeat(500)), md('- uno'), noApp) === null, 'B24: 500 justos pasa'); }\n"
     "  // B25 (11-12): la sesión de trabajo no lee transcripciones de otras\n"
     "  { const GS = require('./gancho_sesiones'), tr = (txt) => { const f = path.join(tmp, 'tr-' + n + '.jsonl'); fs.writeFileSync(f, JSON.stringify({ type: 'user', message: { role: 'user', content: txt } }) + '\\n'); return f; };\n"
     "    const le = { tool_name: 'mcp__claude-code-remote__list_events' };\n"
     "    ok(tipo(GS.decidir(Object.assign({ transcript_path: tr('Sigue') }, le))) === 'no', 'B25: sesión «Sigue» no lee transcripciones');\n"
     "    ok(tipo(GS.decidir(Object.assign({ transcript_path: tr('Revisa la sesión que está trabajando') }, le))) === 'pasa', 'B25: sesión de revisión del dueño sí puede');\n"
     "    ok(tipo(GS.decidir({ tool_name: 'mcp__claude-code-remote__get_session', transcript_path: tr('Sigue') })) === 'pasa', 'B25: get_session sigue permitido'); }"),
    ("  ok(pre.some((h) => h.matcher === 'Bash' && JSON.stringify(h).includes('gancho_bash.js')), 'B5: gancho_bash.js registrado en PreToolUse');",
     "  ok(pre.some((h) => h.matcher === 'Bash' && JSON.stringify(h).includes('gancho_bash.js')), 'B5: gancho_bash.js registrado en PreToolUse');\n"
     "  ok(pre.some((h) => /list_events/.test(h.matcher || '') && JSON.stringify(h).includes('gancho_sesiones.js')), 'B25: gancho_sesiones.js registrado en PreToolUse');"),
])

# ── Documentos: REVISION manda; CLAUDE.md solo remite ─────────────────────────────────────────────────────────────────────────
cambia('docs/REVISION.md', [
    ("   los bucles de `sleep` se niegan. Mientras la zona corre (no otra zona: B20), se adelanta el paquete siguiente en otra carpeta.\n",
     "   los bucles de `sleep` se niegan. Mientras la zona corre (no otra zona: B20), se adelanta el paquete siguiente en otra carpeta.\n"
     "   **Siempre en segundo plano** (`run_in_background`, B23): avisa al terminar y la sesión no queda parada.\n"),
    ("| B21 | Kotlin en la zona |",
     "| B23 | Esperar en segundo plano | `espera.js` en primer plano (la sesión queda parada hasta 9 min por llamada) | `gancho_bash.js` |\n"
     "| B24 | Novedades de cada APK | `subir.js revisar` con la app cambiada y el bloque `<!-- APK -->` igual al de la APK publicada, o un idioma > 500 | `subir.js` + `novedades_nuevas.js` |\n"
     "| B25 | Sin transcripciones | La sesión de trabajo («Sigue…») lee la transcripción de otra sesión (`list_events`/`get_event`) | `gancho_sesiones.js` |\n"
     "| B21 | Kotlin en la zona |"),
    ("Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`).",
     "**Por qué B23–B25 (medido 09–11-12, `docs/parches/reglas_11-12.md`):** 10-12 17:43 la sesión de trabajo esperó la zona de (b)9 en primer\n"
     "plano con P7 listo para adelantar; las APK 3266, 3274 y 3278 salieron con el mismo texto de novedades y el CI #3286 salió rojo solo por\n"
     "NOVEDADES (588 > 500); al empezar, la sesión de trabajo leyó 76 KB de la transcripción de la anterior.\n\n"
     "Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`)."),
])

if fallos:
    print('\n'.join('✗ ' + f for f in fallos)); sys.exit(1)
print('✓ B23–B25 aplicados. Ahora: node tests/sim/ganchos.test.js')
