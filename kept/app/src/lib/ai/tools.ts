/**
 * Chat tools. The server describes them to the model (no `execute`); the
 * browser runs them against the local notes store (notes are local-first), then
 * sends the results back for the next step.
 */

export interface ToolSpec {
  description: string;
  parameters: Record<string, unknown>;
}

const ids = { type: 'array', items: { type: 'string' }, description: 'Note ids (from search_notes or list_notes)' };

export const CHAT_TOOLS: Record<string, ToolSpec> = {
  search_notes: {
    description:
      'Search the user’s notes (including text inside their PDFs and images). Use before answering questions about their notes. Returns ids, titles, dates and matching snippets.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What to look for, in plain words' },
        mode: { type: 'string', enum: ['both', 'semantic', 'keyword'], description: 'Default both' },
        from: { type: 'string', description: 'Only notes updated on/after this date (YYYY-MM-DD)' },
        to: { type: 'string', description: 'Only notes updated on/before this date (YYYY-MM-DD)' },
        collection: { type: 'string', description: 'Only notes in this collection (name)' },
        limit: { type: 'number', description: 'Max results (default 8, max 20)' },
      },
      required: ['query'],
    },
  },
  list_notes: {
    description: 'List notes by date, newest first, optionally within a date range or collection. Use for "last two weeks", "recent meetings" etc.',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'YYYY-MM-DD' },
        to: { type: 'string', description: 'YYYY-MM-DD' },
        collection: { type: 'string', description: 'Collection name' },
        limit: { type: 'number', description: 'Max results (default 20, max 50)' },
      },
    },
  },
  read_note: {
    description: 'Read a note’s full content (Markdown), collections, and the extracted text of its PDFs/images.',
    parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  create_note: {
    description: 'Create a new note. Use Markdown for the body. Optionally add it to collections (created if missing).',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        markdown: { type: 'string' },
        collections: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'markdown'],
    },
  },
  edit_note: {
    description:
      'Edit an existing note. mode "replace" rewrites the whole body with `markdown` (keep everything the user wants kept); "append" adds `markdown` at the end. A version is saved so the user can see and undo the change.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        markdown: { type: 'string' },
        title: { type: 'string', description: 'New title (optional)' },
        mode: { type: 'string', enum: ['replace', 'append'] },
      },
      required: ['id', 'mode'],
    },
  },
  list_collections: {
    description: 'List all collections with descriptions and note counts.',
    parameters: { type: 'object', properties: {} },
  },
  create_collection: {
    description: 'Create a collection.',
    parameters: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' } }, required: ['name'] },
  },
  add_to_collection: {
    description: 'Add notes to a collection (created if missing). At most 50 notes per call.',
    parameters: { type: 'object', properties: { note_ids: ids, collection: { type: 'string' } }, required: ['note_ids', 'collection'] },
  },
  remove_from_collection: {
    description: 'Remove notes from a collection. At most 50 notes per call.',
    parameters: { type: 'object', properties: { note_ids: ids, collection: { type: 'string' } }, required: ['note_ids', 'collection'] },
  },
  move_to_trash: {
    description: 'Move notes to Trash (recoverable for 30 days). At most 50 notes per call. Only when the user asked to delete.',
    parameters: { type: 'object', properties: { note_ids: ids }, required: ['note_ids'] },
  },
};

export type ChatToolName = keyof typeof CHAT_TOOLS;

/** Tools that change data (shown as actions in "Show thought process"). */
export const MUTATING_TOOLS = new Set(['create_note', 'edit_note', 'create_collection', 'add_to_collection', 'remove_from_collection', 'move_to_trash']);

export function toolLabel(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  switch (name) {
    case 'search_notes':
      return `Searched notes for “${String(i.query ?? '')}”`;
    case 'list_notes':
      return `Listed notes${i.from || i.to ? ` (${i.from ?? '…'} – ${i.to ?? '…'})` : ''}${i.collection ? ` in #${i.collection}` : ''}`;
    case 'read_note':
      return 'Read a note';
    case 'create_note':
      return `Created note “${String(i.title ?? '')}”`;
    case 'edit_note':
      return `Edited a note (${String(i.mode ?? 'replace')})`;
    case 'list_collections':
      return 'Listed collections';
    case 'create_collection':
      return `Created collection “${String(i.name ?? '')}”`;
    case 'add_to_collection':
      return `Added ${Array.isArray(i.note_ids) ? i.note_ids.length : 0} note(s) to #${String(i.collection ?? '')}`;
    case 'remove_from_collection':
      return `Removed ${Array.isArray(i.note_ids) ? i.note_ids.length : 0} note(s) from #${String(i.collection ?? '')}`;
    case 'move_to_trash':
      return `Moved ${Array.isArray(i.note_ids) ? i.note_ids.length : 0} note(s) to Trash`;
    default:
      return name;
  }
}
