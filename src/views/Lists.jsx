import React, { useMemo, useState } from 'react';
import { Card, SectionHeader, EmptyState, Badge, Sheet, Avatar } from '../components/ui.jsx';
import { useTrip } from '../store/TripStore.jsx';
import { listOf } from '../lib/doc.js';

const SEGMENTS = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'packing', label: 'Packing' },
  { id: 'notes', label: 'Notes' },
];

export default function Lists() {
  const [segment, setSegment] = useState('tasks');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-sand-200/70 p-1">
        {SEGMENTS.map((s) => (
          <button
            key={s.id}
            onClick={() => setSegment(s.id)}
            className={`tap rounded-xl px-3 py-2 text-[14px] font-semibold ${
              segment === s.id ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-900/55'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {segment === 'notes' ? <NotesBoard /> : <TaskBoard packing={segment === 'packing'} />}
    </div>
  );
}

/* ————————————————————————— tasks ————————————————————————— */

function TaskBoard({ packing }) {
  const { doc, actions } = useTrip();
  const [text, setText] = useState('');
  const [menuTask, setMenuTask] = useState(null);

  const tasks = useMemo(() => listOf(doc, 'tasks'), [doc]);
  const scoped = tasks.filter((t) => (packing ? t.category === 'Packing' : t.category !== 'Packing'));

  const groups = useMemo(() => {
    const map = new Map();
    for (const t of scoped) {
      const key = t.category || 'Other';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(t);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        const rank = { high: 0, normal: 1, low: 2 };
        return (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);
      });
    }
    return [...map.entries()];
  }, [scoped]);

  const done = scoped.filter((t) => t.done).length;

  const add = () => {
    const value = text.trim();
    if (!value) return;
    actions.saveTask({
      text: value,
      category: packing ? 'Packing' : 'During trip',
      priority: 'normal',
      assignee: null,
      done: false,
    });
    setText('');
  };

  return (
    <>
      <SectionHeader
        title={packing ? 'Packing list' : 'Trip tasks'}
        subtitle={`${done} of ${scoped.length} done · shared with everyone`}
      />

      <Card className="mb-4 flex items-center gap-2 p-2">
        <input
          className="field border-none shadow-none focus:ring-0"
          placeholder={packing ? 'Add an item…' : 'Add a task…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="btn-primary shrink-0" onClick={add} disabled={!text.trim()}>
          Add
        </button>
      </Card>

      <div className="space-y-5">
        {groups.length === 0 && (
          <EmptyState icon="🧺" title="Nothing here yet">
            Add the first item — it shows up on everyone else's phone.
          </EmptyState>
        )}
        {groups.map(([category, list]) => (
          <section key={category}>
            <p className="eyebrow mb-2">{category}</p>
            <Card>
              <ul className="divide-y divide-sand-200">
                {list.map((task) => {
                  const member = doc.members.find((m) => m.id === task.assignee);
                  return (
                    <li key={task.id} className="flex items-center gap-3 px-3 py-2.5">
                      <button
                        onClick={() => actions.toggleTask(task.id)}
                        aria-label={task.done ? 'Mark not done' : 'Mark done'}
                        className={`tap flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[14px] font-bold ${
                          task.done
                            ? 'border-sea-600 bg-sea-600 text-white'
                            : 'border-sand-300 bg-white text-transparent'
                        }`}
                      >
                        ✓
                      </button>
                      <button
                        onClick={() => actions.toggleTask(task.id)}
                        className="min-w-0 flex-1 py-1 text-left"
                      >
                        <span
                          className={`block text-[15px] leading-snug ${
                            task.done
                              ? 'text-navy-900/40 line-through'
                              : 'font-medium text-navy-900'
                          }`}
                        >
                          {task.text}
                        </span>
                        {task.priority === 'high' && !task.done && (
                          <Badge tone="alert" className="mt-1.5">
                            Priority
                          </Badge>
                        )}
                      </button>
                      <button
                        onClick={() => setMenuTask(task)}
                        aria-label="Assign or delete"
                        className="tap shrink-0 rounded-full p-1"
                      >
                        {member ? (
                          <Avatar member={member} />
                        ) : (
                          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-sand-300 text-[13px] text-navy-900/35">
                            +
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ))}
      </div>

      <Sheet open={Boolean(menuTask)} onClose={() => setMenuTask(null)} title="Assign">
        {menuTask && (
          <>
            <p className="mb-3 text-[15px] font-medium text-navy-900">{menuTask.text}</p>
            <div className="flex flex-wrap gap-2">
              {doc.members.map((m) => {
                const on = menuTask.assignee === m.id;
                return (
                  <button
                    key={m.id}
                    className={`chip ${on ? 'border-transparent text-white' : 'border-sand-300 bg-white text-navy-800'}`}
                    style={on ? { background: m.color } : undefined}
                    onClick={() => {
                      actions.assignTask(menuTask.id, m.id);
                      setMenuTask(null);
                    }}
                  >
                    <Avatar member={m} size="sm" muted={!on} /> {m.name}
                  </button>
                );
              })}
            </div>
            <button
              className="btn-ghost mt-5 w-full text-coral-600"
              onClick={() => {
                actions.deleteTask(menuTask.id);
                setMenuTask(null);
              }}
            >
              Delete item
            </button>
          </>
        )}
      </Sheet>
    </>
  );
}

/* ————————————————————————— notes ————————————————————————— */

function NotesBoard() {
  const { doc, actions } = useTrip();
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');

  const notes = useMemo(
    () =>
      listOf(doc, 'notes').sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return String(b.updatedAt).localeCompare(String(a.updatedAt));
      }),
    [doc]
  );

  const open = (note) => {
    setEditing(note || { id: null, body: '' });
    setDraft(note?.body || '');
  };

  return (
    <>
      <SectionHeader
        title="Notes board"
        subtitle="Free-text, shared, no structure required"
        action={
          <button className="chip border-sea-600 bg-sea-600 text-white" onClick={() => open(null)}>
            + New
          </button>
        }
      />

      <div className="space-y-3">
        {notes.length === 0 ? (
          <EmptyState icon="📝" title="No notes yet">
            Restaurant ideas, who is driving, the Dollar General list.
          </EmptyState>
        ) : (
          notes.map((note) => (
            <Card key={note.id} className="card-pad">
              {note.pinned && <Badge tone="gold">Pinned</Badge>}
              <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-navy-900">
                {note.body}
              </p>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-[12px] text-navy-800/50">
                  {note.author ? `${note.author} · ` : ''}
                  {new Date(note.updatedAt).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
                <button className="chip border-sand-300 bg-white text-navy-800" onClick={() => open(note)}>
                  Edit
                </button>
              </div>
            </Card>
          ))
        )}
      </div>

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit note' : 'New note'}
        footer={
          <div className="flex gap-2">
            {editing?.id && (
              <button
                className="btn-ghost flex-1 text-coral-600"
                onClick={() => {
                  actions.deleteNote(editing.id);
                  setEditing(null);
                }}
              >
                Delete
              </button>
            )}
            <button
              className="btn-primary flex-[2]"
              disabled={!draft.trim()}
              onClick={() => {
                actions.saveNote({ ...editing, body: draft.trim() });
                setEditing(null);
              }}
            >
              Save note
            </button>
          </div>
        }
      >
        <textarea
          className="field min-h-[220px]"
          value={draft}
          autoFocus
          placeholder="Type anything the family should see…"
          onChange={(e) => setDraft(e.target.value)}
        />
      </Sheet>
    </>
  );
}
