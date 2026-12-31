import type { Metadata } from "next";
import { Leaderboard } from "@/components/site/Leaderboard";
import { PageHead } from "@/components/ui";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Today's and this week's best LingoQuest players.",
  alternates: { canonical: "/leaderboard" },
};

export default function LeaderboardPage() {
  return (
    <div className="wrap page page--narrow">
      <PageHead title="Leaderboard" lead="Points from the four daily puzzles, finished on their own day. Ties go to the faster player." />
      <Leaderboard />
    </div>
  );
}
