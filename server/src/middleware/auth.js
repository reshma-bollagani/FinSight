import jwt from 'jsonwebtoken';
import crypto from 'crypto';

export const signTokens = (u) => ({
  accessToken: jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '15m' }),
  refreshToken: jwt.sign({ id: u.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d', jwtid: crypto.randomUUID() }),
});

export function requireAuth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    req.userId = jwt.verify(token, process.env.JWT_SECRET).id;
    next();
  } catch { res.status(401).json({ error: 'Session expired' }); }
}
