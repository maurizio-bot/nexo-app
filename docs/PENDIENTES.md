# Nexbeat — Pendientes
> **VIGENTE 15-12:** lista única de pendientes FUNCIONALIDAD (31) y SEGURIDAD (26), sin duplicados ni lo hecho, verificados contra código, en el privado `auditorias/PENDIENTES_15-12.md` (f5e2a47).
> **24-12:** la cuenta de lo que falta está en `docs/CUENTA_PENDIENTES.md`.

> **Estado del documento (04-12):** HISTÓRICO (puntero; lo vivo en `docs/AREAS.md`; el código lo nombra: no se mueve) · tipo: historia · índice: `docs/INDICE.md`

> **Lo vivo está en `docs/AREAS.md`** (por área, con su peso; seguridad y negocio en el privado) y lo inmediato en
> `TRASPASO.md` (NEXOCHAT). Lo nuevo se anota en AREAS. La lista vieja (23-10 → 29-11, con el detalle de cada pedido, diagnóstico y decisión):
> `docs/historial/PENDIENTES_hasta_2026-12-01.md` (buscar con grep, no leerla entera).
> Meta (dueño 15-11): Google Play para EDC México (feb 2027); detalle en el privado (`negocio/PLAN.md`, `negocio/PENDIENTES_NEGOCIO.md`).

> Las reglas de abajo son de octubre (base del enrutado). Las vigentes y más finas: `docs/CONTRATO_CAMINOS_28-11.md` y
> `docs/DECISIONES_30-11.md`; donde choquen, mandan esas.

## Reglas para elegir el camino de envío (decididas por el dueño, 23-10-2026; revisadas el 24-10-2026, build 2761)
1. **Wi-Fi en el mismo router/módem: prioridad sobre todo** (seguro, rápido, no gasta datos) y **se mantiene, sin
   brincar**: no se deja por un pico ni por un corte breve (primero se intenta recuperar; **desde la 3023, dueño 12-11: «15 s
   son muchos… 5 s máximo»: el margen es el promedio medido de reconexión con ese contacto + 2 s, entre 2 y 5 s; sin Wi-Fi
   propio, 0 s; los textos nuevos ya van por el otro camino durante el margen desde la 3022**); solo si está muy mal
   un rato (~12 s seguidos). Se vuelve a él cuando lleva ~30 s bien. Una foto a medias no cambia de camino por un pico.
2. **Wi-Fi muy malo o caído → internet** (los dos en Wi-Fi). **Sin internet → Bluetooth** (y Jump si no hay alcance).
3. **Wi-Fi Direct**: para fotos, vídeos y archivos grandes cuando no hay Wi-Fi común ni internet, antes que Bluetooth.
4. **Con datos móviles / contacto lejano**: los textos y, desde la 2780 (nueva decisión del dueño: «las fotos/archivos
   siempre se pueden mandar»), **también las fotos y archivos medianos (~6 MB)** van por internet. Antes los archivos
   esperaban al Wi-Fi; ya no. **Desde la 2786** (informe del dueño: «que permita el envío de archivos grandes cuando hay
   internet; otra vez no mandó nada ni avisó si es por dimensiones») el tope por internet es **según el camino**: por los
   **relés** van los medianos (~6 MB; cientos de eventos pequeños saturan los relés públicos), pero por **Tor DIRECTO**
   (una conexión .onion entre los dos teléfonos, sin relés) van también los **grandes (~22 MB)**, como por Wi-Fi Direct.
   Los que no caben por internet (o >22 MB) esperan al Wi-Fi común, Wi-Fi Direct o Bluetooth cerca (hasta 1 GB). Clave:
   **nunca se queda sin mandar y sin avisar** — si un archivo no cabe por el camino de ahora, sale un aviso claro que dice
   el tope y la salida (activar Tor en Perfil, o el contacto en el mismo Wi-Fi / Wi-Fi Direct / cerca). Si algo no sale en
   30 s o falla, en la burbuja sale «Reintentar» y, al volver el internet/Wi-Fi, se reenvía solo.
5. **Ningún camino**: pendiente, intentando Bluetooth cada poco; sale por internet o Wi-Fi, lo que llegue primero.
