/** Counted up whenever a file in public/pirates changes, because browsers keep these files for a year. */
const EDITION = 3;
export const file = (name: string) => `/pirates/${name}?v=${EDITION}`;
