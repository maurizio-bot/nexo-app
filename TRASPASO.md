# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 05:09 México · por `session_011rdCWVi7cVD9xbP8w1J65Q` (cierre por contexto ~394 000; **candado SUELTO**).

## Ahora
- En NEXOCHAT: método B + «Agregar» (addlento, ventana cerrada no cuenta), el CI dice «porque:» en cada FALLO, botón ↓ (APK 3274),
  círculo en vez de «Conectando…» (APK 3278, verde).
- **Pausa BT 2→5→10 (A1):** rama `pausa-bt` (rev 3277 ROJO: reconecta S3/PURO asumían 10→60). Arreglo listo SIN commit en el privado
  `parches_10-12/pausa-bt_reconecta.patch` (S13 ≤ 32 llamadas/4 h, foto.min ≥ 1): aplicar en `pausa-bt`, zona, `subir.js revisar`.
- **Sin commit (zona cortada por reinicio del contenedor), parches en el privado `parches_10-12/`:** `calma_llegadas.patch` (AREAS (a)3:
  la sincronía espera `rxSavesPending()` —lo recibido que aún se guarda— en vez de 500 ms quietos) y `hora-lista.patch` ((b)6: hora
  relativa en 18 idiomas + comprobación en chatactions). Ambos sobre db421f5. Aplicar en rama nueva, zona, revisar.
- **OJO zona:** una a la vez (dos o tres juntas = rojas falsas por carga). Las de archivos comunes (ble_helpers, main.js) tardan > 1 h:
  correr con `setsid nohup` (el límite de 1 h de la herramienta las corta).
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
1. Los 3 parches de arriba hasta APK verde.
2. Inestables: medición de caminos y S1 → esperar a que el CI diga «porque:» y arreglar la causa.
3. P6 (`docs/parches/diag3266_P6_sin_clave.md`, de la sesión de diagnóstico): NO_KEY con contacto en protocolo 1 → esperar el hecho.
4. (b)8 ráfaga al abrir · (b)9 relé «mudo para escribir» (detalle en `docs/AREAS.md` «Orden de trabajo»).
5. (a)4 «1.ª llamada BT que no conecta en 12 s» = un DIAL Bluetooth en la prueba del puente (no una llamada de voz); mirar `link_dial.js`.
6. Orden de documentos (secciones C–F del archivo de soluciones del privado), sin APK.
## Esperando al dueño
- (b)5 juegos: el mejor puntaje de Tetris normal de los CONTACTOS tendría que viajar por la red (dato nuevo que sale): ¿sí o no?
- Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 10-12:** «40 min es el MÁXIMO por pendiente, no la medida»; no parar; quiere ver una sesión trabajando y APK verdes.
- **Dueño 10-12, plan hasta el reinicio semanal (dom 13-12 02:00 México):** solo chicos/medianos; lo pesado tras el reinicio.
  Comercial (contadora, planes de empresa): SOLO documentos; seguridad y pendientes van antes que lanzamiento y comercial.
- **Play (dueño 10-12):** cuenta creada y pagada (TABLERO §1); falta crear la app, formularios y probar el AAB.
- **Límite SEMANAL ~75 %** (dueño 10-12): lo chico primero.
- **Dueño 10-12, ESTANDAR §4.0:** decidir por usuario → su seguridad → robustez → funcionalidad; con cada problema, su SOLUCIÓN.
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth. «Para y abre sesión» = obedecer YA.
- `zona.js` no tiene `--help` · el gancho Bash niega comandos con el texto de build:web · `subir.js publicar` desde una copia limpia
  (worktree), nunca en el árbol con una zona corriendo.
