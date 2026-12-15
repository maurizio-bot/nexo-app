# D1 — Clave pública por NET/buzón + espera con e1 (A9, 15-12; diag del dueño 3479 y 3483: «Sin clave pública» con NET bueno, 1852 min)

**Causa raíz (medida en el código):** un contacto con `nt` y sin `publicKey` (llega por tarjeta compartida o miembro de grupo; `_noteNetPeer` pone `nt` aparte de la clave) queda en un círculo:
- `_netContacts` lo descarta (`net_link.js:173-178`): la etiqueta y el buzón de pareja salen del DH de identidad y exigen la clave.
- `_ensurePeerKey` (`ble_ack_keys.js:34-84`) pide el kx solo por Jump, BLE o `_sendKx` nativo. Por `net:` no llega a nadie, porque sellar exige la clave.
- Con e1 no se arma la espera P6c (`ble_ack_keys.js:82`, `!e.e1`): rechaza NO_KEY y avisa cada ~5 s.
- No hay ningún pedido de clave ligado a «NET listo».

**Competencia:**
- Session: el ID es la clave pública, así que se verifica sin servidor de confianza.
- Signal: servidor de prekeys, la clave se pide por la red cuando no hay sesión.
- Briar: sin esto, solo cara a cara.

En NEXO el NEXO ID ya sale de la clave (`nexoIdMatchesPk`), así que la clave se autentica sola, sin TOFU.

**Diseño (solo tipos abiertos ya previstos; modelo: Fénix `fq/fa/fn`, `net_link.js:850-870`):**
1. **Emisor.** Si `_ensurePeerKey` no tiene clave y el contacto tiene `nt` o NET está listo, publica `kq` (pido tu clave) + `kx` (mi pk) en el buzón de solicitudes del destinatario:
   - dirección `_reqTagPub(to, hoy)`, cifrado `_reqAesKey(to)`, TTL_MSG;
   - firmado con `_kxSign` (ts + nonce);
   - una vez por contacto cada 10 min, y de nuevo en el evento «NET listo».
2. **Receptor.** En `_onReq`, `t:'kq'|'kx'` NO es una solicitud. Se acepta solo si:
   - el remitente ya es contacto;
   - `nexoIdMatchesPk(from, pk)` se cumple;
   - la firma y el ts valen;
   - el contacto no tiene clave.
   
   Si todo se cumple, la clave entra por `_kxGot`/`_noteSenderKey` (los pendientes salen). Nunca crea una solicitud ni cambia una clave ya puesta: eso sigue por el camino de cambio de clave. A un `kq` contesta con su `kx` por el mismo buzón, como mucho 1 cada 10 min por remitente.
3. **Espera.** `_kxWaitBump` también con e1 (se quita `!e.e1`): ≤ 1 aviso/min, calendario 5 s → 5 min con azar.
4. **Límite dicho tal cual:** el buzón de solicitudes se lee con la app abierta; en segundo plano queda en el relé hasta abrirla.

**Rojas (tests/sim, junto a p6csinclave.js):**
- solo-NET sin clave ⇒ `kq` + `kx` publicados en el reqTag del destinatario;
- contacto sin clave + `kx` válido ⇒ clave puesta y pendientes enviados;
- pk que no da el NEXO ID, firma mala o no-contacto ⇒ se ignora y no crea solicitud;
- `kx` frente a una clave ya puesta ⇒ se ignora;
- con e1 ⇒ ≤ 1 aviso/min.
