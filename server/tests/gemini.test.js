import { jest } from '@jest/globals';
process.env.GEMINI_API_KEY = 'test-key';
const { chatWithTools } = await import('../src/services/gemini.js');

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const bad = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
const models = ok({ models: ['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-3.6-flash-image'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
const call = ok({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_spend', args: {} } }] } }] });
const text = (t) => ok({ candidates: [{ content: { role: 'model', parts: [{ text: t }] } }] });
const args = (runTool) => ({ system: 's', contents: [{ role: 'user', parts: [{ text: 'hi' }] }], declarations: [], runTool });

test('picks the newest flash model, runs the tool, returns the answer', async () => {
  globalThis.fetch = jest.fn().mockResolvedValueOnce(models).mockResolvedValueOnce(call).mockResolvedValueOnce(text('You spent 500.'));
  const runTool = jest.fn(async () => ({ total: 500 }));
  expect(await chatWithTools(args(runTool))).toBe('You spent 500.');
  expect(runTool).toHaveBeenCalledWith('get_spend', {});
  expect(globalThis.fetch.mock.calls[1][0]).toContain('gemini-3.6-flash:generateContent');
  expect(globalThis.fetch.mock.calls[2][1].body).toContain('functionResponse');
});

test('falls back to the next model when one is retired (404)', async () => {
  globalThis.fetch = jest.fn().mockResolvedValueOnce(bad(404, 'models/gemini-3.6-flash is not found')).mockResolvedValueOnce(text('ok'));
  expect(await chatWithTools(args(jest.fn()))).toBe('ok');
  expect(globalThis.fetch.mock.calls[1][0]).toContain('gemini-2.5-flash:generateContent');
});

test('does not retry on a bad API key', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue(bad(403, 'API key not valid'));
  await expect(chatWithTools(args(jest.fn()))).rejects.toThrow('API key not valid');
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
});

describe('Gemini reliability', () => {
  const ok = (text) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) });
  const fail = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
  beforeEach(() => { process.env.GEMINI_API_KEY = 'k'; process.env.GEMINI_RETRY_DELAY_MS = '1'; process.env.GEMINI_TIMEOUT_MS = '50'; process.env.GEMINI_MODEL = 'gemini-test-flash'; });

  test('retries a 503 and then succeeds', async () => {
    const { generateText } = await import('../src/services/gemini.js');
    globalThis.fetch = jest.fn().mockResolvedValueOnce(fail(503, 'overloaded')).mockResolvedValueOnce(ok('fine'));
    expect(await generateText('hi')).toBe('fine');
    expect(globalThis.fetch.mock.calls.filter(([u]) => String(u).includes(':generateContent'))).toHaveLength(2);
  });

  test('does not retry a rejected key', async () => {
    const { generateText } = await import('../src/services/gemini.js');
    globalThis.fetch = jest.fn().mockResolvedValue(fail(403, 'API key not valid'));
    await expect(generateText('hi')).rejects.toThrow(/API key/);
  });

  test('a request that hangs is cut off instead of hanging the chat', async () => {
    const { generateText } = await import('../src/services/gemini.js');
    globalThis.fetch = jest.fn((url, opts) => new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    const started = Date.now();
    await expect(generateText('hi')).rejects.toThrow(/timed out/);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
