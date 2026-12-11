import { describe, expect, test } from 'vitest';
import { validateName } from './validate.js';

describe('validateName (mirrors the server rule)', () => {
  test.each([
    ['', 'Please enter your name'],
    ['   ', 'Please enter your name'],
    [undefined, 'Please enter your name'],
    ['A', 'at least 2 letters'],
    ['12345', 'can only contain letters'],
    ['Asha <b>', 'can only contain letters'],
    ['x'.repeat(61), 'too long'],
  ])('rejects %j', (input, message) => { expect(validateName(input)).toContain(message); });

  test.each(['Asha', 'Asha Rao', "Anne-Marie O'Neil", 'K. S. Ravi', 'ರವಿ ಕುಮಾರ್', 'श्रेया शर्मा', '  Meera  '])('accepts %j', (input) => { expect(validateName(input)).toBe(''); });
});
