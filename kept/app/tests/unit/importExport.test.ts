import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { DexieNotesRepository } from '@/lib/repo/dexieRepository';
import { exportLibrary, importFiles, IMPORT_BATCH_LIMIT, referencedIds, type InputFile } from '@/lib/importExport';

const repo = () => new DexieNotesRepository(`ie-${Math.random().toString(36).slice(2)}`);

function textFile(name: string, text: string, lastModified = Date.UTC(2024, 0, 2)): InputFile {
  return { name, path: name, lastModified, text: async () => text, blob: async () => new Blob([text]) };
}

async function zipFile(name: string, build: (z: JSZip) => void): Promise<InputFile> {
  const z = new JSZip();
  build(z);
  const bytes = await z.generateAsync({ type: 'uint8array' });
  return { name, path: name, text: async () => '', blob: async () => new Blob([bytes as BlobPart]) };
}

describe('Markdown import', () => {
  it('keeps front-matter dates, titles and collections', async () => {
    const r = repo();
    const res = await importFiles(r, [
      textFile('trip.md', '---\ntitle: Lisbon trip\ncreated: 2021-05-01T10:00:00Z\nupdated: 2021-06-01T10:00:00Z\ncollections: [Trips, Travel]\n---\nPack **light**.\n'),
      textFile('Groceries.md', '# Shopping list\n\n- [ ] eggs\n'),
      textFile('plain.txt', 'just text'),
    ]);
    expect(res.noteIds).toHaveLength(3);
    const [trip, shop, plain] = await r.listNotes({ ids: res.noteIds });
    expect(trip.title).toBe('Lisbon trip');
    expect(trip.created_at).toBe('2021-05-01T10:00:00.000Z');
    expect(trip.updated_at).toBe('2021-06-01T10:00:00.000Z');
    expect(trip.content_md).toContain('**light**');
    expect((await r.collectionsForNote(trip.id)).map((c) => c.name)).toEqual(['Travel', 'Trips']);
    expect(shop.title).toBe('Shopping list');
    expect(shop.content_json.content?.[0].type).toBe('taskList');
    expect(plain.title).toBe('plain');
    expect(plain.source).toBe('import');
  });

  it('imports at most 1,000 files per batch and lists the rest as skipped', async () => {
    const r = repo();
    const files = Array.from({ length: IMPORT_BATCH_LIMIT + 3 }, (_, i) => textFile(`n${i}.md`, `note ${i}`));
    const res = await importFiles(r, files);
    expect(res.noteIds).toHaveLength(IMPORT_BATCH_LIMIT);
    expect(res.skipped).toHaveLength(3);
  }, 60000);
});

describe('Mem export ZIP', () => {
  it('recreates notes, collections, attachments, links and transcripts', async () => {
    const r = repo();
    const zip = await zipFile('mem-export.zip', (z) => {
      const root = z.folder('Mem export')!;
      root.file(
        'notes/Kickoff meeting.md',
        '---\ntitle: Kickoff meeting\ncreated: 2023-03-01T09:00:00Z\nupdated: 2023-03-02T09:00:00Z\n---\n# Kickoff meeting\n\nSee [the plan](Project%20plan.md) and ![whiteboard](../attachments/board.png)\n\n[Slides](../attachments/slides.pdf)\n\n## Transcript\n\n**Ana:** Welcome everyone\n**Ben:** Thanks\n',
      );
      root.file('notes/Project plan.md', '# Project plan\n\nMilestones go here. Back to [[Kickoff meeting]].\n');
      root.file('notes/Standup.md', '# Standup\n\nShort.\n');
      root.file('notes/Standup transcript.md', 'Cara: Yesterday I shipped it\n');
      root.file('collections/Work.md', '# Work\n\n- [Kickoff meeting](../notes/Kickoff%20meeting.md)\n- [Project plan](../notes/Project%20plan.md)\n');
      root.file('collections/Meetings.md', '---\ntitle: Meetings\ndescription: All meetings\n---\n- [Kickoff](../notes/Kickoff%20meeting.md)\n- [[Standup]]\n');
      root.file('attachments/board.png', new Uint8Array([137, 80, 78, 71]));
      root.file('attachments/slides.pdf', '%PDF-1.4');
      root.file('export-report.md', '# Export report\n\n2 items could not be exported.\n');
    });
    const res = await importFiles(r, [zip]);
    expect(res.noteIds).toHaveLength(3); // transcript file attaches to "Standup", report isn't a note
    expect(res.report).toContain('could not be exported');
    expect(res.attachmentCount).toBe(2);

    const notes = await r.listNotes({ ids: res.noteIds });
    const kickoff = notes.find((n) => n.title === 'Kickoff meeting')!;
    const plan = notes.find((n) => n.title === 'Project plan')!;
    const standup = notes.find((n) => n.title === 'Standup')!;
    expect(kickoff.created_at).toBe('2023-03-01T09:00:00.000Z');
    expect(kickoff.updated_at).toBe('2023-03-02T09:00:00.000Z');

    // A note in two collection indexes is in both collections.
    expect((await r.collectionsForNote(kickoff.id)).map((c) => c.name)).toEqual(['Meetings', 'Work']);
    expect((await r.collectionsForNote(standup.id)).map((c) => c.name)).toEqual(['Meetings']);
    expect((await r.findCollectionByName('Meetings'))?.description).toBe('All meetings');

    // Links between notes become mentions (and note_links rows).
    expect(referencedIds(kickoff.content_json).notes).toEqual([plan.id]);
    expect((await r.backlinks(plan.id)).map((n) => n.id)).toEqual([kickoff.id]);
    expect((await r.backlinks(kickoff.id)).map((n) => n.id)).toEqual([plan.id]);

    // Attachments are stored and referenced.
    const atts = await r.listAttachments(kickoff.id);
    expect(atts.map((a) => a.kind).sort()).toEqual(['image', 'pdf']);
    expect(JSON.stringify(kickoff.content_json)).toContain(`attachment:${atts.find((a) => a.kind === 'image')!.id}`);
    expect(referencedIds(kickoff.content_json).files).toEqual([atts.find((a) => a.kind === 'pdf')!.id]);

    // Transcripts become voice recordings.
    const rec = await r.listVoiceRecordings(kickoff.id);
    expect(rec[0].transcript_json.segments.map((s) => s.speaker)).toEqual(['Ana', 'Ben']);
    expect(kickoff.content_md).not.toContain('Transcript');
    const rec2 = await r.listVoiceRecordings(standup.id);
    expect(rec2[0].transcript_json.segments[0]).toMatchObject({ speaker: 'Cara', text: 'Yesterday I shipped it' });
  });
});

describe('ZIP export', () => {
  it('round-trips titles, collection membership and links', async () => {
    const a = repo();
    const trips = await a.createCollection('Trips', 'Places to go');
    const work = await a.createCollection('Work');
    const target = await a.createNote({ title: 'Packing list' });
    const { fromMarkdown } = await import('@/lib/content');
    const src = await a.createNote({
      title: 'Lisbon: plan',
      content_json: fromMarkdown(`Remember [Packing list](kept:note/${target.id})`),
      collectionIds: [trips.id, work.id],
    });
    await a.addToCollection([target.id], trips.id);
    const trashed = await a.createNote({ title: 'Old' });
    await a.trashNotes([trashed.id]);

    const blob = await exportLibrary(a);
    const zip = await JSZip.loadAsync(await blobToBytes(blob));
    const names = Object.keys(zip.files).sort();
    expect(names).toContain('notes/Lisbon-plan.md');
    expect(names).toContain('collections/Trips.md');
    expect(names.some((n) => n.includes('Old'))).toBe(false);
    expect(await zip.file('notes/Lisbon-plan.md')!.async('string')).toContain('(Packing-list.md)');

    const b = repo();
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const res = await importFiles(b, [{ name: 'kept.zip', path: 'kept.zip', text: async () => '', blob: async () => new Blob([bytes as BlobPart]) }]);
    const notes = await b.listNotes({ ids: res.noteIds });
    expect(notes.map((n) => n.title).sort()).toEqual(['Lisbon: plan', 'Packing list']);
    const plan = notes.find((n) => n.title === 'Lisbon: plan')!;
    const packing = notes.find((n) => n.title === 'Packing list')!;
    expect((await b.collectionsForNote(plan.id)).map((c) => c.name)).toEqual(['Trips', 'Work']);
    expect((await b.collectionsForNote(packing.id)).map((c) => c.name)).toEqual(['Trips']);
    expect(referencedIds(plan.content_json).notes).toEqual([packing.id]);
    expect((await b.findCollectionByName('Trips'))?.description).toBe('Places to go');
    expect(plan.created_at).toBe(src.created_at);
  });
});

async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(new Uint8Array(fr.result as ArrayBuffer));
    fr.onerror = () => reject(fr.error);
    fr.readAsArrayBuffer(blob);
  });
}
