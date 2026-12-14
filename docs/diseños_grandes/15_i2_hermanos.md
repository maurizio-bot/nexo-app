# 15 · I2 migración atómica — estado y casos hermanos (B, 14-12-2026; seguridad: revisora + CONFIRMADO del validador)

## 0. Estado medido (NEXOCHAT tras APK 3363)
`15.md` (etapas E1–E3) **ya está en la app desde la APK 3358 (S5)**: `AtRestStore.writeSyncedFile` (`:122-123`, escribir→`fd.sync()`→
mover), `encryptFile` con `fd.sync()` (`:346`), `migrate()` → `Resultado(cifrados, enClaro, causas, huérfanos, cerrado)` (`:280-323`),
`.nxtmp` huérfanos borrados bajo cerrojo (`:297`), WARN `AT_REST` con `r.linea()` (`PluginStorage.kt:33-38`), «dañado» aparte que no se
borra (`:41`); pruebas `AtRestE4Test.kt` (i2Danado…, i2DosProcesos…). **No queda código de 15 en `AtRestStore`.**

## 1. Causa raíz que sigue viva (caso hermano de 15 §1b, medida hoy)
El mismo fallo «renombrar sin `fsync`» vive en **6 sitios fuera de `AtRestStore`** (grep `writeText|writeBytes|FileOutputStream(` en
`plugins/nexo-ble/.../ble/`). Tras un corte de luz el renombrado puede llegar al disco antes que los datos → archivo vacío o corto:
| sitio | qué guarda | riesgo |
|---|---|---|
| `NetForApp.kt:46-49` `trim()` | mensajes que llegaron por internet con la app cerrada | **pérdida de mensajes**; y el «plan B» `file.writeText(tmp.readText())` (`:49`) NO es atómico |
| `NetChunkSpool.kt:83` | trozos de archivo recibidos con la app cerrada | trozo vacío marcado como «tengo» (`tx.have`) → archivo dañado |
| `AccountMove.kt:112-120` | archivos grandes al pasar la cuenta | archivo grande corto tras el paso |
| `BigFile.kt:146` | `.part` reanudable | reanuda desde un tamaño que no está en disco |
| `CrashLog.kt:30-31` | registro de fallos | se pierde el informe (bajo) |
| `NativeLog.kt:53` | registro nativo (escribe encima, sin temporal) | registro vacío (bajo) |

## 2. Competencia / estándares
Android `AtomicFile` (`startWrite`→`finishWrite` = `FileUtils.sync` + rename; `failWrite` restaura):
https://developer.android.com/reference/android/util/AtomicFile · Jetpack DataStore (`scratch` + `fd.sync()` + `renameTo`, si falla
lanza): https://developer.android.com/topic/libraries/architecture/datastore · SQLite «Atomic Commit» (el orden de los `fsync` es la
atomicidad ante un corte): https://www.sqlite.org/atomiccommit.html. Lo mismo que ya se tomó en 15: se REUSA, no se inventa.

## 3. Solución
- Una sola función: `AtRestStore.replaceSynced(f, write: (OutputStream) -> Unit)` = temporal único (`tmpFor`) → escribir → `flush` →
  `fd.sync()` → `ATOMIC_MOVE` (si no, `renameTo`); si falla, borra el temporal y LANZA (nunca el «plan B» de escribir encima).
- La usan `NetForApp.trim`, `NetChunkSpool` (el trozo cuenta como «tengo» solo tras mover bien), `AccountMove` (y `CrashLog`).
- `BigFile` `.part`: `fd.sync()` cada N MB y al pausar; al reanudar, el punto de partida es el tamaño REAL en disco (`length()`), no el
  apuntado.
- `NativeLog`: temporal + mover (sin sync en cada línea: es registro; sync solo al recortar).
- Medir en el diagnóstico cuánto tarda (`REPOSO t=…`); si sube, juntar escrituras, nunca quitar el sync.

## 4. Prueba roja (Kotlin JVM, `tests/kotlin`, `AtRestHermanosTest.kt`)
Gancho `syncFn` inyectable (como 15 E2): (i) `NetForApp.trim` → orden escribir→sync→mover (hoy sin sync: ROJA); (ii) mover que falla
→ el archivo viejo queda entero (hoy escribe encima: ROJA); (iii) `NetChunkSpool` con escritura que falla → `have` no incluye el trozo;
(iv) `BigFile` reanuda desde `length()` real tras truncar el `.part`; (v) `AccountMove` sync antes de mover. Contrapruebas:
`AtRestE4Test`, `AtRestReplaceTest` sin cambio.

## 5. Seguridad
Sin cambio de formato (NXE1/NXE2 iguales; versiones viejas leen igual) · retroceso: `allowBackup=false` sigue · falsificación: nada nuevo
se lee sin GCM donde ya iba cifrado · caída a mitad: siempre queda el viejo o el nuevo entero, nunca ninguno · disco lleno: el viejo no
se toca y se cuenta.
**Cond. 8 de la revisora (7e693ae), corrige «sin cambio de formato»:** E1 añadió la cabecera `#nxt1` al spool de trozos. Volver a una
build anterior a E1 descarta los trozos a medias (no tienen la forma que esa build espera): se vuelven a pedir, nada ya entregado se
pierde. E2 cuenta en `REPOSO … danados=N` los trozos dañados que se descartan al arrancar o al drenar (antes, en silencio).

## 6. Etapas (cada una su APK, rama propia)
E1 `replaceSynced` + NetForApp + NetChunkSpool + rojas (i)–(iii) (lo que pierde mensajes: primero). E2 BigFile + AccountMove + (iv)–(v).
E3 CrashLog + NativeLog.

## 7. E2 (14-12, rama `claude/g15-e2-*`)
`BigNet.receive`: `.part` con `fd.sync()` cada 4 MB, al cortarse y al terminar; `<part>.ok` = lo sincronizado (al reanudar cuenta eso,
no el largo, que tras un corte de luz puede traer basura; un `.part` sin `.ok` de una build anterior cuenta entero); luego
`moveSynced` (nunca `copyTo` encima: si mover falla, el destino viejo queda y el `.part` sirve para reanudar). `AccountMove.import`
grande → `replaceSynced`. Cond. 7 del validador: `NetForApp.add` y `BgInbox.add` → `appendSynced` (fsync antes de devolver true; si
falla, false). Cond. 8: arriba. Cond. 7 de la revisora (`Os.fsync` de la carpeta) espera el primer diagnóstico con E1: solo si REPOSO
trae `dir=`. Rojas: `AtRestHermanosE2Test.kt` (iv, iv_b–e, v, c7v ×2, c8).
