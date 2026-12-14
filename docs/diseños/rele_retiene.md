# Relé que RETIENE (dice OK y no entrega) — diseño A, 14-12 (pregunta del dueño)

**Caso real** (diag. nx1n36c283, builds 3358 y 3363): lo de RELÉ son los pendientes de 30–49 h a …fa78, …707a, …b0fe, …c95d y
«guardado solo en el par de relés de su etiqueta, sin ✓✓ hace 132 min». **…a362 (4019 min) NO es de relé** (revisora 14-12, registro 3363
04:15 UTC): está en línea por NET y sus pendientes fallan con «Sin clave pública de …a362» (igual …5928, …5117, …f0d0): falta de clave con
el contacto en línea y nadie la vuelve a pedir. Va aparte, ANTES del código del relé: roja «contacto en línea sin clave → se pide y el
pendiente sale».

**Causa raíz (código):** (1) `net_publish._sinOk` solo castiga al relé que NO da OK; el que da OK y no entrega queda con puntos de bueno y sigue
siendo copia. (2) `net_cal.calCheck` pregunta por id a 10 min/1 h/6 h: si el relé LO TIENE responde «esta» y no se hace nada (tenerlo ≠ entregarlo:
el contacto no lo recibe por ese relé), y tras la 3.ª comprobación (`x.chk >= 3`) no se vuelve a mirar nunca. (3) `calReparto` sale UNA vez
(`x.amp`) y solo si quedó en el par de la etiqueta. Resultado: con el contacto en línea, un mensaje puede quedar días en un relé que lo guarda
pero no se lo da. Nadie mide «OK sin entrega».

**Qué hacen otros:** NIP-01 (OK = aceptado/guardado, no entregado); NIP-65/NIP-17 (outbox/inbox: publicar donde el destinatario LEE); Gossip
(lleva trabajos sin terminar y los reintenta tras un tiempo; prueba por relé si sirve de inbox/outbox de un usuario); Coracle/Welshman y
Amethyst (puntúan relés en el cliente; Amethyst filtra muertos con NIP-66); estudio nostrability/outbox: el relé previsto a menudo NO tiene
el evento (retención, caídas, escrituras que fallan en silencio). Signal/Matrix: la verdad de la entrega es el acuse del destinatario (✓✓),
no el del servidor. Fuentes: github.com/nostr-protocol/nips (01, 17, 65, 66), github.com/nostrability/outbox, github.com/mikedilger/gossip,
arxiv.org/abs/2402.05709.

**Solución (sin cerrar caminos; el ✓✓ manda):**
1. **Comprobación rápida con el contacto en línea:** lo GUARDADO sin ✓✓ a los 45 s, si el contacto se oye AHORA (`lastRx`/`presT` < 2 min y
   posterior al guardado), se pide por id a los relés donde se guardó (mismo `fetchEvents`, uno a la vez, como `calCheck`).
2. **Veredicto por relé:** lo tiene + él lee ese relé (`peerReads`) + en línea y sin ✓✓ → «retiene» (OK sin entrega); NO lo tiene tras dar OK →
   «perdió» (más grave). Ambos bajan puntos (`_relayScore` con castigo propio en 24 h, visible en «Puntos de los relés» del diagnóstico).
3. **Reenvío por otro lado:** sale otra vez (causa `RETIENE`) a los relés que él lee SIN los que retienen, y por los demás caminos que haya
   (BT/Wi-Fi/Tor no cambian). Si todos sus relés retienen, sale a todos los suyos (que llegue manda).
4. **Pausa del que retiene:** 2 «retiene» en 30 min → pausa de 10 min como copia para publicar (`coolUntil`, `limitKind='retiene'`); nunca al
   último relé abierto (mismo cuidado que `_sinOk`). Sigue sirviendo para leer.
5. **Sin final mudo:** con el contacto en línea, lo GUARDADO sin ✓✓ se vuelve a comprobar cada 30 min aunque `chk ≥ 3` (tope 1 por latido);
   con el contacto callado, igual que hoy (espera 7 días, `_calAusente`).
6. **Medida:** cuenta por relé «retiene/perdió» y causa `RETIENE` en el diagnóstico y en `tiempos_conexion.cjs`, para ver si baja.

**Rojas primero (tests/sim nuevo `releretiene.js`):** (a) relé que da OK y guarda pero no entrega + contacto en línea → antes de 2 min sale por
otro relé (hoy: nunca). (b) dos «retiene» → pausa; último relé abierto → sin pausa. (c) `chk ≥ 3` con contacto en línea → se sigue mirando.
(d) contacto callado → no se sube de más. **Archivos:** `src/net/net_cal.js`, `src/net/net_publish.js` (+ el sim). Es de caminos → validador.

## v2 (14-12, corrección del dueño 04:45 UTC; manda sobre «Solución» de arriba) — A `session_011rdCWWf7KZEUBYP229e5AY`

**Qué cambia (dueño):** el reenvío no va «a otro relé cualquiera» ni a la reserva: va SOLO a **L ∩ S**, donde **L** = los relés que el
contacto lee AHORA y **S** = mis relés sanos. Si L no se sabe, se le PREGUNTA por cualquier camino. Vale también para `_sinOk`. La
reserva a ciegas (copias a relés que él no lee) ya no vale. «OK sin entrega» se detecta en 30–60 s, no en 10 min.

**Causa raíz añadida (código):** `peerReads` acepta un anuncio de hasta 24 h (`LECTURAS_VIGENCIA_MS`): se publica «donde lee» según una
lista que pudo cambiar hace horas; sin anuncio, `destinos()` publica en TODOS los míos (`sin_anuncio`) y la copia que no da OK
(`_sinOk`/`siguiente()`) sale a otro de la lista vieja o de los míos. Nadie pregunta la lista cuando falta o es vieja; por Bluetooth y
puente la lista no viaja (`lr`/`lv` solo van en el saludo por relé, net_link.js:830).

**Definiciones.** **L(nx)** = su anuncio `lr` (con `lv`) recibido hace < 10 min, o más viejo pero con un **acuse posterior**: un ✓✓ suyo
a un sobre que solo quedó en relés de esa lista (anotado por relé: `r.acuseDe[nx] = t`). Los de L con acuse van primero. **S** = abiertos,
sin pausa, con sitio este minuto, sin veredicto «retiene/perdió» PARA ESE CONTACTO (cond. 6) y no de solo escucha salvo que él lo lea.

**Pasos.**
1. **Detectar (30–60 s):** lo GUARDADO (OK) sin ✓✓ a los 45 s, con el contacto EN LÍNEA POR INTERNET (cond. 1: presencia o paquete con
   su firma/cifrado de pareja, < 2 min y posterior al guardado; si solo se le oye por BT/Wi-Fi no hay veredicto y sigue ese camino).
   Una comprobación por latido para todos los pendientes (cond. 3).
2. **¿L vigente?** Si L falta o es anterior al guardado → **preguntar** (paso 4) y decidir al llegar la respuesta (tope 60 s). Nada sale a
   relés fuera de L mientras tanto; BT/Wi-Fi/puente/Tor siguen como hoy (no se cierra ningún camino).
3. **Veredicto y reenvío:** relé del guardado ∉ L, o ∉ el par que él anunció para esa etiqueta (`ts`/reparto) → `DESAJUSTE` (cond. 5):
   sin castigo, sale a TODO L ∩ S sin reparto. Relé ∈ L y en su par → se pide por id (`fetchEvents`, uno a la vez): lo tiene →
   `RETIENE`; no lo tiene → `PERDIO` (cond. 4, aparte). Sale otra vez con el MISMO id de evento (cond. 2) a L ∩ S sin el culpable,
   primero los de acuse. L ∩ S vacío → preguntar (paso 4); si L ⊆ culpables, a todo L (que llegue manda), nunca a otros relés.
4. **Preguntar su lista** (`ql:1` en el saludo-pregunta `q`, ≤ 1 cada 60 s por contacto) por TODOS los caminos que tenga con él: relés
   comunes (los de mi lista que estaban en su última L y por los que me llegó algo suyo en 10 min), Bluetooth (enlace directo o ruta por
   puente/Jump: control cifrado `lr` con su lista y `lv`) y Tor si `torOk`. Él contesta con su saludo `rp` (lleva `lr`/`lv`) por el mismo
   camino. Llega su lista → `_notePeerReads` → se recalcula L ∩ S y sale.
5. **`_sinOk` y la copia siguiente:** la copia que no da OK en `COPIAS.OK_MS` se repone SOLO desde L ∩ S (hoy: reserva de su lista vieja
   o, sin anuncio, cualquiera de los míos). Sin L → preguntar (paso 4); sin L ∩ S → el sobre queda en los relés que sí dieron OK y se
   pregunta. El castigo de `_sinOk` no cambia.
6. **Castigo (cond. 6 y 4):** `RETIENE`/`PERDIO` pausa ese relé solo para publicar A ESE contacto (2 en 30 min → 10 min; nunca su último
   relé de L); baja la puntuación global solo con veredictos de ≥ 2 contactos distintos en 24 h; se olvida a las 24 h.
7. **Sin final mudo:** con él en línea, lo guardado sin ✓✓ se vuelve a mirar cada 30 min aunque `chk ≥ 3`; callado, como hoy (`_calAusente`).
8. **Medida:** por relé y contacto `RETIENE`/`PERDIO`/`DESAJUSTE`/`PREGUNTA` (y si contestó y en cuánto) en el diagnóstico y en
   `tiempos_conexion.cjs`.

**Competencia (añadido):** NIP-65 manda publicar en los relés de lectura VIGENTES del destinatario y releerlos (kind 10002 reemplazable,
gana el más nuevo); Gossip/Amethyst refrescan la lista del destinatario antes de reintentar y no reparten a relés ajenos. Signal/Matrix:
la verdad es el acuse del destinatario. Lo nuevo nuestro: la lista también se pide por Bluetooth/puente (no hay servidor común).

**Rojas primero (`tests/sim/releretiene.js`):** (a) relé con OK que guarda y no entrega + él en línea por internet → < 60 s sale a otro de
L ∩ S con el mismo id y él lo ve UNA vez (hoy: nunca). (b) L de hace 3 h que ya cambió → se pregunta (`ql`) y sale a la lista NUEVA; ningún
sobre a un relé que no lee. (c) sin anuncio, sin relé común y con enlace BT → la pregunta y la respuesta van por BT y el reenvío sale a
L ∩ S. (d) `_sinOk`: copia sin OK → la siguiente sale de L ∩ S; L ∩ S vacío → pregunta, cero copias a ciegas. (e) pares distintos →
`DESAJUSTE`, llega en < 2 min, nadie pierde puntos. (f) contacto en línea que nunca da ✓✓ → los relés siguen igual para los demás.
(g) 50 pendientes → 1 comprobación por latido. (h) castigo olvidado a las 24 h (reloj). (i) solo oído por BT → sin veredicto.
(j) callado → no se sube de más. **Archivos:** `src/net/net_cal.js`, `src/net/net_publish.js`, `src/net/net_link.js` (`ql` y respuesta) +
control `lr` por BT en `src/ui/ble_keys.js`. Es de caminos → revisora → validador; sin código hasta CONFIRMADO.
