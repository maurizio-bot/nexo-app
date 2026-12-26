package com.nexo.ble

// Cuenta de mensajes sin leer por chat para las notificaciones (sin Android: se prueba en JVM).
// - add: un mensaje nuevo (por la app o por la escucha de internet en segundo plano); el mismo msgId no cuenta dos
//   veces aunque lo avisen las dos partes.
// - sync: los contadores de la app mandan (al volver a la app o cuando cambian): lo que la app ya contó pasa a ser la
//   base y lo visto hasta ahora no vuelve a contar.
// - clear: chat abierto.
// - ronda 2760: el aviso nativo en segundo plano llega antes que el de la app y no sabe de grupos (avisa con quien lo
//   manda). hasMsg: ¿ya se avisó de este mensaje en algún chat?; takeFromOthers: la app lo avisa en otro chat (el grupo)
//   → se quita de donde estaba (no sale dos veces).
class UnreadBook(private val maxSeen: Int = 3000) {
    class Chat(var name: String) {
        var base = 0
        val ids = LinkedHashSet<String>()
        var last = ""
        val count get() = base + ids.size
        // 03-12 (dueño: «solo aparece el primer mensaje; que se vean los que llegan, hasta unos 10»): los últimos textos, en orden
        val recent = LinkedHashMap<String, Pair<Long, String>>() // msgId → (hora, texto)
        val dudosos = HashSet<String>() // F-196: los que quizá no son de este chat (uno de un grupo que el teléfono no conoce sale con quien lo mandó)
        fun lines(): List<Pair<Long, String>> = recent.values.toList()
    }
    companion object { const val MAX_LINES = 10 }
    private val chats = HashMap<String, Chat>()
    private val seen = object : LinkedHashMap<String, Boolean>(256, 0.75f, false) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Boolean>?) = size > maxSeen
    }
    private val msgChat = object : LinkedHashMap<String, String>(256, 0.75f, false) { // msgId → chat donde se avisó
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?) = size > maxSeen
    }

    // true si es nuevo (hay que avisar)
    @Synchronized fun add(chatId: String, name: String, msgId: String, text: String, dudoso: Boolean = false): Boolean {
        val id = chatId.lowercase()
        val key = "$id|$msgId"
        if (seen.containsKey(key)) return false
        seen[key] = true
        val c = chats.getOrPut(id) { Chat(name) }
        if (name.isNotBlank()) c.name = name
        c.ids.add(msgId)
        c.last = text; if (dudoso) c.dudosos.add(msgId)
        c.recent[msgId] = Pair(System.currentTimeMillis(), text)
        while (c.recent.size > MAX_LINES) c.recent.remove(c.recent.keys.first())
        msgChat[msgId] = id
        return true
    }

    @Synchronized fun hasMsg(msgId: String): Boolean = msgChat.containsKey(msgId)

    /** D-8b: ¿el aviso de ese mensaje está puesto (y sin leer) en ese chat? */
    @Synchronized fun avisadoEn(chatId: String, msgId: String): Boolean { val id = chatId.lowercase(); return msgChat[msgId] == id && chats[id]?.ids?.contains(msgId) == true }

    // SEG-M5b: el aviso de ese id ¿es de [from] (su chat, o el de un grupo)? Uno de OTRO contacto con el mismo id no cuenta
    @Synchronized fun esDe(msgId: String, from: String): Boolean {
        val c = msgChat[msgId] ?: return false
        return from.isEmpty() || !esNx(c) || c == from.lowercase() // (por Jump no se sabe de quién es: basta el id)
    }
    private fun esNx(c: String) = c.length == 10 && c.startsWith("nx")

    // Ronda 2763: el aviso nativo ya salió en este chat ("Mensaje nuevo") y la app sabe qué es (📷 Foto…): cambia el
    // texto sin contar otra vez. true si cambió (hay que actualizar el aviso, sin sonar)
    @Synchronized fun refreshText(chatId: String, msgId: String, text: String): Boolean {
        val id = chatId.lowercase()
        if (text.isBlank() || msgChat[msgId] != id) return false
        val c = chats[id] ?: return false
        if (!c.ids.contains(msgId) || c.recent[msgId]?.second == text) return false
        c.recent[msgId]?.let { c.recent[msgId] = Pair(it.first, text) }
        if (c.ids.lastOrNull() == msgId) c.last = text
        return true
    }

    // Quita el mensaje de los otros chats donde se avisó; devuelve esos chats (para actualizar o quitar su aviso)
    @Synchronized fun takeFromOthers(chatId: String, msgId: String): List<String> {
        val id = chatId.lowercase()
        val prev = msgChat[msgId] ?: return emptyList()
        if (prev == id || (esNx(prev) && esNx(id))) return emptyList() // SEG-M5b: dos contactos con el mismo id son dos mensajes
        val c = chats[prev] ?: return emptyList()
        if (!c.ids.remove(msgId)) return emptyList()
        c.recent.remove(msgId)
        if (c.recent.isNotEmpty()) c.last = c.recent.values.last().second
        if (c.count <= 0) chats.remove(prev)
        return listOf(prev)
    }

    @Synchronized fun clear(chatId: String): Boolean = chats.remove(chatId.lowercase()) != null

    // 06-12 (diag. dueño 05-12 19:05, avisos de grupo sin mensaje): la app descifró el sobre y resultó de control/oculto (p. ej. el
    // «mándame el estado» del grupo de builds ≤ 3224, que iba con la marca de mensaje nuevo). Se quita ese msgId del chat donde se avisó:
    // no cuenta como no leído. Devuelve el chat afectado (para quitar su aviso si quedó en 0 o actualizarlo sin sonar) o null.
    // Lo ya absorbido por sync (base) no se puede separar: ahí mandan los contadores de la app.
    @Synchronized fun drop(msgId: String): String? {
        val id = msgChat.remove(msgId) ?: return null
        val c = chats[id] ?: return null
        if (!c.ids.remove(msgId)) return null
        c.recent.remove(msgId)
        c.last = if (c.recent.isNotEmpty()) c.recent.values.last().second else ""
        if (c.count <= 0) chats.remove(id)
        return id
    }

    // Devuelve los chats cuya notificación hay que quitar (cuenta 0) y los que hay que actualizar
    @Synchronized fun sync(counts: Map<String, Int>): Pair<List<String>, List<String>> {
        val remove = ArrayList<String>(); val update = ArrayList<String>()
        val it = chats.entries.iterator()
        while (it.hasNext()) {
            val (id, c) = it.next()
            val k = counts[id] ?: 0
            if (k <= 0) { it.remove(); remove.add(id) }
            else if (k != c.count || c.ids.isNotEmpty()) {
                c.base = k; c.ids.clear(); update.add(id)
                while (c.recent.size > k) c.recent.remove(c.recent.keys.first()) // los ya leídos (los más viejos) salen del aviso
            }
        }
        return Pair(remove, update)
    }

    /** D-8: al ocultar un chat (o bloquear la app), sus textos ya avisados no vuelven a salir con el siguiente aviso. */
    @Synchronized fun ocultar(oculto: (String) -> Boolean) {
        for ((id, c) in chats) if (oculto(id)) { c.last = ""; for (e in c.recent.entries) e.setValue(Pair(e.value.first, "")) }
    }
    @Synchronized fun lines(chatId: String): List<Pair<Long, String>> = chats[chatId.lowercase()]?.lines() ?: emptyList()
    @Synchronized fun get(chatId: String): Chat? = chats[chatId.lowercase()]
    /** F-196: los mensajes sin leer de ese chat; null = ninguno. */
    @Synchronized fun ids(chatId: String): List<String>? = chats[chatId.lowercase()]?.ids?.toList()
    @Synchronized fun dudoso(chatId: String): Boolean = chats[chatId.lowercase()]?.let { c -> c.dudosos.any { it in c.ids || it in c.recent } } == true
    /** La app, que lo abrió, dice que es de este chat. true = estaba en duda. */
    @Synchronized fun aclara(chatId: String, msgId: String): Boolean = chats[chatId.lowercase()]?.dudosos?.remove(msgId) == true
    /** Los que enseñaba el aviso ya se vieron (y los de antes de ellos); lo que llegó después sigue sin leer. */
    @Synchronized fun leidos(chatId: String, vistos: List<String>) {
        val id = chatId.lowercase(); val c = chats[id] ?: return
        val quedan = c.ids.toList().let { l -> l.drop(l.indexOfLast { it in vistos } + 1) }
        c.base = 0; c.ids.retainAll(quedan.toSet()); c.recent.keys.retainAll(c.ids)
        if (c.ids.isEmpty()) chats.remove(id) else c.last = c.recent.values.lastOrNull()?.second ?: ""
    }
    @Synchronized fun total(): Int = chats.values.sumOf { it.count }
    @Synchronized fun chatIds(): List<String> = chats.keys.toList()
}
