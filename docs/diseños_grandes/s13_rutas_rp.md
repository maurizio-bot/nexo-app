# P8·S13 — rutas rt/rp de la malla sin comprobar (P-4) · diseño corto (A14, 15-12)
**Causa raíz** (ble_relay.js, medido por lectura): `_handleRp` (:948-957) guarda la ruta en `routes` y `_rtOffer` ANTES de mirar si hay un `rq` pendiente
(:959); usa `p.dst` del paquete, no el `dst` buscado por la discovery; el `id` del rq viaja en claro por todo el path. Un vecino enlazado puede inyectar
`rp` con id inventado, dst cualquiera y hops 0: la ruta de menos saltos gana (secuestro de caminos). `rt` miente igual (`r:{X:1}`), solo lo frena `_rtPenal`.
**Competencia:** AODV/DSR (RREP solo con RREQ pendiente y número de secuencia; SAODV/ARAN firman), Babel (RFC 8966: solo se acepta una actualización de un vecino
autenticado y con seqno), Briar/Bridgefy (sin rutas: inundación). **Ninguna firma cada rt por BLE (MTU 23, batería): lo estándar es el estado pendiente + ligar a la pregunta.**
**Cambio (sin cerrar ningún camino):** (1) `rp` solo se acepta si hay discovery pendiente con ese `id` y `p.dst === disc.dst`, y `from` es el vecino al que se
mandó/reenvió ese rq (se apunta en `disc.asked`); si no, se descarta SIN guardar nada (hoy guarda y luego reenvía). Un rp legítimo siempre responde a un rq que pasó por
este teléfono (builds viejas incluidas: no cambia su formato); si el rq caducó, el rp tardío se pierde y se vuelve a descubrir (cae a discover, como hoy).
(2) cada rp consume su discovery (una vez por vecino consultado) y tope de rp/min por vecino. (3) `rt`: el anuncio de `r:{nx:hops}` no puede nombrar mi propio Nexbeat ID ni
traer hops < 1, y el vecino que lo manda queda como `via` solo si es vecino listo (ya); se mantiene el castigo `_rtPenal`. **Firma de rt/rp: NO** (decisión de
diseño a confirmar por la revisora: costo BLE alto, autenticidad ya viene de la prueba de vida firmada del enlace 3248 y la ruta falsa se castiga al fallar).
**Casos límite:** app cerrada (ruta solo en JS; el nativo no enruta); cola acumulada (rp tardío tras caducar el rq → se redescubre, el mensaje queda en la cola);
relé saturado (tope por vecino; rp descartado no bloquea el reenvío legítimo); BT apagado (sin vecinos no hay rp); dos caminos a la vez (el mejor rp válido gana,
los demás se descartan: no se cierra ninguno). **Pruebas rojas** (zona): rp sin rq pendiente no guarda ruta; rp con dst distinto al buscado no guarda; rp de vecino no
consultado no guarda; rp legítimo sigue (rutachat/rutaerr verdes); rp repetido no cambia la ruta; rt con mi propio id se ignora.

**P-4 rt sin firma = residual aceptado (revisora, 16-12):** el rt (ruta anunciada) no se firma porque firmar cada anuncio de la malla cuesta BLE alto y rompería la compatibilidad con relés viejos (Nexbeat = todos los caminos); la autenticidad ya viene de la prueba de vida firmada del enlace, un rt falso solo desvía un intento y se castiga al fallar (se redescubre y el mensaje sigue en cola), y el tope de S13 (setTope) limita lo que un vecino puede inyectar.
