import dns from 'dns/promises';

const DISPOSABLE = new Set(['mailinator.com', 'yopmail.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'fakeinbox.com']);
const MISSING = new Set(['ENODATA', 'ENOTFOUND']);

// Rejects disposable domains and domains that cannot receive mail. A DNS outage never blocks a signup.
export async function emailProblem(email, { resolveMx = dns.resolveMx, resolve4 = dns.resolve4 } = {}) {
  const domain = email.split('@')[1];
  if (DISPOSABLE.has(domain)) return 'Disposable email addresses are not allowed';
  try { if ((await resolveMx(domain)).length) return null; } catch (e) { if (!MISSING.has(e.code)) return null; }
  try { if ((await resolve4(domain)).length) return null; } catch (e) { if (!MISSING.has(e.code)) return null; }
  return 'That email domain cannot receive mail';
}
