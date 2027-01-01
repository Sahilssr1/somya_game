"use client";
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import type { Session, View } from "../client/session";
import { Cross, Quill, Tick } from "./icons";

function Fuse({ ends, limit }: { ends: number; limit: number }) {
  const [left, setLeft] = useState(ends - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(ends - Date.now()), 200);
    return () => clearInterval(t);
  }, [ends]);
  const s = Math.max(0, Math.ceil(left / 1000));
  return (
    <div className="p-fuse" role="timer" aria-label={`${s} seconds left`}>
      <i>
        <b style={{ scale: `${Math.max(0, left / limit)} 1` }} />
      </i>
      <span>{s}s</span>
    </div>
  );
}

/**
 * Winning a word. The letters and answers are solid things in the 3D scene; the buttons here lie exactly over them,
 * unseen except for their focus ring, and are what fingers, keys and screen readers meet.
 */
export function CaptureView({ session, state }: { session: Session; state: NonNullable<View["puzzle"]> }) {
  const { puzzle: p, state: at } = state;
  const root = useRef<HTMLDivElement>(null);
  const spots = useRef(new Map<string, HTMLElement>());
  const title = useId();
  const [draft, setDraft] = useState("");
  const [placed, setPlaced] = useState<number[]>([]);
  const [sent, setSent] = useState(false);
  const [ready, setReady] = useState(false);
  const over = at === "right" || at === "missed";
  const chorus = p.kind === "chorus";
  const shown = chorus ? state.placed : placed;
  const places = p.length ?? p.letters?.length ?? 0;
  const capture = session.adventure?.capture ?? null;

  // The pieces tell the buttons where to be.
  useEffect(() => {
    if (!capture) return;
    capture.onSpots = (m) => {
      for (const [key, el] of spots.current) {
        const s = m.get(key);
        el.style.visibility = s ? "visible" : "hidden";
        if (!s) continue;
        el.style.width = `${s.w}px`;
        el.style.height = `${s.h}px`;
        el.style.transform = `translate(${s.x - s.w / 2}px, ${s.y - s.h / 2}px)`;
      }
    };
    const t = setTimeout(() => {
      setReady(true);
      if (!root.current?.contains(document.activeElement)) root.current?.querySelector<HTMLElement>("input, .p-piece:not(:disabled)")?.focus({ preventScroll: true });
    }, 650);
    return () => {
      clearTimeout(t);
      capture.onSpots = null;
    };
  }, [capture]);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => capture?.arrange(shown), [capture, shown]);
  useEffect(() => {
    if (at !== "wrong") return;
    setSent(false);
    setDraft("");
    const t = setTimeout(() => setPlaced([]), 420);
    return () => clearTimeout(t);
  }, [at, state]);
  useEffect(() => {
    if (state.refused) capture?.refuse([`l${state.refused.n}`]);
  }, [capture, state.refused]);

  const say = useCallback(
    (value: string) => {
      setSent(true);
      session.answer(value);
    },
    [session],
  );
  const take = useCallback(
    (n: number) => {
      if (over || sent) return;
      if (chorus) {
        if (p.mine?.includes(n) && !state.placed.includes(n)) session.send({ t: "pick", id: p.id, n });
        return;
      }
      // A letter on its way cannot be pressed, or it would be taken back by a hand that meant the one beneath it.
      const el = spots.current.get(`l${n}`);
      if (el) {
        el.style.pointerEvents = "none";
        setTimeout(() => (el.style.pointerEvents = ""), 450);
      }
      session.adventure?.sound.note(placed.includes(n) ? 0 : placed.length);
      if (placed.includes(n)) return setPlaced(placed.filter((x) => x !== n));
      if (placed.length >= places) return;
      const next = [...placed, n];
      setPlaced(next);
      // The last letter speaks the word.
      if (next.length === places) {
        setSent(true);
        setTimeout(() => say(next.map((i) => p.letters![i]).join("")), 380);
      }
    },
    [over, sent, chorus, p, state.placed, session, placed, places, say],
  );

  // Letters can be typed as well. Focus stays inside, and Escape steps back.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        return session.closePuzzle();
      }
      if (e.key === "Tab") {
        const all = [...root.current!.querySelectorAll<HTMLElement>("button:not(:disabled), input")].filter((x) => x.style.visibility !== "hidden");
        if (!all.length) return;
        const i = all.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
        return;
      }
      if (over || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === "INPUT") return;
      if (p.options && /^[1-9]$/.test(e.key) && p.options[Number(e.key) - 1] && !sent) return say(p.options[Number(e.key) - 1]);
      if (!p.letters) return;
      if (e.key === "Backspace" && !chorus && placed.length) {
        e.preventDefault();
        return take(placed[placed.length - 1]);
      }
      const n = p.letters.findIndex((l, i) => l.toLowerCase() === e.key.toLowerCase() && !shown.includes(i) && (!chorus || p.mine?.includes(i)));
      if (n >= 0) take(n);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [session, p, over, sent, chorus, placed, shown, take, say]);

  const spot = (key: string) => (el: HTMLElement | null) => {
    if (el) spots.current.set(key, el);
    else spots.current.delete(key);
  };
  const glow = (key: string) => ({
    onPointerEnter: () => capture?.hover(key),
    onPointerLeave: () => capture?.hover(null),
    onFocus: () => capture?.hover(key),
    onBlur: () => capture?.hover(null),
  });
  const lesson = state.lesson;

  return (
    <div ref={root} className={`p-capture is-${at} ${ready ? "is-ready" : ""}`} role="dialog" aria-modal="true" aria-labelledby={title} tabIndex={-1}>
      {over ? null : (
        <header className="p-capture__ask">
          <h2 id={title}>{p.title}</h2>
          <p>{p.text}</p>
          {p.show ? <p className="p-capture__show">{p.show}</p> : null}
          {p.clue && p.clue !== p.show ? <p className="p-capture__clue">{p.clue}</p> : null}
          {p.hint ? <p className="p-capture__clue">{p.hint}</p> : null}
          {chorus ? <p className="p-capture__clue">Your letters are bright. {p.partner} holds the others. Sing them in turn.</p> : null}
          {p.limit ? <Fuse ends={state.ends} limit={p.limit} /> : null}
          <p className="p-capture__wrong" role="alert">
            {at === "wrong" ? "That is not it. Try again." : ""}
          </p>
        </header>
      )}
      {over ? null : p.options ? (
        p.options.map((o, i) => (
          <button key={o} ref={spot(`o${i}`)} type="button" className="p-piece" disabled={sent} onClick={() => say(o)} {...glow(`o${i}`)}>
            <span>{o}</span>
          </button>
        ))
      ) : p.letters ? (
        <>
          <p className="p-hidden" aria-live="polite">
            {shown.length ? `Your word so far: ${shown.map((n) => p.letters![n]).join(" ")}` : `${places} empty places`}
          </p>
          {p.letters.map((l, i) => (
            <button key={i} ref={spot(`l${i}`)} type="button" className={`p-piece ${chorus && !p.mine?.includes(i) ? "is-theirs" : ""}`} disabled={chorus && (!p.mine?.includes(i) || shown.includes(i))} onClick={() => take(i)} {...glow(`l${i}`)}>
              <span>{shown.includes(i) ? `Take back ${l}` : l}</span>
            </button>
          ))}
        </>
      ) : (
        <form
          className="p-capture__write"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (draft.trim()) say(draft);
          }}
        >
          <label>
            <span className="p-hidden">Your answer</span>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} placeholder="Write the word" />
          </label>
          <button type="submit" className="p-btn" disabled={!draft.trim() || sent}>
            <Tick /> Say it
          </button>
        </form>
      )}
      {at === "right" ? (
        <div className="p-capture__won">
          {lesson ? (
            <>
              <h2 id={title}>
                <span className="p-hidden">{lesson.text}: </span>
                {lesson.latin !== lesson.text ? <i>{lesson.latin}</i> : null}
                {lesson.tongue} for “{lesson.english}”
              </h2>
              <p>{lesson.meaning}</p>
              <p className="p-capture__clue">{lesson.fresh ? (lesson.rare ? "A rare word. It is yours for good." : "Written in your word book for good.") : "You knew this one already."}</p>
            </>
          ) : (
            <h2 id={title}>The word is yours</h2>
          )}
          <button type="button" className="p-btn" autoFocus onClick={() => session.closePuzzle()}>
            <Quill /> Keep the word
          </button>
        </div>
      ) : null}
      {at === "missed" ? (
        <div className="p-capture__won">
          <h2 id={title}>{chorus ? "The other voice has gone" : p.limit && Date.now() > state.ends ? "Too slow. The word slips away" : "Not that one"}</h2>
          {state.answer ? (
            <p>
              It was <b>{state.answer}</b>. Try again when you are ready.
            </p>
          ) : null}
          <button type="button" className="p-btn" autoFocus onClick={() => session.closePuzzle()}>
            Step back
          </button>
        </div>
      ) : (
        <button type="button" className="p-capture__close" onClick={() => session.closePuzzle()} aria-label="Step back">
          <Cross />
        </button>
      )}
    </div>
  );
}
