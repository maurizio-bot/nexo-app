# F24 v2 — Agregar de cerca: la llave viaja CON la aceptación; fuera el sondeo del kx (B23, 16-12)
Causa raíz (ble_near_req.js _onNearReq 'acc'): la aceptación `nq/acc` ya trae `pk` + firma `qs` (S9 `_nqProof`: firma para MÍ, reciente, nonce nuevo,
Nexbeat ID = hash de pk), pero si el kx «dicho de cerca» no había llegado, se espera a ese kx aparte (sondeo 300 ms × 40 = tope ~12 s, re-pidiéndolo
cada 1,5 s): un viaje extra que en MTU 23 tarda segundos, y la prueba ya hace innecesaria esa comparación.
Competencia: Signal/WhatsApp/Briar/Noise XX: la llave estática viaja EN el mensaje del apretón de manos y se autentica con su firma/DH; no hay un 2.º viaje.
Cambio: acc con prueba válida (proof) y sin kx previo → se agrega con la `pk` de la aceptación en cuanto llega (una ida). Sin sondeo ni setInterval.
Seguridad (misma regla S9 intacta): si ya hay llave dicha de cerca (`out.pk` mía o `kxp.pk`), DEBE ser la misma (si no, descartada/bandeja como hoy);
`cf` (dos teléfonos dicen ser él) → `_nearClash`; el enlace debe ser el suyo (`mapped`≠nx → descartada); sin proof (peer viejo) → bandeja a mano
(no se agrega solo; antes también, tras esperar 12 s en balde) con `keepOut` y `_nearKxArrived` la cierra si llega su kx con la misma llave.
La llave no puede ser de otro: su Nexbeat ID sale de ella y la firma prueba la privada; un impostor cerca no puede aceptar «por» nx.
Casos límite (FOCO 10): kx antes de la aceptación (igual que hoy); acc sin kx → agregado ya, el kx lo manda `_nearAddContact` después (cifrado listo);
acc repetida/reenviada (nonce gastado → proof falso → bandeja, no duplica); llave distinta a la de mi kx → no se agrega; sin red/BT apagado: no aplica (llega por el enlace);
dos caminos a la vez (BT + LAN): el 2.º `_isBLEContact` ya lo ve agregado.
Roja: tests/sim/kxevento_unit.js — acc con proof, kx nunca llega: agregado < 50 ms, 0 `_sendKx` de espera y 0 setInterval; sin proof → bandeja al instante (no a los 12 s);
otra llave que mi `out.pk` / `kxp.pk` → no se agrega; mapped distinto → descartada. Contraprueba: con el sondeo viejo falla (a los 12 s, o nunca).

## Condiciones de la revisora (08:00) aplicadas
- c1: la aceptación repite el nonce de la solicitud que contesta (`rn`, dentro del texto firmado `_nqSigText`; solo si existe, así los paquetes viejos firman igual que antes). Se agrega solo con la pk de la aceptación si `rn` ∈ nonces que YO mandé (`_nearNn`, últimos 10) y proof (hash(pk)==ID, firma, nonce nuevo).
- c2: `_nearAddContact` ya deja el contacto agregado y manda el kx después; el primer mensaje espera en cola hasta el kx (comportamiento existente de E2E sin sesión; lo cubre resumeciego.js en zona).
- c3: sin proof o sin `rn` mío (peer viejo) → camino de hoy: se espera su kx, ahora por el hecho (`_nearKxArrived` reanuda al instante; sin setInterval de 300 ms; re-pide cada 1,5 s; tope 12 s → bandeja). No se cierra ningún camino.
