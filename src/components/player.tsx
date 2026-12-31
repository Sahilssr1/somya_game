"use client";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import type { PlayerView } from "@/lib/types";

interface PlayerContext {
  /** undefined while loading, null for a visitor who has not played yet */
  player: PlayerView | null | undefined;
  refresh: () => Promise<void>;
  set: (player: PlayerView | null) => void;
}
const Context = createContext<PlayerContext>({ player: undefined, refresh: async () => {}, set: () => {} });
export const usePlayer = () => useContext(Context);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [player, set] = useState<PlayerView | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    const result = await api<{ player: PlayerView | null }>("me").catch(() => null);
    set((old) => (result ? result.player : (old ?? null)));
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const value = useMemo(() => ({ player, refresh, set }), [player, refresh]);
  return <Context value={value}>{children}</Context>;
}
