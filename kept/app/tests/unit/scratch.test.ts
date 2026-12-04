// Markdown round trip (kept: links for mentions, tags and files).
import { expect, test } from 'vitest';
import { fromMarkdown, toMarkdown, mentionedNoteIds, taggedCollectionIds, attachmentIds } from '@/lib/content';

test('Markdown ⇄ document round trip keeps structure and kept: links', () => {
  const md = `# Hi\n\nSome **bold** and [Trip](kept:note/abc) and [#Trips](kept:collection/c1)\n\n- [ ] task one\n- [x] done\n\n1. one\n2. two\n\n> quote\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[📎 doc.pdf](kept:attachment/a1)\n\n![img](attachment:i1)\n`;
  const doc = fromMarkdown(md);
  expect(mentionedNoteIds(doc)).toEqual(['abc']);
  expect(taggedCollectionIds(doc)).toEqual(['c1']);
  expect(attachmentIds(doc).sort()).toEqual(['a1', 'i1']);
  const types = (doc.content ?? []).map((n) => n.type);
  expect(types).toEqual(['heading', 'paragraph', 'taskList', 'orderedList', 'blockquote', 'table', 'fileAttachment', 'image']);
  const again = fromMarkdown(toMarkdown(doc));
  expect(again).toEqual(doc);
});
