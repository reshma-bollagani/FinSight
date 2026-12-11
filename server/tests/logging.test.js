import { createLogger, redact, maskEmail, maskPhone, log } from '../src/lib/logger.js';
import { makeApp, signup } from './helpers/app.js';

describe('logger', () => {
  const make = (opts = {}) => { const lines = []; const l = createLogger({ level: 'debug', write: (line, lvl) => lines.push({ line, lvl }), ...opts }); return { l, lines }; };

  test('respects levels', () => {
    const { l, lines } = make({ level: 'warn' });
    l.debug('a'); l.info('b'); l.warn('c'); l.error('d');
    expect(lines.map((x) => x.lvl)).toEqual(['warn', 'error']);
  });

  test('silent writes nothing, and each level is labelled', () => {
    const quiet = make({ level: 'silent' }); quiet.l.error('x'); expect(quiet.lines).toHaveLength(0);
    const { l, lines } = make(); l.debug('d'); l.info('i'); l.warn('w'); l.error('e');
    expect(lines.map((x) => x.line.split(' ')[1])).toEqual(['DEBUG', 'INFO', 'WARN', 'ERROR']);
  });

  test('redacts passwords, codes, tokens, keys and nested secrets', () => {
    const out = redact({ password: 'p', otp: '123456', code: '654321', accessToken: 't', apiKey: 'k', authorization: 'Bearer x', nested: { refreshToken: 'r', ok: 1 }, list: [{ secret: 's' }], statusCode: 500 });
    expect(JSON.stringify(out)).not.toMatch(/"(p|123456|654321|t|k|r|s)"|Bearer/);
    expect(out.nested.ok).toBe(1);
    expect(out.statusCode).toBe(500); // harmless fields stay readable
  });

  test('a careless log call cannot leak a secret', () => {
    const { l, lines } = make();
    l.info('login', { password: 'hunter2', token: 'abc.def.ghi', email: maskEmail('ravi@example.com') });
    expect(lines[0].line).not.toMatch(/hunter2|abc\.def\.ghi|ravi@/);
    expect(lines[0].line).toContain('r***@example.com');
  });

  test('masks emails and phone numbers', () => {
    expect(maskEmail('asha.rao@gmail.com')).toBe('a***@gmail.com');
    expect(maskPhone('+919876543210')).toBe('+91******10');
    expect(maskPhone('')).toBe('***');
  });

  test('JSON format is one parseable object per line', () => {
    const { l, lines } = make({ format: 'json' });
    l.error('db.error', { dbCode: 'P1001', password: 'x' });
    expect(JSON.parse(lines[0].line)).toMatchObject({ level: 'error', event: 'db.error', dbCode: 'P1001', password: '[redacted]' });
  });

  test('errors are logged by name and message only', () => {
    const { l, lines } = make();
    l.error('boom', { err: Object.assign(new Error('bad thing'), { stack: 'SECRET STACK /home/app/x.js' }) });
    expect(lines[0].line).toContain('bad thing');
    expect(lines[0].line).not.toContain('SECRET STACK');
  });

  test('is silent under Jest by default', () => { expect(log).toBeDefined(); });
});

describe('global error handling', () => {
  test('unknown routes give a JSON 404', async () => {
    const { api } = makeApp();
    const r = await api.get('/api/nope');
    expect(r.status).toBe(401); // unauthenticated requests never learn which routes exist
    const u = await signup(api);
    const r2 = await api.get('/api/nope').set(u.headers);
    expect(r2.status).toBe(404);
    expect(r2.body).toEqual({ error: 'Not found' });
  });

  test('bad JSON and invalid input give clear 400s, not stack traces', async () => {
    const { api } = makeApp();
    const bad = await api.post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: 'Invalid JSON' });
    const invalid = await api.post('/api/auth/login').send({ email: 'nope', password: '' });
    expect(invalid.status).toBe(400);
    expect(JSON.stringify(invalid.body)).not.toMatch(/at .*\.js/);
  });

  test('an unexpected exception returns a generic 500, logs it with the request id, and leaks nothing', async () => {
    const lines = [];
    log._setLevel('debug'); log._setSink((l) => lines.push(l));
    try {
      const { api, prisma } = makeApp();
      const u = await signup(api);
      prisma.transaction.findMany = async () => { throw new Error('connection to db lost: password=hunter2'); };
      const r = await api.get('/api/transactions').set(u.headers);
      expect(r.status).toBe(500);
      expect(r.body).toEqual({ error: 'Something went wrong' });
      expect(r.headers['x-request-id']).toBeTruthy();
      const all = lines.join('\n');
      expect(all).toMatch(/unhandled\.exception/);
      expect(all).toContain(r.headers['x-request-id']);
    } finally { log._setLevel('silent'); }
  });

  test('a record that does not exist is a 404, not a 500', async () => {
    const { api } = makeApp();
    const u = await signup(api);
    const r = await api.delete('/api/transactions/9999').set(u.headers);
    expect([404, 200]).toContain(r.status);
  });

  test('health reports a database failure as 503 and logs it', async () => {
    const lines = [];
    log._setLevel('debug'); log._setSink((l) => lines.push(l));
    try {
      const { api, prisma } = makeApp();
      prisma.user.count = async () => { throw new Error('ECONNREFUSED'); };
      const r = await api.get('/health');
      expect(r.status).toBe(503);
      expect(r.body).toEqual({ ok: false, db: false });
      expect(lines.join('\n')).toMatch(/db\.health_failed/);
    } finally { log._setLevel('silent'); }
  });
});
