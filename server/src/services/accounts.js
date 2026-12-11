import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { DEFAULT_CATS } from '../lib/defaults.js';
import { signTokens } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';

export const ESSENTIALS = ['Rent', 'Bills', 'Health'];
export async function seedCategories(prisma, userId) {
  await prisma.category.createMany({ data: DEFAULT_CATS.map(([name, color, icon]) => ({ userId, name, color, icon, essential: ESSENTIALS.includes(name) })), skipDuplicates: true });
}

// bcrypt only reads the first 72 bytes, and every JWT starts with the same header, so refresh tokens are stored as SHA-256 instead
export const tokenHash = (t) => crypto.createHash('sha256').update(t).digest('hex');
export const randomPasswordHash = () => bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
export const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone });

// Stores a hash of the new refresh token (so a stolen old one stops working) and returns the tokens.
export async function issueSession(prisma, user) {
  // Backend gate: no session is ever issued for an account whose email or phone is not verified
  if (user.verified === false) throw new HttpError(403, 'Please verify your email or mobile number to continue', { needsVerify: true });
  const t = signTokens(user);
  await prisma.user.update({ where: { id: user.id }, data: { refreshHash: tokenHash(t.refreshToken) } });
  return { ...t, user: publicUser(user) };
}
