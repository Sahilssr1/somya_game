import type { Metadata } from "next";
import { Archive } from "@/components/site/Archive";
import { PageHead } from "@/components/ui";

export const metadata: Metadata = {
  title: "Puzzle archive",
  description: "Every past LingoQuest puzzle, ready to play. Catch up on the days you missed.",
  alternates: { canonical: "/archive" },
};

export default function ArchivePage() {
  return (
    <div className="wrap page">
      <PageHead title="Archive" lead="Every past puzzle is still here. Archive games earn half the usual XP and do not change your streak." />
      <Archive />
    </div>
  );
}
