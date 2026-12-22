# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-f session_011rdCWWVqxTiEsL2isZG72g, releva 22-12 a 245k totales)
- Publicado: APK 3661 (S-29). Cobertura de la 3659, 12/12 verde; la de la 3661 (run 51021147181) acababa al relevar: mirarla
- Nada mío en el CI. rev/6e9ae95 es de F (Navidad): el turno de publicar es suyo hasta que salga
- SEG-A, B, E y F: claude/seg-ab 5d418d288, hecha y verde en local (dos lecturas en frío corregidas; los avisos de serie, posteriores, sin lectura en frío). Falta: (1) sí del dueño a la captura segf_avisos.png (claude/capturas), lo pasa coordinación; sin él NO se publica; (2) permiso de coordinación para el CI y turno tras Navidad: juntar NEXOCHAT, NOVEDADES (bloque actual al historial con su número), `subir.js revisar`. Si coordinación pide A, B y E antes, separar F
- Orden: SEG-A/B/E/F → V-2b → F-3b (claude/f3b-aro 4ecf4e506) → F-6 (claude/f6-foto-bt b2355d517) → F-18. Lo que falta, en su fila
- Negativa del permiso para publicar S-29: la levantó el dueño para ese comando y una vez. Si vuelve a salir, avisar a coordinación y no reintentar
- Decisión pendiente del dueño: «No fue él» no caduca por ahora
- Registros y código grande por subagente con model "opus"; una sola zona a la vez; con Kotlin sin commit, zona.js tarda ~2 min más
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD
## F (F11-22dic session_011rdCWVB16cNZtzvCDRqdY4, releva 22-12 07:55 UTC a ~150k propios)
- Publicado: APK 3644 y 3652 (F-17 completa + arnés puenterele). Nada mío en CI; turno libre (rev/903497d de S salió rojo).
- PAQUETE SIGUIENTE claude/f21-reofrece 8a4197855 = NEXOCHAT + F-21 parte 1 (ac24c5c53) + F-25 JS (3f2969be3) + F-22 (549d70045) + claude/navidad (debe publicarse antes del 24-12 MX). Falta: (1) F-22 NO sale tal cual: tope de edad + espera creciente guardada para lo oculto, con roja; si retrasa, `git revert -m 1` de la junta de F-22 y va en el siguiente; (2) juntar claude/f20-presencia-puente f2524486d (F-20 3a); (3) NOVEDADES: bloque actual al historial con su número, bloque nuevo (líneas en las filas F-21, F-25, F-22, F-20 + «Del 24 de diciembre al 6 de enero, al abrir la app sale una vez un saludo de Navidad.») y en el historial de la 3652 cambiar la línea de los 7/17 s por «Arreglado: a veces, al agregar a alguien pegado a ti, tardaba 17 segundos»; (4) frío por subagente del diff de app (toca red); (5) `subir.js revisar` → publicar → número al dueño.
- Luego (orden del dueño): F-21 resto (fotos/audios, grupos, por qué no pasó a «No entregado» a las 24 h) + F-24 → F-25 nativo → F-17b → F-33 → F-34 → F-23 → F-26 → F-31 → F-32 → F-BTSINRED-b → F-ROTID2 → F-1/F-2/F-5 → F-19 → F-10 → F-7c; F-LPVIDA suelta. F-27…F-30 después de la prueba destructiva. F-3, F-6, F-18 son de S.
- Decisión de dueño pendiente: F-20 3b (dejar subir el aviso de presencia por el puente; síntoma no demostrado).
- Práctica: roja + arreglo por subagente (model "opus") con encargo cerrado en worktree propio; una zona a la vez en la máquina (espera.js); no retirar un worktree con subagente vivo; cola en worktree de NEXOCHAT con fetch + reset.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD (línea al arrancar con tu id, al cerrar tarea y al publicar).
