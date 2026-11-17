import { BadRequestException } from '@nestjs/common';

export type AnalyticsComparisonMode = 'same_period' | 'full_month';
export type AnalyticsWindow = {
  month: string;
  year: number;
  monthNumber: number;
  daysInMonth: number;
  dayCount: number;
  from: Date;
  to: Date;
  startDate: string;
  endDate: string | null;
  label: string;
  status: 'complete' | 'current' | 'future';
  complete: boolean;
  future: boolean;
};

export function businessDate(now = new Date(), timezone = 'Asia/Ho_Chi_Minh') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function parseMonth(value: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new BadRequestException('INVALID_DATE');
  const [year, month] = value.split('-').map(Number);
  if (year < 1 || year > 9999) throw new BadRequestException('INVALID_DATE');
  return { year, month, key: value, days: new Date(Date.UTC(year, month, 0)).getUTCDate() };
}

export function addMonths(value: string, count: number) {
  const { year, month } = parseMonth(value);
  const date = new Date(Date.UTC(year, month - 1 + count, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function windowFor(month: string, dayCount: number, today: string): AnalyticsWindow {
  const parsed = parseMonth(month);
  const todayMonth = today.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));
  const future = month > todayMonth;
  const current = month === todayMonth;
  const actualDayCount = future ? 0 : Math.max(0, Math.min(parsed.days, dayCount, current ? todayDay : parsed.days));
  const startDate = `${month}-01`;
  const endDate = actualDayCount ? `${month}-${String(actualDayCount).padStart(2, '0')}` : null;
  const from = new Date(Date.UTC(parsed.year, parsed.month - 1, 1));
  const to = actualDayCount ? new Date(Date.UTC(parsed.year, parsed.month - 1, actualDayCount + 1)) : from;
  const format = (date: string) => {
    const [, m, d] = date.split('-');
    return `${d}/${m}`;
  };
  return {
    month,
    year: parsed.year,
    monthNumber: parsed.month,
    daysInMonth: parsed.days,
    dayCount: actualDayCount,
    from,
    to,
    startDate,
    endDate,
    label: endDate ? `${format(startDate)}–${format(endDate)}/${parsed.year}` : 'Chưa bắt đầu',
    status: future ? 'future' : current ? 'current' : 'complete',
    complete: !future && !current,
    future,
  };
}

export function comparisonWindows(
  monthA: string,
  monthB: string,
  mode: AnalyticsComparisonMode,
  today = businessDate(),
) {
  const a = parseMonth(monthA);
  const b = parseMonth(monthB);
  const todayMonth = today.slice(0, 7);
  const currentDay = Number(today.slice(8, 10));
  if (mode !== 'same_period' && mode !== 'full_month') throw new BadRequestException('INVALID_COMPARISON_MODE');
  const sharedDays = Math.min(a.days, b.days, monthA === todayMonth || monthB === todayMonth ? currentDay : Math.max(a.days, b.days));
  const daysA = mode === 'same_period' ? sharedDays : a.days;
  const daysB = mode === 'same_period' ? sharedDays : b.days;
  return {
    mode,
    a: windowFor(monthA, daysA, today),
    b: windowFor(monthB, daysB, today),
    comparable: monthA <= todayMonth && monthB <= todayMonth,
  };
}

export function monthWindow(month: string, today = businessDate()) {
  const parsed = parseMonth(month);
  const todayMonth = today.slice(0, 7);
  const days = month > todayMonth ? 0 : month === todayMonth ? Number(today.slice(8, 10)) : parsed.days;
  return windowFor(month, days, today);
}
