# S6 (P5) Llamada de grupo: ventana «weak» y rotación de llave (R-6) — diseño corto, A12 15-12
Causa raíz: la llave común (g.cryptoKey, fija desde el 'invite', group_call.js:196/654) autentica al par mientras no hay llave de tramo
(lkOk/lkStrict): `tryCommon` (:527), `_viaOk` deja pasar BT desconocido (:574-578), `_markPeer` (gcall_mark.js:299-301) deja a un c weak mv≠2
escribir oldVer[nx]=true. Nadie rota la llave al salir alguien (_dropLeg :772). Competencia: SFrame/Signal group calls/Jitsi E2EE rotan al
cambiar miembros y autentican por emisor.
Riesgo al arreglar a ciegas (por eso NO va sin diseño aprobado): los primeros 'c' (que traen lk) llegan weak; rechazar weak por vía
desconocida puede impedir que el tramo llegue a lkOk (llamada que no conecta, BT sin MAC mapeada). Orden seguro:
1. Roja: forja c mv1 con g.cryptoKey vía BT ajeno → hoy oldVer[X]=true. Arreglo: oldVer weak es TENTATIVO (g.oldVerWeak, caduca a 10 s, lo borra
   cualquier mv2 o lkOk; no cambia la regla de voz sin marca). Compat con versiones viejas intacta.
2. Roja: llave vieja de quien salió descifra. Arreglo: rekey del creador al salir alguien por señal 1-a-1 firmada con la llave de tramo
   (solo a tramos con lkOk); el que no la recibe sigue con la vieja (la llamada no se corta); la vieja se descarta a los 30 s en quien ya tiene la nueva.
3. Corte por fecha mv<2 = decisión del dueño (fuera).
Casos límite: BT apagado/app muerta (el tramo por internet sigue; rekey se reintenta al volver), dos caminos (rekey idempotente por época),
cola/relé saturado (rekey de ≤ 100 B, prioridad de señal), tramo sin lk (no recibe rekey: queda en común, aviso en log).
Pide CONFIRMADO del validador (seguridad + caminos).
