"use client";
import { memo, useEffect, useMemo, useState } from "react";
import { coastlines, jetties } from "../client/chart";
import type { Hud as HudState } from "../client/adventure";
import { cachesShown, goalOf } from "../client/goals";
import { rewardText, type Session, useStore, type View } from "../client/session";
import { ITEMS } from "../shared/items";
import { levelOf, xpFor } from "../shared/quests";
import { flat, ISLANDS } from "../shared/world";
import { Bolt, Cannon, Coin, Cup, Flask, Hand, Heart, Quill, Scroll, Star, Wheel } from "./icons";

function Meter({ label, value, of, kind, icon }: { label: string; value: number; of: number; kind: string; icon: React.ReactNode }) {
  return (
    <div className={`p-meter p-meter--${kind}`} role="img" aria-label={`${label}: ${Math.round(value)} of ${of}`}>
      {icon}
      <i>
        <b style={{ scale: `${Math.max(0, Math.min(1, value / of))} 1` }} />
      </i>
    </div>
  );
}

const Land = memo(function Land() {
  const coasts = coastlines();
  return (
    <>
      {coasts.map((c, i) => (
        <g key={ISLANDS[i].id}>
          <path className="p-shore" d={c.shore} />
          <path className="p-hills" d={c.hills} />
          <path className="p-jetty" d={jetties[i]} />
        </g>
      ))}
    </>
  );
});
function Minimap({ hud, goal, marks }: { hud: HudState; goal: { x: number; z: number } | null; marks: ReturnType<typeof cachesShown> }) {
  const reach = hud.mode === "ship" ? 210 : 62;
  const turn = (hud.view * 180) / Math.PI - 180;
  const k = reach / 100;
  let marker: { x: number; y: number } | null = null;
  if (goal) {
    const dx = goal.x - hud.x;
    const dz = goal.z - hud.z;
    const a = (turn * Math.PI) / 180;
    const x = (dx * Math.cos(a) - dz * Math.sin(a)) / k;
    const y = (dx * Math.sin(a) + dz * Math.cos(a)) / k;
    const d = Math.hypot(x, y);
    // A goal beyond the rim sits on the rim.
    marker = d > 88 ? { x: (x / d) * 88, y: (y / d) * 88 } : { x, y };
  }
  return (
    <div className="p-mini">
      <svg viewBox="-100 -100 200 200" role="img" aria-label={goal ? `Map. The goal is ${Math.round(flat(goal, hud))} metres away.` : "Map"}>
        <defs>
          <clipPath id="p-round">
            <circle r="93" />
          </clipPath>
        </defs>
        <circle r="93" className="p-mini__sea" />
        <g clipPath="url(#p-round)">
          <g transform={`rotate(${turn}) scale(${1 / k}) translate(${-hud.x} ${-hud.z})`} style={{ "--k": k } as React.CSSProperties}>
            <Land />
            {hud.foes.map((f, n) => (
              <circle key={n} className="p-foe" cx={f.x} cy={f.z} r={5 * k} />
            ))}
            {hud.raiders.map((f, n) => (
              <circle key={n} className="p-foe" cx={f.x} cy={f.z} r={7 * k} />
            ))}
            {marks.map((c) => (
              <path key={c.id} className="p-cache" d="M0-9 9 0 0 9-9 0Z" transform={`translate(${c.at.x} ${c.at.z}) scale(${k})`} />
            ))}
            {hud.crew.filter((c) => !c.you).map((c) => <circle key={c.id} className="p-mate" cx={c.x} cy={c.z} r={6 * k} />)}
          </g>
        </g>
        <circle r="95" className="p-mini__rim" />
        <g transform={`rotate(${turn})`}>
          <path d="M0-100 6-86H-6Z" className="p-north" />
        </g>
        {marker ? <path className="p-mini__goal" d="M0-9 9 0 0 9-9 0Z" transform={`translate(${marker.x} ${marker.y})`} /> : null}
        <path className="p-me" d="M0-11 7 8 0 4-7 8Z" transform={`rotate(${((hud.view - hud.yaw) * 180) / Math.PI})`} />
      </svg>
    </div>
  );
}

export function Hud({ session, view, touch, tracked, onPotion, onShip }: { session: Session; view: View; touch: boolean; tracked: string; onPotion: (id: string) => void; onShip: (side: "port" | "starboard") => void }) {
  const { now: hud } = useStore(session.hud);
  const { save, banner, toasts } = view;
  const [place, setPlace] = useState<string | null>(null);
  const island = hud?.island;
  const ashore = hud && island !== undefined && flat(hud, ISLANDS[island]) < ISLANDS[island].radius * 1.7 ? island : null;
  // The name of an island, as you come to it.
  useEffect(() => {
    if (ashore === null || !hud?.started) return;
    setPlace(ISLANDS[ashore].name);
    const t = setTimeout(() => setPlace(null), 4200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ashore, hud?.started]);
  const goal = useMemo(() => (save && hud ? goalOf(tracked, save, hud, hud.raiders) : null), [save, hud, tracked]);
  if (!hud || !save) return null;
  const level = levelOf(save.xp);
  const caches = cachesShown(save);
  const mates = hud.crew.filter((c) => !c.you);
  if (hud.cinematic)
    return hud.title ? (
      <div className={`p-film ${hud.title.talk ? "p-film--talk" : ""}`} key={hud.title.main} role="status">
        {hud.title.who ? <p className="p-film__who">{hud.title.who}</p> : null}
        {hud.title.kicker ? <p className="p-film__kicker">{hud.title.kicker}</p> : null}
        <p className="p-film__main">{hud.title.main}</p>
        {hud.title.line ? <p className="p-film__line">{hud.title.line}</p> : null}
      </div>
    ) : null;
  return (
    <div className={`p-hud ${hud.mode === "ship" ? "is-sailing" : ""} ${hud.capturing ? "is-capturing" : ""}`}>
      <div className="p-self">
        <div className="p-level" role="img" aria-label={`Level ${level}`}>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="21" />
            <circle cx="24" cy="24" r="21" pathLength={1} strokeDasharray={`${(save.xp - xpFor(level)) / (xpFor(level + 1) - xpFor(level))} 1`} className="p-level__xp" />
          </svg>
          <span>{level}</span>
        </div>
        <div className="p-meters">
          <Meter label="Health" value={hud.hp} of={hud.max} kind="hp" icon={<Heart size={18} />} />
          {hud.mode === "ship" ? <Meter label="Hull" value={hud.hull} of={hud.hullMax} kind="hull" icon={<Wheel size={18} />} /> : <Meter label="Stamina" value={hud.stamina} of={100} kind="wind" icon={<Bolt size={18} />} />}
          <p className="p-coins">
            <Coin size={18} /> {save.coins.toLocaleString("en")}
          </p>
        </div>
        {mates.length ? (
          <ul className="p-mates" aria-label="Crew">
            {mates.map((c) => (
              <li key={c.id} className={c.away ? "is-away" : ""}>
                <span>{c.name}</span>
                <i>
                  <b style={{ scale: `${c.hp / c.max} 1` }} />
                </i>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="p-guide">
        <Minimap hud={hud} goal={goal?.spot ?? null} marks={caches} />
        {goal ? (
          <div className="p-goal-text">
            <p className="p-goal-text__name">{goal.quest.name}</p>
            <p>
              {goal.text}
              {goal.of > 1 ? ` (${goal.n} of ${goal.of})` : ""}
              {goal.spot ? <span> {Math.round(flat(goal.spot, hud))} m</span> : null}
            </p>
          </div>
        ) : null}
      </div>

      {hud.bark ? (
        <p className="p-bark" key={hud.bark.text} role="status">
          <b>{hud.bark.who === "thorne" ? "Captain Thorne" : "The Nameless Captain"}</b> {hud.bark.text}
        </p>
      ) : null}
      {hud.rival && !hud.boss ? (
        <div className="p-boss" role="img" aria-label={`${hud.rival.name}: ${Math.round(hud.rival.hp * 100)}% of her hull`}>
          <p>{hud.rival.lame ? `${hud.rival.name}, crippled` : hud.rival.name}</p>
          <i>
            <b style={{ scale: `${hud.rival.hp} 1` }} />
          </i>
        </div>
      ) : null}
      {hud.boss ? (
        <div className="p-boss" role="img" aria-label={`${hud.boss.name}: ${Math.round(hud.boss.hp * 100)}% health`}>
          <p>{hud.boss.name}</p>
          <i>
            <b style={{ scale: `${hud.boss.hp} 1` }} />
          </i>
        </div>
      ) : null}
      {banner ? (
        <div className={`p-banner is-${banner.state}`} key={banner.id} role="status">
          <p>{banner.title}</p>
          <h2>{banner.text}</h2>
          {banner.reward ? <p className="p-banner__reward">{rewardText(banner.reward)}</p> : null}
        </div>
      ) : place && !hud.boss ? (
        <div className="p-banner is-place" key={place}>
          <h2>{place}</h2>
        </div>
      ) : null}

      {hud.whisper > 0.15 && !hud.capturing && !hud.prompt ? (
        <p className="p-whisper" style={{ opacity: 0.35 + hud.whisper * 0.65 }}>
          <Quill size={20} /> A word is hidden near here
        </p>
      ) : hud.tower && !hud.prompt && !hud.climbing && !hud.capturing ? (
        <p className="p-whisper">Walk into the ladder to climb</p>
      ) : null}
      {hud.prompt && !hud.dead ? (
        <button type="button" className="p-prompt" onClick={() => session.adventure?.interact()}>
          {touch ? <Hand size={22} /> : <kbd>E</kbd>}
          <span>
            {hud.prompt.verb} {hud.prompt.name}
          </span>
        </button>
      ) : null}

      <div className="p-toasts" role="status">
        {toasts.map((t) => (
          <p key={t.id} className={`p-toast is-${t.kind}`}>
            {t.kind === "trophy" ? <Cup /> : t.kind === "reward" ? <Star size={18} /> : t.kind === "quest" ? <Scroll size={18} /> : null}
            <span>
              {t.kind === "reward" ? (
                <>
                  <b>{t.text}</b> {t.title}
                </>
              ) : (
                <>
                  <b>{t.title}</b> {t.text}
                </>
              )}
            </span>
          </p>
        ))}
      </div>

      <div className="p-belt">
        {hud.mode === "ship" ? (
          <>
            <button type="button" className="p-gun" disabled={hud.reload.port > 0} onClick={() => onShip("port")} aria-label="Fire the port guns">
              <Cannon size={26} />
              <span>{touch ? "Port" : "Q port"}</span>
              <i style={{ scale: `1 ${hud.reload.port}` }} />
            </button>
            <div className="p-sail" role="img" aria-label={`Sails ${Math.round(hud.sail * 100)}%, speed ${Math.round(hud.speed * 1.94)} knots`}>
              <i>
                <b style={{ scale: `1 ${hud.sail}` }} />
              </i>
              <span>{Math.round(hud.speed * 1.94)} knots</span>
            </div>
            {hud.wind ? (
              <div className={`p-wind ${hud.wind.torn ? "is-torn" : ""}`} role="img" aria-label={hud.wind.torn ? "Sails torn" : `The wind gives ${Math.round(hud.wind.draw * 100)}% of full speed`}>
                <svg viewBox="-24 -24 48 48" aria-hidden="true">
                  <circle r="21" />
                  <path d="M0-16 6 6 0 2-6 6Z" transform={`rotate(${((hud.view - hud.wind.to) * 180) / Math.PI})`} />
                </svg>
                <span>{hud.wind.torn ? "Sails torn" : hud.wind.draw > 0.95 ? "Fair wind" : hud.wind.draw > 0.65 ? "Working" : "In the wind"}</span>
              </div>
            ) : null}
            <button type="button" className="p-gun" disabled={hud.reload.starboard > 0} onClick={() => onShip("starboard")} aria-label="Fire the starboard guns">
              <Cannon size={26} />
              <span>{touch ? "Starboard" : "R starboard"}</span>
              <i style={{ scale: `1 ${hud.reload.starboard}` }} />
            </button>
          </>
        ) : (
          (["rum", "elixir"] as const).map((id, n) =>
            save.items[id] || id === "rum" ? (
              <button key={id} type="button" className="p-slot" onClick={() => onPotion(id)} disabled={!save.items[id]} aria-label={`Drink ${ITEMS.get(id)!.name}, ${save.items[id] ?? 0} left`}>
                <Flask size={24} />
                <span>{save.items[id] ?? 0}</span>
                {touch ? null : <kbd>{n + 1}</kbd>}
              </button>
            ) : null,
          )
        )}
      </div>
      {view.link === "lost" ? (
        <p className="p-lost" role="alert">
          The line has dropped. Finding your crew again…
        </p>
      ) : null}
    </div>
  );
}
