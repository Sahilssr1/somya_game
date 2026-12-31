"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="wrap page lost-page">
      <h1>Something went wrong</h1>
      <p className="lead">Your finished puzzles are saved. Try again, and the page should come back.</p>
      <button type="button" className="btn btn--primary" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
