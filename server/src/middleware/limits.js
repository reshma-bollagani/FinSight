import rateLimit from 'express-rate-limit';

// Every endpoint sits behind at least the global `api` limiter. Sensitive ones add their own.
export function createLimiters({ scale = 1, overrides = {} } = {}) {
  const make = (name, windowMs, base, extra = {}) => rateLimit({
    windowMs, limit: overrides[name] ?? Math.max(1, Math.round(base * scale)),
    standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment and try again.' }, ...extra,
  });
  const byUser = (req) => String(req.userId ?? 'anon');
  const writesOnly = (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  return {
    api: make('api', 15 * 60e3, 1500),
    auth: make('auth', 15 * 60e3, 40),
    login: make('login', 15 * 60e3, 20),
    otpSend: make('otpSend', 15 * 60e3, 5),
    forgot: make('forgot', 60 * 60e3, 5),
    write: make('write', 60e3, 120, { keyGenerator: byUser, skip: writesOnly }),
    heavy: make('heavy', 10 * 60e3, 30, { keyGenerator: byUser }),
    ai: make('ai', 60 * 60e3, 40, { keyGenerator: byUser, skipFailedRequests: true }),
    chat: make('chat', 60 * 60e3, 30, { keyGenerator: byUser, skipFailedRequests: true, message: { error: 'Chat limit reached. Try again in a while.' } }),
  };
}
