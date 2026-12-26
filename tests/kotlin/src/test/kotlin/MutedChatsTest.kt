import com.nexo.ble.SobreOculto
import com.nexo.ble.AtRestStore
import com.nexo.ble.BgInbox
import com.nexo.ble.MutedChats
import com.nexo.ble.NetBg
import com.nexo.ble.NetBgSaved
import com.nexo.ble.NetBgSaved.Notice
import org.json.JSONArray
import java.io.File
import java.io.IOException
import com.nexo.ble.AvisoBotones
import java.nio.file.Files
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import kotlin.test.*

/**
 * 3219 (dueño 17-11, funciones de WhatsApp dentro del chat): chats y grupos SILENCIADOS con la app cerrada o congelada. La app da la
 * lista con el fin de cada uno (setMutedChats); el aviso nativo de un mensaje de ese chat se calla — por Bluetooth (closedReceive →
 * notifyMessage / notifyOnly, la misma clasificación BgInbox) y por internet (NetBgHome.notifyMessage → NetBgSaved.notice) —, pero las
 * LLAMADAS suenan igual. Se guarda cifrada (AtRestStore) para la escucha de internet sin la app, que la lee la primera vez.
 */
class MutedChatsTest {
    private val A = "nxaaaaaaaa"; private val B = "nxbbbbbbbb"; private val G = "gr12345678"
    private val now = 1_700_000_000_000L
    private val h8 = 8 * 3600_000L
    private fun key(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private val dirs = mutableListOf<File>()
    private fun tmp(): File = Files.createTempDirectory("nexo-mute").toFile().also { dirs.add(it) }
    @AfterTest fun limpiar() { dirs.forEach { try { it.deleteRecursively() } catch (e: Exception) { } }; dirs.clear(); MutedChats.clear() }
    private fun app(vararg p: Pair<String, Long>) = JSONArray(p.map { org.json.JSONObject().put("id", it.first).put("until", it.second) })

    // Un mensaje 1-a-1 de A que llega con la app CERRADA (el mismo sobre que clasifica closedReceive)
    private fun chatFrom(nx: String, extra: String = "") = """{"v":1,"type":"chat","from":"${nx.uppercase()}","to":"","ts":1,"seq":3,"msgId":"msg_1","payload":{"text":"E2:abc"},"ss":1,"nt":1$extra}"""
    // La decisión de closedReceive/backgroundNotify: notifyMessage y notifyOnly preguntan esto (PluginBackground.mutedNotice)
    private fun calla(info: BgInbox.Info, groupKnown: Boolean, t: Long = now) = MutedChats.silences(info.call || info.what == "call", info.from, info.group, groupKnown, t)

    // (a) Lo que manda la app: ids de chat válidos, «siempre» = 0, sin los ya vencidos ni lo que no es un chat
    @Test fun loQueMandaLaApp() {
        val m = MutedChats.fromApp(app(A to now + h8, G to 0L, "NXCCCCCCCC" to now + 1, B to now - 1, "nx123" to 0L, "<script>" to 0L, "nxdddddddd" to -5L), now)
        assertEquals(mapOf(A to now + h8, G to 0L, "nxcccccccc" to now + 1), m, "válidos (en minúsculas), sin vencidos ni ids raros")
        assertTrue(MutedChats.fromApp(null, now).isEmpty())
        val muchos = JSONArray((0 until 900).map { org.json.JSONObject().put("id", "nx" + it.toString().padStart(8, '0')).put("until", 0) })
        assertEquals(MutedChats.MAX, MutedChats.fromApp(muchos, now).size, "como mucho MAX")
    }

    // (b) 8 horas / 1 semana vencen solas; «siempre» no
    @Test fun venceSola() {
        MutedChats.set(MutedChats.fromApp(app(A to now + h8, G to 0L), now))
        assertTrue(MutedChats.isMuted(A, now)); assertTrue(MutedChats.isMuted("NXAAAAAAAA", now + h8 - 1))
        assertFalse(MutedChats.isMuted(A, now + h8), "pasadas las 8 horas vuelve a avisar")
        assertTrue(MutedChats.isMuted(G, now + 10 * 365 * 24 * 3600_000L), "siempre")
        assertFalse(MutedChats.isMuted(B, now))
    }

    // (c) Silenciado → SIN aviso con la app cerrada (Bluetooth: la clasificación de BgInbox y la decisión del aviso); la llamada suena
    @Test fun silenciadoSinAvisoConLaAppCerrada() {
        MutedChats.set(MutedChats.fromApp(app(A to now + h8), now))
        val msg = BgInbox.classify(chatFrom(A))
        assertEquals(BgInbox.Kind.MESSAGE, msg.kind); assertEquals(A, msg.from)
        assertTrue(calla(msg, false), "mensaje de A silenciado: sin «Mensaje nuevo»")
        assertFalse(calla(BgInbox.classify(chatFrom(B)), false), "B no está silenciado: avisa")
        com.nexo.ble.SobreOculto.llamadas.clear() // el freno de llamadas es del proceso: otra prueba pudo usarlo antes
        val llamada = BgInbox.classify(chatFrom(A, ",\"cl\":1"))
        assertTrue(llamada.call); assertFalse(calla(llamada, false), "la LLAMADA de A suena aunque esté silenciado")
        val trozo = BgInbox.classify("""{"v":2,"t":"f","m":"f1","i":0,"n":9,"d":"x","fr":"NXAAAAAAAA","tp":"image","k":"a"}""")
        assertEquals(BgInbox.Kind.NOTIFY_ONLY, trozo.kind); assertTrue(calla(trozo, false), "una foto de A (primer trozo): sin aviso")
        com.nexo.ble.SobreOculto.llamadas.clear() // A no tiene clave aquí: sin el freno de la llamada anterior
        val trozoLlamada = BgInbox.classify("""{"v":2,"t":"c","m":"cs1","i":0,"n":3,"d":"x","fr":"NXAAAAAAAA","cl":1,"k":"a"}""")
        assertEquals("call", trozoLlamada.what); assertFalse(calla(trozoLlamada, false), "oferta de llamada troceada: suena")
        assertFalse(calla(msg, false, now + h8), "vencido: vuelve a avisar")
        MutedChats.set(emptyMap())
        assertFalse(calla(msg, false), "«Activar sonido»: avisa")
    }

    // (d) Grupos: el aviso sale en el grupo si se conoce su nombre → manda el silencio del GRUPO (no el de quien escribe)
    @Test fun grupos() {
        val enGrupo = BgInbox.classify(chatFrom(A, ",\"g\":\"$G\""))
        assertEquals(G, enGrupo.group)
        MutedChats.set(MutedChats.fromApp(app(G to 0L), now))
        assertTrue(calla(enGrupo, true), "grupo silenciado: sin aviso")
        assertFalse(calla(BgInbox.classify(chatFrom(A)), false), "el 1-a-1 de A sigue avisando")
        MutedChats.set(MutedChats.fromApp(app(A to 0L), now))
        assertFalse(calla(enGrupo, true), "A silenciado no calla un grupo que no lo está (como WhatsApp)")
        assertTrue(calla(enGrupo, false), "sin el nombre del grupo el aviso sale en el chat de A: callado")
    }

    // (e) Internet (NetBgHome.notifyMessage): MUTED sin aviso; la llamada (CALL) va antes y suena
    @Test fun internet() {
        assertEquals(Notice.MUTED, NetBgSaved.notice(false, false, false, false, true))
        assertEquals(Notice.MUTED, NetBgSaved.notice(false, false, false, true, true), "grupo silenciado")
        assertEquals(Notice.CALL, NetBgSaved.notice(true, false, false, false, true), "la llamada suena aunque esté silenciado")
        assertEquals(Notice.OLD, NetBgSaved.notice(false, true, false, false, true))
        assertEquals(Notice.CHAT, NetBgSaved.notice(false, false, false, false), "sin silencio, como siempre (llamada de antes, sin el parámetro)")
        MutedChats.set(MutedChats.fromApp(app(A to now + h8), now))
        assertTrue(MutedChats.silences(false, A, "", false, now)); assertFalse(MutedChats.silences(true, A, "", false, now))
    }

    // (f) Guardado CIFRADO; la escucha sin la app (proceso nuevo) lo lee la primera vez (ensureLoaded); sin archivo: nadie silenciado;
    // un error de lectura (Keystore) no lo da por sabido
    @Test fun guardadoCifradoYSinLaApp() {
        val d = tmp(); val k = key()
        val st = AtRestStore(d) { k }; val w = NetBgSaved.Writer()
        val m = MutedChats.fromApp(app(A to now + h8, G to 0L), now)
        assertTrue(MutedChats.save(st, w, m)); assertFalse(MutedChats.save(st, w, m), "igual: no se reescribe")
        assertTrue(NetBgSaved.isFile(MutedChats.FILE), "como la config de NetBg: no viaja al pasar la cuenta y se borra con ella")
        val f = File(d, MutedChats.FILE)
        assertTrue(AtRestStore.isEncrypted(f.readBytes()), "cifrado en disco")
        val raw = String(f.readBytes(), Charsets.ISO_8859_1)
        for (s in listOf(A, G, "until")) assertFalse(raw.contains(s), "«$s» no está en claro")
        // proceso nuevo, sin la app
        MutedChats.clear(); assertFalse(MutedChats.loaded)
        MutedChats.ensureLoaded({ throw IOException("Keystore no disponible") }, now)
        assertFalse(MutedChats.loaded, "error al leer: se vuelve a intentar")
        MutedChats.ensureLoaded({ AtRestStore(d) { k }.read(MutedChats.FILE) }, now)
        assertTrue(MutedChats.loaded); assertEquals(m, MutedChats.all())
        assertTrue(calla(BgInbox.classify(chatFrom(A)), false), "sin la app también se calla")
        MutedChats.ensureLoaded({ error("no debe volver a leer") }, now)
        // vencidos al leer: fuera
        MutedChats.clear(); MutedChats.ensureLoaded({ AtRestStore(d) { k }.read(MutedChats.FILE) }, now + h8 + 1)
        assertEquals(mapOf(G to 0L), MutedChats.all())
        // sin archivo: nadie silenciado (y ya no se vuelve a leer en cada aviso)
        MutedChats.clear(); MutedChats.ensureLoaded({ AtRestStore(tmp()) { k }.read(MutedChats.FILE) }, now)
        assertTrue(MutedChats.loaded); assertTrue(MutedChats.all().isEmpty())
        assertNull(MutedChats.from("no es json", now)); assertNull(MutedChats.from("{" + "[".repeat(5000), now))
    }

    // (g) D-1: una mención avisa aunque el grupo esté silenciado, salvo que se haya apagado en ese grupo, sea una invitación sin aceptar
    // (la app lo da apagado) o la escriba un bloqueado; y se recuerda sin la app
    @Test fun mencionEnGrupoSilenciado() {
        MutedChats.clear(); MutedChats.set(MutedChats.fromApp(app(A to 0L, G to 0L), now))
        assertTrue(MutedChats.avisaMencion(A, G)); assertFalse(MutedChats.avisaMencion(A, ""), "solo en un grupo")
        MutedChats.setSinMn(MutedChats.gruposFromApp(JSONArray(listOf(G.uppercase(), "raro", A))))
        assertFalse(MutedChats.avisaMencion(A, G), "apagada en ese grupo")
        val d = tmp(); val k = key()
        MutedChats.save(AtRestStore(d) { k }, NetBgSaved.Writer(), MutedChats.all()); MutedChats.clear()
        MutedChats.ensureLoaded({ AtRestStore(d) { k }.read(MutedChats.FILE) }, now)
        assertFalse(MutedChats.avisaMencion(A, G), "sin la app sigue apagada")
        MutedChats.setSinMn(emptySet()); assertTrue(MutedChats.avisaMencion(A, G))
        MutedChats.set(MutedChats.all(), setOf(A)); assertFalse(MutedChats.avisaMencion(A, G), "de un bloqueado")
        MutedChats.clear()
    }

    // D-11: la llamada de un grupo oculto se conoce por la marca de su id, y solo con la clave de quien llama (gemelo: ble_send._idLlamadaGrupo)
    @Test fun grupoDeLlamada() {
        val k = ByteArray(32) { it.toByte() }; val mac = java.util.Base64.getDecoder().decode(NetBg.ackMac(k, "gcall|a1b2c3|$G"))
        val id = "gcsa1b2c3" + mac.take(3).joinToString("") { "%02x".format(it) }
        MutedChats.clear(); assertEquals("", MutedChats.grupoDeLlamada(id, k), "sin ocultos")
        MutedChats.setOcultos(mapOf(A to false, G to false), emptySet())
        assertEquals(G, MutedChats.grupoDeLlamada(id, k)); assertEquals("", MutedChats.grupoDeLlamada(id, ByteArray(32)), "otra clave")
        assertEquals("", MutedChats.grupoDeLlamada(id, null)); assertEquals("", MutedChats.grupoDeLlamada("gcsa1b2c4" + id.takeLast(6), k)); assertEquals("", MutedChats.grupoDeLlamada("cs" + id.drop(3), k))
        // uno mío que no está oculto también se reconoce, y entonces manda el grupo: suena aunque quien llame (A) esté oculto
        val o = "gr00000009"; val m2 = java.util.Base64.getDecoder().decode(NetBg.ackMac(k, "gcall|a1b2c3|$o")).take(3).joinToString("") { "%02x".format(it) }
        assertEquals(o, MutedChats.grupoDeLlamada("gcsa1b2c3$m2", k, setOf("nx00000001", o))); assertEquals("", MutedChats.grupoDeLlamada("gcsa1b2c3$m2", k))
        assertEquals("", MutedChats.mandaLlamada(A, o, true)); assertEquals(G, MutedChats.mandaLlamada(B, G, true)); assertEquals(A, MutedChats.mandaLlamada(A, "", false))
        assertEquals(A, MutedChats.mandaLlamada(A, o, false), "de un grupo que no es mío no se fía")
        MutedChats.clear()
    }

    // D-11, parte 2: los ocultos callan siempre salvo abiertos Y con la app a la vista; se recuerdan sin la app (abiertos, no) y se olvidan con la cuenta
    @Test fun ocultos() {
        fun oc(vararg p: Pair<String, Boolean>) = JSONArray(p.map { org.json.JSONObject().put("id", it.first).put("vib", it.second) })
        MutedChats.clear(); assertFalse(MutedChats.ocultoCallado(A, false))
        MutedChats.setOcultos(MutedChats.ocultosFromApp(oc(A.uppercase() to false, G to true, "raro" to true)), MutedChats.gruposYPersonas(JSONArray(listOf(A, "x"))))
        assertTrue(MutedChats.ocultoCallado(A, false), "abierto, pero la app no está a la vista"); assertFalse(MutedChats.ocultoCallado(A.uppercase(), true), "abierto y a la vista")
        assertTrue(MutedChats.ocultoCallado(G, true), "cerrado"); assertFalse(MutedChats.ocultoCallado(B, false), "no es oculto"); assertFalse(MutedChats.ocultoCallado("", false))
        assertTrue(MutedChats.ocultoVibra(G)); assertFalse(MutedChats.ocultoVibra(A))
        assertEquals("", MutedChats.firma(A, "Secreta"), "en el aviso de un grupo a la vista, sin su nombre"); assertEquals("Ana: ", MutedChats.firma(B, "Ana"))
        val d = tmp(); val k = key()
        MutedChats.save(AtRestStore(d) { k }, NetBgSaved.Writer(), MutedChats.all()); MutedChats.clear(); assertFalse(MutedChats.ocultoCallado(G, false))
        MutedChats.ensureLoaded({ AtRestStore(d) { k }.read(MutedChats.FILE) }, now)
        assertTrue(MutedChats.ocultoCallado(G, false)); assertTrue(MutedChats.ocultoVibra(G)); assertTrue(MutedChats.ocultoCallado(A, true), "abierto no se guarda")
        MutedChats.clear()
    }

    // D-11: la llamada de un grupo OCULTO tampoco suena si quien llama está en el grupo pero no es contacto mío
    @Test fun llamadaDeGrupoOcultoDeQuienNoEsContacto() {
        val k = ByteArray(32) { 5 }; val azar = "a1b2c3"
        SobreOculto.olvida(); SobreOculto.pon(emptyMap(), mapOf(B to SobreOculto.Miembro(k, setOf(G))))
        MutedChats.clear(); MutedChats.setOcultos(mapOf(G to false), emptySet())
        val marca = java.util.Base64.getDecoder().decode(NetBg.ackMac(k, "gcall|$azar|$G")).take(3).joinToString("") { "%02x".format(it) }
        val g = MutedChats.grupoDeLlamada("gcs$azar$marca", SobreOculto.claveDe(B.uppercase()))
        assertEquals(G, g); assertTrue(MutedChats.ocultoCallado(MutedChats.mandaLlamada(B, g, true), false))
        SobreOculto.olvida(); MutedChats.clear()
    }

    // F-196: «Silenciar» en un aviso con el archivo ilegible no lo escribe encima: se perderían los bloqueados y los ocultos
    @Test fun silenciarConElArchivoIlegible() {
        val mu = AvisoBotones.Mudo("mu1", A, now + h8, now)
        for (malo in listOf<() -> String?>({ throw IOException("Keystore") }, { "roto" })) {
            MutedChats.clear(); MutedChats.ensureLoaded(malo, now); MutedChats.deAviso(listOf(mu))
            assertTrue(MutedChats.isMuted(A, now), "se calla igual"); assertFalse(MutedChats.segura, "no se guarda")
            MutedChats.ensureLoaded({ """{"v":1,"chats":[],"blocked":["$B"]}""" }, now)
        }
        // en cuanto se puede leer, los bloqueados vuelven, el silencio sigue y ya se guarda
        MutedChats.clear(); MutedChats.ensureLoaded({ throw IOException("Keystore") }, now); MutedChats.deAviso(listOf(mu)); assertFalse(MutedChats.loaded)
        MutedChats.ensureLoaded({ """{"v":1,"chats":[],"blocked":["$B"]}""" }, now); assertTrue(MutedChats.isBlocked(B)); assertTrue(MutedChats.isMuted(A, now)); assertTrue(MutedChats.segura)
        // la app da su lista por partes: hasta tenerlas todas, tampoco
        MutedChats.clear(); MutedChats.ensureLoaded({ "roto" }, now); for (c in listOf("chats", "blocked", "removed")) { MutedChats.dio(c); assertFalse(MutedChats.segura, c) }; MutedChats.dio("ocultos"); assertTrue(MutedChats.segura)
        MutedChats.clear(); MutedChats.ensureLoaded({ null }, now); assertTrue(MutedChats.segura, "sin archivo no hay nada que perder"); MutedChats.clear()
    }
}
