import { setIcon } from 'obsidian';
import {
	completedOnDay,
	tasksForDay,
	type ParaSnapshot,
} from '../../data/selectors';
import { addDays, dayRangeAround } from '../../utils/dates';

export interface WeekStripOptions {
	snap: ParaSnapshot;
	today: string;
	selectedDay: string;
	onSelectDay: (iso: string) => void;
	/** Optional hook (used by `PlannerView`) to bind drag-and-drop onto each day capsule. */
	onMountDay?: (btn: HTMLButtonElement, iso: string) => void;
}

const PILL_WIDTH = 64;
const PILL_GAP = 10;
const PILL_SLOT = PILL_WIDTH + PILL_GAP;
const MIN_PILLS = 5;
const MAX_PILLS = 17;

function computePillCount(width: number): number {
	if (!Number.isFinite(width) || width <= 0) return 7;
	const raw = Math.floor((width + PILL_GAP) / PILL_SLOT);
	const clamped = Math.max(MIN_PILLS, Math.min(MAX_PILLS, raw));
	// Keep odd so `selectedDay` always sits nicely centered
	return clamped % 2 === 0 ? Math.max(MIN_PILLS, clamped - 1) : clamped;
}

/**
 * Responsive vertical capsule day strip:
 * - Dynamically scales the number of visible day pills (5..17, always odd)
 *   to match container width with tight, even gaps via `ResizeObserver`.
 * - Stack: weekday label -> bold day number -> semantic circular status dot.
 */
export function renderVerticalWeekStrip(
	parent: HTMLElement,
	options: WeekStripOptions,
): void {
	const { snap, today, selectedDay, onSelectDay, onMountDay } = options;
	const row = parent.createDiv({ cls: 'para-week-bar' });

	let currentCount = computePillCount(parent.clientWidth - 96);

	const prevBtn = row.createEl('button', {
		cls: 'para-week-arrow',
		attr: { type: 'button', 'aria-label': 'Önceki günler', title: 'Önceki günler' },
	});
	setIcon(prevBtn, 'chevron-left');
	prevBtn.addEventListener('click', () => onSelectDay(addDays(selectedDay, -currentCount)));

	const strip = row.createDiv({
		cls: 'para-week-strip-clean',
		attr: { role: 'group', 'aria-label': 'Tarih seçimi' },
	});

	const paint = (count: number): void => {
		currentCount = count;
		strip.empty();
		const days = dayRangeAround(selectedDay, count);
		for (const day of days) {
			const isToday = day.iso === today;
			const isSelected = day.iso === selectedDay;
			const openCount = tasksForDay(snap, day.iso, today).length;
			const doneCount = completedOnDay(snap, day.iso).length;

			const cls = [
				'para-day-pill-v',
				isSelected ? 'para-day-pill-v-active' : '',
				isToday && !isSelected ? 'para-day-pill-v-today' : '',
			]
				.filter(Boolean)
				.join(' ');

			const statusHint =
				doneCount > 0 && openCount === 0
					? 'Tüm görevler tamam'
					: doneCount > 0 && openCount > 0
						? `${doneCount} tamamlandı · ${openCount} açık`
						: openCount > 0
							? `${openCount} açık görev`
							: 'Planlı görev yok';

			const btn = strip.createEl('button', {
				cls,
				attr: {
					type: 'button',
					'aria-pressed': isSelected ? 'true' : 'false',
					title: `${day.iso} — ${statusHint}`,
				},
			});

			btn.createSpan({ cls: 'para-day-v-name', text: day.shortLabel });
			btn.createSpan({ cls: 'para-day-v-num', text: String(day.dayNumber) });

			const badge = btn.createSpan({ cls: 'para-day-v-status' });
			if (doneCount > 0 && openCount === 0) {
				badge.addClass('para-day-v-status-done');
				setIcon(badge, 'check');
			} else if (doneCount > 0 && openCount > 0) {
				badge.addClass('para-day-v-status-partial');
				badge.setText(String(openCount));
			} else if (openCount > 0) {
				badge.addClass('para-day-v-status-open');
				badge.setText(String(openCount));
			} else {
				badge.addClass('para-day-v-status-empty');
			}

			btn.addEventListener('click', () => onSelectDay(day.iso));
			onMountDay?.(btn, day.iso);
		}
	};

	paint(currentCount);

	const nextBtn = row.createEl('button', {
		cls: 'para-week-arrow',
		attr: { type: 'button', 'aria-label': 'Sonraki günler', title: 'Sonraki günler' },
	});
	setIcon(nextBtn, 'chevron-right');
	nextBtn.addEventListener('click', () => onSelectDay(addDays(selectedDay, currentCount)));

	if (selectedDay !== today) {
		const todayBtn = row.createEl('button', {
			cls: 'para-week-today-btn',
			text: 'Bugün',
			attr: { type: 'button', title: 'Bugüne dön' },
		});
		todayBtn.addEventListener('click', () => onSelectDay(today));
	}

	if (typeof ResizeObserver !== 'undefined') {
		const ro = new ResizeObserver((entries) => {
			if (!row.isConnected) {
				ro.disconnect();
				return;
			}
			const width = entries[0]?.contentRect.width ?? strip.clientWidth;
			const nextCount = computePillCount(width);
			if (nextCount !== currentCount) {
				paint(nextCount);
			}
		});
		ro.observe(strip);
	}
}
