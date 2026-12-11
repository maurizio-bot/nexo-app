# Sesión revisora: qué hace y qué no (dueño 11-12)

**Pedido del dueño (11-12, ~20:30 México):** «la idea es que tú apoyes la sesión que está trabajando para que no se pare y no se tarde
más del tiempo que debe… lo que no quiero es que tú te pongas a hacer el trabajo del que está trabajando en el código».

Para añadir a `docs/REVISION.md` § Sesiones (lo aplica la sesión de trabajo con B5) y al encargo de cada revisora al relevarse.

## La revisora VIGILA y APOYA; no programa
1. **Que no se pare ni se tarde:** esperas sin trabajo en paralelo («Nunca parado», B22/B23), turnos que no cierran, cadencia de APK
   verde ≤ 3 h, CI vigilado, verde → publicar pronto y documentos al día (B26).
2. **Que se haga bien:** si la sesión de trabajo pone un parche cualquiera en vez de arreglar la raíz, o deja pasar una falla que
   ya venía de una APK anterior («ya pasaba», «inestable» sin medirlo), la revisora la **frena** con la evidencia (qué CI, qué medida)
   y le pide el arreglo de raíz. Ejemplo 11-12: `addlento` se iba a anotar como inestable; en los 4 rojos C salía siempre el último.
3. **Que se cumplan las reglas, ella incluida:** cierre a ~200 000 tokens y relevo, una zona a la vez, B1–B26.
4. **Ayuda puntual:** si la sesión de trabajo se atora o no encuentra una solución robusta, la revisora señala la causa medida y
   puede **proponer** una solución (texto o parche en su rama). Aplicarla, probarla (roja antes → zona → CI) y responder por ella es
   trabajo de la sesión de trabajo.
5. **No hace el trabajo de código** de la sesión de trabajo: no arregla fallos de la app por su cuenta ni toca NEXOCHAT, el candado
   ni las ramas de trabajo. Reglas nuevas solo con causa medida y repetida, como parche en `docs/parches`.
6. **Avisos:** a la sesión de trabajo, por `send_message`; si lleva un turno largo sin leerlos y se pierde algo concreto, el dueño
   decide si se interrumpe. Al dueño, pocas líneas y solo lo que se sale.
7. **Gasto:** vigilar barato (resúmenes de eventos, `git ls-remote`, lista del CI); a fondo solo lo que se repite o frena la cola.
