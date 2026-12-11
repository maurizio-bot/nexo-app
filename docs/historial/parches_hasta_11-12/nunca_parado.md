# Nunca parado: siempre hay algo que avanzar (dueño 10-12)

> **Origen:** dueño 10-12, ~13:30 México: «quiero una forma de trabajo para que siempre se esté avanzando en algo: mejoras de seguridad,
> organización y actualización de documentos, mejoras reales sobre el código, revisión de diagnósticos; siempre hay algo que hacer.
> Vamos muy atrasados y que se queden parados no me parece». Él mismo pidió este cambio al estándar.
> **Causa medida:** la sesión de trabajo cerró el turno a las 12:58 con «espero la zona de (b)8 (~1 h)» y no hizo nada más en
> esa hora. El gancho B4 la dejó pasar, porque no había código sin subir y el CI estaba vigilado. Ningún bloqueo pide trabajar
> mientras se espera: el «tren» de REVISION solo cubre la espera del CI, y está escrito como consejo.
> **Quién lo aplica:** la sesión con el candado, como paquete de herramientas. `docs/REVISION.md` y `tests/sim/gancho_stop.js`
> están guardados (B5): el dueño lo aprueba en pantalla, con la sesión en «Default». Escribirlo en un worktree mientras corre una
> zona ya es «relleno» (abajo).

## 1. Texto para `docs/REVISION.md`, sección nueva después de «Cadencia»

```markdown
## Nunca parado (dueño 10-12: «siempre hay algo que hacer; que se queden parados no me parece») — B22

1. **Esperar no es cerrar el turno.** Toda espera de más de ~5 min (la zona local, el CI de `rev/*` o de NEXOCHAT, una decisión
   del dueño, otra sesión) se aprovecha: la zona o el aviso del CI van en segundo plano y la sesión toma en ese momento el primer
   punto del **Relleno** que se pueda hacer. Cuando llega el hecho (la zona terminó, el CI dio verde o rojo), el relleno se deja con
   commit en su rama, se atiende lo principal (publicar, o arreglar el rojo) y luego se vuelve al relleno.
2. **Relleno, en este orden** (ESTANDAR §4.0: usuario → seguridad → robustez → funcionalidad). Cada punto dura ≤ 40 min y queda
   con commit y push en su rama:
   - **R1. El paquete siguiente de la Cola**, en un worktree: causa raíz, código y la prueba que debe salir roja antes, ya escrita.
     Se escribe pero no se corre mientras siga la zona (la carga da rojas falsas, TRASPASO 10-12). Se corre al terminar la zona.
   - **R2. Diagnósticos nuevos de la última build:** apuntarlos (`diagnosticos.json`, `tiempos_conexion.cjs`, `generar.py`). Si muestran
     una falla de la app, escribir `docs/parches/diagNNNN_*.md` con la causa y el arreglo, y añadir el paquete a la Cola.
   - **R3. Seguridad:** tomar un punto abierto de la auditoría o de `AREAS` «Seguridad» y revisarlo en el código con grep. El
     hallazgo y su arreglo se escriben como parche, y el arreglo entra a la Cola.
   - **R4. Pruebas inestables:** leer el «porque:» del CI y de `inestables.json` y dejar escritos la causa y el arreglo.
   - **R5. Documentos:** `AREAS` al día (marcar lo hecho, con su APK), el orden de documentos pendiente, `INDICE`, y pasar lo
     viejo al historial. Con `[skip ci]`.
   - **R6. Mejoras reales de código sin paquete** (lo chico de `AREAS` «Orden de trabajo» con la etiqueta [sin dueño]): como R1.
3. **Cuándo SÍ se cierra el turno:** (a) para una decisión del dueño que frena todo lo que queda (raro, por la regla 2 de «Trabajo
   sin el dueño»); (b) cierre por contexto (B10) o tema terminado → relevo; (c) límite semanal agotado. Fuera de eso, terminar un
   turno con «espero…» es estar parado.
4. **Forzado (B22, `gancho_stop.js`):** si hay una espera en curso (una `zona.js` corriendo en el contenedor, o el CI de lo subido
   en curso con su revisión programada) y en los últimos 20 min no hubo trabajo nuevo (ningún archivo cambiado ni commit en el repo
   o en un worktree), el gancho no deja cerrar el turno: «Hay una espera en curso (…): toma el siguiente punto del Relleno (R1–R6) o
   di cuál de las excepciones del punto 3 aplica». Frena una vez por cierre, como B4 (`stop_hook_active`), y vuelve a frenar a los
   30 min si sigue igual.
5. **Indicador (domingo):** turnos cerrados en espera sin relleno (meta **0**) y paquetes preparados durante esperas.
```

## 2. Fila nueva en la tabla «Los bloqueos»

```markdown
| B22 | Nunca parado | Cerrar el turno mientras corre una zona o un CI vigilado sin trabajo nuevo en 20 min (frena una vez; repite a los 30 min) | `tests/sim/gancho_stop.js` |
```

Si B16–B21 del método ya usaron esos números, usar el siguiente libre y cambiarlo aquí y en el texto.

## 3. `tests/sim/gancho_stop.js`: qué añadir

- `esperaEnCurso(root)`: hay espera si se cumple una de dos.
  - `pgrep -f "tests/sim/zona.js"` encuentra un proceso que no es el propio gancho.
  - `subida.json` tiene una rama cuyo CI sigue en curso y tiene revisión programada (hoy B4 deja pasar este caso).
- `trabajoReciente(root, min = 20)`: en cualquier worktree (`carpetas(root)`), algún archivo cambiado sin commit, o un commit con
  `%ct` en los últimos 20 min.
- En el `main`, después de B4 y antes de B9/B10: si hay espera en curso, no hubo trabajo reciente y no se avisó en los últimos 30 min
  (marca en `builds/avisos_h3.json`, campo `parado`), escribir el aviso y salir con 2.
- **Pruebas en `ganchos.test.js`:** (a) zona corriendo sin cambios en 20 min → frena; (b) zona corriendo con un commit de hace 5 min
  → deja pasar; (c) sin espera → deja pasar; (d) `stop_hook_active` → deja pasar; (e) avisado hace 10 min → no repite.
  Antes de escribir el gancho, (a) debe salir roja.

## 4. `CLAUDE.md`, en «Sesión», una línea

```markdown
- **Nunca parado (dueño 10-12, REVISION «Nunca parado», B22):** esperar una zona, el CI o al dueño no es cerrar el turno: se toma el
  Relleno (R1 paquete siguiente en worktree · R2 diagnósticos · R3 seguridad · R4 inestables · R5 documentos · R6 código chico).
```
