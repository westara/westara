/**
 * Privacy section 22, Part A only. Part B (credits) stays unpublished.
 * DE is the binding text from the referral legal review. Other locales
 * follow it. Legal pages use the formal address.
 */

import { referralLocale } from "./referral-public-shared";

export type ReferralPrivacyCopy = {
  heading: string;
  body: string;
  dataBullet: string;
  purposeBullet: string;
  retentionBullet: string;
};

function body(paragraphs: readonly string[]): string {
  return paragraphs.join("\n\n");
}

const DE: ReferralPrivacyCopy = {
  heading: "22. Empfehlungsprogramm („Westara empfehlen“)",
  body: body([
    "Sie können Westara mit einem persönlichen Empfehlungslink weiterempfehlen. Der Link enthält einen zufällig erzeugten Code; Ihr Name oder Ihre E-Mail-Adresse stehen darin nicht. Den Link teilen Sie selbst, zum Beispiel über das Teilen-Menü Ihres Geräts, über WhatsApp, über Ihr eigenes E-Mail-Programm oder indem Sie ihn kopieren. Westara versendet dabei keine Nachrichten. Wir erhalten keine Namen oder Kontaktdaten der Personen, denen Sie den Link schicken, und greifen nicht auf Ihr Adressbuch zu.",
    "Öffnet jemand den Link, geben wir den Code nur in der Adresse der Seite (URL) weiter und zeigen ihn bei der Registrierung sichtbar im Feld „Einladungscode“ an. Auf dem Endgerät speichern wir den Code nicht, weder in Cookies noch im Local Storage oder mit ähnlichen Technologien. Wer das Feld vor der Registrierung leert, wird keiner Empfehlung zugeordnet.",
    "Registriert sich jemand mit einem gültigen Code, speichern wir den Code, die Zuordnung zwischen dem empfehlenden und dem neuen Konto bzw. Haushalt und den Zeitpunkt der Registrierung. Damit ordnen wir Empfehlungen zu, zählen sie und verhindern Missbrauch. Die empfehlende Person sieht nur, wie viele Registrierungen über ihren Link erfasst wurden. Namen, E-Mail-Adressen oder sonstige Daten der eingeladenen Person sieht sie nicht. Der eingeladenen Person zeigen wir nicht an, wer sie eingeladen hat. Die Haushalte bleiben getrennt; durch eine Empfehlung werden keine Haushalts- oder Finanzdaten geteilt.",
    "Rechtsgrundlage ist unser berechtigtes Interesse, Empfehlungen zuzuordnen, ihre Wirkung zu messen und Missbrauch zu verhindern (Art. 6 Abs. 1 lit. f DSGVO). Inhalte aus Ihrem Haushalt verwenden wir dafür nicht. Sie können dieser Verarbeitung jederzeit widersprechen (Art. 21 DSGVO), als empfehlende oder als eingeladene Person, per E-Mail an legal@westara.io. Wir löschen die Zuordnung dann.",
    "Die Zuordnung speichern wir, solange beide Konten bestehen. Wird eines der beiden Konten gelöscht, löschen wir die Zuordnung innerhalb der in Abschnitt 11 genannten Fristen.",
  ]),
  dataBullet:
    "Empfehlungsdaten: Ihr Empfehlungscode, die Zuordnung zwischen empfehlendem und neuem Konto und der Zeitpunkt der Registrierung (siehe Abschnitt 22)",
  purposeBullet:
    "Zuordnung von Empfehlungen und Missbrauchsprüfung im Empfehlungsprogramm (Abschnitt 22); Rechtsgrundlage Art. 6 Abs. 1 lit. f DSGVO",
  retentionBullet:
    "Empfehlungsdaten: solange beide Konten bestehen (siehe Abschnitt 22)",
};

const EN: ReferralPrivacyCopy = {
  heading: '22. Referral programme ("Recommend Westara")',
  body: body([
    "You can recommend Westara with a personal referral link. The link contains a randomly generated code; it does not contain your name or email address. You share the link yourself, for example through your device's share menu, WhatsApp, your own email app, or by copying it. Westara does not send any messages for this. We do not receive the names or contact details of the people you send the link to, and we do not access your address book.",
    'When someone opens the link, the code is passed on only in the page address (URL) and shown visibly in the "Invitation code" field at signup. We do not store the code on the device: no cookies, no local storage and no similar technologies. If the field is cleared before signing up, no referral is recorded.',
    "When someone signs up with a valid code, we store the code, the link between the referring and the new account or household, and the time of signup. We use this to attribute and count referrals and to prevent abuse. The referrer only sees how many signups were recorded through their link. They do not see the invited person's name, email address or any other data. We do not show the invited person who invited them. The households stay separate; a referral does not share any household or financial data.",
    "The legal basis is our legitimate interest in attributing referrals, measuring their effect and preventing abuse (Art. 6(1)(f) GDPR). We do not use any content from your household for this. You can object at any time (Art. 21 GDPR), as referrer or as invited person, by emailing legal@westara.io. We will then delete the link.",
    "We keep the link for as long as both accounts exist. If either account is deleted, we delete the link within the time frames in section 11.",
  ]),
  dataBullet:
    "Referral data: your referral code, the link between the referring and the new account, and the time of signup (see section 22)",
  purposeBullet:
    "Attributing referrals and preventing abuse in the referral programme (section 22); legal basis Art. 6(1)(f) GDPR",
  retentionBullet: "Referral data: while both accounts exist (see section 22)",
};

const COPY: Record<string, ReferralPrivacyCopy> = {
  de: DE,
  en: EN,
  da: {
    heading: "22. Anbefalingsprogram („Anbefal Westara“)",
    body: body([
      "De kan anbefale Westara med et personligt link. Linket indeholder en tilfældigt dannet kode; Deres navn og e-mailadresse står ikke i det. De deler selv linket, for eksempel via delingsmenuen på Deres enhed, WhatsApp, Deres eget e-mailprogram eller ved at kopiere det. Westara sender ingen beskeder i den forbindelse. Vi modtager ikke navne eller kontaktoplysninger på de personer, De sender linket til, og vi tilgår ikke Deres adressebog.",
      "Når nogen åbner linket, videregiver vi kun koden i sidens adresse (URL) og viser den synligt i feltet „Invitationskode“ ved tilmelding. Vi gemmer ikke koden på enheden, hverken i cookies, i local storage eller med lignende teknologier. Den, der tømmer feltet før tilmelding, knyttes ikke til en anbefaling.",
      "Tilmelder nogen sig med en gyldig kode, gemmer vi koden, koblingen mellem den anbefalende og den nye konto eller husstand og tidspunktet for tilmeldingen. Det bruger vi til at henføre og tælle anbefalinger og til at forhindre misbrug. Den anbefalende person ser kun, hvor mange tilmeldinger der er registreret via linket. Vedkommende ser ikke navn, e-mailadresse eller andre oplysninger om den inviterede. Vi viser ikke den inviterede, hvem der inviterede. Husstandene forbliver adskilt; en anbefaling deler ingen husstands- eller finansdata.",
      "Retsgrundlaget er vores legitime interesse i at henføre anbefalinger, måle deres virkning og forhindre misbrug (art. 6, stk. 1, litra f, GDPR). Vi bruger ikke indhold fra Deres husstand til det. De kan til enhver tid gøre indsigelse (art. 21 GDPR), som anbefalende eller som inviteret, ved at skrive til legal@westara.io. Vi sletter så koblingen.",
      "Vi opbevarer koblingen, så længe begge konti består. Slettes en af kontiene, sletter vi koblingen inden for de frister, der er nævnt i afsnit 11.",
    ]),
    dataBullet:
      "Anbefalingsdata: Deres anbefalingskode, koblingen mellem den anbefalende og den nye konto og tidspunktet for tilmeldingen (se afsnit 22)",
    purposeBullet:
      "Henføring af anbefalinger og misbrugskontrol i anbefalingsprogrammet (afsnit 22); retsgrundlag art. 6, stk. 1, litra f, GDPR",
    retentionBullet:
      "Anbefalingsdata: så længe begge konti består (se afsnit 22)",
  },
  el: {
    heading: "22. Πρόγραμμα σύστασης («Συστήστε το Westara»)",
    body: body([
      "Μπορείτε να συστήσετε το Westara με έναν προσωπικό σύνδεσμο. Ο σύνδεσμος περιέχει έναν τυχαία δημιουργημένο κωδικό· δεν περιέχει το όνομά σας ούτε τη διεύθυνση email σας. Τον μοιράζεστε εσείς, για παράδειγμα από το μενού κοινής χρήσης της συσκευής σας, μέσω WhatsApp, από τη δική σας εφαρμογή email ή αντιγράφοντάς τον. Η Westara δεν στέλνει μηνύματα για αυτό. Δεν λαμβάνουμε ονόματα ή στοιχεία επικοινωνίας των προσώπων στα οποία στέλνετε τον σύνδεσμο και δεν έχουμε πρόσβαση στο βιβλίο διευθύνσεών σας.",
      "Όταν κάποιος ανοίγει τον σύνδεσμο, ο κωδικός μεταφέρεται μόνο στη διεύθυνση της σελίδας (URL) και εμφανίζεται ορατά στο πεδίο «Κωδικός πρόσκλησης» κατά την εγγραφή. Δεν αποθηκεύουμε τον κωδικό στη συσκευή, ούτε σε cookies ούτε σε local storage ούτε με παρόμοια τεχνολογία. Όποιος αδειάσει το πεδίο πριν από την εγγραφή δεν συνδέεται με σύσταση.",
      "Αν κάποιος εγγραφεί με έγκυρο κωδικό, αποθηκεύουμε τον κωδικό, τη σύνδεση ανάμεσα στον λογαριασμό ή το νοικοκυριό που συστήνει και τον νέο λογαριασμό ή νοικοκυριό, και τον χρόνο εγγραφής. Έτσι αποδίδουμε και μετράμε τις συστάσεις και αποτρέπουμε την κατάχρηση. Το πρόσωπο που συστήνει βλέπει μόνο πόσες εγγραφές καταγράφηκαν μέσω του συνδέσμου του. Δεν βλέπει όνομα, email ή άλλα στοιχεία του προσκεκλημένου. Δεν δείχνουμε στον προσκεκλημένο ποιος τον προσκάλεσε. Τα νοικοκυριά μένουν χωριστά· μια σύσταση δεν μοιράζεται δεδομένα νοικοκυριού ή οικονομικά δεδομένα.",
      "Νομική βάση είναι το έννομο συμφέρον μας να αποδίδουμε συστάσεις, να μετράμε το αποτέλεσμά τους και να αποτρέπουμε την κατάχρηση (άρθρο 6 παρ. 1 στοιχ. στ ΓΚΠΔ). Δεν χρησιμοποιούμε περιεχόμενο του νοικοκυριού σας για αυτό. Μπορείτε να αντιταχθείτε ανά πάσα στιγμή (άρθρο 21 ΓΚΠΔ), ως πρόσωπο που συστήνει ή ως προσκεκλημένος, με email στο legal@westara.io. Τότε διαγράφουμε τη σύνδεση.",
      "Φυλάσσουμε τη σύνδεση όσο υπάρχουν και οι δύο λογαριασμοί. Αν διαγραφεί ο ένας, διαγράφουμε τη σύνδεση εντός των προθεσμιών του τμήματος 11.",
    ]),
    dataBullet:
      "Δεδομένα σύστασης: ο κωδικός σας, η σύνδεση ανάμεσα στον λογαριασμό που συστήνει και τον νέο λογαριασμό και ο χρόνος εγγραφής (βλ. τμήμα 22)",
    purposeBullet:
      "Απόδοση συστάσεων και έλεγχος κατάχρησης στο πρόγραμμα σύστασης (τμήμα 22)· νομική βάση άρθρο 6 παρ. 1 στοιχ. στ ΓΚΠΔ",
    retentionBullet:
      "Δεδομένα σύστασης: όσο υπάρχουν και οι δύο λογαριασμοί (βλ. τμήμα 22)",
  },
  es: {
    heading: "22. Programa de recomendación («Recomendar Westara»)",
    body: body([
      "Puede recomendar Westara con un enlace personal. El enlace contiene un código generado al azar; no contiene su nombre ni su dirección de correo. Usted comparte el enlace, por ejemplo desde el menú de compartir de su dispositivo, por WhatsApp, desde su propio programa de correo o copiándolo. Westara no envía ningún mensaje por ello. No recibimos nombres ni datos de contacto de las personas a las que envía el enlace, y no accedemos a su agenda.",
      "Si alguien abre el enlace, el código solo se transmite en la dirección de la página (URL) y se muestra de forma visible en el campo «Código de invitación» al registrarse. No guardamos el código en el dispositivo, ni en cookies ni en el almacenamiento local ni con tecnologías similares. Quien vacíe el campo antes del registro no queda asignado a una recomendación.",
      "Si alguien se registra con un código válido, guardamos el código, la relación entre la cuenta o el hogar que recomienda y la cuenta o el hogar nuevo, y el momento del registro. Así atribuimos y contamos las recomendaciones y evitamos abusos. La persona que recomienda solo ve cuántos registros se anotaron a través de su enlace. No ve el nombre, el correo ni otros datos de la persona invitada. No mostramos a la persona invitada quién la invitó. Los hogares permanecen separados; una recomendación no comparte datos del hogar ni datos financieros.",
      "La base jurídica es nuestro interés legítimo en atribuir recomendaciones, medir su efecto y evitar abusos (art. 6, apdo. 1, letra f, del RGPD). No usamos para ello contenidos de su hogar. Puede oponerse en cualquier momento (art. 21 del RGPD), como persona que recomienda o como persona invitada, escribiendo a legal@westara.io. Entonces borramos la relación.",
      "Conservamos la relación mientras existan ambas cuentas. Si se elimina una de las dos, borramos la relación dentro de los plazos del apartado 11.",
    ]),
    dataBullet:
      "Datos de recomendación: su código, la relación entre la cuenta que recomienda y la cuenta nueva, y el momento del registro (véase el apartado 22)",
    purposeBullet:
      "Atribución de recomendaciones y control de abusos en el programa de recomendación (apartado 22); base jurídica art. 6, apdo. 1, letra f, del RGPD",
    retentionBullet:
      "Datos de recomendación: mientras existan ambas cuentas (véase el apartado 22)",
  },
  fr: {
    heading: "22. Programme de recommandation (« Recommander Westara »)",
    body: body([
      "Vous pouvez recommander Westara avec un lien personnel. Le lien contient un code généré au hasard ; il ne contient ni votre nom ni votre adresse e-mail. Vous partagez le lien vous-même, par exemple via le menu de partage de votre appareil, WhatsApp, votre propre application de messagerie, ou en le copiant. Westara n'envoie aucun message pour cela. Nous ne recevons ni le nom ni les coordonnées des personnes à qui vous envoyez le lien, et nous n'accédons pas à votre carnet d'adresses.",
      "Lorsque quelqu'un ouvre le lien, le code n'est transmis que dans l'adresse de la page (URL) et affiché visiblement dans le champ « Code d'invitation » lors de l'inscription. Nous ne stockons pas le code sur l'appareil : ni cookie, ni stockage local, ni technologie similaire. Si le champ est vidé avant l'inscription, aucune recommandation n'est enregistrée.",
      "Lorsqu'une personne s'inscrit avec un code valable, nous enregistrons le code, le lien entre le compte ou le foyer qui recommande et le nouveau compte ou foyer, et le moment de l'inscription. Nous nous en servons pour attribuer et compter les recommandations et pour empêcher les abus. La personne qui recommande voit seulement combien d'inscriptions ont été enregistrées via son lien. Elle ne voit ni le nom, ni l'adresse e-mail, ni aucune autre donnée de la personne invitée. Nous ne montrons pas à la personne invitée qui l'a invitée. Les foyers restent séparés ; une recommandation ne partage aucune donnée de foyer ou financière.",
      "La base juridique est notre intérêt légitime à attribuer les recommandations, à en mesurer l'effet et à empêcher les abus (art. 6, § 1, point f, du RGPD). Nous n'utilisons aucun contenu de votre foyer pour cela. Vous pouvez vous y opposer à tout moment (art. 21 du RGPD), en tant que personne qui recommande ou personne invitée, par e-mail à legal@westara.io. Nous supprimons alors le lien.",
      "Nous conservons le lien tant que les deux comptes existent. Si l'un des deux comptes est supprimé, nous supprimons le lien dans les délais indiqués à la section 11.",
    ]),
    dataBullet:
      "Données de recommandation : votre code, le lien entre le compte qui recommande et le nouveau compte, et le moment de l'inscription (voir section 22)",
    purposeBullet:
      "Attribution des recommandations et prévention des abus dans le programme de recommandation (section 22) ; base juridique art. 6, § 1, point f, du RGPD",
    retentionBullet:
      "Données de recommandation : tant que les deux comptes existent (voir section 22)",
  },
  it: {
    heading: "22. Programma di raccomandazione («Consigliare Westara»)",
    body: body([
      "Può consigliare Westara con un link personale. Il link contiene un codice generato a caso; non contiene il Suo nome né il Suo indirizzo e-mail. Condivide Lei il link, per esempio dal menu di condivisione del dispositivo, tramite WhatsApp, dal Suo programma di posta o copiandolo. Westara non invia messaggi per questo. Non riceviamo nomi o recapiti delle persone a cui invia il link e non accediamo alla Sua rubrica.",
      "Se qualcuno apre il link, il codice passa solo nell'indirizzo della pagina (URL) e compare in modo visibile nel campo «Codice di invito» al momento della registrazione. Non memorizziamo il codice sul dispositivo, né nei cookie né nell'archivio locale né con tecnologie simili. Chi svuota il campo prima della registrazione non viene associato a una raccomandazione.",
      "Se qualcuno si registra con un codice valido, memorizziamo il codice, il collegamento tra il conto o il nucleo che consiglia e il nuovo conto o nucleo, e il momento della registrazione. Così attribuiamo e contiamo le raccomandazioni e preveniamo abusi. Chi consiglia vede solo quante registrazioni sono state annotate tramite il suo link. Non vede nome, e-mail o altri dati della persona invitata. Non mostriamo alla persona invitata chi la ha invitata. I nuclei restano separati; una raccomandazione non condivide dati del nucleo né dati finanziari.",
      "La base giuridica è il nostro legittimo interesse ad attribuire le raccomandazioni, misurarne l'effetto e prevenire abusi (art. 6, par. 1, lett. f, GDPR). Non usiamo a questo scopo contenuti del Suo nucleo. Può opporsi in qualsiasi momento (art. 21 GDPR), come persona che consiglia o come persona invitata, scrivendo a legal@westara.io. Cancelliamo allora il collegamento.",
      "Conserviamo il collegamento finché esistono entrambi i conti. Se uno dei due viene cancellato, cancelliamo il collegamento entro i termini della sezione 11.",
    ]),
    dataBullet:
      "Dati di raccomandazione: il Suo codice, il collegamento tra il conto che consiglia e il nuovo conto e il momento della registrazione (vedere sezione 22)",
    purposeBullet:
      "Attribuzione delle raccomandazioni e controllo degli abusi nel programma di raccomandazione (sezione 22); base giuridica art. 6, par. 1, lett. f, GDPR",
    retentionBullet:
      "Dati di raccomandazione: finché esistono entrambi i conti (vedere sezione 22)",
  },
  nl: {
    heading: "22. Aanbevelingsprogramma („Westara aanbevelen“)",
    body: body([
      "U kunt Westara aanbevelen met een persoonlijke link. De link bevat een willekeurig gemaakte code; uw naam of e-mailadres staat er niet in. U deelt de link zelf, bijvoorbeeld via het deelmenu van uw apparaat, via WhatsApp, via uw eigen e-mailprogramma of door hem te kopiëren. Westara verstuurt daarbij geen berichten. Wij ontvangen geen namen of contactgegevens van de mensen aan wie u de link stuurt, en wij kijken niet in uw adresboek.",
      "Opent iemand de link, dan geven wij de code alleen door in het adres van de pagina (URL) en tonen hem zichtbaar in het veld „Uitnodigingscode“ bij de registratie. Op het apparaat slaan wij de code niet op, niet in cookies, niet in local storage en niet met vergelijkbare technieken. Wie het veld vóór de registratie leegmaakt, wordt aan geen aanbeveling gekoppeld.",
      "Registreert iemand zich met een geldige code, dan slaan wij de code op, de koppeling tussen het aanbevelende en het nieuwe account of huishouden, en het tijdstip van registratie. Daarmee kennen wij aanbevelingen toe, tellen wij ze en voorkomen wij misbruik. De aanbevelende persoon ziet alleen hoeveel registraties via de link zijn vastgelegd. Namen, e-mailadressen of andere gegevens van de uitgenodigde persoon ziet hij niet. Aan de uitgenodigde persoon tonen wij niet wie heeft uitgenodigd. De huishoudens blijven gescheiden; een aanbeveling deelt geen huishoud- of financiële gegevens.",
      "De grondslag is ons gerechtvaardigd belang om aanbevelingen toe te kennen, hun werking te meten en misbruik te voorkomen (art. 6 lid 1 onder f AVG). Inhoud uit uw huishouden gebruiken wij daarvoor niet. U kunt bezwaar maken (art. 21 AVG), als aanbevelende of als uitgenodigde persoon, per e-mail aan legal@westara.io. Wij wissen de koppeling dan.",
      "Wij bewaren de koppeling zolang beide accounts bestaan. Wordt een van beide accounts gewist, dan wissen wij de koppeling binnen de termijnen van onderdeel 11.",
    ]),
    dataBullet:
      "Aanbevelingsgegevens: uw code, de koppeling tussen het aanbevelende en het nieuwe account en het tijdstip van registratie (zie onderdeel 22)",
    purposeBullet:
      "Toekenning van aanbevelingen en misbruikcontrole in het aanbevelingsprogramma (onderdeel 22); grondslag art. 6 lid 1 onder f AVG",
    retentionBullet:
      "Aanbevelingsgegevens: zolang beide accounts bestaan (zie onderdeel 22)",
  },
  pl: {
    heading: "22. Program poleceń („Poleć Westara“)",
    body: body([
      "Mogą Państwo polecić Westara osobistym linkiem. Link zawiera losowo utworzony kod; nie ma w nim Państwa imienia ani adresu e-mail. Link przekazują Państwo sami, na przykład przez menu udostępniania urządzenia, WhatsApp, własny program pocztowy albo kopiując go. Westara nie wysyła przy tym żadnych wiadomości. Nie otrzymujemy imion ani danych kontaktowych osób, którym wysyłają Państwo link, i nie sięgamy do książki adresowej.",
      "Gdy ktoś otworzy link, przekazujemy kod tylko w adresie strony (URL) i pokazujemy go widocznie w polu „Kod zaproszenia“ przy rejestracji. Na urządzeniu kodu nie zapisujemy, ani w ciasteczkach, ani w local storage, ani podobną techniką. Kto wyczyści pole przed rejestracją, nie zostaje przypisany do polecenia.",
      "Gdy ktoś zarejestruje się z ważnym kodem, zapisujemy kod, powiązanie między kontem lub gospodarstwem polecającym a nowym kontem lub gospodarstwem oraz czas rejestracji. Dzięki temu przypisujemy i liczymy polecenia oraz zapobiegamy nadużyciom. Osoba polecająca widzi tylko, ile rejestracji odnotowano przez jej link. Nie widzi imienia, adresu e-mail ani innych danych osoby zaproszonej. Osobie zaproszonej nie pokazujemy, kto ją zaprosił. Gospodarstwa pozostają rozdzielone; polecenie nie udostępnia danych gospodarstwa ani danych finansowych.",
      "Podstawą jest nasz prawnie uzasadniony interes, aby przypisywać polecenia, mierzyć ich skutek i zapobiegać nadużyciom (art. 6 ust. 1 lit. f RODO). Nie używamy do tego treści z Państwa gospodarstwa. Mogą Państwo w każdej chwili wnieść sprzeciw (art. 21 RODO), jako osoba polecająca lub zaproszona, pisząc na legal@westara.io. Wówczas usuwamy powiązanie.",
      "Powiązanie przechowujemy, dopóki istnieją oba konta. Gdy jedno z kont zostanie usunięte, usuwamy powiązanie w terminach z sekcji 11.",
    ]),
    dataBullet:
      "Dane poleceń: Państwa kod, powiązanie między kontem polecającym a nowym kontem i czas rejestracji (zob. sekcja 22)",
    purposeBullet:
      "Przypisywanie poleceń i kontrola nadużyć w programie poleceń (sekcja 22); podstawa art. 6 ust. 1 lit. f RODO",
    retentionBullet: "Dane poleceń: dopóki istnieją oba konta (zob. sekcja 22)",
  },
  pt: {
    heading: "22. Programa de recomendação («Recomendar a Westara»)",
    body: body([
      "Pode recomendar a Westara com uma ligação pessoal. A ligação contém um código gerado ao acaso; não contém o seu nome nem o seu endereço de e-mail. Partilha a ligação, por exemplo pelo menu de partilha do dispositivo, pelo WhatsApp, pelo seu próprio programa de e-mail ou copiando-a. A Westara não envia mensagens por esse motivo. Não recebemos nomes nem contactos das pessoas a quem envia a ligação e não acedemos à sua lista de contactos.",
      "Se alguém abrir a ligação, o código segue apenas no endereço da página (URL) e aparece de forma visível no campo «Código de convite» no registo. Não guardamos o código no dispositivo, nem em cookies, nem no armazenamento local, nem com tecnologia semelhante. Quem esvaziar o campo antes do registo não fica associado a uma recomendação.",
      "Se alguém se registar com um código válido, guardamos o código, a ligação entre a conta ou o agregado que recomenda e a nova conta ou agregado, e o momento do registo. Assim atribuímos e contamos recomendações e evitamos abusos. Quem recomenda vê apenas quantos registos foram anotados através da ligação. Não vê o nome, o e-mail nem outros dados da pessoa convidada. Não mostramos à pessoa convidada quem a convidou. Os agregados ficam separados; uma recomendação não partilha dados do agregado nem dados financeiros.",
      "O fundamento é o nosso interesse legítimo em atribuir recomendações, medir o seu efeito e evitar abusos (art. 6.º, n.º 1, alínea f, do RGPD). Não usamos para isso conteúdos do seu agregado. Pode opor-se a qualquer momento (art. 21.º do RGPD), como pessoa que recomenda ou como pessoa convidada, escrevendo para legal@westara.io. Apagamos então a ligação entre as contas.",
      "Conservamos essa ligação enquanto as duas contas existirem. Se uma delas for apagada, apagamos a ligação nos prazos da secção 11.",
    ]),
    dataBullet:
      "Dados de recomendação: o seu código, a ligação entre a conta que recomenda e a conta nova e o momento do registo (ver secção 22)",
    purposeBullet:
      "Atribuição de recomendações e controlo de abusos no programa de recomendação (secção 22); fundamento art. 6.º, n.º 1, alínea f, do RGPD",
    retentionBullet:
      "Dados de recomendação: enquanto as duas contas existirem (ver secção 22)",
  },
  ru: {
    heading: "22. Программа рекомендаций («Рекомендовать Westara»)",
    body: body([
      "Вы можете рекомендовать Westara личной ссылкой. В ссылке случайный код; в ней нет вашего имени и адреса электронной почты. Вы передаёте ссылку сами, например через меню «Поделиться» на устройстве, WhatsApp, свою почтовую программу или копируя её. Westara при этом не отправляет сообщения. Мы не получаем имён и контактов людей, которым вы отправляете ссылку, и не открываем вашу адресную книгу.",
      "Когда кто-то открывает ссылку, код передаётся только в адресе страницы (URL) и показывается в поле «Код приглашения» при регистрации. На устройстве мы код не сохраняем: ни в cookie, ни в local storage, ни сходными средствами. Кто очистит поле до регистрации, не будет отнесён к рекомендации.",
      "Если кто-то регистрируется с действительным кодом, мы сохраняем код, связь между рекомендующим и новым аккаунтом или домохозяйством и время регистрации. Так мы относим и считаем рекомендации и предотвращаем злоупотребления. Рекомендующий видит только, сколько регистраций отмечено по его ссылке. Он не видит имени, адреса почты и иных данных приглашённого. Приглашённому мы не показываем, кто его пригласил. Домохозяйства остаются раздельными; рекомендация не передаёт данные домохозяйства или финансовые данные.",
      "Основание — наш законный интерес относить рекомендации, измерять их действие и предотвращать злоупотребления (ст. 6 (1) (f) GDPR). Содержимое вашего домохозяйства мы для этого не используем. Вы можете возразить в любое время (ст. 21 GDPR), как рекомендующий или как приглашённый, написав на legal@westara.io. Тогда мы удаляем связь.",
      "Связь мы храним, пока существуют оба аккаунта. Если один из них удалён, мы удаляем связь в сроки раздела 11.",
    ]),
    dataBullet:
      "Данные рекомендаций: ваш код, связь между рекомендующим и новым аккаунтом и время регистрации (см. раздел 22)",
    purposeBullet:
      "Отнесение рекомендаций и проверка злоупотреблений в программе рекомендаций (раздел 22); основание ст. 6 (1) (f) GDPR",
    retentionBullet:
      "Данные рекомендаций: пока существуют оба аккаунта (см. раздел 22)",
  },
};

export function referralPrivacyFor(
  locale: string | null | undefined,
): ReferralPrivacyCopy {
  return COPY[referralLocale(locale)] ?? EN;
}
