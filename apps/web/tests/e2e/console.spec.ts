import { expect, test } from '@playwright/test'

test.describe('LLMPad B2B AI Security & Ops Console', () => {
  test('renders overview with service health and headline eval KPIs', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Zero-leak Indian AI Gateway/i })).toBeVisible()
    await expect(page.getByText('Service Health')).toBeVisible()
    await expect(page.getByText('Headline Eval Gates')).toBeVisible()
    await expect(page.getByRole('link', { name: /Open Ops Console/i })).toBeVisible()
  })

  test('switches tenants with DemoSwitcher and isolates tickets on /ops', async ({ page }) => {
    await page.goto('/ops')
    await expect(page.getByTestId('ticket-list')).toBeVisible()
    await expect(page.getByTestId('ticket-tkt_acme_101')).toBeVisible()

    // Read-Only Agent role should see the policy lock banner on interrupted Acme ticket
    await expect(page.getByTestId('policy-lock-banner')).toBeVisible()

    // Switch to Kaveri Retail — Tenant B (Isolation Test)
    await page.getByTestId('demo-switcher-trigger').click()
    await page.getByTestId('demo-profile-kaveri-approver').click()

    await expect(page.getByTestId('ticket-tkt_kaveri_201')).toBeVisible()
    await expect(page.getByTestId('ticket-tkt_acme_101')).toHaveCount(0)
  })

  test('runs one-click DPDP redaction sample on /sandbox', async ({ page }) => {
    await page.goto('/sandbox')
    await page.getByTestId('sample-hinglish-refund').click()
    await expect(page.getByTestId('redacted-output')).toBeVisible()
    await expect(page.getByTestId('redacted-output')).toContainText('[PII_AADHAAR_')
    await expect(page.getByTestId('redacted-output')).toContainText('[PII_UPI_')
  })

  test('renders all 6 eval gates on /evals', async ({ page }) => {
    await page.goto('/evals')
    await expect(page.getByTestId('eval-gate-pii_structured_leak_rate')).toBeVisible()
    await expect(page.getByTestId('eval-gate-pii_hinglish_ocr_recall')).toBeVisible()
    await expect(page.getByTestId('eval-gate-prompt_injection_block_rate')).toBeVisible()
    await expect(page.getByTestId('eval-gate-rls_cross_tenant_leaks')).toBeVisible()
    await expect(page.getByTestId('eval-gate-hitl_interrupt_compliance')).toBeVisible()
    await expect(page.getByTestId('eval-gate-gateway_latency_p95_ms')).toBeVisible()
  })

  test('renders metadata-only audit log confirming zero raw PII on /audit', async ({ page }) => {
    await page.goto('/audit')
    await expect(page.getByText(/Zero Raw PII Stored/i)).toBeVisible()
    await expect(page.getByRole('table')).toBeVisible()
  })
})
