import { test } from 'vitest';
import { fromMarkdown, toMarkdown } from '@/lib/content';
test('scratch', () => {
  const md = `---\ntitle: X\n---\n# Hi\n\nSome **bold** and [Trip](kept:note/abc) and [#Trips](kept:collection/c1)\n\n- [ ] task one\n- [x] done\n\n1. one\n2. two\n\n> quote\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n[📎 doc.pdf](kept:attachment/a1)\n\n![img](attachment:i1)\n`;
  const doc = fromMarkdown(md);
  console.log(JSON.stringify(doc).slice(0, 3000));
  console.log(toMarkdown(doc));
});
