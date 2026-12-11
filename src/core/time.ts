import { getCalendars } from 'expo-localization';

import { DateKey, dateParts, makeDate } from '../features/savings/domain/cycleEngine';

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string) {
  let format = formatters.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, format);
  }
  return format;
}

/** Wall-clock parts of an instant in the given IANA zone. */
export function zonedParts(instant: number, zone: string) {
  const parts: Record<string, number> = {};
  for (const part of formatter(zone).formatToParts(new Date(instant))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour % 24,
    minute: parts.minute,
    second: parts.second,
  };
}

export const dateIn = (zone: string, instant = Date.now()): DateKey => {
  const parts = zonedParts(instant, zone);
  return makeDate(parts.year, parts.month, parts.day);
};

/** The instant (epoch ms) of a wall-clock time on a date in the given zone. */
export function zonedTime(date: DateKey, hour: number, minute: number, zone: string): number {
  const { year, month, day } = dateParts(date);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wall;
  for (let i = 0; i < 2; i++) {
    const parts = zonedParts(instant, zone);
    const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    instant += wall - shown;
  }
  return instant;
}

export function isValidZone(zone: string) {
  try {
    formatter(zone);
    return true;
  } catch {
    return false;
  }
}

export async function deviceTimezone(): Promise<string> {
  try {
    const zone = getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && isValidZone(zone)) return zone;
  } catch {
    // Falls through to the default zone.
  }
  return 'Asia/Seoul';
}

export const nowStamp = () => new Date().toISOString();
