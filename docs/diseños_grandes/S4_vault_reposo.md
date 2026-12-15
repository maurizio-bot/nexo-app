# P3·S4 — Vault en reposo: rollback NXE2, marcas fail-open, contador, rotación (R-8 de 3464; A8, 15-12)

**Causa raíz (medida en el código, NEXOCHAT 15-12):**
1. NXE2 (`AtRestStore.kt:71-157`) = «NXE2»+kid+iv+GCM con AAD `NXE2|nombre|kid`: no lleva época, así que un NXE2 viejo del mismo nombre, copiado encima del nuevo, abre (rollback).
2. `AtRestKey.book()`: `closed()` y `v2()` hacen `catch (Throwable) { false }`. Si el Keystore lanza, se quitan la prohibición del claro y la anti-bajada NXE1, y los `catch{true}` de AtRestStore nunca corren.
3. `.nxreposo_intentos` es JSON en claro: si falta, cuenta 0 (borrarlo reinicia la cuarentena). Con `.nxreposo_kcv` pasa lo mismo.
4. Hay una sola DEK sin kid en el envoltorio (el kid del archivo es siempre 1) y no hay rotación.

**Competencia y estándares:**
- Apple Data Protection: el contador anti-repetición está en el Secure Enclave («Secure Storage Component»). Un archivo restaurado no abre porque la época vive fuera del disco.
- Android KeyMint tiene `ROLLBACK_RESISTANCE`, pero solo para claves y no está en todos los equipos.
- Jetpack Security / Tink `EncryptedFile` y Signal (SQLCipher con una clave en el Keystore) **no** protegen contra rollback.
- NIST SP 800-57 §5.3: criptoperiodo y rotación con identificador de clave (kid).

**Diseño, tanda 1 (A, rama `claude/s4-vault`):**
- **(1) Época por archivo.** Formato NXE3 = NXE2 + época u64 dentro del AAD (`NXE3|nombre|kid|época`).
  - El manifiesto `.nxreposo_manifiesto` va cifrado como NXE3 con la categoría «otros» y guarda `{nombre: época}`. Cada escritura sube la época de su archivo.
  - Al leer, si la época del archivo es menor que la del manifiesto → rechazo, que cuenta como «manipulado» (igual que un tag GCM malo).
  - El manifiesto lleva su propia época global G. Su «época máxima» se ancla en el Keystore con una marca de alias `nexo_at_rest_g_<⌊G/64⌋>`, igual que «cerrado»/«v2»: se crea 1 alias cada 64 escrituras y se borra el anterior.
  - Si se restaura un manifiesto con un tramo de alias por debajo del vigente → todo rechazado y aviso. Límite conocido, dicho tal cual: dentro de un mismo tramo de 64 escrituras, un rollback del directorio entero no se detecta.
  - Los NXE2 que ya existen se leen y pasan a NXE3 al escribirse. Con la marca nueva `v3`, un NXE2 plantado se niega (mismo patrón que la v2).
- **(2) Marcas fail-closed.** `closed()`/`v2()`/`v3()` devuelven **true** si el Keystore lanza, y se anota la causa. Esto no deja a nadie fuera: con el Keystore roto la DEK tampoco se abre.
- **(3) Contadores.** Intentos y KCV pasan al manifiesto, que está autenticado. Si un archivo `.nxreposo_intentos` falta cuando el manifiesto dice que había intentos, se toma el valor del manifiesto (no vuelve a 0).
- **Tanda 2 (aparte), (4) rotación.** El envoltorio queda `{kid: DEK envuelta}`, el kid del archivo se elige por la DEK vigente y se re-cifra al escribir. La DEK vieja se borra cuando el manifiesto ya no la cita.

**Pruebas rojas (JVM, AtRestS4Test):**
- NXE3 viejo copiado encima → no abre.
- Manifiesto viejo con un tramo de alias inferior → rechazo.
- Book real con un Keystore que lanza → claro y NXE1 plantados negados.
- Borrar `.nxreposo_intentos` → la cuenta sigue.
- NXE2 plantado con la marca `v3` → negado.

## r2: las 8 CAMBIOS de la revisora (10:53), incorporadas

1. **Ancla.** Hay un único alias vivo, `nexo_at_rest_g_<G>`: el nuevo se crea y el viejo se borra. Se ancla en tres casos:
   - cada 64 escrituras;
   - en `onPause`/`onStop` (NexoBlePlugin `handleOnPause`/`handleOnStop`, y servicio al pasar a segundo plano);
   - en cada escritura crítica: categoría «claves» (identidad, ratchet), contador de intentos y lápidas.

   Coste medido antes de fijar el 64: `generateKey` AES-128 en el Keystore × 100 dentro de AtRestS4Test (JVM falso) y en la APK con `[REPOSO] ancla N ms` en el diagnóstico. Si pasa de 30 ms de media, el ancla periódica sube a 256 y quedan solo pausa y críticas. La ventana que queda (escrituras no críticas desde la última pausa) se dice tal cual.
2. **Orden.** Se crea el alias G' antes de publicar el manifiesto G'. El alias viejo se borra después del fsync del manifiesto. Al leer:
   - tramo del manifiesto ≥ alias vivo → vale;
   - si es mayor (caída entre los dos pasos), se ancla y se sigue;
   - si es menor → rollback.
3. **Transacción archivo ↔ manifiesto.** Se reusa `AtRestStore.replaceSynced`/`moveSynced` (temp + fsync + ATOMIC_MOVE + fsync de la carpeta). Primero el archivo con época e+1, luego el manifiesto. Se acepta época del archivo == manifiesto o == manifiesto+1; en el segundo caso se repara el manifiesto. Una caída nunca cuenta como ataque.
4. **Manifiesto ausente o corrupto con la marca v3.**
   - Se reconstruye solo desde `.nxreposo_manifiesto.bak`, que se escribe antes que el principal y va autenticado igual, con su tramo coincidente con el alias.
   - Si no se puede: cuarentena de lectura (no se escribe), aviso «Datos protegidos incompletos» y exportación de lo que autentica. Nunca se borra nada.
5. **Borrado selectivo.** Si el nombre está en el manifiesto y el archivo falta → error `REPOSO_FALTA`, distinto de «vacío». El borrado legítimo deja una lápida `{nombre: -época}` en el manifiesto. Si alguien vuelve a plantar el archivo bajo una lápida, se niega.
6. **Migración NXE2 → NXE3.**
   - Va archivo por archivo: los críticos (categoría «claves») en el arranque, el resto al escribirse.
   - La marca v3 se pone solo cuando el manifiesto cubre todos los archivos.
   - Una build vieja sin NXE3 que encuentre la marca v3 falla cerrada con un mensaje (con los mismos alias que hoy usa la v2: la build vieja ya niega lo que no entiende, `cond6KidDesconocidoSeRechaza`).
7. **Contador de intentos:** siempre en una escritura anclada (punto 1, crítica).
8. **Pruebas rojas JVM (AtRestS4Test):**
   - caída entre archivo y manifiesto;
   - caída entre alias y manifiesto;
   - manifiesto ausente con v3 (con .bak y sin él);
   - archivo borrado frente a lápida;
   - intercambio de nombres entre dos archivos;
   - migración interrumpida (sin v3);
   - rollback de la carpeta dentro de la ventana y fuera de ella;
   - Keystore que lanza durante la migración (falla cerrado y no pone marcas);
   - NXE2 viejo encima de NXE3;
   - Book real con un Keystore que lanza;
   - borrar `.nxreposo_intentos`.

**Nota:** `ROLLBACK_RESISTANCE` de KeyMint es de mejor esfuerzo; no está en todos los equipos y no se depende de ella. En INVESTIGACION.md se citan libsodium secretstream y Tink StreamingAead (segmentos con nonce, sin anti-rollback entre versiones del archivo), además de Apple SSC.
