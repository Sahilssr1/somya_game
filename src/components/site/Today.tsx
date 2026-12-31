"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDay, PUZZLE_TIMEZONE_LABEL } from "@/lib/calendar";
import { useApi } from "@/lib/client";
import { MODE_INFO, MODE_LIST } from "@/lib/modes";
import type { TodayView } from "@/lib/types";
import { ArrowRight, Flame } from "../icons";
import { usePlayer } from "../player";
import { Countdown, Level, LoadError, StatusBadge, TextLink } from "../ui";
import { ModeArt } from "./ModeArt";

export function HeroActions() {
  const { data } = useApi<TodayView>("today");
  const next = data?.modes.find((m) => m.status === "active") ?? data?.modes.find((m) => m.status === "new");
  const started = data?.modes.some((m) => m.status !== "new");
  const done = data && !next;
  return (
    <div className="button-row">
      <Link className="btn btn--primary btn--large" href={done ? "/practice" : `/play/${next?.mode ?? "lingoword"}`}>
        {done ? "Keep practising" : started ? `Continue with ${MODE_INFO[next!.mode].name}` : "Play today's puzzles"}
        <ArrowRight />
      </Link>
      <Link className="btn btn--line btn--large" href="/how-to-play">
        How it works
      </Link>
    </div>
  );
}

export function TodayBoard() {
  const { data, error, reload } = useApi<TodayView>("today");
  const router = useRouter();
  return (
    <section className="wrap today" aria-labelledby="today-title">
      <div className="section-head">
        <h2 id="today-title">{data ? formatDay(data.day) : "Today"}</h2>
        <p>
          {data ? (
            <>
              Puzzle no. {data.number}. New set in <Countdown ms={data.resetsInMs} onZero={() => (reload(), router.refresh())} />
            </>
          ) : (
            `A new set every day at ${PUZZLE_TIMEZONE_LABEL}`
          )}
        </p>
      </div>
      {error ? <LoadError message={error} retry={reload} /> : null}
      <ul className="modes">
        {MODE_LIST.map((mode) => {
          const status = data?.modes.find((m) => m.mode === mode.id);
          return (
            <li key={mode.id} className={`mode mode--${mode.id}`}>
              <Link href={`/play/${mode.id}`}>
                <ModeArt mode={mode.id} />
                <div className="mode__text">
                  <h3>{mode.name}</h3>
                  <p>{mode.description}</p>
                  <div className="mode__meta">
                    {status ? <Level value={status.difficulty} /> : <span className="level">&nbsp;</span>}
                    {status && status.status !== "new" ? <StatusBadge status={status.status} score={status.score} /> : <span className="mode__time">{mode.time}</span>}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      {data && data.playersToday > 0 ? (
        <p className="today__count">
          {data.playersToday === 1 ? "One player has" : `${data.playersToday.toLocaleString("en-GB")} players have`} finished a puzzle today.{" "}
          <TextLink href="/leaderboard">See the leaderboard</TextLink>
        </p>
      ) : null}
    </section>
  );
}

export function Featured() {
  const { data } = useApi<TodayView>("today");
  if (data && !data.featured.length) return null;
  return (
    <section className="wrap featured" aria-labelledby="featured-title">
      <div className="section-head">
        <h2 id="featured-title">Worth a look back</h2>
        <TextLink href="/archive">Browse the archive</TextLink>
      </div>
      <ul className="featured__list">
        {(data?.featured ?? [null, null, null]).map((f, i) =>
          f ? (
            <li key={f.mode}>
              <Link href={`/play/${f.mode}/${f.day}`}>
                <p className="featured__teaser" dir="auto">
                  {f.teaser}
                </p>
                <p className="featured__meta">
                  <span>
                    {f.label}, no. {f.number}
                  </span>
                  <Level value={f.difficulty} />
                </p>
              </Link>
            </li>
          ) : (
            <li key={i} className="skeleton" aria-hidden="true" />
          ),
        )}
      </ul>
    </section>
  );
}

export function YourRecord() {
  const { player } = usePlayer();
  const { data } = useApi<TodayView>("today");
  const played = player && player.totals.played > 0;
  return (
    <section className="record" aria-labelledby="record-title">
      <div className="wrap record__inner">
        <div className="record__text">
          <h2 id="record-title">{played ? (player.name ? `${player.name}, so far` : "Your record so far") : "Your record starts with one puzzle"}</h2>
          {played ? (
            <p>
              Level {player.level.number}, {player.level.title}. {player.level.to - player.xp} XP to the next level.
            </p>
          ) : (
            <p>Win any daily puzzle to begin a streak. Points, levels and achievements are saved in this browser, and you can move them to another device.</p>
          )}
          {played ? <TextLink href="/profile">Open your profile</TextLink> : null}
        </div>
        {played ? (
          <dl className="record__stats">
            <div>
              <dt>Day streak</dt>
              <dd>
                <Flame size={30} />
                {player.streak}
              </dd>
            </div>
            <div>
              <dt>Best streak</dt>
              <dd>{player.bestStreak}</dd>
            </div>
            <div>
              <dt>Solved</dt>
              <dd>
                {player.totals.won}
                <small>of {player.totals.played}</small>
              </dd>
            </div>
            <div>
              <dt>XP</dt>
              <dd>{player.xp.toLocaleString("en-GB")}</dd>
            </div>
          </dl>
        ) : (
          <ol className="record__days" aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <li key={i} className={i === 0 && data ? "is-now" : ""} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
