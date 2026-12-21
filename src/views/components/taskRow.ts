import { App, Notice, setIcon, TFile } from 'obsidian';
import type ParaCommandPlugin from '../../main';
import type { TaskItem } from '../../types';
import { showTaskContextMenu } from '../../ui/taskMenu';
import { TaskQuickEditModal } from '../../ui/TaskQuickEditModal';
import { addDays, todayISO } from '../../utils/dates';
import { formatMinutes } from '../../utils/format';
import { bindOpenFileHandlers } from '../../utils/openFile';

export interface TaskRowOptions {
	showProject?: string;
	showScheduleActions?: boolean;
	today?: string;
}

/**
 * Shared task row used by Project detail (M4) and Today agenda (M5).
 * Provides one-click completion, quick scheduling, and Focus button.
 */
export function renderTaskRow(
	parent: HTMLElement,
	plugin: ParaCommandPlugin,
	task: TaskItem,
	options: TaskRowOptions = {},
): HTMLElement {
	const today = options.today ?? todayISO();
	const isDone = task.status === 'done';
	const isDoing = task.status === 'doing';
	const isOverdue =
		!isDone &&
		((task.scheduled !== undefined && task.scheduled < today) ||
			(task.due !== undefined && task.due < today));

	const row = parent.createDiv({
		cls: [
			'para-task-row',
			isDone ? 'para-task-row-done' : '',
			isDoing ? 'para-task-row-doing' : '',
		]
			.filter(Boolean)
			.join(' '),
	});
	row.addEventListener('contextmenu', (evt) => {
		showTaskContextMenu(evt, plugin, task);
	});

	// Circular check button
	const checkBtn = row.createEl('button', {
		cls: isDone
			? 'para-check para-check-done'
			: isDoing
				? 'para-check para-check-doing'
				: 'para-check',
		attr: {
			type: 'button',
			'aria-label': isDone ? 'Görevi yeniden aç' : 'Görevi tamamla',
		},
	});
	if (isDone) {
		const svg = checkBtn.createSvg('svg', {
			attr: { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
		});
		svg.createSvg('path', {
			attr: {
				d: 'M3.5 8.5L6.5 11.5L12.5 5',
				stroke: '#ffffff',
				'stroke-width': '2',
				'stroke-linecap': 'round',
				'stroke-linejoin': 'round',
			},
		});
	}
	checkBtn.addEventListener('click', () => {
		const file = getFile(plugin.app, task.path);
		if (!file) return;
		checkBtn.disabled = true;
		void plugin.actions
			.setTaskStatus(file, isDone ? 'todo' : 'done')
			.catch((error: unknown) => {
				checkBtn.disabled = false;
				const msg = error instanceof Error ? error.message : String(error);
				new Notice(`Durum güncellenemedi: ${msg}`);
			});
	});

	// Body (title + meta)
	const main = row.createDiv({ cls: 'para-task-main' });
	const titleLine = main.createDiv({ cls: 'para-agenda-title-line' });
	if (task.priority && !isDone) {
		const pChip = titleLine.createEl('button', {
			cls:
				task.priority === 1
					? 'para-prio-chip para-prio-1'
					: task.priority === 2
						? 'para-prio-chip para-prio-2'
						: 'para-prio-chip para-prio-3',
			text: `P${task.priority}`,
			attr: { type: 'button', title: 'Önceliği düzenle' },
		});
		pChip.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	}
	const titleBtn = titleLine.createEl('button', {
		cls: isDone ? 'para-task-title para-task-title-done' : 'para-task-title',
		text: task.basename,
		attr: { type: 'button', title: `${task.path} (Ctrl+Alt+Tık: yan bölme)` },
	});
	bindOpenFileHandlers(titleBtn, plugin.app, task.path);

	const meta = main.createDiv({ cls: 'para-task-meta' });
	if (isDoing) {
		meta.createSpan({ cls: 'para-chip para-chip-warn', text: 'Yapılıyor' });
	}
	if (options.showProject) {
		meta.createSpan({ cls: 'para-chip', text: options.showProject });
	}
	if (task.time) {
		const tChip = meta.createEl('button', {
			cls: 'para-chip para-chip-btn',
			text: task.time,
			attr: { type: 'button', title: 'Saati düzenle' },
		});
		tChip.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	}
	if (task.scheduled) {
		const schedLabel =
			task.scheduled === today
				? 'Bugün'
				: task.scheduled === addDays(today, 1)
					? 'Yarın'
					: task.scheduled;
		meta.createSpan({
			cls: isOverdue ? 'para-meta-text para-meta-overdue' : 'para-meta-text',
			text: `Plan: ${schedLabel}`,
		});
	}
	if (task.due) {
		meta.createSpan({
			cls: task.due < today && !isDone ? 'para-meta-text para-meta-overdue' : 'para-meta-text',
			text: `Son: ${task.due}`,
		});
	}
	if (task.estimate !== undefined) {
		const eChip = meta.createEl('button', {
			cls: 'para-chip para-chip-btn',
			text: formatMinutes(task.estimate),
			attr: { type: 'button', title: 'Tahmini süreyi düzenle' },
		});
		eChip.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	}
	if (!isDone && (!task.time || task.estimate === undefined || !task.priority)) {
		const editBtn = meta.createEl('button', {
			cls: 'para-chip para-chip-btn para-chip-muted',
			text: 'Düzenle',
			attr: { type: 'button', title: 'Saat, süre ve öncelik ekle' },
		});
		editBtn.addEventListener('click', () => {
			new TaskQuickEditModal(plugin.app, plugin, task).open();
		});
	}
	if (task.spent > 0 || task.pomodoros > 0) {
		meta.createSpan({
			cls: 'para-meta-text',
			text: `${formatMinutes(task.spent)} · ${task.pomodoros} seans`,
		});
	}
	if (task.issues.length > 0) {
		meta.createSpan({
			cls: 'para-chip para-chip-warn',
			text: `${task.issues.length} uyarı`,
		});
	}

	// Actions
	const actions = row.createDiv({ cls: 'para-task-actions' });
	if (options.showScheduleActions && !isDone) {
		const tomorrow = addDays(today, 1);
		const isToday = task.scheduled === today;
		const isTomorrow = task.scheduled === tomorrow;

		const todayBtn = actions.createEl('button', {
			cls: isToday
				? 'para-btn para-btn-sm para-btn-selected'
				: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Bugün',
			attr: { type: 'button', title: 'Bugüne planla' },
		});
		todayBtn.addEventListener('click', () => {
			void setSchedule(plugin, task.path, isToday ? null : today);
		});

		const tomorrowBtn = actions.createEl('button', {
			cls: isTomorrow
				? 'para-btn para-btn-sm para-btn-selected'
				: 'para-btn para-btn-sm para-btn-ghost',
			text: 'Yarın',
			attr: { type: 'button', title: 'Yarına planla' },
		});
		tomorrowBtn.addEventListener('click', () => {
			void setSchedule(plugin, task.path, isTomorrow ? null : tomorrow);
		});

		const dateInput = actions.createEl('input', {
			cls: 'para-date-mini',
			attr: {
				type: 'date',
				value: task.scheduled ?? '',
				'aria-label': 'Tarih seç',
				title: 'Plan tarihi seç',
			},
		});
		dateInput.addEventListener('change', () => {
			void setSchedule(plugin, task.path, dateInput.value || null);
		});
	}

	if (!isDone) {
		const focusBtn = actions.createEl('button', {
			cls: 'para-btn para-btn-sm para-btn-primary',
			attr: { type: 'button' },
		});
		const icon = focusBtn.createSpan({ cls: 'para-btn-icon' });
		setIcon(icon, 'play');
		focusBtn.createSpan({ text: 'Odaklan' });
		focusBtn.addEventListener('click', () => {
			plugin.focusTask(task.path);
		});
	}

	const moreBtn = actions.createEl('button', {
		cls: 'para-agenda-play para-row-more',
		attr: { type: 'button', 'aria-label': 'Görev menüsü', title: 'Daha fazla işlem' },
	});
	setIcon(moreBtn, 'more-horizontal');
	moreBtn.addEventListener('click', (evt) => {
		showTaskContextMenu(evt, plugin, task);
	});

	return row;
}

async function setSchedule(
	plugin: ParaCommandPlugin,
	path: string,
	day: string | null,
): Promise<void> {
	const file = getFile(plugin.app, path);
	if (!file) return;
	try {
		await plugin.actions.scheduleTask(file, day);
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error);
		new Notice(`Planlama güncellenemedi: ${msg}`);
	}
}

function getFile(app: App, path: string): TFile | null {
	const f = app.vault.getAbstractFileByPath(path);
	if (f instanceof TFile) return f;
	new Notice('Görev dosyası bulunamadı.');
	return null;
}
