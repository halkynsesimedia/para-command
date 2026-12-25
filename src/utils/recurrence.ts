import type { RecurrenceRule } from '../types';

export const RECURRENCE_OPTIONS: ReadonlyArray<{
	value: RecurrenceRule;
	label: string;
	shortLabel: string;
}> = [
	{ value: 'daily', label: 'Günlük', shortLabel: 'Günlük' },
	{ value: 'weekdays', label: 'Hafta içi', shortLabel: 'Hafta içi' },
	{ value: 'weekly', label: 'Haftalık', shortLabel: 'Haftalık' },
	{ value: 'biweekly', label: '2 haftada bir', shortLabel: '2 hafta' },
	{ value: 'monthly', label: 'Aylık', shortLabel: 'Aylık' },
];

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
	daily: 'Günlük',
	weekdays: 'Hafta içi',
	weekly: 'Haftalık',
	biweekly: '2 haftada bir',
	monthly: 'Aylık',
};

function parseLocal(iso: string): Date {
	const [y, m, d] = iso.split('-').map(Number);
	return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function formatLocal(date: Date): string {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/**
 * Computes the next scheduled ISO date for a recurring task based on `fromISO`
 * (typically the task's current `scheduled` date or `todayISO()`).
 */
export function nextOccurrenceISO(
	fromISO: string,
	rule: RecurrenceRule,
): string {
	const date = parseLocal(fromISO);

	switch (rule) {
		case 'daily':
			date.setDate(date.getDate() + 1);
			return formatLocal(date);
		case 'weekdays': {
			date.setDate(date.getDate() + 1);
			while (date.getDay() === 0 || date.getDay() === 6) {
				date.setDate(date.getDate() + 1);
			}
			return formatLocal(date);
		}
		case 'weekly':
			date.setDate(date.getDate() + 7);
			return formatLocal(date);
		case 'biweekly':
			date.setDate(date.getDate() + 14);
			return formatLocal(date);
		case 'monthly': {
			const originalDay = date.getDate();
			// Move to the 1st of the next month first to avoid JS overflow (e.g. Jan 31 -> Mar 3)
			date.setDate(1);
			date.setMonth(date.getMonth() + 1);
			const lastDayOfMonth = new Date(
				date.getFullYear(),
				date.getMonth() + 1,
				0,
			).getDate();
			date.setDate(Math.min(originalDay, lastDayOfMonth));
			return formatLocal(date);
		}
	}
}
