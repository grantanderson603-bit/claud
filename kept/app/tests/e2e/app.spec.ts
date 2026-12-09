import { expect, test, type Page } from '@playwright/test';
import { createNoteViaRepo, isMobile, newNote, repo, start, typeInBody } from './helpers';

test('setup screen names the missing environment variables', async ({ page }) => {
  await page.goto('/');
  const setup = page.getByTestId('setup-screen');
  await expect(setup).toBeVisible();
  await expect(setup).toContainText('NEXT_PUBLIC_SUPABASE_URL');
  await expect(setup).toContainText('NEXT_PUBLIC_SUPABASE_ANON_KEY');
});

test.describe('signed-in app (this device only)', () => {
  test.beforeEach(async ({ page }) => start(page));

  async function organizeInto(page: Page, names: string[]) {
    await page.getByTestId('organize-button').click();
    const input = page.getByTestId('organize-input');
    for (const name of names) {
      await input.fill(name);
      await page.keyboard.press('Enter');
    }
    await page.getByRole('button', { name: 'Done' }).click();
  }

  test('Accept: a note added to two collections appears in both; removing from one leaves the other', async ({ page }) => {
    await newNote(page, 'Shared note');
    await organizeInto(page, ['Work', 'Ideas']);
    await expect(page.getByTestId('note-collection-chip')).toHaveCount(2);

    // Open each collection page from the chip and check the note is listed.
    for (const name of ['Work', 'Ideas']) {
      await page.getByTestId('note-collection-chip').filter({ hasText: name }).getByRole('button', { name: `# ${name}` }).click();
      await expect(page.getByTestId('collection-view').getByTestId('note-row').filter({ hasText: 'Shared note' })).toHaveCount(1);
      await page.getByRole('tab', { name: /Shared note/ }).first().click();
    }
    await page.getByRole('button', { name: 'Remove from Work' }).click();
    await expect(page.getByTestId('note-collection-chip')).toHaveCount(1);
    await expect(page.getByTestId('note-collection-chip')).toContainText('Ideas');
    const counts = await repo<Record<string, number>>(page, `const c = await r.noteCountByCollection(); const cols = await r.listCollections(); return Object.fromEntries(cols.map(x => [x.name, c[x.id] ?? 0]));`);
    expect(counts).toEqual({ Ideas: 1, Work: 0 });
  });

  test('Accept: pin order persists after reload', async ({ page }) => {
    test.skip(isMobile(page), 'Sidebar drag-and-drop is a desktop feature (pin order is read-only on iPhone in the reference).');
    for (const t of ['Alpha', 'Beta', 'Gamma']) {
      const id = await createNoteViaRepo(page, t);
      await repo(page, `await r.setPinned('note', ${JSON.stringify(id)}, true); return null;`);
    }
    const items = page.getByTestId('pinned-item');
    await expect(items).toHaveText([/Alpha/, /Beta/, /Gamma/]);
    // Drag Gamma above Alpha.
    await items.nth(2).dragTo(items.nth(0));
    await expect(items).toHaveText([/Gamma/, /Alpha/, /Beta/]);
    await page.reload();
    await expect(page.getByTestId('pinned-item')).toHaveText([/Gamma/, /Alpha/, /Beta/]);
    // Cmd+Ctrl+1 / Ctrl+Shift+1 opens pinned item 1.
    await page.keyboard.press('Control+Shift+1');
    await expect(page.getByTestId('note-title')).toHaveValue('Gamma');
  });

  test('pin and unpin from the note toolbar', async ({ page }) => {
    await newNote(page, 'Pin me');
    await page.getByTestId('pin-note').click();
    await expect.poll(() => repo<number>(page, `return (await r.listPinned()).length;`)).toBe(1);
    await page.keyboard.press('Control+Shift+P');
    await expect.poll(() => repo<number>(page, `return (await r.listPinned()).length;`)).toBe(0);
  });

  test('Accept: open A, Cmd+Click B → two panes; reload restores the tabs', async ({ page }) => {
    await createNoteViaRepo(page, 'Note A');
    await createNoteViaRepo(page, 'Note B');
    const rows = page.getByTestId('pane-0').getByTestId('note-row');
    await rows.filter({ hasText: 'Note A' }).click();
    await expect(page.getByTestId('pane-0').getByTestId('note-title')).toHaveValue('Note A');
    await page.getByTestId('pane-0').getByRole('tab', { name: /Home/ }).click();
    await rows.filter({ hasText: 'Note B' }).click({ modifiers: ['ControlOrMeta'] });
    await expect(page.getByTestId('pane-1')).toBeVisible();
    await expect(page.getByTestId('pane-1').getByTestId('note-title')).toHaveValue('Note B');
    await page.reload();
    await expect(page.getByTestId('pane-1')).toBeVisible();
    await expect(page.getByTestId('pane-0').getByRole('tab', { name: /Note A/ })).toBeVisible();
    await expect(page.getByTestId('pane-1').getByTestId('note-title')).toHaveValue('Note B');
    // Closing all tabs in the second pane removes it.
    await page.getByTestId('pane-1').getByRole('button', { name: 'Close pane' }).click();
    await expect(page.getByTestId('pane-1')).toHaveCount(0);
  });

  test('tabs: Ctrl+. creates a second pane, Ctrl+Alt+T moves the note across', async ({ page }) => {
    await newNote(page, 'Mover');
    await page.keyboard.press('Control+Alt+T');
    await expect(page.getByTestId('pane-1').getByTestId('note-title')).toHaveValue('Mover');
    await page.getByTestId('pane-1').getByTestId('note-title').click();
    await page.keyboard.press('Control+.');
    await page.keyboard.press('Alt+W'); // closes the active tab (Home in the main pane can't close)
    await expect(page.getByTestId('pane-0').getByRole('tab', { name: /Home/ })).toBeVisible();
  });

  test('version history: inline diff and restore keeps the current text in history', async ({ page }) => {
    await newNote(page, 'Versioned');
    await typeInBody(page, 'first draft text');
    await page.getByTestId('note-title').click(); // blur saves a version
    await expect.poll(() => repo<number>(page, `return (await r.listVersions((await r.listNotes())[0].id)).length;`)).toBeGreaterThan(0);
    await page.getByTestId('note-body').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' plus second edit', { delay: 5 });
    await page.getByTestId('note-title').click();
    await expect.poll(() => repo<number>(page, `return (await r.listVersions((await r.listNotes())[0].id)).length;`)).toBeGreaterThan(1);

    await page.getByTestId('note-menu').click();
    await page.getByTestId('menu-version-history').click();
    const list = page.getByTestId('version-history');
    await expect(list).toBeVisible();
    // Versions are newest first; pick the one holding just the first draft.
    const idx = await repo<number>(page, `return (await r.listVersions((await r.listNotes())[0].id)).findIndex(v => v.content_md.trim() === 'first draft text');`);
    expect(idx).toBeGreaterThanOrEqual(0);
    await list.locator('.version-item').nth(idx).click();
    await expect(list.locator('.version-item.active')).toContainText('Viewing');
    const diff = page.getByTestId('version-diff');
    await expect(diff.locator('del.diff-removed')).toContainText('second edit');
    await expect(diff.locator('del.diff-removed')).toHaveCSS('color', 'rgb(192, 53, 43)');
    await page.getByTestId('restore-version').click();
    await expect(page.getByTestId('note-body')).toHaveText('first draft text');
    const versions = await repo<string[]>(page, `return (await r.listVersions((await r.listNotes())[0].id)).map(v => v.content_md);`);
    expect(versions.some((v) => v.includes('second edit'))).toBe(true);
  });

  test('templates: {{date}} and {{name}} fill in, from "Start with template"', async ({ page }) => {
    await newNote(page, '');
    await page.getByTestId('start-with-template').click();
    await page.getByTestId('template-picker').getByRole('button', { name: '1:1' }).click();
    await page.getByTestId('prompt-input').fill('Sam');
    await page.getByTestId('prompt-ok').click();
    const year = String(new Date().getFullYear());
    await expect(page.getByTestId('note-body').locator('h2').first()).toContainText('1:1 with Sam');
    await expect(page.getByTestId('note-body').locator('h2').first()).toContainText(year);
    await expect(page.getByTestId('note-body')).not.toContainText('{{');
  });

  test('templates page lists the starter templates', async ({ page }) => {
    await page.keyboard.press('Control+,');
    await expect(page.getByTestId('settings-view')).toBeVisible();
    const names = await repo<string[]>(page, `return (await r.listTemplates()).map(t => t.name);`);
    expect(names.sort()).toEqual(['1:1', 'Bug report', 'Daily journal', 'Interview', 'Meeting notes', 'Project brief', 'Sales call', 'Weekly plan']);
  });

  test('search: Ctrl+K typeahead on titles, Enter opens full results with keyword matches', async ({ page }) => {
    await repo(page, `
      await r.createNote({ title: 'Quarterly goals' });
      await r.createNote({ title: 'Groceries', content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'remember the quarterly budget' }] }] } });
      return null;`);
    await page.keyboard.press('Control+K');
    await page.getByTestId('search-palette-input').fill('quart');
    const typeahead = page.getByTestId('search-typeahead');
    await expect(typeahead.getByRole('option', { name: /Quarterly goals/ })).toBeVisible();
    await expect(typeahead.getByRole('option', { name: /Groceries/ })).toHaveCount(0); // titles only
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('search-view')).toBeVisible();
    await expect(page.getByTestId('results-count')).toHaveText(/2 results/);
    await expect(page.getByTestId('search-view').locator('mark').first()).toHaveText(/quart/i);
  });

  test('trash: move, restore, and bulk delete with keyboard selection', async ({ page }) => {
    await createNoteViaRepo(page, 'Keep me');
    await createNoteViaRepo(page, 'Bin me');
    await createNoteViaRepo(page, 'Bin me too');
    const pane = page.getByTestId('pane-0');
    await pane.getByTestId('note-row').filter({ hasText: 'Bin me too' }).getByTestId('row-check').click();
    await pane.getByTestId('note-row').filter({ hasText: /^Bin me(?! too)/ }).getByTestId('row-check').click();
    await expect(page.getByTestId('bulk-bar')).toContainText('2 selected');
    await page.getByTestId('bulk-trash').click();
    await expect(pane.getByTestId('note-row')).toHaveCount(1);
    const trashed = await repo<number>(page, `return (await r.listTrash()).notes.length;`);
    expect(trashed).toBe(2);
    await repo(page, `const t = (await r.listTrash()).notes; await r.restoreNotes([t[0].id]); return null;`);
    await expect(pane.getByTestId('note-row')).toHaveCount(2);
  });

  test('notes list keyboard: J/K move, X selects, Ctrl+Shift+Backspace trashes', async ({ page }) => {
    await createNoteViaRepo(page, 'One');
    await createNoteViaRepo(page, 'Two');
    await page.getByTestId('pane-0').locator('.list-header h1').click();
    await page.keyboard.press('j');
    await page.keyboard.press('x');
    await expect(page.getByTestId('bulk-bar')).toContainText('1 selected');
    await page.keyboard.press('Control+Shift+Backspace');
    await expect(page.getByTestId('pane-0').getByTestId('note-row')).toHaveCount(1);
  });

  test('trash auto-deletes items older than 30 days on load', async ({ page }) => {
    await repo(page, `
      const n = await r.createNote({ title: 'Old trash' });
      await r.trashNotes([n.id]);
      const old = new Date(Date.now() - 31 * 864e5).toISOString();
      await r.db.notes.update(n.id, { trashed_at: old });
      return null;`);
    await page.reload();
    await expect(page.getByTestId('workspace')).toBeVisible();
    await expect.poll(() => repo<number>(page, `return (await r.listTrash()).notes.length;`)).toBe(0);
  });

  test('keyboard shortcuts panel opens with Ctrl+/', async ({ page }) => {
    await page.keyboard.press('Control+/');
    const panel = page.getByTestId('shortcuts-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Go to pinned item 1–9');
    await expect(panel).toContainText('Toggle focused view');
  });

  test('import Markdown files and see "Imported N notes"', async ({ page }) => {
    await repo(page, `return null;`);
    await page.keyboard.press('Control+,');
    await page.getByRole('button', { name: 'Open Imports' }).click();
    await page.getByTestId('import-input').setInputFiles([
      { name: 'a.md', mimeType: 'text/markdown', buffer: Buffer.from('---\ntitle: From file A\n---\nBody A') },
      { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('Plain B') },
    ]);
    await expect(page.getByTestId('import-result')).toContainText('Imported 2 notes');
    await page.getByTestId('import-result').getByRole('button').click();
    await expect(page.getByTestId('note-row')).toHaveCount(2);
  });

  test('export downloads a ZIP', async ({ page }) => {
    await createNoteViaRepo(page, 'Exported');
    await page.keyboard.press('Control+,');
    await page.getByRole('button', { name: 'Open Imports' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-zip').click()]);
    expect(download.suggestedFilename()).toMatch(/^kept-export-\d{4}-\d{2}-\d{2}\.zip$/);
  });

  test('paste on the notes list creates a note', async ({ page }) => {
    await page.getByTestId('pane-0').locator('.list-header h1').click();
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'Pasted title\nPasted body line');
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }));
    });
    await expect(page.getByTestId('note-title')).toHaveValue('Pasted title');
    await expect(page.getByTestId('note-body')).toContainText('Pasted body line');
  });

  test('sync status shows in the profile menu', async ({ page }) => {
    test.skip(isMobile(page), 'Profile menu lives in the slide-out sidebar on iPhone.');
    await page.getByTestId('profile-menu').click();
    await expect(page.getByTestId('sync-status')).toContainText('this device only');
  });
});
