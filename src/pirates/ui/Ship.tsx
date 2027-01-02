"use client";
import { useState } from "react";
import type { Session } from "../client/session";
import type { Save } from "../shared/protocol";
import { type Part, PARTS, shipOf } from "../shared/ship";
import { CHAPTERS, CHOICE, CHOICES, CREW, LOG, reached } from "../shared/story";
import { ISLANDS, NPCS } from "../shared/world";
import { Anchor, Coin, Cog, Crew as CrewIcon, Quill } from "./icons";
import { Sheet } from "./Sheet";

/** A decision of the story. It cannot be closed, only made. */
export function ChoiceSheet({ session, id }: { session: Session; id: string }) {
  const c = CHOICE.get(id)!;
  return (
    <Sheet title={c.title} onClose={() => {}} closable={false} kind="p-choice">
      <p className="p-says">{c.text}</p>
      <div className="p-choices-big">
        {c.options.map((o) => (
          <button key={o.id} type="button" onClick={() => session.choose(o.id)}>
            <b>{o.label}</b>
            <span>{o.text}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const TABS = [["refit", "Refit", Cog], ["crew", "Crew", CrewIcon], ["log", "Log", Quill]] as const;
type Tab = (typeof TABS)[number][0];
/** What can be done aboard: mending and improving her, knowing the crew, reading the log. */
export function ShipSheet({ session, save, tab: first, hull }: { session: Session; save: Save; tab: Tab; hull: number }) {
  const [tab, setTab] = useState<Tab>(first);
  return (
    <Sheet title="The Black Horizon" onClose={() => session.close("station")} kind="p-sheet--wide">
      <div className="p-tabs" role="tablist" aria-label="Aboard">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" id={`ship-${id}`} aria-selected={tab === id} aria-controls="ship-panel" onClick={() => setTab(id)}>
            <Icon /> <span>{label}</span>
          </button>
        ))}
      </div>
      <div id="ship-panel" role="tabpanel" aria-labelledby={`ship-${tab}`} className="p-book__page">
        {tab === "refit" ? <Refit session={session} save={save} hull={hull} /> : tab === "crew" ? <Hands save={save} /> : <Log save={save} />}
      </div>
    </Sheet>
  );
}

function Refit({ session, save, hull }: { session: Session; save: Save; hull: number }) {
  const ship = shipOf(save);
  const missing = Math.max(0, ship.hull - Math.round(hull));
  return (
    <>
      <p className="p-lead">
        Hull {Math.round(hull)} of {ship.hull}. Best speed {Math.round(ship.speed * 1.94)} knots. {ship.guns} guns.
      </p>
      <p className="p-row">
        <button type="button" className="p-btn" disabled={!missing} onClick={() => session.send({ t: "repair" })}>
          {missing ? "Repair the hull" : "Nothing to repair"}
        </button>
        <span>
          <Coin size={18} /> {save.coins.toLocaleString("en")}
        </span>
      </p>
      <ul className="p-refit">
        {(Object.keys(PARTS) as Part[]).map((id) => {
          const part = PARTS[id];
          const level = save.horizon[id];
          const next = part.levels[level];
          return (
            <li key={id}>
              <div>
                <h4>{part.name}</h4>
                <p>
                  {part.text}. {level ? `Fitted: ${part.levels[level - 1][0].toLowerCase()}.` : "As she was found."}
                </p>
                <p className="p-steps" role="img" aria-label={`${level} of ${part.levels.length} improvements`}>
                  {part.levels.map(([n], i) => (
                    <i key={n} className={i < level ? "is-on" : ""} />
                  ))}
                </p>
              </div>
              {next ? (
                <button type="button" className="p-btn p-btn--small" disabled={save.coins < next[1]} onClick={() => session.send({ t: "fit", part: id })} aria-label={`Fit ${next[0]} for ${next[1]} coins`}>
                  {next[0]}, {next[1]}
                </button>
              ) : (
                <span>Nothing better exists</span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
function Hands({ save }: { save: Save }) {
  return (
    <ul className="p-hands">
      {CREW.map((c) => {
        const on = save.crew.includes(c.id);
        const met = CHAPTERS.some((q) => q.steps.some((s, i) => s.goal.type === "talk" && s.goal.npc === c.id && reached(save, q.id, i)));
        return (
          <li key={c.id} className={on ? "" : "is-away"}>
            <h4>{on || met ? c.name : "An empty berth"}</h4>
            <p>{on ? `${c.role}. ${c.gift}.` : met ? `${c.role}, not signed on yet.` : `Somebody on ${ISLANDS[NPCS.find((n) => n.id === c.id)!.island].name} might fill it.`}</p>
          </li>
        );
      })}
    </ul>
  );
}
function Log({ save }: { save: Save }) {
  const pages = LOG.filter((l) => reached(save, l.chapter, l.step));
  const mine = CHOICES.flatMap((c) => c.options.filter((o) => save.choices[c.id] === o.id));
  const done = CHAPTERS.filter((c) => save.quests[c.id]?.step === -1);
  return (
    <div className="p-columns">
      <section className="p-log">
        <h3>Her old pages</h3>
        {pages.length ? null : <p>Nothing can be read yet.</p>}
        {pages.map((p) => (
          <div key={p.title}>
            <p className="p-kind">{p.title}</p>
            <blockquote>{p.text}</blockquote>
          </div>
        ))}
      </section>
      <section className="p-log">
        <h3>In your own hand</h3>
        {mine.length || done.length ? null : <p>The page for the new captain is empty.</p>}
        {mine.map((o) => (
          <blockquote key={o.id}>{o.log}</blockquote>
        ))}
        {done.length ? (
          <ul className="p-list">
            {done.map((c) => (
              <li key={c.id}>
                <span>{c.name}</span>
                <Anchor size={18} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
