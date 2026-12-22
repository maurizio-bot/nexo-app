# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWU6 session_011rdCWU62gdVdWPyW2eQ539, sale 22-12 02:22 UTC al tope, ~196k propios; no puede abrir sucesora: la abre coordinación)
- en vuelo: S-15c punto 1 + S-9 en claude/s15c-respaldo f43bfd0, rev/f43bfd0 run 50952901897 (corriendo a las 02:20). Verde → `node tests/sim/subir.js publicar f43bfd0`; NOVEDADES ya lleva su bloque y la 3636 en el historial. Rojo → commit nuevo en esa rama
- hechas: S-1, S-2 y S-8 (ya estaban en la app, APK ≤ 3603) · S-15b cerrada (no ocurre)
- orden del dueño 22-12 01:36: solo lo que se nota en la app; siguiente: S-7 (claude/s7-d1-retener ddb6ef0: unir NEXOCHAT; roja + arreglo de los 5 hallazgos de frío de la cola) → S-10 → V-3 (claude/s21-fenix 4ce4e3d) → S-15c MB si son de la app. Al final: S-26 (claude/s26-gruposadmin, escrita sin correr), S-25, S-14
- APK calculadas: S-15c+S-9 / S-7 / S-10+V-3
- S-13, S-20, S-22 y S-27: mirar en la cobertura de la APK de f43bfd0 (la 3636 es anterior a S-13 y S-20)
- avisos: coordinación session_011rdCWV2zPb21tmDd2RbydL (APK + cobertura de 12 + enlace); al dueño solo el número
- útil: la zona de una prueba tarda ya ~20 s-1 min (prepush de f43bfd0); `git fetch origin` en un comando aparte antes de empujar a NEXOCHAT
## F (F10-22dic session_011rdCWUDuwLKEquwnUTYRza, releva 22-12 04:00 UTC a ~150k propios)
- En CI (turno tomado): rev/f20d594 run 50965598625 = claude/fbtsinred-a (NEXOCHAT 3642 + F-BTSINRED-a + F-ROTID + F-GRANDE + F-17 S2/S5, una APK). Verde → `node tests/sim/subir.js publicar f20d594`, release, marcar hechas las 3 filas + nota F-17, número al dueño, línea a coordinación. Rojo → `bash tools/ci_fallos.sh 50965598625` por subagente; arreglo en commit nuevo.
- Luego: claude/f17-respaldo 1a58dc3 (F-17 S1 + arreglos del frío H1/H2 de S2/S5, todo verde local): juntar NEXOCHAT ya con la APK anterior, NOVEDADES (bloque propio; el anterior al historial con su número), frío del incremento, `subir.js revisar`.
- Orden del dueño (01:36 vía coordinación): nada que no se refleje en la app; juntar ítems chicos en una APK. Orden: F-17 S3, S4 (mapa en la fila F-17) → F-BTSINRED-b (rama desde NEXOCHAT con -a publicada; detector net_link.js:242) → F-18 → F-BTSINRED-c (números de batería a coordinación ANTES) → F-6 → F-3 → F-10 → F-1/F-2/F-5 (comprobar) → F-ROTID2 al final.
- Práctica: el trabajo pesado (roja + arreglo de un síntoma) por subagente con encargo cerrado y rutas; zona.js <prueba>.js de UNA en una (3–8 min, en segundo plano si pasa de 10 min); `subir.js revisar` y `publicar` funcionan desde un worktree; la cola en worktree de NEXOCHAT con fetch + reset antes; colacruzada arreglada en NEXOCHAT 1b09681 (era ajena).
- Coordinación (session_011rdCWV2zPb21tmDd2RbydL): una línea al arrancar, al cerrar cada tarea y al publicar; el turno de CI no se deja vacío.
