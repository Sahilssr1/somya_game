"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client";
import type { Difficulty, Move, SessionView, WordView } from "@/lib/types";
import { FLIP, WordGame } from "../game/WordGame";
import { FlatOnly } from "../Scene";
import { LoadError } from "../ui";

/** The island's mystery word: a LingoWord game, checked by the server like any other. */
export function WordPanel({ island, difficulty, onSolved }: { island: string; difficulty: Difficulty; onSolved: (session: SessionView) => void }) {
  const [session, setSession] = useState<SessionView | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [spoken, setSpoken] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const solved = useRef(onSolved);
  solved.current = onSolved;

  const deal = useCallback(async () => {
    setError("");
    try {
      setSession(await api<SessionView>("play", { body: { mode: "lingoword", kind: "practice", difficulty, fresh: true } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [difficulty]);
  useEffect(() => {
    void deal();
  }, [deal]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 3500);
    return () => clearTimeout(t);
  }, [note]);

  const move = async (action: Move) => {
    if (!session || inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    try {
      const next = await api<SessionView>(`play/${session.id}`, { body: { turn: session.turn, move: action } });
      setSession(next);
      if (next.status === "won") setTimeout(() => solved.current(next), ((next.game as WordView).length * FLIP + 1.3) * 1000);
      return next;
    } catch (e) {
      setNote((e as ApiError).message);
      if ((e as ApiError).code === "stale") setSession(await api<SessionView>(`play/${session.id}`).catch(() => session));
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="v-word" aria-labelledby="v-word-title">
      <header>
        <h2 id="v-word-title">The word of {island}</h2>
        <p>A word that English borrowed from another language. Find it to open the chest.</p>
      </header>
      {error ? <LoadError message={error} retry={deal} /> : null}
      {session ? (
        <FlatOnly value={true}>
          <WordGame key={session.id} session={session} view={session.game as WordView} busy={busy} move={move} say={setNote} tell={setSpoken} />
        </FlatOnly>
      ) : null}
      {session?.status === "lost" ? (
        <div className="v-word__again" role="status">
          <p>
            The word was <b>{session.result?.solution?.answer}</b>, from {session.result?.solution?.language}. The island offers another.
          </p>
          <button type="button" className="btn btn--gold" onClick={deal}>
            Try another word
          </button>
        </div>
      ) : null}
      <p className={`v-word__note ${note ? "is-on" : ""}`} role="status">
        {note}
      </p>
      <p className="sr" role="status">
        {spoken}
      </p>
    </section>
  );
}
