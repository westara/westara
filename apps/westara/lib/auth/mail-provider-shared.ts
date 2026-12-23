/** Web mail of the big providers, for the "open your inbox" button. */
const MAIL_PROVIDERS: readonly {
  name: string;
  href: string;
  domains: RegExp;
}[] = [
  {
    name: "Gmail",
    href: "https://mail.google.com/",
    domains: /^(gmail|googlemail)\.com$/,
  },
  {
    name: "Outlook",
    href: "https://outlook.live.com/mail/",
    domains: /^((outlook|hotmail|live)\.[a-z]{2,3}(\.[a-z]{2})?|msn\.com)$/,
  },
  {
    name: "GMX",
    href: "https://www.gmx.net/",
    domains: /^gmx\.(net|de|at|ch|eu|org|info)$/,
  },
  { name: "WEB.DE", href: "https://web.de/", domains: /^web\.de$/ },
  {
    name: "Yahoo Mail",
    href: "https://mail.yahoo.com/",
    domains: /^(yahoo\.[a-z]{2,3}(\.[a-z]{2})?|ymail\.com)$/,
  },
  {
    name: "iCloud Mail",
    href: "https://www.icloud.com/mail",
    domains: /^(icloud|me|mac)\.com$/,
  },
  {
    name: "Proton Mail",
    href: "https://mail.proton.me/",
    domains: /^(proton\.me|protonmail\.(com|ch)|pm\.me)$/,
  },
  {
    name: "T-Online",
    href: "https://email.t-online.de/",
    domains: /^(t-online|magenta)\.de$/,
  },
];

/** `null` for company and unknown domains: a wrong button is worse than none. */
export function mailProviderForEmail(
  email: string | null | undefined,
): { name: string; href: string } | null {
  const value = email?.trim().toLowerCase() ?? "";
  const domain = value.slice(value.lastIndexOf("@") + 1);
  const match = MAIL_PROVIDERS.find((entry) => entry.domains.test(domain));
  return match ? { name: match.name, href: match.href } : null;
}
