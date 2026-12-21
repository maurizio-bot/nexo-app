# COLA — frente F (funcional) · 21-12
Estados: libre · reclamada (se escribe «reclamada <sesión> <hora UTC>»; caduca a las 2 h sin commit ni rev/* corriendo) · bloqueada (con la causa) · en vuelo (hay rama y trabajo; se termina, no se rehace) · hecha (APK) · dueño (espera decisión).
Detalle de cada id: privado `auditorias/PENDIENTES_15-12.md` (grep por «#N» o «F-N»). Estado tomado de `auditorias/ESTADO_PENDIENTES_20-12.md`
(corte 20-12 13:50 MX) y TRASPASO 21-12 04:42 UTC; «verificar» = comprobar en el código antes de trabajar.

## En vuelo que no estaba en la lista del dueño (se cierra primero)
| id | qué | rama / sha | falta |
|---|---|---|---|
| V-1 | F1 #20: saludo con reloj adelantado cuenta como oído | claude/s20-f1sim3 dff476c (arreglo 914fd72) | en vuelo · F2-21dic 06:40 UTC: rev/3ed7a61 ROJO (oscila O4: enGracia llama oidoAhora en un this sin él; e6b, netcanreach N1: canReach falso con pares sin lastRx; traficoreles T4: 38 presencias en 69 min) |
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
| F-7a | Archivo grande en streaming, un solo progreso (F13a-2 tubería) | F-13 (F13a-2) + CAMBIOS m1–m3 (APROBACIONES:655) | plugins/nexo-ble (BigFile, BigPipe, PluginFiles, PluginWifiDirect), src/ui/big*, tests/kotlin | el progreso no vuelve a 0; JVM m1–m3 verdes; hallazgos 1–3 del frío con su roja | en vuelo · F2-21dic (session_011rdCWTjF1wsWAzDJxoHsLd) 06:22 UTC, freno_ctx -9k | claude/f7-tuberia2 8d382a7 (rebase sobre NEXOCHAT 67dbefb; la rama vieja no se pisa) → rev/c73b7ce (CI 50742946243). Rojas frío 1–3 aparte (JVM f1–f3), arreglo: ack 2 sin tail, h de 'bh' en disco (BigHs .enc.h, barrido 24 h), servir con .hpend + sha lo pone (BigFin.alServir). JVM local verde (BigTail 14, BigFile 17) con espejo Google de Maven (init script: maven-central.storage-download.googleapis.com). Frío del incremento: en curso. Quedan 4–6 del frío (bajos) para otra tarea |
| F-7b | m4: bigtuberia.js T8/T9 por conducta, no por regex del código | CAMBIOS m4 (APROBACIONES:655) | tests/sim/bigtuberia.js | T8 y T9 llaman a la ruta real del emisor y de las acciones | libre | tras publicar F-7a (sin apilar) |
| F-8 | ETA y motivo en la tarjeta de relé | F-19 | src/ui/ | — | dueño | 16-12 dijiste «no se tocan F19 y F28»: ¿se levanta? |
| F-9 | Fases visibles en el montaje de Wi-Fi Direct | F-29 (parte «montaje WD con progreso fijo 1 %») | src/ui/, PluginWifiDirect.kt | el usuario ve la fase, no un 1 % fijo | dueño | figura como «decisión del dueño pendiente» |
| F-10 | Motivo «sin voz tras NAT» en la baldosa | sin id hallado | src/…/calls.js, src/ui/ | la baldosa dice por qué no hay voz | libre | diseño visible: el texto lo ve el dueño |
