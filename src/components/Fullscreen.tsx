"use client";
import { type RefObject, useCallback, useEffect, useState } from "react";
import { Expand, Shrink } from "./icons";

/**
 * Full screen for one element. iPhones have no full-screen API for pages, so there the element
 * is pinned over the whole window instead, which hides everything the site itself draws.
 */
export function useFullscreen(target: RefObject<HTMLElement | null>) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const change = () => setOn(document.fullscreenElement !== null && document.fullscreenElement === target.current);
    // A button and a menu can both show this state, so pinning is announced as well.
    const pinned = () => setOn(target.current?.classList.contains("is-pinned") ?? false);
    document.addEventListener("fullscreenchange", change);
    window.addEventListener("lq-pinned", pinned);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      window.removeEventListener("lq-pinned", pinned);
    };
  }, [target]);

  const pin = useCallback(
    (pinned: boolean) => {
      target.current?.classList.toggle("is-pinned", pinned);
      document.documentElement.classList.toggle("has-pinned", pinned);
      window.dispatchEvent(new Event("lq-pinned"));
    },
    [target],
  );
  // Leaving the page must not leave the document locked.
  useEffect(() => () => document.documentElement.classList.remove("has-pinned"), []);
  useEffect(() => {
    if (!on) return;
    const escape = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && !document.querySelector("dialog[open]") && pin(false);
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [on, pin]);

  const toggle = useCallback(async () => {
    const element = target.current;
    if (!element) return;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (element.classList.contains("is-pinned")) return pin(false);
    try {
      if (!document.fullscreenEnabled) throw new Error("unsupported");
      await element.requestFullscreen({ navigationUI: "hide" });
    } catch {
      pin(true);
    }
  }, [target, pin]);
  return { on, toggle };
}

export function FullscreenButton({ target }: { target: RefObject<HTMLElement | null> }) {
  const { on, toggle } = useFullscreen(target);
  return (
    <button type="button" className="icon-btn" onClick={toggle} aria-label={on ? "Leave full screen" : "Full screen"}>
      {on ? <Shrink size={22} /> : <Expand size={22} />}
    </button>
  );
}
