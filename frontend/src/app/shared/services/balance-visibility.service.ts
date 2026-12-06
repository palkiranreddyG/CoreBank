import { Injectable, signal } from '@angular/core';

/**
 * In-memory balance visibility state (never persisted to web storage).
 */
@Injectable({ providedIn: 'root' })
export class BalanceVisibilityService {
  private readonly _hidden = signal(false);
  readonly hidden = this._hidden.asReadonly();

  toggle(): void {
    this._hidden.update(v => !v);
  }

  setHidden(value: boolean): void {
    this._hidden.set(value);
  }
}
