export const SITE_URL = (() => {
  const host = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) return "http://localhost:3000";
  return (host.startsWith("http") ? host : `https://${host}`).replace(/\/$/, "");
})();

const SOMYA = (process.env.NEXT_PUBLIC_SOMYA_URL ?? "https://somya-website-theta.vercel.app").replace(/\/$/, "");
/** Marks visits from the game in Somya's own analytics. */
const link = (path: string) => `${SOMYA}${path}?utm_source=lingoquest&utm_medium=referral`;

export const SOMYA_LINKS = {
  home: link("/"),
  quote: link("/get-quote/"),
  languages: link("/languages/"),
  about: link("/about-us/"),
  services: [
    { name: "Translation", text: "Contracts, clinical trials, manuals and certified documents.", href: link("/translation-services/") },
    { name: "Localization", text: "Websites, software and apps that feel made for each market.", href: link("/localization-services/") },
    { name: "Interpretation", text: "Conferences, meetings and calls, on site or remote.", href: link("/interpretation-services/") },
  ],
};
