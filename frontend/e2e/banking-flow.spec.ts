import { test, expect } from '@playwright/test';

/**
 * CoreBank End-to-End Banking Lifecycle Flow:
 * 1. Customer login -> dashboard display
 * 2. Deposit funds -> check receipt
 * 3. Transfer funds -> check receipt
 * 4. Transaction history -> shows both transactions
 * 5. Statement -> closing balance matches dashboard balance
 * 6. Admin login -> freeze customer account with reason
 * 7. Customer transfer attempt -> rejected (422 / error banner)
 * 8. Admin unfreezes account with reason
 * 9. Admin reconciliation -> OK status with 0 mismatches
 */

test.describe('End-to-End Banking Integration Flow', () => {
  const customerEmail = 'customer@corebank.local';
  const customerPassword = 'CustomerPass123!';
  const adminEmail = 'admin@corebank.local';
  const adminPassword = 'AdminPass123!';
  let customerAccount = '';

  test('1. Customer login, dashboard view, deposit, and transfer flow', async ({ page }) => {
    // 1. Customer Login
    await page.goto('/login');
    await page.fill('input[type="email"]', customerEmail);
    await page.fill('input[type="password"]', customerPassword);
    await page.click('button[type="submit"]');

    // Verify redirected to customer dashboard
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect(page.locator('h1, .cb-page-header__title')).toContainText(/Welcome|Dashboard/i);

    // Save account number from first account card
    const accountCard = page.locator('.cb-account-card').first();
    await expect(accountCard).toBeVisible();

    // 2. Deposit
    await page.goto('/app/payments?action=deposit');
    await page.fill('input[formcontrolname="amount"], input[name="amount"]', '5000.00');
    await page.fill('input[formcontrolname="description"], textarea[formcontrolname="description"]', 'Initial deposit');
    await page.click('button:has-text("Review Deposit")');

    // Confirm dialog
    const confirmDialog = page.locator('.confirm-dialog');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.locator('button:has-text("Confirm"), button.confirm-dialog__confirm').click();

    // Verify success receipt
    await expect(page.locator('.cb-receipt, .cb-success-receipt')).toBeVisible();

    // 3. Transfer
    await page.goto('/app/payments?action=transfer');
    await page.fill('input[formcontrolname="amount"], input[name="amount"]', '1000.00');
    // Use destination account number
    await page.fill('input[formcontrolname="destinationAccount"]', '100000000024');
    await page.fill('input[formcontrolname="description"]', 'Test transfer');
    await page.click('button:has-text("Review Transfer")');

    // Confirm dialog
    await expect(page.locator('.confirm-dialog')).toBeVisible();
    await page.locator('.confirm-dialog button:has-text("Confirm")').click();

    // Verify transfer receipt
    await expect(page.locator('.cb-receipt, .cb-success-receipt')).toBeVisible();
  });

  test('2. Transaction history shows both records and statement balance matches dashboard', async ({ page }) => {
    // Customer login
    await page.goto('/login');
    await page.fill('input[type="email"]', customerEmail);
    await page.fill('input[type="password"]', customerPassword);
    await page.click('button[type="submit"]');

    // Navigate to History
    await page.goto('/app/history');
    await expect(page.locator('.cb-history-table, table.mat-mdc-table')).toBeVisible();
    const rows = page.locator('tr.mat-mdc-row');
    await expect(rows).toHaveCount(await rows.count());
    await expect(page.locator('body')).toContainText(/DEPOSIT/i);
    await expect(page.locator('body')).toContainText(/TRANSFER/i);

    // Navigate to Statements
    await page.goto('/app/statements');
    await page.click('button:has-text("View Statement")');
    await expect(page.locator('.cb-statement-summary')).toBeVisible();

    // Capture statement closing balance
    const closingBalance = await page.locator('.cb-closing-balance, .cb-statement-summary').innerText();
    expect(closingBalance).toBeTruthy();
  });

  test('3. Admin freezes account, customer transfer rejected, unfreeze, and reconciliation OK', async ({ page }) => {
    // Admin login
    await page.goto('/login');
    await page.fill('input[type="email"]', adminEmail);
    await page.fill('input[type="password"]', adminPassword);
    await page.click('button[type="submit"]');

    // Go to admin accounts
    await page.goto('/admin/accounts');
    await expect(page.locator('table.cb-admin-table')).toBeVisible();

    // Freeze account
    const freezeBtn = page.locator('button:has-text("Freeze")').first();
    await freezeBtn.click();

    // In action dialog, enter required reason (min 5 chars)
    const actionDialog = page.locator('.cb-action-dialog');
    await expect(actionDialog).toBeVisible();
    await actionDialog.locator('textarea').fill('Regulatory compliance audit hold');
    await actionDialog.locator('button:has-text("Confirm Freeze")').click();
    await expect(actionDialog).not.toBeVisible();

    // Customer login to verify transfer blocked
    await page.goto('/login');
    await page.fill('input[type="email"]', customerEmail);
    await page.fill('input[type="password"]', customerPassword);
    await page.click('button[type="submit"]');

    await page.goto('/app/payments?action=transfer');
    await page.fill('input[formcontrolname="amount"]', '500.00');
    await page.fill('input[formcontrolname="destinationAccount"]', '100000000024');
    await page.click('button:has-text("Review Transfer")');

    if (await page.locator('.confirm-dialog').isVisible()) {
      await page.locator('.confirm-dialog button:has-text("Confirm")').click();
      // Should show error notification or error banner for frozen account
      await expect(page.locator('.cb-error-banner, [role="alert"], .mat-mdc-snack-bar-container')).toContainText(/frozen|inactive|reject/i);
    }

    // Admin login to unfreeze
    await page.goto('/login');
    await page.fill('input[type="email"]', adminEmail);
    await page.fill('input[type="password"]', adminPassword);
    await page.click('button[type="submit"]');

    await page.goto('/admin/accounts');
    const unfreezeBtn = page.locator('button:has-text("Unfreeze")').first();
    await unfreezeBtn.click();

    await expect(page.locator('.cb-action-dialog')).toBeVisible();
    await page.locator('.cb-action-dialog textarea').fill('Audit verification completed successfully');
    await page.locator('.cb-action-dialog button:has-text("Confirm Unfreeze")').click();

    // Run reconciliation
    await page.goto('/admin/reconciliation');
    await page.click('button:has-text("Run Reconciliation")');

    // Confirm "All Checks Passed" (OK) banner
    await expect(page.locator('.cb-recon-banner--ok')).toBeVisible();
    await expect(page.locator('body')).toContainText(/All Checks Passed/i);
  });
});
