# Correcciones de documentos (revisora, 11-12-2026 ~23:30 México)

Encargo del dueño: documentos al día y ordenados. Revisado sobre NEXOCHAT 47ff925. Lo aplica la sesión de trabajo en su próximo
commit de documentos (`[skip ci]`, junto con B26). Orden = importancia.

## A. Estados viejos (corregir)
1. **AREAS.md** cabecera y línea 3: «al día 10-12 (APK 3266)» → al día con la última APK verde (3297) y la fecha.
2. **AREAS.md** «En prueba (APK 3257–3266)»: añadir 3290–3297 (puente, (b)9, «Agregar» por señal c5ed133) y mover a «Hecho» lo ya
   probado; hoy no menciona nada posterior a la 3266.
3. **AREAS.md** «Orden de trabajo (09-12)»: el orden lo manda ahora `docs/PLAN_TOP3.md`; poner una línea arriba que lo diga y borrar
   del orden lo ya hecho ((a)0 ✅, etc.) para que no haya dos colas.
4. **INDICE.md** cabecera «al día 10-12, APK 3266» → hoy; fila REVISION «bloqueos B1–B6» → «B1–B26»; fila `docs/parches/`: quitar
   «`zona_p1/` (espera el sí del dueño)» y «b8_pesado ya aplicados, se pueden pasar a historia» (ver C); añadir fila `docs/PLAN_TOP3.md`
   (plan · ✅ · 🔴 · orden de pendientes hacia la Meta 1).
5. **ESPERAS_CAMINOS.md** cabecera «PROPUESTA, sin código (09-12)» → VIGENTE, con la §Aceptación del 11-12 y el estado real (W1–W4
   en P0 del PLAN_TOP3); INDICE la da como «0 % (sin código)»: igualar.
6. **CAMINOS.md** «al día 04-12»: §4 y §6 citan medidas del 04-12 (APK 3219) y F0–F5 «EN CURSO desde 07-12»; poner fecha y estado de
   F0–F5 de hoy, o marcar «sin cambios desde 04-12».
7. **PENDIENTES.md** línea 6: «lo inmediato en el bloque TRASPASO de `ESTADO.md`» → `TRASPASO.md` (ESTADO ya solo enlaza).
8. **CLAUDE.md** «Base estable 2882 / 2823 (`base-estable-*`)»: en origin no hay ninguna etiqueta `base-estable*` (`git ls-remote
   --tags` = 0). O se recrean las etiquetas o se corrige el texto (cómo volver: PROGRESO). Lo decide la sesión de trabajo; si son de
   2026-11 y ya no sirven, actualizar a la base actual.

## B. Contradicciones
9. **Espera del CI:** CLAUDE.md y REVISION Paso 3 dicen `send_later` **45 min** (rev 38–41 min); el gancho de inicio dice «~35 min» y
   REVISION «Por qué» dice ~35 min. Con el mapa (d2) el rev/* bajará a ~10–15 min: al publicar d2, poner UN número medido en los tres.
10. **I1/I2/I4 «detalle en AREAS»** (PLAN_TOP3 P0 1–3): en AREAS público no están (fc88a34 los dejó en el privado). En PLAN_TOP3 poner
    «detalle: privado, AREAS_PRIVADAS §1» o una línea sin datos sensibles en AREAS.
11. **I5 tamaño de letra:** AREAS (a7a5b3d) ya dice «dueño 11-12 sí» → ya no es «pendiente del dueño»; que el TRASPASO nuevo lo
    ponga en Cola, no en «Esperando al dueño».
12. **TRASPASO «Esperando al dueño»:** las 4 sesiones «sin archivar (`unpushed_work`)» ya están archivadas; quitar la línea. Queda
    abierta solo «Auditoría NEXO 3294» (archivar necesita permiso del dueño).

## C. A historial (`docs/historial/parches_hasta_11-12/`)
13. De `docs/parches/` (20 archivos), lo ya aplicado: `b8_pesado*` (3266), `metodo_10-12*`, `metodo_aplicado.patch`, `p6_sin_clave_10-12.patch`,
    `b9_rele_mudo_10-12.patch` (3294), `protocolo_zona.md` (aplicado), `reglas_11-12*`, `reglas_b26*`, `b24_*/b25_*/b26_*.js.txt`,
    `agregar_senal_11-12*` (c5ed133), `zona_mapa_inocuos_11-12*` (91a6422), `revisora_11-12.md` (lo sustituye REVISORA.md).
    Quedan: `ci_mapa_propuesta.md` (d2, hasta publicarlo), `diag3278_P7_lan_carga.md` (P7), `nunca_parado.md` si aún no está en REVISION.
    Comprobar antes con grep que ningún código ni prueba los nombra.

## D. Subir
14. `docs/PLAN_TOP3.md` desde `claude/beautiful-euler-d72j4u:docs/parches/PLAN_TOP3.md` (pedido 23:10) + fila en INDICE + línea en
    AREAS (punto 3).
