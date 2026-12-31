/**
 * The puzzle calendar. Everyone in the world shares one puzzle day, which starts at
 * midnight in PUZZLE_TIMEZONE. Days are plain "YYYY-MM-DD" strings.
 */
export const PUZZLE_TIMEZONE = "Asia/Kolkata";
export const PUZZLE_TIMEZONE_LABEL = "midnight India time";
/** Puzzle no. 1. Changing this renumbers every puzzle, so leave it alone after launch. */
export const EPOCH = "2026-12-21";

const DAY_MS = 86_400_000;
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PUZZLE_TIMEZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function wallClock(at: Date) {
  const p = Object.fromEntries(formatter.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, asUtc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) };
}

export function puzzleDay(at: Date = new Date()): string {
  return wallClock(at).day;
}

export function msUntilReset(at: Date = new Date()): number {
  const { day, asUtc } = wallClock(at);
  const offset = asUtc - Math.floor(at.getTime() / 1000) * 1000;
  return Date.parse(`${addDays(day, 1)}T00:00:00Z`) - offset - at.getTime();
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function puzzleNumber(day: string): number {
  return daysBetween(EPOCH, day) + 1;
}

/** 0 is Monday. */
export function weekday(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export function weekStart(day: string): string {
  return addDays(day, -weekday(day));
}

export function isDay(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    addDays(value, 0) === value
  );
}

export function formatDay(day: string, style: "long" | "short" = "long"): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    ...(style === "long" ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short" }),
  }).format(new Date(`${day}T00:00:00Z`));
}
