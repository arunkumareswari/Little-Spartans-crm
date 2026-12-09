// Admin sign-in, every admin screen, refresh and sign-out, against the real API and database.
import { expect, test } from '@playwright/test';

const EMAIL = process.env.E2E_ADMIN_EMAIL;
const PASSWORD = process.env.E2E_ADMIN_PASSWORD;
test.skip(!EMAIL || !PASSWORD, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

// Admin sidebar screens (Sidebar.jsx `view` ids).
const ADMIN_VIEWS = ['dashboard', 'enquiries', 'demos', 'people', 'programs', 'attendance_compensation', 'fees_payments', 'equipment', 'access_management', 'communication', 'reports_settings', 'settings'];

/** Console errors and uncaught exceptions; a 401 from the logged-out session check is expected. */
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/status of 401/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

// Diagnostics for CI-only failures: every in-page URL change (with the portal/view keys and the calling code)
// and the page's console, so a failure message shows who changed the screen.
test.beforeEach(async ({ page }) => {
  page.__consoleLog = [];
  page.on('console', (m) => page.__consoleLog.push(`${m.type()}: ${m.text().slice(0, 160)}`));
  await page.addInitScript(() => {
    window.__navLog = [];
    for (const name of ['replaceState', 'pushState']) {
      const original = history[name].bind(history);
      history[name] = (state, title, url) => {
        window.__navLog.push({
          call: name,
          url: String(url),
          at: Math.round(performance.now()),
          portal: localStorage.getItem('little_spartans_current_portal'),
          view: localStorage.getItem('little_spartans_current_view'),
          stack: new Error().stack.split('\n').slice(2, 8).map((l) => l.trim()),
        });
        return original(state, title, url);
      };
    }
  });
});

async function signIn(page) {
  await page.goto('/');
  await page.getByPlaceholder('Enter your email or mobile number').fill(EMAIL);
  await page.getByPlaceholder('Enter your password').fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await expect(page.locator('aside').first()).toBeVisible();
  // The welcome quote opens once a day per user, a moment after sign-in. isVisible() does not wait, so wait for it;
  // left open, its aria-modal hides the page from role queries.
  await page.getByRole('button', { name: /Continue to Dashboard/ }).click({ timeout: 10_000 }).catch(() => {});
}

/** What the page shows right now, added to a failure message so a CI failure can be read on the run page. */
async function pageState(page) {
  const state = await page.evaluate(() => ({
    url: location.href,
    headings: [...document.querySelectorAll('h1, h2')].map((h) => h.textContent.trim()).slice(0, 6),
    dialogs: [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].map((d) => d.textContent.trim().slice(0, 80)),
    text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
    storageKeys: Object.keys(localStorage),
    portal: localStorage.getItem('little_spartans_current_portal'),
    view: localStorage.getItem('little_spartans_current_view'),
    sinceLoadMs: Math.round(performance.now()),
    navLog: window.__navLog || [],
  }));
  state.console = (page.__consoleLog || []).slice(-15);
  return JSON.stringify(state, null, 1);
}

/** Waits for a screen heading; on failure the message carries the page state. */
async function expectHeading(page, name) {
  try {
    await expect(page.getByRole('heading', { name })).toBeVisible({ timeout: 10_000 });
  } catch (e) {
    e.message += `\nPage state: ${await pageState(page)}`;
    throw e;
  }
}

const storedText = (page) => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))));

test('a wrong password is refused and nobody is signed in', async ({ page }) => {
  await page.goto('/');
  await page.getByPlaceholder('Enter your email or mobile number').fill(EMAIL);
  await page.getByPlaceholder('Enter your password').fill(`${PASSWORD}-wrong`);
  await page.locator('button[type="submit"]').first().click();
  await expect(page.getByPlaceholder('Enter your password')).toBeVisible();
  await expect(page.locator('aside')).toHaveCount(0);
  expect(await page.evaluate(async () => (await fetch('/api/v1/auth/me')).status)).toBe(401);
});

test('every admin screen opens without errors, on desktop and phone width', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page);
  for (const view of ADMIN_VIEWS) {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(`/?view=${view}`);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main').first(), `${view} @${width}`).not.toBeEmpty();
      // The screen asked for is the one shown (a reset would rewrite ?view= to dashboard).
      expect(new URL(page.url()).searchParams.get('view'), `${view} @${width}: screen changed by itself`).toBe(view);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${view} @${width}: page wider than the screen`).toBeLessThanOrEqual(2);
    }
  }
  expect(errors).toEqual([]);
});

test('a refresh keeps the session and the screen; no personal data is kept in the browser', async ({ page }) => {
  await signIn(page);
  await page.goto('/?view=people');
  await expectHeading(page, 'Kids Management');
  await page.reload();
  await expectHeading(page, 'Kids Management');
  await expect(page.getByRole('button', { name: /Continue to Dashboard/ })).toHaveCount(0);
  const stored = await storedText(page);
  expect(stored).not.toContain(EMAIL);
  expect(stored).not.toMatch(/"email"|"phone"|fullName/);
});

test('sign-out ends the server session and leaves nothing personal behind', async ({ page }) => {
  await signIn(page);
  const aside = page.locator('aside').first();
  await aside.hover();
  await aside.locator('.profile-section-container [title]').first().click();
  // Sign-out reloads the page (no memory or query cache survives): wait for that load.
  await Promise.all([page.waitForEvent('load'), page.getByText(/^Sign out$/i).first().click()]);
  await expect(page.getByPlaceholder('Enter your password')).toBeVisible();
  expect(await page.evaluate(async () => (await fetch('/api/v1/auth/me')).status)).toBe(401);
  expect(await storedText(page)).not.toContain(EMAIL);
});
