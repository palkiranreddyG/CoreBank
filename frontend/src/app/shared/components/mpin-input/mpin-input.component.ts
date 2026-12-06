import {
  Component,
  ChangeDetectionStrategy,
  forwardRef,
  input,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

/**
 * MpinInputComponent — accessible 6-digit masked MPIN entry control.
 */
@Component({
  selector: 'app-mpin-input',
  standalone: true,
  imports: [MatIconModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => MpinInputComponent),
      multi: true,
    },
  ],
  template: `
    <div class="mpin-field">
      <label class="cb-label" [for]="inputId()">
        {{ label() }}
        @if (required()) {
          <span class="required-indicator" aria-hidden="true">*</span>
        }
      </label>

      <div class="mpin-input-wrap">
        <input
          [id]="inputId()"
          [type]="revealed() ? 'text' : 'password'"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          pattern="[0-9]{6}"
          class="cb-input cb-mono mpin-input"
          [class.cb-input--invalid]="!!error()"
          [value]="value()"
          [disabled]="disabled()"
          [placeholder]="placeholder()"
          [attr.aria-invalid]="!!error()"
          [attr.aria-describedby]="error() ? inputId() + '-err' : inputId() + '-hint'"
          (input)="onInput($event)"
          (blur)="onTouched()" />

        <button
          type="button"
          class="cb-icon-btn mpin-toggle"
          (click)="toggleReveal()"
          [disabled]="disabled()"
          [attr.aria-label]="revealed() ? 'Hide MPIN digits' : 'Show MPIN digits'"
          [attr.aria-pressed]="revealed()">
          <mat-icon aria-hidden="true">{{ revealed() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
      </div>

      <div class="mpin-dots" aria-hidden="true">
        @for (slot of slots; track slot) {
          <span
            class="mpin-dot"
            [class.mpin-dot--filled]="slot < value().length"
            [class.mpin-dot--error]="!!error()"></span>
        }
      </div>

      @if (error()) {
        <p class="cb-error-text" [id]="inputId() + '-err'" role="alert">{{ error() }}</p>
      } @else if (hint()) {
        <p class="cb-hint" [id]="inputId() + '-hint'">{{ hint() }}</p>
      }
    </div>
  `,
  styles: [`
    .mpin-field { display: flex; flex-direction: column; gap: 6px; }
    .mpin-input-wrap { display: flex; gap: 8px; align-items: center; }
    .mpin-input {
      flex: 1;
      letter-spacing: 0.4em;
      font-size: 18px;
      font-weight: 600;
      text-align: center;
    }
    .mpin-toggle { flex-shrink: 0; }
    .mpin-dots { display: flex; gap: 8px; padding-top: 2px; }
    .mpin-dot {
      flex: 1;
      height: 3px;
      border-radius: var(--cb-radius-full);
      background: var(--cb-border);
      transition: background-color var(--cb-transition);
      &--filled { background: var(--cb-primary); }
      &--error { background: var(--cb-error); }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MpinInputComponent implements ControlValueAccessor {
  readonly label = input<string>('6-Digit Transaction MPIN');
  readonly inputId = input<string>('cb-mpin-input');
  readonly hint = input<string>('Enter your 6-digit numeric MPIN.');
  readonly error = input<string>('');
  readonly placeholder = input<string>('••••••');
  readonly required = input<boolean>(true);

  readonly slots = [0, 1, 2, 3, 4, 5];
  readonly value = signal('');
  readonly disabled = signal(false);
  readonly revealed = signal(false);

  private onChange: (v: string) => void = () => {};
  onTouched: () => void = () => {};

  writeValue(val: string | null): void {
    this.value.set(this.sanitize(val ?? ''));
  }

  registerOnChange(fn: (v: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  onInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const clean = this.sanitize(el.value);
    if (el.value !== clean) {
      el.value = clean;
    }
    this.value.set(clean);
    this.onChange(clean);
  }

  toggleReveal(): void {
    this.revealed.update(v => !v);
  }

  private sanitize(raw: string): string {
    return raw.replace(/\D/g, '').slice(0, 6);
  }
}
