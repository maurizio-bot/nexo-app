# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWUR session_011rdCWURWTWXzHaABiHj4bg, releva 22-12 a 281k de contexto)
- En CI (turno tomado): rev/e764f61 run 50985500018 = claude/f3-franja (F-3: contacto recién agregado arriba y parpadeando + inicio más rápido; y S-28: los contactos ya no se guardan vacíos encima). Verde → en esa rama `subir.js publicar e764f61`, comprobar la APK en releases y la cobertura de 12, colas a hecha y aviso con enlace; rojo → commit nuevo ahí
- Orden (dueño, vía coordinación): S-28 → SEG-0 → aro F-3b (con «Llegó tarde») → SEG-A…F → F-6, F-18, D-1…D-8 → V-2b. Todo está en las colas; el detalle de SEG-*, en nexo-private (add_repo)
- S-28: tras publicar, mirar el mismo defecto (guardar vacío antes de haber leído) en mensajes, grupos, llaves, estados y fijados
- F-6 a medias: claude/f6-foto-bt (rojas + l2_fast.js con turno en el canal); la prueba l2mediano.js tarda ~5 min
- publicado: APK 3647 (S-15c, S-21b), cobertura 12/12
- útil: empujar a NEXOCHAT desde un worktree aparte, commit en un comando y push en otro; zona.js es una a la vez en todo el equipo; la 1.ª vez en una carpeta nueva compila Kotlin (varios min)
- avisos: coordinación session_011rdCWV2zPb21tmDd2RbydL (una línea al arrancar, por APK y por bloqueo)
## F (F10-22dic session_011rdCWUDuwLKEquwnUTYRza, releva 22-12 04:00 UTC a ~150k propios)
- En CI (turno tomado): rev/f20d594 run 50965598625 = claude/fbtsinred-a (NEXOCHAT 3642 + F-BTSINRED-a + F-ROTID + F-GRANDE + F-17 S2/S5, una APK). Verde → `node tests/sim/subir.js publicar f20d594`, release, marcar hechas las 3 filas + nota F-17, número al dueño, línea a coordinación. Rojo → `bash tools/ci_fallos.sh 50965598625` por subagente; arreglo en commit nuevo.
- Luego: claude/f17-respaldo 1a58dc3 (F-17 S1 + arreglos del frío H1/H2 de S2/S5, todo verde local): juntar NEXOCHAT ya con la APK anterior, NOVEDADES (bloque propio; el anterior al historial con su número), frío del incremento, `subir.js revisar`.
- Orden del dueño (01:36 vía coordinación): nada que no se refleje en la app; juntar ítems chicos en una APK. Orden: F-17 S3, S4 (mapa en la fila F-17) → F-BTSINRED-b (rama desde NEXOCHAT con -a publicada; detector net_link.js:242) → F-18 → F-BTSINRED-c (números de batería a coordinación ANTES) → F-6 → F-3 → F-10 → F-1/F-2/F-5 (comprobar) → F-ROTID2 al final.
- Práctica: el trabajo pesado (roja + arreglo de un síntoma) por subagente con encargo cerrado y rutas; zona.js <prueba>.js de UNA en una (3–8 min, en segundo plano si pasa de 10 min); `subir.js revisar` y `publicar` funcionan desde un worktree; la cola en worktree de NEXOCHAT con fetch + reset antes; colacruzada arreglada en NEXOCHAT 1b09681 (era ajena).
- Coordinación (session_011rdCWV2zPb21tmDd2RbydL): una línea al arrancar, al cerrar cada tarea y al publicar; el turno de CI no se deja vacío.
