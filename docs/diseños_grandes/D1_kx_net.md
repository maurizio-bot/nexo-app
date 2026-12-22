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

En Nexbeat el Nexbeat ID ya sale de la clave (`nexoIdMatchesPk`), así que la clave se autentica sola, sin TOFU.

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
- pk que no da el Nexbeat ID, firma mala o no-contacto ⇒ se ignora y no crea solicitud;
- `kx` frente a una clave ya puesta ⇒ se ignora;
- con e1 ⇒ ≤ 1 aviso/min.

## r2: CAMBIOS (4) de la revisora (12:36) y decisión del dueño (12:32: opción b)

1. **Sin verificar (dueño, opción b).** `nexoIdMatchesPk` ata solo unos 41 bits (`ble_helpers.js:145-156`), así que no autentica.
   - La clave que llega por NET entra marcada `kv:'net'`, «sin verificar» (como `net_req.js:62-67`).
   - La UI muestra un aviso visible en el chat hasta que se compara el número de seguridad. Entonces queda verificado.
   - Los pendientes se envían en ese momento, sin esperar.
   - Una clave que llega por BLE o Jump, en persona, quita la marca.
   - Las cuentas viejas siguen la adenda: no hay kx por buzón.
2. **Metadatos.** Esto se dice tal cual en la UI de ayuda y en `docs/INVESTIGACION.md`:
   - `_reqAesKey(to)` sale del ID. Quien sepa el ID abre `kq`/`kx`, pero su contenido es la clave pública, que es pública.
   - La etiqueta diaria `_reqTagPub(to, día)` deja ver que «alguien busca la clave de X» ese día.
   - No viaja ningún texto ni ningún dato del remitente aparte de su ID y su pk.
3. **Replay.**
   - La firma cubre `kx|from|to|pk|ts|nonce`, ligada al destinatario.
   - Se acepta solo si `|ts − ahora| ≤ 10 min`.
   - Una caché de nonces vistos (24 h, tope 512, en `_onReq`) niega el repetido.
4. **DoS.**
   - Formato y tamaño se comprueban primero; la firma después; el trabajo caro (vault, `_kxGot`) al final.
   - 1 `kx` aceptado por contacto cada 10 min.
   - Tope global de 30 `kq` respondidos por hora.
   - A un no-contacto no se le contesta nada y no se crea solicitud.

**Menores:**
- a) Nexbeat: Jump, BLE y `_sendKx` siguen igual; el buzón se añade, no reemplaza.
- b) `!e.e1` se quita solo cuando el camino es NET.

**Rojas añadidas:**
- pk con el mismo ID y firma de otra clave ⇒ se niega;
- replay con ts viejo o nonce repetido ⇒ se niega;
- `kq` de un no-contacto ⇒ sin respuesta;
- `kx` por NET ⇒ queda `kv:'net'`, no «verificado».
