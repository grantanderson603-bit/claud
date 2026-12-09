'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { inlineDiff } from '@/lib/diff';
import { acceptReview, finishRecording, refineReview, rejectReview, startCleanUp, useReview, voiceFromTranscript } from '@/lib/aiActions';
import { useLive, useRepo, useRuntime } from '@/lib/runtime';
import { prompt, toast } from '@/state/ui';
import type { VoiceRecording } from '@/lib/types';
import { modLabel } from '@/lib/shortcuts';
import { IconBroom, IconCheck, IconMic, IconX } from './Icons';

/** The Voice / Clean Up panel shown above a note while AI work is in progress or under review. */
export function AiPanel({ noteId }: { noteId: string }) {
  const r = useReview(noteId);
  const [refining, setRefining] = useState(false);
  const [instructions, setInstructions] = useState('');
  if (!r) return null;
  const title = r.kind === 'cleanup' ? 'Clean Up' : 'Voice Mode';
  const icon = r.kind === 'cleanup' ? <IconBroom /> : <IconMic />;
  return (
    <section className={`ai-panel ${r.kind}`} aria-label={title} data-testid="ai-panel" data-phase={r.phase}>
      <header className="ai-panel-head">
        <span className="ai-panel-title">
          {icon} {title}
        </span>
        {r.phase === 'review' && (
          <span className="muted small">
            <span className="diff-legend added">Blue = added</span> · <span className="diff-legend removed">red = removed</span>
          </span>
        )}
        <span className="spacer" />
        {r.phase === 'review' && (
          <>
            <button type="button" className="btn small" onClick={() => setRefining((v) => !v)} data-testid="ai-refine">
              Refine
            </button>
            <button type="button" className="btn small primary" onClick={() => void acceptReview(noteId)} data-testid="ai-accept" title={`Accept (${modLabel()}⇧Y)`}>
              <IconCheck /> Accept
            </button>
          </>
        )}
        {r.phase !== 'recording' && (
          <button type="button" className="icon-btn" aria-label={r.phase === 'review' ? 'Reject' : 'Close'} onClick={() => rejectReview(noteId)} data-testid="ai-reject">
            <IconX />
          </button>
        )}
      </header>
      {r.phase === 'recording' && <VoiceRecorder noteId={noteId} />}
      {r.phase === 'working' && (
        <div className="ai-working" role="status">
          <span className="spinner" aria-hidden="true" /> {r.label}
        </div>
      )}
      {r.phase === 'error' && (
        <div className="ai-error" role="alert" data-testid="ai-error">
          <p>{r.message}</p>
          {r.kind === 'cleanup' && r.code !== 'not-configured' && (
            <button type="button" className="btn small" onClick={() => void startCleanUp(noteId)}>
              Try again
            </button>
          )}
        </div>
      )}
      {r.phase === 'review' && (
        <>
          {refining && (
            <form
              className="ai-refine"
              onSubmit={(e) => {
                e.preventDefault();
                if (!instructions.trim()) return;
                void refineReview(noteId, instructions.trim());
                setInstructions('');
                setRefining(false);
              }}
            >
              <input
                autoFocus
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={r.kind === 'cleanup' ? 'e.g. Rewrite this in a professional tone' : 'e.g. Use bullets and add action items'}
                aria-label="Refine instructions"
                data-testid="ai-refine-input"
              />
              <button type="submit" className="btn small primary">
                Refine
              </button>
            </form>
          )}
          <ReviewDiff base={r.base} proposal={r.proposal} />
          {r.kind === 'voice' && r.intent && <p className="muted small pad-x">Understood as: {r.intent === 'brain-dump' ? 'a brain dump' : r.intent === 'meeting' ? 'a meeting' : 'edit instructions'}</p>}
        </>
      )}
    </section>
  );
}

function ReviewDiff({ base, proposal }: { base: { title: string; markdown: string }; proposal: { title: string; markdown: string } }) {
  const parts = useMemo(() => inlineDiff(`${base.title}\n\n${base.markdown}`.trim(), `${proposal.title}\n\n${proposal.markdown}`.trim()), [base, proposal]);
  return (
    <div className="diff-body ai-diff" data-testid="ai-diff">
      {parts.map((p, i) =>
        p.kind === 'same' ? (
          <span key={i}>{p.text}</span>
        ) : p.kind === 'added' ? (
          <ins key={i} className="diff-added">
            {p.text}
          </ins>
        ) : (
          <del key={i} className="diff-removed">
            {p.text}
          </del>
        ),
      )}
    </div>
  );
}

// ───────────────────────────── recorder ─────────────────────────────

function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) if (MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function VoiceRecorder({ noteId }: { noteId: string }) {
  const [state, setState] = useState<'starting' | 'recording' | 'paused' | 'error'>('starting');
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const cancelled = useRef(false);
  const started = useRef(0);
  const pausedTotal = useRef(0);
  const pausedAt = useRef(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('This browser can’t record audio.');
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (!alive) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        const mime = pickMime();
        const r = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 });
        r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
        r.onstop = () => {
          s.getTracks().forEach((t) => t.stop());
          if (cancelled.current) return;
          const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/webm' });
          const secs = (Date.now() - started.current - pausedTotal.current) / 1000;
          void finishRecording(noteId, blob, Math.round(secs));
        };
        r.start(1000);
        rec.current = r;
        started.current = Date.now();
        setState('recording');
      } catch (e) {
        setState('error');
        setError(
          (e as Error)?.name === 'NotAllowedError'
            ? 'Microphone access was blocked. Allow the microphone for this site and try again.'
            : (e as Error)?.message || 'Couldn’t start the microphone.',
        );
      }
    })();
    return () => {
      alive = false;
      if (rec.current && rec.current.state !== 'inactive') {
        cancelled.current = true;
        rec.current.stop();
      }
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [noteId]);

  useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(() => setElapsed((Date.now() - started.current - pausedTotal.current) / 1000), 250);
    return () => clearInterval(t);
  }, [state]);

  if (state === 'error')
    return (
      <div className="ai-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn small" onClick={() => rejectReview(noteId)}>
          Close
        </button>
      </div>
    );

  return (
    <div className="recorder" data-testid="voice-recorder">
      <span className={`rec-dot${state === 'recording' ? ' live' : ''}`} aria-hidden="true" />
      <span className="rec-time" aria-label="Recording time">
        {fmt(elapsed)}
      </span>
      <span className="muted small grow">{state === 'paused' ? 'Paused' : state === 'starting' ? 'Starting the microphone…' : 'Listening — think out loud, dictate, or record a meeting.'}</span>
      {state === 'recording' ? (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            rec.current?.pause();
            pausedAt.current = Date.now();
            setState('paused');
          }}
        >
          ❚❚ Pause
        </button>
      ) : state === 'paused' ? (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            pausedTotal.current += Date.now() - pausedAt.current;
            rec.current?.resume();
            setState('recording');
          }}
        >
          <IconMic /> Resume
        </button>
      ) : null}
      <button
        type="button"
        className="btn small primary"
        disabled={state === 'starting'}
        data-testid="voice-done"
        onClick={() => {
          if (state === 'paused') pausedTotal.current += Date.now() - pausedAt.current;
          rec.current?.stop();
        }}
      >
        Done
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Cancel recording"
        onClick={() => {
          cancelled.current = true;
          rec.current?.stop();
          rejectReview(noteId);
          toast('Recording discarded.');
        }}
      >
        <IconX />
      </button>
    </div>
  );
}

// ───────────────────────────── attached recordings ─────────────────────────────

export function VoiceRecordings({ noteId }: { noteId: string }) {
  const recs = useLive((r) => r.listVoiceRecordings(noteId), [noteId], [] as VoiceRecording[]);
  if (!recs.length) return null;
  return (
    <section className="voice-recordings" data-testid="voice-recordings">
      <h3>Voice recordings</h3>
      {recs.map((r) => (
        <RecordingCard key={r.id} noteId={noteId} rec={r} />
      ))}
    </section>
  );
}

function RecordingCard({ noteId, rec }: { noteId: string; rec: VoiceRecording }) {
  const repo = useRepo();
  const { sync } = useRuntime();
  const [url, setUrl] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const segs = rec.transcript_json.segments;

  useEffect(() => {
    let revoke: string | null = null;
    const id = rec.storage_path?.startsWith('attachment:') ? rec.storage_path.slice('attachment:'.length) : null;
    if (!id) return;
    void (async () => {
      const blob = (await repo.getAttachmentBlob(id)) ?? (await sync.ensureBlob(id).catch(() => undefined));
      if (blob) {
        revoke = URL.createObjectURL(blob);
        setUrl(revoke);
      }
    })();
    return () => {
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [rec.storage_path, repo, sync]);

  const seek = (d: number) => {
    if (audio.current) audio.current.currentTime = Math.max(0, audio.current.currentTime + d);
  };
  return (
    <div className="rec-card">
      <div className="rec-player">
        {url ? (
          <>
            <audio ref={audio} src={url} preload="metadata" onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
            <button type="button" className="icon-btn" aria-label="Back 5 seconds" onClick={() => seek(-5)}>
              −5s
            </button>
            <button type="button" className="icon-btn play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (playing ? audio.current?.pause() : void audio.current?.play())}>
              {playing ? '❚❚' : '▶'}
            </button>
            <button type="button" className="icon-btn" aria-label="Forward 5 seconds" onClick={() => seek(5)}>
              +5s
            </button>
            <span className="muted small">
              {fmt(time)}
              {rec.duration_s ? ` / ${fmt(rec.duration_s)}` : ''}
            </span>
          </>
        ) : (
          <span className="muted small">{rec.storage_path ? 'Recording not on this device yet' : 'Transcript only'}</span>
        )}
        <span className="spacer" />
        <button type="button" className="btn small" onClick={() => void voiceFromTranscript(noteId, segs, 'incorporate')} data-testid="incorporate">
          Incorporate into note
        </button>
        <button
          type="button"
          className="btn small"
          onClick={async () => {
            const how = await prompt('Refine note with transcript', 'What should change?', { placeholder: 'e.g. Include extra details about pricing', confirm: 'Refine' });
            if (how?.trim()) void voiceFromTranscript(noteId, segs, 'refine', how.trim());
          }}
        >
          Refine note with transcript
        </button>
      </div>
      <ol className="transcript">
        {segs.map((s, i) => (
          <li key={i} className={time >= s.start && time < (segs[i + 1]?.start ?? Infinity) && playing ? 'now' : ''}>
            <button type="button" className="ts" onClick={() => audio.current && ((audio.current.currentTime = s.start), void audio.current.play())}>
              {fmt(s.start)}
            </button>
            <strong>{s.speaker}:</strong> {s.text}
          </li>
        ))}
      </ol>
    </div>
  );
}
