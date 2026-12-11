#!/usr/bin/env python3
# Regla B26 (11-12): documentos al día en cuanto sale una APK verde. Va DESPUÉS de reglas_11-12.py (B23–B25), en la misma rama.
# Uso (carpeta del repo): python3 docs/parches/reglas_b26.py   → luego node tests/sim/ganchos.test.js   (B5: el dueño aprueba, modo «Default»)
# Cada cambio busca un texto exacto: si no está (ya aplicado o el archivo cambió), lo dice y no toca ese archivo.
import sys, pathlib, shutil

R = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
fallos = []
shutil.copyfile(R / 'docs/parches/b26_docs_al_dia.js.txt', R / 'tests/sim/docs_al_dia.js'); print('✓ tests/sim/docs_al_dia.js')

def cambia(ruta, pares):
    p = R / ruta
    s = p.read_text(encoding='utf-8')
    for viejo, nuevo in pares:
        if s.count(viejo) != 1:
            fallos.append(f'{ruta}: no encuentro una sola vez «{viejo[:70]}…»'); return
        s = s.replace(viejo, nuevo)
    p.write_text(s, encoding='utf-8')
    print('✓', ruta)

# ── Gancho de cierre: frena si la última APK verde lleva > 15 min sin estar en el TRASPASO de NEXOCHAT ───────────────────────────
cambia('tests/sim/gancho_stop.js', [
    ("module.exports = { problemas, reloj, contexto, tokensTranscripcion, avisosH3, codigoListo, parado };",
     "// ── B26 (dueño 11-12: «en cuanto sale una APK verde se actualicen los documentos»; docs/REVISION.md Paso 4.3) ─────────────────────\n"
     "// Misma fuente que el reloj B9. Lógica en docs_al_dia.js (puro). Sin dato de APK o sin TRASPASO legible no frena.\n"
     "function docsAlDia(root, o) {\n"
     "  o = o || {}; root = root || ROOT; const ahora = o.ahora || Date.now();\n"
     "  const apk = ultimaAPK(root, ahora, o.fuenteAPK);\n"
     "  let tr = o.traspaso; if (tr === undefined) { try { tr = sh('git show origin/NEXOCHAT:TRASPASO.md', root); } catch (e) { tr = null; } }\n"
     "  return require('./docs_al_dia').motivoTraspaso(apk, tr, ahora);\n"
     "}\n"
     "module.exports = { problemas, reloj, contexto, tokensTranscripcion, avisosH3, codigoListo, parado, ultimaAPK, docsAlDia };"),
    ("    let p = []; try { p = problemas(ROOT); } catch (e) { p = []; }\n",
     "    let p = []; try { p = problemas(ROOT); } catch (e) { p = []; }\n"
     "    try { const d = docsAlDia(ROOT); if (d) p.push(d); } catch (e) { /* B26: sin red no frena */ }\n"),
])

# ── subir.js revisar: TRASPASO al día y «### APK N» en NOVEDADES ─────────────────────────────────────────────────────────────
cambia('tests/sim/subir.js', [
    ("  { const m = require('./novedades_nuevas').revisar(sh, noEsApp); if (m) no(m); }\n",
     "  { const m = require('./novedades_nuevas').revisar(sh, noEsApp); if (m) no(m); }\n"
     "  // B26 (11-12): la última APK verde en el TRASPASO de NEXOCHAT (> 15 min) y en el historial de NOVEDADES (tests/sim/docs_al_dia.js)\n"
     "  { let apk = null; try { apk = require('./gancho_stop').ultimaAPK(ROOT, Date.now()); } catch (e) { /* sin red: no frena */ }\n"
     "    const m = require('./docs_al_dia').revisar(sh, noEsApp, apk, Date.now()); if (m) no(m); }\n"),
])
cambia('tests/sim/guardas.js', [
    ("'tests/sim/gancho_sesiones.js', 'tests/sim/novedades_nuevas.js',",
     "'tests/sim/gancho_sesiones.js', 'tests/sim/novedades_nuevas.js', 'tests/sim/docs_al_dia.js',"),
])

# ── Pruebas (casos nuevos, con los textos reales de TRASPASO/NOVEDADES; no cambia ninguno existente) ──────────────────────────
cambia('tests/sim/ganchos.test.js', [
    ("    ok(tipo(GS.decidir({ tool_name: 'mcp__claude-code-remote__get_session', transcript_path: tr('Sigue') })) === 'pasa', 'B25: get_session sigue permitido'); }",
     "    ok(tipo(GS.decidir({ tool_name: 'mcp__claude-code-remote__get_session', transcript_path: tr('Sigue') })) === 'pasa', 'B25: get_session sigue permitido'); }\n"
     "  // B26 (11-12): documentos al día tras la APK verde. Textos reales del «Ahora» de TRASPASO (NEXOCHAT eff83aa, f888096, 5f118c0)\n"
     "  { const DA = require('./docs_al_dia'), M = 60000, t = Date.parse('2026-12-11T00:30:00Z'), ap = (n, min) => ({ tag: 'nightly-' + n, at: t - min * M });\n"
     "    const tr3283 = '## Ahora\\n- Publicadas y verdes: pausa BT 2→5→10 (APK 3281) y calma de llegadas (APK 3283).';\n"
     "    const tr3285 = '## Ahora\\n- APK 3285 (hora en la lista) publicada y verde. (b)8: rama `rafaga-abrir` juntada con NEXOCHAT.';\n"
     "    const tr3288 = '## Ahora\\n- APK 3288 = (b)8 publicada y verde. Candado suelto.';\n"
     "    const noApp = (f) => /^(tests|docs|tools|\\.github|\\.claude)\\//.test(f) || (/\\.md$/i.test(f) && f !== 'NOVEDADES.md');\n"
     "    const nov = (h) => 'x\\n<!-- APK -->\\n<es-419>\\n- uno\\n</es-419>\\n<!-- /APK -->\\n' + h.map((n) => '### APK ' + n + ' (10-12-2026)\\n- algo\\n').join('');\n"
     "    ok(/3285/.test(DA.motivoTraspaso(ap(3285, 40), tr3283, t) || ''), 'B26: 3285 verde hace 40 min con el TRASPASO de la 3283 frena (caso real)');\n"
     "    ok(DA.motivoTraspaso(ap(3285, 40), tr3285, t) === null, 'B26: 3285 en el TRASPASO pasa');\n"
     "    ok(DA.motivoTraspaso(ap(3288, 60), tr3288, t) === null, 'B26: 3288 en el TRASPASO pasa (caso real)');\n"
     "    ok(/3290/.test(DA.motivoTraspaso(ap(3290, 20), tr3288, t) || ''), 'B26: 3290 (P6) verde hace 20 min sin TRASPASO frena (caso real)');\n"
     "    ok(DA.motivoTraspaso(ap(3290, 10), tr3288, t) === null, 'B26: dentro de los 15 min no frena');\n"
     "    ok(DA.motivoTraspaso(ap(3290, 60), 'APK 32900 y nightly-32901', t) !== null, 'B26: 32900 no cuenta como 3290');\n"
     "    ok(DA.motivoTraspaso(null, tr3288, t) === null && DA.motivoTraspaso(ap(3290, 60), null, t) === null, 'B26: sin APK o sin TRASPASO no frena');\n"
     "    ok(/### APK 3290/.test(DA.motivoNovedades(['src/a.js', 'NOVEDADES.md'], nov([3288]), ap(3290, 60), noApp) || ''), 'B26: app cambiada sin «### APK 3290» se niega');\n"
     "    ok(DA.motivoNovedades(['src/a.js', 'NOVEDADES.md'], nov([3290, 3288]), ap(3290, 60), noApp) === null, 'B26: con «### APK 3290» pasa');\n"
     "    ok(DA.motivoNovedades(['src/a.js'], nov([3288]), ap(3288, 60), noApp) === null, 'B26: P6 (98f1d25) con «### APK 3288» pasa (caso real)');\n"
     "    ok(DA.motivoNovedades(['tests/sim/x.js', 'docs/y.md'], nov([3288]), ap(3290, 60), noApp) === null, 'B26: sin app (sin APK) no pide historial'); }"),
    ("  sinCache(); ok(!S.reloj(repo, { ahora: T0, fuenteAPK: () => null }).pide, 'B9: sin dato de APK no frena');",
     "  sinCache(); ok(!S.reloj(repo, { ahora: T0, fuenteAPK: () => null }).pide, 'B9: sin dato de APK no frena');\n"
     "  // B26: el gancho de cierre usa la misma fuente que el reloj\n"
     "  sinCache(); ok(/APK 9 /.test(S.docsAlDia(repo, { ahora: T0, fuenteAPK: apk(0.5), traspaso: '## Ahora\\n- APK 8 publicada.' }) || ''), 'B26: gancho de cierre frena con la APK 9 fuera del TRASPASO');\n"
     "  sinCache(); ok(S.docsAlDia(repo, { ahora: T0, fuenteAPK: apk(0.5), traspaso: '## Ahora\\n- APK 9 publicada y verde.' }) === null, 'B26: gancho de cierre pasa con la APK en el TRASPASO');\n"
     "  sinCache();"),
])

# ── Documentos: REVISION manda; CLAUDE.md solo remite ─────────────────────────────────────────────────────────────────────────
cambia('docs/REVISION.md', [
    ("3. Verde → NOVEDADES al historial con su número, TRASPASO (cola) al día y 3–5 pruebas cortas para los teléfonos del dueño.\n",
     "3. **En cuanto la APK N sale verde, antes de cualquier otra cosa (≤ 15 min) — B26:** commit `[skip ci]` directo a NEXOCHAT con\n"
     "   TRASPASO (Ahora: «APK N publicada y verde»; lo publicado fuera de la Cola) y AREAS (el paquete ✅ con N). NOVEDADES: el bloque pasa a\n"
     "   «### APK N» en el paquete siguiente (B2: NOVEDADES cuenta como código). Y 3–5 pruebas cortas para los teléfonos del dueño.\n"),
    ("| B25 | Sin transcripciones |",
     "| B26 | Documentos al día tras la APK | Cerrar el turno o `subir.js revisar` con la última APK verde > 15 min fuera del TRASPASO de NEXOCHAT; `revisar` con la app cambiada sin «### APK N» en NOVEDADES | `gancho_stop.js` + `subir.js` + `docs_al_dia.js` |\n"
     "| B25 | Sin transcripciones |"),
    ("Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`).",
     "**Por qué B26 (dueño 11-12, `docs/parches/reglas_b26.md`):** el Paso 4.3 estaba escrito sin gancho y no se cumplía: la 3285 tardó\n"
     "~30 min en llegar al TRASPASO y la 3290 (P6) salió verde sin estar en ningún documento.\n\n"
     "Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`)."),
])
cambia('CLAUDE.md', [
    ("otra (B17) · una zona a la vez (B20).",
     "otra (B17) · una zona a la vez (B20) · APK verde → TRASPASO y AREAS a NEXOCHAT `[skip ci]` en ≤ 15 min, «### APK N» con el\n"
     "  paquete siguiente (B26)."),
])

if fallos:
    print('\n'.join('✗ ' + f for f in fallos)); sys.exit(1)
print('✓ B26 aplicado. Ahora: node tests/sim/ganchos.test.js')
