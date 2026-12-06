package com.nexo.ble

/**
 * 3122 — Los avisos del teléfono en el idioma de la app (PLAN etapa 1; antes salían siempre en español aunque la app estuviera en
 * italiano o inglés). Los textos que pone el nativo (avisos de mensajes con la app cerrada, llamadas, actualizaciones, el aviso fijo
 * del servicio y los nombres de los canales) en los 5 idiomas de la app. El idioma lo dice la app (setAppLang, se guarda con
 * NativeLang); sin él, el del teléfono si es uno de los nuestros, y si no, español (el mismo criterio que i18n.js).
 * Parte pura (se prueba en JVM: tests/kotlin NativeTextTest): cada texto en los 5 idiomas, {marcas} reemplazadas.
 */
object NativeText {
    val LANGS = listOf("es", "it", "en", "pt", "fr")

    private val T: Map<String, Array<String>> = mapOf(
        //                       es                                  it                                      en                                   pt                                        fr
        "msg_new" to arrayOf("Mensaje nuevo", "Nuovo messaggio", "New message", "Nova mensagem", "Nouveau message"),
        "me" to arrayOf("Tú", "Tu", "You", "Você", "Toi"),
        "msg_new_n" to arrayOf("{n} mensajes nuevos", "{n} nuovi messaggi", "{n} new messages", "{n} novas mensagens", "{n} nouveaux messages"),
        "msg_photo" to arrayOf("📷 Foto", "📷 Foto", "📷 Photo", "📷 Foto", "📷 Photo"),
        "msg_video" to arrayOf("🎥 Vídeo", "🎥 Video", "🎥 Video", "🎥 Vídeo", "🎥 Vidéo"),
        "msg_voice" to arrayOf("🎤 Nota de voz", "🎤 Messaggio vocale", "🎤 Voice message", "🎤 Mensagem de voz", "🎤 Message vocal"),
        "msg_file" to arrayOf("📎 Archivo", "📎 File", "📎 File", "📎 Arquivo", "📎 Fichier"),
        "call_in" to arrayOf("📞 Llamada entrante", "📞 Chiamata in arrivo", "📞 Incoming call", "📞 Chamada recebida", "📞 Appel entrant"),
        "call_in_nexo" to arrayOf("Llamada entrante · Nexbeat", "Chiamata in arrivo · Nexbeat", "Incoming call · Nexbeat", "Chamada recebida · Nexbeat", "Appel entrant · Nexbeat"),
        "vcall_in_nexo" to arrayOf("Videollamada entrante · Nexbeat", "Videochiamata in arrivo · Nexbeat", "Incoming video call · Nexbeat", "Videochamada recebida · Nexbeat", "Appel vidéo entrant · Nexbeat"),
        "call_answer" to arrayOf("Contestar", "Rispondi", "Answer", "Atender", "Répondre"),
        "call_decline" to arrayOf("Rechazar", "Rifiuta", "Decline", "Recusar", "Refuser"),
        // 03-12 (dueño): el aviso de la llamada EN CURSO fuera de la app (con quién y cuánto lleva) y su botón
        "call_live" to arrayOf("En llamada · Nexbeat", "In chiamata · Nexbeat", "On a call · Nexbeat", "Em chamada · Nexbeat", "En appel · Nexbeat"),
        "vcall_live" to arrayOf("En videollamada · Nexbeat", "In videochiamata · Nexbeat", "On a video call · Nexbeat", "Em videochamada · Nexbeat", "En appel vidéo · Nexbeat"),
        "call_hangup" to arrayOf("Colgar", "Riaggancia", "Hang up", "Desligar", "Raccrocher"),
        "ch_call_live" to arrayOf("Llamada en curso", "Chiamata in corso", "Ongoing call", "Chamada em curso", "Appel en cours"),
        "fcm_maybe" to arrayOf("Puede haber mensajes nuevos: abre Nexbeat", "Potrebbero esserci nuovi messaggi: apri Nexbeat", "There may be new messages: open Nexbeat", "Pode haver novas mensagens: abra o Nexbeat", "Vous avez peut-être de nouveaux messages : ouvrez Nexbeat"),
        "upd_title" to arrayOf("Hay una versión nueva de Nexbeat ({b})", "C'è una nuova versione di Nexbeat ({b})", "A new version of Nexbeat is available ({b})", "Há uma nova versão do Nexbeat ({b})", "Une nouvelle version de Nexbeat est disponible ({b})"),
        "upd_text" to arrayOf("Toca «Actualizar» para instalarla{mb}", "Tocca «Aggiorna» per installarla{mb}", "Tap «Update» to install it{mb}", "Toque em «Atualizar» para instalá-la{mb}", "Touchez «Mettre à jour» pour l'installer{mb}"),
        "upd_action" to arrayOf("Actualizar", "Aggiorna", "Update", "Atualizar", "Mettre à jour"),
        "upd_ready_title" to arrayOf("Nexbeat {b} descargada", "Nexbeat {b} scaricata", "Nexbeat {b} downloaded", "Nexbeat {b} baixada", "Nexbeat {b} téléchargée"),
        "upd_ready_text" to arrayOf("Toca «Instalar» para actualizar", "Tocca «Installa» per aggiornare", "Tap «Install» to update", "Toque em «Instalar» para atualizar", "Touchez «Installer» pour mettre à jour"),
        "upd_install" to arrayOf("Instalar", "Installa", "Install", "Instalar", "Installer"),
        "ch_messages" to arrayOf("Mensajes", "Messaggi", "Messages", "Mensagens", "Messages"),
        "ch_messages_desc" to arrayOf("Mensajes nuevos de tus contactos", "Nuovi messaggi dai tuoi contatti", "New messages from your contacts", "Novas mensagens dos seus contatos", "Nouveaux messages de vos contacts"),
        "ch_calls" to arrayOf("Llamadas", "Chiamate", "Calls", "Chamadas", "Appels"),
        "ch_calls_desc" to arrayOf("Llamadas y videollamadas entrantes", "Chiamate e videochiamate in arrivo", "Incoming calls and video calls", "Chamadas e videochamadas recebidas", "Appels et appels vidéo entrants"),
        "ch_updates_desc" to arrayOf("Avisa cuando hay una versión nueva de Nexbeat", "Avvisa quando c'è una nuova versione di Nexbeat", "Lets you know when a new version of Nexbeat is available", "Avisa quando há uma nova versão do Nexbeat", "Vous avertit quand une nouvelle version de Nexbeat est disponible"),
        "ch_updates" to arrayOf("Actualizaciones", "Aggiornamenti", "Updates", "Atualizações", "Mises à jour"),
        "ch_screen" to arrayOf("Compartir pantalla", "Condivisione schermo", "Screen sharing", "Compartilhar tela", "Partage d'écran"),
        "screen_sharing" to arrayOf("Compartiendo tu pantalla en la videollamada", "Stai condividendo lo schermo nella videochiamata", "Sharing your screen in the video call", "Compartilhando sua tela na videochamada", "Partage de votre écran dans l'appel vidéo"),
        "svc_channel" to arrayOf("Servicio de Nexbeat", "Servizio di Nexbeat", "Nexbeat service", "Serviço do Nexbeat", "Service Nexbeat"),
        "svc_channel_desc" to arrayOf("Mantiene Nexbeat listo en segundo plano para recibir mensajes y llamadas", "Tiene Nexbeat pronto in background per ricevere messaggi e chiamate", "Keeps Nexbeat ready in the background to receive messages and calls", "Mantém o Nexbeat pronto em segundo plano para receber mensagens e chamadas", "Garde Nexbeat prêt en arrière-plan pour recevoir messages et appels"),
        "svc_title" to arrayOf("Nexbeat", "Nexbeat", "Nexbeat", "Nexbeat", "Nexbeat"),
        "svc_text" to arrayOf("Listo para recibir mensajes y llamadas", "Pronto a ricevere messaggi e chiamate", "Ready to receive messages and calls", "Pronto para receber mensagens e chamadas", "Prêt à recevoir messages et appels"),
        // 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): solicitud de contacto con la app
        // en segundo plano o cerrada (ReqNotifyPolicy). {who} = «Nombre (NX…)» con el NEXO ID completo; {id} = el NEXO ID de quien la manda
        "req_title" to arrayOf("Solicitud de contacto", "Richiesta di contatto", "Contact request", "Solicitação de contato", "Demande de contact"),
        "req_in" to arrayOf("{who} quiere agregarte en Nexbeat", "{who} vuole aggiungerti su Nexbeat", "{who} wants to add you on Nexbeat", "{who} quer adicionar você no Nexbeat", "{who} veut vous ajouter sur Nexbeat"),
        "req_in_twin" to arrayOf("⚠ {id} usa el nombre de tu contacto {name} y quiere agregarte: puede ser un impostor", "⚠ {id} usa il nome del tuo contatto {name} e vuole aggiungerti: può essere un impostore", "⚠ {id} is using the name of your contact {name} and wants to add you: it may be an impostor", "⚠ {id} usa o nome do seu contato {name} e quer adicionar você: pode ser um impostor", "⚠ {id} utilise le nom de votre contact {name} et veut vous ajouter : ce peut être un imposteur"),
        "req_acc" to arrayOf("{who} aceptó tu solicitud: confírmala en Nexbeat", "{who} ha accettato la tua richiesta: confermala su Nexbeat", "{who} accepted your request: confirm it in Nexbeat", "{who} aceitou sua solicitação: confirme no Nexbeat", "{who} a accepté votre demande : confirmez-la dans Nexbeat"),
        "req_more_1" to arrayOf("Otra persona quiere agregarte en Nexbeat", "Un'altra persona vuole aggiungerti su Nexbeat", "Someone else wants to add you on Nexbeat", "Outra pessoa quer adicionar você no Nexbeat", "Une autre personne veut vous ajouter sur Nexbeat"),
        "req_more_n" to arrayOf("{n} personas más quieren agregarte en Nexbeat", "Altre {n} persone vogliono aggiungerti su Nexbeat", "{n} more people want to add you on Nexbeat", "Mais {n} pessoas querem adicionar você no Nexbeat", "{n} autres personnes veulent vous ajouter sur Nexbeat"),
        "ch_requests" to arrayOf("Solicitudes de contacto", "Richieste di contatto", "Contact requests", "Solicitações de contato", "Demandes de contact"),
        "ch_requests_desc" to arrayOf("Cuando alguien quiere agregarte como contacto", "Quando qualcuno vuole aggiungerti come contatto", "When someone wants to add you as a contact", "Quando alguém quer adicionar você como contato", "Quand quelqu'un veut vous ajouter comme contact")
    )

    fun keys(): Set<String> = T.keys

    /** Idioma de la app reducido a uno de los nuestros (dos letras); cualquier otro → español. */
    fun norm(lang: String?): String { val l = (lang ?: "").lowercase().take(2); return if (l in LANGS) l else "es" }

    /** Idioma por defecto según la lista de idiomas del teléfono (en orden): el primero que tengamos; si ninguno, inglés (dueño 06-12,
     *  igual que pickLang de src/ui/i18n.js). */
    fun fromDevice(langs: List<String?>): String {
        for (x in langs) { val l = (x ?: "").lowercase().take(2); if (l in LANGS) return l }
        return "en"
    }

    /** Texto [key] en [lang] con las {marcas} de [args] reemplazadas; una clave desconocida devuelve la propia clave. */
    fun t(lang: String?, key: String, vararg args: Pair<String, Any?>): String {
        val row = T[key] ?: return key
        var s = row[LANGS.indexOf(norm(lang))]
        for ((k, v) in args) s = s.replace("{$k}", v?.toString() ?: "")
        return s
    }
}
