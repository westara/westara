/**
 * French long-form legal bodies (privacy + terms).
 */

import {
  FRENCH_NARROW_NO_BREAK_SPACE,
  type MarketingLegalDoc,
  type MarketingLegalOperator,
  WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME,
  WESTARA_AIS_AISP_LEGAL_NAMES_FR,
  WESTARA_AIS_AISP_SUPERVISOR,
  WESTARA_ETORO_SERVICE_NAME,
  WESTARA_IBKR_SERVICE_NAME,
  WESTARA_WEALTHAPI_SERVICE_NAME,
} from "./legal-content-shared";
import { joinPartnersWith } from "./legal-locale-fill";

function controllerBlockFr(
  op: MarketingLegalOperator,
  phonePublic: string | null,
): string {
  return [
    `${op.operatorName}, associés ${joinPartnersWith(op.partners, "et")}`,
    ...op.addressLines,
    `E-mail : ${op.email}`,
    phonePublic ? `Téléphone : ${phonePublic}` : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join("\n");
}

export function marketingPrivacyCopyFr(
  op: MarketingLegalOperator,
  phonePublic: string | null,
): MarketingLegalDoc {
  const controller = controllerBlockFr(op, phonePublic);
  return {
    title: "Politique de confidentialité",
    lead: "Westara est conçu pour que les données financières du foyer restent privées : les autres foyers ne voient pas vos données et nous ne les vendons jamais. Cette notice explique le traitement des données personnelles sur le site public (www) et le produit SaaS (app) au titre des articles 13 et 14 du RGPD.",
    lastUpdatedLabel: "Mis à jour",
    sections: [
      {
        heading: "1. Responsable du traitement",
        body: `Le responsable du traitement des données personnelles pour l’offre SaaS et le site marketing est :\n\n${controller}\n\nAssociés gérants : ${op.partners.join(", ")}.\nForme juridique : ${op.legalForm} (les associés sont tenus conjointement et solidairement au regard du droit allemand).`,
      },
      {
        heading: "2. Champ d’application",
        body: "Cette politique couvre le site marketing public (ex. westara.io / www.westara.io) et le produit SaaS (ex. app.westara.io) lorsque nous agissons en tant que responsable du traitement.\n\nLes déploiements auto-hébergés / Sovereign stockent les données sur le serveur de l’opérateur de l’instance. Cet opérateur y est en plus, ou en premier, responsable du traitement ; la présente politique ne s’applique à ces instances que lorsque nous traitons nous-mêmes des données (ex. télémétrie facultative que vous activez explicitement — désactivée par défaut).",
      },
      {
        heading: "3. Quelles données nous traitons",
        body: "Selon l’usage, les catégories suivantes peuvent s’appliquer :",
        bullets: [
          "Données de compte : e-mail, nom affiché, mots de passe hachés, métadonnées de session / d’authentification, champs facultatifs de profil et d’accueil",
          "Données de session et de sécurité : pour chaque connexion nous conservons un identifiant de session, l’heure de la connexion et de la dernière activité, une désignation d’appareil (p. ex. « Firefox · macOS ») ainsi que le lieu approximatif (ville et pays) que notre hébergeur déduit de votre adresse IP. Nous ne conservons pas votre adresse IP elle-même à cette fin. Sous « Compte et sécurité », vous voyez vos sessions actives et pouvez déconnecter un appareil ou tous les autres. Si vous vous connectez depuis un nouvel appareil ou un nouveau pays, nous vous envoyons un e-mail de sécurité.",
          "Contenu dans l’application (très sensible) : budget du foyer, dépenses et revenus réalisés, données de portefeuille / d’opérations, positions de liquidités, soldes Bitcoin (lecture seule / zpub uniquement — pas de clés privées) que vous saisissez ou importez",
          "Secrets d’intégration : clés API de services facultatifs (ex. données de marché, xAI, clés de lecture eToro) — stockées chiffrées",
          "Données de paiement et de facturation : via Stripe (nous ne stockons pas les numéros de carte complets) ; métadonnées de facture à des fins commerciales / fiscales",
          "Communications : messages de support / retour que vous nous envoyez ; avec un consentement explicite, l’enregistrement et l’envoi d’e-mails facultatifs (éducation, produit, actualités); les retours que vous envoyez dans l’app, avec la page d’où ils viennent et votre souhait d’une réponse",
          "Données techniques : adresse IP, horodatages, user-agent, journaux d’accès / d’erreur dans la mesure nécessaire à l’exploitation et à la sécurité",
          "Préférences du site : langue et apparence (cookies essentiels / stockage local)",
          "Mesure d’audience facultative : usage et performance uniquement avec consentement (voir Cookies)",
          "Origine de l’inscription : si vous créez un compte via un lien de notre site, nous enregistrons avec votre compte le lien et la campagne d’où provient votre inscription (offre choisie, emplacement du lien, paramètres de campagne). Finalité : mesurer l’efficacité de notre site et de nos campagnes. Base juridique : art. 6(1)(f) RGPD ; vous pouvez vous y opposer (art. 21 RGPD). Durée de conservation : 12 mois à compter de l’inscription.",
          "Contexte IA : pour Ask Westara et les analyses IA, le contexte préparé pour la demande ; pour les aperçus IA automatiques dans l’Aperçu, uniquement le type de remarque, une catégorie standard, le mois et les valeurs calculées (voir section 10) ; pour les autres fonctions d’IA automatiques, les données nécessaires à cette tâche (p. ex. libellés d’écriture, catégories) ; jamais un export complet de votre foyer ou de votre portefeuille. Westara n’intègre jamais de clés ni d’export du coffre dans le contenu d’une requête d’IA. Ce que vous saisissez ou collez vous-même est transmis tel quel au fournisseur d’IA. Les IBAN que nous reconnaissons sont retirés au préalable ; cela ne fonctionne pas dans tous les cas",
          `Import bancaire / Open Banking (AIS) : uniquement si vous connectez activement l’import ; l’AISP voit les écritures brutes pour la lecture ; Westara stocke ensuite la liste des comptes, IBAN et titulaire lorsque la banque les fournit, soldes et écritures via ${WESTARA_AIS_AISP_LEGAL_NAMES_FR}`,
          `API courtier (${WESTARA_ETORO_SERVICE_NAME}) : uniquement si vous collez des clés de lecture sur un dépôt — clés chiffrées, opérations et instantanés cash / crypto dans l’espace de travail ; les clés d’écriture sont refusées. Pas du PSD2 AIS`,
          `Rail courtier (${WESTARA_WEALTHAPI_SERVICE_NAME}) : proposé, activé par l’environnement, pas du PSD2 AIS — même exigence de clarté que ${WESTARA_ETORO_SERVICE_NAME} ; jeton de rafraîchissement chiffré ; écriture et ordres refusés`,
          `API courtier (${WESTARA_IBKR_SERVICE_NAME}) : uniquement si vous collez un jeton Flex Web Service et un identifiant de requête sur un dépôt — jeton chiffré, opérations et instantanés cash dans l’espace de travail ; pas du PSD2 AIS et pas MCP. Les ordres sont refusés`,
        ],
      },
      {
        heading: "4. Soin renforcé pour les données du foyer et financières",
        body: "Budgets du foyer, opérations, portefeuilles et contenus liés sont économiquement et personnellement très sensibles. Nous y appliquons un soin renforcé :",
        bullets: [
          "Vos données de compte et vos données financières sont chiffrées lors de leur transmission (TLS) et stockées de manière chiffrée chez nos prestataires d’hébergement et de base de données. Nous exploitons la mesure d’audience anonyme (Umami) sur notre propre serveur ; elle ne contient aucune donnée de compte ni donnée financière.",
          "Isolation des comptes (tenant isolation) et sécurité au niveau des lignes lorsque c’est mis en œuvre",
          "Aucune utilisation de ce contenu pour la publicité, le profilage pour des tiers, ou la vente",
          "Accès du personnel uniquement pour un support légitime et seulement dans la mesure nécessaire",
          "Bitcoin : uniquement non-custodial (lecture seule / zpub) ; nous ne demandons ni ne stockons de clés privées ni de phrases de récupération",
        ],
      },
      {
        heading: "5. Finalités et bases juridiques",
        body: "Nous ne traitons des données que lorsqu’une base juridique s’applique :",
        bullets: [
          "Art. 6(1)(b) RGPD — exécution du contrat et mesures précontractuelles (compte, fonctions de l’app, abonnement, support, export des données); demandes effectuées avec votre propre clé xAI (voir section 10); traitement et, si vous le souhaitez, réponse à votre retour (lit. b et f).",
          "Affichage et gestion de vos sessions actives ainsi qu’e-mails de sécurité lors de nouvelles connexions (art. 6(1)(b) RGPD ; à titre complémentaire (f), protection de votre compte contre un accès non autorisé)",
          "Art. 6(1)(c) RGPD — obligations légales (ex. conservation commerciale / fiscale des factures)",
          "Art. 6(1)(f) RGPD — intérêts légitimes à un fonctionnement sûr, à la prévention des abus, à l’analyse des erreurs et à l’amélioration du produit sous forme agrégée / anonymisée (mis en balance avec vos droits ; journalisation minimale) ; fonctions d’IA automatiques telles que la formulation des remarques « Nouveau pour vous » dans l’Aperçu (opposition au titre de l’art. 21 RGPD par chaque membre dans l’app sous Intégrations → IA) et le classement de nouvelles écritures bancaires ou le résumé quotidien de la liste de suivi (opposition au titre de l’art. 21 RGPD pour le foyer à legal@westara.io)",
          "Art. 6(1)(a) RGPD — consentement, notamment pour les cookies d’analyse facultatifs, les e-mails facultatifs (éducation, produit, actualités) après double opt-in, les fonctions IA facultatives et les intégrations volontaires lorsqu’elles ne sont pas déjà nécessaires au contrat ; retrait à tout moment pour l’avenir",
        ],
      },
      {
        heading: "6. Hébergement, destinataires et sous-traitants",
        body: "Logo.dev. Nous récupérons les logos des entreprises de vos positions auprès de Logo.dev (Logodev, Inc., États-Unis) via notre propre serveur et les mettons en cache. Aucune donnée personnelle vous concernant, y compris votre adresse IP, n'est transmise à Logo.dev.\n\nNous recourons à des prestataires soigneusement choisis. Lorsqu’ils traitent des données personnelles pour notre compte, nous nous appuyons sur des accords de traitement (art. 28 RGPD) ou sur les DPA standard des prestataires, et tenons un registre interne des sous-traitants. Destinataires typiques :",
        bullets: [
          "Vercel Inc. — hébergement et diffusion du site / de l’app (edge / CDN) ; Web Analytics et Speed Insights facultatifs uniquement avec consentement",
          "Neon, Inc. — base PostgreSQL du produit SaaS ; les données de production sont hébergées dans l’UE (en général AWS eu-central-1 / Frankfurt ou une autre région UE configurée)",
          "Stripe, Inc. / Stripe Payments Europe Limited — paiements par carte et abonnements (en partie responsable autonome pour les données de paiement)",
          "Resend (envoi d’e-mails) — Pour l’envoi d’e-mails, nous utilisons Resend, Plus Five Five, Inc., 2261 Market Street #5039, San Francisco, CA 94114, États-Unis. Nous envoyons par ce biais des e-mails transactionnels (p. ex. connexion, confirmations, avis concernant le compte ; art. 6(1)(b) RGPD) et – uniquement avec votre consentement – notre newsletter, c’est-à-dire les e-mails facultatifs de la section 21 (art. 6(1)(a) RGPD). Sont traités l’adresse e-mail, le cas échéant le nom et des données techniques d’envoi. Un contrat de sous-traitance a été conclu avec Resend (art. 28 RGPD) ; les transferts vers les États-Unis reposent sur la décision d’adéquation de la Commission européenne relative au EU-U.S. Data Privacy Framework (art. 45 RGPD), au titre duquel Resend est certifié, ainsi que, à titre complémentaire, sur les clauses contractuelles types de l’UE (art. 46(2)(c) RGPD ; décision d’exécution (UE) 2021/914). Le traitement a lieu principalement aux États-Unis ; à la fin du contrat, Resend supprime les données dans un délai de 90 jours.",
          "xAI — fonctions IA : lorsque vous utilisez Ask Westara ou les analyses, et automatiquement pour certaines fonctions (par exemple la formulation des remarques « Nouveau pour vous » dans l’Aperçu, le classement de nouvelles écritures bancaires ou le résumé quotidien de la liste de suivi) ; uniquement les données nécessaires à chaque tâche. Chaque membre peut s’opposer pour lui-même aux aperçus IA automatiques dans l’Aperçu, dans l’app sous Intégrations → IA ; aux autres fonctions automatiques à legal@westara.io, et nous les désactivons alors pour tout le foyer.",
          "xAI (votre propre clé) — uniquement si vous enregistrez vous-même une clé API xAI : nous transmettons à xAI, pour votre compte, les demandes qui ne contiennent que des données que vous gérez vous-même dans Westara. xAI n’agit alors pas en tant que notre sous-traitant ; votre propre contrat avec xAI et ses conditions s’appliquent, y compris en matière de conservation.",
          "Sentry (Functional Software, Inc.) — surveillance des erreurs de l’application ; événements nettoyés ; pas de session replay",
          "Google LLC — connexion Google facultative uniquement sur le Cloud (SaaS) ; le fournisseur voit que vous utilisez Westara",
          "Apple Inc. — Sign in with Apple facultatif uniquement sur le Cloud (SaaS) ; Hide My Email peut partager une adresse relais plutôt que votre boîte",
          `${WESTARA_AIS_AISP_LEGAL_NAMES_FR} (AISPs agréés, EEE, supervisés par la ${WESTARA_AIS_AISP_SUPERVISOR}) — lecture bancaire PSD2 facultative uniquement si vous la connectez et que l’offre l’active ; l’AISP voit les écritures brutes ; l’import fichier (CSV / CAMT) n’utilise pas d’AISP`,
          `${WESTARA_ETORO_SERVICE_NAME} — connexion dépôt facultative (clés de lecture seulement) si vous la configurez ; ${WESTARA_ETORO_SERVICE_NAME} reste responsable du compte courtier ; nous stockons les données de portefeuille renvoyées`,
          `${WESTARA_WEALTHAPI_SERVICE_NAME} — rail courtier proposé, activé par l’environnement (pas du PSD2 AIS) si vous le connectez ; jeton de rafraîchissement chiffré ; écriture et ordres refusés ; nous stockons les données de portefeuille renvoyées`,
          "PostHog (analyse produit) — Pour améliorer Westara, nous analysons l’utilisation de l’app, p. ex. les fonctions utilisées. Nous utilisons pour cela PostHog, PostHog, Inc., 2261 Market St., #4008, San Francisco, CA 94114, États-Unis, avec stockage des données dans l’UE (Francfort). Nous transmettons uniquement des événements d’utilisation pseudonymes avec un identifiant pseudonymisé (haché) – aucune adresse e-mail, aucun nom, aucune adresse IP et aucun contenu d’opération. La base juridique est notre intérêt légitime à disposer d’une app fonctionnelle et conviviale (art. 6(1)(f) RGPD). Un contrat de sous-traitance a été conclu avec PostHog (art. 28 RGPD) ; pour un éventuel accès depuis les États-Unis, les clauses contractuelles types de l’UE s’appliquent (art. 46 RGPD). Les données sont supprimées après 12 mois, ou plus tôt en cas de suppression de votre compte. Vous pouvez vous opposer à cette analyse à tout moment (art. 21 RGPD) par e-mail à legal@westara.io.",
        ],
      },
      {
        heading: "7. Transferts internationaux (notamment États-Unis / xAI)",
        body: "Certains prestataires sont établis ou recourent à des sous-traitants aux États-Unis ou dans d’autres pays tiers hors EEE. En l’absence de décision d’adéquation, nous nous appuyons sur des garanties appropriées au titre de l’art. 46 RGPD — en particulier les clauses contractuelles types de l’UE (SCC) — plus des mesures techniques et organisationnelles complémentaires (chiffrement, restriction d’accès, minimisation).\n\nNotre fournisseur d’IA (xAI) traite des données aux États-Unis. Le transfert a lieu lorsque vous utilisez Ask Westara ou les analyses, et automatiquement pour certaines fonctions, par exemple la formulation des remarques « Nouveau pour vous » dans l’Aperçu, le classement de nouvelles écritures bancaires ou le résumé quotidien de la liste de suivi. Pour chaque tâche, seules les données nécessaires sont envoyées — jamais un export complet de votre foyer, de votre budget ou de votre portefeuille. Les libellés d’écriture et les noms de bénéficiaires peuvent y figurer. Chaque membre peut s’opposer pour lui-même aux aperçus IA automatiques dans l’Aperçu, dans l’app sous Intégrations → IA ; vous pouvez vous opposer aux autres fonctions d’IA automatiques à tout moment en écrivant à legal@westara.io, et nous les désactivons alors pour votre foyer. Avec votre propre clé, nous transmettons les demandes pour votre compte dans le cadre de votre propre contrat avec xAI. Les détails des sous-traitants figurent dans les DPA des prestataires.\n\nLa surveillance des erreurs (Sentry) peut impliquer un prestataire aux États-Unis ; les événements sont nettoyés, le session replay n’est pas utilisé.\n\nLa connexion facultative Google ou Apple sur le Cloud (SaaS) est un transfert vers un fournisseur d’identité aux États-Unis, uniquement si vous choisissez ce bouton. L’auto-hébergement / Sovereign n’offre pas de connexion sociale.\n\nLes API courtiers facultatives (eToro, WealthAPI) appellent l’API publique du prestataire lorsque vous connectez. Le courtier ou le rail reste indépendamment responsable de ce compte et peut utiliser une infrastructure hors EEE, selon ses propres conditions.",
      },
      {
        heading: "8. Import bancaire, Open Banking (AIS) et API courtiers",
        body: `L’import bancaire principal est un fichier que vous téléversez (CSV / CAMT). L’import fichier n’utilise pas d’AISP — c’est le chemin privé, sans lecteur agréé. La lecture en direct facultative (PSD2 AIS) passe par ${WESTARA_AIS_AISP_LEGAL_NAMES_FR}, prestataires agréés d’information sur les comptes (AISPs) dans l’EEE sous supervision de la ${WESTARA_AIS_AISP_SUPERVISOR}, uniquement à votre initiative et avec l’autorisation de votre banque, et seulement lorsque l’offre l’active.\n\nWestara n’est pas un AISP. Nous ne détenons pas de certificats PSD2, n’effectuons pas l’authentification forte du client auprès de votre banque et ne stockons pas les mots de passe de banque en ligne, PIN ou TAN. L’AISP qui effectue la lecture (${WESTARA_AIS_AISP_LEGAL_NAMES_FR}) voit les écritures brutes nécessaires à cette lecture. Après votre autorisation à la banque, nous recevons et stockons dans l’espace de travail du compte : la liste des comptes et les métadonnées (y compris IBAN et titulaire lorsque la banque les fournit), les soldes et les écritures (contrepartie et libellé). Les listes du produit affichent les quatre derniers chiffres ; vous pouvez exporter ou supprimer vos données. Les comptes de paiement vont dans le réalisé. Lorsque la banque expose aussi un compte-titres sur la même connexion, positions et opérations vont dans le journal, pas dans le réalisé. Le premier import en direct couvre environ 90 jours ; les suivants n’ajoutent que les jours nouveaux.\n\nL’Open Banking en direct sur le Cloud ou sur une installation auto-hébergée / Sovereign n’est pas un chemin « Westara-aveugle » : l’AISP voit toujours les écritures brutes, et Westara stocke toujours la liste approuvée, les soldes et les écritures. L’auto-hébergement / Sovereign reste fondé sur les fichiers, sauf si vous branchez vous-même l’AIS en direct.\n\nDéconnecter la banque dans l’app arrête les nouveaux imports et révoque la connexion en direct. Les écritures du réalisé, les lignes du journal et les comptes Westara restent sauf si vous choisissez l’effacement facultatif des lignes Open Banking importées sur ces comptes, ou jusqu’à ce que vous les supprimiez dans l’app, ou jusqu’à la suppression du compte Westara. L’import fichier reste disponible.\n\nL’AISP qui effectue la lecture (${WESTARA_AIS_AISP_LEGAL_NAMES_FR}) est indépendamment responsable de l’interface bancaire et du consentement au titre de sa licence AISP. Le traitement des données livrées dans Westara suit les conditions contractuelles et de confidentialité convenues avec le prestataire (y compris l’art. 28 RGPD lorsque le prestataire agit en sous-traitant). Les membres du foyer que vous invitez peuvent voir les mêmes livres selon le partage du foyer.\n\nLa connexion courtier facultative (${WESTARA_ETORO_SERVICE_NAME}) n’est pas du PSD2 AIS. Vous collez des clés de lecture (Public / Private) ${WESTARA_ETORO_SERVICE_NAME} sur un dépôt. Les clés d’écriture sont refusées et jamais stockées. Nous chiffrons les clés de lecture et appelons l’API publique de ${WESTARA_ETORO_SERVICE_NAME} à votre initiative. Nous stockons les opérations, instantanés de caisse et portefeuilles crypto renvoyés pour le journal et les positions. ${WESTARA_ETORO_SERVICE_NAME} reste indépendamment responsable du compte courtier. Déconnecter supprime toujours les clés et arrête les imports. Les lignes ${WESTARA_ETORO_SERVICE_NAME} importées restent sauf si vous choisissez l’effacement facultatif sur ce dépôt. Les clés et l’historique brut ${WESTARA_ETORO_SERVICE_NAME} ne sont pas envoyés à xAI. L’import CSV reste disponible et utilise la même identité de ligne.\n\nLe rail courtier facultatif (${WESTARA_WEALTHAPI_SERVICE_NAME}) est proposé, activé par l’environnement, et n’est pas du PSD2 AIS — la même exigence de clarté que ${WESTARA_ETORO_SERVICE_NAME}. Les jetons de rafraîchissement sont stockés chiffrés. L’écriture et les ordres sont refusés. Déconnecter supprime toujours le rafraîchissement stocké et arrête les imports. Les lignes importées restent sauf si vous choisissez l’effacement facultatif sur ce dépôt. ${WESTARA_WEALTHAPI_SERVICE_NAME} reste indépendamment responsable de la connexion courtier.\n\n${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME} est un second AISP agréé de l’EEE derrière le même adaptateur ; il n’est proposé que lorsque les opérateurs l’activent.\n\nFlux typique : l’app tourne sur Vercel ; les livres sont stockés dans Neon dans l’UE (en général Francfort). Vous téléversez un fichier (sans AISP) ou connectez l’AIS (${WESTARA_AIS_AISP_LEGAL_NAMES_FR} voit les écritures brutes). Ask Westara et les fonctions d’IA automatiques envoient à xAI les données nécessaires à chaque tâche. Les fournisseurs de cours fournissent les marques.`,
      },
      {
        heading: "Flux de données typique",
        body: "Les livres Cloud sont en UE. C’est une résidence plus une enveloppe foyer pour les IBAN restants, les titulaires, les notes de compte et le bénéficiaire, lorsque l’enveloppe est active. Ce n’est pas une promesse que personne ne peut lire les livres, ni une immunité d’accès légal étranger. L’auto-hébergement / Sovereign est la seule promesse de non-accès : nous n’exploitons pas cette base.",
        bullets: [
          "App (Vercel) — site et application captain",
          "Livres (Neon, UE, en général Francfort) — espace de travail du compte ; IBAN restants / titulaire / notes / bénéficiaire scellés avec une clé par foyer lorsque l’enveloppe est active",
          "Import fichier (CSV / CAMT) — chemin privé ; pas d’AISP",
          `AIS en direct facultatif — ${WESTARA_AIS_AISP_LEGAL_NAMES_FR} voient les écritures brutes`,
          "Ask Westara et fonctions d’IA automatiques — les données nécessaires à chaque tâche, vers xAI ; les libellés d’écriture et les noms de bénéficiaires peuvent y figurer",
          "Fournisseurs de cours — marques seulement",
        ],
      },
      {
        heading: "9. Cookies et technologies similaires (TDDDG)",
        body: "Sur le site marketing, nous stockons :",
        bullets: [
          "Essentiels : préférence de langue (captain-locale-preference) et mode d’affichage (captain-theme-preference / stockage local) — nécessaires à l’expérience demandée ; § 25(2) TDDDG / art. 6(1)(f) ou (b) RGPD",
          "Facultatifs (consentement seulement) : Vercel Web Analytics et Speed Insights — mesure d’audience et de performance ; § 25(1) TDDDG / art. 6(1)(a) RGPD. Les cookies d’analyse facultatifs ne sont pas chargés sans consentement",
          "Nous stockons votre choix localement (captain.marketing.cookie-consent) comme essentiels ou tous ; vous pouvez le modifier à tout moment via Paramètres des cookies dans la bannière ou le pied de page",
        ],
      },
      {
        heading: "10. Fonctions IA",
        body: "L’aide par chat et les analyses IA dépendent de l’offre. Lorsque vous les utilisez, le contexte préparé pour la question est envoyé à notre partenaire d’IA (xAI). Nous n’envoyons jamais un export complet de votre foyer ou de votre portefeuille.\n\nAperçus IA automatiques dans l’Aperçu (« Nouveau pour vous »).\nWestara calcule à partir de vos données, dans la vue actuellement choisie (Moi, une personne ou Tous), jusqu’à trois courtes remarques, par exemple de combien une catégorie de dépenses a dépassé votre plan le mois dernier, ce que vos abonnements coûtent par an ou quelle part de vos placements représente votre plus grande position. Ce calcul est effectué par notre application elle-même, sans IA. Uniquement pour que les remarques déjà calculées soient formulées en une phrase, nous envoyons à xAI, au plus une fois par jour et par vue, les éléments suivants : le type de remarque, le nom d’une catégorie standard, le mois et les montants ou pourcentages calculés. Nous n’envoyons pour cela ni écritures, ni noms de bénéficiaires, de contrats, de titres ou de personnes, ni noms de catégories que vous avez créés vous-même, ni données de compte. Nous n’utilisons pas pour ces remarques les catégories susceptibles de révéler la santé, la religion, les opinions politiques, l’appartenance syndicale ou la vie sexuelle. Dans la vue « Tous », les remarques portent sur les données de tous les membres que couvre cette vue.\n\nLa base juridique est notre intérêt légitime à vous présenter clairement vos propres chiffres (art. 6(1)(f) RGPD). Vous pouvez vous y opposer à tout moment (art. 21 RGPD), chaque membre pour lui-même, directement dans l’app avec l’interrupteur « Aperçus IA automatiques » sous Intégrations → IA. Nous continuons alors d’afficher les remarques, mais uniquement sous forme de texte fixe, et n’envoyons rien à xAI pour elles. Votre opposition vaut aussi pour vos données dans la vue « Tous » des autres membres de votre foyer. Cet interrupteur ne concerne que les remarques de l’Aperçu, pas les autres fonctions automatiques décrites au paragraphe suivant. Nous conservons les phrases formulées en cache dans votre espace de travail et les remplaçons lors de la prochaine actualisation ; elles sont supprimées avec votre compte.\n\nAutres fonctions d’IA automatiques.\nLe classement de nouvelles écritures bancaires, les suggestions de règles budgétaires et d’association de comptes bancaires connectés, l’attribution des lignes de reçu restantes et le résumé quotidien de la liste de suivi envoient les données nécessaires à chaque tâche ; les libellés d’écriture et les noms de bénéficiaires peuvent y figurer. La base juridique est également l’art. 6(1)(f) RGPD. Ces fonctions constituent un réglage pour tout le foyer : si vous vous y opposez à legal@westara.io, nous les désactivons pour votre foyer.\n\nVotre propre clé xAI.\nSi vous enregistrez votre propre clé API xAI, nous ne l’utilisons que pour des demandes portant sur des données que vous gérez vous-même dans Westara (pas les données d’autres membres du foyer ni les comptes que vous avez marqués comme communs ou partenaire). Toutes les autres demandes ne passent jamais par votre propre clé. Les demandes passant par votre clé relèvent de votre propre contrat avec xAI (voir section 6) ; la base juridique est l’art. 6(1)(b) RGPD.\n\nNous signalons dans l’app les textes générés par l’IA. Voir l’Aide (Grok / confidentialité) pour plus de détails. Vous pouvez vider l’historique du chat dans l’app lorsque la fonction le permet. Les sorties IA sont une aide non contraignante seulement — pas un conseil financier, d’investissement, fiscal, juridique ou en assurance.",
      },
      {
        heading: "11. Durées de conservation",
        body: "Nous ne conservons les données personnelles que le temps nécessaire aux finalités :",
        bullets: [
          "Compte et contenu de l’app : tant que le compte existe et que les fonctions l’exigent",
          "Données de session et de sécurité : tant que la session est active, puis 30 jours après la déconnexion ou la dernière activité",
          "Preuve d’envoi des e-mails de sécurité : 90 jours au plus",
          "Après suppression du compte : suppression ou anonymisation dans des délais opérationnels (en général sous 30 jours), sauf obligation légale de conservation",
          "Factures et enregistrements de paiement : en général 6 à 10 ans au titre du droit commercial et fiscal",
          "Journaux de sécurité et d’accès : courte durée (souvent quelques jours à quelques semaines), sauf incident exigeant une conservation plus longue",
          "Écritures Open Banking (AIS) : restent dans le contenu de l’app après déconnexion de la banque, sauf si vous choisissez l’effacement facultatif des lignes Open Banking importées sur ces comptes, ou jusqu’à suppression des lignes dans l’app ou du compte",
          "Clés de lecture eToro : supprimées à la déconnexion. Les lignes eToro importées restent sauf si vous choisissez l’effacement facultatif sur ce dépôt",
          "Jeton de rafraîchissement WealthAPI : supprimé à la déconnexion. Les lignes WealthAPI importées restent sauf si vous choisissez l’effacement facultatif sur ce dépôt",
          "Jeton Flex IBKR : supprimé à la déconnexion. Les lignes IBKR importées restent sauf si vous choisissez l’effacement facultatif sur ce dépôt",
          "Consentement cookies : jusqu’au retrait ou jusqu’à l’effacement du stockage local",
          "Consentement aux e-mails facultatifs : la preuve (heure, version du texte, source, statut) tant que le compte existe, puis dans les délais opérationnels où nous devons démontrer la licéité",
          "Retour dans l’app : jusqu’au traitement, au plus 12 mois",
          "Pages d’aide publiques : seulement l’article et oui ou non, plus un hash de l’adresse IP à la place de l’adresse. Un nouveau vote sur le même article remplace l’ancien.",
          "Cache des remarques IA : jusqu’à la prochaine actualisation, au plus tard à la suppression du compte",
        ],
      },
      {
        heading: "12. Vos droits",
        body: "Au titre du RGPD, vous avez le droit :",
        bullets: [
          "d’accès (art. 15)",
          "de rectification (art. 16)",
          "à l’effacement (art. 17)",
          "à la limitation du traitement (art. 18)",
          "à la portabilité (art. 20) — format structuré, couramment utilisé, lisible par machine",
          "d’opposition au traitement fondé sur l’intérêt légitime (art. 21)",
          "de retirer votre consentement pour l’avenir (art. 7(3))",
        ],
      },
      {
        heading: "13. Exercice de vos droits",
        body: `Les commandes d’export et de suppression sont disponibles dans les réglages du compte lorsque c’est possible. Vous pouvez aussi nous écrire à ${op.email}. Nous répondons dans les délais légaux (en général sous un mois). Nous pouvons demander une preuve d’identité adaptée.`,
      },
      {
        heading: "14. Réclamation auprès d’une autorité de contrôle",
        body: "Vous pouvez introduire une réclamation auprès d’une autorité de contrôle, notamment dans l’État membre de votre résidence habituelle, de votre lieu de travail, ou du lieu de l’infraction alléguée. Pour le siège du responsable en Hesse (Allemagne), l’autorité compétente comprend :\n\nLe commissaire de Hesse à la protection des données et à la liberté d’information (HBDI)\nGustav-Stresemann-Ring 1\n65189 Wiesbaden\nAllemagne\nhttps://datenschutz.hessen.de",
      },
      {
        heading: "15. Pas de vente à des fins publicitaires",
        body: "Nous ne vendons pas vos données personnelles à des tiers pour la publicité. Le contenu du foyer et du portefeuille est traité pour vous fournir le service — pas pour construire des profils publicitaires, ni pour vendre à des courtiers de données.",
      },
      {
        heading:
          "16. Obligation de fournir des données et conséquences d’un refus",
        body: "Sans certaines données (ex. e-mail et authentification), nous ne pouvons pas fournir de compte ni de contrat. Les données facultatives (IA, import bancaire, cookies d’analyse) ne sont pas nécessaires à l’usage de base gratuit du site marketing. Ne pas les fournir ne limite que les fonctions facultatives concernées.",
      },
      {
        heading: "17. Décisions automatisées",
        body: "Nous ne prenons pas de décisions uniquement automatisées au titre de l’art. 22 RGPD produisant des effets juridiques ou des effets comparables. Les sorties IA sont une aide seulement et ne constituent pas un conseil financier ou juridique contraignant.",
      },
      {
        heading: "18. Violation de données personnelles",
        body: "En cas de violation de données personnelles (personal data breach), nous notifions l’autorité compétente au titre de l’art. 33 RGPD et — lorsque c’est requis — les personnes concernées au titre de l’art. 34 RGPD si la violation est susceptible d’engendrer un risque élevé pour vos droits et libertés.",
      },
      {
        heading:
          "19. Analyse d’impact relative à la protection des données (DPIA)",
        body: "Pour le traitement de données financières et de foyer particulièrement sensibles dans le contexte SaaS, nous tenons une analyse d’impact (DPIA, art. 35 RGPD) et la mettons à jour lorsque le traitement change de façon substantielle, dès lors que le risque pour les droits et libertés des personnes est susceptible d’être élevé. Les résultats alimentent les mesures techniques et organisationnelles. Un résumé peut être fourni sur demande à l’adresse des mentions légales, dans la mesure où des secrets d’affaires ne s’y opposent pas.",
      },
      {
        heading: "20. Auto-hébergement / Sovereign",
        body: "L’auto-hébergement / Sovereign est un déploiement alternatif de la même app, auto-hébergée depuis les sources (aujourd’hui une installation technique ; une image Docker prête à l’emploi et le paquet Start9 sont en préparation). Les livres que Westara n’héberge pas restent sur votre serveur — c’est la promesse de non-accès pour ces livres. Les connexions sortantes facultatives (cours, AIS, IA) sont votre choix ; l’AIS en direct sur un serveur à domicile partage toujours les écritures brutes avec l’AISP. L’opérateur de l’instance est en général le responsable principal des données de contenu qui y sont stockées. Notre responsabilité se limite au logiciel que nous fournissons et — le cas échéant — aux services facultatifs que nous exploitons et que vous branchez délibérément.",
      },
      {
        heading: "21. E-mails facultatifs (notes)",
        body: "Si vous y consentez expressément, nous vous envoyons de temps à autre des e-mails sur le patrimoine familial, le produit et l’éducation à l’adresse e-mail du compte. Ces e-mails sont la newsletter de la présente politique. Il n’y a pas de second consentement pour eux. Votre compte fonctionne aussi sans ce consentement ; la case n’est pas précochée. Nous n’envoyons ces e-mails qu’après que vous avez confirmé que l’adresse e-mail vous appartient : si votre adresse n’est pas encore confirmée, cela se fait par le lien de confirmation dans l’e-mail de confirmation du compte, qui contient alors une mention de votre inscription ; si votre adresse est déjà confirmée par ce lien, votre coche dans le compte connecté suffit (double opt-in). Si l’adresse a été marquée confirmée sans ce lien, nous envoyons un e-mail avec un lien de confirmation, et ces e-mails ne commencent qu’après ce clic. Pour prouver votre consentement, nous conservons votre identifiant d’utilisateur, l’heure, le lieu de l’inscription dans l’application, la version et le libellé du texte de consentement affiché ainsi que le mode de confirmation (art. 7, par. 1, RGPD), tant que vous recevez ces e-mails et ensuite jusqu’à l’expiration du délai de prescription des éventuelles réclamations (en règle générale trois ans, jusqu’à la fin de l’année). Les e-mails transactionnels (confirmation, connexion, factures, sécurité, invitations) et les notifications Radar en sont indépendants. Vous pouvez retirer votre consentement à tout moment dans le profil ou via le lien de désinscription d’un tel e-mail, avec effet pour l’avenir. Ces e-mails ne contiennent pas les montants du foyer ni du portefeuille.",
      },
    ],
    footnote: `L’identité formelle du prestataire figure dans les mentions légales. En cas de contradiction, les mentions légales, la présente politique et le droit applicable prévalent. Mis à jour${FRENCH_NARROW_NO_BREAK_SPACE}: ${op.policyVersion}.`,
  };
}

export function marketingTermsCopyFr(
  op: MarketingLegalOperator,
  phonePublic: string | null,
): MarketingLegalDoc {
  return {
    title: "Conditions d’utilisation",
    lead: "Ces conditions régissent l’usage du site Westara et du produit SaaS entre vous et le prestataire.",
    lastUpdatedLabel: "Mis à jour",
    sections: [
      {
        heading: "1. Prestataire et champ d’application",
        body: `Le prestataire est ${op.operatorName}, Inhaber ${joinPartnersWith(op.partners, "und")}, ${op.addressLines.join(", ")} (marque : ${op.serviceName} ; forme juridique : ${op.legalForm}). Ces conditions s’appliquent au site public et à l’offre SaaS cloud. Les installations auto-hébergées / Sovereign peuvent relever de conditions de licence distinctes ; l’opérateur de l’instance y est responsable de l’exploitation.`,
      },
      {
        heading: "2. Description du service",
        body: "Westara fournit des outils logiciels pour un aperçu privé du budget du foyer, des dépenses et des actifs d’investissement (ex. compte-titres, liquidités, Bitcoin lorsqu’il est activé). Les fonctions dépendent de l’offre choisie, telle que décrite sur la page des offres et dans le compte. Nous pouvons modifier des fonctions pour un motif valable (par exemple sécurité, évolution de la loi, développement technique) ; cela ne vous occasionne aucun coût supplémentaire et nous vous en informons de manière claire et compréhensible. Si une modification affecte votre accès ou l’utilisabilité de manière plus que mineure, nous vous en informons suffisamment à l’avance sur un support durable ; vous pouvez alors résilier le contrat sans frais dans les 30 jours suivant la réception de l’information ou la modification, selon la date la plus tardive.",
      },
      {
        heading:
          "3. Aucun conseil financier, d’investissement, fiscal ou juridique",
        body: "Westara est un logiciel pour organiser et afficher vos données. Nous ne fournissons ni conseil en investissement, ni gestion de portefeuille, ni conseil fiscal, ni conseil juridique. Indicateurs, graphiques, alertes et sorties IA sont une aide non contraignante et ne remplacent pas un avis professionnel. Les décisions restent les vôtres. De nouveau : les sorties IA et produit ne constituent pas une recommandation d’acheter, de vendre ou de conserver des instruments financiers ou des crypto-actifs.",
      },
      {
        heading: "4. Bitcoin et crypto — pas de garde (non-custody)",
        body: "Lorsque des fonctions Bitcoin ou crypto sont activées, elles servent uniquement à l’aperçu (ex. lecture seule via zpub ou soldes saisis à la main). Nous ne gardons ni clés privées, ni phrases de récupération, ni crypto-actifs, et ne pouvons ni autoriser, ni envoyer, ni annuler des transactions on-chain. Vous seul êtes responsable de la sécurité de vos portefeuilles et de vos clés.",
      },
      {
        heading: "5. Inscription et compte",
        body: "Un compte est requis pour l’application. Vous devez fournir des informations exactes, garder vos identifiants confidentiels, et nous signaler tout usage abusif. L’inscription peut être limitée ou sur invitation pendant l’accès anticipé. Vous êtes responsable de la licéité des données que vous importez ou saisissez (y compris données bancaires et de courtier).",
      },
      {
        heading: "6. Offres, prix et paiement",
        body: "Des offres gratuites et payantes sont disponibles. Les prix des nouveaux contrats figurent sur la page des offres et sont des prix finaux. En tant que petite entreprise au sens du § 19 UStG, nous ne facturons pas de TVA et ne la faisons donc pas apparaître.\n\nLe prix convenu lors de la conclusion du contrat s’applique à un abonnement en cours. Une hausse de prix pour votre abonnement en cours ne prend effet que si vous l’acceptez expressément (par exemple en cliquant sur « Accepter le nouveau prix »). Le silence ou la poursuite de l’usage ne valent pas acceptation. Si vous n’acceptez pas, votre abonnement se poursuit à l’ancien prix ; nous ne pouvons alors le résilier qu’ordinairement, avec un préavis d’un mois, pour la fin de la période de facturation en cours. Nous vous répercutons les baisses de prix.\n\nPrix fondateur. Pour les abonnements aux offres Solo ou Famille souscrits jusqu’au 31 décembre 2026 inclus, les prix affichés pour cette offre lors de la souscription (mensuel et annuel) s’appliquent comme prix fondateur tant que l’abonnement se poursuit sans interruption. Un passage entre facturation mensuelle et annuelle au sein de la même offre n’affecte pas le prix fondateur ; c’est alors le prix fondateur de la nouvelle période de facturation qui s’applique. Un passage à une autre offre, la fin de l’abonnement (y compris par résiliation ou passage à l’offre gratuite) ou une cession met fin au prix fondateur ; ce sont ensuite les prix applicables à ce moment-là qui valent. Un paiement échoué, réglé avant que l’abonnement ne prenne fin pour cette raison, ne constitue pas une interruption. Les changements de membres d’un abonnement Famille n’affectent pas le prix fondateur.\n\nLa facturation passe par Stripe (carte). Les passages à une offre supérieure, les retours en arrière et les résiliations se gèrent dans le compte lorsqu’ils sont activés.\n\nLes changements d’offre payante (ex. Solo et Famille) commencent dans le compte. En paiement par carte (Stripe), les fonctions de l’offre cible s’appliquent dès confirmation ; le temps non utilisé de l’offre précédente est proratisé : à la hausse, sur le reste de la période en cours ; à la baisse, comme crédit sur la prochaine facture. Un changement d’offre ne rembourse pas le moyen de paiement d’origine (carte). Passer à Solo suppose que le foyer respecte la limite d’un siège (une personne).\n\nLe droit légal de rétractation (article 9) n’est pas affecté et n’est pas un droit à un remboursement au prorata en cours de période pour un changement d’offre.",
      },
      {
        heading: "7. Essais",
        body: "Lorsqu’un essai gratuit (ex. 34 jours) est proposé, les conditions de la page des offres s’appliquent. Après l’essai, les fonctions payantes peuvent cesser si aucun abonnement payant ne commence. « Sans carte » ne s’applique que lorsqu’il est expressément annoncé et mis en œuvre.",
      },
      {
        heading: "8. Durée, renouvellement automatique et résiliation",
        body: "L’usage gratuit peut cesser à tout moment par suppression du compte. Les abonnements carte mensuels payants (Stripe) courent pour la période choisie et se renouvellent automatiquement pour la même période, comme convenu au paiement et dans la mesure permise par la loi, jusqu’à résiliation. Après la durée convenue, les abonnements annuels se poursuivent pour une durée indéterminée et peuvent alors être résiliés à tout moment avec un préavis d’un mois ; nous remboursons au prorata les sommes payées d’avance pour le temps postérieur à la fin du contrat.\n\nRésiliation : en paiement par carte, vous pouvez en général résilier à tout moment pour la fin de la période en cours, via le bouton « Résilier les contrats ici » sur notre site ou dans le compte. Après une résiliation effective, l’accès payant cesse à l’expiration de la période payée ; jusque-là les fonctions souscrites restent disponibles sauf accord contraire. Résilier en fin de période ne donne pas droit à un remboursement au prorata des sommes déjà payées, sauf pour un abonnement annuel après la durée convenue. La résiliation extraordinaire pour motif grave n’est pas affectée. Le paiement et l’affichage des offres / du compte indiquent le renouvellement automatique lorsqu’il s’applique.",
      },
      {
        heading: "9. Droit de rétractation (consommateurs UE / EEE)",
        body: "Si vous êtes consommateur dans l’UE / l’EEE, vous disposez en principe d’un droit de rétractation pour les contrats à distance et hors établissement. Changer d’offre pendant un abonnement (ex. Famille vers Solo) n’est pas une rétractation (withdrawal) et ne donne pas droit à un remboursement sur le moyen de paiement d’origine.",
        bullets: [
          "Délai de rétractation : 14 jours à compter du jour de la conclusion du contrat",
          "Exercice par une déclaration claire (ex. e-mail à l’adresse des mentions légales ou le formulaire type ci-dessous) avant l’échéance",
          "Effets de la rétractation : nous remboursons tous les paiements sans retard injustifié et au plus tard sous 14 jours à compter de la réception de la rétractation, par le même moyen de paiement sauf accord exprès contraire ; le remboursement est gratuit pour vous",
          "Exécution anticipée de contenus / services numériques (§ 356(5) BGB) : le droit de rétractation s’éteint pour un contrat de fourniture de contenus numériques non fournis sur un support matériel si nous avons commencé l’exécution après que vous (1) avez expressément demandé que nous commencions avant la fin du délai, et (2) avez reconnu perdre ainsi votre droit de rétractation dès le début de l’exécution. Nous recueillons les deux éléments au paiement comme une seule confirmation combinée (case à cocher) et les stockons avec horodatage et marque de version pour le dossier contractuel (y compris métadonnées Stripe lorsque Stripe est utilisé). Sans cette confirmation, nous ne commençons pas l’exécution numérique par avance du seul fait de la conclusion du contrat",
        ],
      },
      {
        heading: "10. Formulaire type de rétractation",
        body: `À : ${op.operatorName}, ${op.addressLines.join(", ")}, e-mail : ${op.email}\n\nJe/Nous notifie/notifions par la présente ma/notre rétractation du contrat portant sur le service suivant : abonnement SaaS Westara. Commandé le / reçu le : ___. Nom du/des consommateur(s) : ___. Adresse du/des consommateur(s) : ___. Date : ___. Signature du/des consommateur(s) (uniquement en cas de notification sur papier) : ___.`,
      },
      {
        heading: "11. Usage acceptable",
        body: "Vous recevez un droit simple et non transférable d’utiliser Westara conformément à l’offre. Il est interdit d’abuser du service, de contourner la sécurité, d’introduire des logiciels malveillants, d’effectuer des requêtes automatisées massives au-delà de l’usage prévu, ou de porter atteinte aux droits de tiers. Vous êtes responsable de la licéité des données que vous importez et du respect des règles financières et de confidentialité applicables dans votre sphère.",
      },
      {
        heading: "12. Disponibilité",
        body: "Nous visons une haute disponibilité mais ne garantissons pas un accès ininterrompu ni un SLA fixe, sauf accord écrit distinct. La maintenance, la force majeure et les pannes des prestataires d’infrastructure peuvent causer des interruptions. Pour les installations auto-hébergées, l’exploitation est de votre responsabilité.",
      },
      {
        heading: "13. Responsabilité",
        body: "Nous répondons sans limitation en cas de dol et de faute lourde, d’atteinte à la vie, au corps ou à la santé, et au titre de la loi sur la responsabilité du fait des produits. En cas de négligence légère, nous ne répondons que de la violation d’obligations contractuelles essentielles (obligations cardinales), limitée au préjudice prévisible et typique du contrat. La responsabilité pour manque à gagner, dommages indirects et perte de données est exclue dans la mesure permise par la loi, sauf cause intentionnelle ou faute lourde. Vous devez conserver vos propres exports / sauvegardes réguliers.",
      },
      {
        heading: "14. Export des données et suppression à la fin du contrat",
        body: `Vous avez un droit contractuel, avant et lors de la clôture du compte, d’exporter vos données personnelles et le contenu financier stocké dans l’app dans un format structuré, couramment utilisé et lisible par machine, lorsque c’est techniquement prévu dans l’app ou sur demande à ${op.email}.\n\nAprès suppression du compte, nous supprimons ou anonymisons vos données de contenu et de compte dans des délais opérationnels (en général sous 30 jours), sauf obligation légale de conservation (en particulier les données de facture, typiquement 6 à 10 ans). La politique de confidentialité s’applique en plus.`,
      },
      {
        heading: "15. Confidentialité",
        body: "Notre politique de confidentialité s’applique en plus. Sous-traitants, transferts internationaux, cookies et droits des personnes y sont décrits. La politique de confidentialité fait partie de ces conditions dans la mesure où elle concerne le traitement au titre du contrat.",
      },
      {
        heading: "16. Modifications des présentes conditions",
        body: "Nous pouvons mettre à jour ces conditions pour des motifs valables (ex. changements légaux, nouvelles fonctions, exigences de sécurité). Nous vous informerons des changements substantiels de façon appropriée (ex. e-mail ou avis dans l’app) avec un préavis raisonnable et indiquerons la date d’effet prévue. Les modifications du prix ou de l’essentiel de la prestation contractuelle ne prennent effet à l’égard des consommateurs qu’avec leur consentement exprès ; le silence ou la poursuite de l’usage ne valent pas consentement. Les modifications uniquement favorables et les clarifications rédactionnelles sans changement de fond peuvent prendre effet après préavis. Toute autre modification qui vous est défavorable ne prend effet qu’avec votre consentement exprès. Si vous n’acceptez pas une modification, nous pouvons résilier le contrat ordinairement, avec un préavis d’un mois, pour la fin de la période de facturation en cours ; nous remboursons au prorata les sommes payées d’avance pour la période postérieure.",
      },
      {
        heading: "17. Dispositions finales",
        body: `Le droit de la République fédérale d’Allemagne s’applique, à l’exclusion de la CVIM (CISG). Les protections impératives des consommateurs de votre pays de résidence restent intactes. Le for des commerçants est Francfort-sur-le-Main lorsque la loi le permet. Si une clause est invalide, le reste demeure en vigueur. Seule la version allemande des présentes conditions fait foi juridiquement ; les versions dans d’autres langues sont fournies à titre d’information.\n\nContact : ${op.email}${phonePublic ? `\nTéléphone : ${phonePublic}` : ""}`,
      },
    ],
    footnote: `Mis à jour${FRENCH_NARROW_NO_BREAK_SPACE}: ${op.policyVersion}. Coordonnées du prestataire dans les mentions légales. Modifications de cette version : le prix convenu lors de la conclusion s’applique aux abonnements en cours ; toute hausse de prix exige votre accord exprès (article 6). Toute modification du prix ou de l’essentiel de la prestation exige votre consentement exprès (article 16). Également nouveau : le prix fondateur (article 6, alinéa 3) ; la modification de fonctions uniquement pour un motif valable, avec un droit de résiliation sans frais en cas d’atteinte plus que mineure (article 2) ; toute autre modification défavorable uniquement avec votre consentement exprès et, si vous n’acceptez pas, une résiliation de notre part uniquement avec un préavis d’un mois (article 16) ; la version allemande fait foi (article 17). La résiliation des abonnements carte payants se fait via le bouton « Résilier les contrats ici » sur notre site ou dans le compte (article 8). Après la durée convenue, les abonnements annuels se poursuivent pour une durée indéterminée et peuvent être résiliés avec un préavis d’un mois ; les sommes payées d’avance pour le temps postérieur sont remboursées au prorata (article 8).`,
  };
}
