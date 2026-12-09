import { expect, test } from '@playwright/test';
import { createNoteViaRepo, newNote, repo, start, typeInBody } from './helpers';

test.beforeEach(async ({ page }) => start(page));

test('Accept: typing "## Hello" produces an H2', async ({ page }) => {
  await newNote(page, 'Markdown');
  await typeInBody(page, '## Hello');
  await expect(page.getByTestId('note-body').locator('h2')).toHaveText('Hello');
});

test('Accept: "[] " produces a checkbox', async ({ page }) => {
  await newNote(page, 'Tasks');
  await typeInBody(page, '[] buy milk');
  const item = page.getByTestId('note-body').locator('ul[data-type="taskList"] li');
  await expect(item).toHaveCount(1);
  await expect(item.locator('input[type="checkbox"]')).toHaveCount(1);
  await expect(item).toContainText('buy milk');
});

test('other Markdown shortcuts: bullets, numbered "1 ", quote, divider, table', async ({ page }) => {
  await newNote(page, 'Shortcuts');
  await typeInBody(page, '- one');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // Return twice leaves the list
  await page.keyboard.type('1 first', { delay: 10 });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> quoted', { delay: 10 });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // Return twice leaves the quote
  await page.keyboard.type('after quote', { delay: 10 });
  const body = page.getByTestId('note-body');
  await expect(body.locator('ul > li')).toHaveText('one');
  await expect(body.locator('ol > li')).toHaveText('first');
  await expect(body.locator('blockquote')).toHaveText('quoted');
  await expect(body.locator('> p').last()).toHaveText('after quote');
  await page.keyboard.press('Enter');
  await page.keyboard.type('--- ', { delay: 10 });
  await expect(body.locator('hr')).toHaveCount(1);
  await page.keyboard.type('| ', { delay: 10 });
  await expect(body.locator('table')).toHaveCount(1);
});

test('Accept: "@Ex" lists matching notes and inserting creates a note_links row', async ({ page }) => {
  const target = await createNoteViaRepo(page, 'Example plan');
  await createNoteViaRepo(page, 'Unrelated');
  await newNote(page, 'Linking note');
  await typeInBody(page, 'See @Ex');
  const popup = page.getByTestId('suggest-mention');
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('option', { name: /Example plan/ })).toBeVisible();
  await expect(popup.getByRole('option', { name: /Unrelated/ })).toHaveCount(0);
  await popup.getByRole('option', { name: /Example plan/ }).click();
  await expect(page.getByTestId('note-body').locator('[data-type="noteMention"]')).toHaveText('@Example plan');
  const noteId = await page.getByTestId('note-view').getAttribute('data-note-id');
  await expect
    .poll(() => repo<number>(page, `return (await r.db.note_links.where('[from_note+to_note]').equals([${JSON.stringify(noteId)}, ${JSON.stringify(target)}]).filter(l => !l.deleted).count());`))
    .toBe(1);
});

test('"@" can create a new note with that title', async ({ page }) => {
  await newNote(page, 'Parent');
  await typeInBody(page, '@Brand new idea');
  const popup = page.getByTestId('suggest-mention');
  await popup.getByRole('option', { name: /Create a new note “Brand new idea”/ }).click();
  await expect(page.getByTestId('note-body').locator('[data-type="noteMention"]')).toHaveText('@Brand new idea');
  await expect.poll(() => repo<number>(page, `return (await r.listNotes()).filter(n => n.title === 'Brand new idea').length;`)).toBe(1);
});

test('Accept: "#Trips" adds the note to "Trips"', async ({ page }) => {
  await newNote(page, 'Lisbon');
  await typeInBody(page, 'Plan #Trips');
  const popup = page.getByTestId('suggest-collection');
  await expect(popup.getByRole('option', { name: /Create collection “Trips”/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('note-body').locator('[data-type="collectionTag"]')).toHaveText('#Trips');
  await expect(page.getByTestId('note-collection-chip')).toContainText('Trips');
  const noteId = await page.getByTestId('note-view').getAttribute('data-note-id');
  await expect
    .poll(() => repo<string[]>(page, `return (await r.collectionsForNote(${JSON.stringify(noteId)})).map(c => c.name);`))
    .toEqual(['Trips']);
});

test('slash menu inserts blocks and templates', async ({ page }) => {
  await newNote(page, 'Slash');
  await typeInBody(page, '/');
  const menu = page.getByTestId('suggest-slash');
  await expect(menu).toBeVisible();
  for (const label of ['Heading 1', 'Bulleted list', 'Checklist', 'Quote', 'Code block', 'Divider', 'Table', 'Image', 'File']) {
    await expect(menu.getByRole('option', { name: new RegExp(label) })).toBeVisible();
  }
  await page.keyboard.type('check', { delay: 10 });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('note-body').locator('ul[data-type="taskList"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/Daily', { delay: 10 });
  await expect(menu.getByRole('option', { name: /Daily journal/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('note-body')).toContainText('Highlights');
});

test('formatting bar appears on selection and bolds text', async ({ page }) => {
  await newNote(page, 'Format');
  await typeInBody(page, 'make this bold');
  await page.keyboard.press('Shift+Home');
  const bar = page.locator('.format-bar');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Bold' }).click();
  await expect(page.getByTestId('note-body').locator('strong')).toHaveText('make this bold');
});

test('find in note highlights matches (Ctrl+F, next Ctrl+G)', async ({ page }) => {
  await newNote(page, 'Find');
  await typeInBody(page, 'apple banana apple cherry apple');
  await page.keyboard.press('Control+F');
  await page.getByLabel('Find in note').fill('apple');
  await expect(page.locator('.find-match')).toHaveCount(3);
  await expect(page.locator('.find-count')).toHaveText('1 of 3');
  await page.keyboard.press('Control+G');
  await expect(page.locator('.find-count')).toHaveText('2 of 3');
  await page.keyboard.press('Control+E');
  await expect(page.locator('.find-count')).toHaveText('1 of 3');
});
