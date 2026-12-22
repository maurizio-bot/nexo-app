# Revisión adversaria del cambio entre caminos (29-11-2026, pedido del dueño)

Pedido: «busca los huecos sí o sí; reales, no inventados; honesto». Dos fuentes: (1) investigación en internet de cómo lo hacen otros y
sus fallas documentadas; (2) revisión del diseño (`CONTRATO_CAMINOS_28-11.md`, `PLAN_BLUETOOTH_28-11.md`) contra el código ya escrito de
la fase 1 y los diagnósticos reales del 28-11 (`nexo-private/diagnosticos/diagnosticos.json`). Lo marcado «sospecha» no está confirmado.

## Veredicto sobre los incidentes reales del 28-11
| Incidente | ¿Lo resuelve el diseño tal como está escrito? |
|---|---|
| Relés «todos en pausa 14959 s» (S24 15:24) | **No** (C1) |
| Puente «no pudo abrir la sesión (relé desconocido)» (S24 16:44) | **No** (G2) |
| BLE a MTU 23 mandando un mensaje largo a 100 B/s en bucle (Redmi 16:36) | **No; «juntar» lo empeora** (C2) |
| Anuncio «dónde leo» que no se renueva al pasar a datos | **No** (G1) |
| Enlaces repetidos al mismo contacto | Sí, en la fase 2 (un enlace por contacto, desempate por Nexbeat ID) |

## CRÍTICOS
**C1. Todos sus relés en pausa = nada sale durante horas.** `destinos()` devuelve `en_pausa` y no publica (`politica_reles.js:93`,
`RelayPolicy.kt:84`); una pausa `policy` dura 6 h para TODO lo que vaya a ese relé (`pausaMs`); M1 (S5/S6) espera la menor pausa (hasta
6 h); el nativo no contesta ni el saludo (`NetBg.kt:816`); el saludo con mi lista nueva tampoco sale (`_publishNow` descarta los relés en
pausa). Es el caso de los ✓✓ del Redmi 70 min sin salir. Propuesta: pausa por relé Y por clase de evento (tamaño/kind); sondeo con UN
sobre chico cada 10–15 min en vez de 6 h; aviso «no puedo escribir en tus relés, lee también en X» por cualquier camino (BLE/LAN/puente);
escenario con pausa `policy` de 6 h (hoy el 6 solo prueba `rate` 5 min).
Además (internet): relés que cuentan gift wraps por día y por IP, o solo de miembros → `POLITICA` con tope DIARIO en B.5.4, no solo por minuto.

**C2. MTU 23: el diseño insiste.** B.2.3 «M3: textos sin cambio» y ARCH_CHICO «por GATT igual (cabe)»; el plan BLE S5 «LISTO con mtu 23»
choca con A.2 (MTU ≤ 50 → DEGRADADO); `juntar` arma sobres de hasta 60 000 caracteres (`calendario.js:41-49`) = ~10 min a 100 B/s; el
avance cuenta el ACK de la radio (ATT), así que `SIN_AVANCE` nunca salta aunque el receptor descarte el mensaje. Propuesta:
`maxBytes` del GATT = velocidad medida × mitad del plazo de armado del receptor; avance = lo que el receptor YA ARMÓ; no juntar por un
carril lento; MTU 23 y > unos KB → otro carril.

**C3. ✓ que miente y pendientes para siempre.** Lo `GUARDADO` solo se republica por `RELE_PERDIO`/`LISTA_NUEVA`/`CADUCA`, y nadie en `src/`
detecta esas causas (`republicar()` solo lo llama el escenario 33). Los relés no garantizan guardar 7 días (estudios: el 20 % de 712 relés
caído > 40 % del tiempo; el relé «que debería» tener el evento a menudo no lo tiene). `GUARDADO(transporte)` en LAN/BLE nunca se
reintenta (`reenvioApp` una sola vez, `calendario.js:163`). Con `lecturasDe` = null, `daGuardado` da ✓ con cualquiera de mis relés
(`politica_reles.js:74,98`). Propuesta: pedir por id lo GUARDADO sin ✓✓ a los 10 min, 1 h y 6 h (si no está → `RELE_PERDIO`);
`GUARDADO(transporte)` vuelve a `CREADO` tras unos minutos sin ✓✓; con anuncio viejo no dar ✓ fuera de esa lista.

## GRAVES
**G1. «Dónde leo» no se renueva y app/nativo anuncian listas distintas.** Nada compara si `myReads()` cambió; `_helloAll(false)` solo
saluda a no saludados o `up` (`net_link.js:665`); la app anuncia donde está suscrita (`net_publish.js:36`), el nativo todos los
configurados (`NetBg.kt:315`); `at` viene del reloj del otro y `prev.at >= t` congela el anuncio si su reloj iba adelantado
(`net_publish.js:56`). Propuesta: re-anunciar al cambiar el conjunto, a TODOS; una sola `myReads` común; `at` = contador de versión.

**G2. Puente «relé desconocido».** La oferta es una foto de los relés abiertos (`gw_link.js:706`) pero al abrir sesión se compara con los
abiertos de AHORA (`:727`, `GwServe.kt:196`); app y nativo del puente con listas distintas; no hay causa ni plan B; `situacion()` manda a
S4 todo lo cercano (`elegir.js:115`) y S4 no tiene `net.gw`. Propuesta: aceptar cualquier relé de la oferta vigente o contestar con la
lista nueva; `SALTO_FALLA` para `net.gw`; `net.gw` en S4.

**G3. El código de la fase 1 ya contradice al contrato.** `blocked:`/`restricted:` = `ban` en `tipoLimite` pero `POLITICA` en `motivos.js:40`
(dos clasificadores); `DORMIDO` reenvía cada 60 s sin tope (`calendario.js:133`) contra A.6.2 «toque y esperar» (recrea el zombi);
`PLAZO_TEXTO_MS` fijo 15 s contra «3 × p90 entre 8 y 60 s»; ✓ con el primer OK (B.5.2 pide 2); el freno fija el carril de destino
(`contacto_ruta.js:236`) contra «el de menos fallos»; `LECTURAS_MAX` 12 contra 8; `situacion()` nunca devuelve S2; S3/S4 con
`net.canReach`, que mezcla V1 y V2 (prohibido por el principio 4). Además la regla `policy` busca palabras sueltas (`paid` encaja en «unpaid»).

**G4. El freno bloquea causas que deberían forzar.** Solo `CAIDA`, `SIN_AVANCE` y `USUARIO` lo rompen (`contacto_ruta.js:222`): con
internet fijado y `RECHAZO_TODOS`, estando cerca, el Bluetooth queda bloqueado 10 min. `RECHAZO_TODOS` y `SIN_ACK` deben forzar.
(QUIC añade una regla que B.3 no tiene: si el camino nuevo falla, volver al ÚLTIMO VALIDADO.)

**G5. Dos ejecutores: paridad sin proteger.** El testigo solo existe en JS (`calendario.js:53`); `RutaCalendario.kt` copia la aritmética
pero no `resultado`/`unir`/testigo; los vectores solo prueban números; el escenario 21 es JS contra JS sin matar el proceso; la clave del
diario `msgId|ev|at|carril` esconde dos salidas iguales en el mismo ms; `unir` no copia los fallos (la espera creciente vuelve a 0).

**G6. «Juntar» rompe el receptor nativo.** `NetBg.kt:750` toma UN id por sobre y `NetOutbox.receiptOf` también: con la app dormida no
salen aviso ni ✓✓ de los mensajes juntados.

**G7. Migración (D.3).** Fases 1–4: cada mensaje con DOS dueños (calendario en internet + 14 mecanismos viejos en BLE/LAN); en la fase 2
`_resolveDeviceIdForNexoId` sigue mandando hasta la 5; la meta «sombra ≥ 95 % igual» compara contra lo de hoy (que sabemos mal) y solo
el primer camino de un TEXTO (`ble_send.js:414-422`).

## De la investigación (otros sistemas): lo que pone en riesgo el diseño
1. **Abrir varios caminos a la vez tira enlaces** (B.3.6): la radio de 2,4 GHz es compartida; Nearby/SO y Briar #240 lo documentan;
   conexiones BLE en paralelo → error 133 (uno a uno funciona). Abrir BLE de uno en uno y no escanear durante una transferencia.
2. **Escaneo BLE: 5 `startScan` cada 30 s por APP** y falla SIN error. Hace falta un limitador global; A.2 no debe dar por bueno un escaneo «arrancado».
3. **Subidas de camino que fallan en un modelo** dejan a Nearby cayéndose sin parar: memoria de fallos POR PAR de teléfonos con espera creciente.
4. **Radios apagadas**: desde fin de 2026 Nearby ya no enciende Wi-Fi/BT solo; falta la causa «radio apagada» explicada al usuario.
5. **Servicio en primer plano `dataSync`: 6 h cada 24 h** (Android 15) y luego no arranca hasta que el usuario abra la app → confirmar el tipo del servicio nativo.
6. **FCM alta prioridad sin notificación visible se degrada**: la escalera de toques (2, 10, 30 min, 2 h) puede degradar justo al que duerme.
7. **Tope real de ~7 conexiones BLE por teléfono** (Briar: 8 por piconet): en la multitud (EDC) el cupo importa más que lo que dice B.3.7.
8. **Wi-Fi Direct**: un grupo a la vez en controladores de serie; IP del dueño fija 192.168.49.1 → `jump.wd` entre grupos probablemente no funcione: medirlo pronto.
9. **DTN quitó la custodia** del núcleo (plazos difíciles): apoya que mande el ✓✓ extremo a extremo y la custodia del puente sea pista.
10. **Meshtastic se congestiona > 150 nodos**: apoya no inundar.
11. **FireChat (Hong Kong 2014)**: la malla casi no se usó; la prueba del vagón/EDC debe medir uso real, no solo si es posible.
12. **Bridgefy** dejaba rastrear usuarios aun con Signal: lo que se anuncia por radio cercana («dónde leo» por BLE/LAN) es metadato → auditoría de seguridad.
13. Lo que el diseño hace BIEN según otros: las tres vidas separadas (Apple reconoce que distinguir enlace de transporte es difícil),
    política pura con vectores, ráfaga que no dobla la pausa, cupo a la mitad 1 h, `OCUPADO` sin castigo, prioridades de toque.

Fuentes de la investigación: Nearby (developer.android.com/blog/posts/upcoming-changes-to-the-nearby-connections-api, github.com/google/nearby/issues),
Apple (developer.apple.com/forums/thread/691072, /748371, /803339), QUIC (arxiv.org/pdf/2511.08375), MPTCP (arxiv.org/pdf/1406.4463),
Briar (code.briarproject.org/briar/briar/issues/1053, /240, /12, /699), Bridgefy (usenix.org/conference/usenixsecurity22/presentation/albrecht),
BitChat (blog.trailofbits.com/2025/07/18/…), Berty (berty.tech/blog/bluetooth-low-energy/), Meshtastic (meshtastic.org/blog/why-meshtastic-uses-managed-flood-routing/),
FireChat (globalvoices.org/2015/01/13/…), DTN (arxiv.org/pdf/2507.17403), Nostr (github.com/nostr-protocol/nips 17.md, arxiv.org/html/2402.05709v2),
Android (punchthrough.com/android-ble-scan-errors/, developer.android.com/develop/background-work/services/fgs/timeout,
developer.android.com/topic/performance/power/power-details, devzone.nordicsemi.com/f/nordic-q-a/77268), Wi-Fi Direct (arxiv.org/pdf/1601.00028).
No se pudo leer: rfc-editor.org y code.briarproject.org (bloqueados por la red de la sesión); los 250 ms de Happy Eyeballs (B.3.6) sin verificar.

## Huecos de la matriz de pruebas (C)
Ningún escenario cubre: pausa `policy` larga en todos sus relés; anuncio viejo tras cambiar de red; puente que contesta «relé
desconocido»; radio que confirma mientras el receptor descarta (MTU 23); relé que borra antes de caducar; el nativo Kotlin real con la
app viva; relojes distintos. El banco no detecta `LISTA_NUEVA` ni `RELE_PERDIO` por sí mismo (la prueba los provoca a mano).
