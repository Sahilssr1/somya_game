import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LingoQuest by Somya Translators",
    short_name: "LingoQuest",
    description: "Four daily language puzzles.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf6ec",
    theme_color: "#faf6ec",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
