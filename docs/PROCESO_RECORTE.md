# Recorte de proceso (13-12, para que decida el coordinador; nada aplicado)

Hecho: última APK 3341 a las 07:48; a las 13:10 van ~5,4 h sin APK. Tiempos aproximados, sacados de `git log` de NEXOCHAT y de APROBACIONES.
Criterio: se queda lo que protege seguridad y calidad (prueba roja, CI verde, CONFIRMADO en seguridad); se va o cambia lo que solo frena.

| # | Regla o gancho | Costo hoy | Qué protege de verdad | Propuesta |
|---|---|---|---|---|
| 1 | APROBADO del coordinador antes de cada paquete (7623401/df8a046, 07:10–10:39) | ~3 h: 7 paquetes esperando un APROBADO que nadie veía | Nada que no cubra la revisora + CI | **Ya quitada** (cabade9). Dejarla fuera. |
| 2 | B17: no `revisar` con una `rev/*` verde viva; descartar = borrar rama | ~1,5 h y sigue (rev/3d92abe; borrar rama lo niegan el proxy 403 y el modo auto, también al coordinador) | Que una revisión verde no se pierda al publicar otra | **Cambiar**: B17b (177f899): `DESCARTADA rev/<sha7>` en APROBACIONES basta; tope de 6 h → 2 h. |
| 3 | B7 candado de sesión única | B parado sin poder hacer commit desde 10:57 (parches sueltos c24e12a); dos ejecutores en serie | Que dos sesiones no pisen los mismos archivos | **Cambiar**: candado por paquete (358c2dc), ya aprobado. |
| 4 | B5: tocar ganchos (subir.js, candado.js, gancho_bash.js) solo en modo Default | Bloquea aplicar 2 y 3; nadie puede sin el dueño | Que un agente no apague sus propios controles | **Dejar**, pero aplicar YA en una sola sesión Default el lote pendiente: B17b + candado por paquete + gancho Stop (silencio_stop_13-12). |
| 5 | K6: sin commits de herramientas tras 3 h sin APK | Frena justo los arreglos de herramientas que causan el atasco | Que no se pule herramienta mientras no sale APK | **Cambiar**: se permite el commit de herramienta que quita la causa del atasco (mensaje cita la falla, con prueba). |
| 6 | prepush.js v1 completo y sellado (único camino con B17 trabado) | ~2 h por subida | CI verde antes de NEXOCHAT | **Dejar** como respaldo; el arreglo es 2 (volver a `revisar`, CI en 12 partes) y B16 (mapa de cobertura) para que elija por función. Ya corre 3 en paralelo (`CI_PARALLEL`, 4 CPU): por partes no sella. |
| 7 | CONFIRMADO de esta sesión en seguridad/puente/caminos | 15–45 min por paquete; el puente pasó 3 vueltas (4a844b1, 3d92abe, S1) por fallas reales (E-1, E-10, P-2) | Seguridad: halló forja de voz y repetición que la revisora aprobó | **Dejar**, con tope: si no hay veredicto en 30 min desde el pedido, la revisora avisa al coordinador. |
| 8 | Mensajes entre sesiones: esta sesión no puede escribir a la revisora (pide tarjeta del dueño) | Cada aviso pasa por el coordinador | Nada de seguridad | **Cambiar**: todo veredicto va a APROBACIONES (ya) y la revisora lo lee al pedir; sin mensajes de ida. |
| 9 | Esperar al dueño para borrar ramas o modo Default | Las 2 h más caras del día | Lo mismo que 4 | **Cambiar**: con 2–4 aplicados, no se necesita al dueño para seguir. |

Queda igual: prueba roja antes del arreglo, CI verde, lista de casos de la revisora, CONFIRMADO en lo sensible, ≤ 40 líneas de TRASPASO.
