/** Date-only values are `YYYY-MM-DD` strings, so string comparison is date order. */
export type DateKey = string;

export type Frequency = 'daily' | 'weekly' | 'monthly';
export const frequencies: Frequency[] = ['daily', 'weekly', 'monthly'];
export const frequencyLabels: Record<Frequency, string> = {
  daily: '매일',
  weekly: '매주',
  monthly: '매월',
};

export type Schedule = {
  frequency: Frequency;
  /** 1 = Monday … 7 = Sunday */
  weekday: number | null;
  monthDay: number | null;
};

export type CycleStatus = 'scheduled' | 'partial' | 'achieved' | 'skipped' | 'missed';

const toUtc = (key: DateKey) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

const fromUtc = (date: Date): DateKey => date.toISOString().slice(0, 10);

/** Builds a key from possibly overflowing parts (month is 1-based). */
export const makeDate = (year: number, month: number, day: number): DateKey =>
  fromUtc(new Date(Date.UTC(year, month - 1, day)));

export const dateParts = (key: DateKey) => {
  const date = toUtc(key);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    /** 1 = Monday … 7 = Sunday */
    weekday: ((date.getUTCDay() + 6) % 7) + 1,
  };
};

export const addDays = (key: DateKey, days: number): DateKey => {
  const date = toUtc(key);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
};

export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

export const sameSchedule = (a: Schedule, b: Schedule) =>
  a.frequency === b.frequency && a.weekday === b.weekday && a.monthDay === b.monthDay;

export class CycleEngine {
  constructor(readonly graceDays: Record<Frequency, number>) {}

  next(date: DateKey, schedule: Schedule): DateKey {
    const parts = dateParts(date);
    switch (schedule.frequency) {
      case 'daily':
        return addDays(date, 1);
      case 'weekly': {
        const days = (((schedule.weekday! - parts.weekday) % 7) + 7) % 7;
        return addDays(date, days === 0 ? 7 : days);
      }
      case 'monthly': {
        const thisMonth = monthDate(parts.year, parts.month, schedule.monthDay!);
        return thisMonth > date ? thisMonth : monthDate(parts.year, parts.month + 1, schedule.monthDay!);
      }
    }
  }

  onOrAfter(date: DateKey, schedule: Schedule): DateKey {
    return this.next(addDays(date, -1), schedule);
  }

  graceEnd(windowEnd: DateKey, frequency: Frequency): DateKey {
    return addDays(windowEnd, this.graceDays[frequency]);
  }

  status(args: {
    actual: number;
    expected: number;
    today: DateKey;
    graceEnd: DateKey;
    skipped: boolean;
  }): CycleStatus {
    if (args.actual >= args.expected) return 'achieved';
    if (args.skipped) return 'skipped';
    if (args.today >= args.graceEnd) return 'missed';
    return args.actual > 0 ? 'partial' : 'scheduled';
  }
}

function monthDate(year: number, month: number, day: number): DateKey {
  const normalized = dateParts(makeDate(year, month, 1));
  const lastDay = daysInMonth(normalized.year, normalized.month);
  return makeDate(normalized.year, normalized.month, Math.min(day, lastDay));
}
