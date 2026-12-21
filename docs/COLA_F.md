# COLA — frente F (funcional) · 21-12
Estados: libre · reclamada (se escribe «reclamada <sesión> <hora UTC>»; caduca a las 2 h sin commit ni rev/* corriendo) · bloqueada (con la causa) · en vuelo (hay rama y trabajo; se termina, no se rehace) · hecha (APK) · dueño (espera decisión).
Detalle de cada id: privado `auditorias/PENDIENTES_15-12.md` (grep por «#N» o «F-N»). Estado tomado de `auditorias/ESTADO_PENDIENTES_20-12.md`
(corte 20-12 13:50 MX) y TRASPASO 21-12 04:42 UTC; «verificar» = comprobar en el código antes de trabajar.

## En vuelo que no estaba en la lista del dueño (se cierra primero)
| id | qué | rama / sha | falta |
|---|---|---|---|
| V-1 | F1 #20: saludo con reloj adelantado cuenta como oído | claude/s20-f1sim3 dff476c (arreglo 914fd72) | en vuelo F1-21dic: rev/3ed7a61 (CI 50739949872), zona verde |
| V-2 | F1 #27/#32/#35: presencia NET con OK de relé y reintento | claude/s20-f1sim3 dff476c (arreglo e0774d0) (diseño APR+CONF) | en vuelo F1-21dic: rev/3ed7a61, zona verde. Revisión en frío: 4 hallazgos. 1 y 4 reales → roja S6 (208ee48) y arreglo db67082 (_presByeLuego, freno v=0). 2 no aplica (la presencia no es pesada). 3 ya pasa por camino real (guarda S6b). c6 = metadatos, aceptable |

## Lista del dueño
| id | qué | descrita en | rutas | aceptación | estado | rama / nota |
|---|---|---|---|---|---|---|
| F-1 | Espera de sincronía solo tras envío confirmado | F-8 (14 E7a/E7b) | por definir al reclamar | sin envío OK no se arma la espera | verificar | parte en APK 3479; ver qué resta |
| F-2 | Detección lenta: degradación y medio muerto BLE | ítem 6 de la lista F / #48 | plugins/nexo-ble, src/…/ble_link* | medio muerto se nota en < 27 s; sin vaivén lan/ble | verificar | #48 hecho en APK 3555; restan MTU 23 en 2.º enlace y permanencia |
| F-3 | Franja de conectados: alta rápida; splash que pinta antes | F-4 (franja) + F-23 (splash) | src/ui/ | contacto que conecta aparece en la franja sin esperar; primer pintado antes | libre | F-4 parcial en APK 3497; F-23 sin empezar |
| F-4 | Reintento de grupo hasta que todos confirmen | sin id hallado (¿#77?) | src/…/groups.js, ble_send.js | mensaje de grupo se reintenta hasta «llegó a N de N» | libre | |
| F-5 | Adjunto por puente: reenvío o marca | F-9 / S10 | por definir al reclamar | adjunto que no cruza el puente se reenvía o queda marcado | verificar | F-9 dado por hecho en APK 3490; confirmar adjuntos |
| F-6 | Foto por BT en trozos binarios y ventana mayor | ítem 13 (F3.3) | plugins/nexo-ble, src/…/big* | foto de 300 KB por BT en mucho menos de 24 s | libre | |
| F-7a | Archivo grande en streaming, un solo progreso (F13a-2 tubería) | F-13 (F13a-2) + CAMBIOS m1–m3 (APROBACIONES:655) | plugins/nexo-ble (BigFile, BigPipe, PluginFiles, PluginWifiDirect), src/ui/big*, tests/kotlin | el progreso no vuelve a 0; JVM m1–m3 verdes; hallazgos 1–3 del frío con su roja | en vuelo · reclamada F2-21dic (session_011rdCWTjF1wsWAzDJxoHsLd) 06:22 UTC, freno_ctx -9k | claude/f7-tuberia 84402a0 (cherry-pick 48d0e5d → ef15221, rojas m1–m3 950d071, arreglo 84402a0); SIN rev/*. JVM sin correr (Maven 429). Zona roja SOLO en traducciones (lista claves de ble_ack_*, ble_blobs, ble_relay: ¿lo provoca el diff? NEXOCHAT CI verde). Frío: sin fallos de cifrado; pendientes 1) ack 2 solo con tail vivo (BigFile:214) → reintento tras cifrar termina da «sin confirmación»; 2) 'bh' antes de la oferta solo en memoria (bigHs) y se pierde si muere el proceso; 3) serve con .hpend responde «falta h» aunque venga sha (ponerH ahí); 4) m1 available() no ve bytes tardíos (bajo); 5) par que vuelve a build vieja con bp en caché; 6) ponerH (SHA de 1 GB) dentro del lock. Sin dueño: lo suelta F1-21dic (tope de contexto) |
| F-7b | m4: bigtuberia.js T8/T9 por conducta, no por regex del código | CAMBIOS m4 (APROBACIONES:655) | tests/sim/bigtuberia.js | T8 y T9 llaman a la ruta real del emisor y de las acciones | libre | tras publicar F-7a (sin apilar) |
| F-8 | ETA y motivo en la tarjeta de relé | F-19 | src/ui/ | — | dueño | 16-12 dijiste «no se tocan F19 y F28»: ¿se levanta? |
| F-9 | Fases visibles en el montaje de Wi-Fi Direct | F-29 (parte «montaje WD con progreso fijo 1 %») | src/ui/, PluginWifiDirect.kt | el usuario ve la fase, no un 1 % fijo | dueño | figura como «decisión del dueño pendiente» |
| F-10 | Motivo «sin voz tras NAT» en la baldosa | sin id hallado | src/…/calls.js, src/ui/ | la baldosa dice por qué no hay voz | libre | diseño visible: el texto lo ve el dueño |
