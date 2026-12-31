"use client";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import type { Difficulty, Status } from "@/lib/types";
import { DIFFICULTY_INFO } from "@/lib/modes";
import { Check, Close } from "./icons";

export function Level({ value }: { value: Difficulty }) {
  const n = { easy: 1, medium: 2, hard: 3 }[value];
  return (
    <span className="level">
      <span className="level__dots" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <i key={i} className={i <= n ? "on" : ""} />
        ))}
      </span>
      {DIFFICULTY_INFO[value].label}
    </span>
  );
}

export function StatusBadge({ status, score }: { status: Status | "new"; score: number | null }) {
  if (status === "new") return null;
  if (status === "active") return <span className="badge badge--active">In progress</span>;
  return (
    <span className={`badge badge--${status}`}>
      {status === "won" ? <Check size={14} /> : <Close size={14} />}
      {status === "won" ? "Solved" : "Missed"}
      {score ? <b>{score}</b> : null}
    </span>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="notice" role="alert">
      <p>{message}</p>
      <button type="button" className="btn btn--line btn--small" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function Countdown({ ms, onZero }: { ms: number; onZero?: () => void }) {
  const [end] = useState(() => Date.now() + ms);
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, end - Date.now())), 1000);
    return () => clearInterval(timer);
  }, [end]);
  useEffect(() => {
    if (left === 0) onZero?.();
  }, [left, onZero]);
  return (
    <span className="countdown" role="timer" aria-live="off">
      {clock(left)}
    </span>
  );
}

export function PageHead({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {lead ? <p className="lead">{lead}</p> : null}
      {children}
    </header>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-link">
      {children}
    </Link>
  );
}
