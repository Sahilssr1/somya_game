"use client";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiError, api } from "@/lib/client";
import { PageHead } from "../ui";
import { Puzzles } from "./Puzzles";
import { Schedule } from "./Schedule";

export function Admin() {
  const [state, setState] = useState<"loading" | "in" | "out" | "off">("loading");
  const [tab, setTab] = useState<"puzzles" | "schedule">("puzzles");
  const [error, setError] = useState("");
  const check = useCallback(async () => {
    try {
      await api("admin/session");
      setState("in");
    } catch (e) {
      const err = e as ApiError;
      setState(err.code === "admin_off" ? "off" : "out");
      if (err.code !== "sign_in") setError(err.message);
    }
  }, []);
  useEffect(() => {
    void check();
  }, [check]);

  const login = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    try {
      await api("admin/session", { body: { password: new FormData(e.currentTarget).get("password") } });
      setState("in");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (state === "loading") return <div className="skeleton skeleton--tall" role="status" aria-label="Loading" />;
  if (state !== "in")
    return (
      <>
        <PageHead title="Content admin" />
        {state === "off" ? (
          <p role="alert">{error}</p>
        ) : (
          <form className="stack-form" onSubmit={login}>
            <label htmlFor="password">Admin password</label>
            <div>
              <input id="password" name="password" type="password" autoComplete="current-password" required />
              <button className="btn btn--primary">Sign in</button>
            </div>
            {error ? (
              <p className="field-error" role="alert">
                {error}
              </p>
            ) : null}
          </form>
        )}
      </>
    );
  return (
    <div className="admin">
      <PageHead title="Content admin">
        <div className="admin__bar">
          <fieldset className="segmented">
            <legend className="sr">Section</legend>
            {(["puzzles", "schedule"] as const).map((t) => (
              <label key={t}>
                <input type="radio" name="tab" checked={tab === t} onChange={() => setTab(t)} />
                <span>{t === "puzzles" ? "Puzzles" : "Schedule"}</span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn btn--line btn--small"
            onClick={async () => {
              await api("admin/session", { method: "DELETE" }).catch(() => {});
              setState("out");
            }}
          >
            Sign out
          </button>
        </div>
      </PageHead>
      {tab === "puzzles" ? <Puzzles /> : <Schedule />}
    </div>
  );
}
