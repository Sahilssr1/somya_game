"use client";
import * as m from "motion/react-m";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { play } from "@/lib/sound";
import type { Mark, WordHint, WordView } from "@/lib/types";
import { Backspace } from "../icons";
import { Scene } from "../Scene";
import { Hints } from "./Hints";
import type { GameProps } from "./types";

const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const loadBoard = () => import("@/three/board");
const RANK: Record<Mark, number> = { absent: 0, present: 1, correct: 2 };
const SPOKEN: Record<Mark, string> = { correct: "right place", present: "wrong place", absent: "not in the word" };
export const FLIP = 0.16;

export function WordGame({ session, view, busy, move, say, tell }: GameProps<WordView>) {
  const [draft, showDraft] = useState("");
  /** Read at once by the next key press, which can arrive before React has drawn the last one. */
  const typed = useRef("");
  const setDraft = useCallback((word: string) => {
    typed.current = word;
    showDraft(word);
  }, []);
  /** The word being checked. Letters typed meanwhile wait in `draft` for the next row. */
  const [pending, setPending] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  // Rows already on the board when the page opened should not flip again.
  const [settled] = useState(view.guesses.length);
  const over = session.status !== "active";
  const board = useRef<HTMLDivElement>(null);

  const keys = useMemo(() => {
    const best: Record<string, Mark> = {};
    for (const g of view.guesses) g.marks.forEach((mark, i) => {
      if (!(g.word[i] in best) || RANK[mark] > RANK[best[g.word[i]]]) best[g.word[i]] = mark;
    });
    return best;
  }, [view.guesses]);

  const submit = useCallback(async () => {
    const word = typed.current;
    if (word.length < view.length) {
      setShake((n) => n + 1);
      say(`The word has ${view.length} letters.`);
      return;
    }
    setPending(word);
    setDraft("");
    const next = await move({ type: "guess", value: word });
    setPending(null);
    if (!next) {
      setDraft(word);
      setShake((n) => n + 1);
      play("wrong");
      return;
    }
    const row = (next.game as WordView).guesses.at(-1)!;
    row.marks.forEach((_, i) => setTimeout(() => play("tile"), i * FLIP * 1000));
    tell(row.marks.map((mark, i) => `${row.word[i].toUpperCase()} ${SPOKEN[mark]}`).join(", "));
  }, [move, say, tell, setDraft, view.length]);

  const press = useCallback(
    (key: string) => {
      if (over) return;
      if (key === "enter") {
        if (!busy) void submit();
      }
      else if (key === "back") setDraft(typed.current.slice(0, -1));
      else {
        play("key");
        if (typed.current.length < view.length) setDraft(typed.current + key);
      }
    },
    [busy, over, submit, setDraft, view.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, dialog, select")) return;
      if (e.key === "Enter") {
        // Enter on a focused button should press that button.
        if ((e.target as HTMLElement).closest("button, a") && !(e.target as HTMLElement).closest(".keyboard")) return;
        e.preventDefault();
        press("enter");
      } else if (e.key === "Backspace") press("back");
      else if (/^[a-z]$/i.test(e.key)) press(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const letter = view.hints.letter;
  const labels: Record<WordHint, string> = { origin: "Origin", clue: "Clue", letter: "A letter" };
  const costs: Record<WordHint, number> = { origin: 100, clue: 100, letter: 150 };
  return (
    <div className="word-game">
      <Hints
        shown={[
          view.hints.origin ? { label: "Origin", text: view.hints.origin } : null,
          view.hints.clue ? { label: "Clue", text: view.hints.clue } : null,
          letter ? { label: "Letter", text: `Letter ${letter.index + 1} is ${letter.char.toUpperCase()}` } : null,
        ]}
        available={
          over
            ? []
            : (["origin", "clue", "letter"] as const)
                .filter((h) => !view.freeHints.includes(h) && !view.hintsUsed.includes(h))
                .map((h) => ({ key: h, label: labels[h], cost: costs[h] }))
        }
        busy={busy}
        onAsk={(h) => move({ type: "hint", value: h })}
      />
      <Scene
        load={loadBoard}
        className="scene--board"
        props={{ cols: view.length, rows: view.maxGuesses, guesses: view.guesses, draft: over ? "" : (pending ?? draft), shake, won: session.status === "won", stagger: FLIP }}
      >
      <div ref={board} className="board" style={{ "--cols": view.length } as CSSProperties} role="group" aria-label="Your guesses">
        {Array.from({ length: view.maxGuesses }, (_, r) => {
          const guess = view.guesses[r];
          const current = !over && r === view.guesses.length;
          const text = guess?.word ?? (current ? (pending ?? draft) : "");
          return (
            <m.div
              key={current ? `row-${r}-${shake}` : `row-${r}`}
              className="board__row"
              animate={current && shake ? { x: [0, -7, 7, -5, 5, 0] } : undefined}
              transition={{ duration: 0.36 }}
              role="img"
              aria-label={
                guess ? `Guess ${r + 1}: ${guess.marks.map((mk, i) => `${guess.word[i].toUpperCase()} ${SPOKEN[mk]}`).join(", ")}` : current ? `Guess ${r + 1}: ${draft.toUpperCase() || "empty"}` : `Guess ${r + 1}: not used`
              }
            >
              {Array.from({ length: view.length }, (_, c) => {
                const mark = guess?.marks[c];
                const hint = current && !text[c] && letter?.index === c ? letter.char : "";
                return (
                  <span
                    key={c}
                    className={`tile ${text[c] ? "tile--filled" : ""} ${mark ? `tile--${mark}` : ""} ${mark && r >= settled ? "tile--flip" : ""}`}
                    style={{ "--i": c } as CSSProperties}
                  >
                    {text[c] ?? (hint ? <i>{hint}</i> : "")}
                  </span>
                );
              })}
            </m.div>
          );
        })}
      </div>
      </Scene>
      {over ? null : (
        <div className="keyboard" role="group" aria-label="Keyboard">
          {ROWS.map((row, r) => (
            <div key={row} className="keyboard__row">
              {r === 2 ? (
                <button type="button" className="key key--wide" onClick={() => press("enter")} disabled={busy}>
                  Enter
                </button>
              ) : null}
              {[...row].map((k) => (
                <button key={k} type="button" className={`key ${keys[k] ? `key--${keys[k]}` : ""}`} onClick={() => press(k)} aria-label={`${k.toUpperCase()}${keys[k] ? `, ${SPOKEN[keys[k]]}` : ""}`}>
                  {k}
                </button>
              ))}
              {r === 2 ? (
                <button type="button" className="key key--wide" onClick={() => press("back")} aria-label="Delete letter">
                  <Backspace size={22} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
