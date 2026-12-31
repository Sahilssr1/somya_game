"use client";
import { useEffect, useState } from "react";

type Row = { tiles: string[]; from: string; rtl?: boolean };
/** Each greeting is already split into the units a reader of that script would call a letter. */
const COLUMNS: Row[][] = [
  [
    { tiles: ["H", "E", "L", "L", "O"], from: "English" },
    { tiles: ["H", "A", "L", "L", "O"], from: "German" },
    { tiles: ["C", "I", "A", "O"], from: "Italian" },
  ],
  [
    { tiles: ["न", "म", "स्", "ते"], from: "Hindi" },
    { tiles: ["வ", "ண", "க்", "க", "ம்"], from: "Tamil" },
    { tiles: ["ন", "ম", "স্কা", "র"], from: "Bengali" },
  ],
  [
    { tiles: ["П", "Р", "И", "В", "Е", "Т"], from: "Russian" },
    { tiles: ["Γ", "Ε", "Ι", "Α"], from: "Greek" },
    { tiles: ["С", "А", "Л", "Е", "М"], from: "Kazakh" },
  ],
  [
    { tiles: ["안", "녕"], from: "Korean" },
    { tiles: ["你", "好"], from: "Mandarin" },
    { tiles: ["や", "あ"], from: "Japanese" },
  ],
  [
    { tiles: ["ש", "ל", "ו", "ם"], from: "Hebrew", rtl: true },
    { tiles: ["ሰ", "ላ", "ም"], from: "Amharic" },
    { tiles: ["H", "O", "L", "A"], from: "Spanish" },
  ],
];
const TONES = [
  ["ink", "gold", "ink", "blue", "ink", "gold"],
  ["blue", "blue", "gold", "ink", "blue"],
  ["ink", "blue", "ink", "gold", "blue", "ink"],
  ["gold", "blue", "ink"],
  ["blue", "ink", "gold", "blue"],
];

/** Decorative: one row turns over at a time. It stands still for people who prefer less motion. */
export function GreetingBoard() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => !document.hidden && setStep((s) => s + 1), 2200);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="greetings" aria-hidden="true">
      {COLUMNS.map((column, r) => {
        const turns = Math.floor((step + COLUMNS.length - 1 - r) / COLUMNS.length);
        const row = column[turns % column.length];
        return (
          <div key={r} className="greetings__row" dir={row.rtl ? "rtl" : "ltr"}>
            {row.tiles.map((t, i) => (
              <span key={`${turns}-${i}`} className={`gtile gtile--${TONES[r][i % TONES[r].length]} ${turns ? "gtile--turn" : ""}`} style={{ animationDelay: `${i * 70}ms` }}>
                {t}
              </span>
            ))}
            <small dir="ltr">{row.from}</small>
          </div>
        );
      })}
    </div>
  );
}
