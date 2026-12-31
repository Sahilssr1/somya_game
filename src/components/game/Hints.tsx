"use client";
import * as m from "motion/react-m";
import { play } from "@/lib/sound";
import type { SessionView } from "@/lib/types";
import { Bulb } from "../icons";

interface Props<K extends string> {
  shown: ({ label: string; text: string } | null)[];
  available: { key: K; label: string; cost: number }[];
  busy: boolean;
  onAsk: (key: K) => Promise<SessionView | null>;
}

export function Hints<K extends string>({ shown, available, busy, onAsk }: Props<K>) {
  const visible = shown.filter((h) => h !== null);
  return (
    <div className="hints">
      {visible.length ? (
        <dl className="hints__shown">
          {visible.map((h) => (
            <m.div key={h.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
              <dt>{h.label}</dt>
              <dd>{h.text}</dd>
            </m.div>
          ))}
        </dl>
      ) : null}
      {available.length ? (
        <div className="hints__ask" role="group" aria-label="Hints">
          <Bulb size={18} />
          {available.map((h) => (
            <button key={h.key} type="button" className="chip" disabled={busy} onClick={async () => (await onAsk(h.key)) && play("hint")}>
              {h.label}
              <small>
                <span aria-hidden="true">−</span>
                <span className="sr">costs </span>
                {h.cost}
              </small>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
