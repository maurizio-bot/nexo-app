package com.nexo.ble

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import org.json.JSONObject

/**
 * Pasar la cuenta a un teléfono nuevo (ronda 2759, plan del dueño punto 15, opción A).
 * Todo lo de NEXO (archivos "nexo_*" de la app: NEXO ID, identidad y claves, contactos, historial, adjuntos, grupos,
 * Fénix…) y los archivos grandes ya cifrados (nexo_big/) se empaquetan, se cifran con una clave de un
 * solo uso que va en el QR (BigWriter: AES-GCM por trozos) y pasan de teléfono a teléfono por el Wi-Fi (BigNet).
 * P0-1 (07-11): las SESIONES vivas del cifrado (nexo_ratchet.json) se importan VACÍAS (ver sanitizeImport), para que el
 * teléfono viejo y el nuevo nunca cifren con la misma clave de cadena (repetir clave+IV de AES-GCM = catástrofe).
 * El nuevo los guarda con SU cifrado en reposo; el viejo borra los suyos en cuanto el nuevo confirma (así la cuenta
 * nunca queda activa en los dos).
 * Paquete (en claro dentro del cifrado):  "NEXOMOVE1" { [1][nombre][largo 4 bytes][texto UTF-8] | [2][nombre][largo 8][bytes] }* [0]
 * Sin dependencias de Android: se prueba en JVM (AccountMoveTest).
 */
object AccountMove {
    const val MAGIC = "NEXOMOVE1"
    // Auditoría (#11, F8): un archivo de TEXTO (contactos, chat, claves) de NEXO no se acerca a esto; antes el tope era
    // 512 MB y se reservaba de una sola vez (ByteArray + String ≈ 1 GB) → riesgo de OOM al traer la cuenta. Los archivos
    // GRANDES (fotos/vídeos) NO son de texto: van en streaming por trozos (type 2), no entran aquí.
    const val MAX_TEXT_FILE = 64 * 1024 * 1024            // por archivo de texto
    const val MAX_TEXT_TOTAL = 256L * 1024 * 1024         // suma de los de texto (evita un manifiesto malicioso que agote RAM)
    private val NAME = Regex("^nexo_[A-Za-z0-9_.:-]{1,200}$")
    private val BIG_NAME = Regex("^[A-Za-z0-9_-]{1,64}\\.enc$")
    /** Los archivos grandes que van con la cuenta. Una actualización de otro teléfono (F-109) no: allí no sirve. */
    fun grandesQueViajan(dir: File?): List<File> = (dir?.listFiles() ?: emptyArray()).filter { it.isFile && BIG_NAME.matches(it.name) && !UpdPedidos.esId(it.name) }.sortedBy { it.name }

    /** Qué archivos de la carpeta de la app viajan (los propios del teléfono, no: buzón con la app cerrada, mapas de
     *  direcciones Bluetooth, registros de diagnóstico, temporales).
     *  3192 (#87): tampoco la configuración de la escucha de internet sin la app ni las claves del ✓✓ (NetBgSaved: secretos de pareja
     *  de ESTE teléfono): copiarlos dejaría al nuevo escuchando y confirmando con lo de otro; la app del nuevo los escribe al abrirse. */
    fun travels(name: String, skip: Set<String>): Boolean =
        NAME.matches(name) && !name.endsWith(".nxtmp") && name !in skip && !name.startsWith("nexo_diag") && !name.startsWith("nexo_bg_inbox") &&
            !NetBgSaved.isFile(name)

    const val RATCHET_FILE = "nexo_ratchet.json"

    /** P0-1 (07-11, docs/SEGURIDAD_ATAQUE_2026-11-07.md): al TRAER la cuenta, el estado del cifrado NO debe copiarse con
     *  sus SESIONES vivas. El IV de AES-GCM se deriva determinista de la clave de mensaje; si el teléfono viejo sigue
     *  usándose (o dos teléfonos quedan con el mismo estado), las dos partes cifrarían con la MISMA clave de cadena →
     *  se repetiría (clave, IV) = catástrofe. Fénix ya reescribe el ratchet con sessions/seenEk vacíos (fenix.js); el
     *  pase de cuenta no lo hacía. Aquí se vacían `sessions` y `seenEk` y se conservan ik/sign/spks/peers (así el teléfono
     *  nuevo sigue cifrando sin re-kx). Para cualquier otro archivo, el texto pasa igual. Devuelve null SOLO si el ratchet
     *  no es JSON legible → no se escribe (el teléfono nuevo lo regenera entero en ratchetInit). */
    fun sanitizeImport(name: String, txt: String): String? {
        if (name != RATCHET_FILE) return txt
        return try {
            val o = JSONObject(txt)
            o.put("sessions", JSONObject())
            o.put("seenEk", JSONObject())
            o.toString()
        } catch (e: Throwable) { null }
    }

    class Stats { var files = 0; var bigFiles = 0; var bytes = 0L }

    /** Empaqueta: read(nombre) da el texto descifrado (AtRestStore.read). */
    fun export(dir: File, skip: Set<String>, read: (String) -> String?, bigDir: File?, out: OutputStream): Stats {
        val st = Stats()
        val d = DataOutputStream(out)
        d.writeUTF(MAGIC)
        (dir.listFiles() ?: emptyArray()).filter { it.isFile && travels(it.name, skip) }.sortedBy { it.name }.forEach { f ->
            val text = read(f.name) ?: return@forEach
            val b = text.toByteArray(Charsets.UTF_8)
            d.writeByte(1); d.writeUTF(f.name); d.writeInt(b.size); d.write(b)
            st.files++; st.bytes += b.size
        }
        grandesQueViajan(bigDir).forEach { f ->
            d.writeByte(2); d.writeUTF(f.name); d.writeLong(f.length())
            FileInputStream(f).use { it.copyTo(d, 1 shl 16) }
            st.bigFiles++; st.bytes += f.length()
        }
        d.writeByte(0)
        d.flush()
        return st
    }

    /** Desempaqueta: write(nombre, texto) guarda (AtRestStore.write); los archivos grandes se copian tal cual. */
    fun import(input: InputStream, skip: Set<String>, write: (String, String) -> Unit, bigDir: File,
               maxTextFile: Int = MAX_TEXT_FILE, maxTextTotal: Long = MAX_TEXT_TOTAL): Stats {
        val st = Stats()
        var textTotal = 0L
        val d = DataInputStream(input)
        if (d.readUTF() != MAGIC) throw IOException("no es una cuenta de NEXO")
        while (true) {
            when (d.readByte().toInt()) {
                0 -> return st
                1 -> {
                    val name = d.readUTF(); val len = d.readInt()
                    // Topes ANTES de reservar: un len descomunal se rechaza sin pedir memoria (anti-OOM de la auditoría)
                    if (!travels(name, skip) || len < 0 || len > maxTextFile) throw IOException("archivo no válido: $name")
                    textTotal += len
                    if (textTotal > maxTextTotal) throw IOException("cuenta demasiado grande (texto)")
                    val b = ByteArray(len); d.readFully(b)
                    // P0-1: el ratchet se importa con sus sesiones vivas vaciadas (sanitizeImport); null = ilegible → no
                    // escribir (el teléfono nuevo lo regenera). Cualquier otro archivo pasa igual.
                    sanitizeImport(name, String(b, Charsets.UTF_8))?.let { write(name, it) }
                    st.files++; st.bytes += len
                }
                2 -> {
                    val name = d.readUTF(); var left = d.readLong()
                    if (!BIG_NAME.matches(name) || left < 0) throw IOException("archivo grande no válido: $name")
                    bigDir.mkdirs()
                    // Grande 15 E2 (15_i2_hermanos §3): temporal → sync → mover → sync de la carpeta; si falla, el destino viejo queda
                    // entero y sin temporal (antes `copyTo` encima y un corte de luz podía dejar el archivo grande corto)
                    val dest = File(bigDir, name)
                    AtRestStore.replaceSynced(dest) { o ->
                        val buf = ByteArray(1 shl 16)
                        while (left > 0) {
                            val r = d.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                            if (r < 0) throw IOException("cortado en $name")
                            o.write(buf, 0, r); left -= r
                        }
                    }
                    st.bigFiles++; st.bytes += dest.length()
                }
                else -> throw IOException("paquete dañado")
            }
        }
    }

    /** S-D2 (auditoría 23-11): SharedPreferences de NEXO que se borran con la cuenta (PluginMove las vacía con el Context: aquí no
     *  hay Android). Se quedan las del teléfono que no son de la cuenta: el idioma de los avisos (nexo_native_lang) y el plan de
     *  reinicio (nexo_restart). Seguridad 07-12: también la clave del cifrado en reposo (nexo_at_rest; PluginMove borra además su
     *  alias del Keystore con AtRestKey.forget): quien recupere un respaldo del teléfono no puede descifrar restos de la cuenta. */
    val WIPE_PREFS = listOf("nexo_seen_msgs", "nexo_prefs", "nexo_ble_prefs", "nexo_fcm", "nexo_at_rest")
    /** Carpeta de la caché con las copias DESCIFRADAS de lo abierto (archivos del chat y la actualización). */
    const val OPEN_CACHE = "nexo_open"

    /** Lo que había de NEXO en este teléfono fuera (antes de importar en el nuevo, o tras pasarla en el viejo).
     *  3192: también lo guardado para la escucha de internet sin la app (no viaja, pero es de la cuenta: se borra con ella).
     *  S-D2 (auditoría 23-11): TODO archivo «nexo_*» de la carpeta, también los que no viajan (buzón sin la app nexo_bg_inbox,
     *  mapa NEXO ID→dirección Bluetooth —el de `skip`—, registros nexo_diag*, nexo_last_crash, temporales), y con [cacheDir] la
     *  carpeta cache/nexo_open (copias descifradas). `skip` ya no deja nada sin borrar: solo dice lo que no viaja. */
    @Suppress("UNUSED_PARAMETER")
    fun wipe(dir: File, skip: Set<String>, bigDir: File?, cacheDir: File? = null): Int {
        var n = 0
        // S4: también el manifiesto del cifrado en reposo y sus contadores («.nxreposo_*»: son de la cuenta; AtRestKey.forget suelta el ancla)
        (dir.listFiles() ?: emptyArray()).filter { it.isFile && (NAME.matches(it.name) || NetBgSaved.isFile(it.name) || it.name.startsWith(".nxreposo_")) }.forEach { if (it.delete()) n++ }
        bigDir?.listFiles()?.forEach { if (it.delete()) n++ }
        if (cacheDir != null) {
            val open = File(cacheDir, OPEN_CACHE)
            if (open.isDirectory) open.walkBottomUp().forEach { f -> if (f != open) { val wasFile = f.isFile; if (f.delete() && wasFile) n++ } }
        }
        return n
    }
}

/** Escribe en un BigWriter por trozos de 512 KB (para empaquetar sin tener la cuenta entera en memoria). */
class BigWriterStream(private val w: BigWriter) : OutputStream() {
    private val buf = ByteArray(512 * 1024)
    private var n = 0
    override fun write(b: Int) { buf[n++] = b.toByte(); if (n == buf.size) { w.append(buf.copyOf(n), false); n = 0 } }
    override fun write(b: ByteArray, off: Int, len: Int) {
        var o = off; var l = len
        while (l > 0) {
            val k = minOf(l, buf.size - n)
            System.arraycopy(b, o, buf, n, k); n += k; o += k; l -= k
            if (n == buf.size) { w.append(buf.copyOf(n), false); n = 0 }
        }
    }
    override fun close() { w.append(buf.copyOf(n), true); n = 0 }
}
