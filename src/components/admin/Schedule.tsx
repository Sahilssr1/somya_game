"use client";
import { useEffect, useState } from "react";
import { formatDay } from "@/lib/calendar";
import { api, useApi } from "@/lib/client";
import { MODE_LIST } from "@/lib/modes";
import type { Difficulty, Mode } from "@/lib/types";
import { LoadError } from "../ui";
import type { Puzzle } from "./Puzzles";

interface ScheduleView {
  today: string;
  days: { day: string; entries: { mode: Mode; puzzle_id: string; slug: string; difficulty: Difficulty; pinned: boolean }[] }[];
  freshDays: Record<Mode, number>;
}

export function Schedule() {
  const { data: loaded, error, reload } = useApi<ScheduleView>("admin/schedule");
  const { data: bank } = useApi<{ puzzles: Puzzle[] }>("admin/puzzles?status=published");
  const [data, setData] = useState<ScheduleView | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => setData(loaded), [loaded]);
  if (error) return <LoadError message={error} retry={reload} />;
  if (!data) return <div className="skeleton skeleton--tall" role="status" aria-label="Loading the schedule" />;

  const pin = async (day: string, mode: Mode, puzzleId: string | null) => {
    try {
      setData(await api<ScheduleView>("admin/schedule", { method: "PUT", body: { day, mode, puzzleId } }));
      setNote(puzzleId ? `Set for ${formatDay(day)}.` : `${formatDay(day)} is back to automatic.`);
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  return (
    <>
      <p>Each day is filled automatically at midnight India time. Choose a puzzle here to fix it to a date, for a festival or an event.</p>
      <dl className="numbers">
        {MODE_LIST.map((m) => (
          <div key={m.id}>
            <dt>{m.name}</dt>
            <dd>
              {data.freshDays[m.id]}
              <small>new puzzles left</small>
            </dd>
          </div>
        ))}
      </dl>
      <p role="status" className="fine">
        {note}
      </p>
      <div className="table-scroll">
        <table className="ranks admin-table">
          <thead>
            <tr>
              <th scope="col">Day</th>
              {MODE_LIST.map((m) => (
                <th key={m.id} scope="col">
                  {m.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.days.map(({ day, entries }) => (
              <tr key={day}>
                <th scope="row">{formatDay(day, "short")}</th>
                {MODE_LIST.map((m) => {
                  const entry = entries.find((e) => e.mode === m.id);
                  if (day === data.today) return <td key={m.id}>{entry?.slug}</td>;
                  return (
                    <td key={m.id}>
                      <select aria-label={`${m.name}, ${formatDay(day)}`} value={entry?.puzzle_id ?? ""} onChange={(e) => pin(day, m.id, e.target.value || null)}>
                        <option value="">Automatic</option>
                        {(bank?.puzzles ?? [])
                          .filter((p) => p.mode === m.id)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.slug} ({p.difficulty})
                            </option>
                          ))}
                      </select>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
