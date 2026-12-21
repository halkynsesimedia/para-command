import type { Priority } from '../types';

export interface ParsedQuickTask {
	title: string;
	estimate?: number;
	time?: string;
	priority?: Priority;
}

/**
 * Extracts lightweight inline tokens from a quick-capture task string:
 * - Duration: `45dk`, `30m`, `1.5sa`, `2sa`, `1h`, `1h30m`
 * - Time: `14:30`, `09:00`, `7:45`
 * - Priority: `!1`, `!2`, `!3` (or standalone `p1`, `p2`, `p3`)
 *
 * Pure module: no Obsidian imports.
 */
export function parseQuickTaskInput(raw: string): ParsedQuickTask {
	let estimate: number | undefined;
	let time: string | undefined;
	let priority: Priority | undefined;

	const parts = raw.trim().split(/\s+/).filter(Boolean);
	const kept: string[] = [];

	for (const part of parts) {
		const lower = part.toLowerCase();

		// Priority: !1..3 or p1..3
		if (priority === undefined) {
			const prioMatch = /^(?:!|p)([123])$/.exec(lower);
			if (prioMatch) {
				priority = Number(prioMatch[1]) as Priority;
				continue;
			}
		}

		// Time: HH:mm (only standalone valid 24h times)
		if (time === undefined) {
			const timeMatch = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(lower);
			if (timeMatch) {
				time = `${(timeMatch[1] ?? '').padStart(2, '0')}:${timeMatch[2] ?? '00'}`;
				continue;
			}
		}

		// Duration: 45dk / 30m / 1h / 1.5sa / 1h30m
		if (estimate === undefined) {
			const norm = lower.replace(',', '.');
			const comboMatch =
				/^(?:(\d+(?:\.\d+)?)(?:h|sa|saat))?(?:(\d+)(?:m|dk|dakika|min))?$/.exec(norm);
			if (comboMatch && (comboMatch[1] || comboMatch[2])) {
				const hrs = comboMatch[1] ? Number(comboMatch[1]) : 0;
				const mins = comboMatch[2] ? Number(comboMatch[2]) : 0;
				const total = Math.round(hrs * 60 + mins);
				if (total > 0 && total <= 720) {
					estimate = total;
					continue;
				}
			}
		}

		kept.push(part);
	}

	const title = kept.join(' ').trim() || raw.trim();
	return { title, estimate, time, priority };
}
