import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { MODES } from "@/lib/types";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    ...MODES.map((m) => ({ url: `${SITE_URL}/play/${m}`, changeFrequency: "daily" as const, priority: 0.9 })),
    ...["pirates", "voyage", "practice", "archive", "leaderboard", "how-to-play"].map((p) => ({ url: `${SITE_URL}/${p}`, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
