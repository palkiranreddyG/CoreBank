import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class IdempotencyService {
  private readonly _key = signal<string>(crypto.randomUUID());

  readonly key = this._key.asReadonly();

  getKey(): string {
    return this._key();
  }

  /** Reset the idempotency key (called after successful state-mutating requests) */
  renew(): string {
    const next = crypto.randomUUID();
    this._key.set(next);
    return next;
  }
}
