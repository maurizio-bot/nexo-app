package com.nexo.ble

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import javax.crypto.SecretKey

/**
 * P3·S4 tanda 1 (diseño r2 `docs/diseños_grandes/S4_vault_reposo.md`, APROBADO 15-12 11:44 con a–d): manifiesto de épocas del vault
 * en reposo. PORQUÉ: un NXE2 viejo del mismo nombre copiado encima del nuevo abría (rollback; sin época en el AAD). Ahora cada archivo
 * va en NXE3 con su época en el AAD y el manifiesto (cifrado y autenticado igual, `{nombre: época}`, lápidas `-época`, intentos y KCV)
 * dice cuál es la vigente. La época global G del manifiesto se ancla FUERA del disco, en un alias del Keystore
 * (`nexo_at_rest_g_<G>`, AtRestStore.Book.ancla): un manifiesto restaurado con G < ancla es rollback (todo se niega). Límite dicho tal
 * cual: entre dos anclas (≤ 64 escrituras no críticas desde la última pausa) un rollback del directorio ENTERO no se detecta
 * (Apple SSC lo evita con un contador en el Secure Enclave; KeyMint ROLLBACK_RESISTANCE no está en todos los equipos).
 *
 * Orden (r2 punto 2–3): archivo con época e+1 → [alias G' si toca anclar] → `.bak` → principal → [borrar alias viejo]. Se acepta un
 * archivo con época == manifiesto o == manifiesto+1 (caída entre archivo y manifiesto: se repara), y entre `.bak` y principal manda el
 * que cuadra con el alias (G ≥ ancla) y, si ambos, el de mayor G (condición a). Una caída nunca cuenta como ataque.
 *
 * Varios procesos (app, NetBgHome, BleSinApp) comparten carpeta y Keystore: toda modificación va bajo un cerrojo de archivo
 * (FileChannel.lock, entre procesos) además del cerrojo del proceso.
 */
class AtRestManifiesto(private val dir: File, private val book: () -> AtRestStore.Book, private val keyProvider: () -> SecretKey?) {
    companion object {
        const val NOMBRE = ".nxreposo_manifiesto"
        const val BAK = ".nxreposo_manifiesto.bak"
        const val CERROJO = ".nxreposo_manifiesto.lock"
        /** r2 punto 1: ancla periódica cada 64 escrituras (sube a 256 si `ancla` pasa de 30 ms de media en la APK). */
        const val CADA = 64L
        /** Condición d: tope declarado de lápidas (las más viejas se purgan primero; una purgada vuelve a ser «nombre nuevo, época 1»). */
        @Volatile var TOPE_LAPIDAS = 2000
        // Coste del ancla (condición: medirlo y anotarlo en la primera APK): sale en AtRestStore.syncLinea().
        val anclaN = java.util.concurrent.atomic.AtomicLong(); val anclaTotal = java.util.concurrent.atomic.AtomicLong()
        val anclaMax = java.util.concurrent.atomic.AtomicLong()
        fun anclaLinea(): String { val n = anclaN.get(); return " ancla=$n max=${anclaMax.get()}ms media=${if (n == 0L) 0 else anclaTotal.get() / n}ms" }
    }

    enum class Estado { OK, NUEVO, INCOMPLETO, ROLLBACK }

    class Datos(var g: Long = 0, val f: LinkedHashMap<String, Long> = LinkedHashMap(), val i: HashMap<String, Int> = HashMap(), var kcv: String? = null) {
        fun json(): String {
            val o = org.json.JSONObject(); o.put("G", g)
            val fo = org.json.JSONObject(); f.forEach { (k, v) -> fo.put(k, v) }; o.put("f", fo)
            val io = org.json.JSONObject(); i.forEach { (k, v) -> io.put(k, v) }; o.put("i", io)
            kcv?.let { o.put("kcv", it) }
            // orden de inserción de f (lápidas viejas primero) en una lista aparte: JSONObject no lo garantiza
            o.put("o", org.json.JSONArray(f.keys.toList()))
            return o.toString()
        }
        fun copia() = Datos(g, LinkedHashMap(f), HashMap(i), kcv)
        companion object {
            fun de(s: String): Datos {
                val o = org.json.JSONObject(s); val d = Datos(o.getLong("G"))
                val fo = o.getJSONObject("f"); val orden = o.optJSONArray("o")
                val claves = if (orden != null) (0 until orden.length()).map { orden.getString(it) } else fo.keys().asSequence().toList()
                claves.forEach { k -> if (fo.has(k)) d.f[k] = fo.getLong(k) }
                fo.keys().forEach { k -> if (!d.f.containsKey(k)) d.f[k] = fo.getLong(k) }
                o.optJSONObject("i")?.let { io -> io.keys().forEach { k -> d.i[k] = io.optInt(k, 0) } }
                d.kcv = o.optString("kcv", "").takeIf { it.length == 16 }
                return d
            }
        }
    }

    private class Vista(val firma: String, val datos: Datos, val estado: Estado, val ancla: Long)
    @Volatile private var cache: Vista? = null

    /** Cada publicación es un rename atómico = inodo nuevo (fileKey): con fecha y tamaño iguales al ms, el inodo cambia igual. */
    private fun firma(): String = listOf(NOMBRE, BAK).joinToString("|") { n -> try {
        val a = java.nio.file.Files.readAttributes(File(dir, n).toPath(), java.nio.file.attribute.BasicFileAttributes::class.java)
        "${a.fileKey()}:${a.lastModifiedTime().toMillis()}:${a.size()}" } catch (e: Throwable) { "-" } }

    private fun abrir(key: SecretKey, n: String): Datos? = try {
        val f = File(dir, n)
        if (!f.exists()) null else {
            val b = f.readBytes()
            val d = Datos.de(String(AtRestStore.decryptV3(key, NOMBRE, b), Charsets.UTF_8))
            if (AtRestStore.epocaDe(b) != d.g) null else d // la época del sobre = G de dentro (un .bak de otro G no se cuela)
        }
    } catch (e: Throwable) { null }

    /** Estado actual (cacheado por fecha+tamaño de los dos archivos). Lanza IOException si el Keystore no responde (falla cerrado). */
    fun vista(): Triple<Datos, Estado, Long> {
        var key = keyProvider() ?: throw IOException("cifrado no disponible")
        val fi = firma()
        cache?.let { if (it.firma == fi) return Triple(it.datos, it.estado, it.ancla) }
        val anclas = try { book().anclas() } catch (e: Throwable) { throw IOException("REPOSO ancla ilegible: ${e.javaClass.simpleName}") }
        val ancla = anclas.maxOrNull() ?: 0L
        var p = abrir(key, NOMBRE); var b = abrir(key, BAK)
        if (p == null || b == null) keyProvider()?.let { k2 -> if (k2 !== key) { key = k2; p = abrir(key, NOMBRE); b = abrir(key, BAK) } } // V-2b: cambió la clave entre medias
        // r2 punto 2 + validador v1 (13:10): con DOS o más alias vivos hubo una caída entre crear el alias G' y publicar G' (el viejo aún no
        // se soltó): vale G ≥ el segundo mayor (el manifiesto puede ir varias escrituras no críticas por delante del alias viejo). Con UNO
        // solo, G ≥ ancla; menos es un manifiesto restaurado (rollback).
        val orden = anclas.sortedDescending()
        val piso = if (orden.size >= 2) orden[1] else ancla
        val validos = listOfNotNull(p, b).filter { it.g >= piso }
        val hay = File(dir, NOMBRE).exists() || File(dir, BAK).exists()
        val v3 = try { book().v3() } catch (e: Throwable) { true }
        val (d, e) = when {
            validos.isNotEmpty() -> validos.maxByOrNull { it.g }!! to Estado.OK
            listOfNotNull(p, b).isNotEmpty() -> Datos(ancla) to Estado.ROLLBACK      // abre pero G < ancla: restaurado
            !hay && ancla == 0L && !v3 -> Datos(0) to Estado.NUEVO                    // primera vez
            // sin manifiesto NI ningún NXE3 en la carpeta (cuenta borrada con AccountMove.wipe): nada que proteger de una vuelta atrás
            // (NXE2/NXE1/claro plantados los niegan v3/v2/cerrado); se sigue desde la G anclada
            !hay && !hayNxe3() -> Datos(ancla) to Estado.NUEVO
            else -> Datos(ancla) to Estado.INCOMPLETO                                 // r2 punto 4: ni principal ni .bak válidos
        }
        cache = Vista(fi, d, e, ancla)
        return Triple(d, e, ancla)
    }

    private fun hayNxe3(): Boolean = (dir.listFiles() ?: emptyArray()).any { f -> f.isFile && !f.name.startsWith(NOMBRE) && try {
        val h = ByteArray(25); val n = f.inputStream().use { it.read(h) }; n == 25 && AtRestStore.isV3(h) } catch (e: Throwable) { false } }

    /** Fuerza releer el manifiesto (otro proceso pudo publicar con fecha y tamaño iguales). */
    fun olvidar() { cache = null }

    fun estado(): Estado = try { vista().second } catch (e: IOException) { Estado.INCOMPLETO }

    /** Cerrojo del proceso + de archivo (entre procesos). */
    private fun <T> cerrado(bloque: () -> T): T = synchronized(AtRestStore.fileLock(File(dir, CERROJO))) {
        RandomAccessFile(File(dir, CERROJO), "rw").use { raf -> raf.channel.lock().use { bloque() } }
    }

    /** V-2b: un borrado que se cortó entre la lápida y el archivo se acaba aquí (read() ya no lo lee). [epoca] abre el archivo y da su época. */
    fun acabarBorrado(name: String, epoca: () -> Long): Boolean = (vista().first.f[name] ?: 0L).let { it < 0 && vista().second == Estado.OK } && cerrado {
        cache = null; val m = vista().first.f[name] ?: 0L
        m < 0 && epoca() <= -m && File(dir, name).delete()
    }
    /** V-2b: nada escribe ni borra mientras corre [f]. */
    fun parado(f: () -> Unit) = cerrado { f() }
    /** V-2b: las DOS copias se abren con [k] (la clave que va a quedar sola). */
    fun comprobar(k: SecretKey) { for (n in listOf(NOMBRE, BAK)) if (abrir(k, n) == null) throw IOException("manifiesto: una copia no abre con la clave nueva") }

    private fun escribible(): Pair<Datos, Long> {
        cache = null
        val (d, e, ancla) = vista()
        when (e) {
            Estado.ROLLBACK -> throw IOException("REPOSO rollback del manifiesto: no se escribe")
            Estado.INCOMPLETO -> throw IOException("REPOSO datos protegidos incompletos: no se escribe")
            else -> {
                // caída entre alias y manifiesto: el alias huérfano (> G) se suelta para que las escrituras siguientes cuadren
                if (d.g < ancla) { book().soltarAnclas(d.g); cache = null; return d.copia() to d.g }
                return d.copia() to ancla
            }
        }
    }

    private fun publicar(d: Datos, ancla: Long, anclar: Boolean) {
        val key = keyProvider() ?: throw IOException("cifrado no disponible")
        val nuevaAncla = anclar || d.g - ancla >= CADA
        if (nuevaAncla) {
            val t0 = System.nanoTime()
            book().setAncla(d.g) // r2 punto 2: el alias G' ANTES de publicar el manifiesto G'
            val ms = (System.nanoTime() - t0) / 1_000_000
            anclaN.incrementAndGet(); anclaTotal.addAndGet(ms); anclaMax.accumulateAndGet(ms) { a, b -> maxOf(a, b) }
        }
        val bytes = AtRestStore.encryptV3(key, NOMBRE, d.json().toByteArray(Charsets.UTF_8), d.g)
        for (n in listOf(BAK, NOMBRE)) { // .bak primero (r2 punto 4)
            val f = File(dir, n); val tmp = AtRestStore.tmpFor(f)
            try { AtRestStore.writeSyncedFile(tmp, bytes); AtRestStore.moveSynced(tmp, f) } finally { tmp.delete() }
        }
        cache = null
        if (nuevaAncla) try { book().soltarAnclas(d.g) } catch (e: Throwable) { } // el viejo, tras el fsync del manifiesto
    }

    /** Escritura de un archivo: [escribe] recibe la época nueva y deja el archivo en disco; luego se publica el manifiesto. */
    fun escribir(name: String, critico: Boolean, si: () -> Boolean = { true }, escribe: (Long) -> Unit): Unit = cerrado {
        if (!si()) return@cerrado
        val (d, ancla) = escribible()
        val e = Math.abs(d.f[name] ?: 0L) + 1
        escribe(e)
        d.f.remove(name); d.f[name] = e; d.g++
        publicar(d, ancla, critico)
    }

    /** Borrado legítimo (r2 punto 5): primero la lápida, luego [borra] (una caída deja la lápida y el archivo: se niega, no se pierde nada vivo). */
    fun borrar(name: String, borra: () -> Boolean): Boolean = cerrado {
        val (d, ancla) = escribible()
        val e = d.f[name]
        if (e != null && e > 0) {
            d.f.remove(name); d.f[name] = -e; d.g++
            var lap = d.f.entries.count { it.value < 0 }
            val it = d.f.entries.iterator()
            while (lap > TOPE_LAPIDAS && it.hasNext()) { if (it.next().value < 0) { it.remove(); lap-- } }
            publicar(d, ancla, true)
        }
        borra()
    }

    /** Ancla fuera de turno (onPause/onStop, r2 punto 1). */
    fun anclar() { try { cerrado { val (d, ancla) = escribible(); if (d.g > ancla) { val t0 = System.nanoTime(); book().setAncla(d.g)
        val ms = (System.nanoTime() - t0) / 1_000_000; anclaN.incrementAndGet(); anclaTotal.addAndGet(ms); anclaMax.accumulateAndGet(ms) { a, b -> maxOf(a, b) }
        book().soltarAnclas(d.g) } } } catch (e: Throwable) { } }

    /** Contadores autenticados (r2 punto 3 y 7: el de intentos siempre anclado). */
    fun guardarContadores(intentos: Map<String, Int>?, kcv: String?) = cerrado {
        val (d, ancla) = escribible()
        if (intentos != null) { d.i.clear(); d.i.putAll(intentos) }
        if (kcv != null) d.kcv = kcv
        d.g++
        publicar(d, ancla, intentos != null)
    }

    /** Resultado de comprobar la época de un NXE3 leído. */
    enum class Veredicto { VALE, REPARAR, VIEJO }
    fun veredicto(name: String, e: Long): Veredicto {
        val (d, est, _) = vista()
        if (est == Estado.ROLLBACK) throw IOException("REPOSO rollback del manifiesto: $name no se lee")
        if (est == Estado.INCOMPLETO) return Veredicto.VALE // r2 punto 4: lectura para exportar lo que autentica (no se escribe)
        val m = d.f[name] ?: return if (e == 1L) Veredicto.REPARAR else Veredicto.VIEJO
        if (m < 0) return if (e == -m + 1) Veredicto.REPARAR else Veredicto.VIEJO // bajo lápida: solo la recreación a medias
        return when (e) { m -> Veredicto.VALE; m + 1 -> Veredicto.REPARAR; else -> Veredicto.VIEJO }
    }

    /** Caída entre archivo y manifiesto: el manifiesto pasa a la época del archivo (bajo cerrojo, si sigue haciendo falta). */
    fun reparar(name: String, e: Long) { try { cerrado { val (d, ancla) = escribible(); val m = d.f[name]
        if (m == null || (m < 0 && e == -m + 1) || e == m + 1) { d.f.remove(name); d.f[name] = e; d.g++; publicar(d, ancla, false) } } } catch (x: Throwable) { } }

    /** ¿El manifiesto conoce este archivo como vivo? (r2 punto 5: falta = REPOSO_FALTA, no «vacío»). */
    /** S5 resto: NO_SE = manifiesto ilegible, vuelto atrás o ancla ilegible (no se sabe qué estaba vivo). NUEVO = nada vivo. */
    enum class Vivo { SI, NO, NO_SE }
    fun vivo(name: String): Vivo = try { val (d, est, _) = vista()
        when (est) { Estado.OK -> if ((d.f[name] ?: 0L) > 0) Vivo.SI else Vivo.NO; Estado.NUEVO -> Vivo.NO; else -> Vivo.NO_SE } } catch (e: IOException) { Vivo.NO_SE }
    fun epoca(name: String): Long? = try { vista().first.f[name] } catch (e: IOException) { null }
    fun intentos(): Map<String, Int> = try { vista().first.i } catch (e: IOException) { emptyMap() }
    fun kcv(): String? = try { vista().first.kcv } catch (e: IOException) { null }
}
