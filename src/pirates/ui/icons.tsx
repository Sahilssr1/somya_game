/** Drawn like cuts in an old printer's tray: one weight, slightly heavy. */
import type { ReactNode } from "react";

const icon = (children: ReactNode) =>
  function Icon({ size = 22 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    );
  };
export const Cutlass = icon(<><path d="M5 19c7-1 12.500-6.500 14-15-1 8-4 13-10.500 16.500" /><path d="M4 15.500 8.500 20M6.700 17.700 3.500 21" /></>);
export const Shield = icon(<><path d="M12 3c2.500 1.600 5 2.200 7.500 2.200C19.500 12.500 17 18 12 21 7 18 4.500 12.500 4.500 5.200 7 5.200 9.500 4.600 12 3Z" /><path d="M12 7v9.500M8 10.500h8" /></>);
export const Dodge = icon(<><path d="M4 18c3.500 1.500 8 1 10.500-1.500s2.500-6 0-8-6-1-7 1.500" /><path d="M7 5.500V10h4.500M17 5l3 3M19 13l2 1" /></>);
export const Leap = icon(<path d="M12 20V6M6.500 11 12 5l5.500 6M5 21h14" />);
export const Hand = icon(<path d="M8 12V6a1.500 1.500 0 0 1 3 0v4-5.500a1.500 1.500 0 0 1 3 0V10 6a1.500 1.500 0 0 1 3 0v8c0 4-2 6.500-5.500 6.500-3 0-4.300-1.500-5.500-4L4.300 13a1.500 1.500 0 0 1 2.500-1.500L8 13" />);
export const Flask = icon(<><path d="M10 3h4M10.500 3v5L6 16.500C4.800 19 6 21 8.500 21h7c2.500 0 3.700-2 2.500-4.500L13.500 8V3" /><path d="M7.500 15h9" /></>);
export const Star = icon(<path d="m12 3 2.300 6.200 6.700.3-5.200 4.200 1.800 6.300-5.600-3.700L6.400 20l1.800-6.300L3 9.500l6.700-.3L12 3Z" />);
export const Coin = icon(<><circle cx="12" cy="12" r="8.500" /><path d="M12 7.500v9M14.500 9.200c-1.200-1-4.700-1-4.700.9 0 2.300 5 1.300 5 3.700 0 2-3.700 2.100-5.300.8" /></>);
export const Heart = icon(<path d="M12 20C6 16 3.500 12.500 3.500 9A4.300 4.300 0 0 1 12 7.500 4.300 4.300 0 0 1 20.500 9c0 3.500-2.500 7-8.500 11Z" />);
export const Bolt = icon(<path d="M13.500 3 6 13.500h5L10 21l8-11h-5.500l1-7Z" />);
export const Cannon = icon(<><path d="M4 11 16.500 5.500l2 4.500L8 15.500A3 3 0 0 1 4 11Z" /><circle cx="9" cy="17" r="3.500" /><path d="M19.500 5.500 21 4M20.500 8.500H22" /></>);
export const Anchor = icon(<><circle cx="12" cy="5" r="2" /><path d="M12 7v14M8 10.500h8M4.500 14c.5 4 3.500 7 7.500 7s7-3 7.500-7M4.500 14 3 16M19.500 14l1.500 2" /></>);
export const Chart = icon(<><path d="M3.500 6 9 4l6 2 5.500-2v14L15 20l-6-2-5.500 2V6ZM9 4v14M15 6v14" /></>);
export const Scroll = icon(<><path d="M7 4h11.500A2 2 0 0 0 17 6v12a2.500 2.500 0 0 1-2.500 2.500H5.500A2 2 0 0 0 7 18.500V4Z" /><path d="M7 4a2 2 0 0 0-3 1.500V8h3M10 8.500h4M10 12h4M10 15.500h3" /></>);
export const Satchel = icon(<><path d="M4 9h16v10.500H4V9ZM8 9V7a4 4 0 0 1 8 0v2" /><path d="M4 13.500h6M14 13.500h6M10 12h4v3.500h-4z" /></>);
export const Quill = icon(<><path d="M20 4C12 4.500 7.500 9 6 17M20 4c-.5 6-4 9.500-10.500 10.500" /><path d="M6 17 4.500 20.500M9 20.500h10.500" /></>);
export const Skull = icon(<><path d="M12 3.500c-4.700 0-8 3-8 7.300 0 2.500 1.200 4.200 3 5.200v3.500h10V16c1.800-1 3-2.700 3-5.200 0-4.300-3.300-7.300-8-7.300Z" /><circle cx="8.800" cy="11" r="1.500" /><circle cx="15.200" cy="11" r="1.500" /><path d="M10.500 19.500V17M13.500 19.500V17" /></>);
export const Cup = icon(<><path d="M7.500 4h9v6a4.500 4.500 0 0 1-9 0V4ZM12 14.500V19M8.500 20.500h7" /><path d="M7.500 6H4c0 3 1.300 5 3.700 5M16.500 6H20c0 3-1.300 5-3.700 5" /></>);
export const Crew = icon(<><circle cx="8.500" cy="8" r="3" /><circle cx="16.500" cy="9" r="2.500" /><path d="M3 19c0-4 2-6.500 5.500-6.500S14 15 14 19M16 14c3 0 5 2 5 5" /></>);
export const Hat = icon(<><path d="M3 16c2-1 4-1.300 5-1.300C8 9 9.500 6 12 6s4 3 4 8.700c1 0 3 .3 5 1.300-2.500 2-5.500 3-9 3s-6.500-1-9-3Z" /><path d="M8 14.700c2.500 1 5.500 1 8 0" /></>);
export const Wheel = icon(<><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="1.800" /><path d="M12 2.500v7.700M12 13.800v7.700M2.500 12h7.700M13.800 12h7.700M5.300 5.300l5.400 5.400M13.300 13.300l5.400 5.400M18.700 5.300l-5.400 5.400M10.700 13.300l-5.400 5.400" /></>);
export const Quill2 = icon(<path d="M4 5h16v11h-9l-4.500 4v-4H4V5ZM8 9h8M8 12h5" />);
export const Lock = icon(<><path d="M5.500 10.500h13V20h-13zM8 10.500V8a4 4 0 0 1 8 0v2.500" /><path d="M12 14v2.500" /></>);
export const Cog = icon(<><circle cx="12" cy="12" r="3" /><path d="M12 3.500v3M12 17.500v3M3.500 12h3M17.500 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2" /></>);
export const Tick = icon(<path d="m5 12.500 4.500 4.500L19 7.500" />);
export const Cross = icon(<path d="M6 6l12 12M18 6 6 18" />);
export const Pause = icon(<path d="M8 5v14M16 5v14" />);
export const Shop = icon(<><path d="M4 9.500 5.500 4h13L20 9.500c0 1.500-1.200 2.500-2.700 2.500S14.700 11 14.700 9.500c0 1.500-1.200 2.500-2.700 2.500s-2.700-1-2.700-2.500c0 1.500-1.200 2.500-2.600 2.500S4 11 4 9.500Z" /><path d="M5.500 12v8h13v-8M10 20v-5h4v5" /></>);
export const Coat = icon(<path d="M9 3.500 4.500 6 3.500 14l3 .5V21h11v-6.500l3-.5-1-8L15 3.500c-.5 1.500-1.500 2.300-3 2.300S9.500 5 9 3.500ZM12 6v15M9.500 11h.1M9.500 15h.1" />);
export const Relic = icon(<><path d="M12 6c-2-1.500-5-2-8.500-1.800v14C7 18 10 18.500 12 20c2-1.500 5-2 8.500-1.800v-14C17 4 14 4.500 12 6ZM12 6v14" /><path d="M6 8.500c1.300 0 2.500.2 3.500.6M6 12c1.300 0 2.500.2 3.500.6M14.500 9.100c1-.4 2.200-.6 3.500-.6" /></>);
export const Heavy = icon(<><path d="M12 2.500 15 6l-1.600 9h-2.800L9 6l3-3.500Z" /><path d="M7 15.500h10M12 15.500V21M10 21h4" /></>);
export const Target = icon(<><circle cx="12" cy="12" r="6.500" /><path d="M12 2.500v4M12 17.500v4M2.500 12h4M17.500 12h4" /><circle cx="12" cy="12" r="0.800" /></>);
