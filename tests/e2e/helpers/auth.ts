import { expect, type Page } from "@playwright/test";

export const PROVISIONAL_REMINDER_DISABLED_KEY = "mediflow:provisional-reminder:disabled";

/**
 * Suppresses the once-per-session provisional completion reminder modal in Playwright
 * so fresh browser contexts are not blocked by items/doctors created in earlier tests.
 */
export async function disableStartupProvisionalReminder(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    try {
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Ignore if sessionStorage is unavailable
    }
  }, PROVISIONAL_REMINDER_DISABLED_KEY);
}

/**
 * Logs in as the seeded Apollo Pharmacy admin (`admin@apollo.com`) and waits for `/dashboard`.
 * Disables the startup provisional completion reminder unless `enableProvisionalReminder` is true.
 */
export async function loginAsSeededAdmin(
  page: Page,
  opts: { enableProvisionalReminder?: boolean } = {},
): Promise<void> {
  if (!opts.enableProvisionalReminder) {
    await disableStartupProvisionalReminder(page);
  }

  await page.goto("/login");
  await expect(page).toHaveTitle(/MediFlow/i);

  await page.fill('input[name="email"]', "admin@apollo.com");
  await page.fill('input[name="password"]', "admin123");
  await page.getByRole("button", { name: /sign in/i }).click();

  await page.waitForURL("**/dashboard**", { timeout: 15000 });
  await expect(page.locator("body")).toBeVisible();
}
