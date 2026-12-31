import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/game/GameShell";
import { EPOCH, formatDay, isDay, puzzleDay } from "@/lib/calendar";
import { MODE_INFO } from "@/lib/modes";
import { DIFFICULTIES, type Difficulty, type Mode } from "@/lib/types";

type Props = { params: Promise<{ mode: string; when: string }>; searchParams: Promise<{ level?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { mode, when } = await params;
  const info = MODE_INFO[mode as Mode];
  if (!info) return {};
  return {
    title: when === "practice" ? `${info.name} practice` : isDay(when) ? `${info.name}, ${formatDay(when)}` : info.name,
    description: info.description,
    robots: when === "practice" ? undefined : { index: false },
  };
}

/** /play/lingoword/practice, or /play/lingoword/2027-01-05 for the archive. */
export default async function OtherPage({ params, searchParams }: Props) {
  const { mode, when } = await params;
  if (!(mode in MODE_INFO)) notFound();
  if (when === "practice") {
    const { level } = await searchParams;
    return <GameShell key={`${mode}${level}`} mode={mode as Mode} kind="practice" level={DIFFICULTIES.includes(level as Difficulty) ? (level as Difficulty) : undefined} />;
  }
  if (!isDay(when) || when < EPOCH || when > puzzleDay()) notFound();
  return <GameShell key={when} mode={mode as Mode} kind={when === puzzleDay() ? "daily" : "archive"} day={when} />;
}
