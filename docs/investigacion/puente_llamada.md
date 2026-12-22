# Investigación: puente en llamadas grupales P2P (3–9 participantes)

Fecha: 2026-12-13. Solo lectura e investigación; no se tocó código ni repos.
Pregunta: cuando dos participantes no se oyen directo, ¿cómo se reenvía su voz/video y cómo se recupera en <2 s si el puente cae, sin audio duplicado, sin subida ×N y sin punto único de falla?

---

## 1. Hallazgos por sistema (con fuentes)

### 1.1 Malla, SFU, MCU (modelos de conferencia)
- **Malla completa (WebRTC mesh):** cada emisor sube una copia a cada receptor. Signal la descarta porque "no escala": la subida crece ×(N‑1). Solo sirve para 3–4 personas con buena subida. Fuente: [Signal, How to build large-scale E2E group calls](https://signal.org/blog/how-to-build-encrypted-group-calls/).
- **MCU (mezcla):** un nodo decodifica, mezcla y reenvía un solo flujo. Escala en bajada, pero el mezclador debe ver el medio (choca con E2E si no es participante), añade CPU y latencia, y es punto único. Fuente: misma de Signal.
- **SFU (reenvío selectivo):** el nodo reenvía paquetes ya codificados sin tocarlos; cada receptor se "suscribe" a lo que necesita. Es el modelo de Signal (hasta 40), WhatsApp, LiveKit y Jitsi. Fuentes: [Signal](https://signal.org/blog/how-to-build-encrypted-group-calls/), [WhatsApp relays](https://atscaleconference.com/calling-relay-infrastructure-at-whatsapp-scale/), [LiveKit SFU](https://docs.livekit.io/concepts/livekit-sfu/).
  - Signal: simulcast + reescritura de SSRC/seq/timestamp; asignación de capas según presupuesto de congestión (googcc/transport‑cc); cifrado por trama tipo SFrame con clave por emisor, rotada al entrar/salir alguien y usada 3 s después.
  - WhatsApp: el relé no descifra; simulcast; "suscripciones de video" pedidas por el receptor; decisiones centrales (hablante dominante, ancho de banda) separadas del reenvío; si un contenedor cae, otro recupera el estado guardado; retransmite pérdidas por tramo con caché de unos segundos.
- **SFU en cascada / distribuido:**
  - Jitsi Octo: puentes conectados en malla completa entre sí; NACK por tramo; cada puente decide hablante activo por su cuenta. Fuentes: [webrtcHacks SFU cascading](https://webrtchacks.com/sfu-cascading/), [jitsi relay.md](https://github.com/jitsi/jitsi-videobridge/blob/master/doc/relay.md).
  - LiveKit: **cada servidor receptor elige por sí mismo de dónde tomar cada pista** (sin coordinador, por tolerancia a fallas); trata al destino como "otro participante". Caída de servidor: hasta ~5 s con reconexión simple; **<1 s con migración en vivo (ICE restart)**. Fuente: [LiveKit distributed mesh](https://livekit.com/blog/scaling-webrtc-with-distributed-mesh).

### 1.2 P2P sin servidor
- **Jami:** un participante es anfitrión y **mezcla** (MCU en un teléfono/PC). ~2 Mbit/s por participante en el anfitrión; recomiendan ≤25 con video; el modelo de anfitrión en swarm sigue con TODOs (quién es anfitrión, negociación). Si falla el anfitrión, el cliente intenta el siguiente URI o crea otra conferencia (reconexión, no failover sin corte). Fuentes: [Jami conferencing](https://jami.net/the-jami-conferencing-system/), [Calls in Swarm](https://docs.jami.net/developer/calls-in-swarm.html).
- **Tox (conferencias "legacy", usadas para audio de grupo):** anillo determinista **sin líder**: cada par conecta con los 2 más cercanos por cada lado según distancia de llave pública; ≤5 participantes = todos con todos. Audio (paquetes con pérdida): dedup por número de 16 bits guardando los últimos 256 por emisor; se reenvía solo a "los 2 pares más cercanos que no son el emisor", **a costa de robustez si fallan conexiones** (lo dice el propio documento). Ping cada ~20 s, congelado a los 60 s. Fuente: [toxcore LegacyGroup](https://hackage-content-origin.haskell.org/package/toxcore-0.2.12/candidate/docs/src/Tox.Application.LegacyGroup.html).
- **BitChat:** voz **push‑to‑talk** (medio dúplex), no llamada. AAC‑LC 16 kHz a 24 kbps, tramas de 64 ms, 1–2 tramas por paquete <210 B para caber en una trama BLE; búfer de 350 ms; sin retransmisión; ~470 ms boca‑oído a 1 salto, +10–40 ms por salto. Fuente: [BitChat PTT](https://instagit.com/permissionlesstech/bitchat/how-does-push-to-talk-voice-work-over-bitchat-mesh-network.md).
- **Briar / Bridgefy:** sin llamadas de voz en tiempo real (texto, foros, adjuntos). BLE da "decenas a pocos cientos de kbps", "inútil para video". Fuente: [Mesh Networking for Mortals, cap. 10](https://cloudstreet-dev.github.io/Mesh-Networking-for-Mortals/ch10-briar-bitchat.html).
- **Serval:** voz 1‑a‑1 sobre malla Wi‑Fi si hay ruta activa; sin grupos documentados; proyecto prácticamente detenido. Fuente: [Wikipedia Serval](https://en.wikipedia.org/wiki/Serval_Project).
- **Conclusión del bloque:** **ningún competidor de malla (Briar, Bridgefy, BitChat, Serval) tiene llamada grupal dúplex con puente y failover.** Lo probado en producción para grupos es SFU (servidor). Nexbeat tiene que combinar SFU (reenvío selectivo y suscripción) con técnicas de enrutamiento ad hoc. Esto es oportunidad y riesgo: no hay implementación móvil que copiar tal cual.

### 1.3 Enrutamiento ad hoc y reparación rápida
- **OLSR (RFC 3626):** cada nodo publica sus vecinos en HELLO; con eso cada uno conoce su vecindario a 2 saltos y elige **MPR**: el subconjunto mínimo de vecinos que cubre a todos los vecinos a 2 saltos. Heurística: primero los que son única vía a algún nodo, luego el de mayor *willingness* que aún aporte cobertura; *willingness* NEVER = nunca relé. Se recalcula al cambiar el vecindario. Fuente: [RFC 3626 §8.3.1](https://www.rfc-editor.org/rfc/rfc3626.html).
- **AODV (RFC 3561):** HELLO cada 1000 ms, se da por perdido tras 2 HELLO perdidos; reparación local con búfer de datos mientras repara. Fuente: [RFC 3561 §6.10–6.12, §10](https://www.rfc-editor.org/rfc/rfc3561.html).
- **Babel (RFC 8966):** sin bucles por condición de factibilidad; la selección **DEBE tener histéresis** (cambiar solo si la nueva ruta fue "consistentemente buena por un tiempo"), no disparar actualizaciones por fluctuaciones menores. Valores típicos: HELLO 4 s, suavizado con vida media de 4 s. Fuentes: [RFC 8966 §3.6–3.7](https://www.rfc-editor.org/rfc/rfc8966.html), [VyOS Babel](https://docs.vyos.io/en/1.5/configuration/protocols/babel.html).
- **B.A.T.M.A.N.:** cada nodo solo sabe el mejor siguiente salto; v IV métrica por pérdida, v V por throughput; métricas propagadas cambian despacio, conectividad local rápido. Fuente: [Wikipedia B.A.T.M.A.N.](https://en.wikipedia.org/wiki/B.A.T.M.A.N.).
- **IP Fast Reroute / LFA (RFC 5286):** **respaldo precalculado** para cambiar de inmediato sin esperar reconvergencia; condición de alternativa sin bucle. Fuente: [RFC 5286](https://www.rfc-editor.org/rfc/rfc5286.html).
- **BFD (RFC 5880):** detección de caída = multiplicador × intervalo de latidos, independiente del protocolo de rutas. Fuente: [RFC 5880](https://www.rfc-editor.org/rfc/rfc5880).
- **SMPTE ST 2022‑7 (protección sin corte):** se envían **dos copias idénticas por caminos distintos** y el receptor las fusiona por número de secuencia RTP; si un camino falla "la salida sigue sin falla" y no hay paso de conmutación. Fuente: [AWS MediaLive 2022‑7](https://docs.aws.amazon.com/medialive/latest/ug/multicast-2022-7.html).
- **libp2p circuit relay v2:** relé de último recurso con reservas y límites de duración/datos; no pensado para medios en tiempo real. Fuente: [go‑libp2p circuitv2](https://pkg.go.dev/github.com/libp2p/go-libp2p/p2p/protocol/circuitv2/relay).

### 1.4 Medios
- **Opus DTX:** en silencio envía un paquete de ruido de confort cada ~400 ms → el silencio NO sirve para detectar caída. Fuente: [libopus DTX](https://libopus.web.app/article/libopus-dtx-behavior-with-absolute-silence).
- **RED (RFC 2198) en SFU:** redundancia de audio dentro del paquete; distancia 2 ≈ +64 kbps sobre Opus 32 kbps; mejora clara con 20–60 % de pérdida; los SFU no reenvían audio en silencio y el 78 % de conferencias de meet.jit.si tenía ≤3 hablantes. Fuente: [webrtcHacks RED en SFU](https://webrtchacks.com/implementing-redundant-audio-on-an-sfu/).
- **SVC en Android:** el VP9 por hardware **solo hace capas temporales (L1T3)**; pedir capas espaciales falla en silencio. Software sí, con costo de CPU/batería. Fuente: [Stream, SVC en Android](https://getstream.io/blog/svc-android-debugged/). Implicación: el puente puede bajar fps tirando capas temporales sin recodificar; para bajar resolución hace falta simulcast.
- **BLE:** techo teórico ~0,8 Mbps (1M PHY+DLE) y ~1,4 Mbps (2M PHY); en teléfonos reales bastante menos y variable por modelo. Fuente: [Memfault BLE throughput](https://interrupt.memfault.com/blog/ble-throughput-primer).

### 1.5 Autenticación de origen
- **SFrame (RFC 9605):** clave por emisor (KID) → el que reenvía no lee el medio y el receptor sabe de quién es; ~22 B por trama. Pero **§7.2: con claves simétricas cualquier miembro puede enviar medio que parezca de otro**; SFrame no lo evita (haría falta firma). Fuente: [RFC 9605](https://www.rfc-editor.org/rfc/rfc9605.html).
- En Nexbeat el puente **es participante**: tiene la clave y puede descifrar y, con claves de grupo, falsificar. Opciones probadas para autenticar origen frente a un miembro: firma por paquete (Ed25519 64 B a 50 pps ≈ 25 kbps, más que el audio: inviable en BLE), **TESLA** (RFC 4082 / RFC 4383, revelación diferida de claves, requiere reloj aproximado y retrasa la verificación un intervalo) o **MAC por pareja** (el emisor añade una etiqueta corta por cada receptor; viable solo con grupos pequeños). Fuentes: [RFC 4082](https://www.rfc-editor.org/rfc/rfc4082.html), [RFC 4383](https://www.rfc-editor.org/rfc/rfc4383.html).

---

## 2. Tabla comparativa

| Modelo | Qué hace | ¿Sirve en teléfonos, 3–9, sin servidor? | Límite conocido |
|---|---|---|---|
| Malla completa | Todos a todos | Solo 3–4 y con subida buena | Subida ×(N‑1); no resuelve pares que no se oyen |
| MCU / anfitrión que mezcla (Jami, `call_bridge.js` actual) | Un nodo mezcla | Funciona, pero un teléfono mezclando gasta CPU/batería | Punto único; failover = reconexión; mezcla no se puede deduplicar ni cambiar sin corte |
| SFU (Signal, WhatsApp, LiveKit) | Reenvío selectivo + suscripción del receptor | **Sí, como patrón**: el "puente" es un participante actuando de SFU parcial | Probado con servidor, no en malla de teléfonos |
| SFU distribuido (LiveKit, Octo) | Cada receptor elige su fuente | **Sí**: elección por el receptor evita depender de vistas iguales | Failover <1 s requiere estado previo listo |
| Tox anillo | Topología determinista por llave, reenvío a 2 vecinos | Sí, pero no optimiza por calidad | Débil ante fallas (lo admite el doc) |
| BitChat PTT | Ráfagas por malla BLE | Sí, solo medio dúplex | No es llamada; +10–40 ms por salto |
| OLSR MPR | Conjunto mínimo de relés que cubre 2 saltos | **Sí**: es justo el problema "quién puentea a quién" | Necesita HELLO con lista de vecinos |
| LFA / BFD | Respaldo precalculado + detección por latido | **Sí** | Detección = multiplicador × intervalo |
| ST 2022‑7 | Doble envío por dos caminos, fusión por seq | **Sí para audio** (barato) | Duplica el tráfico reenviado |
| SFrame + TESLA / MAC por pareja | Cifrado por emisor + autenticación de origen | Sí; TESLA o MAC según presupuesto | SFrame solo no autentica frente a otro miembro |

---

## 3. Crítica del diseño del ejecutor

Diseño: elección determinista sin líder; cada uno publica a quién oye y q (0–100); por cada par sin enlace, candidatos = quienes oyen a ambos ordenados por q → puente y reserva; solo el puente reenvía; 600 ms sin paquetes → reenvía la reserva; dedup origen:seq; sin candidato → internet/relé o «Sin ruta con X»; video reenviado codificado con tope por q. Más las condiciones del coordinador (latido 200 ms, histéresis, tope de pares por puente, vistas desfasadas, vuelta del principal, autenticación, pago solo sin gratis).

**Lo que está bien y coincide con lo probado**
- Publicar vecinos + calidad = HELLO de OLSR/Babel. Correcto.
- Puente y reserva precalculados = LFA. Correcto.
- Latido de 200 ms y caída a 600 ms = BFD con multiplicador 3. Correcto, y necesario porque Opus DTX calla ~400 ms.
- Reenviar sin recodificar = SFU. Correcto (y mejor que la mezcla actual de `call_bridge.js`).
- Dedup por origen:seq = Tox (ventana de 256) y ST 2022‑7. Correcto.
- Histéresis = exigida por Babel §3.6.

**Lo que hay que cambiar**
1. **Quién decide: el receptor, no un cálculo que todos deben hacer igual.** "Determinista sin líder" depende de que todos tengan la misma vista; con vistas desfasadas salen dos puentes (audio doble) o ninguno (silencio). LiveKit y WhatsApp lo resuelven con **suscripción explícita del receptor**: Y, que no oye a X, pide a B «reenvíame X» y a R «quédate de reserva para X». B reenvía solo lo pedido, como estado blando que caduca si Y deja de renovarlo (con el mismo latido). Así una vista desfasada nunca genera reenvíos que nadie pidió.
2. **Quién detecta la caída: el receptor.** Solo Y puede ver que B dejó de entregarle; la reserva no. `docs/PUENTE_LLAMADA.md` §2 ya lo hace así (Y manda 'f' a la reserva): se confirma, con la reserva ya suscrita de antemano para que el cambio sea ≈ 600 ms + 1 RTT + búfer → <1 s.
3. **Audio: doble envío (ST 2022‑7) donde el camino lo aguanta.** En Wi‑Fi (local, Direct, Aware) puente y reserva reenvían ambos el audio de X a Y y Y descarta duplicados por seq: **corte cero, sin detección**. El audio cuesta ~16–24 kbps, irrelevante en Wi‑Fi. Sobre BLE, reserva en espera (1:1) con activación por el receptor. Esto no es "audio duplicado" (el receptor reproduce una sola vez) ni subida ×N (el emisor sube una vez).
4. **Elegir puentes por cobertura (MPR), no par por par.** Ordenar candidatos por q en cada par por separado puede cargar todo en el mejor q o repartir sin sentido. OLSR: por cada emisor X, elegir el conjunto mínimo de relés que cubre a todos los que no oyen a X; primero quien es única vía, luego mayor q con cobertura; q = 0 (batería baja, calor) = nunca relé. Con eso el tope de pares por puente sale natural.
5. **Un solo salto de puente para tiempo real.** BitChat mide +10–40 ms por salto y el audio en vivo ya está cerca del límite. Regla: un paquete reenviado lleva marca de salto y nunca se reenvía otra vez → sin bucles por construcción. Si no hay puente de 1 salto: internet/relé (gratis primero) o «Sin ruta con X».
6. **Vuelta del principal: no revertir mientras la reserva va bien.** `docs/PUENTE_LLAMADA.md` condición 5 vuelve al principal en cuanto llega su latido (+1 s de solape). Lo probado es volver solo si la reserva empeora o tras un periodo estable (decenas de segundos), como el "wait‑to‑restore" de la protección de redes y la histéresis de Babel (suavizado ~4 s). Evita ir y venir si el principal parpadea.
7. **Video: no por BLE; L1T3 o simulcast por Wi‑Fi.** El hardware Android solo hace capas temporales; el puente baja fps tirando capas sin recodificar. Bajar resolución exige simulcast (más batería). Tope por q = qué capas reenvía, no recodificar.
8. **Audio por BLE: tramas largas.** Empaquetar 40–60 ms por paquete (BitChat: 64 ms, <210 B) para bajar overhead de cabeceras y MAC; reenviar solo a quien habla (DTX + detección de voz), como hacen los SFU.
9. **Autenticación de origen: ser honestos con el límite.** Clave por emisor tipo SFrame con rotación al entrar/salir (modelo Signal) protege de quien no está en la llamada, pero el puente puede falsificar a otro (RFC 9605 §7.2). Para cerrarlo: MAC corto por pareja (con 9 personas: 8 etiquetas de 4 B = 32 B por paquete; a 60 ms ≈ 4 kbps) o TESLA. Recomiendo MAC por pareja, porque Nexbeat ya tiene canal por pareja para repartir claves y el grupo es pequeño.
10. **Un solo decisor de caminos.** La elección del transporte de cada tramo (puente↔receptor) debe pasar por `elegir()`, no por lógica propia de llamadas (contexto §12–13 ya marca el problema de varios decisores).

---

## 4. Recomendación concreta

**Adoptar:** patrón **SFU distribuido con suscripción del receptor** (LiveKit/WhatsApp) + **selección de relés tipo MPR** (OLSR) + **respaldo precalculado y detección por latido** (LFA + BFD) + **doble envío de audio en Wi‑Fi** (ST 2022‑7) + **clave por emisor y MAC por pareja** (SFrame + autenticación de origen).

Flujo:
1. Cada 200 ms cada participante publica: vecinos que oye, por qué camino, q suavizado (vida media ~4 s), versión de vista.
2. Cada receptor Y, por cada X que no oye directo, elige puente y reserva entre quienes oyen a ambos (cobertura MPR, q, tope de pares) y les envía suscripción (renovada con el latido; caduca a ~1 s sin renovar).
3. El puente reenvía a Y solo lo suscrito, una vez, marcado como reenviado (no se re‑reenvía).
4. Wi‑Fi: la reserva también reenvía el audio (1+1); Y deduplica por origen:seq (ventana 256). BLE: reserva en espera; Y la activa tras 600 ms sin paquetes ni latidos del puente.
5. Sin puente de 1 salto: internet/relé (gratis antes que datos) o «Sin ruta con X» en pantalla.
6. Cambio de puente principal solo con mejora sostenida; no revertir mientras la reserva va bien.

---

## 5. Pruebas (rojas primero)

Unidad / simulación (sin teléfonos):
- Topología A–B–C con B↔C sin enlace: B y C se oyen vía A; ningún audio doble.
- Vistas desfasadas: B y C con vistas distintas durante 2 s → nunca dos puentes reenviando lo mismo sin suscripción; nunca silencio >2 s.
- Caída del puente: corte en t; audio vuelve en <1 s (BLE, 1:1) y sin hueco (Wi‑Fi, 1+1).
- Silencio largo con DTX: no dispara failover (gracias al latido).
- Puente con q oscilando: sin cambios de puente más de 1 vez cada N s (histéresis).
- Vuelta del principal: no revierte mientras la reserva va bien.
- 9 participantes en cadena: ningún relé supera el tope de pares; paquetes reenviados no se reenvían (sin bucle).
- Sin candidato: aparece «Sin ruta con X» y se usa internet solo si hay ruta gratis o permitida.
- Origen falsificado por el puente (MAC por pareja inválido) → descartado.
- Wrap de seq de 16 bits y reinicio de emisor (nuevo epoch) en el dedup.

En teléfonos reales:
- Llamada de 3 con B y C fuera de alcance entre sí, por BLE y por Wi‑Fi; apagar el Bluetooth/Wi‑Fi del puente a mitad.
- Medir boca‑oído por salto, kbps por enlace BLE, batería y temperatura del puente (`call_power.js`) 10 min.
- Video por Wi‑Fi con L1T3: confirmar en el bitstream que el hardware entrega capas temporales.

---

## 6. Riesgos
- **No hay referencia móvil probada** de llamada grupal dúplex en malla con failover: lo probado es SFU con servidor. Nexbeat combina piezas probadas, pero la combinación es nueva; hay que medir en teléfonos.
- **BLE:** capacidad real baja y variable; con varios hablantes reenviados puede saturar. Mitigar con solo‑quien‑habla, tramas largas y nada de video.
- **Batería y calor del puente:** reenviar mucho calienta; q debe bajar con batería/temperatura y el tope de pares debe cumplirse.
- **Autenticación:** sin MAC por pareja o TESLA, un participante‑puente puede falsificar audio de otro. Documentarlo si se pospone.
- **Rotación de claves:** rotar al entrar/salir (Signal usa 3 s de margen) puede causar cortes si no se maneja bien con el failover.
- **Varios decisores de camino** en el código actual pueden pelear con la lógica de llamada si no se integra en `elegir()`.

## CAMBIOS del coordinador (13-12): estándares que se toman
- **Anti-repetición por emisor:** SFrame (RFC 9605 §4.3 y §9.3) numera con KID (clave/época) + CTR por emisor y descarta lo ya visto;
  se toma: época al azar por ingreso + nº del origen dentro de la marca HMAC por par (la marca por par es el cambio 7 ya aprobado).
- **Quién no me oye:** OLSR (RFC 3626 §7, HELLO) solo da un enlace por simétrico si el vecino me lista entre los que oye; se toma: el
  latido y las marcas van a quien NO me tiene en su 'h', no a quien yo no oigo.
- **Tope del puente:** GCC (draft-ietf-rmcat-gcc §6, control por pérdidas) baja la tasa con pérdidas > 10 % y la sube con < 2 %; se
  toma la idea en envíos (origen × receptor) con umbrales 5 % / 1 % (voz sin retransmisión: más estricto). Arranque Bluetooth = 2
  envíos (`GB_CAP_BT`): con Opus ~24 kb/s + cabecera, 2 copias más la voz propia y la recibida caben en lo que el GATT entrega con
  holgura en teléfonos medios; más, sin medir, arriesga cortes. Wi-Fi = 16 (`GB_CAP_WIFI`). Ambos se ajustan solos por medición.
