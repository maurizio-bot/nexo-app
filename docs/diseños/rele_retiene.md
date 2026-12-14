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
