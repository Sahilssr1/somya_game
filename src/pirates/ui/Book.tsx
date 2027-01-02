"use client";
import { useMemo, useState } from "react";
import { useApi } from "@/lib/client";
import { coastlines, jetties } from "../client/chart";
import { goalOf } from "../client/goals";
import { HEROES } from "../client/looks";
import { ITEMS, type Item, shipClass } from "../shared/items";
import { GRADES, type Save, visited } from "../shared/protocol";
import { dailiesFor, levelOf, maxHealth, type Quest, QUESTS, TROPHIES, xpFor } from "../shared/quests";
import { DIFFICULTY, TONGUE_IDS, TONGUES, WORDS } from "../shared/vocabulary";
import { DOCKS, FLOTSAM, ISLANDS, NPCS } from "../shared/world";
import { Anchor, Chart as ChartIcon, Coat, Coin, Crew, Cup, Cutlass, Flask, Hat, Lock, Quill, Relic, Satchel, Scroll, Skull, Star, Tick } from "./icons";

export type Tab = "quests" | "chart" | "satchel" | "words" | "trophies" | "rivals" | "profile";
const TABS: [Tab, string, typeof Scroll][] = [
  ["quests", "Quests", Scroll],
  ["chart", "Chart", ChartIcon],
  ["satchel", "Satchel", Satchel],
  ["words", "Words", Quill],
  ["trophies", "Trophies", Cup],
  ["rivals", "Rivals", Crew],
  ["profile", "Pirate", Hat],
];
export interface Live {
  me: { x: number; z: number; yaw: number };
  crew: { id: string; name: string; x: number; z: number; you: boolean }[];
  raiders: { x: number; z: number }[];
  use: (item: Item) => void;
}
export interface BookProps {
  save: Save;
  name: string;
  tracked: string;
  onTrack: (id: string) => void;
  onIsland?: (island: number) => void;
  live?: Live;
  tab: Tab;
  onTab: (t: Tab) => void;
}

export function Book(props: BookProps) {
  const { tab, onTab } = props;
  return (
    <div className="p-book">
      <div className="p-tabs" role="tablist" aria-label="Captain's book">
        {TABS.map(([id, label, Icon], i) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-controls="p-page"
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => onTab(id)}
            onKeyDown={(e) => {
              const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!by) return;
              const next = TABS[(i + by + TABS.length) % TABS.length][0];
              onTab(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="p-page" id="p-page" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
        {tab === "quests" ? <Quests {...props} /> : tab === "chart" ? <Atlas {...props} /> : tab === "satchel" ? <Bag {...props} /> : tab === "words" ? <Words {...props} /> : tab === "trophies" ? <Trophies {...props} /> : tab === "rivals" ? <Rivals /> : <Profile {...props} />}
      </div>
    </div>
  );
}

function Quests({ save, tracked, onTrack, live }: BookProps) {
  const open = QUESTS.filter((q) => save.quests[q.id] && save.quests[q.id].step >= 0);
  const done = QUESTS.filter((q) => save.quests[q.id]?.step === -1);
  const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
  const daily = save.daily.day === day ? save.daily : { n: {} as Record<string, number>, done: [] as string[] };
  const label: Record<Quest["kind"], string> = { story: "The Black Horizon", main: "Main story", side: "Side quest", hidden: "Secret", crew: "Needs two players", daily: "Daily" };
  return (
    <div className="p-columns">
      <section>
        <h3>In progress</h3>
        {open.length ? null : <p>Every quest you know of is finished. Speak to people on the islands to find more.</p>}
        {open.map((q) => {
          const g = goalOf(q.id, save, live?.me ?? null);
          return (
            <article key={q.id} className={`p-quest ${tracked === q.id ? "is-tracked" : ""}`}>
              <h4>{q.name}</h4>
              <p className="p-kind">
                {q.chapter ?? label[q.kind]}, {ISLANDS[q.island].name}
              </p>
              <p>{q.text}</p>
              <ol>
                {q.steps.slice(0, save.quests[q.id].step + 1).map((s, i) => (
                  <li key={s.text} className={i < save.quests[q.id].step ? "is-done" : ""}>
                    {s.text}
                    {i === save.quests[q.id].step && g && g.of > 1 ? ` (${g.n} of ${g.of})` : null}
                  </li>
                ))}
              </ol>
              {tracked === q.id ? (
                <p className="p-kind">Marked on your map</p>
              ) : (
                <button type="button" className="p-link" onClick={() => onTrack(q.id)}>
                  Mark on the map
                </button>
              )}
            </article>
          );
        })}
      </section>
      <section>
        <h3>Today’s tasks</h3>
        <ul className="p-list">
          {dailiesFor(day).map((d) => {
            const full = daily.done.includes(d.id);
            return (
              <li key={d.id} className={full ? "is-done" : ""}>
                <span>{d.text}</span>
                <span>{full ? <Tick size={18} /> : `${Math.min(d.count, daily.n[d.id] ?? 0)} of ${d.count}`}</span>
              </li>
            );
          })}
        </ul>
        {done.length ? (
          <>
            <h3>Finished</h3>
            <ul className="p-list">
              {done.map((q) => (
                <li key={q.id} className="is-done">
                  <span>{q.name}</span>
                  <Tick size={18} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </div>
  );
}

function Atlas({ save, onIsland, live, tracked }: BookProps) {
  const coasts = useMemo(() => coastlines(), []);
  const [picked, setPicked] = useState<number | null>(null);
  const goal = goalOf(tracked, save, live?.me ?? null, live?.raiders);
  const i = picked === null ? null : ISLANDS[picked];
  const known = (n: number) => n <= save.unlocked;
  return (
    <div className="p-atlas">
      <svg viewBox="-640 -1215 1240 1190" role="img" aria-label={`Chart of the five islands. ${save.unlocked + 1} known.`}>
        <defs>
          <pattern id="p-waves" width="46" height="24" patternUnits="userSpaceOnUse">
            <path d="M2 12q5-5 10 0t10 0" fill="none" stroke="currentColor" strokeWidth="1.300" opacity="0.28" />
          </pattern>
        </defs>
        <rect x="-640" y="-1215" width="1240" height="1190" fill="url(#p-waves)" />
        <path className="p-route" d={`M${DOCKS.slice(0, save.unlocked + 1).map((d) => `${d.berth.x.toFixed(0)} ${d.berth.z.toFixed(0)}`).join("L")}`} />
        {ISLANDS.map((island, n) => (
          <g key={island.id} className={`p-isle ${known(n) ? "" : "is-unknown"} ${picked === n ? "is-picked" : ""}`} onClick={() => setPicked(n)}>
            <path className="p-shoal" d={coasts[n].shore} />
            <path className="p-shore" d={coasts[n].shore} />
            {known(n) ? <path className="p-hills" d={coasts[n].hills} /> : null}
            <path className="p-jetty" d={jetties[n]} />
            <text x={island.x} y={island.z - island.radius - 26}>
              {known(n) ? island.name : "Uncharted"}
            </text>
          </g>
        ))}
        {FLOTSAM.slice(0, 7).map((f) => (
          <path key={f.id} className="p-wreck" d={`M${f.x - 5} ${f.z - 5}l10 10m0-10-10 10`} />
        ))}
        {goal?.spot ? (
          <g transform={`translate(${goal.spot.x} ${goal.spot.z})`} className="p-goal">
            <path d="M-13-13 13 13M13-13-13 13" />
          </g>
        ) : null}
        {live?.crew.filter((c) => !c.you).map((c) => <circle key={c.id} className="p-mate" cx={c.x} cy={c.z} r="9" />)}
        {live ? <path className="p-me" d="M0-19 11 13 0 6-11 13Z" transform={`translate(${live.me.x} ${live.me.z}) rotate(${180 - (live.me.yaw * 180) / Math.PI})`} /> : null}
        <g transform="translate(505 -1105)" className="p-rose">
          <circle r="52" />
          <path d="M0-68 9 0 0 68-9 0ZM-68 0 0-9 68 0 0 9Z" />
        </g>
      </svg>
      <div className="p-atlas__side">
        <div className="p-isles">
          {ISLANDS.map((island, n) => (
            <button key={island.id} type="button" aria-pressed={picked === n} onClick={() => setPicked(n)}>
              {known(n) ? <Anchor size={18} /> : <Lock size={18} />}
              {known(n) ? island.name : `Uncharted island ${n + 1}`}
            </button>
          ))}
        </div>
        {i && picked !== null ? (
          <div className="p-isle-note">
            <h3>{known(picked) ? i.name : "Uncharted"}</h3>
            <p>{known(picked) ? i.line : "Finish the main quest on the island before it to find the way here."}</p>
            {known(picked) ? <p>People here: {NPCS.filter((n) => n.island === picked).map((n) => n.name).join(", ")}.</p> : null}
            {onIsland && visited(save, picked) ? (
              <button type="button" className="p-btn" onClick={() => onIsland(picked)}>
                <Anchor /> {live ? "Take passage here" : "Start here"}
              </button>
            ) : known(picked) && !visited(save, picked) ? (
              <p className="p-kind">Sail there once, and you can return from this chart.</p>
            ) : null}
          </div>
        ) : (
          <p>Choose an island to read about it.</p>
        )}
      </div>
    </div>
  );
}

const ICONS: Record<Item["kind"], typeof Scroll> = { weapon: Cutlass, coat: Coat, potion: Flask, trinket: Star, relic: Relic };
export const ItemIcon = ({ item }: { item: Item }) => {
  const Icon = ICONS[item.kind];
  return <Icon size={30} />;
};
export const effect = (i: Item) => (i.damage ? `${i.damage} damage` : i.armour !== undefined ? (i.armour ? `Stops ${Math.round(i.armour * 100)}% of harm` : "No protection") : i.heal ? (i.heal > 500 ? "Full health" : `${i.heal} health`) : "");

function Bag({ save, live }: BookProps) {
  const items = [...ITEMS.values()].filter((i) => save.items[i.id]);
  const ship = shipClass(save.ship);
  return (
    <>
      <p className="p-purse">
        <Coin /> {save.coins.toLocaleString("en")} coins
      </p>
      {(["weapon", "coat", "potion", "trinket", "relic"] as const).map((kind) => {
        const list = items.filter((i) => i.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind}>
            <h3>{{ weapon: "Blades", coat: "Coats", potion: "Potions", trinket: "Trinkets", relic: "Pages of the Lexicon" }[kind]}</h3>
            <ul className="p-goods">
              {list.map((i) => {
                const worn = save.weapon === i.id || save.coat === i.id;
                return (
                  <li key={i.id}>
                    <ItemIcon item={i} />
                    <div>
                      <h4>
                        {i.name}
                        {save.items[i.id] > 1 ? ` × ${save.items[i.id]}` : ""}
                      </h4>
                      <p>{i.text}</p>
                      <p className="p-kind">{effect(i)}</p>
                    </div>
                    {worn ? (
                      <span className="p-worn">
                        <Tick size={18} /> In use
                      </span>
                    ) : live && (kind === "weapon" || kind === "coat" || kind === "potion") ? (
                      <button type="button" className="p-btn p-btn--small" onClick={() => live.use(i)} aria-label={`${kind === "potion" ? "Drink" : "Use"} ${i.name}`}>
                        {kind === "potion" ? "Drink" : "Use"}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <section>
        <h3>Your ship</h3>
        <ul className="p-goods">
          <li>
            <Anchor size={30} />
            <div>
              <h4>{ship.name}</h4>
              <p>{ship.text}</p>
              <p className="p-kind">
                Hull {ship.hull}, {ship.guns} damage a shot
              </p>
            </div>
          </li>
        </ul>
      </section>
    </>
  );
}

const HOW: Record<string, string> = {
  lock: "a word-locked chest", cipher: "a cipher stone", riddle: "a riddle", shrine: "a shrine", lantern: "a lantern", inscription: "a carved stone", scroll: "a torn scroll", echo: "an echo", chorus: "a chorus stone, with a crewmate", rare: "the top of a watchtower",
};
const KINDS_HIDDEN = ["inscription", "inscription", "scroll", "echo", "chorus", "rare"];
function Words({ save }: BookProps) {
  const [island, setIsland] = useState(-1);
  const [open, setOpen] = useState<string | null>(null);
  const has = (id: string) => save.words.includes(id);
  const count = (list: typeof WORDS) => list.filter((w) => has(w.id)).length;
  const shown = WORDS.filter((w) => island < 0 || w.tier === island).sort((a, b) => Number(has(b.id)) - Number(has(a.id)) || a.tier - b.tier);
  const mine = TONGUE_IDS.map((t) => ({ t, n: save.words.filter((id) => (save.lore[id]?.t ?? save.tongue) === t).length })).filter((x) => x.n);
  return (
    <>
      <div className="p-lexicon">
        <p className="p-lead">
          {count(WORDS)} of {WORDS.length} words recovered
        </p>
        <i className="p-rope" aria-hidden="true">
          <b style={{ scale: `${count(WORDS) / WORDS.length} 1` }} />
        </i>
        {mine.length ? <p className="p-kind">{mine.map((x) => `${TONGUES[x.t].name} ${x.n}`).join(", ")}</p> : <p>None yet. Listen for whispering near the rocks, open a word-locked chest, or answer a riddle.</p>}
      </div>
      <div className="p-filter" role="group" aria-label="Island">
        <button type="button" aria-pressed={island < 0} onClick={() => setIsland(-1)}>
          All
        </button>
        {ISLANDS.map((i, n) => (
          <button key={i.id} type="button" aria-pressed={island === n} onClick={() => setIsland(n)}>
            {n <= save.unlocked ? i.name : `Island ${n + 1}`}{" "}
            <small>
              {count(WORDS.filter((w) => w.tier === n))}/{WORDS.filter((w) => w.tier === n).length}
            </small>
          </button>
        ))}
      </div>
      <ul className="p-wordlist">
        {shown.map((w) => {
          const known = has(w.id);
          const lore = save.lore[w.id];
          const t = lore?.t ?? save.tongue;
          const form = w.forms[t];
          const place = ISLANDS[w.tier];
          if (!known)
            return (
              <li key={w.id} className="is-lost">
                <span className="p-wordlist__word">{w.hidden === 5 ? "A rare word" : w.hidden !== undefined ? "A hidden word" : "A lost word"}</span>
                <span>{DIFFICULTY[w.tier]}</span>
                <span>{w.tier > save.unlocked ? "Somewhere uncharted" : w.hidden !== undefined ? `${place.name}: ${HOW[KINDS_HIDDEN[w.hidden]]}` : "Behind a lock, a riddle or a cipher"}</span>
              </li>
            );
          return (
            <li key={w.id} className={w.hidden === 5 ? "is-rare" : ""}>
              <button type="button" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>
                <span className="p-wordlist__word" lang={t}>
                  {form.text}
                  {form.text !== form.latin ? <small lang={`${t}-Latn`}> {form.latin}</small> : null}
                </span>
                <span>{w.english}</span>
                <Tick size={20} />
              </button>
              {open === w.id ? (
                <dl>
                  <dt>Language</dt>
                  <dd>{TONGUES[t].name}</dd>
                  <dt>Meaning</dt>
                  <dd>{w.meaning}</dd>
                  <dt>Difficulty</dt>
                  <dd>{DIFFICULTY[w.tier]}</dd>
                  <dt>Found</dt>
                  <dd>{lore ? `${ISLANDS[lore.i].name}, by ${HOW[lore.k] ?? "chance"}, ${new Date(`${lore.d}T12:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" })}` : "On an earlier voyage"}</dd>
                  <dt>Status</dt>
                  <dd>Collected</dd>
                </dl>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Trophies({ save }: BookProps) {
  return (
    <ul className="p-trophies">
      {TROPHIES.map((t) => {
        const won = save.trophies.includes(t.id);
        return (
          <li key={t.id} className={won ? "is-won" : ""}>
            {won ? <Cup size={34} /> : <Lock size={34} />}
            <div>
              <h4>{t.name}</h4>
              <p>{t.text}</p>
              <span className="p-hidden">{won ? "Won" : "Not won yet"}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Rivals() {
  const { data, error, reload } = useApi<{ rows: { name: string; xp: number; words: number; rank: number; you: boolean }[] }>("pirates/leaderboard");
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button type="button" className="p-link" onClick={reload}>
          Try again
        </button>
      </p>
    );
  if (!data) return <p>Counting the coins…</p>;
  if (!data.rows.length) return <p>No pirate has signed the board yet. Choose a public name on the Pirate page, earn some experience, and yours will be the first.</p>;
  return (
    <table className="p-ranks">
      <thead>
        <tr>
          <th scope="col">Rank</th>
          <th scope="col">Pirate</th>
          <th scope="col">Level</th>
          <th scope="col">Words</th>
          <th scope="col">XP</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r) => (
          <tr key={`${r.rank}-${r.name}`} className={r.you ? "is-you" : ""}>
            <td>{r.rank}</td>
            <th scope="row">
              {r.name}
              {r.you ? " (you)" : ""}
            </th>
            <td>{levelOf(r.xp)}</td>
            <td>{r.words}</td>
            <td>{r.xp.toLocaleString("en")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Profile({ save, name }: BookProps) {
  const level = levelOf(save.xp);
  const [from, to] = [xpFor(level), xpFor(level + 1)];
  const rows: [string, string | number][] = [
    ["Health", maxHealth(level)],
    ["Errata defeated", save.stats.defeated],
    ["Ships sunk", save.stats.sunk],
    ["Puzzles solved", save.stats.solved],
    ["Words recovered", save.words.length],
    ["Duels won", save.stats.duels],
    ["Times beaten", save.stats.deaths],
  ];
  return (
    <div className="p-columns">
      <section>
        <h3 className="p-name">{name}</h3>
        <p>
          Sailing as {HEROES[save.look].name}. {HEROES[save.look].text}
        </p>
        <p className="p-lead">
          <Star /> Level {level}
        </p>
        <div className="p-xp" role="img" aria-label={`${save.xp - from} of ${to - from} XP to level ${level + 1}`}>
          <i style={{ scale: `${(save.xp - from) / (to - from)} 1` }} />
        </div>
        <p>
          {(to - save.xp).toLocaleString("en")} XP to level {level + 1}
        </p>
        <p>
          Learning {TONGUES[save.tongue].name}, {GRADES[save.grade].label.toLowerCase()} puzzles.
        </p>
        {save.won ? (
          <p className="p-lead">
            <Skull /> Saviour of the Lost Lexicon
          </p>
        ) : null}
      </section>
      <section>
        <h3>The record</h3>
        <ul className="p-list">
          {rows.map(([k, v]) => (
            <li key={k}>
              <span>{k}</span>
              <span>{v.toLocaleString("en")}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
