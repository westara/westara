/**
 * Radar alert digest copy — one pack per app request locale.
 * "Radar" and "Westara" stay untranslated. Headlines reuse `common.alerts`,
 * `threshold` reuses the same wording, and "Profile" follows `nav.items.profile`.
 */

import type { AlertType } from "@/lib/captain/alerts/alerts-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type AlertEmailCopy = {
  subjectOne: string;
  /** `{count}` (always 2 or more) */
  subjectMany: string;
  headlineOne: string;
  headlineMany: string;
  cta: string;
  /** `{label}` `{observed}` `{threshold}` */
  line: string;
  /** `{observed}` `{threshold}` */
  detail: string;
  whisper: string;
  types: Record<AlertType, string>;
};

const COPY: Record<AppRequestLocale, AlertEmailCopy> = {
  en: {
    subjectOne: "A Westara alert triggered",
    subjectMany: "{count} Westara alerts triggered",
    headlineOne: "An alert triggered",
    headlineMany: "Alerts triggered",
    cta: "Open Radar",
    line: "{label}: observed {observed} (threshold {threshold})",
    detail: "observed {observed} · threshold {threshold}",
    whisper: "You can turn these emails off in Profile.",
    types: {
      price_above: "Price above",
      price_below: "Price below",
      score_above: "Score above",
      score_below: "Score below",
      aum_change: "AUM change %",
    },
  },
  de: {
    subjectOne: "Ein Westara-Alert wurde ausgelöst",
    subjectMany: "{count} Westara-Alerts ausgelöst",
    headlineOne: "Alert ausgelöst",
    headlineMany: "Alerts ausgelöst",
    cta: "Radar öffnen",
    line: "{label}: aktuell {observed} (Schwelle {threshold})",
    detail: "aktuell {observed} · Schwelle {threshold}",
    whisper: "Du kannst diese E-Mails im Profil ausschalten.",
    types: {
      price_above: "Preis über",
      price_below: "Preis unter",
      score_above: "Score über",
      score_below: "Score unter",
      aum_change: "AUM-Änderung in %",
    },
  },
  es: {
    subjectOne: "Se ha activado una alerta de Westara",
    subjectMany: "{count} alertas de Westara activadas",
    headlineOne: "Alerta activada",
    headlineMany: "Alertas activadas",
    cta: "Abrir Radar",
    line: "{label}: observado {observed} (umbral {threshold})",
    detail: "observado {observed} · umbral {threshold}",
    whisper: "Puede desactivar estos correos en Perfil.",
    types: {
      price_above: "Precio por encima",
      price_below: "Precio por debajo",
      score_above: "Puntos por encima",
      score_below: "Puntos por debajo",
      aum_change: "Variación del AUM en %",
    },
  },
  fr: {
    subjectOne: "Une alerte Westara s’est déclenchée",
    subjectMany: "{count} alertes Westara déclenchées",
    headlineOne: "Alerte déclenchée",
    headlineMany: "Alertes déclenchées",
    cta: "Ouvrir Radar",
    line: "{label} : observé {observed} (seuil {threshold})",
    detail: "observé {observed} · seuil {threshold}",
    whisper: "Vous pouvez désactiver ces e-mails dans Profil.",
    types: {
      price_above: "Prix au-dessus",
      price_below: "Prix en dessous",
      score_above: "Score au-dessus",
      score_below: "Score en dessous",
      aum_change: "Variation de l’AUM en %",
    },
  },
  it: {
    subjectOne: "Si è attivato un avviso Westara",
    subjectMany: "{count} avvisi Westara attivati",
    headlineOne: "Avviso attivato",
    headlineMany: "Avvisi attivati",
    cta: "Aprire Radar",
    line: "{label}: rilevato {observed} (soglia {threshold})",
    detail: "rilevato {observed} · soglia {threshold}",
    whisper: "Può disattivare queste e-mail in Profilo.",
    types: {
      price_above: "Prezzo sopra",
      price_below: "Prezzo sotto",
      score_above: "Punteggio sopra",
      score_below: "Punteggio sotto",
      aum_change: "Variazione AUM %",
    },
  },
  pt: {
    subjectOne: "Foi disparado um alerta da Westara",
    subjectMany: "{count} alertas da Westara disparados",
    headlineOne: "Alerta disparado",
    headlineMany: "Alertas disparados",
    cta: "Abrir Radar",
    line: "{label}: observado {observed} (limiar {threshold})",
    detail: "observado {observed} · limiar {threshold}",
    whisper: "Pode desativar estes e-mails em Perfil.",
    types: {
      price_above: "Preço acima",
      price_below: "Preço abaixo",
      score_above: "Pontuação acima",
      score_below: "Pontuação abaixo",
      aum_change: "Variação do AUM %",
    },
  },
  nl: {
    subjectOne: "Er is een Westara-melding geactiveerd",
    subjectMany: "{count} Westara-meldingen geactiveerd",
    headlineOne: "Melding geactiveerd",
    headlineMany: "Meldingen geactiveerd",
    cta: "Radar openen",
    line: "{label}: waargenomen {observed} (drempel {threshold})",
    detail: "waargenomen {observed} · drempel {threshold}",
    whisper: "U kunt deze e-mails uitschakelen in Profiel.",
    types: {
      price_above: "Prijs boven",
      price_below: "Prijs onder",
      score_above: "Score boven",
      score_below: "Score onder",
      aum_change: "AUM-wijziging %",
    },
  },
  da: {
    subjectOne: "Et Westara-varsel er udløst",
    subjectMany: "{count} Westara-varsler udløst",
    headlineOne: "Varsel udløst",
    headlineMany: "Varsler udløst",
    cta: "Åbn Radar",
    line: "{label}: observeret {observed} (grænse {threshold})",
    detail: "observeret {observed} · grænse {threshold}",
    whisper: "Du kan slå disse mails fra under Profil.",
    types: {
      price_above: "Pris over",
      price_below: "Pris under",
      score_above: "Score over",
      score_below: "Score under",
      aum_change: "AUM-ændring %",
    },
  },
  pl: {
    subjectOne: "Zadziałał alert Westara",
    subjectMany: "Zadziałały alerty Westara: {count}",
    headlineOne: "Alert zadziałał",
    headlineMany: "Alerty zadziałały",
    cta: "Otwórz Radar",
    line: "{label}: zaobserwowano {observed} (próg {threshold})",
    detail: "zaobserwowano {observed} · próg {threshold}",
    whisper: "Możesz wyłączyć te e-maile w Profilu.",
    types: {
      price_above: "Cena powyżej",
      price_below: "Cena poniżej",
      score_above: "Ocena powyżej",
      score_below: "Ocena poniżej",
      aum_change: "Zmiana AUM %",
    },
  },
  el: {
    subjectOne: "Ενεργοποιήθηκε μια ειδοποίηση Westara",
    subjectMany: "Ενεργοποιημένες ειδοποιήσεις Westara: {count}",
    headlineOne: "Ενεργοποιημένη ειδοποίηση",
    headlineMany: "Ενεργοποιημένες ειδοποιήσεις",
    cta: "Άνοιγμα Radar",
    line: "{label}: παρατηρήθηκε {observed} (όριο {threshold})",
    detail: "παρατηρήθηκε {observed} · όριο {threshold}",
    whisper: "Μπορείτε να απενεργοποιήσετε αυτά τα e-mail στο Προφίλ.",
    types: {
      price_above: "Τιμή πάνω από",
      price_below: "Τιμή κάτω από",
      score_above: "Δείκτης πάνω από",
      score_below: "Δείκτης κάτω από",
      aum_change: "Μεταβολή AUM %",
    },
  },
  ru: {
    subjectOne: "Сработало оповещение Westara",
    subjectMany: "Сработавшие оповещения Westara: {count}",
    headlineOne: "Сработало оповещение",
    headlineMany: "Сработали оповещения",
    cta: "Открыть Radar",
    line: "{label}: зафиксировано {observed} (порог {threshold})",
    detail: "зафиксировано {observed} · порог {threshold}",
    whisper: "Эти письма можно отключить в разделе «Профиль».",
    types: {
      price_above: "Цена выше",
      price_below: "Цена ниже",
      score_above: "Оценка выше",
      score_below: "Оценка ниже",
      aum_change: "Изменение капитала, %",
    },
  },
};

export const ALERT_EMAIL_COPY = COPY;

export function alertEmailCopy(locale: AppRequestLocale): AlertEmailCopy {
  return COPY[locale] ?? COPY.en;
}

export function alertEmailTypeLabel(
  locale: AppRequestLocale,
  type: AlertType,
): string {
  return alertEmailCopy(locale).types[type] ?? type;
}
