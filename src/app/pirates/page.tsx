import type { Metadata, Viewport } from "next";
import { IM_Fell_English } from "next/font/google";
import { Pirates } from "@/pirates/ui/Pirates";
import "@/styles/pirates.css";

const fell = IM_Fell_English({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-fell" });
const description = "A 3D pirate adventure for one to six players. Sail five islands, fight the Red Errata and win back lost words in Spanish, French, German, Italian, Portuguese or Hindi.";

export const metadata: Metadata = {
  title: "Pirates of the Lost Words: a multiplayer 3D word adventure",
  description,
  alternates: { canonical: "/pirates" },
  openGraph: { type: "website", siteName: "LingoQuest by Somya Translators", title: "Pirates of the Lost Words", description, images: ["/pirates.jpg"] },
};
export const viewport: Viewport = { themeColor: "#0b161b" };

export default function PiratesPage() {
  return (
    <div className={fell.variable}>
      <Pirates />
    </div>
  );
}
