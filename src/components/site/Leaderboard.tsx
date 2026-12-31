"use client";
import { useState } from "react";
import { useApi } from "@/lib/client";
import type { LeaderboardView } from "@/lib/types";
import { NameForm } from "../game/Result";
import { usePlayer } from "../player";
import { LoadError, TextLink } from "../ui";

const TABS = [
  { label: "Today", path: "period=daily&previous=0" },
  { label: "Yesterday", path: "period=daily&previous=1" },
  { label: "This week", path: "period=weekly&previous=0" },
  { label: "Last week", path: "period=weekly&previous=1" },
];

export function Leaderboard() {
  const [tab, setTab] = useState(0);
  const { data, error, reload } = useApi<LeaderboardView>(`leaderboard?${TABS[tab].path}`);
  const { set } = usePlayer();
  return (
    <>
      <fieldset className="segmented segmented--wide">
        <legend className="sr">Period</legend>
        {TABS.map((t, i) => (
          <label key={t.label}>
            <input type="radio" name="period" checked={tab === i} onChange={() => setTab(i)} />
            <span>{t.label}</span>
          </label>
        ))}
      </fieldset>
      {error ? <LoadError message={error} retry={reload} /> : null}
      {!data && !error ? <div className="skeleton skeleton--tall" role="status" aria-label="Loading the leaderboard" /> : null}
      {data ? (
        <>
          <p className="board-label">{data.label}</p>
          {data.you?.needsName ? (
            <div className="join">
              <p>You have {data.you.score.toLocaleString("en-GB")} points here. Pick a name to appear on the board.</p>
              <NameForm
                onDone={(p) => {
                  set(p);
                  reload();
                }}
              />
            </div>
          ) : null}
          {data.rows.length ? (
            <table className="ranks">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Player</th>
                  <th scope="col">Puzzles</th>
                  <th scope="col">Points</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.name} className={r.you ? "is-you" : ""}>
                    <td>{r.rank}</td>
                    <th scope="row">
                      <span className="avatar">{r.avatar}</span>
                      {r.name}
                      {r.you ? <small>You</small> : null}
                    </th>
                    <td>{r.puzzles}</td>
                    <td>{r.score.toLocaleString("en-GB")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty">
              <h2>Nobody is on this board yet</h2>
              <p>
                {tab === 0 || tab === 2 ? (
                  <>
                    Finish a daily puzzle and choose a name to take first place. <TextLink href="/play/lingoword">Play LingoWord</TextLink>
                  </>
                ) : (
                  "No named player finished a daily puzzle in this period."
                )}
              </p>
            </div>
          )}
          {data.you?.rank && !data.rows.some((r) => r.you) ? (
            <p className="your-rank">
              You are number {data.you.rank} with {data.you.score.toLocaleString("en-GB")} points.
            </p>
          ) : null}
        </>
      ) : null}
    </>
  );
}
