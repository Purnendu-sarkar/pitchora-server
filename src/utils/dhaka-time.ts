const DHAKA_TIMEZONE = "Asia/Dhaka";
const DHAKA_UTC_OFFSET_HOURS = 6;

const dhakaFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: DHAKA_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface DhakaNow {
  dateStr: string;
  hour: number;
  minute: number;
}

export function getDhakaNow(now: Date = new Date()): DhakaNow {
  const parts = dhakaFormatter.formatToParts(now);
  const byType = new Map(parts.map((part) => [part.type, part.value]));

  const year = byType.get("year")!;
  const month = byType.get("month")!;
  const day = byType.get("day")!;
  const hour = Number(byType.get("hour")!);
  const minute = Number(byType.get("minute")!);

  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
  };
}

export function isValidYmdDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }

  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return false;

  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function parseDateOnlyToUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export function formatDbDateToYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysToYmd(dateStr: string, days: number): string {
  const date = parseDateOnlyToUtc(dateStr);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDbDateToYmd(date);
}

export function dhakaSlotStartUtc(dateStr: string, hour: number): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  // Asia/Dhaka is fixed at UTC+06:00 (no DST)
  return new Date(Date.UTC(y!, m! - 1, d!, hour - DHAKA_UTC_OFFSET_HOURS, 0, 0, 0));
}
