"use client";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import atlas from "@/lib/atlas.json";
import { ApiError, api, useApi } from "@/lib/client";
import { MODE_LIST } from "@/lib/modes";
import { DIFFICULTIES, type Difficulty, type Mode } from "@/lib/types";
import { LoadError } from "../ui";
import { type Data, emptyData, type Field, FIELDS, QUESTION_FIELDS } from "./fields";

export interface Puzzle {
  id: string;
  slug: string;
  mode: Mode;
  difficulty: Difficulty;
  pool: "daily" | "practice";
  status: "published" | "draft" | "retired";
  reviewed: boolean;
  data: Data;
  last_day?: string | null;
}

function title(p: Puzzle): string {
  const d = p.data as Record<string, string>;
  return d.word ?? d.phrase ?? d.literal ?? d.title ?? p.slug;
}

function Fields({ fields, data, prefix, onChange }: { fields: Field[]; data: Data; prefix: string; onChange: (data: Data) => void }) {
  return fields.map((f) => {
    const id = `${prefix}-${f.key}`;
    const value = f.lines ? ((data[f.key] as string[]) ?? []).join("\n") : ((data[f.key] as string) ?? "");
    const change = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      onChange({ ...data, [f.key]: f.lines ? e.target.value.split("\n") : e.target.value });
    return (
      <div key={f.key} className="field">
        <label htmlFor={id}>{f.label}</label>
        {f.language ? (
          <select id={id} value={value} onChange={change} required>
            <option value="">Choose</option>
            {[...atlas.languages].sort((a, b) => a.name.localeCompare(b.name)).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        ) : f.long || f.lines ? (
          <textarea id={id} value={value} onChange={change} rows={f.lines ?? 3} dir="auto" />
        ) : (
          <input id={id} value={value} onChange={change} dir="auto" />
        )}
        {f.help ? <p className="fine">{f.help}</p> : null}
      </div>
    );
  });
}

function Editor({ puzzle, onClose }: { puzzle: Puzzle; onClose: (changed: boolean) => void }) {
  const [p, setP] = useState(puzzle);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const patch = (x: Partial<Puzzle>) => setP((old) => ({ ...old, ...x }));

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setErrors([]);
    try {
      await work();
      onClose(true);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.issues.length ? err.issues : [err.message]);
    }
    setBusy(false);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    const clean = (d: Data): Data => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) && typeof v[0] !== "object" ? v.map((s) => String(s).trim()).filter(Boolean) : v]));
    const data = p.mode === "phrase-detective" ? { ...p.data, questions: (p.data.questions as Data[]).map(clean) } : clean(p.data);
    const body = { mode: p.mode, slug: p.slug, difficulty: p.difficulty, pool: p.pool, status: p.status, reviewed: p.reviewed, data };
    void run(() => api(p.id ? `admin/puzzles/${p.id}` : "admin/puzzles", { method: p.id ? "PUT" : "POST", body }));
  };
  return (
    <dialog ref={ref} className="sheet sheet--wide" onCancel={(e) => (e.preventDefault(), onClose(false))} aria-labelledby="editor-title">
      <form className="sheet__body editor" onSubmit={save}>
        <h2 id="editor-title">{p.id ? "Edit puzzle" : "New puzzle"}</h2>
        <div className="editor__meta">
          <div className="field">
            <label htmlFor="e-mode">Game</label>
            <select id="e-mode" value={p.mode} disabled={Boolean(p.id)} onChange={(e) => patch({ mode: e.target.value as Mode, data: emptyData(e.target.value as Mode) })}>
              {MODE_LIST.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="e-difficulty">Difficulty</label>
            <select id="e-difficulty" value={p.difficulty} onChange={(e) => patch({ difficulty: e.target.value as Difficulty })}>
              {DIFFICULTIES.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="e-pool">Use in</label>
            <select id="e-pool" value={p.pool} onChange={(e) => patch({ pool: e.target.value as Puzzle["pool"] })}>
              <option value="daily">Daily puzzle</option>
              <option value="practice">Practice only</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="e-status">Status</label>
            <select id="e-status" value={p.status} onChange={(e) => patch({ status: e.target.value as Puzzle["status"] })}>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="retired">Retired</option>
            </select>
          </div>
          <div className="field field--full">
            <label htmlFor="e-slug">Internal name</label>
            <input id="e-slug" value={p.slug} onChange={(e) => patch({ slug: e.target.value })} required />
            <p className="fine">Lowercase letters, numbers and hyphens. Players never see it.</p>
          </div>
        </div>
        {p.mode === "phrase-detective" ? (
          <>
            <div className="field">
              <label htmlFor="e-title">Case title</label>
              <input id="e-title" value={(p.data.title as string) ?? ""} onChange={(e) => patch({ data: { ...p.data, title: e.target.value } })} />
            </div>
            {(p.data.questions as Data[]).map((q, i) => (
              <details key={i} open={!p.id && i === 0}>
                <summary>
                  Question {i + 1}: {(q.prompt as string) || "empty"}
                </summary>
                <Fields fields={QUESTION_FIELDS} data={q} prefix={`q${i}`} onChange={(next) => patch({ data: { ...p.data, questions: (p.data.questions as Data[]).map((x, j) => (j === i ? next : x)) } })} />
              </details>
            ))}
          </>
        ) : (
          <Fields fields={FIELDS[p.mode]} data={p.data} prefix="f" onChange={(data) => patch({ data })} />
        )}
        <label className="check">
          <input type="checkbox" checked={p.reviewed} onChange={(e) => patch({ reviewed: e.target.checked })} />
          Checked by a linguist
        </label>
        {errors.length ? (
          <div role="alert">
            <ul className="field-error">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="button-row">
          <button className="btn btn--primary" disabled={busy}>
            Save puzzle
          </button>
          <button type="button" className="btn btn--line" onClick={() => onClose(false)}>
            Cancel
          </button>
          {p.id ? (
            <button type="button" className="btn btn--line btn--danger" disabled={busy} onClick={() => confirm("Delete this puzzle?") && run(() => api(`admin/puzzles/${p.id}`, { method: "DELETE" }))}>
              Delete
            </button>
          ) : null}
        </div>
      </form>
    </dialog>
  );
}

export function Puzzles() {
  const [filter, setFilter] = useState({ mode: "", status: "", q: "", unreviewed: "" });
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const { data, error, reload } = useApi<{ puzzles: Puzzle[] }>(`admin/puzzles?${query}`);
  const [editing, setEditing] = useState<Puzzle | null>(null);
  const [note, setNote] = useState("");
  const set = (key: keyof typeof filter) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilter((f) => ({ ...f, [key]: e.target.value }));

  const download = () => {
    const rows = data!.puzzles.map(({ mode, slug, difficulty, pool, status, reviewed, data: d }) => ({ mode, slug, difficulty, pool, status, reviewed, data: d }));
    const url = URL.createObjectURL(new Blob([JSON.stringify({ puzzles: rows }, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "lingoquest-puzzles.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const { imported } = await api<{ imported: number }>("admin/import", { body: { puzzles: Array.isArray(parsed) ? parsed : parsed.puzzles } });
      setNote(`Imported ${imported} puzzles. Those without a status are drafts.`);
      reload();
    } catch (err) {
      setNote(err instanceof SyntaxError ? "That file is not valid JSON." : (err as Error).message);
    }
  };

  return (
    <>
      <div className="filters">
        <div className="field">
          <label htmlFor="p-q">Search</label>
          <input id="p-q" type="search" value={filter.q} onChange={set("q")} />
        </div>
        <div className="field">
          <label htmlFor="p-mode">Game</label>
          <select id="p-mode" value={filter.mode} onChange={set("mode")}>
            <option value="">All games</option>
            {MODE_LIST.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="p-status">Status</label>
          <select id="p-status" value={filter.status} onChange={set("status")}>
            <option value="">Any status</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="retired">Retired</option>
          </select>
        </div>
        <label className="check">
          <input type="checkbox" checked={filter.unreviewed === "1"} onChange={(e) => setFilter((f) => ({ ...f, unreviewed: e.target.checked ? "1" : "" }))} />
          Not yet checked
        </label>
      </div>
      <div className="button-row">
        <button
          type="button"
          className="btn btn--primary btn--small"
          onClick={() => {
            const mode = (filter.mode || "lingoword") as Mode;
            setEditing({ id: "", slug: "", mode, difficulty: "medium", pool: "daily", status: "draft", reviewed: false, data: emptyData(mode) });
          }}
        >
          New puzzle
        </button>
        <button type="button" className="btn btn--line btn--small" onClick={download} disabled={!data?.puzzles.length}>
          Export this list
        </button>
        <label className="btn btn--line btn--small file">
          Import JSON
          <input type="file" accept="application/json,.json" onChange={upload} />
        </label>
      </div>
      <p role="status" className="fine">
        {note || (data ? `${data.puzzles.length} puzzles` : "")}
      </p>
      {error ? <LoadError message={error} retry={reload} /> : null}
      {data ? (
        <div className="table-scroll">
          <table className="ranks admin-table">
            <thead>
              <tr>
                <th scope="col">Puzzle</th>
                <th scope="col">Game</th>
                <th scope="col">Level</th>
                <th scope="col">Status</th>
                <th scope="col">Checked</th>
                <th scope="col">Scheduled</th>
              </tr>
            </thead>
            <tbody>
              {data.puzzles.map((p) => (
                <tr key={p.id}>
                  <th scope="row">
                    <button type="button" className="text-link" onClick={() => setEditing(p)}>
                      {title(p)}
                    </button>
                  </th>
                  <td>{MODE_LIST.find((m) => m.id === p.mode)!.name}</td>
                  <td>{p.difficulty}</td>
                  <td>
                    {p.status}
                    {p.pool === "practice" ? ", practice" : ""}
                  </td>
                  <td>{p.reviewed ? "Yes" : "No"}</td>
                  <td>{p.last_day ?? "Not yet"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {editing ? (
        <Editor
          key={editing.id || "new"}
          puzzle={editing}
          onClose={(changed) => {
            setEditing(null);
            if (changed) {
              setNote("Saved.");
              reload();
            }
          }}
        />
      ) : null}
    </>
  );
}
