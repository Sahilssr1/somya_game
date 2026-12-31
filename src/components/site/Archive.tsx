"use client";
import Link from "next/link";
import { useState } from "react";
import { formatDay } from "@/lib/calendar";
import { useApi } from "@/lib/client";
import { MODE_INFO } from "@/lib/modes";
import type { ArchiveView } from "@/lib/types";
import { Level, LoadError, StatusBadge } from "../ui";

const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthName = (month: string) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

export function Archive() {
  const [month, setMonth] = useState<string | null>(null);
  const { data, error, reload } = useApi<ArchiveView>(`archive${month ? `?month=${month}` : ""}`);
  if (error) return <LoadError message={error} retry={reload} />;
  const shown = month ?? data?.today.slice(0, 7);
  return (
    <>
      <div className="months">
        <button type="button" className="btn btn--line btn--small" disabled={!data || !shown || shown <= data.epoch.slice(0, 7)} onClick={() => setMonth(shift(shown!, -1))}>
          Earlier
        </button>
        <h2 aria-live="polite">{shown ? monthName(shown) : "\u00a0"}</h2>
        <button type="button" className="btn btn--line btn--small" disabled={!data || !shown || shown >= data.today.slice(0, 7)} onClick={() => setMonth(shift(shown!, 1))}>
          Later
        </button>
      </div>
      {data ? (
        <ol className="days">
          {data.days.map((d) => (
            <li key={d.day}>
              <h3>
                <span>No. {d.number}</span>
                {d.day === data.today ? "Today" : formatDay(d.day)}
              </h3>
              <ul>
                {d.modes.map((m) => (
                  <li key={m.mode}>
                    <Link href={d.day === data.today ? `/play/${m.mode}` : `/play/${m.mode}/${d.day}`} className={`day-link day-link--${m.status}`}>
                      <span>{MODE_INFO[m.mode].name}</span>
                      {m.status === "new" ? <Level value={m.difficulty} /> : <StatusBadge status={m.status} score={m.score} />}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : (
        <div className="skeleton skeleton--tall" role="status" aria-label="Loading the archive" />
      )}
    </>
  );
}
