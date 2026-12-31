import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="wrap page lost-page">
      <p className="lost-page__tiles" aria-hidden="true">
        {["4", "0", "4"].map((n, i) => (
          <span key={i} className={`gtile gtile--${["blue", "gold", "blue"][i]}`}>
            {n}
          </span>
        ))}
      </p>
      <h1>This page got lost in translation</h1>
      <p className="lead">The puzzle may not be published yet, or the address may have a typo.</p>
      <div className="button-row">
        <Link className="btn btn--primary" href="/">
          Today's puzzles
        </Link>
        <Link className="btn btn--line" href="/archive">
          Archive
        </Link>
      </div>
    </div>
  );
}
