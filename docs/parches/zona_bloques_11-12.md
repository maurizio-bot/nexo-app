# Tiempos entre APK: zona por BLOQUES y nada de APK sin la app — medido 11-12 (revisora)

**Estado:** PARCHE listo (`docs/parches/zona_bloques_11-12.patch`, aplica limpio sobre origin/NEXOCHAT, comprobado con
`git apply --check`). Toca archivos de los bloqueos (B5: `prepush.js`, `subir.js`, `gancho_stop.js`): **lo aplica la sesión de trabajo
en modo «Default»**, con el dueño aprobando en pantalla. Orden del dueño (11-12): «resuelve los impedimentos desde la raíz».
Sustituye a `zona_acotar_11-12.md` (aplica su propuesta 1, la robusta; la 2, el tope, no hace falta).

## Medido (CI desde el 10-12)
| Tramo | Tiempo | ¿Bien? |
|---|---|---|
| CI de `rev/*` | 37–42 min | sí |
| verde → `publicar` → APK | 1–5 min (una vez 76 min, 10-12 17:18→18:34) | sí |
| Entre APK | 1 h 36 – 3 h 53; 4 de 12 pasan de 3 h (3274, 3285, 3294, 3299) | **no** |
| **Antes de mandar a revisión** | zona local de 2–2,5 h (deslizar: 337 de 556 pruebas, 61 en 26 min) | **no: es la causa** |

Causas:
1. **La zona elige ~300 pruebas por UNA línea.** El mapa de cobertura es por FUNCIÓN y el 25 % de las funciones las ejecuta más de la
   mitad de las pruebas. Deslizar cambió una línea dentro de `_handleSessionSync`: la ejecutan 295 pruebas, aunque la línea solo corre
   en un caso raro.
2. **Paquetes sin cambios de la app iban por `rev/*` y sacaban APK.** #3300 y #3301 ocuparon el carril de revisión ~40 min cada uno,
   y #3301 sacó la APK 3302 sin nada de la app (dueño 11-12: «no tenía que salir»). Causa: `noEsApp` de `subir.js` contaba
   `.gitignore` y `NOVEDADES.md` como app, y `revisar` no frenaba un paquete sin app.
3. **Una zona cortada o relanzada empezaba de cero** (lo reportó el ejecutor). La caché de verdes solo se guardaba al terminar.
4. **Inestables conocidas en la zona.** `ci.js` ya repite sola la que falla (pasa → «≈ INESTABLE», cuenta verde; falla dos veces →
   «✗✗», roja). Pero la caché la apuntaba como **roja 7 días**: salía primera en cada zona y nunca se saltaba.
5. **El gancho de cierre (B4) frenaba cada turno** con «código sin commit» mientras la zona corría en fondo. Ese código es justo el
   que la zona prueba, y el commit sigue negado hasta que selle (B1).

## Qué cambia (cada punto con su prueba; ninguna comprobación se afloja)
1. **Mapa v2 por sentencia** (`cobertura_hook.js`, `cobertura_mapa.js`, `zona_mapa.js`):
   - V8 mide bloques (`detailed: true`, sigue binario). Cada función guarda los trozos que no corrieron, intersectados entre tomas.
   - El mapa guarda, por prueba, las sentencias que NO corrieron (rangos «3-5,9») y una **firma** por archivo: cuántas sentencias
     tiene cada función. Webpack no añade ni quita sentencias; `--revisa` lo comprueba.
   - La zona toma la sentencia del cambio. En una línea, la más externa que empieza ahí (la cabecera de un `if` es el `if` entero).
     En una inserción, el hueco: la sentencia más interna que lo abarca. Se eligen las pruebas que la ejecutaron.
   - Si la firma no coincide, el mapa es v1 o el punto está en el nivel superior, la zona se comporta como hoy.
   - Arreglo de paso: la envoltura de un módulo contaba como «su primera función ejecutada». Ahora es su nivel superior (-1).
2. **`es_app.js` = regla única de «qué entra en la APK»**: `NOVEDADES.md`, `.gitignore`, `.gitattributes` y `.editorconfig` ya no
   cuentan como app. `subir.js revisar` **se niega** si la rama no toca la app: «solo herramientas/docs: commit [skip ci] y push
   directo a NEXOCHAT, sin APK (B27)». `publicar` usa la misma regla.
3. **Caché al momento** (`prepush.js` + `ZM.apuntaLinea`): cada ✓ se guarda en cuanto sale. Sin mapa, la clave es
   `arbol:<huella del código>` + la prueba.
4. **Inestable que pasa sola**: no es roja nueva ni verde (se repite la próxima vez), y queda una nota. Si falla dos veces (✗✗),
   roja. Nada se marca inestable sin medir: lo mide `ci.js` al repetirla sola.
5. **`gancho_stop.js`**: con una `zona.js` viva en esa carpeta (pid y cwd sacados de `/proc`), el código sin commit no frena el
   cierre; lo dice en una línea (`systemMessage`). B22 («Nunca parado», 20 min sin trabajo) sigue igual.

## Medidas
- `zonamapa.test.js`: **roja antes 9/22** (con el código de NEXOCHAT) → **verde 22/22**.
- Caso deslizar (mapa sintético con su forma: 300 pruebas ejecutan la función, 5 toman el `if` raro):
  - línea dentro del `if`: **300 → 5**;
  - línea nueva dentro del `if`: 300 → 5;
  - condición del `if`, `return` o cuerpo: siguen las 300, como debe ser.
- De punta a punta con V8 real (gancho → mapa → zona, 3 procesos y 2 pruebas): la línea del `if` elige solo la prueba que lo tomó, y
  la firma de src coincide con la del mapa.

## Riesgos
- Bloques en el CI: algo más de tiempo de prueba y un mapa más grande. Se miden en el primer CI.
- Si en algún archivo el bundle y src no tienen las mismas sentencias, ese archivo vuelve solo a «por función» (`--revisa` lo avisa).
- Una línea en un bloque que ninguna prueba corre no elige pruebas del mapa. Quedan las nuevas, la prueba cambiada y 4 contrapruebas
  al azar, y el CI de `rev/*` corre TODAS igual.

## Orden de aplicación (sesión de trabajo, modo «Default»)
1. `git apply docs/parches/zona_bloques_11-12.patch`.
2. Correr `node tests/sim/zonamapa.test.js` y `node tests/sim/ganchos.test.js`. Este último no se pudo correr aquí: B5 frena hasta
   copiar `gancho_stop.js`.
3. Son solo herramientas: commit `[skip ci]` y push directo a NEXOCHAT, sin APK (B27, con permiso B5). El mapa v2 sale en el
   siguiente CI con código de la app.
4. Validar en el primer CI completo:
   - el mapa sale `version: 2` con `noejec`;
   - `cobertura_mapa.js --revisa` sin avisos «≈»;
   - el tiempo de la batería no sube más de ~10 %;
   - en la siguiente zona con un cambio dentro de un `if`, menos pruebas elegidas.
