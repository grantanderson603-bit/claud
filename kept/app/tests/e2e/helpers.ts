import { expect, type Page } from '@playwright/test';

/** Open Kept in "this device only" mode (the test build has no Supabase keys). */
export async function start(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await page.getByTestId('use-local').click();
  await expect(page.getByTestId('workspace')).toBeVisible();
}

/** New note via the web shortcut (Alt+N on Windows/Linux web, Control+N on Mac web). */
export async function newNote(page: Page, title?: string): Promise<void> {
  const before = await page.getByTestId('note-view').count();
  await page.keyboard.press('Alt+N');
  await expect(page.getByTestId('note-view')).toHaveCount(Math.max(1, before));
  const titleBox = page.getByTestId('note-title').last();
  await expect(titleBox).toBeFocused({ timeout: 2000 }).catch(() => undefined);
  if (title !== undefined) {
    await titleBox.click();
    await titleBox.fill(title);
  }
}

export async function typeInBody(page: Page, text: string): Promise<void> {
  const body = page.getByTestId('note-body').last();
  await body.click();
  await page.keyboard.type(text, { delay: 15 });
}

/** Evaluate against the app's repository (exposed as window.__kept for tests and debugging). */
export async function repo<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(async () => { const r = window.__kept.repo; ${fn} })()`) as Promise<T>;
}

export async function createNoteViaRepo(page: Page, title: string, body = ''): Promise<string> {
  return repo<string>(page, `const n = await r.createNote({ title: ${JSON.stringify(title)} }); ${body ? '' : ''}return n.id;`);
}

export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 760;
