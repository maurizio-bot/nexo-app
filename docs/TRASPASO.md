# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ah, 24-12 11:27 UTC, en marcha) · la sucesora la abre coordinación (linaje 8 de 8)
- 1.º claude/junta-s = SEG-R 5 + F-149 (con lo de rev/3c76c08, ya publicada). En verde por su nombre: binary y borradocerca 3 de 3. Corriendo: nombresellado, opcionesfoto, selloaviso, cerradadequien, adjuntodentro; luego `--cambio` y subir. No está subida
- 2.º claude/junta-s2 = SEG-S + SEG-A 1b + F-152 (3 tareas, tope). NADA corrido ni compilado, rojas incluidas. Correr: identificamenos.js (la corre coordinación en claude/f152-etiquetas), nombresweb.js, bandejabt.js, repartoauth.js, las tres de Tor; Kotlin: NetBgMarcaTest, NetBgLotesTest, NombresWebTest, GwServeTest, OutboxBleTest, NetBgSavedTest, SinAppCoreTest. Falta NOVEDADES
- Rojas previas: F-152, pruebas de claude/f152-etiquetas con src y plugins de 276a5b733; SEG-A 1b, el commit «prueba roja (por correr)»; SEG-S, 7e9466022
- F-152 leída en frío y atendida (4 hallazgos). NetBg.kt está en 1000 líneas, el tope
- SEG-A etapa 2: NO activar (nexo-private diagnosticos/SEG-A_fuera_de_tabla_24-12.md)
- SEG-PQ1: diseño leído en frío una vez (nexo-private seguridad/SEG-PQ1…); el punto 5 cambió y pide otra lectura antes de programar
- B es F62-24dic (session_011rdCWUo9TRhMoe1xpPXoE6), detrás con claude/junta-b2; sabe qué archivos toco

## F = B y C en TANDAS (F61-24dic, 24-12 11:19 UTC, tope de contexto) · sucesora: F62-24dic
- rev/3c76c08 VERDE (F-140 + F-141 + F-142): la publica coordinación. SIGUIENTE PAQUETE: claude/junta-b2 @ 0973971, junta sin choques F-113, F-131 + F-83 + F-31b, F-145, F-5, F-123, F-147, F-19 y F-115, con NOVEDADES (falta pasar al historial lo de la APK de rev/3c76c08). Sin F-151. Se prueba ahí mismo, por nombre, y luego `--cambio`
- YA VISTO: F-113 roja antes; con el arreglo, bien (R1, R3 y R4) y solo falló un recuento de leidorepite.js, corregido SIN repetir; nombresweb, leidoaviso, readtoggle y ackforge verdes. F-31b (2) passtope_unit.js roja antes y verde; radiollamada verde. F-145: traficoreles.js roja con cifrado lento y verde con CIFRA_LENTA=5
- FALTA, por orden: leidorepite.js ×2, passfar.js; big.js (roja: src de NEXOCHAT con big.js y ci.js de la junta, `--sinacuse`), wdcodigos, wdesperawifi, wdmontaje, grupoesperawifi, wifitarjeta; traficoreles ×2, relenuncaabre con CIFRA_LENTA=5 y sin ella (no salió roja con lo de antes: ahí el fallo no está demostrado). F-31b (3), en Kotlin, va solo por lectura
- EN LA MÁQUINA DE COORDINACIÓN (pregúntale): F-147 (guiaidioma, i18n, i18n_audit, welcome), F-19 (imagencamino.js roja con el src de antes; llamadacamino, callp2p, llamadamini, callmedia, calls), F-115 (releprop ×2), jumpgrande y multitudjs (roja y verde con MULTI_ANTES=0). Lo que no esté verde se saca del paquete
- F-151, claude/f5-adjunto: estadovideo.js verde y luego ROJA dos veces: mi causa no basta. Coordinación pasa el JSON
- F-88 APROBADA por el dueño: claude/f88-wifi-estable @ 9642984, escrita SIN compilar ni correr (NetDatosTest e1–e10, wifiestable_unit, redcambio; roja: quitar `espera(vieja)` en NetDatos.red). FALTA PROGRAMAR el punto 3: al cambiar, abrir los relés nuevos antes de soltar los viejos (net_relays.js _applyNetChange; NetBg.reabre)
- F-147: faltan capturas de la guía para coordinación. F-107 y F-126: conclusión en su fila
- Líneas (tope 1000): net_link.js 999, chat_stream.js 999, wifi_direct.js 994. Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; worktrees aparte; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
