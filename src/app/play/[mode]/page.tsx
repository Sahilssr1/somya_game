import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/game/GameShell";
import { MODE_INFO } from "@/lib/modes";
import { type Mode, MODES } from "@/lib/types";

type Props = { params: Promise<{ mode: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => MODES.map((mode) => ({ mode }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const info = MODE_INFO[(await params).mode as Mode];
  if (!info) return {};
  return { title: `${info.name}: ${info.tagline.toLowerCase()}`, description: info.description, alternates: { canonical: `/play/${info.id}` } };
}

export default async function DailyPage({ params }: Props) {
  const { mode } = await params;
  if (!(mode in MODE_INFO)) notFound();
  return <GameShell key={mode} mode={mode as Mode} kind="daily" />;
}
