import type { Metadata } from "next";
import { VoyageGame } from "@/components/voyage/VoyageGame";
import "@/styles/voyage.css";

export const metadata: Metadata = {
  title: "The Lost Lexicon: a pirate word adventure",
  description: "Sail a pirate ship between five islands, fight off raiders and solve a mystery word on each one to put a lost book back together.",
  alternates: { canonical: "/voyage" },
};

export default function VoyagePage() {
  return <VoyageGame />;
}
