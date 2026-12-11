// Same rule as the server (server/src/lib/name.js), so people see the problem before any request is sent.
export const NAME_RE = /^\p{L}[\p{L}\p{M} .'-]*$/u;
export const NAME_HINT = 'Your real name, at least 2 letters.';

export function validateName(raw) {
  const n = String(raw ?? '').trim();
  if (!n) return 'Please enter your name';
  if (n.length < 2) return 'Please enter your full name (at least 2 letters)';
  if (n.length > 60) return 'Name is too long (60 characters at most)';
  if (!NAME_RE.test(n)) return 'Name can only contain letters, spaces, dots, apostrophes and hyphens';
  return '';
}
