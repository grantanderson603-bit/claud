'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ModelMessage } from 'ai';
import { useLive, useLiveMaybe, useRepo, useRuntime } from '@/lib/runtime';
import { CHAT_MODELS, DEFAULT_CHAT_MODEL, chatModel } from '@/lib/ai/config';
import { AiError } from '@/lib/ai/errors';
import { contextUsage, runChatTurn } from '@/lib/ai/chatRunner';
import type { ChatContext, ContextNote } from '@/lib/ai/protocol';
import { renderChatMarkdown } from '@/lib/chatMarkdown';
import { fromMarkdown } from '@/lib/content';
import { uuid } from '@/lib/repo/db';
import type { ChatMessage, ChatPart } from '@/lib/types';
import { consumeChatRequest, setChatId, useChatUi } from '@/state/chat';
import { openDialog, toast } from '@/state/ui';
import { openInOtherPane, openView, useWorkspace } from '@/state/workspace';
import { formatWhen } from './VersionHistory';
import { IconCheck, IconCollections, IconFile, IconHistory, IconPlus, IconSparkle, IconTrash, IconX } from './Icons';

type Chip = { kind: 'note' | 'collection'; id: string; label: string };
type ToolPart = Extract<ChatPart, { type: 'tool' }>;

interface Streaming {
  userText: string;
  chips: Chip[];
  text: string;
  tools: ToolPart[];
}

function textOf(m: ChatMessage): string {
  return m.parts
    .filter((p): p is Extract<ChatPart, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('\n\n');
}

function historyOf(messages: ChatMessage[]): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const m of messages) {
    if (m.role !== 'assistant') continue;
    for (const p of m.parts) if (p.type === 'model-messages') out.push(...(p.messages as ModelMessage[]));
  }
  return out;
}

export function ChatPanel() {
  const rt = useRuntime();
  const repo = useRepo();
  const ws = useWorkspace();
  const ui = useChatUi();
  const chat = useLiveMaybe((r) => (ui.chatId ? r.getChat(ui.chatId) : Promise.resolve(undefined)), [ui.chatId]);
  const messages = useLive((r) => (ui.chatId ? r.listChatMessages(ui.chatId) : Promise.resolve([] as ChatMessage[])), [ui.chatId], [] as ChatMessage[]);
  const [model, setModel] = useState<string>(DEFAULT_CHAT_MODEL);
  const [draft, setDraft] = useState('');
  const [chips, setChips] = useState<Chip[]>([]);
  /** The open note's chip was removed (remembered per note, so a newly opened note rides along again). */
  const [droppedNoteId, setDroppedNoteId] = useState<string | null>(null);
  const [streaming, setStreaming] = useState<Streaming | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // The note open in the editor rides along as a removable chip.
  const ctx = ws.context;
  const openNote = useLiveMaybe((r) => (ctx?.kind === 'note' ? r.getNote(ctx.id) : Promise.resolve(undefined)), [ctx?.kind, ctx && 'id' in ctx ? ctx.id : '']);
  const openNoteId = openNote && !openNote.trashed_at ? openNote.id : null;
  const dropOpenNote = !!openNoteId && droppedNoteId === openNoteId;

  const locked = messages.length > 0 || !!streaming;
  const effectiveModel = chat?.model ?? model;

  // Requests from elsewhere: "Chat with selected notes", Cmd+J focus.
  useEffect(() => {
    const req = consumeChatRequest();
    if (!req) return;
    setChatId(null);
    // Applying a one-off request from another part of the app (bulk "Chat").
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChips([...req.notes.map((n) => ({ kind: 'note' as const, id: n.id, label: n.title })), ...req.collections.map((c) => ({ kind: 'collection' as const, id: c.id, label: c.name }))]);
    setTimeout(() => input.current?.focus(), 50);
  }, [ui.request]);
  useEffect(() => {
    if (ui.focusSeq) input.current?.focus();
  }, [ui.focusSeq]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages.length, streaming?.text, streaming?.tools.length]);

  const history = useMemo(() => historyOf(messages), [messages]);

  const buildContext = async (allChips: Chip[]): Promise<ChatContext> => {
    const toCtx = async (id: string): Promise<ContextNote | null> => {
      const n = await repo.getNote(id);
      if (!n || n.trashed_at) return null;
      return { id: n.id, title: n.title, markdown: n.content_md, updated_at: n.updated_at, collections: (await repo.collectionsForNote(n.id)).map((c) => c.name) };
    };
    const notes = (await Promise.all(allChips.filter((c) => c.kind === 'note').map((c) => toCtx(c.id)))).filter((n): n is ContextNote => !!n);
    const collections = [];
    for (const c of allChips.filter((x) => x.kind === 'collection')) {
      const col = await repo.getCollection(c.id);
      if (!col) continue;
      const ns = await repo.listNotes({ collectionId: col.id, sort: 'updated' });
      collections.push({ id: col.id, name: col.name, description: col.description, noteTitles: ns.map((n) => ({ id: n.id, title: n.title })) });
    }
    const about = await repo.getAboutMe();
    return {
      openNote: openNoteId && !dropOpenNote ? await toCtx(openNoteId) : null,
      notes,
      collections,
      aboutMe: about?.content_md ?? null,
      now: new Date().toString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || streaming) return;
    if (!rt.ai.available) {
      toast(rt.ai.message ?? 'AI isn’t available.', { tone: 'error', ms: 9000 });
      return;
    }
    const sendChips = chips;
    const context = await buildContext(sendChips);
    const usage = contextUsage(effectiveModel, history, context, text);
    if (usage.level === 'full') {
      toast('This chat is too long for the model’s context window. Start a new chat (+) and ask more specifically.', { tone: 'error', ms: 10000 });
      return;
    }
    let chatId = ui.chatId;
    if (!chatId) {
      const c = await repo.createChat(effectiveModel, text.slice(0, 60));
      chatId = c.id;
      setChatId(c.id);
    }
    const contextPart: ChatPart = {
      type: 'context',
      notes: [...(context.openNote ? [{ id: context.openNote.id, title: context.openNote.title }] : []), ...context.notes.map((n) => ({ id: n.id, title: n.title }))],
      collections: context.collections.map((c) => ({ id: c.id, name: c.name })),
    };
    await repo.putChatMessage({ id: uuid(), chat_id: chatId, role: 'user', parts: [{ type: 'text', text }, contextPart], feedback: null, feedback_text: null, model: effectiveModel });
    setDraft('');
    setChips([]);
    const live: Streaming = { userText: text, chips: sendChips, text: '', tools: [] };
    setStreaming(live);
    const ac = new AbortController();
    abort.current = ac;
    try {
      const res = await runChatTurn({
        deps: { repo, ai: rt.ai, cache: rt.vectors },
        model: effectiveModel,
        history,
        userText: text,
        context,
        signal: ac.signal,
        onText: (t) => setStreaming((s) => (s ? { ...s, text: t } : s)),
        onTool: (p) => setStreaming((s) => (s ? { ...s, tools: [...s.tools, p] } : s)),
      });
      const parts: ChatPart[] = [{ type: 'text', text: res.text || '(No answer.)' }, ...res.tools, { type: 'model-messages', messages: res.messages }];
      if (res.notice) parts.push({ type: 'notice', text: res.notice });
      await repo.putChatMessage({ id: uuid(), chat_id: chatId, role: 'assistant', parts, feedback: null, feedback_text: null, model: effectiveModel });
    } catch (e) {
      const aborted = (e as Error)?.name === 'AbortError';
      const err = e instanceof AiError ? e : null;
      const partial = live.text;
      await repo.putChatMessage({
        id: uuid(),
        chat_id: chatId,
        role: 'assistant',
        parts: [
          ...(partial ? [{ type: 'text' as const, text: partial }] : []),
          aborted ? { type: 'notice' as const, text: 'Stopped.' } : { type: 'error' as const, code: err?.code ?? 'upstream', message: err?.message ?? String((e as Error)?.message ?? e) },
        ],
        feedback: null,
        feedback_text: null,
        model: effectiveModel,
      });
    } finally {
      abort.current = null;
      setStreaming(null);
    }
  };

  const onCite = (e: React.MouseEvent) => {
    const btn = (e.target as HTMLElement).closest('button.cite') as HTMLButtonElement | null;
    if (!btn) return;
    const id = btn.dataset.id!;
    if (btn.dataset.kind === 'attachment') openDialog({ kind: 'lightbox', attachmentId: id, page: btn.dataset.page ? Number(btn.dataset.page) : null });
    else if (e.metaKey || e.ctrlKey) openInOtherPane({ kind: 'note', id });
    else openView({ kind: 'note', id });
  };

  const chipsShown: Chip[] = [...(openNoteId && !dropOpenNote && openNote ? [{ kind: 'note' as const, id: openNoteId, label: openNote.title || 'Untitled' }] : []), ...chips];
  const usage = contextUsage(effectiveModel, history, { openNote: null, notes: [], collections: [], aboutMe: null, now: '', timeZone: '' });

  return (
    <div className="chat" data-testid="chat-panel">
      <div className="chat-bar">
        <select
          className="model-picker"
          aria-label="Model"
          value={effectiveModel}
          disabled={locked}
          title={locked ? 'The model is locked once a chat starts — start a new chat to switch.' : 'Choose a model'}
          onChange={(e) => setModel(e.target.value)}
          data-testid="model-picker"
        >
          <optgroup label="Free tier">
            {CHAT_MODELS.filter((m) => m.tier === 'free').map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Needs AI Gateway credit">
            {CHAT_MODELS.filter((m) => m.tier === 'credit').map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </optgroup>
        </select>
        <span className="spacer" />
        <button type="button" className="icon-btn" aria-label="Past chats" title="Past chats" onClick={() => setHistoryOpen((v) => !v)} data-testid="chat-history">
          <IconHistory />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="New chat"
          title="New chat"
          data-testid="new-chat"
          onClick={() => {
            abort.current?.abort();
            setChatId(null);
            setChips([]);
            setHistoryOpen(false);
            input.current?.focus();
          }}
        >
          <IconPlus />
        </button>
      </div>
      {historyOpen && <ChatHistory onPick={() => setHistoryOpen(false)} />}

      <div className="chat-scroll" ref={scroller} onClick={onCite}>
        {!rt.ai.available && (
          <div className="ai-error" role="alert" data-testid="ai-not-configured">
            <p>{rt.ai.message}</p>
          </div>
        )}
        {!messages.length && !streaming && rt.ai.available && (
          <div className="rp-empty">
            <IconSparkle size={22} />
            <p>
              <strong>Tell or ask Kept something</strong>
            </p>
            <p className="muted small">Ask about your notes, have Kept write or edit a note, or organize collections. Answers cite the notes they use.</p>
          </div>
        )}
        {messages.map((m) => (
          <MessageView key={m.id} m={m} />
        ))}
        {streaming && (
          <>
            <div className="msg user">
              <div className="bubble">{streaming.userText}</div>
            </div>
            <div className="msg assistant" aria-live="polite">
              {streaming.tools.length > 0 && (
                <ul className="tool-log live">
                  {streaming.tools.map((t) => (
                    <li key={t.toolCallId}>✓ {t.label}</li>
                  ))}
                </ul>
              )}
              {streaming.text ? (
                <div className="md" dangerouslySetInnerHTML={{ __html: renderChatMarkdown(streaming.text) }} />
              ) : (
                <div className="ai-working">
                  <span className="spinner" aria-hidden="true" /> Thinking…
                </div>
              )}
            </div>
          </>
        )}
        {usage.level === 'warn' && <p className="limit-note">This chat is getting long, so answers may become less reliable. Starting a new chat (+) gives Kept a clean slate.</p>}
      </div>

      <div className="chat-input">
        {chipsShown.length > 0 && (
          <div className="chip-row chat-chips">
            {chipsShown.map((c) => (
              <span key={`${c.kind}:${c.id}`} className="chip" data-testid="chat-chip">
                <span className="chip-main">
                  {c.kind === 'note' ? <IconFile size={12} /> : <IconCollections size={12} />} {c.label}
                </span>
                <button
                  type="button"
                  className="chip-x"
                  aria-label={`Remove ${c.label}`}
                  onClick={() => (c.id === openNoteId && !chips.some((x) => x.id === c.id) ? setDroppedNoteId(c.id) : setChips((cs) => cs.filter((x) => x.id !== c.id)))}
                >
                  <IconX size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <MentionInput
          inputRef={input}
          value={draft}
          onChange={setDraft}
          onSubmit={() => void send()}
          onPick={(chip) => setChips((cs) => (cs.some((c) => c.id === chip.id) ? cs : [...cs, chip]))}
          disabled={!!streaming}
        />
        <div className="chat-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Add notes or collections"
            title="Add notes or collections"
            data-testid="chat-attach"
            onClick={() =>
              openDialog({
                kind: 'attach',
                resolve: (p) => {
                  if (!p) return;
                  setChips((cs) => {
                    const add = [...p.notes.map((n) => ({ kind: 'note' as const, id: n.id, label: n.title })), ...p.collections.map((c) => ({ kind: 'collection' as const, id: c.id, label: c.name }))];
                    return [...cs, ...add.filter((a) => !cs.some((c) => c.id === a.id))];
                  });
                },
              })
            }
          >
            <IconPlus />
          </button>
          <span className="muted small grow">{chatModel(effectiveModel).label}</span>
          {streaming ? (
            <button type="button" className="btn small" onClick={() => abort.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="button" className="btn small primary" disabled={!draft.trim()} onClick={() => void send()} data-testid="chat-send">
              Send
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageView({ m }: { m: ChatMessage }) {
  const repo = useRepo();
  const [showTools, setShowTools] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState(m.feedback_text ?? '');
  const text = textOf(m);
  if (m.role === 'user') {
    const ctx = m.parts.find((p): p is Extract<ChatPart, { type: 'context' }> => p.type === 'context');
    return (
      <div className="msg user">
        <div className="bubble">{text}</div>
        {ctx && ctx.notes.length + ctx.collections.length > 0 && (
          <div className="msg-ctx muted small">
            with {[...ctx.notes.map((n) => n.title || 'Untitled'), ...ctx.collections.map((c) => `#${c.name}`)].join(', ')}
          </div>
        )}
      </div>
    );
  }
  const tools = m.parts.filter((p): p is ToolPart => p.type === 'tool');
  const err = m.parts.find((p): p is Extract<ChatPart, { type: 'error' }> => p.type === 'error');
  const notices = m.parts.filter((p): p is Extract<ChatPart, { type: 'notice' }> => p.type === 'notice');
  const rate = (f: 'up' | 'down' | null) => void repo.putChatMessage({ ...m, feedback: f, feedback_text: f === 'down' ? feedback : null });
  return (
    <div className="msg assistant" data-testid="assistant-message">
      {text && <div className="md" dangerouslySetInnerHTML={{ __html: renderChatMarkdown(text) }} />}
      {err && (
        <div className="ai-error" role="alert" data-testid="chat-error">
          <p>{err.message}</p>
        </div>
      )}
      {notices.map((n, i) =>
        n.text === 'Stopped.' ? (
          <p key={i} className="muted small">
            Stopped.
          </p>
        ) : null,
      )}
      {!err && (
        <div className="msg-actions">
          {tools.length > 0 && (
            <button type="button" className="link-btn small" onClick={() => setShowTools((v) => !v)} data-testid="thought-toggle">
              {showTools ? 'Hide thought process' : 'Show thought process'}
            </button>
          )}
          <span className="spacer" />
          <button
            type="button"
            className="icon-btn"
            aria-label="Copy"
            title="Copy"
            onClick={async () => {
              await navigator.clipboard.writeText(text).catch(() => undefined);
              toast('Copied.');
            }}
          >
            ⧉
          </button>
          <button type="button" className={`icon-btn${m.feedback === 'up' ? ' on' : ''}`} aria-label="Good answer" onClick={() => rate(m.feedback === 'up' ? null : 'up')}>
            👍
          </button>
          <button
            type="button"
            className={`icon-btn${m.feedback === 'down' ? ' on' : ''}`}
            aria-label="Bad answer"
            onClick={() => {
              setFeedbackOpen(true);
              rate('down');
            }}
          >
            👎
          </button>
          <button
            type="button"
            className="btn small ghost"
            onClick={async () => {
              const title = text.split('\n')[0].replace(/^#+\s*/, '').replace(/[*_`]/g, '').slice(0, 80) || 'From Chat';
              const n = await repo.createNote({ title, content_json: fromMarkdown(text), source: 'chat', versionReason: 'chat' });
              toast('Saved as a note.', { action: { label: 'Open', run: () => openView({ kind: 'note', id: n.id }) } });
            }}
            data-testid="save-as-note"
          >
            Save as note
          </button>
        </div>
      )}
      {feedbackOpen && (
        <form
          className="ai-refine"
          onSubmit={(e) => {
            e.preventDefault();
            void repo.putChatMessage({ ...m, feedback: 'down', feedback_text: feedback });
            setFeedbackOpen(false);
            toast('Thanks for the feedback.');
          }}
        >
          <input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What went wrong? (optional)" aria-label="Feedback" autoFocus />
          <button type="submit" className="btn small">
            Send
          </button>
        </form>
      )}
      {showTools && (
        <ul className="tool-log" data-testid="thought-process">
          {tools.map((t) => (
            <li key={t.toolCallId}>
              <details>
                <summary>
                  <IconCheck size={12} /> {t.label}
                </summary>
                <pre>{JSON.stringify({ input: t.input, result: t.output }, null, 2).slice(0, 4000)}</pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChatHistory({ onPick }: { onPick: () => void }) {
  const repo = useRepo();
  const chats = useLive((r) => r.listChats(), [], []);
  const ui = useChatUi();
  return (
    <div className="chat-history" data-testid="chat-history-list">
      {chats.length === 0 && <p className="muted small pad">No past chats yet.</p>}
      {chats.map((c) => (
        <div key={c.id} className={`chat-history-row${c.id === ui.chatId ? ' active' : ''}`}>
          <button
            type="button"
            className="link-btn grow"
            onClick={() => {
              setChatId(c.id);
              onPick();
            }}
          >
            {c.title || 'Untitled chat'}
            <span className="muted small"> · {formatWhen(c.updated_at)}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Delete chat ${c.title}`}
            onClick={async () => {
              await repo.deleteChat(c.id);
              if (ui.chatId === c.id) setChatId(null);
            }}
          >
            <IconTrash size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Message box with @Note and #Collection suggestions (picked items join the context chips). */
function MentionInput({
  inputRef,
  value,
  onChange,
  onSubmit,
  onPick,
  disabled,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onPick: (c: Chip) => void;
  disabled: boolean;
}) {
  const [token, setToken] = useState<{ char: '@' | '#'; query: string; start: number } | null>(null);
  const [index, setIndex] = useState(0);
  const notes = useLive((r) => (token?.char === '@' ? r.searchTitles(token.query, 6) : Promise.resolve([])), [token?.char, token?.query], []);
  const cols = useLive(
    async (r) => (token?.char === '#' ? (await r.listCollections()).filter((c) => c.name.toLowerCase().includes(token.query.toLowerCase())).slice(0, 6) : []),
    [token?.char, token?.query],
    [],
  );
  const items: Chip[] = token?.char === '@' ? notes.map((n) => ({ kind: 'note', id: n.id, label: n.title || 'Untitled' })) : cols.map((c) => ({ kind: 'collection', id: c.id, label: c.name }));

  const detect = (v: string, caret: number) => {
    const before = v.slice(0, caret);
    const m = /(^|\s)([@#])([^\s@#]*)$/.exec(before);
    setToken(m ? { char: m[2] as '@' | '#', query: m[3], start: caret - m[3].length - 1 } : null);
    setIndex(0);
  };
  const pick = (c: Chip) => {
    if (!token) return;
    const caret = inputRef.current?.selectionStart ?? value.length;
    const next = `${value.slice(0, token.start)}${token.char}${c.label} ${value.slice(caret)}`;
    onChange(next);
    onPick(c);
    setToken(null);
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  return (
    <div className="mention-input">
      {token && items.length > 0 && (
        <div className="chat-suggest" role="listbox" data-testid="chat-suggest">
          {items.map((c, i) => (
            <button key={c.id} type="button" role="option" aria-selected={i === index} className={`suggest-item${i === index ? ' active' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
              <span className="suggest-icon">{c.kind === 'note' ? '↗' : '#'}</span>
              <span className="suggest-label">{c.label}</span>
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={inputRef}
        rows={2}
        value={value}
        disabled={disabled}
        placeholder="Tell or ask Kept something"
        aria-label="Tell or ask Kept something"
        data-testid="chat-input"
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (token && items.length) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => (i + 1) % items.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => (i - 1 + items.length) % items.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              pick(items[index]);
              return;
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              setToken(null);
              return;
            }
          }
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
    </div>
  );
}
