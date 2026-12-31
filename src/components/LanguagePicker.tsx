"use client";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import atlas from "@/lib/atlas.json";

const ALL = atlas.languages.filter((l) => l.guessable).sort((a, b) => a.name.localeCompare(b.name));
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function LanguagePicker({ used, disabled, onPick }: { used: string[]; disabled: boolean; onPick: (id: string) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const options = useMemo(() => {
    const q = plain(text.trim());
    const left = ALL.filter((l) => !used.includes(l.id));
    if (!q) return left;
    const starts = left.filter((l) => plain(l.name).startsWith(q));
    return [...starts, ...left.filter((l) => !starts.includes(l) && (plain(l.name).includes(q) || l.native.toLowerCase().includes(text.trim().toLowerCase())))];
  }, [text, used]);

  const pick = (choice: string) => {
    onPick(choice);
    setText("");
    setOpen(false);
    setActive(0);
    input.current?.focus({ preventScroll: true });
  };
  const move = (next: number) => {
    const i = (next + options.length) % options.length;
    setActive(i);
    document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      else if (options.length) move(active + (e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Escape") setOpen(false);
  };
  return (
    <form
      className="picker"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && text.trim() && options[active]) pick(options[active].id);
      }}
    >
      <label htmlFor={`${id}-input`}>Which language is this?</label>
      <div className="picker__row">
        <input
          ref={input}
          id={`${id}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Type or choose a language"
          value={text}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <button className="btn btn--primary" disabled={disabled || !text.trim() || !options.length}>
          Guess
        </button>
      </div>
      {open ? (
        <ul id={`${id}-list`} role="listbox" aria-label="Languages" className="picker__list" onMouseDown={(e) => e.preventDefault()}>
          {options.map((l, i) => (
            <li key={l.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setActive(i)} onClick={() => !disabled && pick(l.id)}>
              {l.name}
              <span>{l.region}</span>
            </li>
          ))}
          {options.length ? null : <li className="picker__none">No language matches “{text}”.</li>}
        </ul>
      ) : null}
    </form>
  );
}
