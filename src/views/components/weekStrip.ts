import { setIcon } from 'obsidian';
import {
	completedOnDay,
	tasksForDay,
	type ParaSnapshot,
} from '../../data/selectors';
import { addDays, weekDaysOf } from '../../utils/dates';

export interface WeekStripOptions {
	snap: ParaSnapshot;
	today: string;
	selectedDay: string;
	onSelectDay: (iso: string) => void;
	/** Optional hook (used by `PlannerView`) to bind drag-and-drop onto each day capsule. */
	onMountDay?: (btn: HTMLButtonElement, iso: string) => void;
}

/**
 * Shared 7-day vertical capsule week strip modeled on the dark rounded-pill
 * reference:
 * - Stack: weekday label -> bold day number -> semantic circular status dot
 *   - All done (`done > 0 && open === 0`): emerald circle + dark check icon
 *   - Partial (`done > 0 && open > 0`): amber/gold circle with remaining count
 *   - Open (`open > 0 && done === 0`): crimson circle with open count
 *   - Calm / empty: muted charcoal circle
 * - Selected day: lifted dark capsule with crisp white border
 * - Real today (when unselected): subtle crimson border
 */
export function renderVerticalWeekStrip(
	parent: HTMLElement,
	options: WeekStripOptions,
): void {
	const { snap, today, selectedDay, onSelectDay, onMountDay } = options;
	const days = weekDaysOf(selectedDay);
	const row = parent.createDiv({ cls: 'para-week-bar' });

	const prevBtn = row.createEl('button', {
		cls: 'para-week-arrow',
		attr: { type: 'button', 'aria-label': 'Önceki hafta', title: 'Önceki hafta' },
	});
	setIcon(prevBtn, 'chevron-left');
	prevBtn.addEventListener('click', () => onSelectDay(addDays(selectedDay, -7)));

	const strip = row.createDiv({
		cls: 'para-week-strip-clean',
		attr: { role: 'group', 'aria-label': 'Haftalık gün seçimi' },
	});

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

	const nextBtn = row.createEl('button', {
		cls: 'para-week-arrow',
		attr: { type: 'button', 'aria-label': 'Sonraki hafta', title: 'Sonraki hafta' },
	});
	setIcon(nextBtn, 'chevron-right');
	nextBtn.addEventListener('click', () => onSelectDay(addDays(selectedDay, 7)));

	if (selectedDay !== today) {
		const todayBtn = row.createEl('button', {
			cls: 'para-week-today-btn',
			text: 'Bugün',
			attr: { type: 'button', title: 'Bugüne dön' },
		});
		todayBtn.addEventListener('click', () => onSelectDay(today));
	}
}
