import { describe, it, expect } from 'vitest';
import { validateLuhn } from './luhn.validator';

describe('validateLuhn', () => {
  it('validates 12-digit numbers with correct check digit', () => {
    // 000000000018 -> payload 00000000001, check digit 8
    expect(validateLuhn('000000000018')).toBe(true);
    // 100000000016 -> payload 10000000001, check digit 6
    expect(validateLuhn('100000000016')).toBe(true);
    // 100000000024 -> payload 10000000002, check digit 4
    expect(validateLuhn('100000000024')).toBe(true);
  });

  it('rejects numbers with incorrect check digit', () => {
    expect(validateLuhn('000000000019')).toBe(false);
    expect(validateLuhn('100000000015')).toBe(false);
    expect(validateLuhn('100000000023')).toBe(false);
  });

  it('rejects invalid lengths or non-numeric inputs', () => {
    expect(validateLuhn('12345')).toBe(false);
    expect(validateLuhn('1234567890123')).toBe(false);
    expect(validateLuhn('10000000001A')).toBe(false);
    expect(validateLuhn('')).toBe(false);
    expect(validateLuhn(null)).toBe(false);
    expect(validateLuhn(undefined)).toBe(false);
  });
});
