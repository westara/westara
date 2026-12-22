/**
 * Map marketing-shared locale bundles into product `auth.*` / pages overlays
 * so login / sign-up / verify keep language continuity with www.
 *
 * Form-critical strings (login, sign-up, verify, errors) come from compact
 * per-locale JSON packs — this module covers chrome + previews + brand.
 */

import {
  getMarketingLocaleBundle,
  type MarketingLocale,
} from "@captain/marketing-shared";

/** Plain JSON-serializable message overlay (no functions). */
export function buildMarketingAuthChromeOverlay(
  locale: MarketingLocale,
): Record<string, unknown> {
  const bundle = getMarketingLocaleBundle(locale);
  const { brand, nav, bridgePreview, householdPreview, grokPrivacy, landing } =
    bundle;
  const chips = bundle.accountSourceChips;

  const bullets = brand.bullets;
  const briefing = bullets[0] ?? "";
  const yearPlan = bullets[1] ?? "";
  const privateBullet = bullets[2] ?? "";

  const grokBullets = grokPrivacy.bullets;
  // Marketing stores bullets as string[]; product auth uses named keys.
  const equities = grokBullets[0] ?? "";
  const budget = grokBullets[1] ?? "";
  const vault = grokBullets[2] ?? "";

  // Short legal whisper (not the full trust strip). Prefer social-proof line.
  const trustFootnote =
    landing.socialProof?.trustLine?.trim() || brand.trustStrip;

  // “Overview” / nav home — marketing uses homeBack like “← Home”.
  const overviewLabel = stripLeadingArrow(nav.homeBack) || nav.product;
  const learnMoreLabel =
    landing.hero?.seeHowItWorks?.trim() || brand.seePlansCta;

  const extras = FUNNEL_FLOW_EXTRAS[locale];
  const plansPage = bundle.plansPage;
  const faq = Object.fromEntries(
    plansPage.faq.map((item) => [
      item.id,
      { q: item.question, a: item.answer },
    ]),
  );
  const planBySlug = Object.fromEntries(
    plansPage.plans.map((plan) => [plan.slug, plan]),
  );
  const free = planBySlug.free;
  const pro = planBySlug.pro;
  const family = planBySlug.family;
  const comparisonRows = Object.fromEntries(
    plansPage.comparisonRows.map((row) => [row.id, row.label]),
  );

  const overlay = {
    auth: {
      site: {
        brandName: brand.name,
        footerTagline: brand.footerTagline,
        footerCopyright: brand.footerCopyright,
        footerProductColumn: nav.footerProductColumn,
        footerLegalColumn: nav.footerLegalColumn,
        footerHome: nav.footerHome,
        footerContact: nav.footerContact,
        footerSecurity: nav.footerSecurity,
        footerAria: nav.footerAria,
        cookieSettings: nav.cookieSettings,
        footerPrivacy: nav.privacy,
        footerImprint: nav.imprint,
        footerTerms: nav.terms,
        footerOverview: overviewLabel,
        footerPlans: nav.plans,
        footerHelp: nav.help,
        headerCta: landing.hero.headerCta ?? brand.headerCta,
        navAria: nav.navAria,
        product: nav.product,
        plans: nav.plans,
        overview: overviewLabel,
        help: nav.help,
        signIn: brand.signInCta,
        learnMore: learnMoreLabel,
        seePlans: brand.seePlansCta,
        openMenu: nav.openMenu,
        closeMenu: nav.closeMenu,
        ...(extras
          ? { legalLinksNewTabHint: extras.legalLinksNewTabHint }
          : {}),
      },
      marketing: {
        brand: {
          badge: brand.badge,
          title: brand.name,
          headline: brand.headline,
          subtitle: brand.subtitle,
          bullets: {
            briefing,
            yearPlan,
            private: privateBullet,
          },
          trustStrip: brand.trustStrip,
          trustFootnote,
          grokPrivacyLink: grokPrivacy.title,
        },
        freePlanLine: brand.freePlanLine,
        accountSourceChips: {
          "0": chips[0],
          "1": chips[1],
          "2": chips[2],
        },
      },
      bridgePreview: {
        eyebrow: bridgePreview.eyebrow,
        title: bridgePreview.title,
        subtitle: bridgePreview.subtitle,
        // Product uses illustrative caption; marketing may omit — fall back to subtitle.
        caption: bridgePreview.subtitle,
        heroMergedCaption: bridgePreview.heroMergedCaption,
        ariaLabel: bridgePreview.ariaLabel,
        // Omit homeCurrency* here — form packs supply "{currency}" templates.
        holdingsEyebrow: bridgePreview.holdingsEyebrow,
        holdingsTitle: bridgePreview.holdingsTitle,
        holdingsSubtitle: bridgePreview.holdingsSubtitle,
        holdingsAria: bridgePreview.holdingsAria,
        allocation: {
          equity: bridgePreview.allocation.equity,
          us_equity: bridgePreview.allocation.us_equity,
          eu_equity: bridgePreview.allocation.eu_equity,
          bitcoin: bridgePreview.allocation.bitcoin,
          cash: bridgePreview.allocation.cash,
        },
      },
      householdPreview: {
        eyebrow: householdPreview.eyebrow,
        title: householdPreview.title,
        subtitle: householdPreview.subtitle,
        caption: householdPreview.caption,
        ariaLabel: householdPreview.ariaLabel,
        categoriesTitle: householdPreview.categoriesTitle,
        kpis: {
          income: householdPreview.kpis.income,
          spent: householdPreview.kpis.spent,
          net: householdPreview.kpis.net,
          planUsed: householdPreview.kpis.planUsed,
        },
        mood: {
          title: householdPreview.mood.title,
          message: householdPreview.mood.message,
        },
        categories: {
          rent: householdPreview.categories.rent,
          groceries: householdPreview.categories.groceries,
          transport: householdPreview.categories.transport,
          childcare: householdPreview.categories.childcare,
        },
      },
      grokPrivacy: {
        title: grokPrivacy.title,
        summary: grokPrivacy.summary,
        dpaLine: grokPrivacy.dpaLine,
        bullets: {
          equities,
          budget,
          vault,
        },
        footnote: grokPrivacy.footnote,
      },
      loginPage: {
        trustWhisper: brand.trustStrip,
      },
      landing: {
        hero: {
          seeHowItWorks: landing.hero.seeHowItWorks,
          trialLine: landing.hero.trialLine ?? landing.finalCta.trialLine,
          microLine: landing.hero.microLine,
          proofAria:
            extras?.landing?.hero.proofAria ??
            landing.oneSystem.destinationMeta,
          proofPills: extras?.landing?.hero.proofPills ?? {
            "0": chips[0],
            "1": chips[1],
            "2": chips[2],
          },
        },
        paths: {
          title: landing.paths.title,
          subtitle: landing.paths.subtitle,
          steps: {
            "0": {
              title: landing.paths.steps[0].title,
              body: landing.paths.steps[0].body,
            },
            "1": {
              title: landing.paths.steps[1].title,
              body: landing.paths.steps[1].body,
            },
            "2": {
              title: landing.paths.steps[2].title,
              body: landing.paths.steps[2].body,
            },
          },
          proofLabel: landing.paths.proofLabel,
          portfolio: {
            title: landing.paths.portfolio.title,
            description: landing.paths.portfolio.description,
          },
          household: {
            title: landing.paths.household.title,
            description: landing.paths.household.description,
          },
          footnote: landing.paths.footnote,
        },
        privacyVault: {
          title: landing.privacyVault.title,
          subtitle: landing.privacyVault.subtitle,
          pillars: {
            "0": {
              title: landing.privacyVault.pillars[0]?.title,
              description: landing.privacyVault.pillars[0]?.description,
            },
            "1": {
              title: landing.privacyVault.pillars[1]?.title,
              description: landing.privacyVault.pillars[1]?.description,
            },
            "2": {
              title: landing.privacyVault.pillars[2]?.title,
              description: landing.privacyVault.pillars[2]?.description,
            },
          },
          helpLink: landing.privacyVault.helpLink,
          footnote: landing.privacyVault.footnote,
        },
        socialProof: {
          title: landing.socialProof.title,
          subtitle: landing.socialProof.subtitle,
          quotes: {
            "0": landing.socialProof.quotes[0],
            "1": landing.socialProof.quotes[1],
            "2": landing.socialProof.quotes[2],
          },
          trustLine: landing.socialProof.trustLine,
        },
        finalCta: {
          headline: landing.finalCta.headline,
          subtitle: landing.finalCta.subtitle,
          button: landing.finalCta.button,
          trustLine: landing.finalCta.trustLine,
        },
        benefits: extras?.landing?.benefits ?? {
          title: landing.oneSystem.title,
          subtitle: landing.oneSystem.subtitle,
        },
        household: extras?.landing?.household ?? {
          title: landing.paths.household.title,
          subtitle: landing.paths.household.description,
        },
        audience: {
          title: extras?.landing?.audience.title ?? landing.paths.proofLabel,
          subtitle:
            extras?.landing?.audience.subtitle ?? landing.paths.footnote,
          solo: extras?.landing?.audience.solo ?? {
            title: pro?.jobTitle ?? "",
            description: pro?.description ?? "",
          },
          family: extras?.landing?.audience.family ?? {
            title: family?.jobTitle ?? "",
            description: family?.description ?? "",
          },
          ...(extras?.landing?.audience.eu
            ? { eu: extras.landing.audience.eu }
            : {}),
        },
        pricingTeaser: {
          compareLink: landing.finalCta.plansLink,
        },
      },
      plansPage: {
        eyebrow: plansPage.eyebrow,
        ctaFree: plansPage.ctaFree,
        ctaUpgrade: plansPage.ctaUpgrade,
        faqTitle: plansPage.faqTitle,
        helpLink: plansPage.helpLink,
        faq,
      },
      pricing: {
        title: plansPage.title,
        subtitle: plansPage.subtitle,
        teaserLine: plansPage.teaserLine,
        trialLine: plansPage.trialLine,
        trustLine: plansPage.trustLine,
        sovereignLine: plansPage.sovereignLine,
        sovereignBlockTitle: plansPage.sovereignBlockTitle,
        sovereignBlockBody: plansPage.sovereignBlockBody,
        footnote: plansPage.footnote,
        brokerLine: plansPage.brokerLine,
        comparisonTitle: plansPage.comparisonTitle,
        comparisonIncluded: plansPage.comparisonIncluded,
        comparisonNotIncluded: plansPage.comparisonNotIncluded,
        comparisonComing: plansPage.comparisonComing,
        comparisonUnlimited: plansPage.comparisonUnlimited,
        comparisonSolo: plansPage.comparisonSolo,
        comparisonMembers: countTemplate(plansPage.comparisonMembers),
        comparisonAiMessages: countTemplate(plansPage.comparisonAiMessages),
        plans: {
          free: authPlanFromMarketing(free),
          pro: authPlanFromMarketing(pro),
          family: authPlanFromMarketing(family),
        },
        comparison: { rows: comparisonRows },
      },
      ...(extras
        ? {
            householdInvite: extras.householdInvite,
            sovereignSetup: extras.sovereignSetup,
          }
        : {}),
    },
  };

  return overlay;
}

function countTemplate(value: string | ((count: number) => string)): string {
  if (typeof value === "string") return value;
  return value(9999).replace(/9999/g, "{count}");
}

function authPlanFromMarketing(
  plan:
    | {
        label: string;
        jobTitle: string;
        priceFallback: string;
        yearlySavingsLabel?: string | null;
        description: string;
        badge: string | null;
        cta: string;
        includes: readonly string[];
        notIncluded?: string;
        comingSoon?: string;
      }
    | undefined,
): Record<string, unknown> | undefined {
  if (!plan) return undefined;
  return {
    label: plan.label,
    jobTitle: plan.jobTitle,
    priceFallback: plan.priceFallback,
    yearlySavingsLabel: plan.yearlySavingsLabel ?? undefined,
    description: plan.description,
    badge: plan.badge,
    cta: plan.cta,
    includes: Object.fromEntries(
      plan.includes.map((line, index) => [String(index), line]),
    ),
    ...(plan.notIncluded ? { notIncluded: plan.notIncluded } : {}),
    ...(plan.comingSoon ? { comingSoon: plan.comingSoon } : {}),
  };
}

/** Funnel-only surfaces with no marketing JSON (invite + first-run server). */
type FunnelLandingExtras = {
  hero: {
    proofAria: string;
    proofPills: Record<"0" | "1" | "2", string>;
  };
  benefits: { title: string; subtitle: string };
  household: {
    title: string;
    subtitle: string;
    features: Record<"0" | "1" | "2", { title: string; description: string }>;
  };
  audience: {
    title: string;
    subtitle: string;
    solo: { title: string; description: string };
    family: { title: string; description: string };
    eu: { title: string; description: string };
  };
};

const FUNNEL_FLOW_EXTRAS: Partial<
  Record<
    MarketingLocale,
    {
      legalLinksNewTabHint: string;
      householdInvite: Record<string, unknown>;
      sovereignSetup: Record<string, unknown>;
      landing: FunnelLandingExtras;
    }
  >
> = {
  fr: {
    legalLinksNewTabHint: "S’ouvre dans un nouvel onglet",
    landing: {
      hero: {
        proofAria: "Ce qui est inclus gratuitement",
        proofPills: {
          "0": "Patrimoine en devise de base",
          "1": "Historique, prix de revient et budgets en montants d’origine",
          "2": "Bitcoin dans la trésorerie",
        },
      },
      benefits: {
        title: "Un seul endroit, pour la vraie vie",
        subtitle:
          "Investissements et foyer restent indépendants — patrimoine dans votre devise de base et Bitcoin s’y intègrent quand votre vie le fait. L’historique, le prix de revient et les budgets gardent leurs montants d’origine.",
      },
      household: {
        title: "Un budget de foyer qui suit la vraie vie",
        subtitle:
          "Planifiez l’année en mots simples, saisissez ce que vous dépensez, et voyez où vous en êtes — facultatif, même sans portefeuille",
        features: {
          "0": {
            title: "Budget annuel",
            description:
              "Fixez des cibles de revenus et de dépenses par catégorie — sans formules de tableur",
          },
          "1": {
            title: "Suivi du réalisé",
            description:
              "Saisissez achats et factures ; voyez le plan et le réalisé dans vos mots",
          },
          "2": {
            title: "Import bancaire et IA",
            description:
              "Déposez un relevé — l’IA classe et trie les écritures. Plus de tableur, plus d’heures à retaper des chiffres",
          },
        },
      },
      audience: {
        title: "Fait pour vous",
        subtitle: "Un compte seul, ou un accès partagé — à vous de choisir",
        solo: {
          title: "Pour vous seul",
          description:
            "Gratuit pour commencer — portefeuille seulement, budget du foyer seulement, ou les deux",
        },
        family: {
          title: "Partager l’accès",
          description:
            "Invitez des personnes au même tableau clair — conjoint, colocataire, enfant adulte, ou toute personne de confiance. Passez à une offre supérieure pour plus de sièges ou d’aide",
        },
        eu: {
          title: "Conçu pour l’Europe",
          description:
            "La confidentialité d’abord — vos données restent protégées, et vous choisissez si vous voulez l’aide par chat",
        },
      },
    },
    householdInvite: {
      loadingAria: "Chargement de l’invitation",
      marketing: {
        badge: "Invitation Famille",
        subtitle: "Rejoignez la vue d’argent partagée du foyer",
        bullets: {
          shared: "Voir ensemble le même tableau d’épargne et de dépenses",
          roles: "Des niveaux d’accès différents — complet ou lecture seule",
          email: "Acceptez avec l’adresse e-mail qui a reçu cette invitation",
        },
      },
      title: "Invitation Famille",
      titleAccepted: "Bienvenue",
      subtitleReview: "Relisez votre invitation Famille",
      subtitleInvited: "{inviterName} vous a invité(e) à {householdName}",
      subtitleJoined: "Vous avez rejoint {householdName}",
      householdFallback: "le foyer",
      roleLabel: "Votre accès",
      inviteEmailLabel: "E-mail de l’invitation",
      errors: {
        missingToken: "Ce lien d’invitation semble incomplet.",
        notFound: "Invitation introuvable.",
        expired:
          "Cette invitation a expiré. Demandez-en une nouvelle à la personne qui vous a invité.",
        acceptFailed: "Impossible d’accepter l’invitation.",
      },
      emailMismatch:
        "Connectez-vous en tant que {email} pour accepter cette invitation",
      goToDashboard: "Ouvrir votre aperçu",
      signInToAccept: "Se connecter pour accepter",
      createAccount: "Créer un compte",
      switchAccount: "Changer de compte",
      acceptInvite: "Accepter l’invitation",
      joining: "Adhésion…",
      roles: {
        owner: "Titulaire",
        admin: "Admin",
        member: "Membre",
        viewer: "Lecture seule",
      },
    },
    sovereignSetup: {
      marketing: {
        badge: "Tourne sur votre propre serveur",
        subtitle:
          "Votre patrimoine reste sur cet appareil — privé dès l’origine",
        bullets: {
          local: "Vos informations restent sur votre serveur à la maison",
          noPaywall: "Aucun abonnement requis",
          donation: "Soutien facultatif au projet — jamais obligatoire",
        },
      },
      eyebrow: "Première configuration",
      title: "Bienvenue",
      subtitle:
        "Créez le compte principal de ce serveur. Les inscriptions se ferment après cette étape, sauf si vous les rouvrez.",
      nameLabel: "Votre nom",
      submit: "Lancer Westara",
      submitting: "Mise en place…",
      alreadySetUp: "Déjà configuré ?",
      errors: {
        invalidInput: "Vérifiez vos informations et réessayez",
        setupFailed: "Échec de la configuration — réessayez",
      },
    },
  },
  es: {
    legalLinksNewTabHint: "Se abre en una pestaña nueva",
    landing: {
      hero: {
        proofAria: "Qué incluye el plan gratis",
        proofPills: {
          "0": "Patrimonio en divisa base",
          "1": "Historial, coste de adquisición y presupuestos en importes originales",
          "2": "Bitcoin en el patrimonio",
        },
      },
      benefits: {
        title: "Un solo lugar, para la vida real",
        subtitle:
          "Inversiones y hogar siguen independientes — el patrimonio en su divisa base y Bitcoin encajan cuando su vida lo hace. El historial, el coste de adquisición y los presupuestos conservan sus importes originales.",
      },
      household: {
        title: "Un presupuesto del hogar que sigue la vida real",
        subtitle:
          "Planifique el año con palabras sencillas, anote lo que gasta y vea dónde está — opcional, incluso sin cartera",
        features: {
          "0": {
            title: "Presupuesto anual",
            description:
              "Fije objetivos de ingresos y gastos por categoría — sin fórmulas de hoja de cálculo",
          },
          "1": {
            title: "Seguimiento de lo real",
            description:
              "Anote compras y facturas; vea el plan y el gasto real con sus palabras",
          },
          "2": {
            title: "Importación bancaria e IA",
            description:
              "Suba un extracto — la IA clasifica y ordena los movimientos. Sin hoja de cálculo ni horas copiando cifras",
          },
        },
      },
      audience: {
        title: "Hecho para usted",
        subtitle: "Una cuenta sola, o un acceso compartido — usted elige",
        solo: {
          title: "Para usted solo",
          description:
            "Gratis para empezar — solo cartera, solo presupuesto del hogar, o ambos",
        },
        family: {
          title: "Compartir el acceso",
          description:
            "Invite a personas al mismo resumen claro — pareja, alguien de la casa, un hijo adulto o quien usted confíe. Pase a un plan de pago para más plazas o más ayuda",
        },
        eu: {
          title: "Pensado para Europa",
          description:
            "La privacidad primero — sus datos siguen protegidos, y usted elige si quiere la ayuda por chat",
        },
      },
    },
    householdInvite: {
      loadingAria: "Cargando la invitación",
      marketing: {
        badge: "Invitación Familia",
        subtitle: "Únase a la vista compartida del dinero del hogar",
        bullets: {
          shared: "Ver juntos el mismo cuadro de ahorro y gasto",
          roles: "Distintos niveles de acceso — completo o solo lectura",
          email:
            "Acepte con la dirección de correo que recibió esta invitación",
        },
      },
      title: "Invitación Familia",
      titleAccepted: "Ya está dentro",
      subtitleReview: "Revise su invitación Familia",
      subtitleInvited: "{inviterName} le invita a {householdName}",
      subtitleJoined: "Se ha unido a {householdName}",
      householdFallback: "el hogar",
      roleLabel: "Su acceso",
      inviteEmailLabel: "Correo de la invitación",
      errors: {
        missingToken: "Este enlace de invitación parece incompleto.",
        notFound: "Invitación no encontrada.",
        expired:
          "Esta invitación ha caducado. Pida una nueva a quien le invitó.",
        acceptFailed: "No se pudo aceptar la invitación.",
      },
      emailMismatch: "Inicie sesión como {email} para aceptar esta invitación",
      goToDashboard: "Abrir su resumen",
      signInToAccept: "Iniciar sesión para aceptar",
      createAccount: "Crear cuenta",
      switchAccount: "Cambiar de cuenta",
      acceptInvite: "Aceptar la invitación",
      joining: "Uniéndose…",
      roles: {
        owner: "Titular",
        admin: "Admin",
        member: "Miembro",
        viewer: "Solo lectura",
      },
    },
    sovereignSetup: {
      marketing: {
        badge: "Funciona en su propio servidor",
        subtitle:
          "Su patrimonio permanece en este aparato — privado por diseño",
        bullets: {
          local: "Su información permanece en su servidor de casa",
          noPaywall: "Sin suscripción",
          donation: "Apoyo opcional al proyecto — nunca obligatorio",
        },
      },
      eyebrow: "Primera configuración",
      title: "Bienvenido",
      subtitle:
        "Cree la cuenta principal de este servidor doméstico. Las altas se cierran después, salvo que las vuelva a abrir.",
      nameLabel: "Su nombre",
      submit: "Poner en marcha Westara",
      submitting: "Preparando…",
      alreadySetUp: "¿Ya está configurado?",
      errors: {
        invalidInput: "Compruebe sus datos e inténtelo de nuevo",
        setupFailed: "La configuración falló — inténtelo de nuevo",
      },
    },
  },
};

function stripLeadingArrow(value: string | undefined): string {
  if (!value) return "";
  return value.replace(/^←\s*/, "").trim();
}
