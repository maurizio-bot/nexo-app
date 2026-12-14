# 16 · Lote 2 de auditoría — estado y reparto (B, 14-12-2026)

`16.md` está **LISTO entero** (auditorías del coordinador 13-12 10:58 y 11:25). No hace falta diseño nuevo: cada etapa ya tiene dueño
en la Cola con su nombre de paquete. Este archivo solo ata los nombres para que nadie lo haga dos veces.

| etapa de 16 | paquete | rama / estado (14-12 madrugada) | quién |
|---|---|---|---|
| E1 N10 reapuntar enlace solo con prueba de pareja | **S4** | `claude/s4-reapunte-1797204252` (enlacefalso/enlaceprueba/enlacerele): ba9c29f verde + CONFIRMADO; rev/cfaa01b en CI → tren 8 | B |
| E2 fq con SAS por petición (`Ng` tras fijar `pk`) | **S7a** | `claude/s7a-fq-wip` 4da6c6f (se junta en S7) | A |
| E3 14A contadores por tipo + la app sin token crudo | **S11** (Cola de seguridad) | sin rama | B, tras E1 de 14 |
| E4 14A publicar worker y `ONLY_TICKETS=1` (≥ 7 días en 0 o 18-12) | dueño | Cloudflare a mano; Firebase `exports.wake` se borra (limpieza) | dueño |

Casos hermanos §5 de N10, medidos en la rama de S4 (14-12): `_kickPeer`/`relay.identify` solo sin clave conocida y con firma del kx
comprobada (`ble_receive.js` ~:221-231); `cq` (`calidad_live.js:188-194`) solo vale si la dirección ya es de quien dice ser
(`_macToNexoId`, que en S4 solo apunta `_linkProof`); `_wrongPeer` (`ble_send.js:142-156`) ya no reapunta: suelta la dirección y pide
prueba (`_linkClaim`). **Cubiertos por S4: no hace falta S4b.** Queda de 16 solo S7a (A), S11 (B) y E4 (dueño).
