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
## F (F12-22dic session_011rdCWWzqUdHFsPvXJqFugv, releva 22-12 ~10:20 UTC)
- EN CI: rev/1601bb7 (run 51031233428, lanzado 10:13 UTC) = claude/f21-reofrece: Navidad + F-21 p1 + F-25 JS + F-20 3a + F-22 + F-34. NAVIDAD SALE EL 23-12 A MÁS TARDAR (hora de México). Verde → `subir.js publicar 1601bb7`, comprobar la release, número al dueño y línea a coordinación.
- Si sale rojo: arreglo en commit nuevo. OJO: si el arreglo solo toca pruebas, `subir.js revisar` lo niega («ya salió ROJO»): sello_ci.mismosArbol compara solo la app; no saltárselo, corregir la herramienta con su prueba o avisar a coordinación.
- NOVEDADES de ese paquete no nombra F-22: al pasarlo al historial, añadir «Eliminar para todos, editar y reaccionar le llegan al otro aunque vuelva días después».
- Siguiente APK: F-33 lista en claude/f33-auth c9f26613b (falta UN frío del diff, juntar NEXOCHAT, NOVEDADES, revisar); mirar la espera de hasta 120 s de su fila. Su parte nativa (NetBg.kt) queda pendiente.
- Luego: F-65 (pérdida con ✓✓ dormida; la primera, sin empezar) → F-66 → F-67 (captura al dueño) → F-25 nativo → F-36+F-70 (3 líneas de diseño a coordinación antes) → F-37+F-68 → F-28 → F-29 → D-8+F-72 → F-69, F-71 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto y lo demás. F-65…F-72 salen de la matriz F-35, por lectura: comprobar con la roja.
- Gasto (dueño 22-12, vía coordinación): sin subagentes salvo logs largos de un CI rojo; un frío por paquete; CI con una sola espera; ítems chicos juntos en una APK.
- Dueño pendiente: F-20 3b. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD (solo publicar, rojo, bloqueo, permiso negado o relevo).
