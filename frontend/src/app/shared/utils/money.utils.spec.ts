import { describe, it, expect } from 'vitest';
import { parseToPaise, validatePaymentAmount } from './money.utils';

describe('money.utils', () => {
  describe('parseToPaise', () => {
    it('accurately parses decimal currency to integer paise', () => {
      expect(parseToPaise('100.50')).toBe(10050);
      expect(parseToPaise('100')).toBe(10000);
      expect(parseToPaise('0.05')).toBe(5);
      expect(parseToPaise('200000.00')).toBe(20000000);
    });

    it('returns null on invalid formats', () => {
      expect(parseToPaise('100.555')).toBeNull(); // More than 2 decimals
      expect(parseToPaise('abc')).toBeNull();
      expect(parseToPaise('')).toBeNull();
      expect(parseToPaise(null)).toBeNull();
    });
  });

  describe('validatePaymentAmount', () => {
    it('accepts valid amounts within limits', () => {
      const res = validatePaymentAmount('1500.75');
      expect(res.valid).toBe(true);
      expect(res.amountNumber).toBe(1500.75);
    });

    it('rejects amounts <= 0', () => {
      expect(validatePaymentAmount('0').valid).toBe(false);
      expect(validatePaymentAmount('0.00').valid).toBe(false);
    });

    it('rejects amounts with more than 2 decimal places', () => {
      const res = validatePaymentAmount('10.999');
      expect(res.valid).toBe(false);
      expect(res.error).toContain('up to 2 decimal places');
    });

    it('rejects amounts exceeding 200,000 INR limit', () => {
      const res = validatePaymentAmount('200000.01');
      expect(res.valid).toBe(false);
      expect(res.error).toContain('₹2,00,000.00');
    });
  });
});
