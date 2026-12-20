import { Page } from '@playwright/test';

/**
 * Records every text that elements matching the selector show from now on, also for a moment while a page loads.
 * Returns the function that reads the texts of the current page.
 */
export async function recordShownTexts(page: Page, selector: string): Promise<() => Promise<Set<string>>> {
  await page.addInitScript((selector) => {
    const shown: string[] = [];
    Object.assign(window, { shown });
    new MutationObserver(() => {
      for (const element of document.querySelectorAll(selector)) shown.push(element.textContent.trim());
    }).observe(document, { childList: true, characterData: true, subtree: true });
  }, selector);
  return async () => new Set(await page.evaluate(() => (window as unknown as { shown: string[] }).shown));
}
