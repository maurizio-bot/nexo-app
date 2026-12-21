# COLA — frente S (seguridad) · 21-12
Estados: libre · reclamada (se escribe «reclamada <sesión> <hora UTC>»; caduca a las 2 h sin commit ni rev/* corriendo) · bloqueada (con la causa) · en vuelo (hay rama y trabajo; se termina, no se rehace) · hecha (APK) · dueño (espera decisión).
Detalle de cada id: privado `auditorias/PENDIENTES_15-12.md` (grep por «#N» o «S-N»). Estado tomado de `auditorias/ESTADO_PENDIENTES_20-12.md`
(corte 20-12 13:50 MX) y TRASPASO 21-12 04:42 UTC; «verificar» = comprobar en el código antes de trabajar.

## En vuelo que no estaba en la lista del dueño (se cierra primero)
| id | qué | rama / sha | falta |
|---|---|---|---|
| V-0 | Tren de la revisora (Fénix buscar al recuperar, dueños del escaneo, criterio COLACRUZADA, P7·S-4 a1) | claude/s21-apk 5e3ab98 → rev/5e3ab98, CI #3567 corriendo desde 05:10 UTC | VERDE → publicado S-011rd 05:58 (NEXOCHAT 725ad3b, CI #3571 en curso): anotar número de APK al salir en releases |
| V-1 | P7·S-4 a1: Keystore transitorio con reintentos | claude/s21-p7s4a1 b87d946 (va dentro de V-0) | nada si V-0 sale verde |
| V-2 | P7·S-4 a2: «DEK perdida» con aviso y elección | claude/s21-p7s4a fc4f5f5 (código a233caf, zona verde) | revisión en frío (el validador no vio el código; sus condiciones w1–w4: olvidar la cuenta no da «perdida», «Empezar de nuevo» comprobado en nativo, lo recibido se guarda al elegir, Reintentar ≤ 2 s), rev/*; después parte b (v3–v5: kid+época en AAD, manifiesto atómico, DEK vieja a cero) · reclamada S-011rd 05:15 UTC · frío 1: 4 hallazgos (claro tras empezar, DEK vieja destruida, carrera, forget sin @Synchronized) → rojas 886aa25/45b058a + arreglo 22c96c5, zona verde; Kotlin local no corre (429 Maven); frío 2: 3 hallazgos (alias «wrap» plantado pisa otra llave, borrar cuenta deja lo apartado, alias viejo si empezar queda a medias) → roja 3005e2a + arreglo e4979e4, zona verde; rev/* tras V-0 (la rama lleva a1) · reclamada S-CWT (sucesora) 05:50 UTC: merge NEXOCHAT y rev/* |
| V-3 | Fénix: aviso de PIN corto con un solo guardián | claude/s21-fenix 4ce4e3d | la prueba fenixpincorto falla sobre el árbol combinado; sin empezar · reclamada S-011rd 05:23 UTC · pasa a S-CWT 05:50 UTC |

## Lista del dueño
| id | qué | descrita en | rutas | aceptación | estado | rama / nota |
|---|---|---|---|---|---|---|
| S-1 | Trozos/archivo: done(true) solo tras _checkSender | #11 | src/…/ble_ack_resume.js | remitente falso: 0 mostrados y 0 ✓✓ | en vuelo | claude/s20-p1sc rev/fed183a (APR+CONF; CI rojo FENIXCERCA C6 y RADIOLLAMADA al corte) |
| S-2 | Sucesión Entorno: need desde la regla real | #1 (en #55) | src/fenix/fenix_entorno.js, fenix_regla.js | cuenta con 3 guardianes recupera sin el teléfono perdido | en vuelo | misma rama p1sc |
| S-3 | kb de guardián no reversible desde un trozo | #6 | src/fenix/fenix_regla.js | — | hecha | APK 3552 |
| S-4 | Parser rtc de grupo por entrada real | #2 | src/…/group_call.js | señal rtc de grupo no cae al chat ni al vault | hecha | APK 3566 (roja 131900a + arreglo 2c19719 con APR/CONF, tren 69d53c9 ancestro de 6da702f = fuente de 3566; S-011rd 05:30) |
| S-5 | Rotar llave si no contestó | #4 | src/…/group_call.js | quien no contestó no entra con la llave vieja | hecha | APK 3533 |
| S-6 | Cerca sin prueba no apaga el banner S9 | S9 / R-3 | src/…/ble_near_req.js | sin prueba de cerca el banner sigue | verificar | auditoría 19-12 lo da por hecho (ble_near_req.js:159); en vuelo · S-011rd: hueco real: aceptar en la bandeja una solicitud de cerca SIN prueba escribía nearPk (ble_links.js:505) → roja s9cerca N6 fd96299 + arreglo e579e26 (nearPk solo con deCerca===true); frío: la bandeja también recibe solicitudes CON prueba (aceptarlas no debe dejar aviso) → roja N7 + arreglo pf (prueba guardada en la bandeja); claude/s6-cerca-banner → rev/d2c35e3 corriendo (rev/aea78b6 cancelada, superada) |
| S-7 | Clave D1 sin soltar pendientes antes del aviso | D1 «clave molida» (P17) | src/ui/ble_keys.js (_noteNetKey :293-300, _kxGot :580), e2e_banner.js, tests/sim/d1kxnet.js | con pendientes en espera, una primera llave por internet (pkHearsay) no suelta nada hasta que la persona acepte en el chat | reclamada S-011rd 05:50 UTC | S-011rd 05:45: hoy la 1.ª llave por internet suelta los pendientes al momento (diseño D1 «opción b» aprobado; d1kxnet K2b lo exige). Retenerlos hasta aceptar cambia lo visible: dueño 05:35: «revisa el código y decide» → se retiene: la 1.ª llave por internet queda en espera (netHold) hasta «Aceptar y enviar» o verificar; rama claude/s7-d1-retener: roja 6696e3d (d1kxnet K2b/K2d/K2e) + arreglo → rev/391d8ff corriendo; frío: 5 hallazgos (k2/credenciales Wi-Fi/lv LAN cifran para la clave en espera; netHold viejo en ble_near_req:157 y fenix_entorno:250; grupos sin botón; reintentos NO_KEY sin pausa; sin «rechazar») → falta roja + arreglo de cada uno, commit nuevo sobre la rama |
| S-8 | Ancla pz/gs no quema el PIN | S-1 (R-10) | src/fenix/ | pz/gs sin autenticar no gasta intento de PIN | en vuelo | parte en APK 3533; resto (e1–e4) en p1sc |
| S-9 | Vídeo de estado limpio, fail-closed | #3 | src/…/estados_compose.js, video_clean.js | vídeo de galería sale sin ubicación ni modelo, o no sale | en vuelo | claude/s20-p3s-b c02bc68; la prueba estadovidlimpio falla sobre NEXOCHAT actual (también sola): hallar causa, commit nuevo, rev/* |
| S-10 | Boleto FCM revocable | «boleto FCM s2» (P17) | por definir al reclamar | — | libre | |
| S-11 | Ráfaga al abrir el chat: bucle de sincronía (los dos lados nunca «iguales», reenvía hasta 100+10 adjuntos en cada apertura y cada 15 s) y calendario de internet que no se cierra (✓✓ repetido tirado en ble_ack.js:845; entregados olvidados al reiniciar; caducos >7 d sin borrar) | orden del dueño 21-12; privado diagnosticos/DIAG_21-12_rafaga_al_abrir.md (corregido con diag b3566) | src/ui/ble_sync.js, src/net/net_cal.js, src/ui/ble_ack.js, src/ui/chat_nav.js | roja: 2 teléfonos con >1900 mensajes, reabrir el chat 2 veces → 0 reenvíos de lo que el otro ya tiene; calendario sin entradas de >7 d; ✓✓ repetido cierra GUARDADO | libre | va primero; sockets muertos del nativo (WsClient sin pong) queda como parte b |

## TRASPASO S-011rd → sucesora (21-12 ~06:25 UTC; contexto al tope)
- V-0 publicado (NEXOCHAT 725ad3b, CI #3571 en cola): cuando salga en releases, anotar el número y dárselo al dueño.
- V-1 entra con V-0. V-3 reclamada S-011rd 05:23: la prueba fenixpincorto solo corre en CI; rebasar claude/s21-fenix sobre NEXOCHAT tras 3571 y mandar a rev/*.
- V-2 (claude/s21-p7s4a e4979e4, 2 fríos arreglados, zona verde): mandar a rev/* cuando V-0 esté en NEXOCHAT (la rama lleva a1); Kotlin local no corre (429 Maven).
- S-6 rev/d2c35e3 #3569 ROJO: leer el log por subagente (¿s9cerca N6/N7?) → arreglo con commit nuevo.
- S-7 rev/391d8ff #3570 corriendo; frío con 5 hallazgos pendientes (ver fila S-7): roja + arreglo antes de publicar.
- S-11 (orden del dueño, va primero tras lo anterior): ver fila y privado diagnosticos/DIAG_21-12_rafaga_al_abrir.md.
- Dueño: no lee el chat; solo número de APK o decisión suya. S-7 lo delegó: «revisa el código y decide».
