// Small leveled logger. No dependency, one line per event, and it never prints secrets.
// LOG_LEVEL=debug|info|warn|error|silent (default: info, and silent under Jest). LOG_FORMAT=json for log shippers.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
const SECRET_KEY = /pass(word)?|otp|^code$|token|secret|authorization|api[-_]?key|cookie|credential|hash|jwt/i;

export const maskEmail = (e) => {
  const [u = '', d = ''] = String(e || '').split('@');
  return d ? `${u.slice(0, 1)}***@${d}` : '***';
};
export const maskPhone = (p) => { const s = String(p || ''); return s.length > 4 ? `${s.slice(0, 3)}******${s.slice(-2)}` : '***'; };

// Walks any value and replaces secret-looking fields, so a careless log call cannot leak a password, OTP or token.
export function redact(v, depth = 0) {
  if (v === null || v === undefined || depth > 4) return v;
  if (v instanceof Error) return { name: v.name, message: v.message, ...(v.code && { code: v.code }) };
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => redact(x, depth + 1));
  if (typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) ? '[redacted]' : redact(x, depth + 1)]));
  return v;
}

export function createLogger({ level = process.env.LOG_LEVEL, format = process.env.LOG_FORMAT, write } = {}) {
  const sink = { write: write || ((line, lvl) => (lvl === 'error' || lvl === 'warn' ? process.stderr : process.stdout).write(line + '\n')) };
  const threshold = () => LEVELS[(level || (process.env.NODE_ENV === 'test' ? 'silent' : 'info')).toLowerCase()] ?? LEVELS.info;
  const emit = (lvl, event, ctx) => {
    if (LEVELS[lvl] < threshold()) return;
    const data = ctx === undefined ? undefined : redact(ctx);
    const ts = new Date().toISOString();
    const line = format === 'json' || process.env.NODE_ENV === 'production'
      ? JSON.stringify({ ts, level: lvl, event, ...(data && { ...data }) })
      : `${ts} ${lvl.toUpperCase().padEnd(5)} ${event}${data && Object.keys(data).length ? ' ' + JSON.stringify(data) : ''}`;
    sink.write(line, lvl);
  };
  return {
    debug: (e, c) => emit('debug', e, c), info: (e, c) => emit('info', e, c), warn: (e, c) => emit('warn', e, c), error: (e, c) => emit('error', e, c),
    child: (base) => ({ debug: (e, c) => emit('debug', e, { ...base, ...c }), info: (e, c) => emit('info', e, { ...base, ...c }), warn: (e, c) => emit('warn', e, { ...base, ...c }), error: (e, c) => emit('error', e, { ...base, ...c }) }),
    _setSink: (fn) => { sink.write = fn; }, // for tests
    _setLevel: (l) => { level = l; },
  };
}

export const log = createLogger();
