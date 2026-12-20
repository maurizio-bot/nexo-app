# S #6 / S-2 — Google candado: un guardián solo ya no abre (diseño ≤1 pág., A27 20-12; opción (a) del dueño)

**Causa raíz.** `copia_cripto.entradasBS` envuelve M con HKDF(kb) (`g.kb`), y `bsAbrirCandado` prueba CADA kb por separado. La kb de un guardián
(kb_g = kb ⊕ H(share), deshacible con su propio trozo, fenix_regla.js:149) basta: Google (lee `nexbeat_l`) + UN guardián malicioso = M = cuenta.
El PIN no lo frena (sin PIN o con PIN débil). Competencia: SLIP-39 / Shamir t-de-n (umbral con grupos), Signal SVR (nada abre con un solo factor).

**Cambio.**
1. Secreto nuevo W (32 B aleatorios, no kb: kb sigue siendo solo parte de K de Fénix). `fenix.js:_split`/`_put` reparte W con `ShardCrypto`
   (GF(2^8), 32 B) en n partes, **umbral tw = max(2, t)** (si n ≥ 2). Cada guardián guarda `rec.kw = {i, v}` (hex) junto a rec.kb; la entrega
   usa la MISMA regla de kb: solo `req.direct && !req.net` (nunca por internet; fenix_rec.js:234/508).
2. Candado Google **v4**: `g.kw = { n, t:tw, w }`, w = M cifrada (AES-GCM) con HKDF(W ‖ nx ‖ 'kw'), **AAD = 'v4' ‖ n ‖ t ‖ ep ‖ nx** (tocar cualquiera rompe GCM).
   Con **n = 1** (1 guardián, no hay umbral): la llave es HKDF(W ‖ a2 del PIN): la vía guardián exige además el PIN. a2 sale del MISMO KDF duro que g.pin (Argon2id; el perfil PBKDF2 viejo no arma n=1, como P-21): sin él, la fuerza bruta offline del PIN sería más barata por esta vía; roja (k). La vía propia PIN+Google (g.pin) NO cambia.
3. Abrir: `bsAbrirCandado(info,{ kws:[{i,v}…] })` interpola con `interpAt(pts,0)` ≥ tw partes DISTINTAS (índices únicos 1..255; **i=0 se rechaza**: en GF(2^8) i=0 ES el secreto; repetido = 1) y prueba; con < tw no
   hay llave que probar (nada se descifra). Teléfono nuevo: `r.kws[o]` se llena como r.kbs (solo de cerca) y la UI pasa kws a `restaurarDesdeBS`.
4. **Migración v3→v4 con ROTACIÓN de M (CAMBIOS revisora 10:35 pt.1/5):** la amenaza es OFFLINE (Google + kb_g descifran sin pasar por la app, también las
   versiones viejas de Drive). Por eso el siguiente respaldo (`copiaSync`) genera **M nueva**, re-cifra la cuenta (box bs2 y `wm` del archivo) con ella, la sella en v4
   (g.kw + g.pin con la M nueva) y borra `g.kb` y los trozos viejos. Igual al quitar un guardián o cambiar de época: **M nueva en la época nueva**.
   **Qué queda expuesto (dicho, no oculto):** los blobs v3 ya subidos y sus versiones viejas en Drive abren la M VIEJA = una cuenta tal como estaba en esa fecha
   (chats/llaves de entonces); eso no se puede recoger. Se mitiga rotando también lo que la cuenta tenga de largo plazo cuando el dueño lo decida (se le avisa en
   Ajustes; decisión del dueño: ¿rotar claves de identidad? va por el coordinador). El código solo garantiza: tras la migración nada NUEVO se abre con kb_g.
   Además la app rechaza una v3 de un solo kb si ros tiene ≥2 guardianes (higiene, no protección); con 1 guardián, v3 solo abre con kb+PIN. Guardián viejo sin `kw`:
   se le reparte en el siguiente `_put`; mientras tanto no cuenta para tw (puede dejar la cuenta sin vía-guardián hasta entonces: la vía PIN sigue).

**Amenazas.** Google + 1 guardián → no abre (PoC). Google + t guardianes malos → abre (límite inherente de t-de-n; igual que Fénix mismo). kw repetido/índice
falso → GCM falla. Downgrade a v3 por quien escribe en Google → solo produce un blob que no abre nada nuevo; la app rechaza v3 con ≥2 guardianes.
Guardián borrado/viejo: sus partes dejan de contar al cambiar la época (W se re-reparte en la época nueva; partes de épocas viejas no mezclan: `ep` en `kw`).

**Casos límite (FOCO 10).** app muerta: sin cambio (el reparto va en el _put normal); cola acumulada: kw viaja con el payload de kb; sin red: todo es de cerca (BT);
BT apagado: no hay vía-guardián, queda la PIN; dos caminos a la vez: kw por internet se ignora (como kb).

**Rojas (solo-tests primero).** PoC #6: Google + kb_g de UN guardián (con su share) abre M hoy → debe fallar (copiacandado.js). Hermanos: (a) kw repetido ×t cuenta 1;
(b) partes de épocas distintas no mezclan; (c) guardián borrado no cuenta tras época nueva; (d) v3 de un kb con ≥2 guardianes se rechaza; (e) n=1 sin PIN no abre, con PIN sí;
(f) t−1 partes no abren; t sí; (g) AAD n/t alterado → falla; (h) kw por internet ignorado; (i) la vía PIN+Google sigue igual; (j) migración v3→v4 en copiaSync; (k) n=1: el PIN pasa por Argon2id, con perfil PBKDF2 no se arma; (l) i=0 rechazado; (m) AAD con ep/nx distinto falla; (n) **blob v3 viejo + kb_g abre M_vieja, pero la M de la migración es otra: la cuenta nueva NO abre con él** (roja de rotación).
**CONF pedida:** validador (cripto/caminos) sobre este diseño ANTES del código.
