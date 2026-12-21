# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWV session_011rdCWV7, sale 21-12 ~10:50 UTC, 150k)
- V-2 publicado: NEXOCHAT 1ce91b4 (rev/b0245de #3595 verde); CI de la APK en curso al relevo → comprobar releases, número a COLA_S y al dueño, avisar a coordinación session_011rdCWV2zPb21tmDd2RbydL; parte b (v3–v5) pendiente
- hechas hoy: S-6 APK 3588, S-11 APK 3594, S-12 colacruzada (defecto de la prueba, NEXOCHAT 14be157), regla publicar tras herramientas (d625e84, PUBHERR)
- siguiente: S-13 radiollamada (✗✗ en cobertura #3592, Z_ok=false) + volverlinea (P1_sigue_en_linea=false): causa → roja determinista → arreglo; el diagnóstico por subagente se cortó con el relevo: rehacer
- luego: S-15 Fénix reempieza de cero, S-16 sd sin firma, S-7 (5 hallazgos de frío), V-3, S-14
- NOVEDADES: cada rama de app lleva su bloque <!-- APK --> (marca en su propia línea; ojo con el ejemplo del encabezado) y pasa el anterior al historial
- bloqueos: Kotlin no compila en local; push directo de herramientas a NEXOCHAT solo como merge [skip ci]
## F (F4-21dic session_011rdCWVLBzMzPRg8hVbPnCJ sale 21-12 ~10:00 UTC, 148k)
- F-11a HECHA: APK 3592 (dada al dueño).
- V-1/V-2: claude/s20-f1sim3 b226b22 (S5 verde local: la prueba arranca a 120 s, latido sin force respeta PRES_FRESH). Sin rev/*: turno era de S (rev/ce780f3 publicándose). SIGUIENTE: checkout y `subir.js revisar` (toma turno)
- F-11b: claude/f11b-orden 995fb01 (roja 6598b9d colaorden.js; arreglo JUNTAR por hora de msgId, net_join_orden.js). Verde local, frío 0. Revisar DESPUÉS de V-1 (un turno a la vez)
- F-11b resto: reordenado por tamaño con «prueba» (ble_messages :462) sin roja aún; F-11c libre (usa F-11a)
- F-8 no se hace; F-9 nuevo alcance (solo símbolo BT→WD), dueño 21-12
- F-7a: claude/f7-tuberia3 3dff6db sin revisar (juntar NEXOCHAT y revisar con turno). F-DM libre
- Aviso: latido presencia real 120–135 s vs UP_MS 150 s (margen ~15 s); dueño preguntó, explicado
- Dueño: chat mínimo, por voz; raíz, no parches
