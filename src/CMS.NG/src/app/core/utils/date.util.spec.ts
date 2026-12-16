import { addDays, addYears, parseIsoDate, startOfWeek, toIsoDate } from './date.util';

describe('date.util', () => {
  it('formats the local date, padding month and day', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toIsoDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('parses a valid date as local midnight', () => {
    const date = parseIsoDate('2026-03-09')!;
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([
      2026, 2, 9, 0,
    ]);
  });

  it('round-trips every day of a leap year', () => {
    for (let day = 0; day < 366; day++) {
      const date = new Date(2028, 0, 1 + day);
      expect(parseIsoDate(toIsoDate(date))!.getTime()).toBe(date.getTime());
    }
  });

  for (const value of [null, undefined, '', '2026-1-1', '2026-02-30', '2026-13-01', '2026/01/01']) {
    it(`rejects ${JSON.stringify(value)}`, () => expect(parseIsoDate(value)).toBeNull());
  }

  it('adds years and keeps 29 February valid', () => {
    expect(toIsoDate(addYears(new Date(2026, 5, 3), 10))).toBe('2036-06-03');
    expect(toIsoDate(addYears(new Date(2028, 1, 29), 10))).toBe('2038-02-28');
    expect(toIsoDate(addYears(new Date(2028, 1, 29), 4))).toBe('2032-02-29');
  });

  it('adds days across month and year ends', () => {
    expect(toIsoDate(addDays(new Date(2026, 11, 30), 7))).toBe('2027-01-06');
    expect(toIsoDate(addDays(new Date(2026, 2, 1), -1))).toBe('2026-02-28');
  });

  it('starts the week on Monday, with Sunday as its last day', () => {
    const monday = (day: number) => toIsoDate(startOfWeek(new Date(2026, 2, day)));
    expect([15, 16, 18, 22, 23].map(monday)).toEqual([
      '2026-03-09',
      '2026-03-16',
      '2026-03-16',
      '2026-03-16',
      '2026-03-23',
    ]);
  });
});
