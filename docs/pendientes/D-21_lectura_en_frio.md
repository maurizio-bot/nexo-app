# D-21: lectura en frío (24-12), sin arreglar. La rama está guardada: no va en ninguna subida (dueño 24-12 20:20 UTC)
Graves (duelo.js salvo que se diga):
1. Retos cruzados: los dos quedan «Esperando a…». Arreglo: gana el gid menor; el otro descarta la suya y manda `si`; «Nueva partida» acepta la invitación viva.
2. Si uno cierra la app a mitad, el otro queda en `juego` sin salida. Arreglo: botón de abandonar que mande `no`; a un gid desconocido con n>1 se contesta `no` una vez.
3. `no` y `si` cruzados: aceptar `no` también en `juego`, sin apuntar resultado.
4. `no` que llega antes que su `inv`: recordar unos pocos gid cancelados.
5. Laberinto: con la pantalla cerrada el mío se congela y el del rival no, y gana quien no juega. Arreglo: pausa para los dos.
Medios: 6 llamada con el juego abierto (no pausa) · 7 la invitación tapa otro juego en vivo · 8 sin tope de invitaciones por contacto y no respeta el silencio ·
9 con la app cerrada no hay aviso y la espera no caduca · 10 un evento perdido atasca la partida.
Leves: 11 `_mios` solo en memoria · 12 el reto que cruza medianoche no se manda · 13 un solo día guardado por contacto (husos).
Prueba duelos.js escrita y NUNCA corrida.
