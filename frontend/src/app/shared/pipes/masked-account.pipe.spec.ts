import { MaskedAccountPipe } from './masked-account.pipe';

describe('MaskedAccountPipe', () => {
  let pipe: MaskedAccountPipe;

  beforeEach(() => {
    pipe = new MaskedAccountPipe();
  });

  it('should show only last 4 digits', () => {
    const result = pipe.transform('123456789012');
    expect(result).toContain('9012');
    expect(result).not.toContain('1234');
  });

  it('should mask leading digits with bullet characters', () => {
    const result = pipe.transform('123456789012');
    expect(result.startsWith('••••••••')).toBe(true);
  });

  it('should return spaced format when spaced=true', () => {
    const result = pipe.transform('123456789012', true);
    expect(result).toBe('**** **** **** 9012');
  });

  it('should handle null gracefully', () => {
    expect(pipe.transform(null)).toBe('••••••••••••');
  });

  it('should handle undefined gracefully', () => {
    expect(pipe.transform(undefined)).toBe('••••••••••••');
  });

  it('should handle short account numbers', () => {
    const result = pipe.transform('1234');
    expect(result).toBe('1234');
  });
});

