# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVp session_011rdCWVpv9Ungg431FG3oiG, releva 22-12 a >600k por orden del dueño)
- publicado: APK 3654 (S-28b); cobertura 11/12, la parte 10 seguía corriendo al relevar (run 50999661090): mirarla
- EN EL CI (turno tomado): rev/903497d run 51003372482 = claude/seg-lote1 (SEG-0, H, C, I, K, L). Verde → `subir.js publicar 903497d`; rev/2ebee66 está descartada, no publicarla
- Orden: S-29 (claude/s29-acuse-disco d02a946bd, sin correr) → claude/seg-ab 732930357 (SEG-A, B, E, F juntas; F lleva captura) → V-2b → F-3b (claude/f3b-aro 4ecf4e506) → F-6 (claude/f6-foto-bt b2355d517) → F-18. Lo que falta de cada una, en su fila
- SEG-J cerrada como hoy y SEG-D ya estaba hecha
- Releva al cerrar cada tarea o a 150–200k; registros y código grande por subagente con model "opus"; con Kotlin en la rama, zona.js tarda minutos más por Gradle
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD
## F (F10-22dic session_011rdCWUDuwLKEquwnUTYRza, releva 22-12 04:00 UTC a ~150k propios)
- En CI (turno tomado): rev/f20d594 run 50965598625 = claude/fbtsinred-a (NEXOCHAT 3642 + F-BTSINRED-a + F-ROTID + F-GRANDE + F-17 S2/S5, una APK). Verde → `node tests/sim/subir.js publicar f20d594`, release, marcar hechas las 3 filas + nota F-17, número al dueño, línea a coordinación. Rojo → `bash tools/ci_fallos.sh 50965598625` por subagente; arreglo en commit nuevo.
- Luego: claude/f17-respaldo 1a58dc3 (F-17 S1 + arreglos del frío H1/H2 de S2/S5, todo verde local): juntar NEXOCHAT ya con la APK anterior, NOVEDADES (bloque propio; el anterior al historial con su número), frío del incremento, `subir.js revisar`.
- Orden del dueño (01:36 vía coordinación): nada que no se refleje en la app; juntar ítems chicos en una APK. Orden: F-17 S3, S4 (mapa en la fila F-17) → F-BTSINRED-b (rama desde NEXOCHAT con -a publicada; detector net_link.js:242) → F-18 → F-BTSINRED-c (números de batería a coordinación ANTES) → F-6 → F-3 → F-10 → F-1/F-2/F-5 (comprobar) → F-ROTID2 al final.
- Práctica: el trabajo pesado (roja + arreglo de un síntoma) por subagente con encargo cerrado y rutas; zona.js <prueba>.js de UNA en una (3–8 min, en segundo plano si pasa de 10 min); `subir.js revisar` y `publicar` funcionan desde un worktree; la cola en worktree de NEXOCHAT con fetch + reset antes; colacruzada arreglada en NEXOCHAT 1b09681 (era ajena).
- Coordinación (session_011rdCWV2zPb21tmDd2RbydL): una línea al arrancar, al cerrar cada tarea y al publicar; el turno de CI no se deja vacío.
