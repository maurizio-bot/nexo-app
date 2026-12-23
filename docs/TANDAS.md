# TANDAS (dueño 23-12 00:15 UTC, vía coordinación). Manda sobre cualquier ORDEN anterior de COLA_S y COLA_F
Dos ejecutoras a la vez: **A** (la sesión S) y **B** (la sesión F). Cada tanda son dos tareas que no tocan los mismos archivos y salen en UNA sola APK.

| Tanda | A | B |
|---|---|---|
| 0 (en CI) | — | F-76b (rev/979e998) |
| 1 | F-75b + F-69 + F-70 (listas) y D-22 Navidad | F-80 |
| 2 | F-79 | F-24 + F-21 (resto) |
| 3 | F-78 + F-81 | F-23 + D-8b |
| 4 | F-BTSINRED (a, b, c) | F-84 (grupos, alta), luego F-82 + F-80b, luego F-90, F-91 y F-89, luego F-18 (resto) |
| 5 | F-26 + F-31, luego F-86 (con el paso 1 de F-85 y de F-88: medir), luego F-87, luego SEG-M2 (aprobada), luego F-88 y F-85 con los datos | F-19 + F-10 + F-27 |
| 6 | F-32 | F-35 |
| 7 | F-ROTID2 + F-17b | F-1, F-2 y F-5 (comprobar) + F-7c |
| 8 | SEG-A (mirar los nombres) | F-30 |
| 9 en adelante | D-1, D-3, D-5, D-7, D-10, D-12, F-41, F-40 | D-2, D-4, D-6, D-9, D-11, D-13… |

## Reglas
1. **Sin esperar al CI.** En cuanto algo entra a rev/*, cada una empieza su tarea de la tanda siguiente, en rama nueva desde NEXOCHAT.
2. **Quién sube:** la segunda que termina junta las dos ramas, pasa las pruebas nombradas de las dos y hace `subir.js revisar`. NOVEDADES: un solo bloque con lo de las dos.
3. **Si el turno queda libre y la otra no ha terminado,** sube la que esté lista; lo de la otra va en la siguiente. Nada espera más de un CI.
4. **Rojo:** lo arregla la dueña de la prueba roja, y solo esa parte (roja en local → verde). Cuando esté verde en local se le junta lo que ya esté listo y se sube de nuevo. La otra no se detiene.
   Sigue prohibido subir cosas nuevas encima de un rojo sin arreglar, y quitar o aflojar una prueba.
5. **Conflictos:** antes de tocar un archivo que está en la rama viva de la otra, avisarle (send_message, una línea). Si choca, esa parte la hace quien ya tiene el archivo.
6. **Verde:** se publica. Si a la sesión se le niega, el sha a coordinación.
7. Lo que se ve (diseño nuevo) lleva captura a coordinación antes de publicar; si no hay respuesta a tiempo, la APK sale sin esa parte.
8. No cambia nada más: roja previa por el camino real, lectura en frío, ninguna protección abajo y ningún camino recortado.
9. **Sin APK propia (dueño 23-12):** documentos, colas y cambios que solo tocan el diagnóstico se validan y se suben, pero no sacan una APK por sí solos. Documentos: `[skip ci]`. Código del diagnóstico: vive dentro de la app, así que viaja con la siguiente APK que lleve un cambio de verdad. Una APK solo sale por algo que cambia la aplicación para quien la usa.
10. **V-2b siempre al final (dueño 23-12):** todo pendiente nuevo se evalúa y, si es más urgente, va delante de ella.
11. **El CI no espera (medido 23-12: de 02:32 a 07:12 UTC estuvo 97 min sin ninguna rev/*, 35 %):** tarea lista = en la rama con merge de NEXOCHAT, pruebas nombradas verdes, lectura en frío y NOVEDADES escritas ANTES de que quede libre el turno. Coordinación avisa a las dos al minuto de publicar; sube quien esté lista, sola o juntas; nadie espera a la otra más de 5 min.
12. **Antes de subir, `node tests/sim/zona.js --cambio`** (dueño 23-12): 4 de 5 revisiones seguidas salieron rojas y dos caían en pruebas de menos de 1 s. Las rápidas y las que toca la rama, 10 min como mucho, con la rama ya junta con NEXOCHAT y hechas mientras el otro ocupa el turno. Un cambio que toca una regla vieja (como F-80b): además, sus vecinas a mano.
13. **Menos rojos (dueño 23-12: «se están pasando»):** de 14 rojas en dos días, la mayoría era un cambio que rompía una regla vieja y 3 eran puro olvido. (a) No se sube sin `--cambio` terminado y sin rojas; lo que el tope dejó sin correr y toca la misma conducta, a mano. (b) Antes de programar, `grep` en tests/sim de lo que se va a cambiar: si una prueba vieja pide lo contrario, se resuelve ahí, no en el CI. (c) Cada roja deja en su fila una línea: causa y qué prueba de local la habría visto. (d) Tras 2 rojas seguidas de un frente, su siguiente subida lleva una sola tarea.
