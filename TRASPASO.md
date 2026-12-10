# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 23:15 México · por `session_011rdCWUt86LEZXFqTKra9gj` (cerrada por tokens; **candado SUELTO**).

## Ahora
- **(b)8 PUBLICADA** (rev/0a3a460 #3265 verde → NEXOCHAT 7ea0058, CI **#3266** en curso desde 23:07). PRIMERO: verlo; verde → avisar
  al dueño en una línea; rojo → arreglo de raíz o revertir. NOVEDADES de (b)8: revisar que estén.
- **Protocolo de zona: ACORDADO con la sesión de diagnóstico; ESPERA el visto bueno del DUEÑO** (él analiza el resumen que le lleva
  `session_011rdCWXjsLWCoU81eKKzRN3`; dueño: «si me parece, lo implementan y arrancan»). **No meter código de zona sin su sí.**

## Cola (una sesión, uno por uno)
0. **PROTOCOLO DE ZONA (`docs/parches/protocolo_zona.md` + acuerdo de abajo; toca B5 → modo «Default»).** Borrador de P1 YA PROBADO
   en `docs/parches/zona_p1/*.js.txt` (copiar a tests/sim/ sin `.txt`): gancho NODE_OPTIONS=--require (V8 binario: JSDOM, Chromium
   por CDP recogiendo antes de cada cierre, y módulos de srcmod) + `cobertura_mapa.js` (función = su orden de acorn en el archivo;
   `--revisa`: 0 diferencias bundle/src en 279). Costo medido: run.js 78→75 s, avif.js 102→101 s. Falta: ci.js (CI_COBERTURA=1 →
   NODE_OPTIONS, NX_COB_DIR, NX_COB_PRUEBA=args[0]), build-apk.yml (mapa como artefacto por parte, juntar), prepush.js lo baja.
   **Acuerdo:** P1 solo mide · P2 = A–C se quedan + mapa por FUNCIÓN en lugar de D + 4 no elegidas al azar por zona + 10 diarias +
   caché con huella por FUNCIÓN (texto de las funciones ejecutadas + nivel superior), nunca para inestables.json del CI ni rojas de 7
   días + orden (lo cambiado y lo que falló, rápidas antes) + 3 a la vez (4 solo < 60 s no «solo», medir 3 vs 4) + parar a la 1.ª roja
   + fugas · P3 = las 40 lentas esperan hechos · .kt → compileKotlin + JVM que nombran la clase + JS que llaman sus @PluginMethod.
   Dato (12 de transporte): _sendTextTo corre en 5/12 (las de app entera, que tocan los 279 archivos); 41 % de las 1156 funciones de
   core+net no las corre ninguna. Al acabar P2: números reales (acotada y corazón, 1.ª vez y repetida) a la sesión de diagnóstico.
1. **R0–R3 (raíz; seguimiento 10-12; B5):** R0 sin paquete nuevo pasando 150 000 tokens; relevo a 170 000. R1 zona.js y `subir.js
   publicar` en `git worktree` aparte (OJO 10-12: `publicar` desde una rama que no es el commit revisado «publica» NEXOCHAT tal cual:
   hay que estar EN el commit de rev/*). R2 cupo/freno → Q de caudal en pesadorele. R3 local ≤ tope/1,5. R4 esperas en segundo plano.
2. **E1 (B5):** CI en 8 máquinas; publicar lo verde antes de juntar; vigilar CI con bucle `gh api` en segundo plano.
3. **P2+P3, P1, P4, P5 (diag. 3264; `docs/parches/diag3264_P1-P5.md`):** APKs separadas y seguidas (tren).
4. **Q5 (primal):** «too many gift wraps» y su «rate» pausa el relé ENTERO aunque el rechazado fuera un trozo «f»: ¿enseña tope?
5. **Fila:** (a) «+» se salta la fila; (b) sin respuesta ~4,5 s → al final; (c) por NEXO ID; (d) `filaEmpuja` da el hueco al SIGUIENTE.
6. Resúmenes 3260 (`git show 547704d:TRASPASO.md`, punto 5) · (b)7 nativo → (b)9 · (a)1–4 AREAS · (b)6 · (b)5 · (b)1 · (b)2 · (b)4 ·
   `reconecta.js S17` 1× · `inestables.js` 1×/día · despertador por BT.
## Esperando al dueño
- **Visto bueno al protocolo de zona acordado** (resumen por la sesión de diagnóstico).
- Grupos: ¿al aceptar un grupo se agregan las tarjetas de los miembros? · Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth; solo tras conexión + clave. «Para y abre sesión» = obedecer YA.
- pesadorele/politicareles leen de una BUILD (`NEXO_OUT=x build.sh wip`) · `zona.js` no tiene `--help` (corre las pruebas).
