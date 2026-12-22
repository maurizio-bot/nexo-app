# #41 · Fénix: el aviso de recuperación no llega a los guardianes (diseño, A32 20-12)

**Hecho (dueño 17-12):** tablet reinstalada → «Recuperar cuenta» → Vivo y S24 (guardianes, cerca, BT) no ven NINGÚN aviso.
No hay diagnóstico de esa prueba en el privado: la causa se mide con los registros que añade el lote (abajo) y las rojas.

**Causas raíz (código, 3 eslabones, cualquiera basta para «nada»):**
1. **Aviso solo dentro de la app** (fenix_aviso_ui.js:232 `_onRequest` → tarjeta en el DOM). Sin `notifyMessage` (sí lo usan
   llamadas y mensajes: notify.js:154, calls_ui.js:813). Guardián con la app en segundo plano/pantalla apagada = no ve nada.
2. **Una sola petición por guardián y sin reintento** (fenix_rec.js:393 `r.asked[nx]` se marca al mandar y nunca se limpia):
   si el `fq` se pierde (enlace BT que se cae, app del guardián dormida y el nativo no lo entrega), no se vuelve a pedir.
3. **Descartes mudos** en ambos lados: tablet sin pk/deviceId (rec.js:393-395) y guardián (rec.js:97-107: sin cuentas, formato,
   repetida) hacen `return` sin registro → no se puede saber cuál pasó.

**Cambio (S, sin tocar net_* por P1):**
- Guardián: cada petición NUEVA aceptada (tras anti-spam, mismo punto que `_fqEvent`) → además `notifyMessage` del sistema
  («Alguien pide recuperar la cuenta de X: abre NEXO y compara el código»), id `fenix_<rid>`, sin datos secretos (ni pk ni código).
  Tocar la notificación abre la tarjeta (ya existente; el código/SAS sigue siendo la única confirmación).
- Tablet: `asked[nx]` pasa a hora del envío; se reenvía el mismo `fq` (mismo rid y pk) cada 30 s mientras no haya `fqr`/trozo
  de ese nx, máx. 6 veces; el guardián ya lo trata como repetida (mismo rid+pk → sin aviso doble, rec.js:107).
- Registros `[FENIX]` en cada descarte de ambos lados (motivo, sin pk), para el próximo diagnóstico real.

**Internet sin contactos (Nexbeat):** hoy imposible por diseño: la tablet no sabe quiénes son sus guardianes hasta que uno en
persona le da la lista (r.gs). Publicar «busco a mis guardianes» en el relé sin saber el Nexbeat ID filtraría quién se recupera.
Propuesta aparte tras F1 (net_*): el usuario escribe su Nexbeat ID viejo (opcional) → `fq` por buzón a quien guarde esa cuenta
(`o`). Pide decisión (diseño visible + seguridad): va al coordinador, no entra en este lote.

**Amenazas:** (a) spam de notificaciones por desconocidos → la notificación solo sale tras el anti-spam existente (5/h) y para
quien de verdad guarda cuentas; (b) fuga en la notificación → no lleva pk, código ni Nexbeat ID de la tablet; (c) reenvío del `fq`
no abre nada nuevo: mismo rid+pk = repetida.

**Rojas (tests/sim/fenix41.js):** R1 guardián con petición válida → `notifyMessage` llamado 1 vez (repetida → 0 más);
R2 `fq` perdido → la tablet lo reenvía a los 30 s y para tras `fqr`; R3 descartes registran motivo; R4 la notificación no
contiene pk ni rid. Casos límite: app del guardián dormida (R1, la notificación es nativa), BT que se cae (R2), cola (tope 6).
