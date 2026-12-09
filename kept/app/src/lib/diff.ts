import { diffWordsWithSpace } from 'diff';

export interface DiffPart {
  text: string;
  /** added = in the viewed version but not the current note (blue); removed = in the current note only (red). */
  kind: 'same' | 'added' | 'removed';
}

/** Inline word diff from `current` to `version` (what restoring the version would change). */
export function inlineDiff(current: string, version: string): DiffPart[] {
  return diffWordsWithSpace(current, version).map((p) => ({
    text: p.value,
    kind: p.added ? 'added' : p.removed ? 'removed' : 'same',
  }));
}

export function diffStats(parts: DiffPart[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const p of parts) {
    const words = p.text.split(/\s+/).filter(Boolean).length;
    if (p.kind === 'added') added += words;
    if (p.kind === 'removed') removed += words;
  }
  return { added, removed };
}
