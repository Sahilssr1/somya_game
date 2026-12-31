import type { GameView, Move, SessionView } from "@/lib/types";

export interface GameProps<V extends GameView> {
  session: SessionView;
  view: V;
  busy: boolean;
  /** Resolves to the new session, or null when the move was refused. */
  move: (move: Move) => Promise<SessionView | null>;
  /** Shows a short message and reads it to screen readers. */
  say: (message: string) => void;
  /** For screen readers only: something sighted players can already see. */
  tell: (message: string) => void;
}
