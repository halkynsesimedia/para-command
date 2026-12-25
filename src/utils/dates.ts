const DAY_MS = 24 * 60 * 60 * 1000;

/** Formats a date as local `YYYY-MM-DD`. */
export function toISODate(date: Date): string {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export function todayISO(now: Date = new Date()): string {
	return toISODate(now);
}

/** Returns true for a real calendar date in `YYYY-MM-DD` form. */
export function isValidISODate(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const y = Number(match[1]);
	const m = Number(match[2]);
	const d = Number(match[3]);
	const date = new Date(y, m - 1, d);
	return (
		date.getFullYear() === y &&
		date.getMonth() === m - 1 &&
		date.getDate() === d
	);
}

function parseISO(iso: string): Date {
	const [y, m, d] = iso.split('-').map(Number);
	return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDays(iso: string, days: number): string {
	const date = parseISO(iso);
	date.setDate(date.getDate() + days);
	return toISODate(date);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
	const a = Date.UTC(...ymd(from));
	const b = Date.UTC(...ymd(to));
	return Math.round((b - a) / DAY_MS);
}

function ymd(iso: string): [number, number, number] {
	const [y, m, d] = iso.split('-').map(Number);
	return [y ?? 1970, (m ?? 1) - 1, d ?? 1];
}

const WEEKDAY_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'] as const;
const WEEKDAY_FULL = [
	'PAZAR',
	'PAZARTESİ',
	'SALI',
	'ÇARŞAMBA',
	'PERŞEMBE',
	'CUMA',
	'CUMARTESİ',
] as const;

export interface WeekDayInfo {
	iso: string;
	shortLabel: string;
	dayNumber: number;
	fullLabel: string;
}

/** Returns Monday–Sunday for the week containing `iso`. */
export function weekDaysOf(iso: string): WeekDayInfo[] {
	const date = parseISO(iso);
	const mondayOffset = (date.getDay() + 6) % 7;
	const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - mondayOffset);

	const days: WeekDayInfo[] = [];
	for (let i = 0; i < 7; i++) {
		const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
		const dayIdx = d.getDay();
		days.push({
			iso: toISODate(d),
			shortLabel: WEEKDAY_SHORT[dayIdx] ?? '',
			dayNumber: d.getDate(),
			fullLabel: WEEKDAY_FULL[dayIdx] ?? '',
		});
	}
	return days;
}

/**
 * Returns `count` consecutive days centered around `centerISO`.
 * Used by the responsive vertical pill strip so wide screens show more days
 * with tighter gaps instead of stretching 7 pills far apart.
 */
export function dayRangeAround(centerISO: string, count: number): WeekDayInfo[] {
	const safeCount = Math.max(1, Math.floor(count));
	const half = Math.floor(safeCount / 2);
	const center = parseISO(centerISO);

	const days: WeekDayInfo[] = [];
	for (let i = -half; i < safeCount - half; i++) {
		const d = new Date(center.getFullYear(), center.getMonth(), center.getDate() + i);
		const dayIdx = d.getDay();
		days.push({
			iso: toISODate(d),
			shortLabel: WEEKDAY_SHORT[dayIdx] ?? '',
			dayNumber: d.getDate(),
			fullLabel: WEEKDAY_FULL[dayIdx] ?? '',
		});
	}
	return days;
}

export function dayHeadingLabel(iso: string, today: string): string {
	if (iso === today) return 'BUGÜN';
	if (iso === addDays(today, 1)) return 'YARIN';
	if (iso === addDays(today, -1)) return 'DÜN';
	const d = parseISO(iso);
	return WEEKDAY_FULL[d.getDay()] ?? iso;
}

export { DAY_MS };
