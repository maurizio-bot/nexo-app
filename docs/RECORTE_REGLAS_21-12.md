# Recorte de reglas — propuesta de la revisora (21-12, para decisión del dueño)

Diagnóstico: casi todas las reglas nacieron de un problema real, pero se apilaron sin quitar ninguna. Hoy son 61 filas en
`docs/CANDADOS.md`, 7 ganchos y ~25 puntos de FOCO que a veces se contradicen. Esta noche frenaron trabajo listo: una revisión
negada por no anotar la APK en TRASPASO (B26), una previa ligada al contenedor (sello local), un archivado negado en falso.
Con las 5 sesiones mandándose mensajes, cada despertar relee 150–250k de contexto: $9–12 por hora por sesión.

## SE QUEDAN (núcleo que sí atrapa errores)
1. **Prueba roja antes del arreglo y causa raíz.** El arreglo se demuestra con una prueba que fallaba.
2. **`zona.js` verde en local, y CI verde en `rev/*` antes de publicar.** A NEXOCHAT solo llega lo verde (gancho_push).
3. **Revisión del diff, y CONF del validador SOLO en seguridad, cifrado y caminos de red**: una por APK, no una por ítem.
4. **Principios de producto:** Nexbeat = todos los caminos; seguridad útil sin trabar (FOCO 0); lo que reporta el dueño es un hecho.
5. **Tras un rojo, commit nuevo (sin amend) y no relanzar un árbol ya verde** (reuso_ci, relanzar): es barato y ahorra CI.
6. **No usar `npm run build:web`; no tocar `base-estable-*`.** Recorte de la salida larga (gancho_recorte): ahorra contexto.
7. **Una APK cuenta solo si sale en releases.** Todo en español.
8. **Cadencia única: APK cada hora con lo que esté verde.** Un rojo sale del tren y se arregla aparte.

## SE QUITAN (procedimiento que frena sin proteger)
| Regla | Por qué quitarla |
|---|---|
| Regla 1 «solo “.”» + gancho de silencio (3 ganchos) | Te deja sin saber el estado; obliga a comunicarse por otras sesiones (más despertares y más gasto). |
| FOCO 1 + `docs/FOCO.txt` (ramas permitidas) | El congelamiento de 14-12 ya pasó; hoy solo niega ramas legítimas. |
| B26 `docs_al_dia` (TRASPASO debe nombrar la última APK) | Esta noche frenó dos subidas listas por un documento. |
| B24 NOVEDADES como bloqueo de `revisar` | Se escribe una vez al publicar, no en cada revisión. |
| Candado B7 (`candado.js`) | Publica una sola sesión; el candado no evita ningún choque real. |
| Sello de previa por contenedor (`roja_zona` sello local) | Obliga a repetir 25–40 min de zona en cada contenedor nuevo; `revisar` puede correr la zona él mismo. |
| Cruce en anillo (`cruce.cjs`) y vigilante cada 20 min | Pura vigilancia entre sesiones: turnos y contexto sin producir código. |
| Frenos de contexto (`freno_ctx --arranque/--hora/--gasto`, `frenotope`, `arranque_ligero`) y relevos cada ~1 h | Cada relevo cuesta ~120k de arranque más el traspaso. Con menos sesiones casi no hacen falta. |
| `archivar.js` (unpushed_work) | Dio falsos «sin subir»; basta comprobar con git. |
| Gancho que prohíbe esperar (`sleep`, send_later < 15) | Obliga a cortar turnos y volver a despertar (más relecturas); basta el criterio. |
| Línea «conducta:» obligatoria y FOCO 10 como compuerta de `publicar` | El contenido sigue en la revisión; como bloqueo solo añade otra vuelta. |
| FOCO 2, 9, 11, 13, 14, 15, 17, 22 (cadencias, parejas, lotes, cierre único) | Se reemplazan entre sí; quedan en el punto 8 de arriba. |
| Meta-regla «toda regla con candado» (`reglas.test.js`, `CANDADOS.md`) | Es lo que convirtió cada problema en un script nuevo. |
| Validador como sesión siempre viva; diseño al validador antes de cada ítem | El validador se abre por APK con el diff completo de seguridad. |

## Sesiones
De 5 (revisora, A, B, validador, Fénix) a **3: una que programa S, una que programa F y una que revisa y publica**. El validador
se abre solo para la CONF de la APK. Menos mensajes cruzados, menos relevos, menos gasto.

## Si el dueño aprueba
La revisora hace el cambio en un solo commit: CLAUDE.md queda en ~1 página con el núcleo, se quitan los ganchos y las guardas de
`subir.js` de la tabla de arriba, y `reglas.test.js` sale del CI. Nada de lo de «Se quedan» cambia.
