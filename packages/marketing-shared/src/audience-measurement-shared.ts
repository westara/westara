/**
 * Privacy-policy block for self-hosted Umami (Slim + CWV) and the app funnel.
 * The website paragraph is the approved disclosure. Art. 21 names the live
 * rights-exercise section. Retention runs until the instance is deleted.
 * All eleven locales are legal-signed.
 */

import type { MarketingLocale } from "./locale-shared";

export const UMAMI_PROCESSOR_NAME = "Hetzner Online GmbH";
export type AudienceMeasurementSection = {
  heading: string;
  body: string;
};

export type AudienceMeasurementCopy = {
  review: "legal-signed";
  websiteHeading: string;
  websiteBody: string;
  appHeading: string;
  appBody: string;
  optOutLabel: string;
  optInLabel: string;
  offConfirm: string;
  onConfirm: string;
};

const DE: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Reichweitenmessung (Umami, selbst betrieben)",
  websiteBody: `*Reichweitenmessung (Umami, selbst betrieben).* Zur Zählung von Seitenaufrufen und ausgewählten Nutzungsereignissen (Klicks auf festgelegte Marketing-Schaltflächen) setzen wir die Open-Source-Software Umami auf einer von uns betriebenen Start9-Instanz (EU/DE) ein, erreichbar unter stats.westara.io. Die öffentliche Anbindung erfolgt über einen Tunnel-Server der *${UMAMI_PROCESSOR_NAME}* (Deutschland; Auftragsverarbeiter; Auftragsverarbeitungsvertrag geschlossen). Erfasst werden insbesondere aufgerufene Pfade bzw. Ereignisname, Zeitstempel und grobe technische Merkmale (z. B. Browser- oder Gerätetyp, ungefähres Land) sowie allenfalls grobe Ereignis-Eigenschaften (z. B. Kennung der Marketing-Schaltfläche). Soweit aktiviert, erfassen wir zudem aggregierte Seiten-Leistungskennzahlen (Core Web Vitals, z. B. Lade- und Interaktionszeiten wie LCP, INP, CLS). Wir übermitteln keine E-Mail-Adressen, Nutzer- oder Haushaltskennungen, Namen, IBAN, Banknamen als Freitext, Dateinamen, Rohdaten von Importen oder Werbe-Tracking-Parameter. Für diese Messung setzen wir keine Cookies; Suchparameter und URL-Fragmente werden nicht erfasst. Signale „Do Not Track“ und „Global Privacy Control“ sowie die lokale Opt-out-Einstellung umami.disabled werden beachtet. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an Reichweitenmessung und Produktverbesserung). Widerspruch: Art. 21 DSGVO (Kontakt Ziffer 13) bzw. Opt-out über umami.disabled. Speicherdauer in Umami: unbegrenzt, bis zur Löschung der Instanz.`,
  appHeading: "Nutzungsstatistik in der App",
  appBody: `Um zu erkennen, an welcher Stelle neue Haushalte mit Westara nicht weiterkommen, werten wir Daten aus, die wir für die Bereitstellung Ihres Kontos ohnehin speichern: Zeitpunkt der Registrierung, ob und wann ein erster Import oder ein erstes Konto angelegt wurde, ob Sie sich in den ersten Tagen erneut angemeldet haben und ob aus dem Test ein bezahlter Tarif wurde. Wir nutzen dafür nur unsere eigene Datenbank, keine Tracking-Dienste Dritter. Wir betrachten ausschließlich zusammengefasste Wochenwerte, nicht einzelne Haushalte, und geben die Zahlen nicht weiter.

*Rechtsgrundlage:* Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist die Verbesserung unseres Produkts. *Speicherdauer:* wie die zugrunde liegenden Kontodaten; die Wochenwerte enthalten keine personenbezogenen Daten. *Widerspruch:* jederzeit per E-Mail an legal@westara.io (Art. 21 DSGVO); wir nehmen Ihren Haushalt dann aus der Auswertung heraus.`,
  optOutLabel: "Reichweitenmessung in diesem Browser abschalten",
  optInLabel: "Reichweitenmessung in diesem Browser wieder einschalten",
  offConfirm:
    "Die Reichweitenmessung ist in diesem Browser jetzt ausgeschaltet.",
  onConfirm:
    "Die Reichweitenmessung ist in diesem Browser wieder eingeschaltet.",
};

const EN: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Audience measurement (Umami, self-hosted)",
  websiteBody: `*Audience measurement (Umami, self-hosted).* To count page views and selected usage events (clicks on designated marketing buttons), we run the open-source software Umami on a Start9 instance we operate (EU/DE), reachable at stats.westara.io. Public access is provided via a tunnel server of *${UMAMI_PROCESSOR_NAME}* (Germany; processor; data-processing agreement in place). We record in particular paths visited or event names, timestamps and coarse technical attributes (e.g. browser or device type, approximate country) and, where applicable, coarse event properties (e.g. marketing-button id). Where enabled, we also record aggregated page-performance metrics (Core Web Vitals, e.g. load and interaction timings such as LCP, INP, CLS). We do not transmit email addresses, user or household identifiers, names, IBANs, bank names as free text, filenames, raw import data or advertising-tracking parameters. We do not use cookies for this measurement; search parameters and URL fragments are not collected. “Do Not Track” and “Global Privacy Control” signals and the local opt-out setting umami.disabled are honoured. Legal basis: Art. 6(1)(f) GDPR (legitimate interest in audience measurement and product improvement). Objection: Art. 21 GDPR (contact in section 13) or opt-out via umami.disabled. Retention in Umami: indefinitely, until the instance is deleted.`,
  appHeading: "Usage statistics in the app",
  appBody: `To see where new households get stuck, we analyse data we already store to provide your account: when you signed up, whether and when you made a first import or created a first account, whether you logged in again in the first days, and whether the trial turned into a paid plan. We use only our own database, no third-party tracking services. We look only at aggregated weekly figures, not individual households, and do not share them.

*Legal basis:* Art. 6(1)(f) GDPR; our legitimate interest is improving our product. *Retention:* as for the underlying account data; the weekly figures contain no personal data. *Objection:* at any time by email to legal@westara.io (Art. 21 GDPR); we then exclude your household from the analysis.`,
  optOutLabel: "Turn off audience measurement in this browser",
  optInLabel: "Turn audience measurement back on in this browser",
  offConfirm: "Audience measurement is now off in this browser.",
  onConfirm: "Audience measurement is back on in this browser.",
};

const RU: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Измерение аудитории (Umami, self-hosted)",
  websiteBody: `*Измерение аудитории (Umami, self-hosted).* Для подсчёта просмотров страниц и отдельных событий использования (клики по заданным маркетинговым кнопкам) мы применяем ПО с открытым исходным кодом Umami на управляемом нами экземпляре Start9 (ЕС/DE), доступном по адресу stats.westara.io. Публичный доступ обеспечивается через туннельный сервер *${UMAMI_PROCESSOR_NAME}* (Германия; обработчик; договор поручения заключён). Фиксируются в частности посещённые пути или имя события, метка времени и грубые технические признаки (например, тип браузера или устройства, приблизительная страна), а также при необходимости грубые свойства события (например, идентификатор маркетинговой кнопки). При включении мы также фиксируем агрегированные показатели производительности страниц (Core Web Vitals, например времена загрузки и взаимодействия, такие как LCP, INP, CLS). Мы не передаём адреса электронной почты, идентификаторы пользователя или домохозяйства, имена, IBAN, названия банков свободным текстом, имена файлов, необработанные данные импорта или параметры рекламного отслеживания. Для этого измерения мы не используем файлы cookie; параметры поиска и фрагменты URL не собираются. Соблюдаются сигналы «Do Not Track» и «Global Privacy Control», а также локальная настройка отказа umami.disabled. Правовое основание: ст. 6(1)(f) GDPR (законный интерес в измерении аудитории и улучшении продукта). Возражение: ст. 21 GDPR (контакт в разделе 13) либо отказ через umami.disabled. Срок хранения в Umami: бессрочно, до удаления экземпляра.`,
  appHeading: "Статистика использования в приложении",
  appBody: `Чтобы понять, на каком этапе новые домохозяйства сталкиваются с трудностями, мы анализируем данные, которые и так храним для работы вашего аккаунта: дату регистрации, был ли и когда выполнен первый импорт или создан первый счёт, заходили ли вы снова в первые дни и перешёл ли пробный период в платный тариф. Для этого мы используем только собственную базу данных, без сторонних сервисов отслеживания. Мы рассматриваем только обобщённые недельные показатели, а не отдельные домохозяйства, и никому их не передаём.

*Правовое основание:* ст. 6(1)(f) GDPR; наш законный интерес — улучшение продукта. *Срок хранения:* как у исходных данных аккаунта; недельные показатели не содержат персональных данных. *Возражение:* в любой момент по электронной почте legal@westara.io (ст. 21 GDPR); тогда мы исключим ваше домохозяйство из анализа.`,
  optOutLabel: "Отключить измерение посещаемости в этом браузере",
  optInLabel: "Снова включить измерение посещаемости в этом браузере",
  offConfirm: "Измерение посещаемости в этом браузере теперь отключено.",
  onConfirm: "Измерение посещаемости в этом браузере снова включено.",
};

const ES: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Medición de audiencia (Umami, autoalojado)",
  websiteBody: `*Medición de audiencia (Umami, autoalojado).* Para contar visitas a páginas y determinados eventos de uso (clics en botones de marketing designados), utilizamos el software de código abierto Umami en una instancia Start9 que operamos (UE/DE), accesible en stats.westara.io. El acceso público se realiza a través de un servidor túnel de *${UMAMI_PROCESSOR_NAME}* (Alemania; encargado del tratamiento; contrato de encargo celebrado). Se registran en particular las rutas visitadas o el nombre del evento, la marca temporal y rasgos técnicos generales (p. ej. tipo de navegador o dispositivo, país aproximado) y, en su caso, propiedades generales del evento (p. ej. identificador del botón de marketing). Cuando está activado, también registramos métricas agregadas de rendimiento de página (Core Web Vitals, p. ej. tiempos de carga e interacción como LCP, INP, CLS). No transmitimos direcciones de correo electrónico, identificadores de usuario o de hogar, nombres, IBAN, nombres de banco en texto libre, nombres de archivo, datos brutos de importación ni parámetros de seguimiento publicitario. Para esta medición no utilizamos cookies; no se recogen parámetros de búsqueda ni fragmentos de URL. Se respetan las señales «Do Not Track» y «Global Privacy Control» así como el ajuste local de exclusión umami.disabled. Base jurídica: art. 6, apartado 1, letra f, RGPD (interés legítimo en la medición de audiencia y la mejora del producto). Oposición: art. 21 RGPD (contacto en el apartado 13) u opt-out mediante umami.disabled. Plazo de conservación en Umami: indefinida, hasta la eliminación de la instancia.`,
  appHeading: "Estadísticas de uso en la aplicación",
  appBody: `Para ver dónde se atascan los nuevos hogares, analizamos datos que ya almacenamos para facilitarle su cuenta: cuándo se registró, si hizo una primera importación o creó una primera cuenta y cuándo, si volvió a iniciar sesión en los primeros días y si la prueba pasó a un plan de pago. Usamos solo nuestra propia base de datos, sin servicios de seguimiento de terceros. Miramos solo cifras semanales agregadas, no hogares individuales, y no las compartimos.

*Base jurídica:* art. 6(1)(f) del RGPD; nuestro interés legítimo es mejorar nuestro producto. *Conservación:* como la de los datos de la cuenta subyacentes; las cifras semanales no contienen datos personales. *Oposición:* en cualquier momento por correo a legal@westara.io (art. 21 del RGPD); entonces excluimos su hogar del análisis.`,
  optOutLabel: "Desactivar la medición de audiencia en este navegador",
  optInLabel: "Volver a activar la medición de audiencia en este navegador",
  offConfirm:
    "La medición de audiencia está ahora desactivada en este navegador.",
  onConfirm:
    "La medición de audiencia está de nuevo activada en este navegador.",
};

const FR: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Mesure d’audience (Umami, auto-hébergé)",
  websiteBody: `*Mesure d’audience (Umami, auto-hébergé).* Pour compter les pages vues et certains événements d’usage (clics sur des boutons marketing désignés), nous utilisons le logiciel open source Umami sur une instance Start9 que nous exploitons (UE/DE), accessible sous stats.westara.io. L’accès public passe par un serveur tunnel de *${UMAMI_PROCESSOR_NAME}* (Allemagne ; sous-traitant ; contrat de sous-traitance conclu). Sont notamment enregistrés les chemins consultés ou le nom de l’événement, l’horodatage et des caractéristiques techniques sommaires (p. ex. type de navigateur ou d’appareil, pays approximatif) ainsi que, le cas échéant, des propriétés d’événement sommaires (p. ex. identifiant du bouton marketing). Lorsqu’elle est activée, nous enregistrons également des indicateurs agrégés de performance des pages (Core Web Vitals, p. ex. délais de chargement et d’interaction tels que LCP, INP, CLS). Nous ne transmettons ni adresses e-mail, ni identifiants d’utilisateur ou de foyer, ni noms, IBAN, noms de banque en texte libre, noms de fichiers, données brutes d’import ni paramètres de suivi publicitaire. Pour cette mesure, nous n’utilisons pas de cookies ; les paramètres de recherche et les fragments d’URL ne sont pas collectés. Les signaux « Do Not Track » et « Global Privacy Control » ainsi que le paramètre local d’opt-out umami.disabled sont respectés. Base juridique : art. 6, § 1, lit. f RGPD (intérêt légitime à la mesure d’audience et à l’amélioration du produit). Opposition : art. 21 RGPD (contact section 13) ou opt-out via umami.disabled. Durée de conservation dans Umami : illimitée, jusqu’à la suppression de l’instance.`,
  appHeading: "Statistiques d’usage dans l’application",
  appBody: `Pour voir où les nouveaux foyers se bloquent, nous analysons des données que nous stockons déjà pour fournir votre compte : date d’inscription, premier import ou premier compte et sa date, nouvelle connexion dans les premiers jours, et passage de l’essai à un forfait payant. Nous utilisons uniquement notre propre base de données, sans service de suivi tiers. Nous ne regardons que des chiffres hebdomadaires agrégés, pas des foyers individuels, et nous ne les partageons pas.

*Base juridique :* art. 6(1)(f) du RGPD ; notre intérêt légitime est d’améliorer notre produit. *Durée de conservation :* celle des données de compte sous-jacentes ; les chiffres hebdomadaires ne contiennent pas de données personnelles. *Opposition :* à tout moment par e-mail à legal@westara.io (art. 21 du RGPD) ; nous retirons alors votre foyer de l’analyse.`,
  optOutLabel: "Désactiver la mesure d’audience dans ce navigateur",
  optInLabel: "Réactiver la mesure d’audience dans ce navigateur",
  offConfirm:
    "La mesure d’audience est maintenant désactivée dans ce navigateur.",
  onConfirm: "La mesure d’audience est de nouveau activée dans ce navigateur.",
};

const IT: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Misurazione dell’audience (Umami, self-hosted)",
  websiteBody: `*Misurazione dell’audience (Umami, self-hosted).* Per conteggiare le visualizzazioni di pagina e determinati eventi di utilizzo (clic su pulsanti di marketing designati), utilizziamo il software open source Umami su un’istanza Start9 da noi gestita (UE/DE), raggiungibile su stats.westara.io. L’accesso pubblico avviene tramite un server tunnel di *${UMAMI_PROCESSOR_NAME}* (Germania; responsabile del trattamento; contratto di incarico concluso). Sono registrati in particolare i percorsi visitati o il nome dell’evento, la marca temporale e caratteristiche tecniche generiche (ad es. tipo di browser o dispositivo, Paese approssimativo) nonché, eventualmente, proprietà generiche dell’evento (ad es. identificativo del pulsante di marketing). Se attivato, registriamo inoltre metriche aggregate di prestazione delle pagine (Core Web Vitals, ad es. tempi di caricamento e di interazione come LCP, INP, CLS). Non trasmettiamo indirizzi e-mail, identificativi di utente o di nucleo familiare, nomi, IBAN, nomi di banca in testo libero, nomi di file, dati grezzi di importazione né parametri di tracciamento pubblicitario. Per questa misurazione non utilizziamo cookie; i parametri di ricerca e i frammenti URL non vengono raccolti. Sono rispettati i segnali «Do Not Track» e «Global Privacy Control» nonché l’impostazione locale di opt-out umami.disabled. Base giuridica: art. 6, par. 1, lett. f GDPR (interesse legittimo alla misurazione dell’audience e al miglioramento del prodotto). Opposizione: art. 21 GDPR (contatto nella sezione 13) oppure opt-out tramite umami.disabled. Periodo di conservazione in Umami: illimitata, fino alla cancellazione dell’istanza.`,
  appHeading: "Statistiche d’uso nell’app",
  appBody: `Per vedere dove i nuovi nuclei familiari si fermano, analizziamo dati che già conserviamo per fornire il Suo account: quando si è registrato, se e quando ha fatto una prima importazione o creato un primo conto, se ha effettuato di nuovo l’accesso nei primi giorni e se la prova è diventata un piano a pagamento. Usiamo solo il nostro database, senza servizi di tracciamento di terzi. Guardiamo solo cifre settimanali aggregate, non singoli nuclei, e non le condividiamo.

*Base giuridica:* art. 6(1)(f) GDPR; il nostro interesse legittimo è migliorare il prodotto. *Conservazione:* come per i dati dell’account sottostanti; le cifre settimanali non contengono dati personali. *Opposizione:* in qualsiasi momento via e-mail a legal@westara.io (art. 21 GDPR); escludiamo allora il Suo nucleo dall’analisi.`,
  optOutLabel: "Disattivare la misurazione del pubblico in questo browser",
  optInLabel: "Riattivare la misurazione del pubblico in questo browser",
  offConfirm:
    "La misurazione del pubblico è ora disattivata in questo browser.",
  onConfirm: "La misurazione del pubblico è di nuovo attiva in questo browser.",
};

const PT: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Medição de audiência (Umami, self-hosted)",
  websiteBody: `*Medição de audiência (Umami, self-hosted).* Para contar visualizações de página e determinados eventos de utilização (cliques em botões de marketing designados), utilizamos o software open source Umami numa instância Start9 que operamos (UE/DE), acessível em stats.westara.io. O acesso público faz-se através de um servidor de túnel da *${UMAMI_PROCESSOR_NAME}* (Alemanha; subcontratante; contrato de subcontratação celebrado). Registam-se em especial os caminhos visitados ou o nome do evento, o carimbo temporal e características técnicas gerais (p. ex. tipo de navegador ou dispositivo, país aproximado) e, se for caso disso, propriedades gerais do evento (p. ex. identificador do botão de marketing). Quando ativado, registamos também métricas agregadas de desempenho de página (Core Web Vitals, p. ex. tempos de carregamento e de interação como LCP, INP, CLS). Não transmitimos endereços de e-mail, identificadores de utilizador ou de agregado familiar, nomes, IBAN, nomes de banco em texto livre, nomes de ficheiros, dados brutos de importação nem parâmetros de rastreio publicitário. Para esta medição não utilizamos cookies; não são recolhidos parâmetros de pesquisa nem fragmentos de URL. São respeitados os sinais «Do Not Track» e «Global Privacy Control» bem como a definição local de opt-out umami.disabled. Base jurídica: art. 6.º, n.º 1, alínea f), RGPD (interesse legítimo na medição de audiência e na melhoria do produto). Oposição: art. 21.º RGPD (contacto na secção 13) ou opt-out via umami.disabled. Prazo de conservação no Umami: ilimitado, até à eliminação da instância.`,
  appHeading: "Estatísticas de utilização na aplicação",
  appBody: `Para ver onde os novos agregados ficam presos, analisamos dados que já guardamos para lhe prestar a conta: quando se registou, se fez uma primeira importação ou criou uma primeira conta e quando, se voltou a iniciar sessão nos primeiros dias e se o período experimental passou a um plano pago. Usamos apenas a nossa própria base de dados, sem serviços de rastreio de terceiros. Olhamos só para números semanais agregados, não para agregados individuais, e não os partilhamos.

*Fundamento jurídico:* art. 6.º, n.º 1, al. f), do RGPD; o nosso interesse legítimo é melhorar o produto. *Conservação:* a dos dados de conta subjacentes; os números semanais não contêm dados pessoais. *Oposição:* a qualquer momento por e-mail para legal@westara.io (art. 21.º do RGPD); excluímos então o seu agregado da análise.`,
  optOutLabel: "Desligar a medição de audiência neste navegador",
  optInLabel: "Voltar a ligar a medição de audiência neste navegador",
  offConfirm: "A medição de audiência está agora desligada neste navegador.",
  onConfirm: "A medição de audiência está novamente ligada neste navegador.",
};

const NL: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Bereikmeting (Umami, zelf gehost)",
  websiteBody: `*Bereikmeting (Umami, zelf gehost).* Voor het tellen van paginaweergaven en geselecteerde gebruiksgebeurtenissen (klikken op aangewezen marketingknoppen) gebruiken wij de opensourcesoftware Umami op een door ons beheerde Start9-instantie (EU/DE), bereikbaar via stats.westara.io. De openbare toegang verloopt via een tunnelserver van *${UMAMI_PROCESSOR_NAME}* (Duitsland; verwerker; verwerkersovereenkomst gesloten). Vastgelegd worden met name bezochte paden of de gebeurtenisnaam, tijdstempel en grove technische kenmerken (bijv. browser- of apparaattype, bij benadering land) en zo nodig grove gebeurteniseigenschappen (bijv. id van de marketingknop). Voor zover ingeschakeld registreren wij tevens geaggregeerde paginaprestatie-indicatoren (Core Web Vitals, bijv. laad- en interactietijden zoals LCP, INP, CLS). Wij versturen geen e-mailadressen, gebruikers- of huishoudens-id’s, namen, IBAN’s, banknamen als vrije tekst, bestandsnamen, ruwe importdata of advertentie-trackingparameters. Voor deze meting gebruiken wij geen cookies; zoekparameters en URL-fragmenten worden niet verzameld. Signalen «Do Not Track» en «Global Privacy Control» alsmede de lokale opt-out-instelling umami.disabled worden gerespecteerd. Rechtsgrond: art. 6 lid 1 onder f AVG (gerechtvaardigd belang bij bereikmeting en productverbetering). Bezwaar: art. 21 AVG (contact in rubriek 13) of opt-out via umami.disabled. Bewaartermijn in Umami: onbeperkt, tot verwijdering van de instantie.`,
  appHeading: "Gebruiksstatistiek in de app",
  appBody: `Om te zien waar nieuwe huishoudens vastlopen, analyseren we gegevens die we al bewaren om uw account te leveren: wanneer u zich aanmeldde, of en wanneer u een eerste import deed of een eerste rekening aanmaakte, of u in de eerste dagen opnieuw inlogde en of de proef een betaald plan werd. We gebruiken alleen onze eigen database, geen volgdiensten van derden. We kijken alleen naar samengevoegde weekcijfers, niet naar afzonderlijke huishoudens, en we delen ze niet.

*Rechtsgrond:* art. 6 lid 1 onder f AVG; ons gerechtvaardigd belang is het verbeteren van ons product. *Bewaartermijn:* zoals de onderliggende accountgegevens; de weekcijfers bevatten geen persoonsgegevens. *Bezwaar:* op elk moment per e-mail aan legal@westara.io (art. 21 AVG); we halen uw huishouden dan uit de analyse.`,
  optOutLabel: "Publieksmeting in deze browser uitschakelen",
  optInLabel: "Publieksmeting in deze browser weer inschakelen",
  offConfirm: "De publieksmeting staat nu uit in deze browser.",
  onConfirm: "De publieksmeting staat weer aan in deze browser.",
};

const DA: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Publikumsmåling (Umami, self-hosted)",
  websiteBody: `*Publikumsmåling (Umami, self-hosted).* Til optælling af sidevisninger og udvalgte brugshændelser (klik på udpegede marketingknapper) anvender vi open source-softwaren Umami på en Start9-instans, som vi driver (EU/DE), tilgængelig via stats.westara.io. Offentlig adgang sker via en tunnelserver hos *${UMAMI_PROCESSOR_NAME}* (Tyskland; databehandler; databehandleraftale indgået). Vi registrerer navnlig besøgte stier eller hændelsesnavn, tidsstempel og grove tekniske kendetegn (fx browser- eller enhedstype, omtrentligt land) samt i givet fald grove hændelsesegenskaber (fx id for marketingknappen). Hvor det er aktiveret, registrerer vi desuden aggregerede sideydelsesmål (Core Web Vitals, fx indlæsnings- og interaktionstider som LCP, INP, CLS). Vi overfører ikke e-mailadresser, bruger- eller husstands-id’er, navne, IBAN, banknavne som fritekst, filnavne, rå importdata eller reklametrackingsparametre. Til denne måling anvender vi ikke cookies; søgeparametre og URL-fragmenter indsamles ikke. Signalerne «Do Not Track» og «Global Privacy Control» samt den lokale opt-out-indstilling umami.disabled overholdes. Retsgrundlag: art. 6, stk. 1, litra f, GDPR (legitim interesse i publikumsmåling og produktforbedring). Indsigelse: art. 21 GDPR (kontakt i afsnit 13) eller opt-out via umami.disabled. Opbevaringsperiode i Umami: ubegrænset, indtil instansen slettes.`,
  appHeading: "Brugsstatistik i appen",
  appBody: `For at se, hvor nye husstande går i stå, analyserer vi data, vi allerede gemmer for at levere Deres konto: hvornår De tilmeldte Dem, om og hvornår De foretog en første import eller oprettede en første konto, om De loggede ind igen i de første dage, og om prøveperioden blev til en betalt plan. Vi bruger kun vores egen database, ingen sporingstjenester fra tredjemand. Vi ser kun på aggregerede ugetal, ikke enkelte husstande, og vi deler dem ikke.

*Retsgrundlag:* art. 6, stk. 1, litra f, GDPR; vores legitime interesse er at forbedre vores produkt. *Opbevaring:* som de underliggende kontodata; ugetallene indeholder ingen personoplysninger. *Indsigelse:* til enhver tid pr. e-mail til legal@westara.io (art. 21 GDPR); så tager vi Deres husstand ud af analysen.`,
  optOutLabel: "Slå besøgsmåling fra i denne browser",
  optInLabel: "Slå besøgsmåling til igen i denne browser",
  offConfirm: "Besøgsmålingen er nu slået fra i denne browser.",
  onConfirm: "Besøgsmålingen er slået til igen i denne browser.",
};

const PL: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Pomiar zasięgu (Umami, self-hosted)",
  websiteBody: `*Pomiar zasięgu (Umami, self-hosted).* W celu zliczania wyświetleń stron oraz wybranych zdarzeń użycia (kliknięcia w wyznaczone przyciski marketingowe) stosujemy oprogramowanie open source Umami na zarządzanej przez nas instancji Start9 (UE/DE), dostępnej pod adresem stats.westara.io. Publiczny dostęp odbywa się przez serwer tunelowy *${UMAMI_PROCESSOR_NAME}* (Niemcy; podmiot przetwarzający; umowa powierzenia zawarta). Rejestrujemy w szczególności odwiedzane ścieżki lub nazwę zdarzenia, znacznik czasu oraz ogólne cechy techniczne (np. typ przeglądarki lub urządzenia, przybliżony kraj), a w razie potrzeby ogólne właściwości zdarzenia (np. identyfikator przycisku marketingowego). W razie włączenia rejestrujemy także zagregowane wskaźniki wydajności stron (Core Web Vitals, np. czasy ładowania i interakcji takie jak LCP, INP, CLS). Nie przekazujemy adresów e-mail, identyfikatorów użytkownika lub gospodarstwa, imion i nazwisk, numerów IBAN, nazw banków jako wolnego tekstu, nazw plików, surowych danych importu ani parametrów śledzenia reklamowego. Do tego pomiaru nie używamy plików cookie; parametry wyszukiwania i fragmenty URL nie są zbierane. Przestrzegane są sygnały „Do Not Track” i „Global Privacy Control” oraz lokalne ustawienie rezygnacji umami.disabled. Podstawa prawna: art. 6 ust. 1 lit. f RODO (prawnie uzasadniony interes w pomiarze zasięgu i ulepszaniu produktu). Sprzeciw: art. 21 RODO (kontakt w punkcie 13) lub rezygnacja przez umami.disabled. Okres przechowywania w Umami: bezterminowo, do usunięcia instancji.`,
  appHeading: "Statystyka użycia w aplikacji",
  appBody: `Aby zobaczyć, gdzie nowe gospodarstwa domowe utykają, analizujemy dane, które i tak przechowujemy, aby świadczyć usługę konta Państwa: kiedy nastąpiła rejestracja, czy i kiedy wykonano pierwszy import albo utworzono pierwsze konto, czy w pierwszych dniach było ponowne logowanie i czy okres próbny stał się planem płatnym. Używamy tylko własnej bazy danych, bez usług śledzenia osób trzecich. Patrzymy wyłącznie na zagregowane liczby tygodniowe, nie na pojedyncze gospodarstwa, i nikomu ich nie przekazujemy.

*Podstawa prawna:* art. 6 ust. 1 lit. f RODO; naszym prawnie uzasadnionym interesem jest ulepszanie produktu. *Okres przechowywania:* jak danych konta, na których liczby się opierają; liczby tygodniowe nie zawierają danych osobowych. *Sprzeciw:* w każdej chwili e-mailem na legal@westara.io (art. 21 RODO); wtedy wyłączamy gospodarstwo Państwa z analizy.`,
  optOutLabel: "Wyłączenie pomiaru odwiedzin w tej przeglądarce",
  optInLabel: "Ponowne włączenie pomiaru odwiedzin w tej przeglądarce",
  offConfirm: "Pomiar odwiedzin jest teraz wyłączony w tej przeglądarce.",
  onConfirm: "Pomiar odwiedzin jest znowu włączony w tej przeglądarce.",
};

const EL: AudienceMeasurementCopy = {
  review: "legal-signed",
  websiteHeading: "Μέτρηση κοινού (Umami, self-hosted)",
  websiteBody: `*Μέτρηση κοινού (Umami, self-hosted).* Για την καταμέτρηση προβολών σελίδας και επιλεγμένων συμβάντων χρήσης (κλικ σε καθορισμένα κουμπιά μάρκετινγκ) χρησιμοποιούμε το λογισμικό ανοικτού κώδικα Umami σε στιγμιότυπο Start9 που λειτουργούμε εμείς (ΕΕ/DE), προσβάσιμο στο stats.westara.io. Η δημόσια πρόσβαση γίνεται μέσω διακομιστή σήραγγας της *${UMAMI_PROCESSOR_NAME}* (Γερμανία· εκτελών την επεξεργασία· σύμβαση εκτέλεσης επεξεργασίας συναφθείσα). Καταγράφονται ιδίως οι διαδρομές που επισκέπτεστε ή το όνομα συμβάντος, η χρονική σήμανση και αδρά τεχνικά χαρακτηριστικά (π.χ. τύπος προγράμματος περιήγησης ή συσκευής, κατά προσέγγιση χώρα) καθώς και, κατά περίπτωση, αδρές ιδιότητες συμβάντος (π.χ. αναγνωριστικό κουμπιού μάρκετινγκ). Όπου είναι ενεργοποιημένο, καταγράφουμε επίσης συγκεντρωτικούς δείκτες απόδοσης σελίδας (Core Web Vitals, π.χ. χρόνους φόρτωσης και αλληλεπίδρασης όπως LCP, INP, CLS). Δεν διαβιβάζουμε διευθύνσεις ηλεκτρονικού ταχυδρομείου, αναγνωριστικά χρήστη ή νοικοκυριού, ονόματα, IBAN, ονόματα τραπεζών ως ελεύθερο κείμενο, ονόματα αρχείων, ακατέργαστα δεδομένα εισαγωγής ούτε παραμέτρους διαφημιστικής παρακολούθησης. Για τη μέτρηση αυτή δεν χρησιμοποιούμε cookies· δεν συλλέγονται παράμετροι αναζήτησης ούτε τμήματα URL. Τηρούνται τα σήματα «Do Not Track» και «Global Privacy Control» καθώς και η τοπική ρύθμιση opt-out umami.disabled. Νομική βάση: άρθ. 6 παρ. 1 στοιχ. στ’ ΓΚΠΔ (έννομο συμφέρον για μέτρηση κοινού και βελτίωση προϊόντος). Αντίρρηση: άρθ. 21 ΓΚΠΔ (επικοινωνία στην ενότητα 13) ή opt-out μέσω umami.disabled. Διάρκεια διατήρησης στο Umami: απεριόριστα, έως τη διαγραφή της εγκατάστασης.`,
  appHeading: "Στατιστικά χρήσης στην εφαρμογή",
  appBody: `Για να δούμε πού κολλάνε τα νέα νοικοκυριά, αναλύουμε δεδομένα που ήδη τηρούμε για να παρέχουμε τον λογαριασμό σας: πότε εγγραφήκατε, αν και πότε κάνατε μια πρώτη εισαγωγή ή δημιουργήσατε έναν πρώτο λογαριασμό, αν συνδεθήκατε ξανά τις πρώτες ημέρες και αν η δοκιμή έγινε πρόγραμμα επί πληρωμή. Χρησιμοποιούμε μόνο τη δική μας βάση δεδομένων, χωρίς υπηρεσίες παρακολούθησης τρίτων. Κοιτάμε μόνο συγκεντρωτικά εβδομαδιαία στοιχεία, όχι μεμονωμένα νοικοκυριά, και δεν τα κοινοποιούμε.

*Νομική βάση:* άρθρο 6 παρ. 1 στοιχ. στ΄ ΓΚΠΔ· το έννομο συμφέρον μας είναι η βελτίωση του προϊόντος. *Διάρκεια τήρησης:* όπως των υποκείμενων δεδομένων λογαριασμού· τα εβδομαδιαία στοιχεία δεν περιέχουν δεδομένα προσωπικού χαρακτήρα. *Εναντίωση:* ανά πάσα στιγμή με μήνυμα στο legal@westara.io (άρθρο 21 ΓΚΠΔ)· τότε εξαιρούμε το νοικοκυριό σας από την ανάλυση.`,
  optOutLabel:
    "Απενεργοποίηση της μέτρησης κοινού σε αυτό το πρόγραμμα περιήγησης",
  optInLabel:
    "Ενεργοποίηση ξανά της μέτρησης κοινού σε αυτό το πρόγραμμα περιήγησης",
  offConfirm:
    "Η μέτρηση κοινού είναι τώρα απενεργοποιημένη σε αυτό το πρόγραμμα περιήγησης.",
  onConfirm:
    "Η μέτρηση κοινού είναι ξανά ενεργοποιημένη σε αυτό το πρόγραμμα περιήγησης.",
};

/** §9 line: cookieless Umami is not consent-gated Vercel analytics. */
export const UMAMI_COOKIE_DISTINCTION: Record<MarketingLocale, string> = {
  de: "Die cookieless betriebene Umami-Reichweitenmessung (Ziffer 6) ist von der optionalen, nur nach Einwilligung geladenen Vercel-Web-Analyse und Speed Insights zu unterscheiden.",
  en: "The cookieless Umami audience measurement (section 6) is distinct from the optional Vercel web analytics and Speed Insights, which load only after consent.",
  ru: "Измерение аудитории Umami без cookie (раздел 6) следует отличать от необязательной веб-аналитики Vercel и Speed Insights, которые загружаются только после согласия.",
  es: "La medición de audiencia Umami sin cookies (apartado 6) se distingue del análisis web de Vercel y de Speed Insights, opcionales y cargados solo tras el consentimiento.",
  fr: "La mesure d’audience Umami sans cookies (section 6) se distingue de l’analyse web Vercel et de Speed Insights, optionnelles et chargées uniquement après consentement.",
  it: "La misurazione dell’audience Umami senza cookie (sezione 6) si distingue dall’analisi web Vercel e da Speed Insights, opzionali e caricate solo dopo il consenso.",
  pt: "A medição de audiência Umami sem cookies (secção 6) distingue-se da análise web Vercel e do Speed Insights, opcionais e carregados apenas após consentimento.",
  nl: "De cookieloze Umami-bereikmeting (rubriek 6) onderscheidt zich van de optionele Vercel-webanalyse en Speed Insights, die alleen na toestemming worden geladen.",
  da: "Den cookieløse Umami-publikumsmåling (afsnit 6) adskiller sig fra den valgfrie Vercel-webanalyse og Speed Insights, som kun indlæses efter samtykke.",
  pl: "Bezcookie’owy pomiar zasięgu Umami (punkt 6) należy odróżnić od opcjonalnej analityki WWW Vercel i Speed Insights, ładowanych dopiero po wyrażeniu zgody.",
  el: "Η μέτρηση κοινού Umami χωρίς cookies (ενότητα 6) διακρίνεται από την προαιρετική ανάλυση ιστού Vercel και το Speed Insights, που φορτώνονται μόνο μετά από συγκατάθεση.",
};

const BY_LOCALE: Record<MarketingLocale, AudienceMeasurementCopy> = {
  en: EN,
  de: DE,
  es: ES,
  fr: FR,
  it: IT,
  pt: PT,
  nl: NL,
  da: DA,
  pl: PL,
  el: EL,
  ru: RU,
};

/** Empty: every audience locale is legal-signed (L-36). */
export const AUDIENCE_MEASUREMENT_PENDING_LOCALES =
  [] as const satisfies readonly MarketingLocale[];

export function audienceMeasurementCopy(
  locale: MarketingLocale,
): AudienceMeasurementCopy {
  return BY_LOCALE[locale] ?? EN;
}

/** Approved disclosure plus the existing opt-out control label. */
export function websiteBodyWithOptOut(copy: AudienceMeasurementCopy): string {
  if (copy.websiteBody.includes(copy.optOutLabel)) return copy.websiteBody;
  return `${copy.websiteBody}\n\n${copy.optOutLabel}`;
}

export function audienceMeasurementSections(
  locale: MarketingLocale,
): AudienceMeasurementSection[] {
  const copy = audienceMeasurementCopy(locale);
  return [
    { heading: copy.websiteHeading, body: websiteBodyWithOptOut(copy) },
    { heading: copy.appHeading, body: copy.appBody },
  ];
}

type AudiencePrivacySection = AudienceMeasurementSection & {
  bullets?: string[];
};

/**
 * Folds the Umami disclosure into live §6 (so the §9 cross-reference is true),
 * adds the §9 distinction, and keeps the in-app statistics section.
 */
export function appendAudienceMeasurement<
  T extends { sections: AudiencePrivacySection[] },
>(doc: T, locale: MarketingLocale): T {
  const copy = audienceMeasurementCopy(locale);
  const disclosure = websiteBodyWithOptOut(copy);
  const distinction = UMAMI_COOKIE_DISTINCTION[locale];
  const sections = doc.sections.map((section) => {
    if (section.heading.startsWith("6.")) {
      if (section.body.includes(copy.websiteBody)) return section;
      return { ...section, body: `${section.body}\n\n${disclosure}` };
    }
    if (section.heading.startsWith("9.")) {
      const bullets = section.bullets ?? [];
      if (bullets.includes(distinction)) return section;
      return { ...section, bullets: [...bullets, distinction] };
    }
    return section;
  });
  const withApp = sections.some(
    (section) => section.heading === copy.appHeading,
  )
    ? sections
    : [...sections, { heading: copy.appHeading, body: copy.appBody }];
  return {
    ...doc,
    sections: withApp as T["sections"],
  };
}
