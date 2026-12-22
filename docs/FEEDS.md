# Guía de Feeds — publicaciones públicas con su propia sala

> **Estado del documento (11-12-2026):** PLAN · BOCETO INICIAL del dueño · ⏸ CONGELADO hasta la Meta 1 de `docs/PLAN_TOP3.md`
> (funciones nuevas en pausa) · no se programa sin el dueño · índice: `docs/INDICE.md` (§7 Producto).
> Origen: idea del dueño 11-12, trabajada con ChatGPT; aquí va tal cual la propuesta, más la explicación del dueño.

## 0. De dónde viene (dueño 11-12)
- **Feeds** era una pantalla junto a la de **Estados**, en la segunda pantalla. Arriba, un tap del lado **izquierdo** abría Estados y uno
  del lado **derecho** cambiaba a Feeds. El dueño lo programó al principio, cuando él escribía el código. Hoy está en
  `src/ui/estados_screen.js` y `src/ui/estados_feed.js`, y no se ha vuelto a tocar.
- Después el trabajo se centró en lo funcional (Bluetooth, envío de mensajes, caminos) y Feeds no fue prioridad.
- **Qué falta en Nexbeat:** hoy es una base de chat con gente que conoces o con quien hablas a diario. Falta el **consumo de
  contenido** y la **interacción** con gente nueva. Esta guía es la propuesta base para eso.

## 1. La idea en una frase
**En Nexbeat, el contenido no sería el destino; sería la puerta de entrada a una conversación.**

- Red social tradicional: publicas → la gente mira → deja un comentario → quizá alguien responde.
- Nexbeat: publicas → la gente mira → **entra a una sala relacionada con esa publicación** → conversa directamente con otras personas
  interesadas en lo mismo.

## 2. ¿Es original?
- **Threads — Live Chats:** permite descubrir conversaciones públicas dentro de comunidades y encontrar chats en publicaciones del feed
  (mensajes, fotos, vídeos, enlaces).
- **Discord:** conversaciones (hilos) asociadas a mensajes, pero dentro de canales y comunidades.
- **Diferencia de Nexbeat:** la sala sería **el mecanismo principal de interacción** de cada publicación, no una función adicional escondida
  dentro de una comunidad. Una foto o un vídeo es directamente la entrada a una conversación colectiva.

## 3. Ejemplo
Alguien sube una foto suya en un concierto: «¡Increíble noche! ¿Alguien más estuvo aquí?». Una persona de otro país la ve. Le interesa
el concierto, la música o conocer a quien publicó. En vez de un comentario que quizá nadie responda, encuentra:

```
Publicación (pública)  [foto del concierto]   ♥ Me gusta · Ver
Conversación — Sala de esta publicación (abierta)
  Personas que quieren hablar de esta publicación.
  Lucía: ¡Yo estuve ahí!
  Marco: ¿Qué tal estuvo el concierto?
  [Entrar a conversar…]
```

La gente no solo consume: tiene una razón concreta para interactuar. **No hace falta que se conozcan ni que sean contactos:** la
publicación da el primer punto de interés y la sala lo convierte en conversación.

## 4. Cinco reglas
1. **Cada publicación puede tener su propia sala**, no es obligatorio. El autor elige si la abre; también puede crearla después de publicar.
2. **La sala conserva el contexto:** dentro se sigue viendo la foto o el vídeo de origen. Nadie debe sentir que lo mandaron a un grupo sin
   saber de qué se habla.
3. **No exige que todos se conozcan:** cualquiera puede entrar a una sala pública, según las reglas de su creador y los controles de
   seguridad.
4. **Se conservan las reacciones** (aunque no haya comentarios): hay quien quiere decir que le gustó sin entrar a conversar.
5. **La sala puede sobrevivir a la publicación:** hay que definir qué pasa con la conversación si el contenido desaparece o el autor lo
   borra. No tienen por qué desaparecer juntas.

## 5. Tres problemas a resolver antes de programar
| Problema | Propuesta |
|---|---|
| Nadie entra a la sala | Invitación clara; no crear salas vacías sin necesidad. |
| Demasiadas personas hablando | Respuestas a mensajes, moderadores, bloqueo y control del ritmo. |
| Abuso o acoso | Solicitud de entrada opcional, reportes, expulsión y límites para usuarios nuevos. |

- Una sala pública recibe mensajes de **desconocidos**: **no hereda** los permisos de los chats privados de Nexbeat.
- **Camino:** el descubrimiento y las salas públicas globales necesitan distribución por **internet**. La propuesta no las ata a
  Bluetooth; la mensajería cercana sigue aparte. *(Nota de Claude, por el principio «Nexbeat = todos los caminos», CLAUDE.md: al
  diseñarlo, ver si una sala de una publicación hecha cerca, como un concierto, puede ir también por los caminos cercanos. Lo decide
  el dueño.)*

## 6. Segunda pantalla
Se mantiene la idea original de los dos accesos de arriba: **Nexbeat · Estados | Feeds**.
- **Estados:** lo que ya existe: publicaciones de tus contactos, con su navegación actual. **No se cambia.**
- **Feeds:** contenido público de personas que no necesariamente conoces; cada publicación puede llevar a su propia sala.
- Las dos zonas de tap pueden ser discretas, pero **no invisibles**: el usuario debe descubrir que existen.

## 7. Veredicto (de la propuesta)
Idea con potencial. Resuelve dos problemas a la vez:
- encontrar a desconocidos sin saber antes su identificador;
- darle a alguien un motivo para conversar con quien acaba de descubrir.

**Ciclo de crecimiento:** alguien publica → otros lo descubren → entran a la sala → conversan y se conocen → crean nuevas publicaciones
y atraen a más gente.

**División del producto:** Nexbeat tendría una pantalla para hablar con quienes conoces y otra para **conocer a quienes todavía no
conoces**. Es fácil de entender, tiene sentido comercial y amplía la identidad de la app.

**Línea de producto:** *Feeds públicos conectados a salas de conversación individuales por publicación*. No es una copia de Threads ni
otro sistema de grupos.

**Prioridad:** no programarlo ahora. Primero se terminan la estabilidad, la seguridad y la conectividad (PLAN_TOP3). Esta sección merece
diseñarse bien y no volverse otra fuente de problemas.

## 8. Antes de diseñarlo en detalle (pendiente, cuando se descongele)
- [dueño] Qué pasa con la sala si se borra la publicación (regla 5).
- [dueño] Moderación: quién modera, límites para usuarios nuevos, reportes (afecta seguridad y tiendas).
- [dueño] Servidor/relés para el contenido público: costo y privacidad (cifrado y datos de usuarios son decisión del dueño).
- [sin dueño] Revisar el código original en `src/ui/estados_screen.js` y `src/ui/estados_feed.js` para ver qué se reutiliza.
