import { daysBetween } from './dates';

export interface DueBadge {
	text: string;
	urgent: boolean;
}

/** Formats days remaining until a `YYYY-MM-DD` date. */
export function formatDueBadge(due: string, today: string): DueBadge {
	const diff = daysBetween(today, due);
	if (diff < 0) return { text: `${Math.abs(diff)} gün geçti`, urgent: true };
	if (diff === 0) return { text: 'Bugün', urgent: true };
	if (diff === 1) return { text: 'Yarın', urgent: true };
	if (diff <= 3) return { text: `${diff} gün kaldı`, urgent: true };
	return { text: `${diff} gün kaldı`, urgent: false };
}

/** Formats minutes compactly (e.g. `45 dk`, `1 sa 30 dk`). */
export function formatMinutes(minutes: number): string {
	const total = Math.max(0, Math.round(minutes));
	if (total < 60) return `${total} dk`;
	const h = Math.floor(total / 60);
	const m = total % 60;
	return m === 0 ? `${h} sa` : `${h} sa ${m} dk`;
}
