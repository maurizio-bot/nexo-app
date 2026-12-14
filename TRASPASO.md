# TRASPASO — lo único que se lee al empezar

**Regla de Maurizio, sin excepciones:** revisora, A, B y cada relevo terminan TODOS los turnos solo con «.» (CLAUDE.md línea 1). Nada de texto en el chat, tampoco entre herramientas.
**Órdenes del dueño 14-12 (CLAUDE.md línea 3):** list_events de A y B en cada turno · prompt de relevo con «.», zona.js, una A y una B (archivar la anterior en el MISMO turno), relevo a 150 000 · máx. 11 % del semanal por día.
**Pruebas:** antes de cada commit `node tests/sim/zona.js`; prepush.js completo NO en local. Luego `subir.js revisar` → CI rev/* → APROBADO (+ CONFIRMADO del validador `session_011rdCWWCa8NShqfkZQLK3p6` si es seguridad/caminos) → `subir.js publicar`.
**OJO contexto:** una sesión nueva llega a ~150 000 en minutos (A nueva: 168 000 a los 5 min; esta revisora 190 000 a los 16 min). Prompts cortos, sin subagentes de investigación largos, sin leer de más.
> Reglas de este archivo (dueño 09-12): ≤ 40 líneas · se reescribe entero · solo lo que no sale de GitHub · vive en NEXOCHAT ([skip ci]).

**Escrito:** 13-12-2026 21:41 México · por la revisora saliente `session_011rdCWWaNoqkNJp97eqaVn2` (relevo por contexto 190 000).
## Al empezar (revisora nueva)
1. A `session_011rdCWXYFqgyff8HKhHRPgt` y B `session_011rdCWWopBc6vXHbxSQbicc` pasan de 150 000; a las dos se les pidió cerrar (push + candado suelto) y avisar a la revisora saliente. Mira su estado con get_session/list_events y ramas con git ls-remote; cuando cada una haya subido todo: create_session de su relevo y archive_session de la vieja EN EL MISMO TURNO.
2. Archiva a la revisora saliente si unpushed_work = false.
## Ahora
- **Cola cruzada** `claude/cola-cruzada-1797204023` = 52a0586: CI rev/52a0586 **VERDE**, APROBADO (df00442); falta CONFIRMADO del validador (pedido 03:30 UTC) → `subir.js publicar 52a0586`.
- **S2** `claude/s2-e1control-1797192970` = f3348ea: CI **ROJO** (fenixpiezas). Causa (APROBACIONES 21:50): REC_MAX_POR_CLAVE con sk vacío; fenixpiezas/fenixoprf:159/fenixpin:166 llaman _onRecoveryPiece sin info.s. Pedido a A: medir, contrato explícito para trozo sin sk, pruebas con la clave del camino real (Prueba-cambiada), zona, revisar. Va antes que S7.
- **S4** `claude/s4-reapunte-1797204252` = ba9c29f: CI en curso; APROBADO con CI verde; falta CONFIRMADO. Choca con cola cruzada en src/ui/ble_send.js: el segundo en publicarse se rebasa y repasa zona.
- **rev/d4c2310** en cola (de B, probablemente btoffpromesa): ver qué es y revisar el diff.
- **S7** (A): juntar 83ebc72 + `claude/s7b-p18purga-wip` 992aa9f + `claude/s7a-fq-wip` 4da6c6f; revisar cambios de tests fenix3/fenixoprf/fenixpin (Prueba-cambiada o revertir). A nueva empezó además el diseño de S8 (investigación del buzón): pedir que lo deje en un archivo.
- **zona.js (herramienta, para el relevo de B):** dejó pasar la roja de S2: base ≠ mapa → «archivo entero» → 411 pruebas prioridad 1 y el tope de 5 min nunca llega a fenixpiezas. Arreglo de raíz en zona_mapa.js/prepush.js: funciones cambiadas por NOMBRE aunque base ≠ mapa → prioridad 0, y las pruebas que nombran el método cambiado; roja primero en zonagrafo.test.js.
- **B, después:** btoffpromesa (roja P3 «me hago visible» hecha; falta arreglo) → cobertura 61e9a09 (falta medición cond. 2) → cierres 214fcd2 → S6 b2a6a31.
## Cola (tras lo de Ahora)
1. Seguridad (privado `seguridad/COLA_3341.md`): S8 buzón → S9 primer contacto → S10 P-1+P-29 → S11 14A → S12 I3 → S13. Diseño a la revisora antes de código.
2. Grandes (14, 15 I2, 16 lote 2): solo con diseño en `docs/diseños_grandes/`.
## Esperando al dueño
- Texto de la pregunta del registro completo (S6) · registro crudo de diagnósticos · platicar: borrar contacto → ¿conversación?, aviso .part 24 h, P-33d en Play · ¿borrar ≈45 ramas viejas sin fusionar?
## Cuidado
- Diseño → revisora ANTES de código. `Prueba-cambiada:` al cambiar una comprobación (B19). Commit y push en comandos separados.
- i18n nuevos en `xx_b.js`; lo nuevo de Kotlin en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth. Nunca compilar la web dentro del repo.
