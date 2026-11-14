import { TestBed } from '@angular/core/testing';
import { MoneyPipe } from './money.pipe';

describe('MoneyPipe', () => {
  let pipe: MoneyPipe;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    pipe = new MoneyPipe();
  });

  it('should format a positive number as INR', () => {
    const result = pipe.transform(1000);
    expect(result).toContain('1,000');
    expect(result).toContain('₹');
  });

  it('should format with 2 decimal places', () => {
    const result = pipe.transform(500);
    expect(result).toMatch(/500\.00/);
  });

  it('should handle en-IN grouping (lakhs)', () => {
    const result = pipe.transform(100000);
    // en-IN: 1,00,000
    expect(result).toContain('1,00,000');
  });

  it('should return ₹0.00 for null', () => {
    expect(pipe.transform(null)).toBe('₹0.00');
  });

  it('should return ₹0.00 for undefined', () => {
    expect(pipe.transform(undefined)).toBe('₹0.00');
  });

  it('should handle string input', () => {
    const result = pipe.transform('2500.50');
    expect(result).toContain('2,500.50');
  });

  it('should return ₹0.00 for NaN string', () => {
    expect(pipe.transform('not-a-number')).toBe('₹0.00');
  });
});

