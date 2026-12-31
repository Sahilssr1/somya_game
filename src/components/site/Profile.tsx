"use client";
import { type FormEvent, useState } from "react";
import { formatDay } from "@/lib/calendar";
import { api } from "@/lib/client";
import { MODE_INFO } from "@/lib/modes";
import { AVATARS } from "@/lib/progress";
import type { PlayerView } from "@/lib/types";
import { Flame } from "../icons";
import { usePlayer } from "../player";
import { PageHead, TextLink } from "../ui";

function Identity({ player }: { player: PlayerView }) {
  const { set } = usePlayer();
  const [editing, setEditing] = useState(!player.name);
  const [name, setName] = useState(player.name ?? "");
  const [avatar, setAvatar] = useState(player.avatar);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      set((await api<{ player: PlayerView }>("me", { method: "PATCH", body: { avatar, ...(name.trim() ? { name } : {}) } })).player);
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  const { from, to } = player.level;
  return (
    <header className="identity">
      <span className="avatar avatar--big">{editing ? avatar : player.avatar}</span>
      <div>
        <h1>{player.name ?? "Guest player"}</h1>
        <p>
          Level {player.level.number}, {player.level.title}
        </p>
        <div className="xp" role="progressbar" aria-valuemin={from} aria-valuemax={to} aria-valuenow={player.xp} aria-label="XP towards the next level">
          <i style={{ width: `${((player.xp - from) / (to - from)) * 100}%` }} />
        </div>
        <p className="fine">
          {player.xp.toLocaleString("en-GB")} XP, {(to - player.xp).toLocaleString("en-GB")} to level {player.level.number + 1}
        </p>
      </div>
      {editing ? (
        <form onSubmit={save} className="identity__form">
          <label htmlFor="name">Public name</label>
          <input id="name" value={name} maxLength={20} autoComplete="nickname" onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? "identity-error" : "identity-help"} />
          <p id="identity-help" className="fine">
            Shown on the leaderboard. Leave it empty to stay off it.
          </p>
          {error ? (
            <p id="identity-error" className="field-error" role="alert">
              {error}
            </p>
          ) : null}
          <fieldset className="avatars">
            <legend>Letter</legend>
            {AVATARS.map((a) => (
              <label key={a}>
                <input type="radio" name="avatar" value={a} checked={avatar === a} onChange={() => setAvatar(a)} />
                <span className="avatar">{a}</span>
              </label>
            ))}
          </fieldset>
          <button className="btn btn--primary" disabled={busy}>
            Save
          </button>
        </form>
      ) : (
        <button type="button" className="btn btn--line btn--small" onClick={() => setEditing(true)}>
          Edit
        </button>
      )}
    </header>
  );
}

function Restore() {
  const { refresh, player } = usePlayer();
  const [key, setKey] = useState("");
  const [state, setState] = useState<{ error?: string; ok?: boolean }>({});
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (player && player.totals.played > 0 && !player.hasSyncKey && !confirm("This browser's current profile has no sync key, so you will not be able to come back to it. Open the other profile?")) return;
    try {
      await api("me/restore", { body: { key } });
      await refresh();
      setKey("");
      setState({ ok: true });
    } catch (err) {
      setState({ error: (err as Error).message });
    }
  };
  return (
    <form onSubmit={submit} className="stack-form">
      <label htmlFor="sync-key">Have a sync key?</label>
      <div>
        <input id="sync-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="LQ-XXXX-XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} required aria-invalid={Boolean(state.error)} aria-describedby="sync-state" />
        <button className="btn btn--line">Open profile</button>
      </div>
      <p id="sync-state" role="status" className={state.error ? "field-error" : "fine"}>
        {state.error ?? (state.ok ? "Your profile is open on this device." : "")}
      </p>
    </form>
  );
}

function Account({ player }: { player: PlayerView }) {
  const { refresh, set } = usePlayer();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const create = async () => {
    if (player.hasSyncKey && !key && !confirm("A new key replaces the old one, which will stop working. Continue?")) return;
    try {
      setKey((await api<{ key: string }>("me/key", { method: "POST", body: {} })).key);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const remove = async () => {
    if (!confirm("Delete your profile, scores and achievements for good? This cannot be undone.")) return;
    try {
      await api("me", { method: "DELETE" });
      set(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section className="account" aria-labelledby="account-title">
      <h2 id="account-title">Your devices and data</h2>
      <div className="account__grid">
        <div>
          <h3>Play on another device</h3>
          <p>Create a sync key and enter it on your other device. Treat it like a password: anyone who has it can open your profile.</p>
          {key ? (
            <p className="sync-key">
              <output>{key}</output>
              <span className="fine">Save it now. We cannot show it again.</span>
            </p>
          ) : null}
          <button type="button" className="btn btn--line" onClick={create}>
            {player.hasSyncKey ? "Replace sync key" : "Create sync key"}
          </button>
        </div>
        <div>
          <Restore />
        </div>
        <div>
          <h3>Delete your profile</h3>
          <p>This removes your name, scores, streaks and achievements at once.</p>
          <button type="button" className="btn btn--line btn--danger" onClick={remove}>
            Delete profile
          </button>
        </div>
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

const BAR_LABEL = { lingoword: "Guesses", "language-explorer": "Guesses", "lost-in-translation": "Tries", "phrase-detective": "Correct answers" } as const;

export function Profile() {
  const { player } = usePlayer();
  if (player === undefined) return <div className="skeleton skeleton--tall" role="status" aria-label="Loading your profile" />;
  if (player === null)
    return (
      <>
        <PageHead title="Your profile" lead="A profile is made for you when you start your first puzzle. There is no form to fill in and no password." />
        <div className="empty">
          <h2>Nothing here yet</h2>
          <p>
            <TextLink href="/play/lingoword">Play today's LingoWord</TextLink>
          </p>
        </div>
        <Restore />
      </>
    );
  const earned = player.achievements.filter((a) => a.earnedAt).length;
  return (
    <>
      <Identity key={`${player.joined}${player.name}`} player={player} />
      <dl className="numbers">
        <div>
          <dt>Day streak</dt>
          <dd>
            <Flame size={28} />
            {player.streak}
          </dd>
        </div>
        <div>
          <dt>Best streak</dt>
          <dd>{player.bestStreak}</dd>
        </div>
        <div>
          <dt>Played</dt>
          <dd>{player.totals.played}</dd>
        </div>
        <div>
          <dt>Solved</dt>
          <dd>{player.totals.played ? Math.round((player.totals.won / player.totals.played) * 100) : 0}%</dd>
        </div>
      </dl>
      <section aria-labelledby="weeks-title">
        <h2 id="weeks-title">Last four weeks</h2>
        <ol className="weeks">
          {player.recentDays.map((d) => (
            <li key={d.day} className={d.won ? "is-won" : d.played ? "is-played" : ""} title={`${formatDay(d.day)}: ${d.won ? "won" : d.played ? "played" : "no daily puzzle"}`}>
              <span className="sr">
                {formatDay(d.day)}: {d.won ? "won" : d.played ? "played, not won" : "not played"}
              </span>
              <span aria-hidden="true">{Number(d.day.slice(8))}</span>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="games-title">
        <h2 id="games-title">By game</h2>
        <ul className="by-game">
          {player.modes.map((m) => {
            const max = Math.max(1, ...m.distribution);
            const size = m.mode === "phrase-detective" ? 5 : m.mode === "lost-in-translation" ? 4 : 6;
            return (
              <li key={m.mode}>
                <h3>{MODE_INFO[m.mode].name}</h3>
                {m.played ? (
                  <>
                    <p>
                      {m.won} of {m.played} solved. Best score {m.best.toLocaleString("en-GB")}.
                    </p>
                    <table className="bars">
                      <caption>{BAR_LABEL[m.mode]}</caption>
                      <tbody>
                        {m.distribution.slice(0, size).map((n, i) => (
                          <tr key={i}>
                            <th scope="row">{i + 1}</th>
                            <td>
                              <span style={{ width: `${Math.max(7, (n / max) * 100)}%` }} className={n ? "on" : ""}>
                                {n}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                ) : (
                  <p>
                    Not played yet. <TextLink href={`/play/${m.mode}`}>Try it</TextLink>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="medals-title">
        <h2 id="medals-title">
          Achievements{" "}
          <small>
            {earned} of {player.achievements.length}
          </small>
        </h2>
        <ul className="medals">
          {player.achievements.map((a) => (
            <li key={a.key} className={a.earnedAt ? "is-earned" : ""}>
              <span className="medal" aria-hidden="true">
                {a.glyph}
              </span>
              <div>
                <h3>{a.name}</h3>
                <p>{a.description}</p>
                <span className="sr">{a.earnedAt ? "Earned" : "Not earned yet"}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <Account player={player} />
    </>
  );
}
