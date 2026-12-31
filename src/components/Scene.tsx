"use client";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SceneFactory, SceneHandle } from "@/three/stage";

const KEY = "lq-3d";
const listeners = new Set<() => void>();
let capable: boolean | null = null;

/** 3D needs WebGL 2 on real graphics hardware. Software rendering would be slower than the flat game. */
function canRender(): boolean {
  if (capable !== null) return capable;
  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return (capable = false);
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return (capable = false);
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    capable = !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    capable = false;
  }
  return capable;
}

function snapshot(): boolean {
  let choice: string | null = null;
  try {
    choice = localStorage.getItem(KEY);
  } catch {
    /* storage is blocked: decide from the hardware */
  }
  return choice === "on" || (choice !== "off" && canRender());
}
/** Set where another 3D world is already running, so that games inside it stay flat. */
export const FlatOnly = createContext(false);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const use3d = () => useSyncExternalStore(subscribe, snapshot, () => false);
export function set3d(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* nothing to remember it with */
  }
  listeners.forEach((l) => l());
}

interface Props<P> {
  load: () => Promise<{ create: SceneFactory<P> }>;
  props: P;
  className?: string;
  /** The flat version. It stays in the page underneath, so the game works without 3D and with a screen reader. */
  children: ReactNode;
}

export function Scene<P>({ load, props, className = "", children }: Props<P>) {
  const flatOnly = useContext(FlatOnly);
  const able = use3d();
  const wanted = able && !flatOnly;
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<SceneHandle<P> | null>(null);
  const latest = useRef(props);
  const loader = useRef(load);
  const [state, setState] = useState<"flat" | "live" | "failed">("flat");
  latest.current = props;

  useEffect(() => {
    if (!wanted || !host.current) return;
    let gone = false;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const element = host.current;
    const given = latest.current;
    loader
      .current()
      .then(({ create }) => (gone ? null : create(element, given, { calm, onLost: () => setState("failed") })))
      .then((scene) => {
        if (!scene) return;
        if (gone) return scene.dispose();
        handle.current = scene;
        if (latest.current !== given) scene.update(latest.current);
        setState("live");
      })
      .catch((error) => {
        console.warn("3D is not available, so the flat version is shown.", error);
        element.replaceChildren();
        if (!gone) setState("failed");
      });
    return () => {
      gone = true;
      handle.current?.dispose();
      handle.current = null;
      setState("flat");
    };
  }, [wanted]);
  useEffect(() => handle.current?.update(props), [props]);

  return (
    <div className={`scene ${wanted && state !== "failed" ? "scene--on" : ""} ${state === "live" ? "scene--live" : ""} ${className}`}>
      <div ref={host} className="scene__view" />
      <div className="scene__flat">{children}</div>
    </div>
  );
}

export function Toggle3d() {
  const on = use3d();
  return (
    <button type="button" className="icon-btn toggle-3d" aria-pressed={on} onClick={() => set3d(!on)} aria-label="3D scenes">
      3D
    </button>
  );
}
