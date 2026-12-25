import { expect, test } from '@playwright/test'

test.describe('SetuKavach Privacy & Support Ops Console', () => {
  test('renders minimal overview with how it works, system status, and starting tasks', async ({ page }) => {
    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: /Keep customer data private/i })
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'System status' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Where to start' })).toBeVisible()
    await expect(page.getByRole('link', { name: /Open Support Queue/i })).toBeVisible()
  })

  test('switches tenants with DemoSwitcher and isolates tickets on /ops', async ({ page }) => {
    await page.goto('/ops')
    await expect(page.getByTestId('ticket-list')).toBeVisible()
    await expect(page.getByTestId('ticket-tkt_acme_101')).toBeVisible()

    // Support agent role should see the policy lock banner on paused Acme ticket
    await expect(page.getByTestId('policy-lock-banner')).toBeVisible()

    // Switch to Kaveri Retail — Separate company (Isolation Test)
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

  test('renders all 6 safety checks on /evals', async ({ page }) => {
    await page.goto('/evals')
    await expect(page.getByTestId('eval-gate-pii_structured_leak_rate')).toBeVisible()
    await expect(page.getByTestId('eval-gate-pii_hinglish_ocr_recall')).toBeVisible()
    await expect(page.getByTestId('eval-gate-prompt_injection_block_rate')).toBeVisible()
    await expect(page.getByTestId('eval-gate-rls_cross_tenant_leaks')).toBeVisible()
    await expect(page.getByTestId('eval-gate-hitl_interrupt_compliance')).toBeVisible()
    await expect(page.getByTestId('eval-gate-gateway_latency_p95_ms')).toBeVisible()
  })

  test('renders Tune Agents studio and updates live preview', async ({ page }) => {
    await page.goto('/agents')
    await expect(page.getByRole('heading', { name: 'Tune Agents' })).toBeVisible()
    await expect(page.getByTestId('agent-live-preview')).toBeVisible()
    await page.getByRole('button', { name: 'Strict compliance' }).click()
    await expect(page.getByTestId('agent-live-preview')).toContainText('Pauses for manager')
  })

  test('renders Rules & Policies, Usage, Appearance, API & Connections, and Account & Team', async ({ page }) => {
    await page.goto('/policies')
    await expect(page.getByRole('heading', { name: 'Rules & Policies' })).toBeVisible()

    await page.goto('/usage')
    await expect(page.getByRole('heading', { name: 'Usage & Quotas' })).toBeVisible()

    await page.goto('/appearance')
    await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible()
    await page.getByTestId('accent-plum').click()

    await page.goto('/integrations')
    await expect(page.getByRole('heading', { name: 'API & Connections' })).toBeVisible()

    await page.goto('/account')
    await expect(page.getByRole('heading', { name: 'Account & Team' })).toBeVisible()
  })

  test('renders privacy-safe activity log confirming zero raw PII on /audit', async ({ page }) => {
    await page.goto('/audit')
    await expect(page.getByText(/Zero raw PII stored/i)).toBeVisible()
    await expect(page.getByRole('table')).toBeVisible()
  })
})
