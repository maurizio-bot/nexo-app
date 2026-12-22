# Puente de llamada robusto (3–9 participantes, voz y video) — diseño v2 (13-12)

> **Estado del documento (13-12):** APROBADO por el coordinador (f2aa17e) · tipo: diseño · base: investigación `docs/investigacion/puente_llamada.md`
> (SFU en cascada, Jami, Briar, Bridgefy, BitChat, Babel/BATMAN) · índice: `docs/INDICE.md`
> La revisora revisa el código contra este documento (cada punto con su prueba).

**Hoy (`group_call.js`, APK 3327/3329):** todo vecino común reenvía la voz (audio doble, subida ×N); con 3 y el puente que sale, B y C
quedan en «Sin señal»; el video no se reenvía; lo reenviado va con la llave común de la llamada (un puente podría falsificar voz).

## Diseño v2
1. **SFU sin mezcla + elección tipo OLSR (MPR):** el puente reenvía paquetes ya codificados, no mezcla (como Signal/WhatsApp/LiveKit).
   Cada uno anuncia en 'c' a quién oye directo ('h') y su capacidad 'q' (calidad de enlace, subida libre, batería, temperatura). Se
   elige el MÍNIMO conjunto de puentes que cubre a todos los que no se oyen (como los MPR de OLSR), no un puente por par. Batería baja
   o teléfono caliente → q = 0: nunca es puente.
2. **Decide el RECEPTOR:** Y, que no oye a X, pide a B (el mejor candidato que oye a los dos) «reenvíame X» y elige a R de reserva.
   Un solo pedidor por flujo evita dos puentes o ninguno cuando las vistas difieren.
3. **Caída detectada por Y:** latido de B cada 200 ms en el tramo (no silencio de voz: VAD/DTX daría falsos); 600 ms sin latido o sin
   voz de X cuando B dice que la tiene → Y pide a R. Meta: recuperación < 1 s.
4. **Reserva en espera**, sin envío doble permanente. El doble envío por Wi-Fi (estilo SMPTE ST 2022-7) queda como opción solo si en
   teléfonos reales < 1 s no basta.
5. **Un solo salto:** lo reenviado no se reenvía (sin bucles). Si vuelve el puente original, no se regresa a él mientras R vaya bien.
6. **Medios:** sin video por Bluetooth; por Wi-Fi el puente baja fps según q (simulcast solo si hace falta: gasta batería). Voz por
   Bluetooth en paquetes de 40–60 ms.
7. **Autenticidad por emisor:** firma/etiqueta corta por emisor y por receptor (RFC 9605 §7.2; ~4 kbps con 9) para que el puente no
   pueda inyectar ni alterar voz o video; paquete alterado → descartado.

**Se mantiene:** histéresis (cambiar de puente sin caída solo si otro supera su q por ≥ 15 durante ≥ 6 s), tope de carga por puente
(q/25 flujos, mín. 1), dedup origen:seq, «Sin ruta con X» cuando no hay camino, internet/relé solo vía `elegir()` y solo si no hay
camino gratis.

**Descartadas:** todos reenvían (lo de hoy: doble audio, subida ×N); inundación con TTL (bucles, ancho ×N²); líder/coordinador (punto
único de falla); renegociar un tramo directo al caer el puente (> 1 s); mezcla en el puente (decodificar rompe el cifrado de extremo a
extremo y gasta batería).

## Pruebas rojas (simulación, `gcpuente9.js`)
3–9 participantes con matriz de bloqueos → conjunto mínimo de puentes que cubre a todos y tope de carga; batería baja/caliente nunca
puente; vistas desfasadas 2 s → un solo puente por flujo (decide el receptor); corte del puente en plena llamada → voz de vuelta < 1 s
por la reserva; DTX (quien calla) no dispara cambio; histéresis; vuelve el original y no se regresa a él; lo reenviado no se reenvía;
sale el origen → nadie sigue reenviando; dos salidas seguidas; reingreso → re-elección sin doble; video solo por Wi-Fi y con tope;
paquete reenviado alterado → rechazado; sin ruta → «Sin ruta con X». Contraprueba 3329: doble reenvío y «Sin señal».

## Pruebas en teléfonos reales (las hace el dueño)
Las de la lista de `docs/investigacion/puente_llamada.md` (recuperación medida en ms al apagar el Bluetooth del puente, batería y
temperatura del puente en 10 min de llamada de 3 y de 5, voz por Bluetooth de 40–60 ms sin cortes, video por Wi-Fi a fps bajos).

## Cierre de la revisora (13-12, antes del código)
1. **Marca por emisor, no firma asimétrica:** HMAC-SHA256 truncado a **4 bytes** por receptor, con la llave del PAR emisor→receptor
   (derivada de la llave E2E de ese par; un puente no la tiene, así que no puede falsificar a otro miembro). Una trama reenviada lleva
   una marca de 4 B por cada receptor detrás de ese puente (con 9: ≤ 8 × 4 = 32 B). Sin firma asimétrica por trama (cara en BLE/CPU).
2. **Latido solo en silencio (DTX):** con voz, la propia trama vale de latido; el latido de 200 ms sale solo cuando el emisor calla.
   Prueba que mida bytes/s por puente con 9.
3. **Límite: un salto.** Con 9 y malla rala puede no haber puente común aunque exista camino de 2 saltos: entonces la fila dice
   «Sin ruta con X» (gcpuente9 tiene ese caso). Queda anotado como límite conocido; dos saltos solo con datos de teléfonos reales.

## Implementación
- **Etapa 1 (13-12, `src/ui/gcall_bridge.js`, gcpuente9 P1–P10):** puntos 1–5 y «Sin ruta con X». La reserva es **pre-elegida, no
  pre-pedida**: al caer el puente, el receptor le pide a la reserva en su estado 'c' (un viaje más); medido ~600–700 ms con 5.
  Falta medir el peor caso con 9 (gcpuente9).
- **Etapa 2 (pendiente):** marca por emisor (punto 7) con llave de par por ECDH entre identidades; claves de no-contactos aceptadas
  si su Nexbeat ID sale de la clave (`nexoIdMatchesPk`), o presentadas por el creador; sin llave → voz «sin verificar» en la fila
  (APROBACIONES 13-12 06:17). Video por Wi-Fi vía puente (punto 6). Tope 9 por Wi-Fi; por BLE, dinámico según la prueba real.
- **CAMBIOS del coordinador (13-12 06:52 y 07:10; gcpuente9 C1–C9; pendiente de APROBADO):** causa raíz común: el receptor confiaba
  en lo que dice el TRAMO (puente) y no en lo autenticado por el ORIGEN, y «quién no me oye» salía de mis oídos.
  (1) con llave del origen, sin marca = descartada y la fila dice «Sin marca del origen» (versión sin marcas solo si el propio origen
  lo dijo en su 'c' directo); (2) identidad: contacto → ID que sale de la llave → quien invita solo si no se puede comprobar, como
  «sin verificar», sin pisar a una verificada (dos distintas sin verificar → ninguna); (3) época al azar + nº del origen dentro de la
  marca (KID+CTR de SFrame); a los tramos mv 2 la voz va siempre como 'w', así directo y puente usan el mismo nº (dedup y búfer) y
  lo de una época anterior se descarta; (4) latido y marcas para quien NO me oye según SU 'h' (enlace simétrico de OLSR); (5) q =
  min(batería, enlace); tope en ENVÍOS: Wi-Fi 16, Bluetooth 2 al arrancar, ajustado por pérdidas que informan los receptores ('ls',
  > 5 % baja, < 1 % 5 s con demanda sube; como GCC). Formato v2 (mv 2) incompatible con la 3341 (mv 1): se la trata como versión vieja.
  Reparto del tope parejo por origen (cada voz llega al menos a alguien antes de dar un 2.º receptor a otra); el rechazado por tope
  sigue en la lista de espera del puente ('pw') y su fila dice «Sin ruta con X»: así no hay vaivén pedir → rechazo → dejar de pedir.
  Una trama ya oída por otro camino cuenta igual como «flujo vivo» del puente (si no, el más lento parecía caído y se rotaba).
- **CAMBIOS 08:42 (gcpuente9 C10–C11):** con la llave del origen solo se elige un puente mv 2 (si solo hay viejos, la fila nombra al
  PUENTE que debe actualizar: «Sin ruta segura: que actualice Nexbeat <puente>»); anti-repetición con ventana deslizante por el nº más
  alto (SRTP, RFC 3711 §3.3.2; `GM_WIN` = 128 tramas). **Vídeo por puente: FUERA DE ALCANCE de estas etapas** (diseño 6: solo Wi-Fi,
  L1T3/simulcast); va como etapa aparte con su diseño → revisora → coordinador. Hoy el vídeo de grupo sigue solo por enlace directo Wi-Fi.
