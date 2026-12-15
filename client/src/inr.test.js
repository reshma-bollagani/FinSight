import { test, expect } from 'vitest';
import { inr } from './api.js';
test('inr never prints NaN and accepts numeric strings', () => {
  expect(inr('1234.00')).toBe('₹1,234');
  expect(inr(undefined)).toBe('₹0');
  expect(inr(NaN)).toBe('₹0');
  expect(inr(-12350)).toBe('−₹12,350');
  expect(inr(150000)).toBe('₹1,50,000');
});
