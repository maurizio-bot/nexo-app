# F22 — Diag 3457: Jump «ACK timeout», paso, WD 25 s, relés «inestable» (B22, 16-12 ~06:55 UTC)
Código leído en lote1+F12 (5587d60). No hay registros crudos de 3457 en el privado, solo conteos (PLAN_3464.md:131-137): las causas salen del código.

## Causas raíz y cambio (sin cerrar ningún camino; solo se decide antes y mejor)
1. **Jump «ACK timeout» ×67.** El salto fiable sale con espera fija 3000 ms y 1 reintento (ble_relay.js:530). Como va raw con ackWaitMs, ble_ack.js:652 se salta la espera aprendida del enlace. El siguiente solo confirma tras guardar en disco (ble_relay.js:367-372). Hermanos que acaban en timeout mudo: el puente con batería baja calla (:344), demasiados saltos se descartan (:350), y el destino solo manda 'rk' a sx (ble_receive.js:153).
   **Cambio:** espera del salto = max(3 s, _btAckWait(enlace)), RTO de RFC 6298 como btcopias. El puente que no reenvía o descarta responde 'rn' con código (bat|hops|dup), y el que envía cambia de ruta al instante (Briar y Bridgefy rechazan en el salto). El destino manda 'rk' por el enlace de llegada a todo paquete con hp>0.
2. **«Conexión de paso sin éxito» ×14.** El fallo se deduce (no listo antes de 2 min, ble_relay_conf.js:34) aunque el nativo nunca llamara: PASO tiene la prioridad más baja (ble_link_view.js:425) y se retira a los 10 s. Eso castiga con 1, 2, 4… min.
   **Cambio:** LinkFsm/LinkDial devuelven el resultado de cada petición (llamó y falló con código / no llamó por tope o prioridad). passTry solo castiga intentos reales.
3. **WD «no respondió (25 s)» 4/10.** Dos esperas distintas (sin acuse 8 s, wifi_direct.js:52/357; sin credenciales 25 s, :587) dan el mismo código. El nativo no vigila createGroup/requestGroupInfo (PluginWifiDirect.kt:197/246), y un receptor en el diálogo de permiso (:763) nunca manda 'wn'.
   **Cambio:** códigos WD_NO_ACK / WD_NO_CREDS. Vigilante nativo de 15 s en WdDecide que termina en ko → 'wn' con código; el que envía sigue al momento por BT/LAN/internet. El receptor manda 'wk' de progreso, y la espera solo se alarga mientras avanza.
4. **Relés «inestable» ×26, «sin relés» ×9.** Todo cierre de menos de 20 s cuenta como flap del relé (net_link_shared.js:80, net_relays.js:206-226), aunque la caída sea de mi red (oculto/doze, _noNet :339, varios relés a la vez). Eso aparta relés sanos 5–30 min.
   **Cambio:** un cierre con la página oculta, con _noNet o en tanda (≥2 relés en 2 s) se anota «mi red»: no suma flap ni aparta. «Sin relés» se separa en «sin red propia» y «relés caídos con red».

## Amenazas (CONF)
- 'rn' y 'rk' de salto viajan en el enlace BT ya autenticado del vecino. Un vecino malo puede mentir 'rn' y desviar, pero no puede descartar en silencio más de lo que ya podía. 'rn' no lleva contenido, y el id es el del paquete ya visto (dedup S13 id+hop).
- 'wn'/'wk' van por la misma señal E2E de la oferta WD (sin cambio de canal).
- Medir «mi red» no abre nada: solo cambia a quién se culpa.

## Pruebas rojas (antes del código, en zona)
jumpcustodia.js (+espera aprendida, +'rn' bat/hops), jumpbat.js, passfar.js (no llamó por tope = sin castigo), wdcodigos.js (8 s ≠ 25 s, vigilante → 'wn' rápido), relayflap.js (cierre en tanda y oculto = sin flap). Orden por gravedad: 1 → 4 → 3 → 2.
