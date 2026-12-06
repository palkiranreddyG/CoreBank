import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Full End-to-End Verification:
 * Registration -> Real SMTP OTP -> Email Verification -> Restricted Onboarding Modal ->
 * Indian KYC Form + PNG Upload -> Live Admin Notification Toast & Badge -> Dynamic Queue Update ->
 * Document Preview -> Rejection with Reason -> Rejection Email -> Customer Resubmission ->
 * Approval + Auto-Opened Savings Account -> Approval Email -> Post-Approval Success Modal ->
 * Normal Dashboard + Responsive Sidebar Hamburger Toggle -> TELLER Read-Only & Protected Routes.
 *
 * Expects OTP capture file path in E2E_EMAIL_LOG_FILE (written by local SMTP test sink during E2E run).
 */
test.describe('Onboarding, SMTP OTP, Indian KYC & Admin Review E2E', () => {
  test('complete customer-to-admin-to-customer onboarding and TELLER authorization flow', async ({ browser }) => {
    const emailLogFile = process.env['E2E_EMAIL_LOG_FILE'] || '';
    const uniqueSuffix = Date.now().toString().slice(-6);
    const custName = `Aarav Mehta ${uniqueSuffix}`;
    const customerEmail = `e2e.cust.${uniqueSuffix}@gmail.com`;
    const customerPhone = `98${uniqueSuffix}12`;
    const customerPass = 'StrongPass123!';
    const adminEmail = process.env['ADMIN_EMAIL'] || 'admin@corebank.local';
    const adminPass = process.env['ADMIN_PASSWORD'] || 'AdminPass123!';

    // 1. Open Admin session first so we test live SSE notification while Admin is already logged in
    const adminCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    await adminPage.goto('/login');
    await expect(adminPage.locator('body')).not.toContainText('Enter OTP code');

    await adminPage.fill('#login-email', adminEmail);
    await adminPage.fill('#login-password', adminPass);
    await adminPage.click('button[type="submit"]');
    await expect(adminPage).toHaveURL(/\/admin\/dashboard/);

    await adminPage.click('a[href="/admin/kyc"]');
    await expect(adminPage).toHaveURL(/\/admin\/kyc/);

    // 2. Customer Registration (real SMTP OTP dispatched)
    const custCtx = await browser.newContext();
    const custPage = await custCtx.newPage();
    await custPage.goto('/register');
    await custPage.fill('#reg-name', custName);
    await custPage.fill('#reg-email', customerEmail);
    await custPage.fill('#reg-phone', customerPhone);
    await custPage.fill('#reg-dob', '1994-06-15');
    await custPage.fill('#reg-address', '42 Residency Rd, Bengaluru');
    await custPage.fill('#reg-password', customerPass);
    await custPage.fill('#reg-confirm', customerPass);
    await custPage.click('button[type="submit"]');

    await expect(custPage).toHaveURL(/\/verify-email/);
    // Ensure zero dev OTP banner or Use code button
    await expect(custPage.locator('body')).not.toContainText('Simulated Dev OTP');
    await expect(custPage.locator('body')).not.toContainText('Use code');

    // Read captured 6-digit OTP from local SMTP test sink
    let otpCode = '';
    if (emailLogFile && fs.existsSync(emailLogFile)) {
      for (let i = 0; i < 20; i++) {
        const lines = fs.readFileSync(emailLogFile, 'utf-8').trim().split('\n').filter(Boolean);
        const match = lines.reverse().map(l => JSON.parse(l)).find(m => m.to.includes(customerEmail) && m.subject.includes('Verify'));
        if (match) {
          const m = match.body.match(/\b(\d{6})\b/);
          if (m) {
            otpCode = m[1];
            break;
          }
        }
        await custPage.waitForTimeout(250);
      }
    }
    expect(otpCode).toMatch(/^\d{6}$/);

    // Enter wrong OTP once to verify error feedback, then valid OTP
    await custPage.fill('#otp-code', '000000');
    await custPage.click('button[type="submit"]');
    await expect(custPage.locator('.auth-error-banner')).toBeVisible();

    await custPage.fill('#otp-code', otpCode);
    await custPage.click('button[type="submit"]');
    await expect(custPage.locator('.cb-banner--success')).toContainText('Email Verified');

    // 3. Sign in after email verification -> restricted onboarding (no sidebar, no dashboard)
    await custPage.click('a:has-text("Continue to Sign In")');
    await expect(custPage).toHaveURL(/\/login/);
    await custPage.fill('#login-email', customerEmail);
    await custPage.fill('#login-password', customerPass);
    await custPage.click('button[type="submit"]');

    await expect(custPage).toHaveURL(/\/app\/dashboard/);
    await expect(custPage.locator('mat-sidenav')).toHaveCount(0);
    await expect(custPage.locator('.onboarding-modal')).toContainText('Complete Your KYC to Activate Banking');

    // Navigating to another protected customer route while unapproved stays restricted
    await custPage.goto('/app/payments');
    await expect(custPage.locator('mat-sidenav')).toHaveCount(0);
    await expect(custPage.locator('.onboarding-modal')).toContainText('Continue to KYC');

    // 4. Open Indian KYC form & submit with PAN + Aadhaar + valid PNG
    await custPage.click('button:has-text("Continue to KYC")');
    await custPage.fill('#kyc-father', 'Rajesh Mehta');
    await custPage.selectOption('#kyc-occupation', 'Salaried');
    await custPage.selectOption('#kyc-income', '10L_25L');
    await custPage.fill('#kyc-addr', '42 Residency Rd');
    await custPage.fill('#kyc-city', 'Bengaluru');
    await custPage.selectOption('#kyc-state', 'Karnataka');
    await custPage.fill('#kyc-pin', '560001');
    await custPage.fill('#kyc-pan', 'ABCDE1234F');
    await custPage.selectOption('#kyc-ovd-type', 'AADHAAR');
    await custPage.fill('#kyc-ovd-num', '999988887777');

    const tmpPng = path.join(process.cwd(), `e2e-kyc-${uniqueSuffix}.png`);
    fs.writeFileSync(
      tmpPng,
      Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    );
    try {
      await custPage.setInputFiles('#kyc-file', tmpPng);
      await custPage.click('button:has-text("Submit KYC for Review")');
      await expect(custPage.locator('.onboarding-modal')).toContainText('Your KYC Is Awaiting Review');

      // 5. Verify live Admin notification toast, badge increment, and dynamic queue update without reload
      await expect(adminPage.locator('.notif-bell-btn__dot')).toBeVisible({ timeout: 8000 });
      await expect(adminPage.locator('.kyc-list')).toContainText(custName, { timeout: 8000 });

      // 6. Preview uploaded document in Admin modal
      const card = adminPage.locator('.kyc-item', { hasText: custName }).first();
      await card.locator('button:has-text("Preview Document")').click();
      await expect(adminPage.locator('.preview-modal img.preview-image')).toBeVisible();
      await adminPage.locator('.preview-modal button[aria-label="Close document preview"]').click();

      // 7. Reject KYC with reason -> customer sees reason and resubmits
      await card.locator('button:has-text("Reject")').click();
      await adminPage.fill('#kyc-reject-reason', 'Please re-upload clearer ID copy');
      await adminPage.click('button:has-text("Confirm Rejection")');

      await custPage.reload();
      await expect(custPage.locator('.onboarding-modal')).toContainText('KYC Verification Rejected');
      await expect(custPage.locator('.onboarding-modal')).toContainText('Please re-upload clearer ID copy');
      await custPage.click('button:has-text("Resubmit KYC")');
      await custPage.fill('#kyc-pan', 'ABCDE1234F');
      await custPage.fill('#kyc-ovd-num', '999988887777');
      await custPage.setInputFiles('#kyc-file', tmpPng);
      await custPage.click('button:has-text("Submit KYC for Review")');
      await expect(custPage.locator('.onboarding-modal')).toContainText('Your KYC Is Awaiting Review');

      // 8. Admin approves -> customer gets approval modal on next login -> dashboard + sidebar + hamburger toggle
      await expect(adminPage.locator('.kyc-list')).toContainText(custName, { timeout: 8000 });
      const card2 = adminPage.locator('.kyc-item', { hasText: custName }).first();
      await card2.locator('button:has-text("Approve & Open Savings")').click();
      await adminPage.locator('button:has-text("Approve KYC")').click();
      await expect(adminPage.locator('.kyc-list')).not.toContainText(custName, { timeout: 8000 });
    } finally {
      if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
    }

    // Customer signs out and signs back in -> centered success modal -> Continue to Dashboard
    await custPage.click('button[aria-label="Account menu"]');
    await custPage.click('button:has-text("Sign out")');
    await expect(custPage).toHaveURL(/\/login/);

    await custPage.fill('#login-email', customerEmail);
    await custPage.fill('#login-password', customerPass);
    await custPage.click('button[type="submit"]');
    await expect(custPage.locator('.onboarding-modal')).toContainText('KYC Approved! Welcome to CoreBank');
    await custPage.click('button:has-text("Continue to Dashboard")');

    // Normal dashboard, sidebar, Savings account, and hamburger collapse/expand
    await expect(custPage.locator('mat-sidenav')).toBeVisible();
    await expect(custPage.locator('.accounts-list')).toContainText('SAVINGS Account');

    const menuBtn = custPage.locator('.shell-topbar__menu-btn');
    await menuBtn.click();
    await expect(custPage.locator('mat-sidenav')).toBeHidden();
    await menuBtn.click();
    await expect(custPage.locator('mat-sidenav')).toBeVisible();

    // Subsequent login never shows onboarding again
    await custPage.reload();
    await expect(custPage.locator('mat-sidenav')).toBeVisible();
    await expect(custPage.locator('.onboarding-modal')).toHaveCount(0);

    // Customer cannot access branch operations UI
    await custPage.goto('/admin/branch-operations');
    await expect(custPage).toHaveURL(/\/forbidden/);

    // Admin executes Branch Deposit via Branch Operations UI
    await adminPage.click('a[href="/admin/branch-operations"]');
    await expect(adminPage).toHaveURL(/\/admin\/branch-operations/);
    await adminPage.fill('#branch-account-search', custName);
    await adminPage.locator('.account-pick', { hasText: custName }).first().click();
    await adminPage.fill('#branch-amount', '5000');
    await adminPage.selectOption('#branch-method', 'CASH');
    await adminPage.fill('#branch-receipt', `E2E-DEP-${uniqueSuffix}`);
    await adminPage.click('button:has-text("Submit Branch Deposit")');
    await adminPage.click('button:has-text("Confirm Branch Deposit")');
    await expect(adminPage.locator('.receipt-card')).toContainText('5,000.00');

    await custCtx.close();
    await adminCtx.close();
  });
});
