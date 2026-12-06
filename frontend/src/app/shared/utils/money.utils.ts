/**
 * Decimal-safe money parsing and validation for Indian Rupees (INR).
 * Avoids IEEE 754 floating point inaccuracies by handling numbers as integer paise.
 */
export function parseToPaise(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  const s = String(val).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const parts = s.split('.');
  const whole = parseInt(parts[0], 10);
  const frac = parts[1] ? parts[1].padEnd(2, '0').slice(0, 2) : '00';
  return whole * 100 + parseInt(frac, 10);
}

export function validatePaymentAmount(val: string | number | null | undefined): {
  valid: boolean;
  error?: string;
  amountNumber?: number;
} {
  if (val === null || val === undefined || String(val).trim() === '') {
    return { valid: false, error: 'Amount is required' };
  }
  const s = String(val).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    return { valid: false, error: 'Enter a valid amount with up to 2 decimal places' };
  }
  const paise = parseToPaise(s);
  if (paise === null || paise <= 0) {
    return { valid: false, error: 'Amount must be greater than zero' };
  }
  const maxPaise = 200000 * 100;
  if (paise > maxPaise) {
    return { valid: false, error: 'Amount cannot exceed ₹2,00,000.00' };
  }
  return { valid: true, amountNumber: Number(s) };
}

/**
 * Normalizes backend transaction direction strings ('CREDIT' / 'CR' vs 'DEBIT' / 'DR').
 */
export function isCreditDirection(direction: string | null | undefined): boolean {
  if (!direction) return false;
  const norm = direction.trim().toUpperCase();
  return norm === 'CREDIT' || norm === 'CR';
}
