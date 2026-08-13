// Lightweight signup junk-guard. This does NOT prove an inbox exists (only a
// confirmation email can) — it just blocks throwaway/disposable email services
// and reserved test TLDs so obvious junk accounts can't be created. Real email
// verification (confirmation link via an SMTP provider) is the launch-time step.

// Common disposable / temporary email domains. Curated to the well-known
// services that cover the bulk of abuse; extend as needed.
const DISPOSABLE_DOMAINS = new Set<string>([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "temp-mail.io",
  "tempmail.net",
  "tempinbox.com",
  "tempr.email",
  "tmpmail.org",
  "tmpmail.net",
  "mytemp.email",
  "guerrillamail.com",
  "guerrillamail.info",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamail.biz",
  "sharklasers.com",
  "grr.la",
  "10minutemail.com",
  "10minutemail.net",
  "20minutemail.com",
  "yopmail.com",
  "yopmail.net",
  "throwawaymail.com",
  "throwaymail.com",
  "getnada.com",
  "nada.email",
  "trashmail.com",
  "trashmail.de",
  "maildrop.cc",
  "mailnesia.com",
  "dispostable.com",
  "fakeinbox.com",
  "fakemail.net",
  "mailcatch.com",
  "mintemail.com",
  "mohmal.com",
  "emailondeck.com",
  "discard.email",
  "spamgourmet.com",
  "burnermail.io",
  "mailsac.com",
  "inboxkitten.com",
  "moakt.com",
  "getairmail.com",
  "spam4.me",
  "tempmailo.com",
  "luxusmail.org",
  "1secmail.com",
  "1secmail.net",
  "1secmail.org",
  "emailfake.com",
  "wegwerfmail.de",
]);

// RFC 2606 / 6761 reserved TLDs — never a real, deliverable address.
const RESERVED_TLDS = [".test", ".example", ".invalid", ".localhost"];

/**
 * Returns true when the email's domain is a known disposable service or a
 * reserved test TLD, so the signup handler can reject it with a 400.
 */
export function isDisposableEmailDomain(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex < 0) {
    return false; // malformed addresses are caught by schema validation
  }
  const domain = normalized.slice(atIndex + 1);
  if (!domain) {
    return false;
  }
  if (RESERVED_TLDS.some((tld) => domain.endsWith(tld))) {
    return true;
  }
  return DISPOSABLE_DOMAINS.has(domain);
}
