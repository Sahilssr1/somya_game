import type { ReactNode } from "react";

const icon = (children: ReactNode) =>
  function Icon({ size = 20 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    );
  };

export const ArrowRight = icon(<path d="M5 12h14M13 6l6 6-6 6" />);
export const Check = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const Close = icon(<path d="M6 6l12 12M18 6 6 18" />);
export const Menu = icon(<path d="M4 8h16M4 16h16" />);
export const Flame = icon(<path d="M12 3c.6 3.4 5 5.4 5 10.2A5 5 0 0 1 12 18.5a5 5 0 0 1-5-5.2c0-2 .9-3.3 1.9-4.3.3 1.5 1 2.3 1.9 2.700C10.6 8.5 10.9 5.3 12 3Z" />);
export const SoundOn = icon(<><path d="M4 10v4h3.5L12 18V6L7.5 10H4Z" /><path d="M15.5 9.500a3.6 3.6 0 0 1 0 5M18 7a7 7 0 0 1 0 10" /></>);
export const SoundOff = icon(<><path d="M4 10v4h3.5L12 18V6L7.5 10H4Z" /><path d="m16 10 4 4M20 10l-4 4" /></>);
export const Backspace = icon(<><path d="M9 6h11v12H9l-6-6 6-6Z" /><path d="m12.5 10 4 4M16.5 10l-4 4" /></>);
export const Bulb = icon(<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.5 10.900c.6.5 1 1.1 1 1.900V16h5v-.2c0-.8.4-1.4 1-1.900A6 6 0 0 0 12 3Z" />);
export const Share = icon(<><path d="M12 15V4M8 7.5 12 3.5l4 4" /><path d="M5 12v7h14v-7" /></>);
export const Expand = icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const Shrink = icon(<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />);
export const Gear = icon(<><circle cx="12" cy="12" r="3.2" /><path d="M12 3.5v2.300M12 18.200v2.300M3.5 12h2.300M18.2 12h2.300M6 6l1.6 1.600M16.4 16.4 18 18M18 6l-1.6 1.600M7.6 16.4 6 18" /></>);
export const Help = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M9.7 9.500a2.4 2.4 0 1 1 3.5 2.100c-.8.4-1.2.9-1.2 1.900M12 16.500v.1" /></>);
export const Heart = ({ size = 20, filled = true }: { size?: number; filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
    <path d="M12 19.500S4.5 15.3 4.5 9.700A4 4 0 0 1 12 7.800a4 4 0 0 1 7.5 1.900c0 5.6-7.5 9.8-7.5 9.800Z" />
  </svg>
);

/** The LingoQuest mark: an L on a tile with a dot below, like the ḷ of a phonetic transcription. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="12" fill="#2347c5" />
      <path d="M20 10h14v3.200l-4 .8v23h10.200l2-7H45l-.8 11H20v-3.200l4-.8V14l-4-.8Z" fill="#fffdf7" />
      <circle cx="32" cy="51.5" r="4.5" fill="#e3b23c" />
    </svg>
  );
}
