export interface TimezoneZoneDef {
  id: string;
  label: string;
  timeZone: string;
}

export const DEFAULT_TIMEZONES: TimezoneZoneDef[] = [
  { id: 'utc', label: 'UTC', timeZone: 'UTC' },
  { id: 'ist', label: 'India (IST)', timeZone: 'Asia/Kolkata' },
  { id: 'ny', label: 'New York (ET)', timeZone: 'America/New_York' },
  { id: 'sf', label: 'San Francisco (PT)', timeZone: 'America/Los_Angeles' },
  { id: 'lon', label: 'London (UK)', timeZone: 'Europe/London' },
  { id: 'ber', label: 'Berlin (CET)', timeZone: 'Europe/Berlin' },
  { id: 'sgp', label: 'Singapore (SGT)', timeZone: 'Asia/Singapore' },
  { id: 'tyo', label: 'Tokyo (JST)', timeZone: 'Asia/Tokyo' },
];

export function parseTimestampInput(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^-?\d{10}$/.test(trimmed)) {
    return new Date(Number(trimmed) * 1000);
  }
  if (/^-?\d{13}$/.test(trimmed)) {
    return new Date(Number(trimmed));
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatInTimeZone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return 'Invalid Timezone';
  }
}

export function formatRelativeTime(date: Date, nowMs = Date.now()): string {
  const diffSec = Math.round((date.getTime() - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  const suffix = diffSec < 0 ? 'ago' : 'from now';
  if (abs < 60) return `${abs}s ${suffix}`;
  const mins = Math.floor(abs / 60);
  if (mins < 60) return `${mins}m ${suffix}`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ${suffix}`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h ${suffix}`;
}
