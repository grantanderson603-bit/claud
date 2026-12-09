import { describe, expect, it } from 'vitest';
import { DexieNotesRepository } from '@/lib/repo/dexieRepository';
import { fromMarkdown } from '@/lib/content';
import { fillTemplate, templateNeedsName, formatTemplateDate } from '@/lib/templates';
import { UnconfiguredAiService, AiNotConfiguredError } from '@/lib/ai/AiService';

const repo = () => new DexieNotesRepository(`repo-${Math.random().toString(36).slice(2)}`);
const mentionDoc = (id: string, label: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'see ' }, { type: 'noteMention', attrs: { id, label } }] }],
});
const tagDoc = (id: string, label: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'collectionTag', attrs: { id, label } }] }],
});

describe('collections', () => {
  it('Accept: a note added to two collections appears in both; removing from one leaves the other', async () => {
    const r = repo();
    const note = await r.createNote({ title: 'Shared' });
    const a = await r.createCollection('Work');
    const b = await r.createCollection('Ideas');
    await r.addToCollection([note.id], a.id);
    await r.addToCollection([note.id], b.id);
    expect((await r.listNotes({ collectionId: a.id })).map((n) => n.id)).toEqual([note.id]);
    expect((await r.listNotes({ collectionId: b.id })).map((n) => n.id)).toEqual([note.id]);
    await r.removeFromCollection([note.id], a.id);
    expect(await r.listNotes({ collectionId: a.id })).toEqual([]);
    expect((await r.listNotes({ collectionId: b.id })).map((n) => n.id)).toEqual([note.id]);
  });

  it('Accept: #Trips in the body adds the note to "Trips"', async () => {
    const r = repo();
    const trips = await r.createCollection('Trips');
    const note = await r.createNote({ title: 'Lisbon' });
    await r.updateNote(note.id, { content_json: tagDoc(trips.id, 'Trips') });
    expect((await r.collectionsForNote(note.id)).map((c) => c.name)).toEqual(['Trips']);
  });
});

describe('mentions', () => {
  it('Accept: inserting an @ mention creates a note_links row (and a backlink)', async () => {
    const r = repo();
    const target = await r.createNote({ title: 'Example' });
    const src = await r.createNote({ title: 'Source' });
    await r.updateNote(src.id, { content_json: mentionDoc(target.id, 'Example') });
    const row = await r.db.note_links.get([src.id, target.id]);
    expect(row?.deleted).toBe(false);
    expect((await r.backlinks(target.id)).map((n) => n.title)).toEqual(['Source']);
    // Removing the mention soft-deletes the link.
    await r.updateNote(src.id, { content_json: fromMarkdown('no link now') });
    expect((await r.db.note_links.get([src.id, target.id]))?.deleted).toBe(true);
    expect(await r.backlinks(target.id)).toEqual([]);
  });
});

describe('pins', () => {
  it('keeps pin order and appends new pins at the end', async () => {
    const r = repo();
    const n1 = await r.createNote({ title: 'A' });
    const c = await r.createCollection('C');
    const n2 = await r.createNote({ title: 'B' });
    await r.setPinned('note', n1.id, true);
    await r.setPinned('collection', c.id, true);
    await r.setPinned('note', n2.id, true);
    expect((await r.listPinned()).map((p) => p.title)).toEqual(['A', 'C', 'B']);
    await r.reorderPinned([{ kind: 'note', id: n2.id }, { kind: 'note', id: n1.id }, { kind: 'collection', id: c.id }]);
    expect((await r.listPinned()).map((p) => p.title)).toEqual(['B', 'A', 'C']);
    await r.setPinned('note', n1.id, false);
    expect((await r.listPinned()).map((p) => p.title)).toEqual(['B', 'C']);
  });
});

describe('trash', () => {
  it('is reversible and auto-deletes after 30 days', async () => {
    const r = repo();
    const keep = await r.createNote({ title: 'Recent' });
    const old = await r.createNote({ title: 'Old' });
    await r.trashNotes([keep.id, old.id]);
    expect(await r.listNotes()).toEqual([]);
    await r.restoreNotes([keep.id]);
    expect((await r.listNotes()).map((n) => n.title)).toEqual(['Recent']);
    await r.trashNotes([keep.id]);
    await r.db.notes.update(old.id, { trashed_at: new Date(Date.now() - 31 * 864e5).toISOString() });
    expect(await r.purgeExpiredTrash()).toBe(1);
    expect(await r.getNote(old.id)).toBeUndefined();
    expect((await r.listTrash()).notes.map((n) => n.title)).toEqual(['Recent']);
    expect(await r.db.tombstones.get(`notes:${old.id}`)).toBeTruthy();
  });
});

describe('version history', () => {
  it('records versions on change, skips duplicates, and restore keeps the current text', async () => {
    const r = repo();
    const n = await r.createNote({ title: '' });
    expect(await r.recordVersion(n.id, 'edit')).toBeNull(); // fresh empty note: no history
    await r.updateNote(n.id, { content_json: fromMarkdown('one') });
    const v1 = await r.recordVersion(n.id, 'edit');
    expect(v1).not.toBeNull();
    expect(await r.recordVersion(n.id, 'edit')).toBeNull(); // unchanged
    await r.updateNote(n.id, { content_json: fromMarkdown('two') });
    await r.recordVersion(n.id, 'edit');
    const restored = await r.restoreVersion(n.id, v1!.id);
    expect(restored.content_md.trim()).toBe('one');
    const versions = await r.listVersions(n.id);
    expect(versions[0].reason).toBe('restore');
    expect(versions.some((v) => v.content_md.trim() === 'two')).toBe(true);
  });
});

describe('templates', () => {
  it('ships the eight starter templates once', async () => {
    const r = repo();
    await r.ensureStarterTemplates();
    await r.ensureStarterTemplates();
    expect((await r.listTemplates()).map((t) => t.name)).toEqual([
      '1:1', 'Bug report', 'Daily journal', 'Interview', 'Meeting notes', 'Project brief', 'Sales call', 'Weekly plan',
    ]);
  });

  it('fills {{date}} with today and {{name}} with the given value', () => {
    const doc = fromMarkdown('## 1:1 with {{name}} — {{date}}');
    expect(templateNeedsName(doc)).toBe(true);
    const d = new Date(2026, 11, 4);
    const filled = fillTemplate(doc, { date: d, name: 'Sam' });
    expect(JSON.stringify(filled)).toContain(`1:1 with Sam — ${formatTemplateDate(d)}`);
    expect(JSON.stringify(filled)).not.toContain('{{');
  });
});

describe('search', () => {
  it('typeahead matches titles; full search matches body keywords with filters', async () => {
    const r = repo();
    const work = await r.createCollection('Work');
    await r.createNote({ title: 'Quarterly goals' });
    await r.createNote({ title: 'Groceries', content_json: fromMarkdown('the quarterly budget'), collectionIds: [work.id] });
    expect((await r.searchTitles('quart')).map((n) => n.title)).toEqual(['Quarterly goals']);
    const hits = await r.search('quarterly');
    expect(hits.map((h) => h.note.title)).toEqual(['Quarterly goals', 'Groceries']);
    expect(hits[1].excerpt?.match.toLowerCase()).toBe('quarterly');
    expect((await r.search('quarterly', { collectionId: work.id })).map((h) => h.note.title)).toEqual(['Groceries']);
    expect(await r.search('quarterly', { source: 'import' })).toEqual([]);
  });
});

describe('AiService (P1)', () => {
  it('fails loudly instead of faking output', async () => {
    const ai = new UnconfiguredAiService();
    expect(ai.available).toBe(false);
    await expect(ai.autoOrganize()).rejects.toBeInstanceOf(AiNotConfiguredError);
  });
});
