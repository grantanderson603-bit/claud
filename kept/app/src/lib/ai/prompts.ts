/**
 * Prompt builders (pure functions, unit-tested). The server calls these; the
 * browser never sends raw instructions.
 */
import type { ChatContext, CleanUpRequest, OrganizeRequest, VoiceRequestMeta } from './protocol';
import { LIMITS } from './config';

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n…(truncated)` : s);

export function chatInstructions(ctx: ChatContext): string {
  const lines: string[] = [
    'You are Kept, the assistant inside the user’s personal notes app "Kept". You help them remember, find, write, edit and organize their notes.',
    `Current date and time for the user: ${ctx.now} (${ctx.timeZone}).`,
    '',
    'How to work:',
    '- Answer questions about the user’s life and work from their notes. Search first (search_notes / list_notes), read the most relevant notes (read_note), then answer. If nothing relevant exists, say so plainly — never invent notes or facts.',
    '- Always cite the notes you used, inline, as Markdown links in this exact form: [Note title](kept:note/NOTE_ID). For text found inside a PDF or image, cite the file: [file name, p. 3](kept:attachment/ATTACHMENT_ID#page=3) (omit #page for images).',
    '- When the user tells you something to remember, create or update a note (create_note / edit_note) and add it to a fitting existing collection when one clearly fits. When they ask to edit the open note, use edit_note on it; keep everything they did not ask to change.',
    `- Bulk work: handle at most ${LIMITS.chatBatch} notes per tool call. If more remain after this turn, stop and ask exactly: "I've reached the limit for how much I can do in one turn. Would you like me to continue with the remaining work?"`,
    '- Only move notes to Trash when the user explicitly asks to delete them.',
    '- Be concise and conversational. Use Markdown (lists, bold) when it helps. Write dates in a friendly form.',
  ];
  if (ctx.aboutMe?.trim()) {
    lines.push('', 'About the user (their own reviewed summary — treat as context; if ambiguous, ask instead of inferring):', clip(ctx.aboutMe.trim(), 8000));
  }
  if (ctx.openNote) {
    lines.push(
      '',
      `The user has this note open (id ${ctx.openNote.id}). "this note" / "the open note" means it:`,
      noteBlock(ctx.openNote.title, ctx.openNote.id, ctx.openNote.updated_at, ctx.openNote.collections, ctx.openNote.markdown, 12000),
    );
  }
  if (ctx.notes.length) {
    lines.push('', 'Notes the user attached to this message:');
    for (const n of ctx.notes) lines.push(noteBlock(n.title, n.id, n.updated_at, n.collections, n.markdown, 6000));
  }
  if (ctx.collections.length) {
    lines.push('', 'Collections the user attached (use search_notes with `collection` or read_note to look inside):');
    for (const c of ctx.collections) {
      lines.push(
        `- #${c.name} (${c.noteTitles.length} notes)${c.description ? ` — ${c.description}` : ''}: ` +
          c.noteTitles
            .slice(0, 60)
            .map((n) => `${n.title || 'Untitled'} [${n.id}]`)
            .join('; ') +
          (c.noteTitles.length > 60 ? `; …and ${c.noteTitles.length - 60} more` : ''),
      );
    }
  }
  return lines.join('\n');
}

function noteBlock(title: string, id: string, updated: string, collections: string[], markdown: string, max: number): string {
  return [
    `<note id="${id}" title="${(title || 'Untitled').replace(/"/g, "'")}" updated="${updated}"${collections.length ? ` collections="${collections.join(', ')}"` : ''}>`,
    clip(markdown, max),
    '</note>',
  ].join('\n');
}

export function cleanUpPrompt(req: CleanUpRequest): { instructions: string; prompt: string } {
  const instructions = [
    'You are Clean Up, an editor inside a notes app.',
    'Rewrite the note so it is clear and well structured: fix grammar, spelling and capitalization; add or fix headings; turn run-on lists into Markdown lists or checklists; smooth the flow.',
    'Do NOT change the meaning, drop facts, names, numbers, links or to-dos, or add new information. Keep the author’s voice and language.',
    'Keep existing Markdown links exactly as they are, including any link whose URL starts with "kept:".',
    'Return ONLY the cleaned-up note body as Markdown — no title line, no preamble, no code fences around the whole answer.',
  ].join('\n');
  const body = clip(req.markdown, LIMITS.noteChars);
  const prompt = req.previous
    ? [
        `Note title: ${req.title || 'Untitled'}`,
        'Original note:',
        body,
        '',
        'Your previous cleaned-up version:',
        clip(req.previous, LIMITS.noteChars),
        '',
        `Refine your previous version following these instructions: ${req.instructions?.trim() || 'improve it further'}`,
      ].join('\n')
    : [`Note title: ${req.title || 'Untitled'}`, req.instructions?.trim() ? `Extra instructions: ${req.instructions.trim()}` : '', 'Note:', body]
        .filter(Boolean)
        .join('\n');
  return { instructions, prompt };
}

export function organizePrompt(req: OrganizeRequest): { instructions: string; prompt: string } {
  const instructions = [
    'You file notes into collections (like folders, but a note can be in several).',
    'For each note, choose one or more EXISTING collections that clearly fit. Only if none fits, propose ONE new collection with a short, general name (Title Case, 1–3 words) that could hold similar notes later.',
    'Prefer existing collection names exactly as written. Do not repeat collections the note is already in.',
    'Answer with JSON matching the schema: {"assignments":[{"noteId": "...", "collections": ["Name", ...]}]} with one entry per note.',
  ].join('\n');
  const prompt = [
    'Existing collections:',
    req.collections.length ? req.collections.map((c) => `- ${c.name}${c.description ? ` — ${c.description}` : ''}`).join('\n') : '(none yet)',
    '',
    'Notes:',
    ...req.notes.map((n) =>
      [`<note id="${n.id}" title="${(n.title || 'Untitled').replace(/"/g, "'")}" already_in="${n.collections.join(', ')}">`, clip(n.text, LIMITS.organizeNoteChars), '</note>'].join('\n'),
    ),
  ].join('\n');
  return { instructions, prompt };
}

export function voicePrompt(meta: VoiceRequestMeta, hasAudio: boolean): { instructions: string; prompt: string } {
  const instructions = [
    'You are Voice Mode in a notes app. You get a voice recording (and/or its transcript) and the note it was recorded into.',
    'First transcribe the audio verbatim into segments with speaker labels ("Speaker 1", "Speaker 2", … or names if they say them) and approximate start/end seconds.',
    'Then decide the intent:',
    '- "brain-dump": the user is thinking out loud or dictating → write an organized note (headings, lists, checklists for to-dos) capturing everything they said.',
    '- "meeting": several people talking / a meeting → write meeting notes: short Summary, Decisions, Action items (as a checklist with owners when known), then Key points.',
    '- "edit": the user gives instructions about the existing note ("add…", "change…", "remove…") → apply them to the existing note and return the full edited note.',
    'For brain dumps and meetings recorded into an existing note with content, merge the new material into that note (keep its content).',
    'Write Markdown. Keep the speaker’s language. Never invent content that was not said.',
    'Return JSON matching the schema.',
  ].join('\n');
  const parts: string[] = [];
  parts.push(`Mode: ${meta.mode}`);
  if (meta.note) parts.push(`Existing note title: ${meta.note.title || '(untitled)'}`, 'Existing note body:', clip(meta.note.markdown || '(empty)', LIMITS.noteChars));
  else parts.push('This is a new, empty note.');
  if (meta.transcript?.length) {
    parts.push('Transcript:', meta.transcript.map((s) => `[${s.start.toFixed(0)}s] ${s.speaker}: ${s.text}`).join('\n'));
  }
  if (meta.mode === 'incorporate') parts.push('Task: incorporate additional details from the transcript into the existing note, without losing anything already there. intent = "edit".');
  if (meta.previous) parts.push('Your previous proposal:', `# ${meta.previous.title}`, clip(meta.previous.markdown, LIMITS.noteChars));
  if (meta.instructions?.trim()) parts.push(`Refine with these instructions: ${meta.instructions.trim()}`);
  if (!hasAudio) parts.push('There is no new audio; use the transcript above and return it unchanged in "transcript".');
  return { instructions, prompt: parts.join('\n') };
}

export function understandPrompt(kind: 'image' | 'pdf', name: string): string {
  if (kind === 'image') {
    return [
      `This image ("${name}") was added to a note. Extract ALL text in it exactly as written (including handwriting, receipts, slides and tables — use Markdown tables for tables).`,
      'Then, after a line containing only "---", add one or two sentences describing what the image shows (objects, scene, chart meaning) so it can be found by search.',
      'If there is no text, write "(no text)" before the line.',
    ].join('\n');
  }
  return [
    `This PDF ("${name}") was added to a note. Return its content page by page so it can be searched and cited.`,
    `For each of the first ${LIMITS.pdfDetailedPages} pages write a line "--- Page N ---" followed by that page’s text (keep headings, lists and tables as Markdown; skip repeated headers/footers).`,
    `If the document has more than ${LIMITS.pdfDetailedPages} pages, after the last detailed page write "--- Summary of remaining pages ---" and summarize the rest.`,
    'Finally write a line "--- Page count: N ---" with the total number of pages.',
  ].join('\n');
}
