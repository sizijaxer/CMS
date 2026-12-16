const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** Formats the local date as `yyyy-MM-dd` (never through UTC, which can shift the day). */
export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parses `yyyy-MM-dd` as a local date; null when it is not one. */
export function parseIsoDate(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

/** Adds calendar days; a daylight saving change does not shift the date. */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The Monday of the Monday-to-Sunday week the date is in. */
export function startOfWeek(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

/** Adds whole years; 29 February becomes 28 February when the target year has none. */
export function addYears(date: Date, years: number): Date {
  const lastDay = new Date(date.getFullYear() + years, date.getMonth() + 1, 0).getDate();
  return new Date(date.getFullYear() + years, date.getMonth(), Math.min(date.getDate(), lastDay));
}
