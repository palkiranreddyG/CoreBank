import { Pipe, PipeTransform } from '@angular/core';

/**
 * MaskedAccountPipe — masks account number showing only last 4 digits.
 * Usage: {{ '123456789012' | maskedAccount }}  → ••••••••8012
 * Usage: {{ '123456789012' | maskedAccount:true }}  → **** **** **** 8012
 */
@Pipe({
  name: 'maskedAccount',
  standalone: true,
  pure: true,
})
export class MaskedAccountPipe implements PipeTransform {
  transform(value: string | null | undefined, spaced = false): string {
    if (!value) {
      return '••••••••••••';
    }
    const str = value.toString().replace(/\s/g, '');
    const last4 = str.slice(-4);
    if (spaced) {
      return `**** **** **** ${last4}`;
    }
    const masked = '•'.repeat(Math.max(0, str.length - 4));
    return `${masked}${last4}`;
  }
}

