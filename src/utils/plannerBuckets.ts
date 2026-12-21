/**
 * Time-of-day buckets for the Planner timeline (U5).
 * Pure module: no Obsidian imports.
 */

export type TimeBucketId = 'morning' | 'midday' | 'afternoon' | 'evening' | 'anytime';

export interface TimeBucketDef {
	id: TimeBucketId;
	label: string;
	hint: string;
	/** Default `time` assigned when a task is dropped onto this bucket. */
	defaultTime?: string;
}

export const TIME_BUCKETS: TimeBucketDef[] = [
	{ id: 'morning', label: 'Sabah', hint: '09:00', defaultTime: '09:00' },
	{ id: 'midday', label: 'Öğle', hint: '13:00', defaultTime: '13:00' },
	{ id: 'afternoon', label: 'Öğleden sonra', hint: '16:00', defaultTime: '16:00' },
	{ id: 'evening', label: 'Akşam', hint: '19:00', defaultTime: '19:00' },
	{ id: 'anytime', label: 'Gün içinde', hint: 'Saatsiz' },
];

export function bucketForTime(time?: string): TimeBucketId {
	if (!time) return 'anytime';
	const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
	if (!match) return 'anytime';
	const hour = Number(match[1]);
	if (hour < 12) return 'morning';
	if (hour < 15) return 'midday';
	if (hour < 18) return 'afternoon';
	return 'evening';
}

export function defaultTimeForBucket(bucket: TimeBucketId): string | undefined {
	return TIME_BUCKETS.find((b) => b.id === bucket)?.defaultTime;
}
