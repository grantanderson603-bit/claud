import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { lastToolResult, mockAi } from './aiMocks';
import { isMobile, newNote, repo, start, typeInBody } from './helpers';

const fixture = (f: string) => readFileSync(path.join(import.meta.dirname, '..', 'fixtures', f));

async function noteId(page: Page): Promise<string> {
  return (await page.getByTestId('note-view').last().getAttribute('data-note-id'))!;
}

async function openPanel(page: Page, tab: 'chat' | 'headsup') {
  if (tab === 'chat') await page.keyboard.press('Control+J');
  else await page.keyboard.press('Control+Shift+K');
  await expect(page.getByTestId('right-panel')).toBeVisible();
}

test.describe('AI not configured', () => {
  test('features explain that AI_GATEWAY_API_KEY is missing — no fake output', async ({ page }) => {
    const calls = await mockAi(page, { configured: false });
    await start(page);
    await newNote(page, 'Messy');
    await typeInBody(page, 'some text here');
    await page.getByTestId('cleanup-button').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'AI_GATEWAY_API_KEY' })).toBeVisible();
    await openPanel(page, 'chat');
    await expect(page.getByTestId('ai-not-configured')).toContainText('AI_GATEWAY_API_KEY');
    expect(calls.cleanup).toHaveLength(0);
  });
});

test.describe('AI features', () => {
  test('Clean Up: blue/red review, Refine builds on the last result, Accept saves a cleanup version', async ({ page }) => {
    const calls = await mockAi(page, {
      cleanup: (b) =>
        b.previous ? { markdown: '## Launch\n\nWe met Priya about the launch on **March 14**.\n' } : { markdown: '## Launch\n\nWe met Priya about the launch on March 14.\n' },
    });
    await start(page);
    await newNote(page, 'Meeting');
    await typeInBody(page, 'met w/ priya abt launch march 14');
    await page.keyboard.press('Control+Shift+U');
    const panel = page.getByTestId('ai-panel');
    await expect(panel).toHaveAttribute('data-phase', 'review');
    await expect(panel.locator('ins.diff-added').first()).toBeVisible();
    await expect(panel.locator('del.diff-removed').first()).toBeVisible();
    await expect(panel.locator('ins.diff-added').first()).toHaveCSS('color', 'rgb(29, 95, 214)');
    await panel.getByTestId('ai-refine').click();
    await page.getByTestId('ai-refine-input').fill('Bold the date');
    await page.keyboard.press('Enter');
    await expect.poll(() => calls.cleanup.length).toBe(2);
    expect(calls.cleanup[1].previous).toContain('We met Priya');
    expect(calls.cleanup[1].instructions).toBe('Bold the date');
    await expect(panel.locator('.ai-diff')).toContainText('**March 14**');
    await page.keyboard.press('Control+Shift+Y');
    await expect(page.getByTestId('ai-panel')).toHaveCount(0);
    await expect(page.getByTestId('note-body').locator('h2')).toHaveText('Launch');
    await expect(page.getByTestId('note-body').locator('strong')).toHaveText('March 14');
    const id = await noteId(page);
    const reasons = await repo<string[]>(page, `return (await r.listVersions(${JSON.stringify(id)})).map(v => v.reason);`);
    expect(reasons[0]).toBe('cleanup');
  });

  test('Clean Up: X keeps the original note', async ({ page }) => {
    await mockAi(page, { cleanup: () => ({ markdown: 'Completely different.' }) });
    await start(page);
    await newNote(page, 'Keep me');
    await typeInBody(page, 'original words');
    await page.getByTestId('cleanup-button').click();
    await expect(page.getByTestId('ai-panel')).toHaveAttribute('data-phase', 'review');
    await page.getByTestId('ai-reject').click();
    await expect(page.getByTestId('note-body')).toHaveText('original words');
  });

  test('Auto-organize a note (menu) and bulk-organize selected notes', async ({ page }) => {
    const calls = await mockAi(page, {
      organize: (b) => ({
        assignments: (b.notes as { id: string; title: string }[]).map((n) => ({ noteId: n.id, collections: n.title.includes('Flight') ? ['Travel'] : ['Recipes'] })),
      }),
    });
    await start(page);
    await repo(page, `await r.createCollection('Travel', 'Trips and flights'); return null;`);
    await newNote(page, 'Flight to Maui');
    await typeInBody(page, 'HA 12 on June 4');
    await page.getByTestId('note-menu').click();
    await page.getByTestId('menu-auto-organize').click();
    await expect(page.getByTestId('note-collection-chip')).toContainText('Travel');
    expect(calls.organize[0].collections).toEqual([{ name: 'Travel', description: 'Trips and flights' }]);

    await repo(page, `await r.createNote({ title: 'Pancakes' }); await r.createNote({ title: 'Flight home' }); return null;`);
    await page.getByTestId('pane-0').getByRole('tab', { name: /Home/ }).click();
    const rows = page.getByTestId('pane-0').getByTestId('note-row');
    await rows.filter({ hasText: 'Pancakes' }).getByTestId('row-check').click();
    await rows.filter({ hasText: 'Flight home' }).getByTestId('row-check').click();
    await page.getByTestId('bulk-auto-organize').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Organized 2 notes' })).toBeVisible();
    const cols = await repo<Record<string, string[]>>(
      page,
      `const out = {}; for (const n of await r.listNotes()) out[n.title] = (await r.collectionsForNote(n.id)).map(c => c.name); return out;`,
    );
    expect(cols['Pancakes']).toEqual(['Recipes']);
    expect(cols['Flight home']).toEqual(['Travel']);
  });

  test('Chat: open note as context, tools run locally, cited answer opens the note, history and locked model', async ({ page }) => {
    const calls = await mockAi(page, {
      chat: (b) => {
        const result = lastToolResult<{ results: { id: string; title: string }[] }>(b);
        if (!result)
          return [
            { type: 'text', delta: 'Let me look. ' },
            { type: 'tool-call', toolCallId: 'c1', toolName: 'search_notes', input: { query: 'Maui flight code', mode: 'keyword' } },
            { type: 'finish', finishReason: 'tool-calls' },
          ];
        const hit = result.results[0];
        return [{ type: 'text', delta: `Your code is **QX7P2L** — see [${hit.title}](kept:note/${hit.id}).` }, { type: 'finish', finishReason: 'stop' }];
      },
    });
    await start(page);
    const maui = await repo<string>(page, `return (await r.createNote({ title: 'Maui trip', content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Maui flight code QX7P2L' }] }] } })).id;`);
    await newNote(page, 'Scratch pad');
    await openPanel(page, 'chat');
    await expect(page.getByTestId('chat-chip')).toContainText('Scratch pad');
    await page.getByTestId('chat-input').fill('What is my flight code for Maui?');
    await page.keyboard.press('Enter');
    const answer = page.getByTestId('assistant-message').last();
    await expect(answer).toContainText('QX7P2L');
    expect(calls.chat).toHaveLength(2);
    expect(calls.chat[0].context?.openNote?.id).toBe(await noteId(page));
    expect(calls.chat[1].messages?.map((m) => m.role)).toEqual(['user', 'assistant', 'tool']);
    await answer.getByTestId('thought-toggle').click();
    await expect(answer.getByTestId('thought-process')).toContainText('Searched notes for “Maui flight code”');
    await expect(page.getByTestId('model-picker')).toBeDisabled();
    await answer.locator('button.cite').click();
    await expect(page.getByTestId('note-title').last()).toHaveValue('Maui trip');
    expect(await noteId(page)).toBe(maui);
    await answer.getByTestId('save-as-note').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Saved as a note' })).toBeVisible();

    await page.getByTestId('new-chat').click();
    await expect(page.getByTestId('model-picker')).toBeEnabled();
    await page.getByTestId('chat-history').click();
    await expect(page.getByTestId('chat-history-list')).toContainText('What is my flight code for Maui?');
  });

  test('Chat: a model that needs credit shows the actionable message', async ({ page }) => {
    await mockAi(page, {
      chat: () => [{ type: 'error', code: 'needs-credit', message: 'This model needs AI Gateway credit — add credit in Vercel → AI Gateway, or pick a free model.' }],
    });
    await start(page);
    await openPanel(page, 'chat');
    await page.getByTestId('model-picker').selectOption('anthropic/claude-sonnet-4.5');
    await page.getByTestId('chat-input').fill('Hello');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('chat-error')).toContainText('add credit in Vercel → AI Gateway, or pick a free model');
  });

  test('Chat with selected notes, @mention and #collection in the message', async ({ page }) => {
    const calls = await mockAi(page);
    await start(page);
    await repo(page, `const c = await r.createCollection('Trips'); const a = await r.createNote({ title: 'Packing list' }); await r.createNote({ title: 'Budget' }); await r.addToCollection([a.id], c.id); return null;`);
    const rows = page.getByTestId('pane-0').getByTestId('note-row');
    await rows.filter({ hasText: 'Budget' }).getByTestId('row-check').click();
    await page.getByTestId('bulk-chat').click();
    await expect(page.getByTestId('chat-chip')).toContainText('Budget');
    const input = page.getByTestId('chat-input');
    await input.click();
    await page.keyboard.type('Compare with @Pack', { delay: 20 });
    await page.getByTestId('chat-suggest').getByRole('option', { name: 'Packing list' }).click();
    await page.keyboard.type('and #Tri', { delay: 20 });
    await page.getByTestId('chat-suggest').getByRole('option', { name: 'Trips' }).click();
    await expect(page.getByTestId('chat-chip')).toHaveCount(3);
    await page.getByTestId('chat-send').click();
    await expect.poll(() => calls.chat.length).toBe(1);
    const c = calls.chat[0].context as unknown as { notes: { title: string }[]; collections: { name: string; noteTitles: { title: string }[] }[] };
    expect(c.notes.map((n) => n.title).sort()).toEqual(['Budget', 'Packing list']);
    expect(c.collections[0].name).toBe('Trips');
    expect(c.collections[0].noteTitles[0].title).toBe('Packing list');
  });

  test('Deep Search finds notes by meaning and opens them', async ({ page }) => {
    await mockAi(page);
    await start(page);
    await repo(page, `
      const doc = (t) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
      await r.createNote({ title: 'Alfama guesthouse', content_json: doc('small guesthouse in Alfama near the castle for three nights') });
      await r.createNote({ title: 'Groceries', content_json: doc('milk eggs bread') });
      await window.__kept.indexer.drain();
      return null;`);
    await page.keyboard.press('Control+K');
    await page.getByTestId('search-palette-input').fill('guesthouse alfama castle nights');
    await page.keyboard.press('Enter');
    await page.getByTestId('deep-toggle').check();
    const card = page.getByTestId('deep-card').first();
    await expect(card).toContainText('Alfama guesthouse');
    await card.click();
    await expect(page.getByTestId('note-title').last()).toHaveValue('Alfama guesthouse');
  });

  test('Heads Up: meeting timeline and related notes open side by side', async ({ page }) => {
    test.skip(isMobile(page), 'Side-by-side panes are a desktop layout.');
    await mockAi(page);
    await start(page);
    await repo(page, `
      const doc = (t) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
      await r.createNote({ title: '1:1 with Sam — Nov 2', content_json: doc('Sam roadmap hiring plan'), created_at: '2026-11-02T10:00:00Z' });
      await r.createNote({ title: '1:1 with Sam — Nov 30', content_json: doc('Sam roadmap launch'), created_at: '2026-11-30T10:00:00Z' });
      await r.createNote({ title: 'Roadmap draft', content_json: doc('roadmap launch hiring plan quarterly roadmap launch hiring plan quarterly') });
      await window.__kept.indexer.drain();
      return null;`);
    await newNote(page, '1:1 with Sam — Dec 9');
    await typeInBody(page, 'roadmap launch hiring plan quarterly roadmap launch hiring plan quarterly');
    await openPanel(page, 'headsup');
    const timeline = page.getByTestId('headsup-timeline');
    await expect(timeline.locator('.hu-title')).toHaveText(['1:1 with Sam — Nov 30', '1:1 with Sam — Nov 2']);
    await expect(page.getByTestId('headsup-related')).toContainText('Roadmap draft');
    await page.getByTestId('headsup-related').getByText('Roadmap draft').click();
    await expect(page.getByTestId('pane-1').getByTestId('note-title')).toHaveValue('Roadmap draft');
  });

  test('Voice Mode: record, review, accept; the recording and transcript attach to the note', async ({ page }) => {
    const calls = await mockAi(page, {
      voice: (meta, hasAudio) =>
        meta.mode === 'incorporate'
          ? { intent: 'edit', title: 'Errands', markdown: '- [ ] Buy oat milk\n- [ ] Call the dentist on Friday\n- [ ] Ask about a cleaning\n', transcript: meta.transcript }
          : {
              intent: 'brain-dump',
              title: 'Errands',
              markdown: '- [ ] Buy oat milk\n- [ ] Call the dentist on Friday\n',
              transcript: hasAudio ? [{ speaker: 'Speaker 1', start: 0, end: 4, text: 'Remember to buy oat milk and call the dentist on Friday.' }] : [],
            },
    });
    await start(page);
    await newNote(page, '');
    await page.getByTestId('voice-button').click();
    await expect(page.getByTestId('voice-recorder')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.getByTestId('voice-done').click();
    const panel = page.getByTestId('ai-panel');
    await expect(panel).toHaveAttribute('data-phase', 'review');
    expect(calls.voice[0].hasAudio).toBe(true);
    expect(calls.voice[0].meta.mode).toBe('new');
    await panel.getByTestId('ai-accept').click();
    await expect(page.getByTestId('note-title')).toHaveValue('Errands');
    await expect(page.getByTestId('note-body').locator('li')).toHaveCount(2);
    const rec = page.getByTestId('voice-recordings');
    await expect(rec).toContainText('Remember to buy oat milk');
    await expect(rec.locator('audio')).toHaveCount(1);
    await rec.getByTestId('incorporate').click();
    await expect(panel).toHaveAttribute('data-phase', 'review');
    expect(calls.voice[1].meta.mode).toBe('incorporate');
    expect(calls.voice[1].hasAudio).toBe(false);
    await panel.getByTestId('ai-accept').click();
    await expect(page.getByTestId('note-body').locator('li')).toHaveCount(3);
    const id = await noteId(page);
    expect((await repo<string[]>(page, `return (await r.listVersions(${JSON.stringify(id)})).map(v => v.reason);`))[0]).toBe('voice');
  });

  test('Image understanding: status badge, then "Insert text" below the image (OCR)', async ({ page }) => {
    const calls = await mockAi(page, {
      understand: () => ({ kind: 'image', text: 'Corner Bakery\nOrder code: KEPT-4271\n---\nA bakery receipt', pageCount: null, summary: null }),
    });
    await start(page);
    await newNote(page, 'Receipt');
    const id = await noteId(page);
    const png = fixture('receipt.png').toString('base64');
    await page.evaluate(
      async ({ id, png }) => {
        const k = (window as unknown as { __kept: { repo: { addAttachment: (...a: unknown[]) => Promise<{ id: string }>; updateNote: (...a: unknown[]) => Promise<unknown> } } }).__kept;
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
        const att = await k.repo.addAttachment(id, new Blob([bytes], { type: 'image/png' }), 'receipt.png');
        await k.repo.updateNote(id, { content_json: { type: 'doc', content: [{ type: 'image', attrs: { src: `attachment:${att.id}`, alt: 'receipt.png' } }, { type: 'paragraph' }] } });
      },
      { id, png },
    );
    const figure = page.locator('figure.kept-image');
    await expect(figure).toBeVisible();
    await page.evaluate(() => (window as unknown as { __kept: { indexer: { runOnce: () => Promise<void> } } }).__kept.indexer.runOnce());
    await expect(figure.locator('.ai-badge')).toHaveText('Understood');
    expect(calls.understand).toBe(1);
    await figure.hover();
    await figure.getByTestId('insert-text').click();
    await figure.getByText('Insert below').click();
    await expect(page.getByTestId('note-body')).toContainText('Order code: KEPT-4271');
    await expect(page.getByTestId('note-body')).not.toContainText('A bakery receipt');
  });

  test('PDF: inline embed collapses to a chip and opens in the lightbox', async ({ page }) => {
    await mockAi(page, {
      understand: () => ({ kind: 'pdf', text: '--- Page 1 ---\nLaunch plan\n--- Page 2 ---\nPricing 49 euros', pageCount: 2, summary: null }),
    });
    await start(page);
    await newNote(page, 'Plan');
    const id = await noteId(page);
    const pdf = fixture('launch-plan.pdf').toString('base64');
    await page.evaluate(
      async ({ id, pdf }) => {
        const k = (window as unknown as { __kept: { repo: { addAttachment: (...a: unknown[]) => Promise<{ id: string; bytes: number }>; updateNote: (...a: unknown[]) => Promise<unknown> } } }).__kept;
        const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
        const att = await k.repo.addAttachment(id, new Blob([bytes], { type: 'application/pdf' }), 'launch-plan.pdf');
        await k.repo.updateNote(id, {
          content_json: { type: 'doc', content: [{ type: 'fileAttachment', attrs: { attachmentId: att.id, name: 'launch-plan.pdf', mime: 'application/pdf', bytes: att.bytes } }, { type: 'paragraph' }] },
        });
      },
      { id, pdf },
    );
    const embed = page.locator('.file-embed');
    await expect(embed.locator('iframe.pdf-frame')).toHaveCount(1);
    await page.evaluate(() => (window as unknown as { __kept: { indexer: { runOnce: () => Promise<void> } } }).__kept.indexer.runOnce());
    await expect(embed.locator('.ai-badge')).toContainText('Understood · 2 pages');
    await embed.getByRole('button', { name: 'Open' }).click();
    await expect(page.getByTestId('lightbox').locator('iframe')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.locator('.file-embed').getByRole('button', { name: 'Collapse' }).click();
    await expect(page.locator('.file-embed')).toHaveCount(0);
    await expect(page.locator('.file-chip')).toContainText('launch-plan.pdf');
  });

  test('offline: AI explains it needs a connection, notes keep working', async ({ page, context }) => {
    const calls = await mockAi(page);
    await start(page);
    await newNote(page, 'Offline note');
    await typeInBody(page, 'still typing offline');
    await context.setOffline(true);
    await page.getByTestId('cleanup-button').click();
    await expect(page.getByTestId('ai-error')).toContainText('offline');
    expect(calls.cleanup).toHaveLength(0);
    await page.getByTestId('note-body').click();
    await page.keyboard.type(' and more');
    await expect(page.getByTestId('note-body')).toContainText('offline and more');
    await context.setOffline(false);
  });
});
