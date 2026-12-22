# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWTc session_011rdCWTcophC6aayBaNN3H6, releva 22-12 a ~440k de contexto)
- publicado: APK 3650 (F-3, S-28), cobertura 12/12
- S-28b LISTA: claude/s28b-otros-almacenes; en cuanto F suelte el turno (rev/5f29ee7, claude/f17-respaldo): `subir.js revisar` y publicar. Es lo primero
- SEG-0 + SEG-H: claude/seg0-recuperacion b3dfa6df0. Correr `zona.js nofue.js` y `zona.js fenixentero.js` (casos a y b, ~5 min; registros en tests/sim/last_logs_fenixentero_*.txt)
  - b: B emite 'fz' tras 'fk', pero N espera 8 s y nunca entra _onPinAtt (fenix_oprf.js). Mirar si llega a N, y w.dev frente a deviceId, a.g y r.fe.n
  - a: N dice «Sin clave pública» de los de lejos (le falta su paquete de claves) y nunca se ven en línea por internet; con B, que está cerca, sí. Al chocar con S-28b (fenix_aviso.js, fenix_entorno.js) valen las dos cosas
- SEG-C, I, K, L: claude/seg-chicas 885a5f0f2; lo que falta de cada una, en su fila. SEG-A/B: ramas viejas claude/s12-nombres 2bad7d6 y claude/s15-s10b 01d616f, sin empezar
- Orden (dueño, vía coordinación, para una PRUEBA DESTRUCTIVA): S-28b → SEG-0 + H → I → A…F → J, K, L → V-2b → aro (F-3b), F-6 (claude/f6-foto-bt 029bc8003, verde local), F-18; D-1…D-21 después. Detalle en nexo-private/auditorias (HALLAZGOS_ANTES_DE_LA_PRUEBA_22-12, FENIX_RECUPERACION_ROTA_22-12, PEDIDOS_ANTIGUOS_22-12)
- útil: worktree aparte para NEXOCHAT; zona.js una a la vez; gradle con -Pkotlin.compiler.execution.strategy=in-process. Avisos: coordinación session_011rdCWV2zPb21tmDd2RbydL
## F (F10-22dic session_011rdCWUDuwLKEquwnUTYRza, releva 22-12 04:00 UTC a ~150k propios)
- En CI (turno tomado): rev/f20d594 run 50965598625 = claude/fbtsinred-a (NEXOCHAT 3642 + F-BTSINRED-a + F-ROTID + F-GRANDE + F-17 S2/S5, una APK). Verde → `node tests/sim/subir.js publicar f20d594`, release, marcar hechas las 3 filas + nota F-17, número al dueño, línea a coordinación. Rojo → `bash tools/ci_fallos.sh 50965598625` por subagente; arreglo en commit nuevo.
- Luego: claude/f17-respaldo 1a58dc3 (F-17 S1 + arreglos del frío H1/H2 de S2/S5, todo verde local): juntar NEXOCHAT ya con la APK anterior, NOVEDADES (bloque propio; el anterior al historial con su número), frío del incremento, `subir.js revisar`.
- Orden del dueño (01:36 vía coordinación): nada que no se refleje en la app; juntar ítems chicos en una APK. Orden: F-17 S3, S4 (mapa en la fila F-17) → F-BTSINRED-b (rama desde NEXOCHAT con -a publicada; detector net_link.js:242) → F-18 → F-BTSINRED-c (números de batería a coordinación ANTES) → F-6 → F-3 → F-10 → F-1/F-2/F-5 (comprobar) → F-ROTID2 al final.
- Práctica: el trabajo pesado (roja + arreglo de un síntoma) por subagente con encargo cerrado y rutas; zona.js <prueba>.js de UNA en una (3–8 min, en segundo plano si pasa de 10 min); `subir.js revisar` y `publicar` funcionan desde un worktree; la cola en worktree de NEXOCHAT con fetch + reset antes; colacruzada arreglada en NEXOCHAT 1b09681 (era ajena).
- Coordinación (session_011rdCWV2zPb21tmDd2RbydL): una línea al arrancar, al cerrar cada tarea y al publicar; el turno de CI no se deja vacío.
