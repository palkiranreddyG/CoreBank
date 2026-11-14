import { Pipe, PipeTransform } from '@angular/core';

/**
 * MoneyPipe — formats a number as Indian Rupees (INR).
 * - en-IN locale grouping (1,00,000.00)
 * - Always 2 decimal places
 * - Tabular-numeral friendly output
 * Usage: {{ amount | money }}  → ₹1,00,000.00
 */
@Pipe({
  name: 'money',
  standalone: true,
  pure: true,
})
export class MoneyPipe implements PipeTransform {
  private readonly formatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  transform(value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === '') {
      return '₹0.00';
    }
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) {
      return '₹0.00';
    }
    return this.formatter.format(num);
  }
}

