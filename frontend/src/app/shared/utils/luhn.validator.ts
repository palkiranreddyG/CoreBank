/**
 * Validates a 12-digit account number using the standard Luhn algorithm,
 * matching backend com.corebank.account.LuhnUtils.validateLuhn.
 */
export function validateLuhn(accountNumber: string | null | undefined): boolean {
  if (!accountNumber || accountNumber.length !== 12 || !/^[0-9]{12}$/.test(accountNumber)) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    let digit = parseInt(accountNumber.charAt(11 - i), 10);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
  }
  return sum % 10 === 0;
}
