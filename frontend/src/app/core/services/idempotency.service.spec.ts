import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { IdempotencyService } from './idempotency.service';

describe('IdempotencyService', () => {
  let service: IdempotencyService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [IdempotencyService],
    });
    service = TestBed.inject(IdempotencyService);
  });

  it('generates a valid UUID v4 key upon initialization', () => {
    const key = service.getKey();
    expect(key).toBeDefined();
    // UUID v4 regex
    expect(key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  it('maintains the same key across multiple getKey calls', () => {
    const k1 = service.getKey();
    const k2 = service.getKey();
    expect(k1).toBe(k2);
  });

  it('renews to a new UUID when renew() is called', () => {
    const original = service.getKey();
    const renewed = service.renew();
    expect(renewed).not.toBe(original);
    expect(service.getKey()).toBe(renewed);
  });
});
