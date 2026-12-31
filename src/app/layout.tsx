import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Motion } from "@/components/Motion";
import { PlayerProvider } from "@/components/player";
import { Footer } from "@/components/site/Footer";
import { Header } from "@/components/site/Header";
import { SITE_URL } from "@/lib/site";
import { fontVariables } from "./fonts";
import "@/styles/global.css";
import "@/styles/site.css";
import "@/styles/game.css";

const title = "LingoQuest by Somya Translators | Daily language puzzles";
const description =
  "Four daily language puzzles: guess borrowed words, name languages from their script, decode lost idioms and solve translation cases. Free, with no sign-up.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: "%s | LingoQuest" },
  description,
  applicationName: "LingoQuest",
  openGraph: { type: "website", siteName: "LingoQuest by Somya Translators", title, description, locale: "en_GB" },
  twitter: { card: "summary_large_image", title, description },
};
export const viewport: Viewport = { themeColor: "#faf6ec", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <Motion>
          <PlayerProvider>
            <Header />
            <main id="main" tabIndex={-1}>
              {children}
            </main>
            <Footer />
          </PlayerProvider>
        </Motion>
      </body>
    </html>
  );
}
