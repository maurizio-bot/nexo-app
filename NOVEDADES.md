# Novedades de NEXO

> **Estado del documento (04-12):** VIGENTE · tipo: registro (bloque `<!-- APK -->` = la próxima APK; abajo, el historial por número) · índice: `docs/INDICE.md`

Lo que trae cada versión, contado para el usuario (pedido del dueño 15-11: «que venga una breve descripción de lo que se hizo, para
que el user cuando la descargue pueda verificar qué es lo que se implementó… para cuando se suba a Google Play»).

- El bloque entre `<!-- APK -->` y `<!-- /APK -->` es el de la **próxima APK**: el workflow lo pone como descripción del lanzamiento
  y la app lo muestra junto al botón de actualizar (Perfil → Ajustes → Actualizaciones, y «¿Qué trae?» en el aviso de abajo).
- Formato de Google Play (se pega tal cual en «Novedades de esta versión»): un bloque por idioma (español, italiano, inglés y, desde
  la 3123, portugués de Brasil y francés), **máximo 500 caracteres** cada uno
  (lo comprueba `tests/sim/novedades.js`). Frases cortas, sin palabras técnicas; lo que el usuario nota.
- Al entregar una APK: escribir aquí lo nuevo y, después de publicarla, pasar el bloque al historial con su número.

<!-- APK -->
<es-419>
- La búsqueda por número y correo (en prueba) es más rápida: se conecta al abrir la pantalla y despierta al teléfono de quien buscas.
- Recibe hasta 500 solicitudes por hora sin perder ninguna: las ves de 10 en 10.
</es-419>
<it-IT>
- La ricerca per numero ed email (in prova) è più veloce: si collega quando apri la schermata e sveglia il telefono di chi cerchi.
- Ricevi fino a 500 richieste all’ora senza perderne nessuna: le vedi 10 alla volta.
</it-IT>
<en-US>
- Search by number and email (in testing) is faster: it connects when you open the screen and wakes the phone of the person you look for.
- Get up to 500 requests an hour without losing any: you see them 10 at a time.
</en-US>
<pt-BR>
- A busca por número e e-mail (em teste) está mais rápida: conecta ao abrir a tela e acorda o telefone de quem você procura.
- Receba até 500 solicitações por hora sem perder nenhuma: você vê 10 por vez.
</pt-BR>
<fr-FR>
- La recherche par numéro et e-mail (en test) est plus rapide : elle se connecte dès l'ouverture de l'écran et réveille le téléphone de la personne.
- Recevez jusqu'à 500 demandes par heure sans en perdre : vous les voyez 10 par 10.
</fr-FR>
<!-- /APK -->

## Historial

### APK 4074 (la búsqueda funciona aunque haya servidores que no abran; 2-01-2027)

<es-419>
- La búsqueda por número y correo (en prueba) ya funciona aunque algunos servidores no abran.
- El registro para revisar fallas dice en qué paso va la búsqueda.
</es-419>
<it-IT>
- La ricerca per numero ed email (in prova) funziona anche se alcuni server non si aprono.
- Il registro dei problemi mostra a che punto è la ricerca.
</it-IT>
<en-US>
- Search by number and email (in testing) works even if some servers do not open.
- The problem log now shows each step of the search.
</en-US>
<pt-BR>
- A busca por número e e-mail (em teste) funciona mesmo se alguns servidores não abrirem.
- O registro de problemas mostra em que passo está a busca.
</pt-BR>
<fr-FR>
- La recherche par numéro et e-mail (en test) marche même si certains serveurs ne répondent pas.
- Le journal des problèmes montre chaque étape de la recherche.
</fr-FR>

### APK 4072 (el aviso de la invitación con la app cerrada; 2-01-2027)

<es-419>
- Con la app cerrada, te avisa cuando alguien acepta tu invitación.
- La explicación del permiso de Bluetooth se queda hasta que contestes.
</es-419>
<it-IT>
- Con l'app chiusa, ti avvisa quando qualcuno accetta il tuo invito.
- La spiegazione del permesso Bluetooth resta finché non rispondi.
</it-IT>
<en-US>
- With the app closed, it tells you when someone accepts your invitation.
- The Bluetooth permission explanation stays until you answer.
</en-US>
<pt-BR>
- Com o app fechado, avisa quando alguém aceita seu convite.
- A explicação da permissão de Bluetooth fica até você responder.
</pt-BR>
<fr-FR>
- App fermée, vous êtes prévenu quand quelqu'un accepte votre invitation.
- L'explication de l'autorisation Bluetooth reste jusqu'à votre réponse.
</fr-FR>

### APK 4070 (las pantallas nuevas para agregar contactos; 2-01-2027)

<es-419>
- Aceptar una invitación ya los conecta: nadie tiene que aprobar después.
- Si dejas una invitación para luego, se queda en tu lista.
- La primera pantalla es más clara y corta.
- Sin internet, te lo dice y sigue solo al volver.
- Al invitar, te pide permiso para avisarte.
</es-419>
<it-IT>
- Accettare un invito vi collega subito: nessuno deve più approvare.
- Se lasci un invito per dopo, resta nella tua lista.
- La prima schermata è più chiara e breve.
- Senza internet, te lo dice e riprende da solo.
- Quando inviti, chiede il permesso di avvisarti.
</it-IT>
<en-US>
- Accepting an invitation connects you right away: no extra approval.
- If you leave an invitation for later, it stays in your list.
- The first screen is clearer and shorter.
- With no internet, it says so and continues when it is back.
- When you invite, it asks permission to notify you.
</en-US>
<pt-BR>
- Aceitar um convite já conecta vocês: ninguém precisa aprovar depois.
- Se deixar um convite para depois, ele fica na sua lista.
- A primeira tela está mais clara e curta.
- Sem internet, ele avisa e continua sozinho quando voltar.
- Ao convidar, pede permissão para avisar você.
</pt-BR>
<fr-FR>
- Accepter une invitation vous connecte aussitôt : plus rien à approuver.
- Une invitation laissée pour plus tard reste dans ta liste.
- Le premier écran est plus clair et plus court.
- Sans internet, il te le dit et reprend tout seul.
- Quand tu invites, il demande à pouvoir te prévenir.
</fr-FR>

### APK 4067 (la imagen sigue si el Wi-Fi se calla; 1-01-2027)

<es-419>
- En las videollamadas, si el Wi-Fi se queda callado un momento, la imagen sigue por la conexión directa en vez de congelarse.
- Menos gasto de batería durante las llamadas: ya no busca caminos de más.
</es-419>
<it-IT>
- Nelle videochiamate, se il Wi-Fi si blocca un attimo, l’immagine continua sulla connessione diretta invece di fermarsi.
- Meno consumo di batteria durante le chiamate: niente più ricerche inutili.
</it-IT>
<en-US>
- In video calls, if Wi-Fi goes quiet for a moment, the picture continues over the direct connection instead of freezing.
- Less battery use during calls: no more unneeded searches.
</en-US>
<pt-BR>
- Nas videochamadas, se o Wi-Fi trava por um momento, a imagem segue pela conexão direta em vez de congelar.
- Menos gasto de bateria durante as chamadas: sem buscas desnecessárias.
</pt-BR>
<fr-FR>
- En appel vidéo, si le Wi-Fi se bloque un instant, l’image continue par la connexion directe au lieu de se figer.
- Moins de batterie utilisée pendant les appels : plus de recherches inutiles.
</fr-FR>

### APK 4065 (los mensajes ya están en el chat al abrirlo; 1-01-2027)

<es-419>
- Los mensajes que ya te avisó el teléfono están en el chat en cuanto lo abres, todos juntos.
</es-419>
<it-IT>
- I messaggi già notificati dal telefono sono nella chat appena la apri, tutti insieme.
</it-IT>
<en-US>
- Messages your phone already notified you about are in the chat as soon as you open it, all at once.
</en-US>
<pt-BR>
- As mensagens que o celular já avisou estão na conversa assim que você abre, todas juntas.
</pt-BR>
<fr-FR>
- Les messages déjà signalés par ton téléphone sont dans la discussion dès que tu l’ouvres, tous ensemble.
</fr-FR>

### APK 4063 (llamada a pantalla completa e imagen de la videollamada; 1-01-2027)

<es-419>
- En las videollamadas, si la conexión se para un momento, la imagen ya no pierde detalle por minutos.
- Cuando te llaman sale solo la pantalla completa. Si sales sin contestar, queda la barra de arriba.
</es-419>
<it-IT>
- Nelle videochiamate, se la connessione si ferma un attimo, l’immagine non perde più dettaglio per minuti.
- Quando ti chiamano appare solo lo schermo intero. Se esci senza rispondere, resta la barra in alto.
</it-IT>
<en-US>
- In video calls, a brief connection hiccup no longer leaves the picture with less detail for minutes.
- Incoming calls now show only the full screen. If you leave without answering, the top bar stays.
</en-US>
<pt-BR>
- Nas videochamadas, se a conexão para por um momento, a imagem não perde mais detalhe por minutos.
- Ao receber uma chamada, aparece só a tela cheia. Se você sair sem atender, fica a barra de cima.
</pt-BR>
<fr-FR>
- En appel vidéo, une brève coupure de connexion ne fait plus perdre du détail à l’image pendant des minutes.
- Un appel entrant n’affiche que le plein écran. Si tu quittes sans répondre, la barre du haut reste.
</fr-FR>

### APK 4061 (primeros 60 segundos: chat limpio y consejos abajo; 1-01-2027)

<es-419>
- Al agregar a alguien, la app te dice que ya le avisó.
- El primer chat empieza limpio, con el saludo ya escrito.
- Los consejos ya no tapan los mensajes: salen abajo y cuando ya tienen conversación.
</es-419>
<it-IT>
- Quando aggiungi qualcuno, l’app ti dice che lo ha già avvisato.
- La prima chat inizia pulita, con il saluto già scritto.
- I consigli non coprono più i messaggi: appaiono in basso, a conversazione avviata.
</it-IT>
<en-US>
- When you add someone, the app tells you they’ve been notified.
- Your first chat starts clean, with a greeting already typed.
- Tips no longer cover messages: they show at the bottom, once you’ve been chatting.
</en-US>
<pt-BR>
- Ao adicionar alguém, o app diz que já avisou a pessoa.
- A primeira conversa começa limpa, com a saudação já escrita.
- As dicas não cobrem mais as mensagens: aparecem embaixo, quando vocês já conversaram.
</pt-BR>
<fr-FR>
- Quand tu ajoutes quelqu’un, l’app te dit qu’il a été prévenu.
- La première discussion s’ouvre sans encombrement, avec un bonjour déjà écrit.
- Les conseils ne cachent plus les messages : ils s’affichent en bas, une fois la conversation lancée.
</fr-FR>

### APK 4059 (audio normal en llamadas y notas de voz atoradas; 1-01-2027)

<es-419>
- Las llamadas y videollamadas empiezan con el audio normal. Si quieres más volumen, toca «Auricular» para pasar al altavoz.
- Las notas de voz que se quedaban atoradas ahora llegan aunque no estén los dos en línea a la vez.
</es-419>
<it-IT>
- Le chiamate e le videochiamate iniziano con l’audio normale. Per più volume, attiva il vivavoce.
- Le note vocali rimaste bloccate ora arrivano anche se non siete online insieme.
</it-IT>
<en-US>
- Voice and video calls now start with normal audio. For more volume, turn on the speaker.
- Voice messages that used to get stuck now arrive even if you aren’t both online at once.
</en-US>
<pt-BR>
- Chamadas de voz e de vídeo começam com o áudio normal. Para mais volume, ative o viva-voz.
- Os áudios que ficavam presos agora chegam mesmo sem os dois estarem online juntos.
</pt-BR>
<fr-FR>
- Les appels audio et vidéo commencent avec le son normal. Pour plus de volume, active le haut-parleur.
- Les messages vocaux qui restaient bloqués arrivent désormais même sans être en ligne en même temps.
</fr-FR>

### APK 4056 (diagnóstico de llamadas; 1-01-2027)

<es-419>
- El diagnóstico de las llamadas cuenta bien la voz cuando empiezan por Bluetooth.
</es-419>
<it-IT>
- La diagnostica delle chiamate conta bene la voce quando iniziano via Bluetooth.
</it-IT>
<en-US>
- Call diagnostics now count voice correctly when a call starts over Bluetooth.
</en-US>
<pt-BR>
- O diagnóstico das chamadas conta bem a voz quando elas começam por Bluetooth.
</pt-BR>
<fr-FR>
- Le diagnostic des appels compte bien la voix quand ils commencent en Bluetooth.
</fr-FR>

### APK 4054 (detalle de la videollamada y grupos con internet prestado; 1-01-2027)

<es-419>
- Los mensajes de grupo llegan también a quien está usando internet prestado de otro teléfono.
- En las videollamadas, si la imagen pierde detalle un momento, vuelve a verse bien en vez de quedarse así.
</es-419>
<it-IT>
- I messaggi di gruppo arrivano anche a chi usa internet prestato da un altro telefono.
- Nelle videochiamate, se l’immagine perde dettaglio per un momento, torna nitida invece di restare così.
</it-IT>
<en-US>
- Group messages also reach anyone using internet shared by another phone.
- In video calls, if the picture loses detail for a moment, it recovers instead of staying that way.
</en-US>
<pt-BR>
- As mensagens de grupo chegam também a quem usa internet emprestada de outro celular.
- Nas videochamadas, se a imagem perde detalhe por um momento, ela volta a ficar boa em vez de continuar assim.
</pt-BR>
<fr-FR>
- Les messages de groupe arrivent aussi à ceux qui utilisent internet partagé par un autre téléphone.
- En appel vidéo, si l’image perd en détail un instant, elle redevient nette au lieu de rester ainsi.
</fr-FR>

### APK 4051 (primera conexión más rápida e internet prestado; 1-01-2027)

<es-419>
- Recién instalada, Nexbeat se conecta a internet mucho antes, y agregar a alguien por su enlace tarda la mitad.
- Con internet prestado de otro teléfono: te llega lo de un contacto recién agregado y, si quien presta se va, encuentra a otro más rápido.
</es-419>
<it-IT>
- Appena installata, Nexbeat si collega a internet molto prima e aggiungere qualcuno dal suo link richiede la metà del tempo.
- Con internet prestato da un altro telefono: arrivano i messaggi di un contatto appena aggiunto e, se chi lo presta se ne va, ne trova un altro più in fretta.
</it-IT>
<en-US>
- Right after installing, Nexbeat connects to the internet much sooner, and adding someone from their link takes half the time.
- On internet shared by another phone: messages from a just-added contact arrive and, if the sharer leaves, it finds another one faster.
</en-US>
<pt-BR>
- Logo após instalar, o Nexbeat se conecta à internet bem mais rápido, e adicionar alguém pelo link leva metade do tempo.
- Com internet emprestada de outro celular: chegam as mensagens de um contato recém-adicionado e, se quem empresta sai, encontra outro mais rápido.
</pt-BR>
<fr-FR>
- Juste après l’installation, Nexbeat se connecte à internet bien plus vite, et ajouter quelqu’un par son lien prend deux fois moins de temps.
- Avec internet partagé par un autre téléphone : les messages d’un contact tout juste ajouté arrivent et, si ce téléphone s’éloigne, un autre est trouvé plus vite.
</fr-FR>

### APK 4046 (primera vez más simple, saludo por video, imagen nítida y avisos de grupo; 1-01-2027)

<es-419>
- Al instalar Nexbeat solo sale un permiso; los demás se piden cuando hacen falta.
- Cuando agregas a alguien, puedes saludarle por video desde un aviso en el chat.
- La primera pantalla es más simple.
- En las videollamadas la imagen se mantiene nítida aunque la conexión falle un instante.
- Mientras escribes tu PIN o contraseña, ninguna otra app puede ponerse encima (Android 12 o posterior).
- Ya no salen avisos de un grupo cuando no hay ningún mensaje nuevo que ver.
</es-419>
<it-IT>
- All’installazione Nexbeat chiede un solo permesso; gli altri solo quando servono.
- Quando aggiungi qualcuno, puoi salutarlo in video da un avviso nella chat.
- La prima schermata è più semplice.
- Nelle videochiamate l’immagine resta nitida anche se la connessione cede per un istante.
- Mentre scrivi PIN o password, nessun’altra app può sovrapporsi (Android 12 o successivo).
- Niente più avvisi di un gruppo quando non c’è nessun messaggio nuovo da vedere.
</it-IT>
<en-US>
- Installing Nexbeat asks for just one permission; the rest come when they’re needed.
- When you add someone, you can say hi on video from a note in the chat.
- The first screen is simpler.
- In video calls the picture stays sharp even if the connection drops for a moment.
- While you type your PIN or password, no other app can draw on top (Android 12 or later).
- No more group notifications when there’s no new message to see.
</en-US>
<pt-BR>
- Ao instalar o Nexbeat, só aparece uma permissão; as outras, quando forem necessárias.
- Ao adicionar alguém, você pode dar um oi por vídeo a partir de um aviso no chat.
- A primeira tela ficou mais simples.
- Nas videochamadas a imagem continua nítida mesmo se a conexão falhar por um instante.
- Enquanto você digita o PIN ou a senha, nenhum outro app pode ficar por cima (Android 12 ou mais recente).
- Não aparecem mais avisos de um grupo quando não há mensagem nova para ver.
</pt-BR>
<fr-FR>
- À l’installation, Nexbeat ne demande qu’une autorisation ; les autres viennent au besoin.
- Quand vous ajoutez quelqu’un, vous pouvez le saluer en vidéo depuis un message dans le chat.
- Le premier écran est plus simple.
- En appel vidéo, l’image reste nette même si la connexion flanche un instant.
- Pendant la saisie du PIN ou du mot de passe, aucune autre app ne peut s’afficher dessus (Android 12 ou plus).
- Plus de notifications d’un groupe quand il n’y a aucun nouveau message à voir.
</fr-FR>

### APK 4041 (diagnósticos sin falsas alarmas y bandeja que gasta menos; 1-01-2027)

<es-419>
- Gasta menos batería con la app en segundo plano cuando un mensaje no puede salir todavía.
- Cambiar de Wi-Fi a Bluetooth ya no manda avisos de falla si tus mensajes llegaron.
- El diagnóstico es más corto: enseña lo que falla y resume lo que va bien.
</es-419>
<it-IT>
- Consuma meno batteria con l’app in secondo piano quando un messaggio non può ancora partire.
- Passare dal Wi-Fi al Bluetooth non invia più avvisi di guasto se i messaggi sono arrivati.
- La diagnosi è più breve: mostra ciò che non va e riassume il resto.
</it-IT>
<en-US>
- Uses less battery in the background when a message can’t be sent yet.
- Switching from Wi-Fi to Bluetooth no longer sends failure alerts if your messages arrived.
- Diagnostics are shorter: they show what’s failing and sum up the rest.
</en-US>
<pt-BR>
- Gasta menos bateria em segundo plano quando uma mensagem ainda não pode sair.
- Trocar do Wi-Fi para o Bluetooth não envia mais avisos de falha se as mensagens chegaram.
- O diagnóstico está mais curto: mostra o que falha e resume o resto.
</pt-BR>
<fr-FR>
- Moins de batterie en arrière-plan quand un message ne peut pas encore partir.
- Passer du Wi-Fi au Bluetooth n’envoie plus d’alerte de panne si vos messages sont arrivés.
- Le diagnostic est plus court : il montre ce qui échoue et résume le reste.
</fr-FR>

### APK 4038 (chats en memoria, diagnósticos más claros y sin avisos al llamar; 1-01-2027)

<es-419>
- Al llamar o colgar ya no llegan avisos de diagnósticos viejos.
- El diagnóstico es más claro: ya no confunde salir del Wi-Fi con una falla.
- Gasta menos datos al volver a la app.
</es-419>
<it-IT>
- Quando chiami o riagganci non arrivano più avvisi di vecchie diagnosi.
- La diagnosi è più chiara: uscire dal Wi-Fi non è più visto come un guasto.
- Meno dati consumati quando torni nell’app.
</it-IT>
<en-US>
- Old diagnostic alerts no longer show up when you call or hang up.
- Diagnostics are clearer: leaving Wi-Fi is no longer mistaken for a failure.
- Uses less data when you come back to the app.
</en-US>
<pt-BR>
- Ao ligar ou desligar, não chegam mais avisos de diagnósticos antigos.
- O diagnóstico está mais claro: sair do Wi-Fi não é mais confundido com uma falha.
- Gasta menos dados ao voltar ao app.
</pt-BR>
<fr-FR>
- Plus d’avis d’anciens diagnostics quand vous appelez ou raccrochez.
- Le diagnostic est plus clair : quitter le Wi-Fi n’est plus pris pour une panne.
- Moins de données au retour dans l’app.
</fr-FR>

### APK 4035 (mensajes cercanos sin repetir, soltar conexiones detrás y paso a datos; 1-01-2027)

<es-419>
- Los mensajes a alguien que está cerca con la app en segundo plano llegan más rápido y gastan menos batería.
- Con la app en segundo plano, Nexbeat baja menos cosas repetidas.
- Si tu Wi-Fi se queda sin internet, la app pasa a tus datos en segundos.
</es-419>
<it-IT>
- I messaggi a chi è vicino e ha l’app in secondo piano arrivano prima e consumano meno batteria.
- Con l’app in secondo piano, Nexbeat scarica meno cose ripetute.
- Se il Wi-Fi resta senza internet, l’app passa ai dati in pochi secondi.
</it-IT>
<en-US>
- Messages to someone nearby with the app in the background arrive faster and use less battery.
- With the app in the background, Nexbeat downloads fewer repeated things.
- If your Wi-Fi loses internet, the app switches to mobile data within seconds.
</en-US>
<pt-BR>
- As mensagens para quem está perto com o app em segundo plano chegam mais rápido e gastam menos bateria.
- Com o app em segundo plano, o Nexbeat baixa menos coisas repetidas.
- Se o Wi-Fi ficar sem internet, o app passa para os dados em segundos.
</pt-BR>
<fr-FR>
- Les messages à une personne proche dont l’app est en arrière-plan arrivent plus vite et consomment moins de batterie.
- En arrière-plan, Nexbeat télécharge moins de choses en double.
- Si le Wi-Fi n’a plus internet, l’app passe aux données en quelques secondes.
</fr-FR>

### APK 4032 (el chat y la lista dicen el mismo camino, avisos que no tapan el nombre; 1-01-2027)

<es-419>
- El icono de conexión del chat y el aro de la lista ahora dicen siempre lo mismo.
- Los avisos ya no tapan el nombre de tu contacto.
- Al volver de un chat, la lista ya no da un salto.
</es-419>
<it-IT>
- L’icona di connessione della chat e l’anello nella lista ora dicono sempre la stessa cosa.
- Gli avvisi non coprono più il nome del contatto.
- Tornando da una chat, la lista non fa più un salto.
</it-IT>
<en-US>
- The connection icon in a chat and the ring in the list now always match.
- Alerts no longer cover your contact’s name.
- The list no longer jumps when you come back from a chat.
</en-US>
<pt-BR>
- O ícone de conexão da conversa e o anel da lista agora dizem sempre o mesmo.
- Os avisos não cobrem mais o nome do seu contato.
- Ao voltar de uma conversa, a lista não dá mais um salto.
</pt-BR>
<fr-FR>
- L’icône de connexion du chat et l’anneau de la liste indiquent désormais toujours la même chose.
- Les avis ne cachent plus le nom de votre contact.
- Au retour d’une discussion, la liste ne saute plus.
</fr-FR>

### APK 4029 (menos datos al salir y volver, «Chats» en todos los idiomas; 1-01-2027)

<es-419>
- Gasta menos datos: al salir y volver a la app ya no baja otra vez lo que ya tenías.
- Gasta menos batería después de una videollamada por Bluetooth.
- El título de la lista dice «Chats» en todos los idiomas.
</es-419>
<it-IT>
- Consuma meno dati: uscendo e rientrando nell’app non scarica di nuovo ciò che avevi già.
- Consuma meno batteria dopo una videochiamata via Bluetooth.
- Il titolo della lista ora è «Chat», non «Contatti».
</it-IT>
<en-US>
- Uses less data: leaving and returning to the app no longer downloads what you already had.
- Uses less battery after a Bluetooth video call.
- The list title now says “Chats” instead of “Contacts”.
</en-US>
<pt-BR>
- Gasta menos dados: ao sair e voltar ao app, ele não baixa de novo o que você já tinha.
- Gasta menos bateria depois de uma videochamada por Bluetooth.
- O título da lista agora é «Conversas», não «Contatos».
</pt-BR>
<fr-FR>
- Moins de données : quitter puis rouvrir l’app ne retélécharge plus ce que vous aviez déjà.
- Moins de batterie après un appel vidéo par Bluetooth.
- Le titre de la liste est maintenant « Discussions » et non « Contacts ».
</fr-FR>

### APK 4027 (audio perdido, textos que esperaban y palomitas de llamada; 1-01-2027)

<es-419>
- Un audio o una foto ya no se pierde si se lee el aviso antes de bajarlo.
- Los mensajes y las sacudidas ya no se quedan «cargando» cuando una parte de internet no responde.
- Las palomitas de una llamada dicen la verdad: una si salió, dos si le llegó, azules solo si contestó.
</es-419>
<it-IT>
- Un audio o una foto non si perde più se leggi l’avviso prima di scaricarlo.
- Messaggi e scosse non restano più «in caricamento» quando una parte di internet non risponde.
- Le spunte di una chiamata dicono la verità: una se è partita, due se è arrivata, blu solo se ha risposto.
</it-IT>
<en-US>
- A voice note or photo is no longer lost if the alert is read before it downloads.
- Messages and shakes no longer get stuck “loading” when part of the internet doesn’t respond.
- Call ticks now tell the truth: one if it went out, two if it reached them, blue only if they answered.
</en-US>
<pt-BR>
- Um áudio ou uma foto não se perde mais se o aviso for lido antes de baixar.
- Mensagens e sacudidas não ficam mais «carregando» quando uma parte da internet não responde.
- Os tiques de uma chamada dizem a verdade: um se saiu, dois se chegou, azuis só se atendeu.
</pt-BR>
<fr-FR>
- Un audio ou une photo ne se perd plus si l’avis est lu avant le téléchargement.
- Messages et secousses ne restent plus « en chargement » quand une partie d’internet ne répond pas.
- Les coches d’un appel disent la vérité : une s’il est parti, deux s’il est arrivé, bleues seulement s’il a répondu.
</fr-FR>

### APK 4025 (medidor de red por horas y el tentáculo; 30-12-2026)

<es-419>
- El tentáculo de la sacudida ya no desaparece.
- Mejoramos el diagnóstico: ahora anota, hora por hora, en qué se usa la red, para poder bajar el gasto de datos y batería.
</es-419>
<it-IT>
- Il tentacolo della scossa non scompare più.
- Abbiamo migliorato la diagnostica: ora annota, ora per ora, come viene usata la rete, per poter ridurre il consumo di dati e batteria.
</it-IT>
<en-US>
- The shake tentacle no longer disappears.
- We’ve improved diagnostics: it now notes, hour by hour, what the network is used for, so we can cut data and battery use.
</en-US>
<pt-BR>
- O tentáculo da sacudida não some mais.
- Melhoramos o diagnóstico: agora ele anota, hora a hora, em que a rede é usada, para podermos reduzir o gasto de dados e bateria.
</pt-BR>
<fr-FR>
- Le tentacule de la secousse ne disparaît plus.
- Nous avons amélioré le diagnostic : il note désormais, heure par heure, à quoi sert le réseau, afin de réduire la consommation de données et de batterie.
</fr-FR>

### APK 4021 (F-165 y F-166 a prueba; 28-12-2026)

<es-419>
- Preparamos la búsqueda por correo y por número. Sigue apagada; se puede probar desde Ajustes → Diagnóstico y ayuda.
</es-419>
<it-IT>
- Stiamo preparando la ricerca per e-mail e per numero. È ancora spenta; si può provare da Impostazioni → Diagnostica e aiuto.
</it-IT>
<en-US>
- We’re preparing search by email and by phone number. It’s still off; you can try it from Settings → Diagnostics and help.
</en-US>
<pt-BR>
- Estamos preparando a busca por e-mail e por número. Ainda está desligada; dá para testar em Ajustes → Diagnóstico e ajuda.
</pt-BR>
<fr-FR>
- Nous préparons la recherche par e-mail et par numéro. Elle est encore désactivée ; on peut l’essayer dans Réglages → Diagnostic et aide.
</fr-FR>

### APK 4019 (medida de F-266 y F-267, texto de la guía; 28-12-2026)

<es-419>
- El texto de la guía para empezar se lee completo en la lista de chats.
- El diagnóstico explica mejor en qué se van la batería y los datos.
</es-419>
<it-IT>
- Il testo della guida iniziale si legge per intero nell’elenco delle chat.
- La diagnostica spiega meglio dove vanno batteria e dati.
</it-IT>
<en-US>
- The getting-started guide text is now fully readable in the chat list.
- Diagnostics explain better where battery and data go.
</en-US>
<pt-BR>
- O texto do guia inicial aparece completo na lista de conversas.
- O diagnóstico explica melhor para onde vão a bateria e os dados.
</pt-BR>
<fr-FR>
- Le texte du guide de démarrage se lit en entier dans la liste des discussions.
- Le diagnostic explique mieux où partent la batterie et les données.
</fr-FR>

### APK 4017 (F-263, F-107, F-264 y F-265; 28-12-2026)

<es-419>
- En la miniatura de la videollamada, tu cámara sigue: el otro te sigue viendo.
- Si en una llamada el Wi-Fi va mal y están cerca, pasa a la conexión directa entre los dos teléfonos, sin desconectarte del Wi-Fi.
- La política de privacidad y los términos se leen dentro de la app, también sin internet.
- Wi-Fi Direct lo intenta otra vez si el otro teléfono no contesta a la primera.
</es-419>
<it-IT>
- Nella miniatura della videochiamata la fotocamera continua: l’altro ti vede ancora.
- Se durante una chiamata il Wi-Fi va male e siete vicini, passa alla connessione diretta tra i due telefoni, senza scollegarti dal Wi-Fi.
- L’informativa sulla privacy e i termini si leggono nell’app, anche senza internet.
- Wi-Fi Direct riprova se l’altro telefono non risponde subito.
</it-IT>
<en-US>
- In the video call mini window your camera keeps going: the other person still sees you.
- If Wi-Fi is poor during a call and you are close by, it moves to a direct connection between the two phones, without disconnecting you from Wi-Fi.
- The privacy policy and terms open inside the app, even without internet.
- Wi-Fi Direct tries again if the other phone doesn’t answer the first time.
</en-US>
<pt-BR>
- Na miniatura da chamada de vídeo, sua câmera continua: a outra pessoa segue vendo você.
- Se durante uma chamada o Wi-Fi estiver ruim e vocês estiverem perto, passa para a conexão direta entre os dois celulares, sem desconectar você do Wi-Fi.
- A política de privacidade e os termos abrem dentro do app, mesmo sem internet.
- O Wi-Fi Direct tenta de novo se o outro celular não responder na primeira vez.
</pt-BR>
<fr-FR>
- Dans la miniature de l’appel vidéo, votre caméra continue : l’autre vous voit toujours.
- Si le Wi-Fi est mauvais pendant un appel et que vous êtes proches, il passe à la connexion directe entre les deux téléphones, sans vous déconnecter du Wi-Fi.
- La politique de confidentialité et les conditions s’ouvrent dans l’app, même sans internet.
- Wi-Fi Direct réessaie si l’autre téléphone ne répond pas tout de suite.
</fr-FR>

### APK 4014 (F-159, F-260, F-261 y F-262; 28-12-2026)

<es-419>
- Sin camino hacia alguien, tu texto cerrado se deja a hasta 4 personas con Nexbeat que se crucen contigo; si una lo encuentra en 30 minutos, se lo entrega. No pueden leerlo.
- Al colgar, el aviso de la llamada se quita de la pantalla bloqueada.
- Una llamada que empieza por Bluetooth pasa al Wi-Fi si los dos lo tienen.
- Por Bluetooth, la imagen ya no se enciende y se apaga a cada rato.
</es-419>
<it-IT>
- Senza collegamento, il testo chiuso viene lasciato a un massimo di 4 persone con Nexbeat che incroci; se una trova il destinatario entro 30 minuti, glielo consegna. Non possono leggerlo.
- A fine chiamata l’avviso sparisce dalla schermata di blocco.
- Una chiamata iniziata via Bluetooth passa al Wi-Fi se lo avete entrambi.
- Via Bluetooth l’immagine non si accende e spegne di continuo.
</it-IT>
<en-US>
- With no way to reach someone, your sealed text is left with up to 4 people with Nexbeat you cross paths with; if one meets them within 30 minutes, it is delivered. They can’t read it.
- After hanging up, the call notice leaves the lock screen.
- A call that starts over Bluetooth moves to Wi-Fi if you both have it.
- Over Bluetooth, the picture no longer keeps turning on and off.
</en-US>
<pt-BR>
- Sem caminho até alguém, seu texto fechado fica com até 4 pessoas com Nexbeat que cruzarem com você; se uma encontrar o destinatário em 30 minutos, entrega. Elas não podem ler.
- Ao desligar, o aviso da chamada sai da tela bloqueada.
- Uma chamada que começa por Bluetooth passa para o Wi-Fi se os dois tiverem.
- Por Bluetooth, a imagem não fica mais ligando e desligando.
</pt-BR>
<fr-FR>
- Sans chemin vers quelqu’un, votre texte scellé est confié à 4 personnes au plus avec Nexbeat ; si l’une croise le destinataire dans les 30 minutes, il est remis. Elles ne peuvent pas le lire.
- Après l’appel, son avis quitte l’écran verrouillé.
- Un appel commencé en Bluetooth passe au Wi-Fi si vous l’avez tous les deux.
- En Bluetooth, l’image ne s’allume et ne s’éteint plus sans cesse.
</fr-FR>

### APK 4010 (F-39 y D-20 apagada; 28-12-2026)

<es-419>
- Internet por satélite, donde tu compañía lo ofrezca: salen los textos y los audios cortos. Las fotos, los archivos y las videollamadas esperan a que vuelva el Wi-Fi o los datos.
- Durante una llamada, lo que queda detrás de la pantalla deja de gastar batería.
</es-419>
<it-IT>
- Internet via satellite, dove il tuo operatore lo offre: partono testi e audio brevi. Foto, file e videochiamate aspettano il ritorno del Wi-Fi o dei dati.
- Durante una chiamata, ciò che resta dietro lo schermo non consuma più batteria.
</it-IT>
<en-US>
- Satellite internet, where your carrier offers it: texts and short audio go out. Photos, files and video calls wait until Wi-Fi or mobile data is back.
- During a call, whatever is behind the screen no longer uses battery.
</en-US>
<pt-BR>
- Internet por satélite, onde sua operadora oferecer: saem textos e áudios curtos. Fotos, arquivos e chamadas de vídeo esperam o Wi-Fi ou os dados voltarem.
- Durante uma chamada, o que fica atrás da tela deixa de gastar bateria.
</pt-BR>
<fr-FR>
- Internet par satellite, là où votre opérateur le propose : les textes et les audios courts partent. Photos, fichiers et appels vidéo attendent le retour du Wi-Fi ou des données.
- Pendant un appel, ce qui reste derrière l’écran ne consomme plus de batterie.
</fr-FR>

### APK 4008 (F-252 y F-256; 28-12-2026)

<es-419>
- Videollamada más fluida: la imagen se ajusta sola a lo que aguantan los dos teléfonos, y baja si hay calor o poca batería.
- En el mismo Wi-Fi, si la conexión entre los dos teléfonos deja de responder, se cambia antes a otro camino.
</es-419>
<it-IT>
- Videochiamata più fluida: l’immagine si adatta da sola a ciò che reggono i due telefoni e si riduce con il caldo o la batteria scarica.
- Sullo stesso Wi-Fi, se il collegamento tra i due telefoni smette di rispondere, si passa prima a un’altra via.
</it-IT>
<en-US>
- Smoother video calls: the picture adjusts by itself to what both phones can handle, and goes down with heat or low battery.
- On the same Wi-Fi, if the link between the two phones stops responding, it switches to another path sooner.
</en-US>
<pt-BR>
- Chamada de vídeo mais fluida: a imagem se ajusta sozinha ao que os dois telefones aguentam e diminui com calor ou pouca bateria.
- No mesmo Wi-Fi, se a conexão entre os dois telefones parar de responder, muda antes para outro caminho.
</pt-BR>
<fr-FR>
- Appel vidéo plus fluide : l’image s’adapte seule à ce que supportent les deux téléphones, et baisse en cas de chaleur ou de batterie faible.
- Sur le même Wi-Fi, si la liaison entre les deux téléphones ne répond plus, on passe plus tôt par un autre chemin.
</fr-FR>

### APK 4005 (F-248, F-255 y F-257; 28-12-2026)

<es-419>
- Videollamada de cerca: empieza por Bluetooth y sube sola a Wi-Fi directo entre los dos teléfonos, con mejor imagen y sin gastar datos. Si falla, sigue por Bluetooth.
- Si tu Wi-Fi está apagado, te avisa y lo enciendes con un botón.
- El Bluetooth aguanta mejor cuando te quedas sin Wi-Fi ni datos.
</es-419>
<it-IT>
- Videochiamata da vicino: parte con il Bluetooth e passa da sola al Wi-Fi diretto tra i due telefoni, con immagine migliore e senza consumare dati. Se fallisce, continua con il Bluetooth.
- Se il tuo Wi-Fi è spento, ti avvisa e lo accendi con un pulsante.
- Il Bluetooth regge meglio quando resti senza Wi-Fi né dati.
</it-IT>
<en-US>
- Nearby video calls: they start over Bluetooth and move by themselves to direct Wi-Fi between the two phones, with a better picture and no data used. If it fails, the call goes on over Bluetooth.
- If your Wi-Fi is off, you get a notice and turn it on with one button.
- Bluetooth holds up better when you lose Wi-Fi and mobile data.
</en-US>
<pt-BR>
- Chamada de vídeo de perto: começa por Bluetooth e passa sozinha para Wi-Fi direto entre os dois telefones, com imagem melhor e sem gastar dados. Se falhar, continua por Bluetooth.
- Se o seu Wi-Fi estiver desligado, você recebe um aviso e liga com um botão.
- O Bluetooth aguenta melhor quando você fica sem Wi-Fi e sem dados.
</pt-BR>
<fr-FR>
- Appel vidéo à proximité : il commence en Bluetooth et passe tout seul en Wi-Fi direct entre les deux téléphones, avec une meilleure image et sans consommer de données. En cas d’échec, il continue en Bluetooth.
- Si votre Wi-Fi est éteint, un avis vous permet de l’activer d’un bouton.
- Le Bluetooth tient mieux quand vous n’avez plus ni Wi-Fi ni données.
</fr-FR>

### APK 4003 (F-241, F-250, F-253 y F-254; 28-12-2026)

<es-419>
- Videollamada solo con Bluetooth: dos círculos, con la imagen junto a la voz, sin Wi-Fi ni internet. El color del borde dice cómo va la conexión. Los dos con esta versión.
- Modo concierto: una flecha que gira contigo hacia tu compañero, y te avisa cuando ya están juntos.
- Lo que pasa por el teléfono de otro llega y se confirma aunque la app esté cerrada.
</es-419>
<it-IT>
- Videochiamata solo con il Bluetooth: due cerchi, immagine insieme alla voce, senza Wi-Fi né internet. Il colore del bordo dice come va la connessione. Entrambi con questa versione.
- Modalità concerto: una freccia che gira con te verso il tuo compagno e ti avvisa quando siete insieme.
- Ciò che passa dal telefono di un altro arriva e si conferma anche con l’app chiusa.
</it-IT>
<en-US>
- Video call over Bluetooth only: two circles, picture along with the voice, no Wi-Fi or internet. The border color shows how the connection is doing. Both on this version.
- Concert mode: an arrow that turns with you toward your friend, and tells you when you are together.
- What travels through someone else’s phone arrives and is confirmed even with the app closed.
</en-US>
<pt-BR>
- Chamada de vídeo só com Bluetooth: dois círculos, imagem junto com a voz, sem Wi-Fi nem internet. A cor da borda mostra como está a conexão. Os dois com esta versão.
- Modo show: uma seta que gira com você em direção ao seu amigo e avisa quando já estão juntos.
- O que passa pelo telefone de outra pessoa chega e é confirmado mesmo com o app fechado.
</pt-BR>
<fr-FR>
- Appel vidéo en Bluetooth seul : deux cercles, l’image avec la voix, sans Wi-Fi ni internet. La couleur du bord indique l’état de la connexion. Les deux avec cette version.
- Mode concert : une flèche qui tourne avec vous vers votre ami et vous prévient quand vous êtes ensemble.
- Ce qui passe par le téléphone d’un autre arrive et est confirmé même avec l’app fermée.
</fr-FR>

### APK 4000 (F-249 y F-251; 28-12-2026)

<es-419>
- La videollamada ya no se niega cuando hay internet y el Bluetooth también está conectado.
- Ajustes más claros: las actualizaciones están en «Seguridad y privacidad»; el idioma y los fondos, en «Apariencia».
</es-419>
<it-IT>
- La videochiamata non viene più rifiutata quando c’è internet e anche il Bluetooth è collegato.
- Impostazioni più chiare: gli aggiornamenti sono in «Sicurezza e privacy»; lingua e sfondi, in «Aspetto».
</it-IT>
<en-US>
- Video calls are no longer refused when there is internet and Bluetooth is also connected.
- Clearer settings: updates are in “Security and privacy”; language and wallpapers, in “Appearance”.
</en-US>
<pt-BR>
- A chamada de vídeo não é mais recusada quando há internet e o Bluetooth também está conectado.
- Ajustes mais claros: as atualizações ficam em «Segurança e privacidade»; o idioma e os fundos, em «Aparência».
</pt-BR>
<fr-FR>
- L’appel vidéo n’est plus refusé quand il y a internet et que le Bluetooth est aussi connecté.
- Réglages plus clairs : les mises à jour sont dans « Sécurité et confidentialité » ; la langue et les fonds, dans « Apparence ».
</fr-FR>

### APK 3996 (F-245, F-246 y F-247; 28-12-2026)

<es-419>
- Una foto que ya se entregó ya no vuelve a salir entera: menos datos y batería.
- Lo que guardas para otra persona y nadie confirma se intenta menos veces al día. En cuanto se abre su app, sale.
- El diagnóstico ya no cuenta como tardanza el rato con la app cerrada.
</es-419>
<it-IT>
- Una foto già consegnata non viene più rimandata intera: meno dati e batteria.
- Quello che tieni per un’altra persona e nessuno conferma si prova meno volte al giorno. Appena si apre la sua app, parte.
- La diagnosi non conta più come ritardo il tempo con l’app chiusa.
</it-IT>
<en-US>
- A photo that was already delivered is no longer sent in full again: less data and battery.
- What you hold for someone else and nobody confirms is tried fewer times a day. As soon as their app opens, it goes out.
- The diagnosis no longer counts time with the app closed as delay.
</en-US>
<pt-BR>
- Uma foto que já foi entregue não é mais enviada inteira de novo: menos dados e bateria.
- O que você guarda para outra pessoa e ninguém confirma é tentado menos vezes por dia. Assim que o app dela abre, sai.
- O diagnóstico não conta mais como atraso o tempo com o app fechado.
</pt-BR>
<fr-FR>
- Une photo déjà livrée n’est plus renvoyée en entier : moins de données et de batterie.
- Ce que tu gardes pour quelqu’un et que personne ne confirme est essayé moins de fois par jour. Dès que son app s’ouvre, ça part.
- Le diagnostic ne compte plus comme retard le temps avec l’app fermée.
</fr-FR>

### APK 3993 (F-242 y F-244; 28-12-2026)
<es-419>
- En los grupos: si a alguien no se le guardó un mensaje, se le vuelve a mandar y le entra como mensaje normal.
- En los grupos: ya no se piden sin parar las claves de personas que no tienes de contacto.
</es-419>
<it-IT>
- Nei gruppi: se a qualcuno non si è salvato un messaggio, viene rimandato e arriva come un messaggio normale.
- Nei gruppi: non si chiedono più di continuo le chiavi di persone che non hai tra i contatti.
</it-IT>
<en-US>
- In groups: if a message was not saved on someone’s phone, it is sent again and arrives as a normal message.
- In groups: it no longer keeps asking for the keys of people who are not your contacts.
</en-US>
<pt-BR>
- Nos grupos: se uma mensagem não ficou salva para alguém, ela é enviada de novo e chega como mensagem normal.
- Nos grupos: não pede mais sem parar as chaves de pessoas que não são seus contatos.
</pt-BR>
<fr-FR>
- Dans les groupes : si un message n’a pas été enregistré chez quelqu’un, il est renvoyé et arrive comme un message normal.
- Dans les groupes : elle ne demande plus sans arrêt les clés de personnes qui ne sont pas tes contacts.
</fr-FR>

### APK 3990 (F-240 y F-243; 28-12-2026)
<es-419>
- Al volver a la app ya no se conecta otra vez desde cero: menos datos y batería.
- Si un servidor de internet tarda en contestar, pasa antes a otro.
</es-419>
<it-IT>
- Quando torni all’app non si ricollega più da zero: meno dati e batteria.
- Se un server internet tarda a rispondere, passa prima a un altro.
</it-IT>
<en-US>
- When you come back to the app it no longer reconnects from scratch: less data and battery.
- If an internet server is slow to answer, it moves to another one sooner.
</en-US>
<pt-BR>
- Ao voltar ao app, ele não se conecta mais do zero: menos dados e bateria.
- Se um servidor de internet demora a responder, passa antes para outro.
</pt-BR>
<fr-FR>
- Au retour dans l’app, elle ne se reconnecte plus de zéro : moins de données et de batterie.
- Si un serveur internet tarde à répondre, elle passe plus vite à un autre.
</fr-FR>

### APK 3981 (F-226, F-237 y F-239; 28-12-2026)
<es-419>
- Con la app detrás gasta menos datos y batería: ya no escuchan a la vez la app y el teléfono.
- Abre más ligera: varias pantallas se cargan solo cuando las tocas.
- Si se corta la bajada de una versión nueva, sigue desde donde iba.
</es-419>
<it-IT>
- Con l’app in secondo piano consuma meno dati e batteria: l’app e il telefono non ascoltano più insieme.
- Si apre più leggera: diverse schermate si caricano solo quando le tocchi.
- Se il download di una nuova versione si interrompe, riprende da dove era.
</it-IT>
<en-US>
- In the background it uses less data and battery: the app and the phone no longer listen at the same time.
- It opens lighter: several screens load only when you tap them.
- If downloading a new version is cut off, it continues where it left off.
</en-US>
<pt-BR>
- Em segundo plano gasta menos dados e bateria: o app e o telefone não escutam mais ao mesmo tempo.
- Abre mais leve: várias telas só carregam quando você toca nelas.
- Se o download de uma nova versão for interrompido, continua de onde parou.
</pt-BR>
<fr-FR>
- En arrière-plan, elle utilise moins de données et de batterie : l’app et le téléphone n’écoutent plus en même temps.
- Elle s’ouvre plus légère : plusieurs écrans ne se chargent que quand tu les touches.
- Si le téléchargement d’une nouvelle version est coupé, il reprend où il en était.
</fr-FR>

### APK 3978 (F-236, F-234, F-235 y resto de F-230; 28-12-2026)
<es-419>
- La conexión por internet con tus contactos ya no aparece y desaparece cuando el otro tiene la app detrás.
- En las videollamadas de grupo la imagen también se para menos.
</es-419>
<it-IT>
- La connessione internet con i tuoi contatti non va più e viene quando l’altro ha l’app in secondo piano.
- Anche nelle videochiamate di gruppo l’immagine si blocca meno.
</it-IT>
<en-US>
- The internet connection with your contacts no longer comes and goes when the other person has the app in the background.
- The picture also freezes less in group video calls.
</en-US>
<pt-BR>
- A conexão pela internet com seus contatos não fica mais indo e voltando quando o outro está com o app em segundo plano.
- Nas chamadas de vídeo em grupo a imagem também trava menos.
</pt-BR>
<fr-FR>
- La connexion Internet avec tes contacts ne va et vient plus quand l’autre a l’app en arrière-plan.
- L’image se fige moins aussi dans les appels vidéo de groupe.
</fr-FR>

### APK 3976 (F-230 y F-233; 28-12-2026)
<es-419>
- Contesta desde la notificación: tu respuesta sale en ese momento, sin abrir la app. Ábrela una vez después de actualizar.
- Un mensaje que se quedaba sin entregar aunque los dos tuvieran internet ahora se manda de nuevo y llega.
</es-419>
<it-IT>
- Rispondi dalla notifica: la risposta parte subito, senza aprire l’app. Aprila una volta dopo l’aggiornamento.
- Un messaggio che restava non consegnato anche con internet su entrambi i telefoni ora viene rinviato e arriva.
</it-IT>
<en-US>
- Reply from the notification: your answer goes out right away, without opening the app. Open it once after updating.
- A message that stayed undelivered even with both phones online is now sent again and arrives.
</en-US>
<pt-BR>
- Responda pela notificação: sua resposta sai na hora, sem abrir o app. Abra-o uma vez depois de atualizar.
- Uma mensagem que ficava sem ser entregue mesmo com internet nos dois celulares agora é reenviada e chega.
</pt-BR>
<fr-FR>
- Réponds depuis la notification : ta réponse part aussitôt, sans ouvrir l’app. Ouvre-la une fois après la mise à jour.
- Un message qui restait non remis alors que les deux téléphones avaient internet est maintenant renvoyé et arrive.
</fr-FR>

### APK 3974 (F-228 y F-232; 28-12-2026)
<es-419>
- En un grupo, a quien invitaste y todavía no acepta le sale «Invitación enviada», y puedes cancelarla.
- En la videollamada la imagen se para menos cuando la conexión falla un momento.
</es-419>
<it-IT>
- In un gruppo, chi hai invitato e non ha ancora accettato appare come «Invito inviato», e puoi annullarlo.
- Nella videochiamata l’immagine si blocca meno quando la connessione cede per un attimo.
</it-IT>
<en-US>
- In a group, people you invited who haven’t accepted yet show “Invitation sent”, and you can cancel it.
- In video calls the picture freezes less when the connection drops for a moment.
</en-US>
<pt-BR>
- Em um grupo, quem você convidou e ainda não aceitou aparece com «Convite enviado», e você pode cancelar.
- Na chamada de vídeo a imagem trava menos quando a conexão falha por um instante.
</pt-BR>
<fr-FR>
- Dans un groupe, les personnes invitées qui n’ont pas encore accepté affichent « Invitation envoyée », et tu peux l’annuler.
- En appel vidéo, l’image se fige moins quand la connexion faiblit un instant.
</fr-FR>

### APK 3968 (F-229 y F-231; 27-12-2026)
<es-419>
- En la videollamada, los botones de abajo vuelven siempre que tocas la pantalla, aunque hayas cambiado de imagen o salido y vuelto.
- Escribe a un contacto que te compartieron: recibe tu solicitud y, cuando la acepta, envías tus mensajes.
- Contesta desde la notificación: tu mensaje sale en el momento, sin abrir la app.
</es-419>
<it-IT>
- Nella videochiamata, i pulsanti in basso tornano sempre quando tocchi lo schermo, anche se hai cambiato immagine o sei uscito e rientrato.
- Scrivi a un contatto che ti hanno condiviso: riceve la tua richiesta e, quando la accetta, invii i tuoi messaggi.
- Rispondi dalla notifica: il tuo messaggio parte subito, senza aprire l’app.
</it-IT>
<en-US>
- In video calls, the bottom buttons always come back when you tap the screen, even after swapping images or leaving and returning.
- Write to a contact someone shared with you: they get your request and, once they accept, you send your messages.
- Reply from the notification: your message goes out right away, without opening the app.
</en-US>
<pt-BR>
- Na videochamada, os botões de baixo sempre voltam quando você toca na tela, mesmo depois de trocar de imagem ou sair e voltar.
- Escreva para um contato que compartilharam com você: ele recebe sua solicitação e, quando aceita, você envia suas mensagens.
- Responda pela notificação: sua mensagem sai na hora, sem abrir o app.
</pt-BR>
<fr-FR>
- En appel vidéo, les boutons du bas reviennent toujours quand tu touches l’écran, même après avoir changé d’image ou être sorti puis revenu.
- Écris à un contact qu’on t’a partagé : il reçoit ta demande et, quand il l’accepte, tu envoies tes messages.
- Réponds depuis la notification : ton message part tout de suite, sans ouvrir l’app.
</fr-FR>

### APK 3966 (F-224 y F-225; 27-12-2026)
<es-419>
- Pasa tu cuenta a otro teléfono aunque no tengas huella: un contacto de confianza confirma que eres tú.
- Si tu cuenta quedó cerrada en un teléfono, puedes traerla de vuelta ahí sin reinstalar.
</es-419>
<it-IT>
- Passa il tuo account a un altro telefono anche senza impronta: un contatto fidato conferma che sei tu.
- Se il tuo account è rimasto chiuso su un telefono, puoi riportarlo lì senza reinstallare.
</it-IT>
<en-US>
- Move your account to another phone even without a fingerprint: a trusted contact confirms it is you.
- If your account was closed on a phone, you can bring it back there without reinstalling.
</en-US>
<pt-BR>
- Passe sua conta para outro telefone mesmo sem digital: um contato de confiança confirma que é você.
- Se sua conta ficou fechada em um telefone, você pode trazê-la de volta sem reinstalar.
</pt-BR>
<fr-FR>
- Passe ton compte sur un autre téléphone même sans empreinte : un contact de confiance confirme que c’est toi.
- Si ton compte est resté fermé sur un téléphone, tu peux l’y ramener sans réinstaller.
</fr-FR>

### APK 3964 (F-221; 27-12-2026)
<es-419>
- En los grupos, cada persona sale con su propio nombre de Nexbeat, igual para todos y desde que entra.
- Gasta menos datos móviles: ya no vuelve a bajar lo que ya tenía.
- Menos trabajo para tu teléfono en Wi-Fi.
</es-419>
<it-IT>
- Nei gruppi ogni persona appare con il proprio nome Nexbeat, uguale per tutti e da quando entra.
- Consuma meno dati mobili: non scarica di nuovo ciò che aveva già.
- Meno lavoro per il telefono in Wi-Fi.
</it-IT>
<en-US>
- In groups, each person shows their own Nexbeat name, the same for everyone and from the moment they join.
- Uses less mobile data: it no longer downloads again what it already had.
- Less work for your phone on Wi-Fi.
</en-US>
<pt-BR>
- Nos grupos, cada pessoa aparece com seu próprio nome no Nexbeat, igual para todos e desde que entra.
- Gasta menos dados móveis: não baixa de novo o que já tinha.
- Menos trabalho para o telefone no Wi-Fi.
</pt-BR>
<fr-FR>
- Dans les groupes, chaque personne apparaît avec son propre nom Nexbeat, le même pour tous et dès son arrivée.
- Consomme moins de données mobiles : ne retélécharge plus ce qu’il avait déjà.
- Moins de travail pour ton téléphone en Wi-Fi.
</fr-FR>

### APK 3961 (F-226, F-227; 27-12-2026)
<es-419>
- Nuevo: prueba guiada para escribirte sin internet con alguien que está cerca. Puedes omitirla cuando quieras.
- Gasta menos batería cuando estás en el mismo Wi-Fi que tus contactos.
</es-419>
<it-IT>
- Novità: prova guidata per scriverti senza internet con chi è vicino. Puoi saltarla quando vuoi.
- Consuma meno batteria quando sei sulla stessa rete Wi-Fi dei tuoi contatti.
</it-IT>
<en-US>
- New: a guided test to message someone nearby without internet. You can skip it at any time.
- Uses less battery when you are on the same Wi-Fi as your contacts.
</en-US>
<pt-BR>
- Novo: teste guiado para conversar sem internet com quem está perto. Você pode pular quando quiser.
- Gasta menos bateria quando você está no mesmo Wi-Fi que seus contatos.
</pt-BR>
<fr-FR>
- Nouveau : un essai guidé pour écrire sans internet à quelqu’un de proche. Tu peux le passer quand tu veux.
- Consomme moins de batterie quand tu es sur le même Wi-Fi que tes contacts.
</fr-FR>

### APK 3958 (inicio, borrar datos de internet, pasar cuenta; 27-12-2026)
<es-419>
- Pasar tu cuenta a otro teléfono pide tu huella. Si recuperas tu cuenta en otro, en el anterior se cierra.
- Puedes borrar tus datos de internet desde Ajustes.
- Empezar es más corto: una sola pantalla.
</es-419>
<it-IT>
- Per passare l'account a un altro telefono serve la tua impronta. Se lo recuperi su un altro, sul precedente si chiude.
- Puoi eliminare i tuoi dati da internet nelle Impostazioni.
- L'inizio è più breve: una sola schermata.
</it-IT>
<en-US>
- Moving your account to another phone asks for your fingerprint. If you recover it on another one, it closes on the old phone.
- You can delete your internet data in Settings.
- Getting started is shorter: just one screen.
</en-US>
<pt-BR>
- Passar sua conta para outro telefone pede sua digital. Se você a recuperar em outro, ela se fecha no anterior.
- Você pode apagar seus dados da internet nos Ajustes.
- Começar ficou mais curto: uma só tela.
</pt-BR>
<fr-FR>
- Transférer ton compte vers un autre téléphone demande ton empreinte. Si tu le récupères ailleurs, il se ferme sur l’ancien.
- Tu peux supprimer tes données internet dans les Réglages.
- Démarrer est plus court : un seul écran.
</fr-FR>

### APK 3955 (F-220, F-222, F-223; 27-12-2026)
<es-419>
- Al buscar a alguien por su ID, ves su foto y su nombre antes de mandar la solicitud.
- Cuando ven tu último mensaje, los anteriores se marcan como vistos al mismo tiempo.
- En los grupos, lo que escribe alguien recién agregado ya no se pierde.
</es-419>
<it-IT>
- Quando cerchi qualcuno con il suo ID, vedi foto e nome prima di inviare la richiesta.
- Quando vedono il tuo ultimo messaggio, i precedenti risultano visti nello stesso momento.
- Nei gruppi non si perde più ciò che scrive chi è appena stato aggiunto.
</it-IT>
<en-US>
- When you look someone up by ID, you see their photo and name before sending the request.
- When your last message is seen, the earlier ones are marked as seen at the same time.
- In groups, messages from someone just added no longer get lost.
</en-US>
<pt-BR>
- Ao buscar alguém pelo ID, você vê a foto e o nome antes de enviar a solicitação.
- Quando veem sua última mensagem, as anteriores são marcadas como vistas ao mesmo tempo.
- Nos grupos, o que escreve quem acabou de entrar não se perde mais.
</pt-BR>
<fr-FR>
- En cherchant quelqu'un par son ID, tu vois sa photo et son nom avant d'envoyer la demande.
- Quand ton dernier message est vu, les précédents sont marqués vus en même temps.
- Dans les groupes, les messages d'une personne tout juste ajoutée ne se perdent plus.
</fr-FR>

### APK 3952 (F-218, F-219, F-102; 27-12-2026)
<es-419>
- Si te equivocas, ya puedes cancelar una solicitud que mandaste.
- Si saliste de un grupo y te vuelven a invitar, te llega la solicitud igual que la primera vez.
</es-419>
<it-IT>
- Se sbagli, ora puoi annullare una richiesta che hai inviato.
- Se sei uscito da un gruppo e ti invitano di nuovo, ricevi la richiesta come la prima volta.
</it-IT>
<en-US>
- If you make a mistake, you can now cancel a request you sent.
- If you left a group and are invited again, you get the request just like the first time.
</en-US>
<pt-BR>
- Se você errar, agora pode cancelar uma solicitação que enviou.
- Se você saiu de um grupo e convidarem você de novo, a solicitação chega como da primeira vez.
</pt-BR>
<fr-FR>
- En cas d'erreur, tu peux maintenant annuler une demande envoyée.
- Si tu as quitté un groupe et qu'on t'invite à nouveau, tu reçois la demande comme la première fois.
</fr-FR>

### APK 3948 (F-38, SEG-T; 27-12-2026)
<es-419>
- Videollamada sin internet ni red Wi-Fi: si están cerca y los teléfonos lo permiten, se conectan entre ellos.
- Suena de inmediato; si el video no se logra, la llamada sigue con voz y te avisa.
- Si cierras la app con una foto a medio respaldar, termina al volver a abrirla.
</es-419>
<it-IT>
- Videochiamata senza internet né rete Wi-Fi: se siete vicini e i telefoni lo permettono, si collegano tra loro.
- Squilla subito; se il video non riesce, la chiamata continua a voce e ti avvisa.
- Se chiudi l'app con una foto salvata a metà, finisce quando la riapri.
</it-IT>
<en-US>
- Video calls with no internet or Wi-Fi network: if you are close and the phones allow it, they connect to each other.
- It rings right away; if video fails, the call continues with voice and tells you.
- If you close the app while a photo is half backed up, it finishes when you reopen it.
</en-US>
<pt-BR>
- Videochamada sem internet nem rede Wi-Fi: se estiverem perto e os celulares permitirem, eles se conectam entre si.
- Toca na hora; se o vídeo não der certo, a chamada segue com voz e avisa você.
- Se você fechar o app com uma foto pela metade, ela termina ao abrir de novo.
</pt-BR>
<fr-FR>
- Appel vidéo sans internet ni réseau Wi-Fi : si vous êtes proches et que les téléphones le permettent, ils se connectent entre eux.
- Ça sonne tout de suite ; si la vidéo échoue, l'appel continue en voix et te prévient.
- Si tu fermes l'app avec une photo à moitié sauvegardée, elle finit à la réouverture.
</fr-FR>

### APK 3946 (D-19, foto con segunda copia detrás; 27-12-2026)
<es-419>
- Al minimizar una llamada ves un cronómetro, y gasta menos batería.
- Si la llamada por Bluetooth va floja, te avisa: «Tienes una señal débil».
- El aviso de Bluetooth del chat se quita solo cuando el mensaje llega.
- Con internet lento, las fotos llegan antes.
- Tu teléfono y tu correo ya no se muestran a tus contactos.
- El juego de bloques ahora se llama Bloques.
- En el modo concierto, si los dos teléfonos lo permiten, ves a cuántos metros está y hacia dónde.
</es-419>
<it-IT>
- Riducendo una chiamata vedi un cronometro, e consuma meno batteria.
- Se la chiamata via Bluetooth è debole, ti avvisa: «Hai un segnale debole».
- L'avviso Bluetooth della chat sparisce da solo quando il messaggio arriva.
- Con internet lento, le foto arrivano prima.
- Il tuo telefono e la tua email non sono più mostrati ai contatti.
- Il gioco dei blocchi ora si chiama Blocchi.
- In modalità concerto, se entrambi i telefoni lo permettono, vedi a quanti metri è e in che direzione.
</it-IT>
<en-US>
- When you minimize a call you see a timer, and it uses less battery.
- If a Bluetooth call is weak, it tells you: "Your signal is weak".
- The Bluetooth notice in the chat goes away once the message arrives.
- On slow internet, photos arrive sooner.
- Your phone number and email are no longer shown to your contacts.
- The block game is now called Blocks.
- In concert mode, if both phones support it, you see how many meters away they are and which way.
</en-US>
<pt-BR>
- Ao minimizar uma chamada você vê um cronômetro, e gasta menos bateria.
- Se a chamada por Bluetooth estiver fraca, ele avisa: «Seu sinal está fraco».
- O aviso de Bluetooth do chat some sozinho quando a mensagem chega.
- Com internet lenta, as fotos chegam antes.
- Seu telefone e seu e-mail não aparecem mais para seus contatos.
- O jogo de blocos agora se chama Blocos.
- No modo show, se os dois celulares permitirem, você vê a quantos metros a pessoa está e para que lado.
</pt-BR>
<fr-FR>
- En réduisant un appel, tu vois un chronomètre, et il consomme moins.
- Si l'appel Bluetooth est faible, il te prévient : « Ton signal est faible ».
- L'avis Bluetooth du chat disparaît quand le message arrive.
- Avec un internet lent, les photos arrivent plus tôt.
- Ton téléphone et ton e-mail ne sont plus montrés à tes contacts.
- Le jeu de blocs s'appelle maintenant Blocs.
- En mode concert, si les deux téléphones le permettent, tu vois à combien de mètres il est et dans quelle direction.
</fr-FR>

### APK 3943 (F-104 y F-195; 27-12-2026)
<es-419>
- Al bloquear a un desconocido puedes señalarlo: con tres señales, a quien reciba su solicitud le sale un aviso.
- En las solicitudes se ve cuántos contactos tienen en común.
- Un mensaje que iba por el teléfono de un amigo sin internet sale ya, en cuanto hay otro camino.
- Se confirman más mensajes cuando la app está cerrada.
</es-419>
<it-IT>
- Quando blocchi uno sconosciuto puoi segnalarlo: con tre segnalazioni, chi riceve una sua richiesta vede un avviso.
- Nelle richieste vedi quanti contatti avete in comune.
- Un messaggio affidato al telefono di un amico senza internet parte subito appena c'è un'altra strada.
- Più messaggi vengono confermati quando l'app è chiusa.
</it-IT>
<en-US>
- When you block a stranger you can flag them: with three flags, whoever gets their request sees a warning.
- Requests show how many contacts you have in common.
- A message going through a friend's phone with no internet now leaves as soon as there is another path.
- More messages are confirmed when the app is closed.
</en-US>
<pt-BR>
- Ao bloquear um desconhecido você pode sinalizá-lo: com três sinais, quem receber a solicitação vê um aviso.
- Nas solicitações aparece quantos contatos vocês têm em comum.
- Uma mensagem que ia pelo celular de um amigo sem internet sai assim que há outro caminho.
- Mais mensagens são confirmadas com o app fechado.
</pt-BR>
<fr-FR>
- En bloquant un inconnu, tu peux le signaler : avec trois signalements, celui qui reçoit sa demande voit un avertissement.
- Les demandes montrent combien de contacts vous avez en commun.
- Un message passant par le téléphone d'un ami sans internet part dès qu'un autre chemin existe.
- Plus de messages sont confirmés quand l'app est fermée.
</fr-FR>

### APK 3939 (F-212, F-206 y F-199; 27-12-2026)
<es-419>
- Con la app cerrada, los mensajes que llegan gastan menos datos y batería.
- Con la pantalla apagada, los teléfonos cercanos despiertan menos al tuyo.
- La pista de los estados ya no sale debajo de otra ventana.
- Un teléfono que lleva rato quieto se sigue reconociendo por Bluetooth.
</es-419>
<it-IT>
- Con l'app chiusa, i messaggi in arrivo consumano meno dati e batteria.
- A schermo spento, i telefoni vicini risvegliano meno il tuo.
- Il suggerimento degli stati non appare più sotto un'altra finestra.
- Un telefono fermo da un po' viene ancora riconosciuto via Bluetooth.
</it-IT>
<en-US>
- With the app closed, incoming messages use less data and battery.
- With the screen off, nearby phones wake yours less often.
- The status tip no longer appears underneath another window.
- A phone that has been still for a while is still recognized over Bluetooth.
</en-US>
<pt-BR>
- Com o app fechado, as mensagens que chegam gastam menos dados e bateria.
- Com a tela apagada, os celulares próximos despertam menos o seu.
- A dica dos status não aparece mais embaixo de outra janela.
- Um celular parado há algum tempo continua sendo reconhecido por Bluetooth.
</pt-BR>
<fr-FR>
- App fermée, les messages reçus consomment moins de données et de batterie.
- Écran éteint, les téléphones proches réveillent moins le tien.
- L'astuce des statuts n'apparaît plus sous une autre fenêtre.
- Un téléphone immobile depuis un moment reste reconnu en Bluetooth.
</fr-FR>

### APK 3935 (F-217 y F-210; 27-12-2026)
<es-419>
- Si el otro teléfono está dormido y no confirma, tu mensaje cambia de camino en vez de repetirse una y otra vez: menos batería y datos.
- Si en una llamada uno pierde el Wi-Fi y vuelve, el video regresa en unos segundos.
- En las llamadas de grupo por Bluetooth con poca señal, la voz ya no se atrasa.
- Durante una llamada, lo que puede esperar espera a que cuelgues, y por el mismo Wi-Fi se mandan menos datos: menos batería.
</es-419>
<it-IT>
- Se l'altro telefono è inattivo e non conferma, il tuo messaggio cambia strada invece di ripetersi più volte: meno batteria e dati.
- Se durante una chiamata uno perde il Wi-Fi e poi torna, il video riprende in pochi secondi.
- Nelle chiamate di gruppo via Bluetooth con poco segnale, la voce non resta più indietro.
- Durante una chiamata, ciò che può attendere aspetta la fine, e sulla stessa Wi-Fi si inviano meno dati: meno batteria.
</it-IT>
<en-US>
- If the other phone is asleep and doesn't confirm, your message takes another path instead of repeating over and over: less battery and data.
- If someone loses Wi-Fi during a call and it comes back, video returns in a few seconds.
- In Bluetooth group calls with weak signal, the voice no longer falls behind.
- During a call, whatever can wait waits until you hang up, and less data is sent on the same Wi-Fi: less battery.
</en-US>
<pt-BR>
- Se o outro celular está inativo e não confirma, sua mensagem muda de caminho em vez de se repetir várias vezes: menos bateria e dados.
- Se alguém perde o Wi-Fi numa chamada e ele volta, o vídeo retorna em poucos segundos.
- Nas chamadas em grupo por Bluetooth com sinal fraco, a voz não fica mais atrasada.
- Durante uma chamada, o que pode esperar espera você desligar, e no mesmo Wi-Fi vão menos dados: menos bateria.
</pt-BR>
<fr-FR>
- Si l'autre téléphone est en veille et ne confirme pas, ton message change de chemin au lieu de se répéter sans cesse : moins de batterie et de données.
- Si quelqu'un perd le Wi-Fi pendant un appel et qu'il revient, la vidéo reprend en quelques secondes.
- Dans les appels de groupe Bluetooth avec peu de signal, la voix ne prend plus de retard.
- Pendant un appel, ce qui peut attendre attend la fin, et moins de données passent sur le même Wi-Fi : moins de batterie.
</fr-FR>

### APK 3932 (F-215 y F-216; 27-12-2026)
<es-419>
- Al cerrar y abrir la app, se bajan de nuevo muchos menos mensajes de los que tu teléfono ya tenía: menos datos y batería.
- Si dos personas se agregan casi al mismo tiempo, a las dos les aparece la aceptación.
- Durante una llamada, lo que se mueve detrás y no se ve ya no gasta batería.
- El Bluetooth, el micrófono y tu cámara gastan menos en las llamadas.
- En una llamada por Bluetooth con poca señal, la voz ya no se va atrasando.
</es-419>
<it-IT>
- Quando chiudi e riapri l'app, si riscaricano molti meno messaggi già presenti sul telefono: meno dati e batteria.
- Se due persone si aggiungono quasi insieme, l'accettazione appare a entrambe.
- Durante una chiamata, ciò che si muove dietro e non si vede non consuma più batteria.
- Bluetooth, microfono e fotocamera consumano meno in chiamata.
- In una chiamata via Bluetooth con poco segnale, la voce non resta più indietro.
</it-IT>
<en-US>
- When you close and reopen the app, far fewer messages your phone already had are downloaded again: less data and battery.
- If two people add each other at almost the same time, both now see the acceptance.
- During a call, anything moving behind it that you can't see no longer uses battery.
- Bluetooth, the microphone and your camera use less power in calls.
- In a Bluetooth call with weak signal, the voice no longer falls behind.
</en-US>
<pt-BR>
- Ao fechar e abrir o app, são baixadas de novo bem menos mensagens que seu celular já tinha: menos dados e bateria.
- Se duas pessoas se adicionam quase ao mesmo tempo, a aceitação aparece para as duas.
- Durante uma chamada, o que se move atrás e não aparece já não gasta bateria.
- O Bluetooth, o microfone e sua câmera gastam menos nas chamadas.
- Em uma chamada por Bluetooth com sinal fraco, a voz não fica mais atrasada.
</pt-BR>
<fr-FR>
- Quand tu fermes et rouvres l'app, bien moins de messages déjà présents sur ton téléphone sont retéléchargés : moins de données et de batterie.
- Si deux personnes s'ajoutent presque en même temps, l'acceptation apparaît chez les deux.
- Pendant un appel, ce qui bouge derrière sans être vu ne consomme plus de batterie.
- Le Bluetooth, le micro et ta caméra consomment moins en appel.
- Dans un appel Bluetooth avec peu de signal, la voix ne prend plus de retard.
</fr-FR>

### APK 3926 (F-211, F-213 y F-214; 26-12-2026)
<es-419>
- Con contactos lejos y mensajes pendientes, la app deja de releer los chats cada segundo: menos procesador, batería y calor.
- El teléfono se duerme antes después de recibir un mensaje.
- Las actualizaciones siguientes pesan unos 12 MB menos en teléfonos de 64 bits (casi todos).
</es-419>
<it-IT>
- Con contatti lontani e messaggi in attesa, l'app non rilegge più le chat ogni secondo: meno processore, batteria e calore.
- Il telefono torna a dormire prima dopo aver ricevuto un messaggio.
- I prossimi aggiornamenti pesano circa 12 MB in meno sui telefoni a 64 bit (quasi tutti).
</it-IT>
<en-US>
- With faraway contacts and pending messages, the app no longer rereads your chats every second: less processor, battery and heat.
- The phone goes back to sleep sooner after receiving a message.
- Future updates are about 12 MB smaller on 64-bit phones (almost all of them).
</en-US>
<pt-BR>
- Com contatos longe e mensagens pendentes, o app deixa de reler as conversas a cada segundo: menos processador, bateria e calor.
- O celular volta a dormir mais cedo depois de receber uma mensagem.
- As próximas atualizações pesam cerca de 12 MB a menos em celulares de 64 bits (quase todos).
</pt-BR>
<fr-FR>
- Avec des contacts éloignés et des messages en attente, l'app ne relit plus les chats chaque seconde : moins de processeur, de batterie et de chaleur.
- Le téléphone se rendort plus tôt après avoir reçu un message.
- Les prochaines mises à jour pèsent environ 12 Mo de moins sur les téléphones 64 bits (presque tous).
</fr-FR>

### APK 3924 (F-208 y F-210; 26-12-2026)
<es-419>
- Las notas de voz, fotos y stickers llegan en cuanto el otro teléfono despierta, igual que los textos.
- La videollamada puede usar la pieza de video del teléfono, que gasta menos batería. En esta versión se turna cada 2 minutos con la forma de antes para medir cuál gasta menos.
</es-419>
<it-IT>
- Messaggi vocali, foto e sticker arrivano appena l'altro telefono si sveglia, come i testi.
- La videochiamata può usare il chip video del telefono, che consuma meno batteria. In questa versione si alterna ogni 2 minuti con il modo di prima per misurare quale consuma meno.
</it-IT>
<en-US>
- Voice notes, photos and stickers arrive as soon as the other phone wakes up, just like texts.
- Video calls can use the phone's video chip, which uses less battery. In this version it alternates every 2 minutes with the previous way to measure which one uses less.
</en-US>
<pt-BR>
- Áudios, fotos e figurinhas chegam assim que o outro celular acorda, como os textos.
- A videochamada pode usar o chip de vídeo do celular, que gasta menos bateria. Nesta versão ela alterna a cada 2 minutos com o modo anterior para medir qual gasta menos.
</pt-BR>
<fr-FR>
- Les vocaux, photos et stickers arrivent dès que l'autre téléphone se réveille, comme les textes.
- L'appel vidéo peut utiliser la puce vidéo du téléphone, qui consomme moins de batterie. Dans cette version, il alterne toutes les 2 minutes avec l'ancienne méthode pour mesurer laquelle consomme le moins.
</fr-FR>

### APK 3922 (F-209 y la huella; 26-12-2026)
<es-419>
- Los avisos internos entre teléfonos ya no aparecen como un mensaje raro en el chat.
- Para decir «Sí, soy yo» cuando alguien recupera tu cuenta, ahora hace falta tu huella. Una huella nueva espera 3 días.
- En el modo concierto se ve de hace cuánto es la ubicación de tu amigo.
</es-419>
<it-IT>
- Gli avvisi interni tra telefoni non appaiono più come un messaggio strano nella chat.
- Per dire «Sì, sono io» quando qualcuno recupera il tuo account ora serve la tua impronta. Un'impronta nuova aspetta 3 giorni.
- In modalità concerto vedi a quanto tempo fa risale la posizione del tuo amico.
</it-IT>
<en-US>
- Internal notices between phones no longer show up as a strange message in the chat.
- To say “Yes, it's me” when someone recovers your account, your fingerprint is now required. A new fingerprint waits 3 days.
- In concert mode you can see how old your friend's location is.
</en-US>
<pt-BR>
- Os avisos internos entre celulares não aparecem mais como uma mensagem estranha na conversa.
- Para dizer «Sim, sou eu» quando alguém recupera sua conta, agora é preciso sua digital. Uma digital nova espera 3 dias.
- No modo show você vê de quanto tempo atrás é a localização do seu amigo.
</pt-BR>
<fr-FR>
- Les avis internes entre téléphones n'apparaissent plus comme un message étrange dans le chat.
- Pour dire « Oui, c'est moi » quand quelqu'un récupère ton compte, il faut maintenant ton empreinte. Une nouvelle empreinte attend 3 jours.
- En mode concert, tu vois de quand date la position de ton ami.
</fr-FR>

### APK 3919 (F-102 y F-207; 26-12-2026)
<es-419>
- Si el Bluetooth está apagado y tu mensaje no llega, el chat te avisa y lo activas ahí mismo.
- Con internet muy lento, las notas de voz y las fotos salen más rápido y gastan menos datos.
- El diagnóstico ahora compara cuánta batería y cuántos datos gasta cada versión con la anterior, y la temperatura del teléfono.
</es-419>
<it-IT>
- Se il Bluetooth è spento e il messaggio non arriva, la chat ti avvisa e puoi attivarlo lì.
- Con internet molto lento, i messaggi vocali e le foto partono più in fretta e usano meno dati.
- La diagnostica ora confronta quanta batteria e quanti dati usa ogni versione rispetto alla precedente, e la temperatura del telefono.
</it-IT>
<en-US>
- If Bluetooth is off and your message isn’t getting through, the chat tells you and you can turn it on there.
- On very slow internet, voice notes and photos send faster and use less data.
- Diagnostics now compare how much battery and data each version uses against the previous one, plus the phone’s temperature.
</en-US>
<pt-BR>
- Se o Bluetooth estiver desligado e a mensagem não chegar, a conversa avisa e você o ativa ali mesmo.
- Com internet muito lenta, as mensagens de voz e as fotos saem mais rápido e gastam menos dados.
- O diagnóstico agora compara quanta bateria e quantos dados cada versão gasta com a anterior, e a temperatura do telefone.
</pt-BR>
<fr-FR>
- Si le Bluetooth est éteint et que ton message n’arrive pas, la discussion te prévient et tu l’actives sur place.
- Avec un internet très lent, les messages vocaux et les photos partent plus vite et utilisent moins de données.
- Le diagnostic compare maintenant la batterie et les données utilisées par chaque version avec la précédente, et la température du téléphone.
</fr-FR>

### APK 3909 (F-126 y F-189; 26-12-2026)
<es-419>
- En las llamadas, la voz se corta menos cuando el teléfono está muy ocupado.
- Si queda una conexión Bluetooth de más con un contacto, Nexbeat cierra la que sobra: gasta menos batería.
</es-419>
<it-IT>
- Nelle chiamate la voce si interrompe meno quando il telefono è molto occupato.
- Se resta una connessione Bluetooth di troppo con un contatto, Nexbeat chiude quella in più: consuma meno batteria.
</it-IT>
<en-US>
- On calls, voices cut out less when the phone is very busy.
- If an extra Bluetooth connection to a contact is left open, Nexbeat closes it: it uses less battery.
</en-US>
<pt-BR>
- Nas chamadas, a voz corta menos quando o telefone está muito ocupado.
- Se sobrar uma conexão Bluetooth repetida com um contato, o Nexbeat fecha a que está a mais: gasta menos bateria.
</pt-BR>
<fr-FR>
- Pendant les appels, la voix se coupe moins quand le téléphone est très occupé.
- S’il reste une connexion Bluetooth en trop avec un contact, Nexbeat la ferme : il consomme moins de batterie.
</fr-FR>

### APK 3907 (F-191 y F-197; 26-12-2026)
<es-419>
- Nexbeat gasta menos datos y batería cuando no lo usas.
- Al salir de la app y volver, los mensajes siguen llegando sin hueco.
- Si alguien cuelga antes de que tu teléfono suene, queda «Llamada perdida» y ya no suena después.
</es-419>
<it-IT>
- Nexbeat consuma meno dati e batteria quando non lo usi.
- Quando esci dall’app e torni, i messaggi continuano ad arrivare senza vuoti.
- Se qualcuno riattacca prima che il telefono squilli, resta «Chiamata persa» e non squilla dopo.
</it-IT>
<en-US>
- Nexbeat uses less data and battery when you’re not using it.
- When you leave the app and come back, messages keep arriving without a gap.
- If someone hangs up before your phone rings, you see “Missed call” and it no longer rings afterwards.
</en-US>
<pt-BR>
- O Nexbeat gasta menos dados e bateria quando você não está usando.
- Ao sair do app e voltar, as mensagens continuam chegando sem intervalo.
- Se alguém desligar antes de o telefone tocar, fica “Chamada perdida” e ele não toca depois.
</pt-BR>
<fr-FR>
- Nexbeat consomme moins de données et de batterie quand tu ne l’utilises pas.
- Quand tu quittes l’app et y reviens, les messages continuent d’arriver sans trou.
- Si quelqu’un raccroche avant que ton téléphone sonne, il reste « Appel manqué » et il ne sonne plus ensuite.
</fr-FR>

### APK 3905 (F-204 y F-205; 26-12-2026)
<es-419>
- 11 idiomas nuevos: persa, urdu, birmano, suajili, amárico, bengalí, pastún, nepalí, hausa, criollo haitiano y malgache.
- El pulpito de cuando alguien escribe se va a los 3 segundos de que deja de escribir.
- El latigazo ahora se llama «Sacudida».
</es-419>
<it-IT>
- 11 lingue nuove: persiano, urdu, birmano, swahili, amarico, bengalese, pashto, nepalese, hausa, creolo haitiano e malgascio.
- Il polpetto di chi scrive sparisce 3 secondi dopo che la persona smette.
- La frustata ora si chiama «Scrollone».
</it-IT>
<en-US>
- 11 new languages: Persian, Urdu, Burmese, Swahili, Amharic, Bengali, Pashto, Nepali, Hausa, Haitian Creole and Malagasy.
- The little typing octopus goes away 3 seconds after the person stops typing.
- The whip is now called “Shake”.
</en-US>
<pt-BR>
- 11 idiomas novos: persa, urdu, birmanês, suaíli, amárico, bengali, pastó, nepalês, hauçá, crioulo haitiano e malgaxe.
- O polvinho de quem está digitando some 3 segundos depois que a pessoa para.
- A chicotada agora se chama “Sacudida”.
</pt-BR>
<fr-FR>
- 11 nouvelles langues : persan, ourdou, birman, swahili, amharique, bengali, pachto, népalais, haoussa, créole haïtien et malgache.
- Le petit poulpe de saisie disparaît 3 secondes après que la personne arrête d’écrire.
- Le coup de fouet s’appelle maintenant « Secousse ».
</fr-FR>

### APK 3902 (F-161 y F-196; 26-12-2026)
<es-419>
- Contesta desde el aviso: toca «Responder» y escribe ahí mismo, sin abrir la app. Si Nexbeat está cerrado del todo, tu respuesta sale al abrirlo.
- «Silenciar» en el aviso calla ese chat 8 horas, y puedes deshacerlo.
- La app gasta menos en avisos repetidos para despertarse.
</es-419>
<it-IT>
- Rispondi dalla notifica: tocca «Rispondi» e scrivi lì, senza aprire l’app. Se Nexbeat è del tutto chiuso, la risposta parte quando lo apri.
- «Silenzia» nella notifica zittisce quella chat per 8 ore, e puoi annullare.
- L’app spreca meno in risvegli ripetuti.
</it-IT>
<en-US>
- Reply from the notification: tap “Reply” and type right there, without opening the app. If Nexbeat is fully closed, your reply goes out when you open it.
- “Mute” in the notification silences that chat for 8 hours, and you can undo it.
- The app wastes less on repeated wake-ups.
</en-US>
<pt-BR>
- Responda pela notificação: toque em “Responder” e escreva ali mesmo, sem abrir o app. Se o Nexbeat estiver totalmente fechado, a resposta sai quando você o abrir.
- “Silenciar” na notificação cala essa conversa por 8 horas, e dá para desfazer.
- O app gasta menos com despertares repetidos.
</pt-BR>
<fr-FR>
- Réponds depuis la notification : touche « Répondre » et écris sur place, sans ouvrir l’app. Si Nexbeat est complètement fermé, ta réponse part à son ouverture.
- « Silencieux » dans la notification coupe ce chat pendant 8 heures, et tu peux annuler.
- L’app gaspille moins en réveils répétés.
</fr-FR>

### APK 3900 (F-198, F-200, F-201, F-202 y F-203; 26-12-2026)
<es-419>
- Los mensajes que llegan justo al salir de un chat ya avisan.
- «Llegó tarde» ya no sale en mensajes que llegaron a tiempo.
- Al responder un audio se ve a cuál: su duración y su hora.
- Con Nexbeat abierto y sin usarlo, un mensaje suena bajito, una vez por minuto como máximo.
- El latigazo se lee en tu idioma.
- El pulpito de cuando alguien escribe es más chico.
</es-419>
<it-IT>
- I messaggi che arrivano appena esci da una chat ora avvisano.
- «Arrivato in ritardo» non appare più nei messaggi arrivati in tempo.
- Rispondendo a un audio si vede quale: durata e ora.
- Con Nexbeat aperto ma senza usarlo, un messaggio suona piano, al massimo una volta al minuto.
- La frustata si legge nella tua lingua.
- Il polpetto di quando qualcuno scrive è più piccolo.
</it-IT>
<en-US>
- Messages that arrive just as you leave a chat now notify you.
- “Arrived late” no longer shows on messages that arrived on time.
- Replies to a voice message show which one: length and time.
- With Nexbeat open but idle, a message plays a soft sound, once a minute at most.
- The whip crack shows in your language.
- The octopus shown while someone types is smaller.
</en-US>
<pt-BR>
- Mensagens que chegam logo ao sair de uma conversa agora avisam.
- “Chegou atrasada” não aparece mais em mensagens que chegaram a tempo.
- Ao responder um áudio, aparece qual: duração e hora.
- Com o Nexbeat aberto e sem uso, uma mensagem toca baixinho, no máximo uma vez por minuto.
- A chicotada aparece no seu idioma.
- O polvinho de quando alguém digita ficou menor.
</pt-BR>
<fr-FR>
- Les messages reçus juste en quittant une discussion vous avertissent.
- « Arrivé en retard » n’apparaît plus sur les messages reçus à temps.
- Répondre à un audio montre lequel : durée et heure.
- Nexbeat ouvert mais inutilisé : un message émet un son discret, une fois par minute au plus.
- Le coup de fouet s’affiche dans votre langue.
- La pieuvre affichée quand quelqu’un écrit est plus petite.
</fr-FR>

### APK 3895 (D-23b y freno de F-191; 26-12-2026)
<es-419>
- El icono de la app vuelve a ser el de siempre.
- Lo que se mueve en la app se detiene cuando no lo estás viendo: menos gasto de batería.
</es-419>
<it-IT>
- L’icona dell’app torna quella di sempre.
- Ciò che si muove nell’app si ferma quando non lo vedi: meno consumo di batteria.
</it-IT>
<en-US>
- The app icon is back to its usual look.
- Anything that moves in the app stops while you can’t see it: less battery use.
</en-US>
<pt-BR>
- O ícone do app voltou a ser o de sempre.
- O que se move no app para quando você não está vendo: menos gasto de bateria.
</pt-BR>
<fr-FR>
- L’icône de l’app redevient celle de toujours.
- Ce qui bouge dans l’app s’arrête quand vous ne le voyez pas : moins de batterie consommée.
</fr-FR>

### APK 3893 (F-104 «Bloquear» y parte de F-191; 26-12-2026)
<es-419>
- Bloquear a quien te manda una solicitud: el botón está junto a Aceptar y Rechazar. No podrá escribirte ni llamarte ni volver a mandarte solicitud.
- Si quieres agregar a alguien que tienes bloqueado, la app te lo dice y puedes desbloquearlo ahí mismo.
- Gasta menos batería con la app abierta.
</es-419>
<it-IT>
- Bloccare chi ti manda una richiesta: il pulsante è accanto ad Accetta e Rifiuta. Non potrà scriverti, chiamarti né mandarti altre richieste.
- Se vuoi aggiungere qualcuno che hai bloccato, l’app te lo dice e puoi sbloccarlo lì.
- Consuma meno batteria con l’app aperta.
</it-IT>
<en-US>
- Block someone who sends you a request: the button is next to Accept and Decline. They won’t be able to message you, call you or send you another request.
- If you want to add someone you have blocked, the app tells you and you can unblock them right there.
- Uses less battery while the app is open.
</en-US>
<pt-BR>
- Bloquear quem te manda uma solicitação: o botão fica ao lado de Aceitar e Recusar. A pessoa não poderá escrever, ligar nem mandar outra solicitação.
- Se quiser adicionar alguém que você bloqueou, o app avisa e você pode desbloquear ali mesmo.
- Gasta menos bateria com o app aberto.
</pt-BR>
<fr-FR>
- Bloquer quelqu’un qui vous envoie une demande : le bouton est à côté d’Accepter et Refuser. Cette personne ne pourra plus vous écrire, vous appeler ni vous envoyer de demande.
- Pour ajouter quelqu’un que vous avez bloqué, l’app vous le dit et vous pouvez le débloquer sur place.
- Moins de batterie consommée quand l’app est ouverte.
</fr-FR>

### APK 3889 (D-11 y parte de F-191; 26-12-2026)
<es-419>
- Ocultar un chat o un grupo: está en su menú. Solo aparece al hacer tu dibujo. Mientras está oculto, sus mensajes no avisan y sus llamadas no suenan.
- Menos gasto con muchos chats: la app ya no relee los de todos cada vez que se entrega un mensaje.
</es-419>
<it-IT>
- Nascondere una chat o un gruppo: è nel suo menu. Appare solo facendo il tuo disegno. Finché è nascosta, i messaggi non avvisano e le chiamate non suonano.
- Meno consumo con molte chat: l’app non rilegge più quelle di tutti a ogni messaggio consegnato.
</it-IT>
<en-US>
- Hide a chat or a group: it’s in its menu. It only appears when you make your drawing. While it’s hidden, its messages don’t notify and its calls don’t ring.
- Less battery use with many chats: the app no longer rereads all of them each time a message is delivered.
</en-US>
<pt-BR>
- Ocultar uma conversa ou um grupo: está no menu dela. Só aparece ao fazer o seu desenho. Enquanto está oculta, as mensagens não avisam e as chamadas não tocam.
- Menos gasto com muitas conversas: o app não relê mais todas a cada mensagem entregue.
</pt-BR>
<fr-FR>
- Masquer une discussion ou un groupe : c’est dans son menu. Elle n’apparaît qu’avec votre dessin. Masquée, ses messages n’avertissent pas et ses appels ne sonnent pas.
- Moins de consommation avec beaucoup de discussions : l’app ne les relit plus toutes à chaque message remis.
</fr-FR>

### APK 3885 (F-192 y la medida de F-165; 26-12-2026)
<es-419>
- Internet prestado: cuando un teléfono cercano ya te prestó lo de hoy, la app busca otro. Lo que cada quien presta en el día se cuenta igual aunque la conexión se corte y vuelva.
- El Bluetooth de un contacto ya no se da por caído cuando sigue respondiendo.
</es-419>
<it-IT>
- Internet in prestito: quando un telefono vicino ti ha già prestato la quota di oggi, l’app ne cerca un altro. Ciò che ognuno presta nella giornata si conta allo stesso modo anche se la connessione cade e torna.
- Il Bluetooth di un contatto non viene più dato per perso quando risponde ancora.
</it-IT>
<en-US>
- Borrowed internet: when a nearby phone has already lent you today’s share, the app looks for another. What each phone lends in a day is counted the same even if the connection drops and comes back.
- A contact’s Bluetooth is no longer treated as lost while it still responds.
</en-US>
<pt-BR>
- Internet emprestada: quando um telefone próximo já emprestou a parte de hoje, o app procura outro. O que cada um empresta no dia é contado igual mesmo que a conexão caia e volte.
- O Bluetooth de um contato não é mais dado como perdido quando ainda responde.
</pt-BR>
<fr-FR>
- Internet prêté : quand un téléphone proche vous a déjà prêté sa part du jour, l’app en cherche un autre. Ce que chacun prête dans la journée est compté pareil même si la connexion se coupe et revient.
- Le Bluetooth d’un contact n’est plus considéré comme perdu quand il répond encore.
</fr-FR>

### APK 3882
<es-419>
- Con la pregunta personal puesta, si borras o bloqueas a quien guardaba una parte de tu respaldo, verás cuándo cambia. Contestando, cambia ya.
- Ajustes muestra el cambio pendiente y cuántos contactos nuevos pueden guardarlo.
- Recuperar tu cuenta funciona aunque haya muchos teléfonos cerca.
- Un contacto bloqueado ya no recibe el aviso de que recuperaste tu cuenta.
- Los mensajes que pasan por otro teléfono ya no se repiten de más.
- En segundo plano por Wi-Fi, menos señales entre teléfonos.
</es-419>
<it-IT>
- Con la domanda personale attiva, se elimini o blocchi chi custodiva una parte del backup, vedi quando cambia. Se rispondi, cambia subito.
- Impostazioni mostra il cambio in sospeso e quanti contatti nuovi possono custodirlo.
- Recuperare l’account funziona anche con molti telefoni vicini.
- Un contatto bloccato non riceve più l’avviso che hai recuperato l’account.
- I messaggi che passano da un altro telefono non si ripetono inutilmente.
- In background via Wi-Fi, meno segnali tra telefoni.
</it-IT>
<en-US>
- With a personal question set, if you delete or block someone who kept a part of your backup, you’ll see when it changes. Answer: it changes at once.
- Settings shows the pending change and how many new contacts can keep it.
- Recovering your account works even with many phones nearby.
- A blocked contact no longer gets the notice that you recovered your account.
- Messages going through another phone no longer repeat needlessly.
- In the background over Wi-Fi, fewer signals between phones.
</en-US>
<pt-BR>
- Com a pergunta pessoal definida, se você apagar ou bloquear quem guardava uma parte do backup, verá quando ele muda. Respondendo, muda na hora.
- Ajustes mostra a mudança pendente e quantos contatos novos podem guardá-lo.
- Recuperar sua conta funciona mesmo com muitos celulares por perto.
- Um contato bloqueado não recebe mais o aviso de que você recuperou sua conta.
- Mensagens que passam por outro celular não se repetem à toa.
- Em segundo plano por Wi-Fi, menos sinais entre celulares.
</pt-BR>
<fr-FR>
- Avec votre question personnelle, si vous supprimez ou bloquez qui gardait une partie de la sauvegarde, vous voyez quand elle change. Répondez : c’est immédiat.
- Les Réglages montrent ce changement et combien de nouveaux contacts peuvent la garder.
- Récupérer le compte marche même avec bien des téléphones proches.
- Un contact bloqué n’en est plus averti.
- Les messages passant par un autre téléphone ne se répètent plus inutilement.
- En arrière-plan en Wi-Fi, moins de signaux.
</fr-FR>

### APK 3879 y 3877 (SEG-M2 pregunta personal, F-191 (b) y F-194; 25-12-2026)

<es-419>
- Nuevo en Ajustes, Protección de tu cuenta: una pregunta personal. Quien pida tu cuenta por internet tendrá que contestarla.
- Recuperar tu cuenta con cuatro contactos en persona ya no se queda a medias.
</es-419>
<it-IT>
- Novità in Impostazioni, Protezione del tuo account: una domanda personale. Chi chiede il tuo account via internet dovrà rispondere.
- Recuperare l’account con quattro contatti di persona non resta più a metà.
</it-IT>
<en-US>
- New in Settings, account protection: a personal question. Anyone asking for your account over the internet has to answer it.
- Recovering your account with four contacts in person no longer stops halfway.
</en-US>
<pt-BR>
- Novo em Ajustes, proteção da sua conta: uma pergunta pessoal. Quem pedir sua conta pela internet terá que respondê-la.
- Recuperar sua conta com quatro contatos pessoalmente não fica mais pela metade.
</pt-BR>
<fr-FR>
- Nouveau dans Réglages, protection de votre compte : une question personnelle. Qui demande votre compte par internet devra y répondre.
- Récupérer votre compte avec quatre contacts en personne ne s’arrête plus à mi-chemin.
</fr-FR>

### APK 3874 (F-186, F-190, F-191 (a) y «Medir la firma» fuera; 25-12-2026)

<es-419>
- Internet prestado: si se pierde el aviso de que el teléfono que presta está lleno, tu archivo ya no se queda esperando de más: sale en cuanto vuelve a caber.
- Reacciones, ediciones y «eliminar para todos»: si una se quedaba por el camino, ahora sale otra vez sola en cuanto el otro teléfono vuelve a recibir.
- Gasta menos batería: el dibujo que busca teléfonos cerca ya solo se mueve cuando lo estás viendo.
- Se quitó «Medir la firma» de Ajustes.
</es-419>
<it-IT>
- Internet in prestito: se si perde l’avviso che il telefono che presta è pieno, il tuo file non resta più in attesa del necessario: parte appena c’è di nuovo posto.
- Reazioni, modifiche ed «elimina per tutti»: se una si perdeva per strada, ora riparte da sola appena l’altro telefono torna a ricevere.
- Meno batteria: l’animazione che cerca telefoni vicini si muove solo quando la stai guardando.
- Tolta «Misurare la firma» dalle Impostazioni.
</it-IT>
<en-US>
- Borrowed internet: if the notice that the lending phone is full gets lost, your file no longer waits longer than needed: it goes out as soon as there’s room again.
- Reactions, edits and “delete for everyone”: if one got lost on the way, it now goes out again by itself as soon as the other phone is receiving.
- Uses less battery: the animation that looks for nearby phones now moves only while you’re looking at it.
- Removed the signature measuring screen from Settings.
</en-US>
<pt-BR>
- Internet emprestada: se o aviso de que o celular que empresta está cheio se perder, seu arquivo não fica mais esperando além do necessário: sai assim que couber de novo.
- Reações, edições e “apagar para todos”: se uma se perdia no caminho, agora ela sai de novo sozinha assim que o outro celular volta a receber.
- Gasta menos bateria: a animação que procura celulares por perto só se move quando você a está vendo.
- A tela de medir a assinatura saiu dos Ajustes.
</pt-BR>
<fr-FR>
- Internet prêté : si l’avis que le téléphone qui prête est plein se perd, ton fichier n’attend plus pour rien : il part dès qu’il y a de nouveau de la place.
- Réactions, modifications et « supprimer pour tous » : si l’une se perdait en route, elle repart toute seule dès que l’autre téléphone reçoit de nouveau.
- Moins de batterie : l’animation qui cherche les téléphones proches ne bouge que lorsque tu la regardes.
- L’écran pour mesurer la signature a été retiré des Réglages.
</fr-FR>

### APK 3871 (F-162, F-187 y F-101; 25-12-2026)

<es-419>
- Si se corta el Bluetooth justo al mandar un mensaje y los dos tienen internet, sale enseguida por internet, sin quedarse esperando.
- Cuando los servidores de internet están muy ocupados, tus mensajes de texto esperan menos para salir.
</es-419>
<it-IT>
- Se il Bluetooth si interrompe proprio mentre invii un messaggio e avete entrambi internet, parte subito via internet, senza restare in attesa.
- Quando i server di internet sono molto occupati, i tuoi messaggi di testo aspettano meno prima di partire.
</it-IT>
<en-US>
- If Bluetooth drops just as you send a message and you both have internet, it goes out over the internet right away instead of waiting.
- When the internet servers are very busy, your text messages wait less before going out.
</en-US>
<pt-BR>
- Se o Bluetooth cair bem na hora de enviar uma mensagem e os dois tiverem internet, ela sai logo pela internet, sem ficar esperando.
- Quando os servidores de internet estão muito ocupados, suas mensagens de texto esperam menos para sair.
</pt-BR>
<fr-FR>
- Si le Bluetooth coupe juste au moment d’envoyer un message et que vous avez tous les deux internet, il part aussitôt par internet, sans rester en attente.
- Quand les serveurs internet sont très occupés, vos messages texte attendent moins avant de partir.
</fr-FR>

### APK 3868 (F-184, F-182, F-181 y F-185; 25-12-2026)

<es-419>
- Internet prestado: si al teléfono que presta ya no le cabe un archivo, el tuyo deja de insistir y lo manda solo cuando vuelve a caber o aparece otro que pueda.
</es-419>
<it-IT>
- Internet in prestito: se al telefono che presta non ci sta più un file, il tuo smette di insistere e lo invia da solo quando c’è di nuovo posto o se ne trova un altro.
</it-IT>
<en-US>
- Borrowed internet: if the lending phone has no room left for a file, yours stops insisting and sends it by itself when there’s room again or another phone can help.
</en-US>
<pt-BR>
- Internet emprestada: se no celular que empresta não cabe mais um arquivo, o seu para de insistir e o envia sozinho quando couber de novo ou surgir outro que possa.
</pt-BR>
<fr-FR>
- Internet prêté : si le téléphone qui prête n’a plus de place pour un fichier, le tien cesse d’insister et l’envoie tout seul dès qu’il y a de la place ou qu’un autre peut aider.
</fr-FR>

### APK 3865 (F-180 y F-183; 25-12-2026)

<es-419>
- Si una foto llegó pero no se pudo guardar, se vuelve a pedir sola al reencontrarse, sin esperar a otra vez.
- Dos teléfonos ya no se piden una y otra vez un aviso interno que ya habían recibido.
- Menos resúmenes técnicos automáticos cuando solo se cortó tu internet un momento.
</es-419>
<it-IT>
- Se una foto è arrivata ma non si è potuta salvare, viene richiesta di nuovo da sola appena i telefoni si ritrovano.
- Due telefoni non si richiedono più di continuo un avviso interno già ricevuto.
- Meno riepiloghi tecnici automatici quando si è interrotto solo per un attimo il tuo internet.
</it-IT>
<en-US>
- If a photo arrived but couldn’t be saved, it’s requested again by itself as soon as the phones meet again.
- Two phones no longer keep asking each other for an internal notice they already received.
- Fewer automatic technical summaries when only your internet dropped for a moment.
</en-US>
<pt-BR>
- Se uma foto chegou mas não pôde ser salva, ela é pedida de novo sozinha quando os celulares se reencontram.
- Dois celulares não ficam mais pedindo um ao outro um aviso interno já recebido.
- Menos resumos técnicos automáticos quando só a sua internet caiu por um instante.
</pt-BR>
<fr-FR>
- Si une photo est arrivée sans pouvoir être enregistrée, elle est redemandée toute seule dès que les téléphones se retrouvent.
- Deux téléphones ne se redemandent plus sans cesse un avis interne déjà reçu.
- Moins de résumés techniques automatiques quand seul ton internet a coupé un instant.
</fr-FR>

### APK 3862 (F-150, F-178, F-126 y SEG-A; 25-12-2026)

<es-419>
- Internet prestado: los teléfonos cercanos con Nexbeat se lo prestan. Salen tus textos y también fotos, audios y archivos pequeños: 25 MB al mes, más lo que preste el tuyo.
- Si el tuyo no presta pudiendo, tus textos tienen un límite al día.
- En roaming no se prestan tus datos.
- Lo explica Ajustes → Seguridad y privacidad → «Cómo funciona el internet prestado».
- «Aceptó tu solicitud» y «te escribió» se quitan a los 3 días de verlas.
- El resumen de una llamada dice cuánta voz faltó.
</es-419>
<it-IT>
- Internet prestato: i telefoni vicini con Nexbeat se lo prestano. Partono testi, foto, audio e file piccoli: 25 MB al mese, più quello che presta il tuo.
- Se il tuo non presta pur potendo, i tuoi testi hanno un limite al giorno.
- In roaming i tuoi dati non si prestano.
- Lo spiega Impostazioni → Sicurezza e privacy → «Come funziona l'internet prestato».
- «Ha accettato la richiesta» e «ti ha scritto» spariscono dopo 3 giorni.
- Il riepilogo di una chiamata dice quanta voce è mancata.
</it-IT>
<en-US>
- Borrowed internet: nearby phones with Nexbeat lend it to each other. Your texts go out, and photos, voice notes and small files too: 25 MB a month, plus whatever your phone lends.
- If yours doesn’t lend when it could, your texts have a daily limit.
- When roaming, your data isn’t lent.
- See Settings → Security and privacy → “How borrowed internet works”.
- “Accepted your request” and “wrote to you” go away 3 days after you see them.
- A call’s summary says how much voice was missing.
</en-US>
<pt-BR>
- Internet emprestada: os celulares próximos com Nexbeat emprestam entre si. Saem textos, fotos, áudios e arquivos pequenos: 25 MB por mês, mais o que o seu emprestar.
- Se o seu não emprestar podendo, seus textos têm um limite por dia.
- Em roaming, seus dados não são emprestados.
- Veja em Configurações → Segurança e privacidade → “Como funciona a internet emprestada”.
- “Aceitou sua solicitação” e “escreveu para você” somem 3 dias depois de vistos.
- O resumo da chamada diz quanta voz faltou.
</pt-BR>
<fr-FR>
- Internet prêté : les téléphones proches avec Nexbeat se le prêtent. Tes textes partent, photos, audios et petits fichiers : 25 Mo par mois, plus ce que le tien prête.
- S’il ne prête pas alors qu’il peut, tes textes ont une limite par jour.
- En itinérance, tes données ne sont pas prêtées.
- Voir Paramètres → Sécurité et confidentialité → « Comment fonctionne l'internet prêté ».
- « A accepté ta demande » et « t’a écrit » partent en 3 jours.
- Le résumé d’un appel dit combien de voix a manqué.
</fr-FR>

### APK 3858 (F-103, F-92 y F-176; 25-12-2026)

<es-419>
- «2 estados nuevos» encima de tus chats: tócalo y entra la pantalla de Estados.
- «Ver opciones» bajo el nombre del chat, hasta que lo toques una vez.
- Con el teléfono apagado hasta 3 días, las solicitudes de contacto de esos días ya llegan al volver.
- Una solicitud sin respuesta caduca a los 3 días: la mandas otra vez con un toque.
- El resumen técnico ya no dice cuántos mensajes, fotos o chats tienes.
</es-419>
<it-IT>
- «2 nuovi stati» sopra le chat: tocca e si apre la schermata Stati.
- «Vedi opzioni» sotto il nome della chat, finché non lo tocchi una volta.
- Con il telefono spento fino a 3 giorni, le richieste di contatto di quei giorni arrivano al ritorno.
- Una richiesta senza risposta scade dopo 3 giorni: la rimandi con un tocco.
- Il riepilogo tecnico non dice più quanti messaggi, foto o chat hai.
</it-IT>
<en-US>
- “2 new statuses” above your chats: tap it and the Status screen slides in.
- “View options” under the chat name, until you tap it once.
- If your phone was off for up to 3 days, contact requests from those days now arrive when you’re back.
- An unanswered request expires after 3 days: send it again with one tap.
- The technical summary no longer says how many messages, photos or chats you have.
</en-US>
<pt-BR>
- “2 status novos” acima das conversas: toque e entra a tela de Status.
- “Ver opções” abaixo do nome da conversa, até você tocar uma vez.
- Com o celular desligado por até 3 dias, as solicitações de contato desses dias chegam quando você volta.
- Uma solicitação sem resposta expira em 3 dias: envie de novo com um toque.
- O resumo técnico não diz mais quantas mensagens, fotos ou conversas você tem.
</pt-BR>
<fr-FR>
- « 2 nouveaux statuts » au-dessus des discussions : touchez et l’écran Statuts arrive.
- « Voir les options » sous le nom, jusqu’au premier appui.
- Téléphone éteint jusqu’à 3 jours : les demandes de contact de ces jours arrivent au retour.
- Une demande sans réponse expire après 3 jours : renvoyez-la d’un geste.
- Le résumé technique ne dit plus combien de messages, photos ou discussions vous avez.
</fr-FR>

### APK 3855 (F-96, F-10 y T-LENTA2; 25-12-2026)

<es-419>
- Videollamada de grupo: bajo el nombre de quien no se oye ahora dice por qué (sin conexión, a través de quién llega, sin señal, no contestó o salió). Antes ponía «Llamando…» aunque ya hubiera contestado.
- Se lee mejor: la hora de los mensajes, más grande, y los botones de «Agregar», con la letra más clara.
</es-419>
<it-IT>
- Videochiamata di gruppo: sotto il nome di chi non si sente ora c’è scritto perché (senza connessione, tramite chi arriva, senza segnale, non ha risposto o è uscito). Prima diceva «Chiamata…» anche se aveva già risposto.
- Si legge meglio: l’ora dei messaggi è più grande e i pulsanti di «Aggiungi» hanno il testo più nitido.
</it-IT>
<en-US>
- Group video call: under the name of anyone you can’t hear, it now says why (no connection, through whom it arrives, no signal, didn’t answer or left). Before, it said “Calling…” even if they had already answered.
- Easier to read: message times are larger, and the “Add” buttons have clearer text.
</en-US>
<pt-BR>
- Chamada de vídeo em grupo: abaixo do nome de quem não se ouve, agora aparece o motivo (sem conexão, por meio de quem chega, sem sinal, não atendeu ou saiu). Antes dizia “Chamando…” mesmo já tendo atendido.
- Mais fácil de ler: a hora das mensagens está maior e os botões de «Adicionar», com a letra mais nítida.
</pt-BR>
<fr-FR>
- Appel vidéo de groupe : sous le nom de la personne qu’on n’entend pas, la raison s’affiche (pas de connexion, par qui ça passe, pas de signal, n’a pas répondu ou est partie). Avant, « Appel en cours… » restait même après sa réponse.
- Plus lisible : l’heure des messages est plus grande et le texte des boutons « Ajouter » plus net.
</fr-FR>

### APK 3852 (T-REOF y F-165 paso 1; 25-12-2026)

<es-419>
- Fotos, audios y archivos por internet: si uno se perdía por el camino y se volvía a subir, a veces no llegaba hasta mucho después. Ahora llega en ese intento.
</es-419>
<it-IT>
- Foto, audio e file via Internet: se uno si perdeva per strada e veniva ricaricato, a volte arrivava solo molto dopo. Ora arriva a quel tentativo.
</it-IT>
<en-US>
- Photos, voice notes and files over the internet: if one got lost on the way and was uploaded again, it sometimes arrived only much later. Now it arrives on that try.
</en-US>
<pt-BR>
- Fotos, áudios e arquivos pela internet: se um se perdia no caminho e era enviado de novo, às vezes só chegava muito depois. Agora chega nessa tentativa.
</pt-BR>
<fr-FR>
- Photos, audios et fichiers par Internet : si l’un se perdait en route et était renvoyé, il n’arrivait parfois que bien plus tard. Il arrive maintenant dès cet essai.
</fr-FR>

### APK 3850 (F-173, F-175, F-170 y F-177; 25-12-2026)

<es-419>
- Con Bluetooth y Wi-Fi a la vez, un mensaje que ya llegó no se vuelve a mandar por Bluetooth: gasta menos batería.
- Un texto largo para alguien que se fue ya no gasta datos preguntando a cada rato. Llega cuando vuelve.
</es-419>
<it-IT>
- Con Bluetooth e Wi-Fi insieme, un messaggio già arrivato non viene più rimandato via Bluetooth: meno batteria.
- Un testo lungo per chi si è disconnesso non consuma più dati controllando di continuo. Arriva quando torna.
</it-IT>
<en-US>
- With Bluetooth and Wi-Fi on together, a message that already arrived is no longer sent again over Bluetooth: less battery use.
- A long text to someone who left no longer uses data by checking again and again. It arrives when they’re back.
</en-US>
<pt-BR>
- Com Bluetooth e Wi-Fi ao mesmo tempo, uma mensagem que já chegou não é mais reenviada por Bluetooth: gasta menos bateria.
- Um texto longo para quem saiu não gasta mais dados verificando toda hora. Ele chega quando a pessoa volta.
</pt-BR>
<fr-FR>
- Avec le Bluetooth et le Wi-Fi en même temps, un message déjà arrivé n’est plus renvoyé en Bluetooth : moins de batterie.
- Un long texte pour une personne partie n’utilise plus de données à vérifier sans cesse. Il arrive à son retour.
</fr-FR>

### APK 3846 (F-174, acuse y tope de 3 días; 25-12-2026)

<es-419>
- Juegos: Conecta 4 ya no está, el tenis se llama «Tenis versus» y el Reto de hoy muestra la fecha del día.
- Archivos: si uno cambiaba de Bluetooth a Wi-Fi a medio envío, a veces salía ✓✓ sin haber llegado. Ya no pasa.
- Lo que no se pudo entregar deja de reintentarse a los 3 días, y si borras un mensaje antes de que salga, ya no se envía.
</es-419>
<it-IT>
- Giochi: Forza 4 non c’è più, il tennis si chiama «Tennis versus» e la Sfida di oggi mostra la data del giorno.
- File: se uno passava dal Bluetooth al Wi-Fi a metà invio, a volte compariva ✓✓ senza essere arrivato. Ora non succede più.
- Ciò che non si riesce a consegnare smette di essere ritentato dopo 3 giorni, e se elimini un messaggio prima che parta non viene più inviato.
</it-IT>
<en-US>
- Games: Connect 4 is gone, tennis is now “Tennis versus”, and Today’s challenge shows today’s date.
- Files: when one switched from Bluetooth to Wi-Fi mid-send, it could show ✓✓ without having arrived. Fixed.
- Anything that can’t be delivered stops retrying after 3 days, and if you delete a message before it goes out, it’s no longer sent.
</en-US>
<pt-BR>
- Jogos: o Conecta 4 saiu, o tênis agora se chama «Tênis versus» e o Desafio de hoje mostra a data do dia.
- Arquivos: se um passava do Bluetooth para o Wi-Fi no meio do envio, às vezes aparecia ✓✓ sem ter chegado. Corrigido.
- O que não pôde ser entregue para de ser reenviado após 3 dias, e se você apagar uma mensagem antes de ela sair, ela não é mais enviada.
</pt-BR>
<fr-FR>
- Jeux : Puissance 4 n’est plus là, le tennis s’appelle « Tennis versus » et le Défi du jour affiche la date du jour.
- Fichiers : un envoi qui passait du Bluetooth au Wi-Fi pouvait afficher ✓✓ sans être arrivé. C’est corrigé.
- Ce qui n’a pas pu être remis n’est plus relancé après 3 jours, et un message supprimé avant son départ n’est plus envoyé.
</fr-FR>

### APK 3844 (F-32 parte 2; 25-12-2026)

<es-419>
- Batería: con la app en segundo plano, el procesador trabaja menos.
- Un mensaje escrito justo cuando el Bluetooth se reconecta sale enseguida; antes podía esperar medio minuto.
- Espacio de cada chat (desde la versión anterior): en su información puedes poner un tope. Al pasarlo se quitan de tu teléfono los archivos más viejos que ya viste, nunca los textos.
</es-419>
<it-IT>
- Batteria: con l’app in secondo piano, il processore lavora meno.
- Un messaggio scritto proprio mentre il Bluetooth si riconnette parte subito; prima poteva aspettare mezzo minuto.
- Spazio di ogni chat (dalla versione precedente): nelle sue informazioni puoi mettere un limite. Oltre il limite si tolgono dal tuo telefono i file più vecchi già visti, mai i testi.
</it-IT>
<en-US>
- Battery: the processor works less while the app is in the background.
- A message typed right as Bluetooth reconnects now goes out at once; before, it could wait half a minute.
- Storage for each chat (since the last version): you can set a limit in the chat’s info. Over it, the oldest files you’ve already seen are removed from your phone, never texts.
</en-US>
<pt-BR>
- Bateria: com o app em segundo plano, o processador trabalha menos.
- Uma mensagem escrita bem na hora em que o Bluetooth se reconecta sai logo; antes podia esperar meio minuto.
- Espaço de cada conversa (desde a versão anterior): nas informações dela você pode pôr um limite. Ao passar dele, saem do celular os arquivos mais antigos que você já viu, nunca os textos.
</pt-BR>
<fr-FR>
- Batterie : quand l’app est en arrière-plan, le processeur travaille moins.
- Un message écrit pendant que le Bluetooth se reconnecte part aussitôt ; avant, il pouvait attendre une demi-minute.
- Espace de chaque discussion (depuis la version précédente) : vous pouvez fixer une limite dans ses infos. Au-delà, les fichiers les plus anciens déjà vus sont retirés du téléphone, jamais les textes.
</fr-FR>

### APK 3841 (25-12-2026; con lo de «junta-tope» de abajo)

<es-419>
- Cerca de ti: la lista de chats dice cuánta gente con Nexbeat tienes cerca. Al tocarlo se abre la misma pantalla del «+».
- El botón «+» ya no lleva número.
</es-419>
<it-IT>
- Vicino a te: l’elenco delle chat dice quante persone con Nexbeat hai vicino. Toccalo per aprire la stessa schermata del «+».
- Il pulsante «+» non ha più il numero.
</it-IT>
<en-US>
- Near you: the chat list shows how many people with Nexbeat are nearby. Tap it to open the same screen as the “+” button.
- The “+” button no longer shows a number.
</en-US>
<pt-BR>
- Perto de você: a lista de conversas mostra quantas pessoas com Nexbeat estão por perto. Toque para abrir a mesma tela do «+».
- O botão «+» não mostra mais número.
</pt-BR>
<fr-FR>
- Près de vous : la liste des discussions indique combien de personnes avec Nexbeat sont proches. Touchez pour ouvrir le même écran que « + ».
- Le bouton « + » n’affiche plus de nombre.
</fr-FR>

### APK 3841, segunda parte (D-13 y F-171; 25-12-2026)

<es-419>
- Espacio de cada chat: en su información pones un tope, si quieres. Al pasarlo se quitan de tu teléfono los archivos más viejos que ya viste. Nunca los textos, lo que no has visto, lo destacado, lo fijado ni lo de las últimas 24 horas.
- Los textos largos viejos para alguien que no está ya no se reintentan cada vez que abres la app: gasta menos batería.
</es-419>
<it-IT>
- Spazio di ogni chat: nelle sue informazioni puoi mettere un limite. Oltre il limite, dal tuo telefono si tolgono i file più vecchi già visti. Mai i testi, ciò che non hai visto, i messaggi importanti o fissati, né le ultime 24 ore.
- I vecchi testi lunghi per chi non c’è non vengono più ritentati a ogni apertura: meno batteria.
</it-IT>
<en-US>
- Storage for each chat: you can set a limit in the chat’s info. Over the limit, the oldest files you’ve already seen are removed from your phone. Never texts, anything you haven’t seen, starred or pinned messages, or the last 24 hours.
- Old long texts to someone who’s away are no longer retried every time you open the app: less battery use.
</en-US>
<pt-BR>
- Espaço de cada conversa: nas informações dela você pode pôr um limite. Ao passar dele, saem do seu celular os arquivos mais antigos que você já viu. Nunca os textos, o que você não viu, os favoritos, os fixados nem as últimas 24 horas.
- Textos longos antigos para quem está ausente não são mais reenviados a cada abertura: menos bateria.
</pt-BR>
<fr-FR>
- Espace de chaque discussion : dans ses infos, vous pouvez fixer une limite. Au-delà, les fichiers les plus anciens déjà vus sont retirés de votre téléphone. Jamais les textes, ce que vous n’avez pas vu, les favoris, les messages épinglés ni les dernières 24 heures.
- Les anciens longs textes pour un absent ne sont plus relancés à chaque ouverture : moins de batterie.
</fr-FR>

### APK 3838 (f170-reles: F-170, F-172; 25-12-2026)

<es-419>
- Internet: algunos servidores frenaban a la app hasta 10 minutos y lo de un contacto recién agregado podía tardar. Ya no pasa, y se gastan menos datos al reconectar.
- Grupos: ya no llegan avisos de un grupo cuando no hay ningún mensaje nuevo.
</es-419>
<it-IT>
- Internet: alcuni server frenavano l’app fino a 10 minuti e i messaggi di un contatto appena aggiunto potevano tardare. Ora non succede più, e si usano meno dati quando si riconnette.
- Gruppi: non arrivano più avvisi di un gruppo quando non c’è nessun messaggio nuovo.
</it-IT>
<en-US>
- Internet: some servers were slowing the app down for up to 10 minutes, so messages from a newly added contact could be late. That’s fixed, and reconnecting uses less data.
- Groups: you no longer get notifications from a group when there’s no new message.
</en-US>
<pt-BR>
- Internet: alguns servidores freavam o app por até 10 minutos e o que vinha de um contato recém-adicionado podia demorar. Isso não acontece mais, e reconectar gasta menos dados.
- Grupos: não chegam mais avisos de um grupo quando não há nenhuma mensagem nova.
</pt-BR>
<fr-FR>
- Internet : certains serveurs freinaient l’appli jusqu’à 10 minutes et les messages d’un contact tout juste ajouté pouvaient tarder. C’est corrigé, et la reconnexion consomme moins de données.
- Groupes : plus de notifications d’un groupe quand il n’y a aucun nouveau message.
</fr-FR>

### APK 3836 (latigo-sin-tope, rev/bdc62c1: látigo, F-169, T-RELEMUDO y demás; 25-12-2026)

<es-419>
- Pausa en todos los juegos: en tenis, laberinto y Tetris versus se para para los dos.
- Botones más fáciles de tocar en toda la app, y con nombre para el lector de pantalla.
- Lo que llega con la app cerrada entra a la primera, también los textos largos que se mandaron dos veces.
- Látigo: ahora hasta 10 seguidos, uno cada 0,3 s, y luego una pausa de 5 s.
- El aviso de «mensaje retenido» cuenta solo los mensajes de verdad.
- Con tu contacto dormido en tu Wi-Fi, lo largo sale por internet.
</es-419>
<it-IT>
- Pausa in tutti i giochi: in tennis, labirinto e Tetris versus si ferma per entrambi.
- Pulsanti più facili da toccare in tutta l'app, con nome per il lettore di schermo.
- Ciò che arriva ad app chiusa entra subito, anche i testi lunghi inviati due volte.
- Frusta: ora fino a 10 di fila, uno ogni 0,3 s, poi una pausa di 5 s.
- L’avviso «messaggio trattenuto» conta solo i messaggi veri.
- Contatto inattivo sullo stesso Wi-Fi: testi lunghi e modifiche passano da internet.
</it-IT>
<en-US>
- Pause in every game: in tennis, maze and Tetris versus it stops for both players.
- Buttons are easier to tap across the app, and named for screen readers.
- What arrives while the app is closed shows up right away, including long texts that were sent twice.
- Whip: now up to 10 in a row, one every 0.3 s, then a 5 s pause.
- The “message on hold” notice now counts real messages only.
- Contact asleep on the same Wi-Fi: long texts and edits go over the internet.
</en-US>
<pt-BR>
- Pausa em todos os jogos: no tênis, no labirinto e no Tetris versus, para os dois.
- Botões mais fáceis de tocar em todo o app, e com nome para o leitor de tela.
- O que chega com o app fechado entra de primeira, também os textos longos enviados duas vezes.
- Chicote: agora até 10 seguidos, um a cada 0,3 s, e depois uma pausa de 5 s.
- O aviso de «mensagem retida» conta só as mensagens de verdade.
- Contato inativo no mesmo Wi-Fi: textos longos e edições vão pela internet.
</pt-BR>
<fr-FR>
- Pause dans tous les jeux : au tennis, au labyrinthe et à Tetris versus, elle vaut pour les deux.
- Boutons plus faciles à toucher dans toute l'app, nommés pour le lecteur d'écran.
- Ce qui arrive app fermée s’affiche tout de suite, y compris les longs textes envoyés deux fois.
- Fouet : jusqu’à 10 de suite, un toutes les 0,3 s, puis une pause de 5 s.
- L’avis « message retenu » ne compte que les vrais messages.
- Contact en veille sur votre Wi-Fi : les longs textes passent par internet.
</fr-FR>

### APK 3828 (d18-captura, rev/beeac06: D-18; 25-12-2026)

<es-419>
- Captura larga: en la información del chat, o al marcar dos o más mensajes, elige el primero y el último. Todo lo de en medio sale en una sola imagen para guardar o compartir.
</es-419>
<it-IT>
- Screenshot lungo: nelle informazioni della chat, o selezionando due o più messaggi, scegli il primo e l’ultimo. Tutto quello in mezzo esce in un’unica immagine da salvare o condividere.
</it-IT>
<en-US>
- Long screenshot: from the chat’s info, or by selecting two or more messages, pick the first and the last. Everything in between comes out as a single image to save or share.
</en-US>
<pt-BR>
- Captura longa: nas informações da conversa, ou ao marcar duas ou mais mensagens, escolha a primeira e a última. Tudo o que está no meio sai em uma única imagem para salvar ou compartilhar.
</pt-BR>
<fr-FR>
- Capture longue : dans les infos de la discussion, ou en sélectionnant deux messages ou plus, choisissez le premier et le dernier. Tout ce qui est entre les deux sort en une seule image à enregistrer ou à partager.
</fr-FR>

### APK 3828, también (f167-arreglo: F-167; 25-12-2026)

<es-419>
- Los textos recortados ya no parten un emoji por la mitad: no verás más el signo «�» en la lista, los comentarios de fotos o los nombres.
</es-419>
<it-IT>
- I testi accorciati non spezzano più un’emoji a metà: niente più «�» nell’elenco, nei commenti alle foto o nei nomi.
</it-IT>
<en-US>
- Shortened texts no longer cut an emoji in half: no more “�” in the list, photo captions or names.
</en-US>
<pt-BR>
- Os textos encurtados não cortam mais um emoji ao meio: acabou o “�” na lista, nas legendas de fotos e nos nomes.
</pt-BR>
<fr-FR>
- Les textes raccourcis ne coupent plus un emoji en deux : fini le « � » dans la liste, les légendes de photos ou les noms.
</fr-FR>

### APK 3824 (junta-b15, rev/7aa820f: F-164; 25-12-2026)

<es-419>
- Sin internet, tus mensajes pueden pasar por un teléfono cercano. Si esa conexión se corta, ahora se vuelve a pedir más rápido.
- Los textos recortados ya no parten un emoji por la mitad: no verás más el signo «�» en la lista, los comentarios de fotos o los nombres.
</es-419>
<it-IT>
- Senza internet, i tuoi messaggi possono passare da un telefono vicino. Se quella connessione cade, ora viene richiesta di nuovo più in fretta.
- I testi accorciati non spezzano più un’emoji a metà: niente più «�» nell’elenco, nei commenti alle foto o nei nomi.
</it-IT>
<en-US>
- Without internet, your messages can travel through a nearby phone. If that connection drops, it's now requested again faster.
- Shortened texts no longer cut an emoji in half: no more “�” in the list, photo captions or names.
</en-US>
<pt-BR>
- Sem internet, suas mensagens podem passar por um celular próximo. Se essa conexão cair, agora ela é pedida de novo mais rápido.
- Os textos encurtados não cortam mais um emoji ao meio: acabou o “�” na lista, nas legendas de fotos e nos nomes.
</pt-BR>
<fr-FR>
- Sans internet, vos messages peuvent passer par un téléphone proche. Si cette connexion se coupe, elle est maintenant redemandée plus vite.
- Les textes raccourcis ne coupent plus un emoji en deux : fini le « � » dans la liste, les légendes de photos ou les noms.
</fr-FR>

### APK 3823 (junta-s14, rev/e875502: D-9, D-10, D-14, D-21 y deslizar; 24-12-2026)

<es-419>
- Cuando te escriben, un pulpito teclea junto al nombre; debajo, «en línea» o la última vez. Se apaga en Ajustes.
- Desliza desde el borde izquierdo para regresar, en casi todas las pantallas.
- Látigo: un tentáculo sacude la conversación del otro. Está en la barra de escribir; se puede apagar en cada chat.
- Juegos nuevos: tenis y un laberinto en vivo con un contacto, y el reto de hoy en Tetris. Clasificación con tus contactos.
</es-419>
<it-IT>
- Quando ti scrivono, un polipetto digita accanto al nome; sotto, «è online» o l'ultima volta. Si spegne in Impostazioni.
- Scorri dal bordo sinistro per tornare indietro, in quasi tutte le schermate.
- Frusta: un tentacolo scuote la conversazione dell'altro. È nella barra di scrittura; si disattiva in ogni chat.
- Nuovi giochi: tennis e un labirinto dal vivo con un contatto, e la sfida di oggi in Tetris. Classifica con i tuoi contatti.
</it-IT>
<en-US>
- When someone writes to you, a little octopus types next to the name; below it, “online” or last seen. Turn it off in Settings.
- Swipe from the left edge to go back, on almost every screen.
- Whip: a tentacle shakes the other person's chat. It's in the typing bar; can be turned off in each chat.
- New games: live tennis and a maze with a contact, and today's Tetris challenge. Rankings with your contacts.
</en-US>
<pt-BR>
- Quando escrevem para você, um polvinho digita ao lado do nome; embaixo, «on-line» ou a última vez. Desligue em Ajustes.
- Deslize da borda esquerda para voltar, em quase todas as telas.
- Chicote: um tentáculo sacode a conversa da outra pessoa. Fica na barra de escrever; dá para desligar em cada conversa.
- Jogos novos: tênis e um labirinto ao vivo com um contato, e o desafio de hoje no Tetris. Classificação com seus contatos.
</pt-BR>
<fr-FR>
- Quand on vous écrit, un petit poulpe tape à côté du nom ; dessous, « en ligne » ou la dernière fois. Désactivable dans Réglages.
- Glissez depuis le bord gauche pour revenir, sur presque tous les écrans.
- Fouet : un tentacule secoue la discussion de l'autre. Dans la barre de saisie ; désactivable par discussion.
- Nouveaux jeux : tennis et labyrinthe en direct avec un contact, défi du jour dans Tetris. Classement avec vos contacts.
</fr-FR>

### APK 3818 (rev/4041217: D-1, D-2 y D-5; 24-12-2026)

<es-419>
- En un grupo, escribe @ para mencionar a alguien: su nombre sale resaltado y le avisa aunque tenga el grupo silenciado (se puede apagar).
- Notas para ti, en tu Perfil: un chat contigo para guardar ideas, listas, fotos o archivos. No se mandan a nadie.
- Programa un mensaje: mantén pulsado el botón de enviar y elige cuándo. Si Nexbeat está cerrada a esa hora, te avisa.
</es-419>
<it-IT>
- In un gruppo, scrivi @ per menzionare qualcuno: il suo nome è evidenziato e riceve l'avviso anche se il gruppo è silenziato (si può disattivare).
- Note per te, nel tuo Profilo: una chat con te per salvare idee, liste, foto o file. Non vengono inviate a nessuno.
- Programma un messaggio: tieni premuto il tasto di invio e scegli quando. Se Nexbeat è chiusa a quell'ora, ti avvisa.
</it-IT>
<en-US>
- In a group, type @ to mention someone: their name is highlighted and they get notified even if the group is muted (can be turned off).
- Notes to self, in your Profile: a chat with yourself to save ideas, lists, photos or files. They aren't sent to anyone.
- Schedule a message: hold the send button and pick when. If Nexbeat is closed at that time, it lets you know.
</en-US>
<pt-BR>
- Em um grupo, digite @ para mencionar alguém: o nome aparece destacado e a pessoa é avisada mesmo com o grupo silenciado (dá para desligar).
- Notas para você, no seu Perfil: uma conversa com você para guardar ideias, listas, fotos ou arquivos. Não são enviadas a ninguém.
- Programe uma mensagem: segure o botão de enviar e escolha quando. Se o Nexbeat estiver fechado nessa hora, ele avisa.
</pt-BR>
<fr-FR>
- Dans un groupe, tapez @ pour mentionner quelqu'un : son nom est mis en valeur et il est averti même si le groupe est en sourdine (désactivable).
- Notes pour toi, dans ton Profil : une discussion avec toi pour garder idées, listes, photos ou fichiers. Rien n'est envoyé à personne.
- Programmez un message : maintenez le bouton d'envoi et choisissez quand. Si Nexbeat est fermée à cette heure, elle vous prévient.
</fr-FR>

### APK 3815 (junta-f3, rev/cc756ed: D-3 y D-12; 24-12-2026)

<es-419>
- Teclado privado: le pide a tu teclado que no aprenda de lo que escribes (Ajustes → Privacidad).
- Si te equivocaste al poner tu nombre, puedes corregirlo una vez en los primeros 7 días.
</es-419>
<it-IT>
- Tastiera privata: chiede alla tastiera di non imparare da ciò che scrivi (Impostazioni → Privacy).
- Se hai sbagliato il tuo nome, puoi correggerlo una volta nei primi 7 giorni.
</it-IT>
<en-US>
- Private keyboard: asks your keyboard not to learn from what you type (Settings → Privacy).
- If you got your name wrong, you can correct it once within the first 7 days.
</en-US>
<pt-BR>
- Teclado privado: pede ao teclado que não aprenda com o que você escreve (Ajustes → Privacidade).
- Se errou seu nome, pode corrigi-lo uma vez nos primeiros 7 dias.
</pt-BR>
<fr-FR>
- Clavier privé : demande au clavier de ne pas apprendre de ce que vous écrivez (Réglages → Confidentialité).
- Si vous vous êtes trompé de nom, vous pouvez le corriger une fois dans les 7 premiers jours.
</fr-FR>

### APK 3812 (junta-c1, rev/8e7a531: F-105 y D-4; 24-12-2026)
- Busca en todos tus chats y grupos a la vez: escribe en la barra de Chats y toca un mensaje para ir directo a él.
- Ahora puedes editar un mensaje hasta 24 horas después de enviarlo.

### APK 3809 (F-162 y F-163; 24-12-2026)
- Si mandas un archivo con la red muy cargada, tus mensajes esperan menos detrás de él.

### APK 3807 (junta-b10, rev/5e983eb: F-99, F-160 y F-161; 24-12-2026)
- Si escribes sin conexión, el mensaje te lo dice en una línea: «Sin conexión. Se enviará solo.»
- Si alguien cerca te presta su internet y se corta un momento, vuelve en segundos y no al minuto.

### APK 3804 y 3805 (junta-s6, rev/40cfe15; junta-b9, rev/7bd18a4; 24-12-2026)
- Lo que escribes nada más abrir la app sale a la primera, también en grupos.
- En grupos, el video en alta calidad llega siempre a su video y los archivos grandes se comprueban al recibirlos.
- Si la conexión se corta justo al salir un mensaje, sale en cuanto vuelve, sin esperar de más.
- En llamadas de grupo, al acercar el teléfono al oído el sonido pasa al auricular.
- La guía de bienvenida cabe entera en la pantalla en los 18 idiomas, sin deslizar.

### APK de junta-b6 (F-88, F-17b y F-101; 24-12-2026)
- Al pasar de datos móviles a Wi-Fi, Nexbeat espera a que el Wi-Fi esté estable y abre lo nuevo antes de soltar lo de antes: sin cortes al entrar y salir de casa.
- Al volver a la app, el camino por Wi-Fi ya no se da por malo con una medida vieja.
- Un mensaje que esperaba a poder ir por internet sale en cuanto se puede.

### APK de rev/7440361 (SEG-PQ1 y SEG-PQ2; 24-12-2026)
- Tus chats renuevan solos, cada día o cada 50 mensajes, la protección contra los ordenadores cuánticos del futuro. Vale cuando los dos tienen esta versión.
- Las llamadas de grupo también llevan esa protección.

### APK de rev/367da93 (SEG-S, SEG-A y F-152; 24-12-2026)
- Por internet, tu teléfono se identifica la mitad de veces: más privado y gasta menos. Tus chats más recientes van primero.
- Por Bluetooth, tu teléfono cuenta menos de ti al entregar lo pendiente, si tu contacto también tiene esta versión.

### APK 3794 (F-151 y F-153; 24-12-2026)
- Si apagas las confirmaciones de lectura, los «leído» que aún no habían salido ya no se mandan, ni al volver la conexión.
- Si alguien abre tu estado con video mientras todavía se sube, le llega por internet sin mandarlo dos veces: menos datos y menos espera.

### APK 3793 (F-156, F-19, F-147 y F-115; 24-12-2026)
- Si al abrir algo no contesta, Nexbeat ya no se queda para siempre en la pantalla negra con el pulpo: te lo dice y, en cuanto puede, abre sola.
- En una videollamada, al cambiar de red la imagen vuelve antes.
- La guía de bienvenida está al día: aro de colores, bloqueo, evidencia y llamadas a toda pantalla.

### APK 3790 (F-155, F-157, F-113, F-131 y F-145; 24-12-2026)
- Más arreglos para que Nexbeat no se quede parado: al abrir, al volver, al cerrar y con internet que no responde.
- Si apagas Tor mientras arranca, se queda apagado.
- El «leído» ya no se pierde si la conexión se corta al abrir el chat: sale solo cuando vuelve.
- Si el otro teléfono no contesta, un archivo grande espera y sale solo, sin que lo toques otra vez.

### APK 3788 (SEG-R 5 y F-149; 24-12-2026)
- Si te escribe alguien que no es de tus contactos, ves su nombre solo si se comprueba que lo puso su teléfono; si no, o si usa una versión anterior, ves su Nexbeat ID.
- Por Bluetooth, una foto normal ya no te llega a veces como «ver una vez» cuando se pierde un pedazo por el camino: se vuelve a pedir y llega bien.

### APK 3785 (F-154; 24-12-2026)
- Arreglado: a veces, sobre todo después de actualizar, Nexbeat se quedaba en la pantalla negra con el pulpo y no abría.

### APK 3783 (F-140, F-141 y F-142; 24-12-2026)
- Al mandar un archivo, si el Wi-Fi hace falta y no se puede usar, el chat te dice por qué: enciéndelo o pídeselo a tu contacto con un toque, y sale solo.
- Las videollamadas por internet gastan menos datos.

### APK 3781 (24-12-2026)
- Los avisos cortos se quedan 7 segundos para que te dé tiempo de leerlos; tócalos y se quitan.
- Con Nexbeat cerrada, quien no es de tus contactos no puede hacer sonar tu teléfono una y otra vez.
- La conexión por internet se mantiene mejor al salir y volver, y gasta menos.
- Si el teléfono le corta internet a Nexbeat, tus mensajes entran en cuanto se lo devuelve.

### APK 3778 (24-12-2026)
- Sin internet y sin ningún contacto cerca, tu mensaje puede salir por el internet de otro Nexbeat cercano aunque no lo conozcas, y por ahí te llega la respuesta. Lo que escribes va cifrado. Por ahora solo textos.
- Si un teléfono que hacía de puente se va sin entregar tu mensaje, Nexbeat busca otro camino enseguida.
- Si el Bluetooth se apaga a mitad de un mensaje largo, espera sin insistir en vano y sale solo cuando vuelve.

### APK 3774 (24-12-2026)
- Con Nexbeat cerrada, las llamadas y los mensajes que te llegan a través de otro teléfono dicen de quién son.
- El bloqueo de contactos también vale para ellos.

### APK 3772 (24-12-2026)
- El bloqueo de contactos es más firme, también con Nexbeat cerrada.
- Las llamadas y videollamadas que te llegan ocupan toda la pantalla: con el teléfono bloqueado, en otra aplicación o dentro de Nexbeat. Los permisos se piden una sola vez, al abrir.
- La solicitud que mandas se ve en tu lista: «Esperando que acepte».
- El botón «+» ya no tapa textos y «atrás» ya no te saca de la bienvenida.
- El icono lleva gorro por Navidad.

### APK 3767 (24-12-2026)
- En un grupo, el aviso de un mensaje de alguien que no es tu contacto muestra su ID de Nexbeat, no el nombre que esa persona se ponga.
- El bloqueo de contactos es más firme.
- Al reenviar una foto o un archivo que te llegó, siempre sale el mismo que ves.

### APK 3766 (24-12-2026)
- Si reenvías un archivo que mandaste por internet a un contacto que estaba sin conexión, ya no se sube otra vez: sale más rápido y gasta menos datos.

### APK 3763 (24-12-2026)
- Al bloquear a alguien que te estaba buscando en el modo concierto, tu ubicación deja de enviársele al momento.
- Con Nexbeat cerrada, tus mensajes de los grupos que comparten también le salen, y los suyos del grupo te llegan completos aunque sean largos.
- Con Nexbeat cerrada, lo que te escriba a ti solo sigue sin llegar.
- Al empezar a hablar con alguien nuevo ya no se queda el aviso falso de que usa una versión vieja.

### APK 3762 (24-12-2026)
- Cuando un contacto cercano cierra la app y vuelve, tu teléfono insiste hasta oírlo si el Bluetooth estaba ocupado. Antes podía cortarse esa conexión.

### APK 3760 (23-12-2026)
- Dentro del chat, el símbolo de Bluetooth tiene el mismo azul que el aro de la foto en la lista. Sigue poniéndose amarillo o rojo si la señal baja.

### APK 3758 (23-12-2026)
- Al bloquear a alguien, lo que le tenías pendiente deja de salir y lo que te escriba no llega. No se le avisa. Al desbloquearlo, lo tuyo sale solo.
- En los grupos que comparten todo sigue igual.
- Al bloquear puedes activar «Guardar como evidencia»: lo que te mande se guarda aparte en tu teléfono, sin avisarte. Para verlo se pide tu huella, cara o PIN, y puedes exportarlo o borrarlo.

### APK 3755 (23-12-2026)
- En la lista de chats, cuando lo último es un contacto compartido dice «👤 Contacto». Antes se veía una línea de código.

### APK 3754 (23-12-2026)
- Si el servicio que avisa a un teléfono dormido falla un rato, tus mensajes vuelven a intentarlo a los pocos minutos de que se recupere, no horas después.
- Con el teléfono dormido, Nexbeat revisa de vez en cuando que su conexión siga viva y la rehace si se quedó muda.

### APK 3750 (23-12-2026)
- Al eliminar a un contacto se borra de tu teléfono toda la conversación con sus archivos, y lo que escriba después ya no llega ni suena.
- Para escribirse, los dos tienen que tenerse como contactos: si falta uno, el chat ofrece «Agregar».
- Si vuelves a agregar por internet a alguien que aún te tiene, te contesta solo.

### APK 3748 (23-12-2026)
- Si tú y tu contacto no se alcanzan, el mensaje llega pasando por otros teléfonos con Nexbeat cercanos aunque no los conozcas. Ninguno puede leerlo.
- Si tu internet no llega a uno de los servidores, la otra persona se entera aunque se pierda el primer aviso, y sus mensajes te llegan por otro.

### APK 3746 (23-12-2026)
- Los mensajes te llegan y te avisan también si cierras Nexbeat justo después de usarla o de actualizarla.
- Un archivo que se quedó a medias ya no frena la llegada de los demás mensajes con la app cerrada.
- Con la app cerrada, un mensaje que aún no puede salir para una persona ya no detiene los de las demás.

### APK 3743 (23-12-2026)
- Al abrir el chat con alguien que está cerca y sin internet, los teléfonos se preparan para mandar por Wi-Fi: la primera foto o archivo sale antes.
- En un grupo, lo que escribes también les llega a los miembros que no son tus contactos aunque cierres Nexbeat antes de tener internet.
- En Ajustes → Diagnóstico y ayuda: prueba técnica para medir tu firma con el dedo. Solo se envían números.
- Más seguridad al recibir fotos y textos largos con la app cerrada.

### APK 3740 (23-12-2026)
- Mejoras de seguridad al enviar y recibir mensajes, fotos, vídeos y archivos.
- Un comentario muy largo en una foto ya no se pierde.
- Un archivo grande que se corta y sigue por otra conexión continúa donde iba más veces, sin empezar de cero.

### APK 3738 (23-12-2026)
- Si tú y tu contacto se mandan un archivo a la vez estando cerca, los dos llegan rápido por Wi-Fi, uno detrás del otro. Antes chocaban y podían irse por un camino más lento.
- Si cierras la app justo después de escribir y al otro no le llega por Bluetooth, el mensaje le sale por internet. Antes podía quedarse esperando.

### APK 3736 (23-12-2026)
- Mejoras de seguridad en los mensajes y los miembros de los grupos.

### APK 3733 (23-12-2026)
- Mejoras de seguridad al recibir mensajes y fotos.

### APK 3730 (23-12-2026)
- Entre muchísima gente con Nexbeat, tu teléfono lo nota solo y ajusta su señal de Bluetooth para que se vean mejor entre todos; al salir, vuelve a lo normal.
- Cuando tu teléfono lleva mensajes de otros, los textos pasan antes que las fotos y los archivos.

### APK 3728 (23-12-2026)
- Cuando tu teléfono lleva mensajes de otros y se queda sin espacio, los mensajes son lo último que suelta, y los tuyos nunca se quitan para hacer sitio a los de otros.

### APK 3726 (23-12-2026)
- En un grupo, las fotos, audios y archivos, y también los textos largos, llegan completos por internet aunque una parte se pierda en el camino: la app vuelve a mandar lo que faltó.

### APK 3724 (23-12-2026)
- Recuperar tu cuenta es más seguro: tu guardián escribe el código de tu teléfono nuevo, y durante 30 días puede avisar si no fuiste tú.

### APK 3722 (23-12-2026)
- Los chats se ponen al día una vez al abrir la app o al volver a ella, y cuando tú actualizas: menos datos y batería.
- Un mensaje sin entregar se reintenta 3 días (un archivo, 24 horas); después lo ves como no entregado y puedes tocar «Intentar ya».
- Si se corta por internet el envío de un vídeo en HD o de una copia de respaldo, al volver sigue donde iba: no gasta tus datos dos veces.

### APK 3720 (23-12-2026)
- Al abrir la app, el aro de la foto de cada contacto dice cómo se le alcanza ahora: azul por Bluetooth, cian por Wi-Fi o internet, gris sin conexión.
- Más seguridad en llamadas y al agregar contactos.

### APK 3716 (23-12-2026)
- En un Wi-Fi sin internet, los mensajes siguen llegando y saliendo por tus datos móviles; al volver el internet, la app regresa al Wi-Fi.
- En un grupo, tus mensajes llegan también a miembros que no son tus contactos, y los suyos a ti, cifrados.
- Lo que te escribe en privado alguien fuera de tus contactos pasa primero por Solicitudes.
- Adornos de Navidad para tu foto: tócalos con el + de tu perfil. Se quitan solos el 7 de enero.

### APK 3712 (23-12-2026)
- Al mandar un archivo por Wi-Fi Direct, si el otro teléfono no puede prepararlo, lo dice y el archivo sigue por otro camino, en vez de quedarse esperando sin motivo.
- Cuando un mensaje pasa por teléfonos cercanos, al que no responde se le insiste menos y se da su turno a otro.

### APK 3710 (23-12-2026)
- Con el mismo Wi-Fi, si el teléfono de tu contacto se queda dormido la conexión ya no se cierra: al despertar sigue sin volver a conectar, y mientras tanto se le busca por otro camino.
- En los grupos ya no se pierde una reacción, edición, mensaje fijado o eliminado que llega mientras la app se está abriendo; y al quitar una reacción, queda quitada aunque llegue desordenada.

### APK 3708 (23-12-2026)
- Si te quedas sin internet, el teléfono busca por Bluetooth a tus contactos y se conecta cuando están cerca también con la app oculta o cerrada, aunque no tengas nada por enviar.

### APK 3706 (23-12-2026)
- Con la app abierta y un Wi-Fi que no da internet, la app busca sola por Bluetooth a tus contactos y se conecta cuando están cerca, aunque no tengas nada por enviar.

### APK 3704 (23-12-2026)
- Con la app cerrada o dormida, el aviso de un grupo ya dice quién escribe y qué dice, y el de un mensaje largo enseña el principio.
- Si borras un contacto, lo que tenías pendiente para esa persona deja de salir; si la vuelves a agregar, se envía solo.
- Menos intentos repetidos de conexión por Bluetooth con teléfonos cercanos.

### APK 3702 (23-12-2026)
- Las reacciones en los grupos ya las ven todos los miembros.
- Una foto o un archivo que quedó a medias en el otro teléfono se manda otra vez solo.
- Si tu cuenta es de una versión antigua y agregas a alguien por internet, la app te dice que hay que acercarse, y la solicitud le llega sola al estar cerca con «Agregar» abierto.

### APK 3700 (23-12-2026)
- Sin internet, fotos, notas de voz y archivos de hasta 1 MB, y textos muy largos, salen por Bluetooth o Wi-Fi local aunque cierres la app.
- Con la app cerrada, mensajes y llamadas llegan también por el Wi-Fi local.
- Al llegar un mensaje nuevo, las fotos, audios y mensajes de grupo anteriores que faltaban salen solos.
- Si tu teléfono pierde un texto tuyo y el otro lo tiene, vuelve solo.
- Un texto «no entregado» que el otro sí tenía pasa solo a ✓✓.

### APK 3697 (23-12-2026)
- Preparada la videollamada por internet para seguir con vídeo de verdad, igual de cifrado, cuando la red no deja la conexión directa. Se activará desde el servidor, sin otra actualización.

### APK 3695 (22-12-2026)
- Con la app cerrada, si te llaman dos personas, suenan las dos: contestas la que elijas y la otra sigue sonando.
- Si estás en una llamada con la app en segundo plano, la segunda llamada o videollamada llega con «Contestar» y «Rechazar».
- En una videollamada por internet se logra más veces la conexión directa; si no se puede, las imágenes llegan más seguidas.

### APK 3693 (22-12-2026)
- Un mensaje retenido porque cambió la clave de un contacto ya no se pierde si se cierra la app: aparece al aceptar la clave.
- Un mensaje largo o archivo que llegó a medias se completa aunque la app se cierre.
- Un archivo grande enviado con mala conexión llega completo aunque cierres la app.

### APK 3690 (22-12-2026)
- Con la app cerrada o dormida, el aviso ya muestra el texto del mensaje, no solo «Mensaje nuevo».
- Si ocultas el texto de un chat o usas el bloqueo de la app, el aviso sigue sin mostrarlo.

### APK 3688 (22-12-2026)
- Más seguridad en tus mensajes, en los grupos y al recuperar tu cuenta.
- Un mensaje largo de grupo que llega justo al abrir la app ya no se pierde.
- Al borrar una foto recibida se borra también su miniatura.

### APK 3686 (22-12-2026)
- Si tocas «Rechazar» en el aviso de una llamada con la app cerrada, quien llama lo ve enseguida. Los dos necesitan esta versión.
- Fotos, notas de voz y archivos llegan por Bluetooth con la app dormida o cerrada, y por Wi-Fi local con la app dormida.
- Los archivos de 1 a 5 MB siguen saliendo por internet con la app cerrada, con Wi-Fi y batería suficiente.
- Si ocultas el texto de los avisos, ya no dicen «Foto» ni «Nota de voz».
- Los mensajes nuevos también vibran.

### APK 3681 (22-12-2026)
- Cada contacto conectado lleva un aro en su foto: azul por Bluetooth, verde por Wi-Fi y naranja por internet. Ya no hay franja de conectados arriba.
- Dos fotos seguidas o a la vez por Bluetooth esperan su turno en el canal rápido, en vez de ir por el lento.
- «Editado» y «Llegó tarde» se leen mejor.
- Más seguridad en tus mensajes, en los grupos y al recuperar tu cuenta.
- En un grupo, un mensaje eliminado para todos ya no se queda escrito en la lista de chats.

### APK 3674 (22-12-2026)
- Al entrar a un grupo y traer los mensajes anteriores, un aviso te dice cuáles están sin verificar y desde dónde vuelven los verificados.

### APK 3671 (22-12-2026)
- Si no contestas una llamada o videollamada, queda el aviso «Llamada perdida» con el nombre de quien llamó. Al tocarlo se abre su chat.

### APK 3669 (22-12-2026)
- Los dos ✓✓ solo aparecen cuando el otro teléfono ya guardó el mensaje o el archivo completo, también con su app cerrada.
- Lo que escribes en un grupo sin conexión sale solo al volver internet, aunque cierres la app.
- Si borras un mensaje de grupo antes de que salga, ya no se envía.

### APK 3666 (22-12-2026)
- Con la app abierta, los servidores de internet ya no nos frenan a ratos por identificarnos demasiadas veces: los mensajes salen sin esas pausas.

### APK 3664 (22-12-2026)
- Si un mensaje se quedó en ✓ y uno más nuevo sí llegó, el anterior se vuelve a mandar solo y entra en su lugar por hora.
- Con la app abierta, ya no se pierde un mensaje porque un servidor lo entregue más tarde que otro.
- Eliminar para todos, editar y reaccionar le llegan al otro aunque vuelva días después.
- Con internet prestado por Bluetooth, la conexión ya no se corta y reabre sola.
- Del 24 de diciembre al 6 de enero, al abrir la app sale una vez un saludo de Navidad.

### APK 3661 (22-12-2026)
- Los dos ✓✓ de un mensaje o archivo salen cuando el otro teléfono ya lo tiene guardado, no antes.
- Si la app se cierra justo al recibirlo o el teléfono no puede guardarlo, vuelve a llegar solo y no se pierde.

### APK 3659 (22-12-2026)
- Recuperar tu cuenta funciona también con contactos que están lejos, y con un solo contacto más tu PIN. Todos ven el aviso, y «No fue él» rechaza ese teléfono.
- Pasar tu cuenta a otro teléfono pide siempre tu huella o tu PIN.
- Un desconocido cerca ya no puede hacer sonar una llamada con el nombre de un contacto.
- Con «Usar Tor siempre», las actualizaciones también van por Tor.

### APK 3654 (22-12-2026)
- Si el teléfono tarda en poder leer lo guardado al abrir la app, ya no se pierden tus chats archivados, los avisos sin texto, los ajustes de bloqueo y capturas, tus estados ni las notas de voz escuchadas.
- Lo mismo con los datos de recuperación de tu cuenta: un teléfono rechazado con «No fue él» sigue rechazado.

### APK 3652 (22-12-2026)
- Arreglado: a veces, al agregar a alguien pegado a ti, tardaba 17 segundos.
- La conexión ya no salta entre Wi-Fi y Bluetooth a cada rato, tampoco al volver a la app.
- Si a un contacto le falta tu clave, la app la pide con pausas cada vez más largas en vez de insistir sin parar.
- Al volver internet, la copia al buzón y los servidores se reintentan enseguida.

### APK 3650 (22-12-2026)
- Todo contacto que agregas (por Bluetooth, por su Nexbeat ID, por invitación o porque te escribió) sale arriba de la lista y parpadeando hasta el primer mensaje o hasta que abras su chat.
- La lista de chats sale antes al abrir la app.
- Arreglado: ocultar o cerrar la app recién abierta podía vaciar tu lista de contactos.

### APK 3647 (22-12-2026)
- El respaldo Fénix gasta muchos menos datos: ya no vuelve a mandar a tus contactos las fotos y mensajes que ya guardan.
- Si se cortan varias conexiones a la vez, el chat abierto responde mejor.

### APK 3644 (22-12-2026)
- Sin internet, con la app abierta, Nexbeat busca a tus contactos por Bluetooth y se conecta cuando están cerca, aunque no haya mensajes pendientes.
- Al abrir desde un aviso o compartir al arrancar, la app espera a tener lista tu identidad.
- El aviso de mensaje grande sale al mandarlo, no al abrir la app; un texto largo sin entregar tras 24 horas ya no se reintenta solo.
- Internet: menos reintentos repetidos de la copia al buzón y de servidores que no responden.

### APK 3642 (22-12-2026)
- Si la clave de un contacto llega por internet, tus mensajes esperan hasta que toques «Aceptar y enviar» o la rechaces, también en grupos.
- Quien bloqueas ya no puede despertar tu teléfono.
- Respaldo Fénix: con un solo contacto, te avisa si tu PIN es corto.

### APK 3640 (22-12-2026)
- Los videos de tu galería que publiques como estado salen sin la ubicación ni el modelo de tu teléfono.
- Respaldo Fénix: borrar a un contacto que lo guardaba ya no deja mensajes sin copia.

### APK 3636 (22-12-2026)
- Los textos que todavía decían NEXO ahora dicen Nexbeat, en todos los idiomas.

### APK 3632 (21-12-2026)
- Sin cambios visibles: el diagnóstico ya no cuenta las copias del respaldo Fénix entre tus contactos como archivos a medias.

### APK 3630 (21-12-2026)
- Sin cambios visibles: al volver a la app, el teléfono se vuelve a anunciar por Bluetooth una sola vez aunque vaya lento.

### APK 3628 (21-12-2026)
- Archivos grandes: si llega el mismo archivo dos veces a la vez, ya no se marca como dañado.

### APK 3624 (21-12-2026)
- Sin cambios visibles: mejora interna de archivos grandes (un archivo que se recibe a medias ya no pierde su comprobación al pasar un día).

### APK 3621 (21-12-2026)
- Si tu contacto tarda en responder la sincronía del chat, se vuelve a pedir sola y no se pierde.
- El símbolo de Wi-Fi Direct ahora es el del Wi-Fi con la palabra «Direct».

### APK 3616 (21-12-2026)
- Archivos grandes: el progreso del envío ya no vuelve a cero a mitad de camino.

### APK 3613 (21-12-2026)
- Seguridad de tus mensajes: la doble palomita (✓✓) solo aparece cuando el mensaje ya quedó guardado en el teléfono de tu contacto; si su teléfono no pudo guardarlo, se vuelve a enviar.

### APK 3611 (21-12-2026)
- Mientras un archivo va por Wi-Fi Direct, el símbolo de conexión del chat cambia al de Wi-Fi Direct; al terminar, vuelve al de Bluetooth.

### APK 3609 (21-12-2026)
- Por Bluetooth, lo que tenías pendiente vuelve a llegar en el orden en que lo escribiste.

### APK 3606 (21-12-2026)
- Lo que no salió en 24 horas queda con ✕: tócala y elige «Intentar ya» si quieres que salga.

### APK 3603 (21-12-2026)
- Durante una llamada por Bluetooth, los mensajes pendientes para otro contacto esperan a que cuelgues y salen al colgar, para que la voz no se corte.

### APK 3600 (21-12-2026)
- Contactos por internet: «en línea» ya no engaña ni parpadea, y tus mensajes no esperan por un camino caído.
- Seguridad: si el teléfono pierde la clave que cifra tus datos guardados, la app ya no la cambia en silencio: te avisa y eliges entre «Reintentar» o «Empezar de nuevo».
- Mientras eliges, los mensajes nuevos se ven pero no se guardan; lo guardado antes queda aparte y no se borra solo.

### APK 3594 (21-12-2026)
- Al abrir un chat ya no se reenvía una y otra vez lo que tu contacto ya tiene: menos datos, menos batería y sin ráfagas de mensajes repetidos.
- Las palomitas de entregado (✓✓) quedan bien aunque llegue una repetida o reinicies el teléfono.
- Seguridad: aceptar una solicitud de «cerca» sin prueba de cercanía ya no marca al contacto como cercano ni quita el aviso.

### APK 3588 (21-12-2026)
- Seguridad: aceptar una solicitud de «cerca» sin prueba de cercanía ya no marca al contacto como cercano ni quita el aviso (salió con el texto de la 3571).

### APK 3571 (21-12-2026)
- Recuperar cuenta: ahora busca a tus contactos cercanos sin pausas y te dice si el Bluetooth está apagado, cuántos teléfonos ve y a cuántos ya preguntó.
- Si el teléfono se reinicia a media recuperación, sigue sola al abrir la app.
- Arreglado: «Agregar», «Buscar a…» y la recuperación ya no se cortan entre sí la búsqueda por Bluetooth.

### APK 3566 (21-12-2026)
- Si apagas el servicio, nada lo vuelve a encender y la app te avisa.
- Llamadas de voz de grupo por internet arregladas; sus datos ya no salen en el chat.
- El aviso de mensajes recientes ya no se repite.
- Con la app cerrada, tus contactos por internet siguen viéndote disponible (aviso firmado, imposible de falsificar).
- Si un contacto deja de responder un buen rato, la app gasta menos radio buscándolo y tus mensajes siguen por los otros caminos.

### APK 3555 (20-12-2026)
- Con la pantalla apagada, Bluetooth y relés de internet notan antes si el otro dejó de responder.

### APK 3552 (20-12-2026)
- Tu copia en Google ya no se abre con un solo contacto.

### APK 3543 (20-12-2026)
- Ya no aparece el aviso vacío «Puede haber mensajes nuevos»; solo avisa cuando llega un mensaje de verdad.

### APK 3536 (16-12-2026)
- Grupos: al tocar la palomita de tu mensaje ves «Llegó a N de M» y a quién.
- Un mensaje viejo que no salió queda como «No se entregó»; «Intentar ya» lo vuelve a mandar.
- Saltar a un mensaje viejo de un chat largo ya no traba la pantalla.
- Si un vídeo no se puede leer del teléfono, la burbuja lo dice y puedes reintentar.
- Un adjunto dañado ya no se guarda ni queda pendiente para siempre.

### APK 3533 (16-12-2026)
- Llamadas de grupo: quien colgó o no contestó ya no vuelve a entrar con la llave anterior.
- Grupos: quien salió no recibe la llave nueva; se rechazan llaves viejas o con fecha futura.
- Si una conexión va y viene, la app ya no salta de camino a cada rato; un color avisa si va lenta.
- Fénix: al recuperar la cuenta, nunca se descarta el intento de tus contactos de confianza ni el de cerca.
- Wi-Fi local: tras un corte, la app reintenta pronto.
- Grupo: voz y vídeo también por internet.

### APK 3518 (15-12-2026)
- Si tu contacto avisa que la conexión va lenta, la app mide la suya al instante y solo cambia de camino si la medida propia lo confirma.
- Si te faltaba la clave de un contacto, tus mensajes ya no quedan esperando cuando hay internet: la clave se pide por internet y entra «sin verificar», con un aviso en el chat hasta que comparen el número de seguridad.

### APK 3513 (15-12-2026)
- Menos batería: el Bluetooth escanea y anuncia en modo equilibrado en reposo y pasa al modo rápido al instante cuando hay un mensaje por salir, una llamada o una transferencia.
- PIN de Fénix: ya no se aceptan PIN fáciles de adivinar (secuencias o cifras repetidas); la app pide uno más difícil.

### APK 3508 (15-12-2026)
- Más seguridad al recuperar tu cuenta con tus contactos de confianza: ahora está activada para todos y el bloqueo de un contacto que sospecha de la recuperación caduca a los 7 días, así nadie queda bloqueado para siempre.
- Lo que no se envió se reintenta solo, aunque cierres la app.

### APK 3497 (15-12-2026)
- Los vídeos se preparan mucho más rápido para mandarlos, y ya no llevan datos de ubicación ni del teléfono.
- Cuando tu contacto cierra la app ya no aparece como «sin internet»: los mensajes le llegan por internet igual, y la lista muestra por qué caminos lo alcanzas.
- Más seguridad: lo que guardas en tu teléfono ahora queda cifrado con una clave propia del dispositivo.

### APK 3490 (15-12-2026)
- Si cierras la app después de mandar algo que pasa por otro teléfono y no llega, se vuelve a enviar solo al abrirla.
- Más privacidad: el diagnóstico automático ya no manda teléfonos, direcciones ni identificadores de quien no es tu contacto.

### APK 3486 (15-12-2026)
- Un mensaje que llega a la vez por dos caminos ya no se procesa dos veces ni se pierde su confirmación.

### APK 3483 (15-12-2026)
- Llamadas con voz más fluida: menos retraso y menos cortes cuando la red va a tirones.
- Al llamar verás «Sonando…» cuando al otro ya le suena, o «No le llega» si la llamada no le alcanza; la conexión directa por internet se arma más rápido.

### APK 3479 (15-12-2026)
- Los reintentos de envío y de pedir claves esperan de forma más pareja: menos choques entre teléfonos y nada de esperas más largas de la cuenta.

### APK 3476 (15-12-2026)
- Arreglado: al reconectar por Bluetooth con alguien a tu lado, los mensajes ya no se van por internet sin necesidad.
- Arreglado: avisos de grupo que llegaban vacíos.
- Grupos donde solo escriben los administradores: los demás ya no ven la caja de escribir; si alguien escribió antes del cambio, su mensaje dice «No se entregó».
- Con el Bluetooth apagado, «Buscar» te ofrece encenderlo con un toque y empieza a buscar sola.
- Si cierras la app justo después de mandar un mensaje o un adjunto a alguien cercano, el respaldo por internet sale igual.
- Con Bluetooth lento ya no salen mensajes repetidos.
- Arreglado: recuperar los mensajes que faltan ya no falla cuando la respuesta tarda en llegar o la app se reinició entre medias.

### APK 3473 (15-12-2026)
- Más privacidad: tu teléfono ya no les da a tus contactos el identificador con el que se le despierta; solo un sello que no lo revela.

### APK 3469 (15-12-2026)
- El respaldo de tu cuenta ya no se atora en un Bluetooth que no responde: si hay Wi-Fi o internet con ese contacto, se manda por ahí.
- Más seguridad: un teléfono solo guarda copias de respaldo de contactos que lo eligieron, y solo si llegan cifradas.
- El respaldo ya no salta de un camino a otro a cada rato: cambia como mucho una vez cada pocos minutos.

### APK 3464 (15-12-2026)
- Los mensajes y archivos que se quedaban pendientes mucho tiempo ahora se vuelven a intentar solos, con esperas cada vez más largas, en vez de quedarse atorados.
- Menos cambios de camino innecesarios cuando el Wi-Fi o internet fallan solo unos segundos.

### APK 3457 (14-12-2026)
- Tus datos guardados en el teléfono pasan a un cifrado más fuerte, separado por tipo (claves, contactos, mensajes); lo pasa sola al abrir la app.

### APK 3448 (14-12-2026)
- Más seguridad al agregar a alguien de cerca: el teléfono prueba que es quien dice ser; si no puede probarlo (por ejemplo, con una versión anterior de la app), la solicitud queda para que la aceptes tú y su llave se marca «sin verificar» hasta que comparen el número de seguridad o el QR.

### APK 3438 (14-12-2026)
- Más datos internos (sin contenido ni nombres) para medir cuándo y por qué un mensaje o archivo cambia de camino.

### APK 3434 (14-12-2026)
- Envíos y confirmaciones evitan el Wi-Fi o internet que va mal si hay otro camino bueno.

### APK 3431 (14-12-2026)
- Sin cambios visibles: el decisor único de caminos decide si internet cuenta para un contacto.

### APK 3428 (14-12-2026)
- Más seguridad al recuperar tu cuenta con tus contactos: alguien que manda piezas falsas ya no puede bloquear la recuperación.
- Arreglado: agregar a alguien desde la guía ya no abre la pantalla «Agregar» sola.
- Arreglado: al volver a agregar de cerca a un contacto que habías borrado, la conexión por Bluetooth queda confirmada al instante (antes podía quedar «sin dueño»).

### APK 3420 (14-12-2026)
- Con la app cerrada, los mensajes pendientes eligen el camino con las mismas reglas que con la app abierta (por ejemplo, Wi-Fi local antes que Bluetooth cuando hay los dos), sin dejar de probar ninguno.

### APK 3418 (14-12-2026)
- Con la app cerrada, los mensajes pendientes se reintentan con las mismas esperas que con la app abierta (y nunca más tarde que antes), y dos teléfonos ya no reintentan exactamente a la vez.

### APK 3414 (14-12-2026)
- Sin cambios visibles: todos los reintentos de mensajes pendientes pasan ahora por un solo punto que anota su causa, para encontrar y arreglar demoras.

### APK 3412 (14-12-2026)
- Sin cambios visibles: el diagnóstico también anota por qué se reintenta un mensaje pendiente al abrir un chat, al volver a la app o al conectar, para encontrar y arreglar demoras.

### APK 3409 (14-12-2026)
- Sin cambios visibles: el diagnóstico anota por qué se vuelve a intentar mandar un mensaje pendiente, para encontrar y arreglar demoras.

### APK 3406 (14-12-2026)
- Fénix más seguro: para ayudar a recuperar una cuenta comparas un código de 6 cifras; borrar un contacto quita su papel de guardián; los intentos del PIN los cuenta el chip.
- Si tu PIN de Fénix es de un formato anterior, la app te pide cambiarlo.

### APK 3403 (14-12-2026)
- Un archivo que se atora por Bluetooth a medias sigue solo por el Wi-Fi o por internet desde donde iba, en vez de quedarse esperando.
- Si cierras la app con un archivo grande pendiente, el aviso de que viene le llega igual a tu contacto por internet.

### APK 3399 (14-12-2026)
- Sin cambios visibles: el registro de fallos y el diagnóstico ya no se pierden si el teléfono se apaga justo mientras se guardan.

### APK 3385 (14-12-2026)
- Con datos de pago o un Wi-Fi compartido desde otro teléfono, la app usa primero los caminos gratis y sube a datos si el Bluetooth no confirma a tiempo.

### APK 3380 (14-12-2026)
- Mensajes y archivos se guardan completos antes de darse por recibidos (a salvo de cortes y reinicios); un archivo grande cortado sigue desde lo guardado.

### APK 3377 (14-12-2026)
- Más seguro ante cortes de luz o reinicios: los mensajes y trozos de archivo que llegan se guardan completos antes de darlos por recibidos.

### APK 3370 (14-12-2026)
- Más seguridad por Bluetooth: un teléfono que se hace pasar por uno de tus contactos (con su ID, su anuncio o su clave) ya no se queda con sus mensajes; solo una prueba firmada lo enlaza.

### APK 3363 (14-12-2026)
- Arreglado: si se corta el Bluetooth con mensajes por salir, ahora se reenvían solos por otro camino (también los de una llamada en curso).

### APK 3358 (14-12-2026)
- Más seguridad: lo que la app guarda en el teléfono se lee siempre cifrado; un archivo puesto en claro ya no se acepta.

### APK 3356 (13-12-2026)
- Mensajes que quedaron guardados en un relé sin la doble palomita: en cuanto la otra persona aparece por Bluetooth o el mismo Wi-Fi, se le vuelven a mandar directo.
- Archivos que se quedaban «a medias» por días: ahora se reanudan o se cierran diciendo por qué.
- Siguiente: S5 cifrado en reposo (solo Ea), tren 6.

### APK 3354 (13-12-2026)
- Grupos donde solo escriben los administradores: ahora nadie más puede colar mensajes, ediciones ni fijados por la sincronización o el historial.
- Diagnóstico: muestra bien el Bluetooth de cada conexión y ya no repite la hora en cada línea.

### APK 3352 (13-12-2026)
- Archivos grandes por internet: si no hay conexión directa por Tor ni el mismo Wi-Fi, ya no se atascan a trozos en los relés; esperan con el motivo a la vista y salen solos en cuanto se puede.
- Diagnóstico más útil: dice cuánto tardó cada paso de un envío o conexión y avisa solo cuando algo se atora.

### APK 3348 (13-12-2026)
- Llamadas de grupo más seguras: nadie puede hacerse pasar por otro ni repetir audio viejo; si quien te pasa la voz de alguien se la traga, se cambia solo de camino.
- Ya no se repite «Sin clave» cada 5 segundos: la clave se pide con calma y el mensaje sale al llegar.
- Bluetooth: con dos conexiones al mismo teléfono ya no se corta la buena por una peor.
- El diagnóstico mide la batería en mAh (más fino que el %).

### APK 3341 (13-12-2026)
- Llamadas de grupo más seguras: quien te pasa la voz de otro no puede cambiarla ni inventarla; si no se puede comprobar, su fila dice «sin verificar».

### APK 3339 (13-12-2026)
- Llamadas de grupo más firmes: si dos personas no se oyen directo, un solo teléfono les pasa la voz (el que tiene mejor batería), y si ese se va, otro toma su lugar en menos de un segundo.
- Si nadie puede pasarte la voz de alguien, su fila dice «Sin ruta con…» en lugar de «No contestó».

### APK 3337 (13-12-2026)
- Diagnóstico automático más corto: manda solo lo necesario para hallar la falla y no repite una falla que ya se está arreglando.

### APK 3334 (13-12-2026)
- Más privado: el diagnóstico automático ya no va por relés públicos de internet y sale sin nombres ni IDs completos de tus contactos.

### APK 3329 (13-12-2026)
- Llamada de 3 con puente: si alguien se va de la llamada, a los que lo oían a través de otro les sale «Salió» al momento.

### APK 3327 (13-12-2026)
- Llamada de 3: si dos de ustedes no se oyen directo, el tercero les pasa la voz solo y se ve en pantalla («A través de…»).

### APK 3325 (13-12-2026)
- Arreglado: un vídeo, foto o nota de voz que mandas como respuesta ya no se va a otro chat si cambias de chat mientras se prepara.
- Más seguro: un mensaje cifrado repetido de una versión vieja ya no entra dos veces.

### APK 3323 (12-12-2026)
- Arreglado: si dos personas se borran y quieren volver a agregarse, ahora se ven en «Agregar», aunque sigan juntas en un grupo.

### APK 3320 (12-12-2026)
- Deslizar en un chat trae al momento lo que le falte a cualquiera de los dos, aunque sean muchos mensajes.

### APK 3318 (12-12-2026)
- «Agregar» muestra al instante a quien tiene NEXO cerca, también si el teléfono ya estaba buscando.

### APK 3315 (12-12-2026)
- Sin cambios visibles: el diagnóstico ya no confunde la pausa de la cámara con un cambio de camino y dice a quién iba cada mensaje que sigue sin ✓✓.

### APK 3313 (12-12-2026)
- Cámara: si sales de la cámara del teléfono sin tomar foto, vuelves directo al chat (antes se abría la cámara de NEXO y se cortaba un momento el Bluetooth con tu contacto).

### APK 3311 (12-12-2026)
- Mejorado: cuando todos los caminos con un contacto van mal, los mensajes salen por el de siempre en vez de saltar de uno a otro; y el Bluetooth que acaba de volver ya no se descarta si es el único camino.

### APK 3308 (12-12-2026)
- Archivos grandes: si empiezan a salir por Bluetooth y vuelve el Wi-Fi, se pasan al Wi-Fi a mitad y siguen desde donde iban (mucho más rápido).

### APK 3302 (11-12-2026)
- Sin cambios visibles: ajustes internos de pruebas.

### APK 3299 (11-12-2026)
- Arreglado: mandar un archivo grande por Wi-Fi ya no hace que la señal con otros contactos de la misma Wi-Fi se vea mala.
- Arreglado: el aviso de mala conexión de un contacto ya no se repite cuando llega por varios caminos a la vez.

### APK 3297 (11-12-2026)
- «Agregar»: quien está a tu lado sale primero en la lista.

### APK 3294 (11-12-2026)
- Arreglado: si un servidor recibe tus mensajes pero no confirma que los guardó, tu teléfono lo nota y usa otro; antes el mensaje se quedaba esperando.
- El puente ya no reintenta cada 9 segundos a un contacto dormido: espera más entre intentos y ahorra batería.

### APK 3290 (10-12-2026)
- Con un contacto que aún no actualiza la app, tu mensaje espera sin reintentar sin parar y sale solo en cuanto él abre la app.

### APK 3288 (10-12-2026)
- Arreglado: al abrir la app, el primer mensaje ya no lo rechaza un servidor por «demasiados envíos».

### APK 3285 (10-12-2026)
- En la lista de chats, cada conversación dice hace cuánto llegó el último mensaje («hace 5 min», «hace 2 d»), en todos los idiomas.

### APK 3283 (10-12-2026)
- Más rápido: al reconectar, lo que te llega se muestra sin la espera de medio segundo que había.

### APK 3281 (10-12-2026)
- Arreglado: mandar un archivo por internet ya no frena tus mensajes de texto (el servidor dejaba de aceptarlos).
- Cuando el Bluetooth con un contacto falla, tu teléfono lo vuelve a intentar antes: a los 2, 5 y 10 minutos (antes esperaba hasta una hora).

### APK 3264 (09-12-2026)
- Arreglado: si desde tu red no abren los servidores donde tu contacto recibe tus mensajes, ahora se lo avisa tu teléfono y él te escucha también en los demás: tus mensajes llegan.
- Arreglado: mensajes que pasaban por el teléfono de un amigo (Jump) y tardaban hasta un minuto de más.
- Más rápido: en «Agregar», con muchos teléfonos cerca, todos salen con su nombre antes.

### APK 3257 (09-12-2026)
- Arreglado: mensajes por internet que se quedaban esperando cuando los servidores de tu contacto no abrían desde tu red; ahora salen por otro servidor donde él también lee.

### APK 3255 (09-12-2026)
- Sin cambios en la app: mejora interna en cómo se prueba cada versión antes de publicarla.

### APK 3253 (09-12-2026)
- Sin cambios en la app: mejora interna en cómo se prueba cada versión antes de publicarla.

### APK 3251 (09-12-2026)
- El enlace de invitación ahora manda una solicitud: tú decides si la aceptas.
- Fondo compartido: te avisa cuando el otro ya lo tiene puesto.
- Arreglado: mensajes recibidos con la app cerrada que se perdían al abrirla.
- Arreglado: archivos que se quedaban esperando con el otro cerca.
- Más seguridad: si un puente no entrega tu mensaje, sale por otro camino; una copia vieja en Google ya no abre la cuenta.
- Juegos: pausa, partida guardada y puntajes que no se pierden.
- Puente más rápido.

### APK 3248 (08-12-2026)
- Más seguridad: sin cifrado no sale ningún mensaje y las solicitudes van selladas.
- Tu cuenta solo va a Google si la proteges con PIN de Fénix o contactos.
- Un PIN de Fénix viejo ya no basta: la app pide cambiarlo.
- El chat avisa si no se pudo comprobar la llave de un contacto.
- Arreglado: un mensaje que falló ya no sale como enviado.
- Arreglado: el historial ya no se pierde si llega incompleto.
- Bluetooth y Wi-Fi más estables.
- Lista de chats: la foto abre las opciones.

### APK 3247 (07-12-2026)
- Más seguridad: nadie cerca puede trabar la app.
- Agregar por enlace pregunta «¿Lo conoces?» y se puede deshacer.
- Recuperar la cuenta pide tu PIN o que un contacto confirme.
- Más difícil seguirte por Bluetooth o Wi-Fi: tu código cambia.
- Si alguien usa una versión vieja, su chat le avisa.
- Juegos: puntaje y ranking.
- Lista de chats fluida con muchos contactos.
- Archivos grandes y mensajes perdidos llegan sin esperar.
- Arreglado: al agregar de cerca, a veces no podían escribirse.

### APK 3239 (07-12-2026)
- Si se va el internet o el Wi-Fi, lo pendiente sigue al momento por otro camino listo.
- La llamada cambia de camino sin cortarse cuando el Wi-Fi va mal y vuelve cuando mejora.
- Fotos y archivos medianos también por Wi-Fi Aware, punto de acceso local y Bluetooth clásico.
- Con mucha gente cerca, la app trabaja menos y gasta menos batería.
- Al volver a la app ya no relee los chats de todos tus contactos.

### APK 3236 (06-12-2026)
- Desliza hacia abajo la lista de chats: el pulpo de Nexbeat la actualiza.
- Enter hace salto de línea; se envía con el botón azul.
- Fotos más ligeras y GIF como vídeo corto.
- Recuperar la cuenta al reinstalar es más rápido.
- Chats largos abren sin trabarse; menos esperas por Bluetooth.
- Arreglado: por un puente dejaban de llegar mensajes.
- 13 idiomas nuevos (alemán, chino, japonés, árabe…); si no está el tuyo, inglés.
- Un archivo que pasa del Bluetooth al Wi-Fi sigue donde iba.

### APK 3231 (06-12-2026)
- Arreglado: un mensaje que el otro pedía de nuevo ya no se queda sin volver a salir.
- Menos datos: Nexbeat ya no baja varias veces lo mismo de internet cuando espera una confirmación.

### APK 3230 (06-12-2026)
- Arreglado: con alguien a tu lado, al reconectar por Bluetooth los mensajes ya no se van por internet.
- Arreglado: avisos de grupo que llegaban vacíos.
- Grupos donde solo escriben los administradores: los demás ya no ven la caja de escribir; si alguien escribió sin saberlo, su mensaje dice «No se entregó».
- Con el Bluetooth apagado, «Buscar» te ofrece encenderlo con un toque y empieza a buscar sola.
- Arreglado: una solicitud a alguien a tu lado ya no se pierde por una respuesta de internet.

### APK 3224 (05-12-2026)
- Nuevo chat «Nexbeat» arriba: te enseña en un minuto a escribir, reaccionar y mandar una nota de voz, probándolo tú mismo.
- Sin contactos aún: «Cerca de ti» te muestra a quien tenga Nexbeat a tu lado y lo agregas con un toque; o invita con un enlace o con su ID.
- Antes de invitar o aceptar a alguien se te pide tu nombre, para que siempre sepan quién eres.
- Nuevo logo de Nexbeat: el pulpo.

### APK 3222 (05-12-2026)
- Sin contactos aún: invita con un enlace, agrega con su ID, mira quién está cerca o prueba un chat de prueba.
- Estados: un video que tu teléfono no puede mostrar ya no sale como un reproductor negro; avisa y se publica tal cual.

### APK 3221 (05-12-2026)
- Bienvenida más rápida: ya no hay que escribir tu nombre al empezar (lo pones cuando quieras en Perfil).
- Los permisos se piden cuando hacen falta: los avisos con tu primer contacto y la batería tras tu primer chat.
- Sin contactos aún: invita con un enlace o tu QR, mira quién está cerca de ti o prueba un chat de prueba.

### APK 3220 (04-12-2026)
- Seguridad: al abrir un archivo recibido se revisa lo que de verdad contiene; uno disfrazado ya no se abre como lo que dice ser.
- Diagnóstico: un archivo que ya está en el buzón ya no sale como «a medias».

### APK 3218 (04-12-2026)
- Notas de voz 4–5 veces más ligeras: los audios largos salen mucho más rápido.
- Recuperadas las ✓✓ de mensajes que el otro sí recibió.
- Internet: si un contacto usa otros servidores, la app se conecta a los suyos.
- Cabecera del chat más limpia.

### APK 3216 (04-12-2026)
- Llamada fuera de la app: aviso con «Colgar».
- Modo concierto: barra arriba y grupo en ámbar.
- El aviso de un chat muestra hasta 10 mensajes.
- Internet prestado por Bluetooth ya no cuenta como otro camino.
- Bluetooth a medias: ya no va y viene entre Bluetooth e internet.
- Textos largos a una app dormida: ✓✓ sin abrirla.
- Un archivo por Bluetooth cortado sigue donde iba.
- Wi-Fi Direct: si el otro está ocupado, vuelve en 30 s.
- «Agregar» sin nadie cerca: Reintentar o Invitar.

### APK 3213 (03-12-2026)
- Nuevo ícono con fondo blanco.
- Sin botones «X»: todas las pantallas se cierran con el gesto de atrás.
- Modo sol: los colores del modo concierto se entienden al sol y los botones se distinguen.
- Si un teléfono te presta internet y cambia de red, ya no te quedas sin conexión.
- Editar fotos: texto que se agranda, achica e inclina con dos dedos y se acomoda solo; stickers y música (la foto va como video corto). También en los estados.
- Arreglos y mejoras de conexión por Bluetooth.

### APK 3212 (03-12-2026)
- Arreglado: un mensaje recibido con la app cerrada podía perderse si el teléfono cerraba NEXO antes de abrirla.
- Menos avisos falsos de «cambio de camino» cuando el que cambia de red eres tú.
- El diagnóstico automático respeta lo que elegiste al empezar (con o sin nombres).
- Editar fotos más a la vista: un lápiz en cada foto antes de mandarla, y ahora también en las fotos de la cámara.

### APK 3211 (03-12-2026)
- Edita tus fotos antes de mandarlas: dibuja, escribe, gira y recorta.
- En llamada con altavoz, al acercarte el teléfono al oído el sonido pasa al auricular.
- Al abrir la app se gastan menos datos.
- Tu teléfono y el de tu contacto se cuentan cómo está su conexión, para elegir mejor el camino.

### APK 3210 (03-12-2026)
- Arreglado: un mensaje podía verse en la lista de chats pero no al abrir el chat.
- Si al otro le falta un mensaje, se le vuelve a mandar solo.
- Al volver a la app, los chats se comparan con todos tus contactos.
- Arreglado: agregar a alguien con Bluetooth lento a veces no terminaba.
- Los mensajes cortos ya no esperan tras un envío pesado por un puente.
- Modo sol con fondo de chat: ahora todo se lee bien.
- Android 8 a 11: aviso si la ubicación está apagada (sin ella no se ve a nadie cerca).

### APK 3208 (02-12-2026)
- Modo concierto (Nuevo grupo): encontrarse entre la gente.
- Bluetooth: más rápido y sin repetirse.
- Internet: sin saturar a los servidores.
- Modo sol: al instante y en gris claro, sin tocar fotos, tus burbujas ni tu fondo.
- Sincronía: lo viejo en su fecha, sin avisar.
- Leyendo arriba, lo nuevo ya no te baja.
- Mensajes seguidos: una sola burbuja.
- Fotos: el doble toque vuelve a alejar.
- Arreglado: responder a alguien agregado por internet.

### APK 3205 (01-12-2026)
- Si la conexión con alguien empieza a fallar, Nexbeat prepara otro camino y, si se pone mala, tus mensajes siguen por él solos.
- Al volver la buena conexión, todo regresa solo al camino de siempre.

### APK 3204 (01-12-2026)
- Los chats se sincronizan: si a ti o al otro le falta un mensaje, al entrar al chat vuelve a su lugar.
- Modo sol: al sol la app pasa sola a colores claros (Ajustes → Apariencia).
- Si la conexión se pone débil, el chat y la llamada te lo dicen.
- La primera vez que usas algo, una pista corta te enseña sus gestos.
- Eliminar un contacto pregunta antes, y la lista se recupera sola si se vacía.
- Videollamada de grupo en cuadros.
- Arreglado: burbujas deformadas y ✓✓ tras cambio de clave.

### APK 3197 (01-12-2026)
- Al deslizar un chat ves «Quitar de la lista» y, al pasar el punto, «Suelta para quitar».
- Wi-Fi Direct: los archivos chicos ya no esperan a montar la conexión si por Bluetooth llegan antes.
- Wi-Fi Direct: si el otro no contesta, el archivo sigue por otro camino en segundos (antes esperaba 25 s).

### APK 3196 (01-12-2026)
- Las pantallas ya no se agrandan con dos dedos (fotos y videollamada sí, como siempre).
- La guía de bienvenida y los primeros pasos ya salen en tu idioma.
- Wi-Fi Direct: si el otro tiene el Wi-Fi apagado no se pierde tiempo, y al encenderlo los archivos van rápido.
- Chats: buscador fijo arriba; desliza un chat para quitarlo hasta su próximo mensaje; «Archivar» en el menú ⋮.
- Internet más estable: menos reconexiones a los servidores.

### APK 3193 (01-12-2026)
- Estando cerca, los textos van por Bluetooth directo, sin gastar datos; si no llegan, siguen por internet.
- El Bluetooth ya no busca sin parar: mira al abrir la app y busca solo si hay algo por entregar. Menos batería.
- Llamar a alguien a tu lado sin internet: «Conectando…» y suena.
- Deslizar para actualizar trae también las fotos de quien acaba de llegar.
- Al volver a la app, internet ya no se bloquea 10 minutos.
- Más estable con los teléfonos dormidos. Actualiza en los dos.

### APK 3190 (30-11-2026)
- Bluetooth rehecho por dentro: más estable con los teléfonos dormidos y sin cortes al abrir la app. Actualiza en los dos teléfonos.
- Si un contacto se alejó, deja de llamarlo hasta volver a verlo: menos batería.
- Las fotos ya no esperan detrás de un vídeo grande.
- Arreglado: un vídeo que llegaba dos veces.
- La foto del grupo se ve en grande al tocarla.
- Sin internet, halla antes un teléfono cercano que le preste el suyo.

### APK 3181 (29-11-2026)
- Primeros minutos más fáciles: una portada explica cada permiso.
- Si un amigo te invita con su enlace, un toque y ya están hablando.
- Foto de perfil en alta calidad: tócala para verla grande.
- Estados: ves cuánto falta por cargar y puedes reintentar.
- Internet: mensajes y palomitas ya no esperan horas si un servidor rechaza un archivo.
- Menos envíos repetidos: gasta menos datos y batería.
- Sin internet propio, pasar por el de un amigo conecta mejor.

### APK 3179 (29-11-2026)
- ¡NEXO ahora se llama Nexbeat!
- Chat: fecha de cada día, mensajes seguidos en una burbuja, desliza a la izquierda para reenviar y mantén presionado para seleccionar.
- Solicitudes de contacto arriba de tus chats.
- Guía de bienvenida nueva, más viva y completa.
- Ajustes → Seguridad y privacidad → «Más sobre Nexbeat» y agradecimientos.

### APK 3172 (28-11-2026)
- Toca la foto de un chat o grupo para verla en grande (en el grupo, también cambiarla).
- Toca el nombre (›) para ver «Información» del chat. Adiós a la rueda.
- En un grupo, toca el nombre de alguien para ver su tarjeta: mensaje, llamar o agregarlo.
- La lista de chats ahora con tarjetas y fondo negro puro.
- Por internet, menos bloqueos de los servidores.
- Si Android retrasa tus avisos, tus contactos te despiertan solo con lo primero.

### APK 3170 (27-11-2026)
- Por internet, tus mensajes van a los servidores donde tu contacto los lee: ya no se marcan ✓ si él no los va a recibir.
- Con la app cerrada, NEXO escucha los mismos servidores que abierta y respeta cuando uno pide esperar (menos bloqueos).
- Al poner tu foto de perfil o la del grupo, ahora la ajustas tú (mover, acercar o alejar) y se ve más nítida.
- En los grupos ya puedes eliminar para todos un mensaje tuyo.
- Si un contacto ya no te tiene agregado, NEXO te lo avisa.

### APK 3167 (28-11-2026)
- Responde con nota de voz, foto o archivo.
- Nuevo: encuestas, mensajes temporales y elegir quién ve tus estados.
- En un grupo, mantén presionado el fondo para cambiarlo.
- Desliza hacia abajo en un chat para actualizarlo.
- Los mensajes por internet llegan aunque los servidores estén saturados, sin repetirse.
- Los archivos lentos ya no se cortan y siguen donde iban.
- Guía de bienvenida al día y pantallas más cómodas.

### APK 3161 (27-11-2026)
- Al traer los mensajes anteriores de un grupo, también llegan las imágenes mandadas como archivo.
- Cuando alguien entra a un grupo sale un solo aviso.
- Ajustes del grupo: se vuelve con el gesto de atrás, sin botón.
- El botón de Estados es una flecha y te enseña el gesto.

### APK 3160 (26-11-2026)
- Si un servidor de internet pone límite, NEXO deja de insistirle y usa otros: tus mensajes ya no se quedan con «!».
- Las notas de voz en un grupo se suben una sola vez.
- Fondo del grupo: el que elijas es solo para ti; compartirlo es opcional.
- Al traer los mensajes anteriores de un grupo, también llegan las fotos grandes.
- Ventanas y menús con el mismo estilo.

### APK 3159 (26-11-2026)
- Icono nuevo.
- El botón de agregar es un +; la pantalla principal se llama Chats.
- Botón Estados arriba, con puntito si hay nuevos.
- Toca el símbolo junto al nombre del chat: te dice por qué camino va.
- Crear grupo desde los tres puntos (⋮) de un contacto; menús con iconos claros.
- Adjuntar con el nombre de cada opción.
- «Se unió al grupo» ya no suma sin leer.
- Guía de bienvenida nueva.

### APK 3156 (25-11-2026)
- Tocar la foto de un grupo en la lista de chats la abre en grande, como la de un contacto.
- Internet prestado más estable: no se suelta al volver a NEXO y cambia de servidor solo si uno falla.
- Un mensaje rechazado por los servidores queda pendiente y sale solo, sin marcarse como fallido.

### APK 3155 (25-11-2026)
- Sin Wi-Fi ni datos, el internet prestado de un NEXO cercano se conecta en segundos.
- Un mensaje que los servidores rechazan queda pendiente y sale solo, en vez de fallar.
- Archivos que llegan con NEXO dormida no se atoran; un archivo grande ya no vuelve a empezar.
- Archivo grande a un grupo con alguien sin Wi-Fi: espera y se manda solo.
- Menos desconexiones falsas al volver a NEXO.

### APK 3154 (25-11-2026)
- Logo nuevo.
- Sin internet ni Wi-Fi, al abrir el chat con alguien cercano se prepara Wi-Fi Direct para mandar rápido.
- Videollamada: zoom con dos dedos solo sobre la imagen del otro, los botones siempre vuelven al tocar y la ventanita muestra solo la llamada.
- La llamada suena desde el primer segundo y una actualización espera a que cuelgues.
- Archivo grande con el Wi-Fi del otro apagado: espera y se manda solo.
- Lo que llega con NEXO dormida queda guardado aunque el teléfono la cierre.

### APK 3153 (25-11-2026)
- Grupos: al agregarte te llega una invitación para aceptar o rechazar.
- Quien entra a un grupo puede ver los mensajes de los últimos 30 días con «Ver mensajes anteriores» (el creador puede desactivarlo).
- Bluetooth más ordenado: menos conexiones repetidas con la misma persona y el teléfono que hace de puente ya no manda dos veces lo mismo.

### APK 3150 (24-11-2026)
- Bloquear contacto (en su chat, la lista o su perfil): no te llegan sus mensajes, llamadas ni estados y no ve tu foto. No se le avisa; en grupos se le sigue viendo.
- Arriba del chat, el símbolo de la conexión junto al nombre.
- Una respuesta a medias ya no pasa a otro chat.
- Al volver a NEXO, un enlace Bluetooth muerto se rehace antes.
- Menú de un mensaje más compacto.

### APK 3148 (24-11-2026)
- Bluetooth más firme con quien tienes cerca: al volver a abrir NEXO ya no se queda colgado un enlace viejo; los dos teléfonos se ponen de acuerdo en cuál conservar.
- Si los servidores de internet piden ir más despacio, NEXO espera un poco antes de reintentar en vez de insistir.
- Mensajes fijados: un toque en la franja te lleva al mensaje y pasa al siguiente fijado; mantén pulsado para quitarlo.

### APK 3146 (24-11-2026)

### APK 3142 (24-11-2026)

### APK 3127 (23-11-2026)
<es-419>
- Sin internet, un teléfono NEXO cercano pasa tus mensajes, textos largos y archivos aunque tenga la app dormida o cerrada, y la confirmación de entrega vuelve por el mismo camino.
</es-419>

### APK 3125 (23-11-2026)
<es-419>
- Vista previa real de enlaces, por Tor y solo de tus contactos.
- Aviso antes de abrir un enlace que imita a otro sitio.
- Despertar a un contacto dormido es más seguro.
- Nadie puede hacerse pasar por un contacto para desviar tus mensajes.
- Menú del mensaje más corto (para responder, desliza) y «Copiar» al marcar varios.
- Archivos chicos más rápidos con Bluetooth lento.
- Videollamada contestada desde el aviso: tu imagen vuelve sola.
- App más ligera.
</es-419>

### APK 3123 (23-11-2026)
<es-419>
- Seguridad reforzada: nadie puede hacerse pasar por un contacto ni falsificar tus ✓✓, ni de cerca ni en la misma Wi-Fi.
- Si alguien que no es tu contacto te escribe, aparece en «Solicitudes» para que decidas.
- Si cambia la clave de un contacto, tus mensajes siguen saliendo mientras decides.
- El comentario de las fotos y «ver una vez» viajan cifrados; las capturas se bloquean al ver una foto de «ver una vez».
- Grupos más difíciles de manipular; ajustes en la ruedita de arriba.
</es-419>

### APK 3121 (23-11-2026)
<es-419>
- Grupos: al crear eliges «Todos participan» o «Personalizado» (quién escribe, agrega y edita). Los cambios ya no se pierden si dos los hacen a la vez.
- NEXO te avisa si tu teléfono tiene sus avisos apagados, sin sonido o en «No molestar».
- Con mucha gente cerca (metro, conciertos) busca mejor y conecta primero con quien tiene un mensaje tuyo esperando.
- Archivos medianos más rápidos por Bluetooth.
- El enlace de invitación ya abre su página.
- Ajustes: nueva sección «Notificaciones».
</es-419>

### APK 3119 (22-11-2026)
<es-419>
- Lo que quedó en espera (mensajes, fotos, notas de voz) sale solo al volver el internet, aunque NEXO esté cerrada o el teléfono bloqueado.
- Sin internet: si tu contacto aparece cerca por Bluetooth, le llega sin abrir NEXO, incluso tras reiniciar el teléfono.
- Ajustes → Apariencia: color y estilo de tus burbujas y tipo de letra.
- Fondo propio en chats, llamadas, Perfil y Ajustes: deja el dedo en un espacio libre.
- Miniatura de videollamada: sigue con otras apps y ya no sale sin videollamada.
</es-419>

### APK 3117 (22-11-2026)
<es-419>
- Abrir NEXO ya no corta el Bluetooth con tus contactos cercanos.
- Menos enlaces Bluetooth repetidos o atascados: los mensajes de cerca salen más seguido a la primera.
- Las ✓✓ llegan a tiempo también con contactos recién agregados.
- Deslizar para actualizar ya no salta al desplazar la lista de contactos.
- Con la letra grande del teléfono, nombres y botones ya no se cortan ni se enciman.
- La videollamada en miniatura vuelve con sus botones al tocarla.
</es-419>

### APK 3116 (20-11-2026)
<es-419>
- Mejoras internas para medir cuánta batería gasta y cuánto se calienta el teléfono en una llamada.
- Menos cortes y reconexiones seguidas del Bluetooth con algunos teléfonos.
- Al mandar un archivo grande, la tarjeta te dice por dónde fue (por ejemplo Wi-Fi Direct) y a qué velocidad.
- Más datos internos para entender y mejorar el Wi-Fi Direct y cada camino de conexión.
</es-419>

### APK 3113 (20-11-2026)
<es-419>
- NEXO sigue recibiendo por Bluetooth aunque el teléfono la cierre o se reinicie: los mensajes de quien está cerca te llegan y te avisan sin abrir la app.
</es-419>

### APK 3111 (19-11-2026)
<es-419>
- Si internet se corta un momento, tus mensajes quedan en espera y salen solos (ya no se marcan como fallidos).
</es-419>

### APK 3109 (19-11-2026)
<es-419>
- Al abrir NEXO, los contactos cercanos siguen conectados por Bluetooth sin cortes.
</es-419>

### APK 3108 (19-11-2026)
<es-419>
- Gasta menos datos al volver a la app: ya no vuelve a bajar lo que ya tenía.
- Tras apagar y encender el Bluetooth, los mensajes salen al momento.
</es-419>

### APK 3107 (19-11-2026)
<es-419>
- Los avisos para despertar a un contacto dormido ya salen bien.
</es-419>

### APK 3106 (19-11-2026)
<es-419>
- Si el ahorro de batería frena a NEXO en el teléfono de un contacto, lo verás en su chat para pedirle que lo active.
- Si te llegan mensajes tarde por el ahorro de batería, NEXO te avisa y te ayuda a arreglarlo en un toque.
</es-419>

### APK 3105 (18-11-2026)
<es-419>
- En teléfonos Honor, el botón para permitir el inicio automático de NEXO ya abre la pantalla correcta.
- Mejoras internas para que los mensajes despierten a un teléfono que estuvo apagado o sin red.
</es-419>

### APK 3104 (18-11-2026)
<es-419>
- Al abrir un vídeo del chat ya no aparece el cuadro gris con el botón de play antes de que empiece.
- Ponle un comentario a tus fotos, imágenes y archivos antes de enviarlos.
- Las fotos panorámicas y muy grandes ya se envían; las de formatos que no se pueden mostrar van como archivo.
</es-419>

### APK 3102 (18-11-2026)
<es-419>
- Mejoras internas: el diagnóstico evita contar el tiempo con la app congelada, y no repite avisos de diagnóstico.
</es-419>

### APK 3101 (18-11-2026)
<es-419>
- Un mensaje que va por otro teléfono ya no sale con «!» mientras espera: queda en espera.
- El Bluetooth ya no se satura cuando tu teléfono hace de puente, y un texto en curso pasa solo al enlace que queda.
</es-419>

### APK 3100 (18-11-2026)
<es-419>
- El Wi-Fi ya no se corta al volver a la app tras tenerla minutos en segundo plano.
</es-419>

### APK 3099 (18-11-2026)
<es-419>
- El Wi-Fi con un contacto de app dormida se confirma antes.
- Un mensaje ya entregado no vuelve a marcarse como fallido.
</es-419>

### APK 3098 (18-11-2026)
<es-419>
- El contacto con la app dormida se ve en línea al abrir su chat en pocos segundos, sin esperar a que despierte.
</es-419>

### APK 3097 (18-11-2026)
<es-419>
- Bluetooth más estable cuando hay dos conexiones con el mismo contacto: ya no se corta la que funciona.
- El diagnóstico mide la velocidad real de los archivos por internet y explica los cierres inesperados de la app.
</es-419>

### APK 3096 (18-11-2026)
<es-419>
- Estados nuevos, como TikTok: a pantalla completa y solos; desliza arriba o de lado; dos toques = me gusta.
- Une a tu llamada una que entra: hablan los tres.
- Crea grupos desde el botón de agregar.
- Silencia chats, destaca y fija mensajes.
- Stickers con video.
- Deslizar para contestar, desde cualquier punto.
- La videollamada ya no se traba con la cámara.
- Tetris a dos: llega toda la basura.
- Vuelven los avisos cortos; puedes ocultar el aviso fijo.
</es-419>

### Bloque anterior sin número (quedó suelto fuera del historial; rescatado el 18-11-2026)
<es-419>
- Para agregar a alguien cercano ahora se le manda una solicitud: aparece en su lista para aceptar o eliminar, como con el NEXO ID. Al aceptarla, quedan agregados los dos.
- Si la descarga de una actualización se corta por la red, se reintenta sola.
- Ya no llegan avisos de mensajes que nadie mandó: las copias de respaldo y los estados viajan sin avisar.
</es-419>
<it-IT>
- Per aggiungere qualcuno vicino ora gli si manda una richiesta: compare nella sua lista per accettare o eliminare, come con il NEXO ID. Quando accetta, siete aggiunti tutti e due.
- Se il download di un aggiornamento si interrompe per la rete, riprova da solo.
- Non arrivano più avvisi di messaggi che nessuno ha mandato: le copie di sicurezza e gli stati viaggiano senza avvisare.
</it-IT>
<en-US>
- Adding someone nearby now sends them a request: it shows in their list to accept or delete, like with the NEXO ID. Once they accept, you are both added.
- If an update download is cut off by the network, it retries on its own.
- No more alerts for messages nobody sent: backup copies and statuses now travel silently.
</en-US>
<pt-BR>
- Para adicionar alguém por perto agora é enviada uma solicitação: aparece na lista da pessoa para aceitar ou excluir, como com o NEXO ID. Ao aceitar, os dois ficam adicionados.
- Se o download de uma atualização cair por causa da rede, ele tenta de novo sozinho.
- Não chegam mais avisos de mensagens que ninguém mandou: as cópias de segurança e os status viajam sem avisar.
</pt-BR>
<fr-FR>
- Pour ajouter quelqu'un à proximité, une demande lui est maintenant envoyée : elle apparaît dans sa liste pour accepter ou supprimer, comme avec le NEXO ID. Une fois acceptée, vous êtes ajoutés tous les deux.
- Si le téléchargement d'une mise à jour est coupé par le réseau, il réessaie tout seul.
- Plus d'alertes pour des messages que personne n'a envoyés : les copies de sauvegarde et les statuts voyagent sans prévenir.
</fr-FR>

### APK 3091 (17-11-2026)
<es-419>
- Ahora puedes elegir varios mensajes y reenviarlos juntos: mantén pulsado uno, toca «Seleccionar» y marca los demás.
- Con datos móviles, al abrir NEXO con Wi-Fi llegan todos los mensajes que quedaron pendientes mientras estaba en segundo plano.
</es-419>
<it-IT>
- Ora puoi scegliere più messaggi e inoltrarli insieme: tienine premuto uno, tocca «Seleziona» e segna gli altri.
- Con i dati mobili, aprendo NEXO col Wi-Fi arrivano tutti i messaggi rimasti in sospeso mentre era in secondo piano.
</it-IT>
<en-US>
- You can now pick several messages and forward them together: long-press one, tap «Select» and mark the rest.
- On mobile data, opening NEXO on Wi-Fi now brings every message left pending while it was in the background.
</en-US>
<pt-BR>
- Agora você pode escolher várias mensagens e encaminhá-las juntas: mantenha uma pressionada, toque em «Selecionar» e marque as outras.
- Com dados móveis, ao abrir o NEXO no Wi-Fi chegam todas as mensagens que ficaram pendentes enquanto ele estava em segundo plano.
</pt-BR>
<fr-FR>
- Vous pouvez maintenant choisir plusieurs messages et les transférer ensemble : appui long sur l'un, « Sélectionner », puis cochez les autres.
- Avec les données mobiles, en ouvrant NEXO en Wi-Fi, tous les messages restés en attente pendant qu'il était en arrière-plan arrivent.
</fr-FR>

### APK 3090 (17-11-2026)
<es-419>
- Ya puedes editar un mensaje de texto que enviaste (hasta 15 minutos), también en grupos: mantenlo pulsado y toca «Editar».
- Nueva lupa en Contactos para buscar por nombre o NEXO ID.
- Las fotos y notas de voz ya no se envían dos veces: gastas menos datos.
- Los videos y audios de los estados ya se ven y se escuchan.
- La ubicación que mandas lleva una miniatura del mapa.
- Las fotos de la Galería ya no fallan al enviarlas en algunos teléfonos.
</es-419>
<it-IT>
- Ora puoi modificare un messaggio di testo inviato (entro 15 minuti), anche nei gruppi: tienilo premuto e tocca «Modifica».
- Nuova lente in Contatti per cercare per nome o NEXO ID.
- Foto e vocali non vengono più inviati due volte: consumi meno dati.
- Video e audio degli stati ora si vedono e si sentono.
- La posizione che invii mostra una miniatura della mappa.
- Le foto della Galleria non falliscono più all'invio su alcuni telefoni.
</it-IT>
<en-US>
- You can now edit a text message you sent (within 15 minutes), in groups too: long-press it and tap «Edit».
- New search button in Contacts to find people by name or NEXO ID.
- Photos and voice notes are no longer sent twice, so you use less data.
- Status videos and audio now play (before, they didn't).
- Locations you send now include a small map preview.
- Gallery photos no longer fail to send on some phones.
</en-US>
<pt-BR>
- Agora você pode editar uma mensagem de texto enviada (até 15 minutos), também em grupos: mantenha pressionada e toque em «Editar».
- Nova lupa em Contatos para buscar por nome ou NEXO ID.
- Fotos e áudios não são mais enviados duas vezes: você gasta menos dados.
- Vídeos e áudios dos status agora são reproduzidos.
- A localização que você envia mostra uma miniatura do mapa.
- Fotos da Galeria não falham mais ao enviar em alguns celulares.
</pt-BR>
<fr-FR>
- Vous pouvez maintenant modifier un message texte envoyé (jusqu'à 15 minutes), aussi dans les groupes : appui long puis «Modifier».
- Nouvelle loupe dans Contacts pour chercher par nom ou NEXO ID.
- Les photos et vocaux ne sont plus envoyés deux fois : vous consommez moins de données.
- Les vidéos et audios des statuts se lisent enfin.
- La position que vous envoyez montre un aperçu de la carte.
- Les photos de la Galerie ne bloquent plus à l'envoi sur certains téléphones.
</fr-FR>

### APK 3087 (17-11-2026)
<es-419>
- Si Android cierra NEXO (por una actualización o al reiniciar), vuelve sola y sigue recibiendo mensajes por internet sin que la abras.
- Con datos móviles NEXO gasta menos datos y tus fotos y notas de voz salen más rápido.
</es-419>
<it-IT>
- Se Android chiude NEXO (per un aggiornamento o al riavvio), si riapre da sola e continua a ricevere messaggi via internet senza aprirla.
- Con i dati mobili NEXO consuma meno dati e foto e vocali partono più in fretta.
- I pulsanti delle richieste di contatto ora sono in italiano.
</it-IT>
<en-US>
- If Android closes NEXO (after an update or a restart), it comes back on its own and keeps receiving messages over the internet without opening it.
- On mobile data NEXO uses less data and your photos and voice notes go out faster.
- Contact request buttons are now in English.
</en-US>
<pt-BR>
- Se o Android fechar o NEXO (por uma atualização ou ao reiniciar), ele volta sozinho e continua recebendo mensagens pela internet sem você abrir.
- Com dados móveis o NEXO gasta menos dados e suas fotos e áudios saem mais rápido.
- Os botões das solicitações de contato agora estão em português.
</pt-BR>
<fr-FR>
- Si Android ferme NEXO (après une mise à jour ou un redémarrage), il revient tout seul et continue de recevoir les messages par internet sans l'ouvrir.
- Avec les données mobiles, NEXO consomme moins et vos photos et vocaux partent plus vite.
- Les boutons des demandes de contact sont maintenant en français.
</fr-FR>

### APK 3086 (17-11-2026)
<es-419>
- Te llega una notificación cuando alguien quiere agregarte como contacto, aunque NEXO esté en segundo plano.
- NEXO se da cuenta antes cuando un contacto cercano deja de responder y lo busca por otro camino.
</es-419>
<it-IT>
- Ricevi una notifica quando qualcuno vuole aggiungerti come contatto, anche con NEXO in background.
- NEXO si accorge prima quando un contatto vicino smette di rispondere e lo cerca per un'altra strada.
- Nelle chiamate i pulsanti non vengono più tagliati: ora dicono «Video» e «Vivavoce».
</it-IT>
<en-US>
- You get a notification when someone wants to add you as a contact, even with NEXO in the background.
- NEXO notices sooner when a nearby contact stops responding and reaches them another way.
</en-US>
<pt-BR>
- Você recebe uma notificação quando alguém quer te adicionar como contato, mesmo com o NEXO em segundo plano.
- O NEXO percebe antes quando um contato próximo para de responder e o procura por outro caminho.
</pt-BR>
<fr-FR>
- Vous recevez une notification quand quelqu'un veut vous ajouter comme contact, même avec NEXO en arrière-plan.
- NEXO remarque plus vite quand un contact proche ne répond plus et le joint autrement.
</fr-FR>

### APK 3085 (17-11-2026)
<es-419>
- Al grabar una nota de voz, los botones de borrar y enviar ya no se cortan.
- Con muchos NEXO cerca, la app va más ligera y tus contactos se conectan antes.
</es-419>
<it-IT>
- Mentre registri un vocale, i pulsanti per eliminare e inviare non vengono più tagliati.
- Con tanti NEXO vicini, l'app è più leggera e i tuoi contatti si collegano prima.
</it-IT>
<en-US>
- While recording a voice note, the delete and send buttons are no longer cut off.
- With many NEXO users nearby, the app runs lighter and your contacts connect sooner.
</en-US>
<pt-BR>
- Ao gravar um áudio, os botões de apagar e enviar não ficam mais cortados.
- Com muitos NEXO por perto, o app fica mais leve e seus contatos se conectam antes.
</pt-BR>
<fr-FR>
- Pendant l'enregistrement d'un vocal, les boutons supprimer et envoyer ne sont plus coupés.
- Avec beaucoup de NEXO autour, l'app est plus légère et vos contacts se connectent plus vite.
</fr-FR>

### APK 3084 (17-11-2026)
- El «leído» y las dos palomitas llegan aunque se corte la conexión justo en ese momento; los archivos ya no se atoran en la fila.

### APK 3083 (17-11-2026)
- Todos los botones responden igual al tocarlos; adiós al cuadrado en los botones de las llamadas.
- Un contacto ya no se queda arriba en tu lista si no te escribió nada nuevo.
- «Eliminar para todos» ahora borra siempre, aunque el borrado llegue antes que el mensaje; reacciones y fotos de grupo más fiables.

### APK 3082 (16-11-2026)
- Los mensajes que ya llegaron ya no se quedan como pendientes ni se vuelven a mandar al abrir la app.
- Con datos móviles lentos, NEXO se da cuenta antes y tus mensajes salen más rápido.

### APK 3081 (16-11-2026)
- Fotos más nítidas: se mandan a mayor tamaño y calidad, sobre todo por Wi-Fi e internet.
- «Cámara» abre la cámara de tu teléfono: fotos con toda su calidad y modo noche. Si sales sin tomar foto, puedes grabar video con la de NEXO.
- Ya no te llegan avisos del chat que tienes abierto.

### APK 3080 (16-11-2026)
- Los estados ahora tienen su propia pantalla: desliza Contactos hacia la izquierda para verlos.

### APK 3079 (16-11-2026; la 3078 se paró en las pruebas: esta la lleva)
- Bluetooth más estable: si dos teléfonos quedan conectados dos veces, NEXO cierra la conexión sobrante y se queda con la más rápida.

### APK 3077 (16-11-2026; la 3076 se paró en las pruebas: esta la lleva)
- Desliza entre las fotos y videos de un chat; para salir, desliza arriba o abajo.
- Al mandar fotos o videos, toca el ojo de los que quieras que se vean una sola vez.
- Toca un enlace de TikTok, Instagram, Facebook o YouTube y se abre en su app; comparte a NEXO desde «Compartir».
- El aviso fijo de NEXO ya no tapa tus mensajes.
- Arreglado: guardar videos en la galería, el «leído» al abrir desde el aviso y letras cortadas en las burbujas.

### APK 3075 (16-11-2026; la 3074 se paró en las pruebas: esta la lleva)
- Al abrir un chat, NEXO prepara el camino para que tu mensaje salga al instante.
- Los emojis solos se ven grandes y sin burbuja.
- Si las notificaciones están apagadas, te avisamos y te llevamos a activarlas.
- Agregar a alguien a una videollamada ya no corta el video; con doble toque agrandas a uno.
- Llamadas: «atrás» las minimiza en una barra arriba, la de voz pasa a video sin colgar y aguantan el cambio de Wi-Fi a datos.
- Arreglado: el otro no te oía si salías de la app mientras sonaba.

### APK 3073 (16-11-2026; la 3071 y la 3072 se pararon en las pruebas: esta las lleva juntas)
- Al llamar oyes el «tuuu… tuuu…» mientras suena del otro lado.
- Más protección contra impostores al agregar contactos, unir chats y pagar cobros.
- Tu respaldo elige solo a tus contactos más cercanos como guardianes.
- Desliza un mensaje a la derecha para responderlo. En la nota de voz: desliza a la izquierda para cancelar o mantén y suelta para enviar.
- Oculta el texto de los avisos de un chat desde sus opciones.
- Ajustes por secciones y el mismo estilo limpio en toda la app, también en las llamadas.

### APK 3070 (16-11-2026)
- Invita a tus amigos a NEXO con un enlace por WhatsApp, TikTok o donde quieras: al tocarlo te agregan.
- Si borras un contacto y lo vuelves a agregar, ves su foto de perfil de ahora, no una vieja.
- Al guardar una foto o un vídeo en tu galería, el botón se pone verde y te dice dónde quedó.
- Deslizar para actualizar gasta muchos menos datos.
- Escucha las notas de voz a 1.5× o 2× con el botón de velocidad.
- Un contacto que agregas en persona sale en línea por internet al momento.

### APK 3069 (15-11-2026)
- Una nota de voz o una foto por internet a alguien con la app dormida ya no gasta tus datos reenviándose: espera a que despierte.
- Las fotos y notas de voz por internet llegan mucho más rápido.
- Las llamadas por internet gastan menos datos.

### APK 3068 (15-11-2026)
- Un mensaje largo que pasa por el teléfono de otro contacto ya no se queda reenviándose si ese teléfono está dormido: busca otro camino.

### APK 3067 (15-11-2026)
- Si mandas un archivo a alguien con la app dormida, NEXO la despierta y espera a que conteste, sin gastar batería reenviándolo.

### APK 3066 (15-11-2026)
- NEXO ya está en portugués y en francés.
- Los avisos del teléfono (mensajes, llamadas, actualizaciones) salen en el idioma de la app.
- El diagnóstico registra si la app se cierra y por qué, y cuántos datos usa NEXO, para arreglar fallos más rápido.
- Mejoras internas para que la app sea más estable y fácil de mantener.

### APK 3065 (15-11-2026; la 3062 y la 3064 se cancelaron al construirse: esta las lleva juntas)
- Si un servidor de internet falla, la app usa otro de reserva en segundos, sin que lo notes.
- El diagnóstico muestra el nombre de cada contacto y cuánta batería gasta el teléfono con NEXO, para encontrar fallos más rápido.
- Mejoras internas para que la app sea más estable y fácil de mantener.

### APK 3061 (15-11-2026)
- Al abrir Ajustes ves al momento si hay versión nueva: «Actualizar a la versión N».
- El aviso «Hay una versión nueva» muestra lo que trae al desplegarlo.
- Al volver a la app tras un cambio de red, se reconecta una sola vez y más rápido.

### APK 3060 (15-11-2026)
- Dos llamadas a la vez, con la pantalla dividida.
- Al contestar la segunda, la otra queda en espera; «Reanudar» cambia de una a otra.
- Con dos llamadas, los botones de llamar se apagan.
- «Mensaje»: responde con un texto a quien te llama estando en otra llamada.
- Al agregar a alguien a una llamada, quien ya estaba entra solo al grupo.
- En grupo, todos se oyen aunque contesten a destiempo.
- Lo nuevo de cada versión, junto al botón de actualizar.

### APK 3059 (15-11-2026)
- En una llamada de grupo, quien no contesta en 45 segundos sale como «No contestó».
- Llamada normal y de grupo a la vez: la pantalla se divide en dos, cada una con sus botones.

### APK 3058 (15-11-2026)
- Mientras recibes algo grande por Bluetooth, NEXO sigue buscando a los contactos que se alejaron.

### APK 3057 (14-11-2026)
- Una llamada por Wi-Fi ya no frena lo que va por Bluetooth a otros contactos.
- Si la cámara está bloqueada en una videollamada, el aviso se toca y abre los permisos de NEXO.
